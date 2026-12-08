import { vi } from "vitest"
import type { Request, Response, NextFunction } from "express"

/** Crea un Response falso que registra status y json */
export const mockResponse = () => {
    const res = {
        statusCode: 200,
        body: undefined as unknown,
        headersSent: false,
        status: vi.fn(function (this: any, code: number) { this.statusCode = code; return this }),
        json: vi.fn(function (this: any, body: unknown) { this.body = body; return this }),
    }
    return res as unknown as Response & { statusCode: number; body: any }
}

export const mockRequest = (overrides: Partial<Request> & Record<string, unknown> = {}) =>
    ({ headers: {}, params: {}, query: {}, body: {}, method: "GET", originalUrl: "/", ...overrides }) as unknown as Request

export const mockNext = () => vi.fn() as unknown as NextFunction & ReturnType<typeof vi.fn>
