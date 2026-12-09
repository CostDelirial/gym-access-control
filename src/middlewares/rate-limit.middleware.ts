import { Request, Response, NextFunction } from "express"

interface RateLimitOptions {
    windowMs: number
    max: number
    message: string
    /** Qué se cuenta junto: por defecto la IP */
    key?: (req: Request) => string
    /** Si la respuesta fue exitosa (< 400) se borran los intentos de esa clave */
    resetOnSuccess?: boolean
}

interface Hit {
    count: number
    resetAt: number
}

export interface RateLimiter {
    (req: Request, res: Response, next: NextFunction): void
    /** Borra todos los contadores (útil en pruebas) */
    reset: () => void
}

/**
 * Limitador en memoria de ventana fija. Suficiente para una sola instancia del servidor;
 * si se despliegan varias, habría que mover los contadores a Redis.
 * Detrás de un proxy (nginx) hay que configurar app.set("trust proxy", ...) para que req.ip sea real.
 */
export const createRateLimiter = (options: RateLimitOptions): RateLimiter => {
    const hits = new Map<string, Hit>()
    const keyOf = options.key ?? ((req: Request) => req.ip ?? "unknown")

    // Limpieza periódica para que el mapa no crezca sin límite
    const cleanup = setInterval(() => {
        const now = Date.now()
        for (const [key, hit] of hits) if (hit.resetAt <= now) hits.delete(key)
    }, options.windowMs)
    cleanup.unref()

    const limiter = ((req: Request, res: Response, next: NextFunction): void => {
        const key = keyOf(req)
        const now = Date.now()
        let hit = hits.get(key)
        if (!hit || hit.resetAt <= now) {
            hit = { count: 0, resetAt: now + options.windowMs }
            hits.set(key, hit)
        }

        if (hit.count >= options.max) {
            res.setHeader("Retry-After", Math.ceil((hit.resetAt - now) / 1000).toString())
            res.status(429).json({ success: false, message: options.message })
            return
        }

        hit.count++
        if (options.resetOnSuccess) {
            res.on("finish", () => {
                if (res.statusCode < 400) hits.delete(key)
            })
        }
        next()
    }) as RateLimiter

    limiter.reset = () => hits.clear()
    return limiter
}
