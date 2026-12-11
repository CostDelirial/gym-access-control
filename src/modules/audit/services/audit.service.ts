import { Types } from "mongoose"
import { auditRepository } from "../repositories/audit.repository"
import { AuditActor, IAuditFilters, IRecordAudit } from "../interfaces/audit.interface"
import { toSnapshot } from "../utils/audit-diff"
import { getRequestContext } from "../../../shared/context/request-context"
import { AppError } from "../../../shared/errors/app-error"
import { logger } from "../../../shared/utils/logger"
import { notify } from "../../../realtime/notifier"
import { SOCKET_EVENTS, AUDIENCES } from "../../../realtime/events"
import { inTransaction } from "../../../shared/db/transaction"

export const SYSTEM_ACTOR: AuditActor = { type: "system", id: null, name: "Sistema", email: null, role: null }
export const ANONYMOUS_ACTOR: AuditActor = { type: "anonymous", id: null, name: null, email: null, role: null }

const buildLog = (entry: IRecordAudit) => {
    const context = getRequestContext()
    return {
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId,
        // Dentro de una petición: el usuario autenticado (o anónimo si no hay sesión).
        // Fuera de una petición (job, arranque): el sistema
        actor: entry.actor ?? context?.actor ?? (context ? ANONYMOUS_ACTOR : SYSTEM_ACTOR),
        changes: entry.changes ?? null,
        snapshot: toSnapshot(entry.snapshot),
        metadata: entry.metadata ?? null,
        ip: context?.ip ?? null,
        userAgent: context?.userAgent ?? null,
    }
}

class AuditService {
    /**
     * Registra una acción en la bitácora, después de guardar el cambio.
     * - Dentro de una transacción (replica set): si la bitácora falla, lanza y se revierte
     *   también el cambio. Así nunca queda un cambio sin su registro.
     * - Sin transacción (desarrollo standalone): no lanza; el error queda en el log.
     */
    async record(entry: IRecordAudit): Promise<void> {
        await this.recordMany([entry])
    }

    async recordMany(entries: IRecordAudit[]): Promise<void> {
        if (entries.length === 0) return
        try {
            const logs = await auditRepository.createMany(entries.map(buildLog))
            for (const log of logs) notify(SOCKET_EVENTS.AUDIT_CREATED, log, { roles: AUDIENCES.audit })
        } catch (error) {
            if (inTransaction()) throw error
            logger.error({ err: error, actions: entries.map((e) => e.action) }, "No se pudo guardar en la bitácora de auditoría")
        }
    }

    async getAll(filters: IAuditFilters){
        return auditRepository.findAll(filters)
    }

    async getById(id: string){
        if (!Types.ObjectId.isValid(id)) {
            throw new AppError("El ID del registro de auditoría no es válido", 400)
        }
        const log = await auditRepository.findById(id)
        if (!log) {
            throw new AppError("El registro de auditoría no existe", 404)
        }
        return log
    }
}

export const auditService = new AuditService()
