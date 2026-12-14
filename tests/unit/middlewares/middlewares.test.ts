import { describe, it, expect, vi, beforeEach } from "vitest"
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

vi.mock("../../../src/modules/auth/repositories/revoked-token.repository", () => ({
    revokedTokenRepository: { isRevoked: vi.fn(async () => false) },
}))
vi.mock("../../../src/modules/users/repositories/user.repository", () => ({
    userRepository: { findAuthState: vi.fn() },
}))
import { revokedTokenRepository } from "../../../src/modules/auth/repositories/revoked-token.repository"
import { userRepository } from "../../../src/modules/users/repositories/user.repository"

const USER_ID = "507f1f77bcf86cd799439011"
const sign = (payload: object, options: jwt.SignOptions = {}, secret = env.JWT_ACCESS_SECRET) =>
    jwt.sign(payload, secret, { subject: USER_ID, jwtid: "sesion-1", expiresIn: "15m", ...options })

describe("authenticate", () => {
    beforeEach(() => {
        vi.mocked(revokedTokenRepository.isRevoked).mockResolvedValue(false)
        vi.mocked(userRepository.findAuthState).mockResolvedValue({ status: true, role: "admin" })
    })

    it("acepta un token válido y agrega req.user con el id de sesión", async () => {
        const req = mockRequest({ headers: { authorization: `Bearer ${sign({ role: "admin" })}` } })
        const res = mockResponse()
        const next = mockNext()

        await authenticate(req, res, next)

        expect(next).toHaveBeenCalledOnce()
        expect((req as any).user).toEqual({ id: USER_ID, role: "admin", jti: "sesion-1", exp: expect.any(Number), sv: 0 })
        expect(revokedTokenRepository.isRevoked).toHaveBeenCalledWith("sesion-1")
    })

    it("responde 401 si la contraseña cambió después de emitir el token (versión de sesión)", async () => {
        vi.mocked(userRepository.findAuthState).mockResolvedValue({ status: true, role: "admin", sessionVersion: 2 } as any)
        const req = mockRequest({ headers: { authorization: `Bearer ${sign({ role: "admin", sv: 1 })}` } })
        const res = mockResponse()
        const next = mockNext()

        await authenticate(req, res, next)

        expect(next).not.toHaveBeenCalled()
        expect(res.status).toHaveBeenCalledWith(401)
    })

    it("responde 401 a un token firmado con un algoritmo distinto de HS256", async () => {
        const req = mockRequest({ headers: { authorization: `Bearer ${sign({ role: "admin" }, { algorithm: "HS512" })}` } })
        const res = mockResponse()
        const next = mockNext()

        await authenticate(req, res, next)

        expect(next).not.toHaveBeenCalled()
        expect(res.status).toHaveBeenCalledWith(401)
    })

    it.each([
        ["sin header", undefined],
        ["sin Bearer", "Token abc"],
        ["Bearer vacío", "Bearer "],
        ["token basura", "Bearer abc.def.ghi"],
    ])("responde 401 %s", async (_label, authorization) => {
        const req = mockRequest({ headers: authorization ? { authorization } : {} })
        const res = mockResponse()
        const next = mockNext()

        await authenticate(req, res, next)

        expect(res.statusCode).toBe(401)
        expect(next).not.toHaveBeenCalled()
    })

    it("responde 401 con token firmado con otro secreto", async () => {
        const token = sign({ role: "admin" }, {}, "otro-secreto-de-mas-de-32-caracteres-xx")
        const res = mockResponse()
        await authenticate(mockRequest({ headers: { authorization: `Bearer ${token}` } }), res, mockNext())
        expect(res.statusCode).toBe(401)
    })

    it("responde 401 con token expirado", async () => {
        const token = sign({ role: "admin" }, { expiresIn: -10 })
        const res = mockResponse()
        await authenticate(mockRequest({ headers: { authorization: `Bearer ${token}` } }), res, mockNext())
        expect(res.statusCode).toBe(401)
    })

    it("responde 401 si el rol del token no existe", async () => {
        const res = mockResponse()
        await authenticate(mockRequest({ headers: { authorization: `Bearer ${sign({ role: "superadmin" })}` } }), res, mockNext())
        expect(res.statusCode).toBe(401)
    })

    it("responde 401 con un token sin id de sesión (emitido antes del logout)", async () => {
        const token = jwt.sign({ role: "admin" }, env.JWT_ACCESS_SECRET, { subject: USER_ID, expiresIn: "15m" })
        const res = mockResponse()
        await authenticate(mockRequest({ headers: { authorization: `Bearer ${token}` } }), res, mockNext())
        expect(res.statusCode).toBe(401)
    })

    it("responde 401 si la sesión se cerró con logout", async () => {
        vi.mocked(revokedTokenRepository.isRevoked).mockResolvedValueOnce(true)
        const res = mockResponse()
        const next = mockNext()
        await authenticate(mockRequest({ headers: { authorization: `Bearer ${sign({ role: "admin" })}` } }), res, next)
        expect(res.statusCode).toBe(401)
        expect((res as any).body.message).toBe("La sesión fue cerrada")
        expect(next).not.toHaveBeenCalled()
    })

    it.each([
        ["desactivado", { status: false, role: "admin" as const }],
        ["eliminado", null],
    ])("responde 401 si el usuario fue %s, aunque el token siga vigente", async (_label, state) => {
        vi.mocked(userRepository.findAuthState).mockResolvedValue(state)
        const res = mockResponse()
        const next = mockNext()
        await authenticate(mockRequest({ headers: { authorization: `Bearer ${sign({ role: "admin" })}` } }), res, next)
        expect(res.statusCode).toBe(401)
        expect((res as any).body.message).toBe("La cuenta no está activa")
        expect(next).not.toHaveBeenCalled()
    })

    it("usa el rol actual de la base, no el del token", async () => {
        vi.mocked(userRepository.findAuthState).mockResolvedValue({ status: true, role: "employee" })
        const req = mockRequest({ headers: { authorization: `Bearer ${sign({ role: "admin" })}` } })
        await authenticate(req, mockResponse(), mockNext())
        expect((req as any).user.role).toBe("employee")
    })

    it("si falla la consulta a la base pasa el error (500), no responde 401", async () => {
        const dbError = new Error("mongo caído")
        vi.mocked(revokedTokenRepository.isRevoked).mockRejectedValueOnce(dbError)
        const res = mockResponse()
        const next = mockNext()
        await authenticate(mockRequest({ headers: { authorization: `Bearer ${sign({ role: "admin" })}` } }), res, next)
        expect(next).toHaveBeenCalledWith(dbError)
        expect(res.statusCode).not.toBe(401)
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
