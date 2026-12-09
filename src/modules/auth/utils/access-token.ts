import { randomUUID } from "node:crypto"
import jwt, { JwtPayload, SignOptions } from "jsonwebtoken"
import { env } from "../../../config/env"
import { AuthenticatedUserPayload } from "../interfaces/auth-request.interface"
import { isUserRole, UserRole } from "../../users/interfaces/user.interface"
import { revokedTokenRepository } from "../repositories/revoked-token.repository"

/** Cada token lleva un id único (jti) para poder cerrarlo con logout */
export const createAccessToken = (user: { id: string, role: UserRole }): string =>
    jwt.sign({ role: user.role }, env.JWT_ACCESS_SECRET, {
        subject: user.id,
        jwtid: randomUUID(),
        expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"]
    })

/** Valida firma, vencimiento y formato. NO consulta si se cerró la sesión (ver authenticateToken) */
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

export class TokenRevokedError extends Error {
    constructor(){ super("La sesión fue cerrada") }
}

/**
 * Verificación completa para HTTP y sockets: token válido Y sesión no cerrada.
 * Lanza TokenRevokedError si se hizo logout con ese token; otros errores si es inválido o expiró.
 */
export const authenticateToken = async (token: string): Promise<AuthenticatedUserPayload> => {
    const user = verifyAccessToken(token)
    if (await revokedTokenRepository.isRevoked(user.jti)) throw new TokenRevokedError()
    return user
}
