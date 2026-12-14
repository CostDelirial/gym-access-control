import { transactional } from "../../../shared/db/transaction"
import { env } from "../../../config/env"
import { userRepository } from "../../users/repositories/user.repository"
import { DataHasher } from "../../../shared/utils/hasher"

import { AuthResponse, AuthenticatedUser, LoginInput } from "../interfaces/auth.interface"
import { AppError } from "../../../shared/errors/app-error"
import { createAccessToken } from "../utils/access-token"
import { revokedTokenRepository } from "../repositories/revoked-token.repository"
import { AuthenticatedUserPayload } from "../interfaces/auth-request.interface"
import { disconnectSession } from "../../../realtime/notifier"
import { ANONYMOUS_ACTOR, auditService } from "../../audit/services/audit.service"

// Hash bcrypt válido (cost 10) usado cuando el usuario no existe
const DUMMY_HASH = "$2b$10$xNirMPq8t9Ep9TDl.8Hg5euj5oaoPmI0uUWhh1QiwbEkM6n4CBcp."

const buildAuthResponse = ( user: AuthenticatedUser, sessionVersion: number): AuthResponse => ({
    user,
    accessToken: createAccessToken({ ...user, sessionVersion }),
    tokenType: "Bearer",
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
})

class AuthService {
    async login(input: LoginInput): Promise<AuthResponse> {
        const email = input.email.toLowerCase()

        const user = await userRepository.findByEmail(email)

        // Siempre se compara contra un hash (real o ficticio) para que el tiempo de respuesta
        // no revele si el correo existe
        const passwordisValid = await DataHasher.comparePassword(input.password, user?.password ?? DUMMY_HASH)
        if(!user || !user.status || !passwordisValid){
            // Se guarda el motivo real en la bitácora (solo la ve el admin); al cliente se le da el mismo mensaje
            const reason = !user ? "unknown_email" : !passwordisValid ? "wrong_password" : "inactive_user"
            await auditService.record({
                action: "auth.login_failed", entity: "user", entityId: user ? user._id.toString() : null,
                actor: ANONYMOUS_ACTOR, metadata: { email, reason },
            })
            throw new AppError("Usuario o password incorrecto", 401)
        }

    const authenticatedUser: AuthenticatedUser = {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role
    }

    await auditService.record({
        action: "auth.login", entity: "user", entityId: authenticatedUser.id,
        actor: { type: "user", ...authenticatedUser },
    })
    return buildAuthResponse(authenticatedUser, user.sessionVersion ?? 0)
    }

    /**
     * Cierra la sesión del token con que se hizo la petición: queda revocado hasta su
     * vencimiento natural y se desconectan los sockets abiertos con él.
     * Las demás sesiones del mismo usuario (otros dispositivos) siguen activas.
     */
    async logout(session: AuthenticatedUserPayload): Promise<void> {
        await revokedTokenRepository.revoke(session.jti, session.id, new Date(session.exp * 1000))
        disconnectSession(session.id, session.jti)
        await auditService.record({ action: "auth.logout", entity: "user", entityId: session.id })
    }
}


// Escrituras + auditoria en una sola transaccion cuando hay replica set
transactional(AuthService, ["logout"])

export const authService = new AuthService()