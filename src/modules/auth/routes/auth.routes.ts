import { Router } from "express"
import { authControler } from "../controllers/auth.controller"
import { createRateLimiter } from "../../../middlewares/rate-limit.middleware"
import { env } from "../../../config/env"

const router = Router()

const WINDOW_MS = env.LOGIN_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000

// Fuerza bruta: se cuentan los intentos por correo + IP; un login correcto reinicia el contador
export const loginRateLimiter = createRateLimiter({
    windowMs: WINDOW_MS,
    max: env.LOGIN_RATE_LIMIT_MAX,
    message: "Demasiados intentos de inicio de sesión, intenta más tarde",
    key: (req) => `${req.ip}|${String(req.body?.email ?? "").trim().toLowerCase()}`,
    resetOnSuccess: true,
})

// Evita la creación masiva de cuentas desde una misma IP
export const registerRateLimiter = createRateLimiter({
    windowMs: WINDOW_MS,
    max: env.LOGIN_RATE_LIMIT_MAX,
    message: "Demasiados registros desde esta red, intenta más tarde",
})

router.post("/register", registerRateLimiter, (req, res, next) => authControler.register(req,res,next))

router.post("/login", loginRateLimiter, (req, res, next) => authControler.login(req,res,next))

export default router
