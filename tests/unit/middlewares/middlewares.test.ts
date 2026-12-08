import { describe, it, expect, vi } from "vitest"
import jwt from "jsonwebtoken"
import mongoose from "mongoose"
import { z } from "zod"

vi.mock("../../../src/shared/utils/logger", () => ({
    logger: { info: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}))

import { authenticate } from "../../../src/middlewares/authenticate.middleware"
import { authorize } from "../../../src/middlewares/authorize.middleware"
import { errorMiddleware } from "../../../src/middlewares/error.middleware"
import { notFoundMiddleware } from "../../../src/middlewares/not-found.middleware"
import { AppError } from "../../../src/shared/errors/app-error"
import { env } from "../../../src/config/env"
import { mockRequest, mockResponse, mockNext } from "../../helpers/http"

const USER_ID = "507f1f77bcf86cd799439011"
const sign = (payload: object, options: jwt.SignOptions = {}, secret = env.JWT_ACCESS_SECRET) =>
    jwt.sign(payload, secret, { subject: USER_ID, expiresIn: "15m", ...options })

describe("authenticate", () => {
    it("acepta un token válido y agrega req.user", () => {
        const req = mockRequest({ headers: { authorization: `Bearer ${sign({ role: "admin" })}` } })
        const res = mockResponse()
        const next = mockNext()

        authenticate(req, res, next)

        expect(next).toHaveBeenCalledOnce()
        expect((req as any).user).toEqual({ id: USER_ID, role: "admin" })
    })

    it.each([
        ["sin header", undefined],
        ["sin Bearer", "Token abc"],
        ["Bearer vacío", "Bearer "],
        ["token basura", "Bearer abc.def.ghi"],
    ])("responde 401 %s", (_label, authorization) => {
        const req = mockRequest({ headers: authorization ? { authorization } : {} })
        const res = mockResponse()
        const next = mockNext()

        authenticate(req, res, next)

        expect(res.statusCode).toBe(401)
        expect(next).not.toHaveBeenCalled()
    })

    it("responde 401 con token firmado con otro secreto", () => {
        const token = sign({ role: "admin" }, {}, "otro-secreto-de-mas-de-32-caracteres-xx")
        const res = mockResponse()
        authenticate(mockRequest({ headers: { authorization: `Bearer ${token}` } }), res, mockNext())
        expect(res.statusCode).toBe(401)
    })

    it("responde 401 con token expirado", () => {
        const token = sign({ role: "admin" }, { expiresIn: -10 })
        const res = mockResponse()
        authenticate(mockRequest({ headers: { authorization: `Bearer ${token}` } }), res, mockNext())
        expect(res.statusCode).toBe(401)
    })

    it("responde 401 si el rol del token no existe", () => {
        const res = mockResponse()
        authenticate(mockRequest({ headers: { authorization: `Bearer ${sign({ role: "superadmin" })}` } }), res, mockNext())
        expect(res.statusCode).toBe(401)
    })
})

describe("authorize", () => {
    it("deja pasar un rol permitido", () => {
        const next = mockNext()
        authorize("admin", "employee")(mockRequest({ user: { id: USER_ID, role: "employee" } }), mockResponse(), next)
        expect(next).toHaveBeenCalledOnce()
    })

    it("responde 403 con un rol no permitido", () => {
        const res = mockResponse()
        const next = mockNext()
        authorize("admin")(mockRequest({ user: { id: USER_ID, role: "user" } }), res, next)
        expect(res.statusCode).toBe(403)
        expect(next).not.toHaveBeenCalled()
    })

    it("responde 401 si no hay usuario autenticado", () => {
        const res = mockResponse()
        authorize("admin")(mockRequest(), res, mockNext())
        expect(res.statusCode).toBe(401)
    })
})

describe("errorMiddleware", () => {
    const run = (error: unknown) => {
        const res = mockResponse()
        errorMiddleware(error, mockRequest(), res, mockNext())
        return res
    }

    it("usa el código y mensaje de AppError", () => {
        const res = run(new AppError("No existe", 404))
        expect(res.statusCode).toBe(404)
        expect(res.body).toEqual({ success: false, message: "No existe" })
    })

    it("ZodError → 400 con detalle por campo", () => {
        const result = z.object({ email: z.string().email() }).safeParse({ email: "x" })
        const res = run(result.error)
        expect(res.statusCode).toBe(400)
        expect(res.body.errors).toEqual([{ field: "email", message: expect.any(String) }])
    })

    it("CastError de mongoose → 400", () => {
        expect(run(new mongoose.Error.CastError("ObjectId", "abc", "_id")).statusCode).toBe(400)
    })

    it("clave duplicada (11000) → 409", () => {
        expect(run({ code: 11000 }).statusCode).toBe(409)
    })

    it("error desconocido → 500 sin filtrar detalles", () => {
        const res = run(new Error("detalle interno secreto"))
        expect(res.statusCode).toBe(500)
        expect(res.body.message).toBe("Error interno del servidor")
    })

    it("delega a Express si los headers ya se enviaron", () => {
        const res = mockResponse()
        ;(res as any).headersSent = true
        const next = mockNext()
        const error = new Error("x")
        errorMiddleware(error, mockRequest(), res, next)
        expect(next).toHaveBeenCalledWith(error)
        expect(res.status).not.toHaveBeenCalled()
    })
})

describe("notFoundMiddleware", () => {
    it("pasa un AppError 404 con la ruta", () => {
        const next = mockNext()
        notFoundMiddleware(mockRequest({ method: "GET", originalUrl: "/api/v1/nada" }), mockResponse(), next)
        const error = next.mock.calls[0]![0] as AppError
        expect(error.statusCode).toBe(404)
        expect(error.message).toContain("/api/v1/nada")
    })
})
