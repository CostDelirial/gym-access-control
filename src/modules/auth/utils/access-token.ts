import { randomUUID } from "node:crypto"
import jwt, { JwtPayload, SignOptions } from "jsonwebtoken"
import { env } from "../../../config/env"
import { AuthenticatedUserPayload } from "../interfaces/auth-request.interface"
import { isUserRole, UserRole } from "../../users/interfaces/user.interface"
import { revokedTokenRepository } from "../repositories/revoked-token.repository"
import { userRepository } from "../../users/repositories/user.repository"

/** Cada token lleva un id único (jti) para poder cerrarlo con logout */
export const createAccessToken = (user: { id: string, role: UserRole }): string =>
    jwt.sign({ role: user.role }, env.JWT_ACCESS_SECRET, {
        subject: user.id,
        jwtid: randomUUID(),
        expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"]
    })

/** Valida firma, vencimiento y formato. NO consulta la base (ver checkSession) */
export const verifyAccessToken = (token: string): AuthenticatedUserPayload => {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtPayload

    if (
        typeof decoded.sub !== "string" ||
        !isUserRole(decoded.role) ||
        typeof decoded.jti !== "string" ||
        typeof decoded.exp !== "number"
    ) {
        throw new Error("Token con formato inválido")
    }

    return { id: decoded.sub, role: decoded.role, jti: decoded.jti, exp: decoded.exp }
}

/** El token es válido pero la sesión ya no: logout, usuario desactivado o eliminado */
export class SessionError extends Error {}

/**
 * Comprueba en la base que la sesión siga vigente:
 * - el token no se cerró con logout;
 * - el usuario existe y está activo (status true).
 * Devuelve el payload con el rol ACTUAL de la base, así un cambio de rol aplica de inmediato.
 * Lanza SessionError en esos casos; un fallo de la base se propaga tal cual (debe ser 500).
 */
export const checkSession = async (payload: AuthenticatedUserPayload): Promise<AuthenticatedUserPayload> => {
    const [revoked, user] = await Promise.all([
        revokedTokenRepository.isRevoked(payload.jti),
        userRepository.findAuthState(payload.id),
    ])
    if (revoked) throw new SessionError("La sesión fue cerrada")
    if (!user || !user.status) throw new SessionError("La cuenta no está activa")
    return { ...payload, role: user.role, name: user.name, email: user.email }
}

/** Verificación completa (token + sesión). La usa Socket.IO */
export const authenticateToken = async (token: string): Promise<AuthenticatedUserPayload> =>
    checkSession(verifyAccessToken(token))
