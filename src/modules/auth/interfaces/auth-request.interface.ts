import { Request } from "express"
import { UserRole } from "../../users/interfaces/user.interface"

export interface AuthenticatedUserPayload {
    id: string
    role: UserRole
    /** Id único del token (sesión); se usa para el logout */
    jti: string
    /** Vencimiento del token, en segundos desde epoch */
    exp: number
    /** Datos actuales de la base (los llena checkSession) */
    name?: string
    email?: string
}

export interface AuthenticatedRequest extends Request {
    user?: AuthenticatedUserPayload
}