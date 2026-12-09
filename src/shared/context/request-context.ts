import { AsyncLocalStorage } from "node:async_hooks"
import { Request, Response, NextFunction } from "express"
import type { AuditActor } from "../../modules/audit/interfaces/audit.interface"

/**
 * Datos de la petición en curso, disponibles en cualquier capa (servicios incluidos)
 * sin pasarlos como parámetro. Lo usa la auditoría para saber QUIÉN hizo cada cambio.
 */
export interface RequestContext {
    ip: string | null
    userAgent: string | null
    /** Lo llena authenticate cuando el token es válido */
    actor?: AuditActor
}

const storage = new AsyncLocalStorage<RequestContext>()

/** Debe registrarse DESPUÉS de express.json para que el contexto llegue a los controladores */
export const requestContextMiddleware = (req: Request, _res: Response, next: NextFunction): void => {
    storage.run({ ip: req.ip ?? null, userAgent: req.get("user-agent") ?? null }, next)
}

/** undefined fuera de una petición HTTP (p. ej. el job de vencimiento o el arranque) */
export const getRequestContext = (): RequestContext | undefined => storage.getStore()

export const setRequestActor = (actor: AuditActor): void => {
    const context = storage.getStore()
    if (context) context.actor = actor
}
