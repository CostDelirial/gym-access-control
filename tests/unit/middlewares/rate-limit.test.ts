import { describe, it, expect, vi, afterEach } from "vitest"
import { EventEmitter } from "node:events"
import { createRateLimiter } from "../../../src/middlewares/rate-limit.middleware"

const fakeRes = () => {
    const res = Object.assign(new EventEmitter(), {
        statusCode: 200,
        headers: {} as Record<string, string>,
        body: undefined as unknown,
        setHeader(name: string, value: string) { res.headers[name] = value },
        status(code: number) { res.statusCode = code; return res },
        json(body: unknown) { res.body = body; return res },
    })
    return res
}
const req = (ip = "1.1.1.1") => ({ ip, body: {} }) as any

describe("createRateLimiter", () => {
    afterEach(() => vi.useRealTimers())

    it("deja pasar hasta max y luego responde 429 con Retry-After", () => {
        const limiter = createRateLimiter({ windowMs: 60_000, max: 2, message: "lento" })
        const next = vi.fn()

        limiter(req(), fakeRes() as any, next)
        limiter(req(), fakeRes() as any, next)
        const blocked = fakeRes()
        limiter(req(), blocked as any, next)

        expect(next).toHaveBeenCalledTimes(2)
        expect(blocked.statusCode).toBe(429)
        expect(blocked.body).toEqual({ success: false, message: "lento" })
        expect(blocked.headers["Retry-After"]).toBe("60")
    })

    it("cuenta por clave: otra IP no se ve afectada", () => {
        const limiter = createRateLimiter({ windowMs: 60_000, max: 1, message: "x" })
        const next = vi.fn()
        limiter(req("1.1.1.1"), fakeRes() as any, next)
        limiter(req("2.2.2.2"), fakeRes() as any, next)
        expect(next).toHaveBeenCalledTimes(2)
    })

    it("se libera al terminar la ventana", () => {
        vi.useFakeTimers()
        const limiter = createRateLimiter({ windowMs: 1000, max: 1, message: "x" })
        const next = vi.fn()
        limiter(req(), fakeRes() as any, next)
        limiter(req(), fakeRes() as any, next)
        expect(next).toHaveBeenCalledTimes(1)

        vi.advanceTimersByTime(1001)
        limiter(req(), fakeRes() as any, next)
        expect(next).toHaveBeenCalledTimes(2)
    })

    it("resetOnSuccess borra los intentos tras una respuesta exitosa", () => {
        const limiter = createRateLimiter({ windowMs: 60_000, max: 1, message: "x", resetOnSuccess: true })
        const next = vi.fn()
        const ok = fakeRes()
        limiter(req(), ok as any, next)
        ok.emit("finish")
        limiter(req(), fakeRes() as any, next)
        expect(next).toHaveBeenCalledTimes(2)
    })

    it("una respuesta fallida sí cuenta como intento", () => {
        const limiter = createRateLimiter({ windowMs: 60_000, max: 1, message: "x", resetOnSuccess: true })
        const next = vi.fn()
        const failed = fakeRes()
        limiter(req(), failed as any, next)
        failed.statusCode = 401
        failed.emit("finish")
        const blocked = fakeRes()
        limiter(req(), blocked as any, next)
        expect(blocked.statusCode).toBe(429)
    })
})
