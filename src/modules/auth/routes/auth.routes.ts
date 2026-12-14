import { Router } from "express"
import { authControler } from "../controllers/auth.controller"
import { createRateLimiter } from "../../../middlewares/rate-limit.middleware"
import { env } from "../../../config/env"
import { authenticate } from "../../../middlewares/authenticate.middleware"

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

// Password spraying: muchos correos distintos desde la misma IP. Solo cuentan los fallos,
// así una recepción con varios empleados detrás de la misma IP no se bloquea
export const loginIpRateLimiter = createRateLimiter({
    windowMs: WINDOW_MS,
    max: env.LOGIN_IP_RATE_LIMIT_MAX,
    message: "Demasiados intentos de inicio de sesión desde esta red, intenta más tarde",
    countFailuresOnly: true,
})

// No hay registro público: el primer admin se crea al arrancar (ver bootstrap/initial-admin.ts)
// y los demás usuarios los da de alta un admin o employee en POST /users

router.post("/login", loginIpRateLimiter, loginRateLimiter, (req, res, next) => authControler.login(req,res,next))

// Cierra la sesión del token enviado en Authorization
router.post("/logout", authenticate, (req, res, next) => authControler.logout(req,res,next))

export default router
