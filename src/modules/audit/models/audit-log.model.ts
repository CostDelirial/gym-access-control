import { Schema, model } from "mongoose"
import { AUDIT_ACTIONS, AUDIT_ENTITIES, IAuditLog } from "../interfaces/audit.interface"
import { USER_ROLES } from "../../users/interfaces/user.interface"
import { env } from "../../../config/env"

/** Segundos que vive un registro de auditoría antes de que MongoDB lo borre (TTL) */
export const AUDIT_RETENTION_SECONDS = env.AUDIT_RETENTION_DAYS * 24 * 60 * 60

const actorSchema = new Schema({
    type: { type: String, enum: ["user", "system", "anonymous"], required: true },
    id: { type: String, default: null },
    name: { type: String, default: null },
    email: { type: String, default: null },
    role: { type: String, enum: [...USER_ROLES, null], default: null },
}, { _id: false })

const auditLogSchema = new Schema<IAuditLog>({
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    entity: { type: String, enum: AUDIT_ENTITIES, required: true },
    entityId: { type: String, default: null },
    actor: { type: actorSchema, required: true },
    changes: { type: Schema.Types.Mixed, default: null },
    snapshot: { type: Schema.Types.Mixed, default: null },
    metadata: { type: Schema.Types.Mixed, default: null },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, strict: true })

// Retención: MongoDB borra solo los registros más viejos que AUDIT_RETENTION_DAYS (6 meses por defecto).
// También sirve para listar por fecha (un índice de un campo se recorre en ambos sentidos)
auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: AUDIT_RETENTION_SECONDS })
// Historial de un registro concreto
auditLogSchema.index({ entity: 1, entityId: 1, createdAt: -1 })
// Lo que hizo un usuario
auditLogSchema.index({ "actor.id": 1, createdAt: -1 })
auditLogSchema.index({ action: 1, createdAt: -1 })

// La bitácora es de solo escritura: ninguna operación de Mongoose puede modificarla ni borrarla
const forbidden = function (): never {
    throw new Error("La bitácora de auditoría no se puede modificar ni borrar")
}
for (const operation of ["updateOne", "updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne", "findOneAndDelete", "deleteOne", "deleteMany"] as const) {
    auditLogSchema.pre(operation, forbidden)
}

export const AuditLogModel = model<IAuditLog>("AuditLog", auditLogSchema)
