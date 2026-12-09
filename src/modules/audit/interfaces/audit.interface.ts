import { UserRole } from "../../users/interfaces/user.interface"

export const AUDIT_ENTITIES = ["user", "partner", "membership"] as const
export type AuditEntity = (typeof AUDIT_ENTITIES)[number]

/** Catálogo de acciones auditadas: <entidad>.<acción> */
export const AUDIT_ACTIONS = [
    "auth.login",
    "auth.login_failed",
    "auth.logout",
    "user.created",
    "user.updated",
    "user.role_changed",
    "user.activated",
    "user.deactivated",
    "partner.created",
    "partner.updated",
    "partner.activated",
    "partner.deactivated",
    "partner.deleted",
    "membership.created",
    "membership.cancelled",
    "membership.expired",
] as const
export type AuditAction = (typeof AUDIT_ACTIONS)[number]

/**
 * Quién hizo el cambio, copiado al momento de la acción (si después le cambian
 * el nombre o el rol, el registro conserva cómo era entonces).
 * system = el propio servidor (job de vencimiento, admin inicial). anonymous = sin sesión (login fallido).
 */
export interface AuditActor {
    type: "user" | "system" | "anonymous"
    id: string | null
    name: string | null
    email: string | null
    role: UserRole | null
}

export type AuditChanges = Record<string, { from: unknown, to: unknown }>

export interface IAuditLog {
    action: AuditAction
    entity: AuditEntity
    /** Id del registro afectado (null en un login fallido con correo inexistente) */
    entityId: string | null
    actor: AuditActor
    /** Solo los campos que cambiaron, con su valor anterior y nuevo */
    changes: AuditChanges | null
    /** Copia del registro al crearlo o borrarlo */
    snapshot: Record<string, unknown> | null
    metadata: Record<string, unknown> | null
    ip: string | null
    userAgent: string | null
    createdAt: Date
}

export interface IRecordAudit {
    action: AuditAction
    entity: AuditEntity
    entityId: string | null
    changes?: AuditChanges | null
    snapshot?: unknown
    metadata?: Record<string, unknown> | null
    /** Por defecto: el usuario de la petición en curso, o system fuera de una petición */
    actor?: AuditActor
}

export interface IAuditFilters {
    action?: AuditAction
    entity?: AuditEntity
    entityId?: string
    actorId?: string
    from?: Date
    to?: Date
    page: number
    limit: number
}
