import { AuditLogModel } from "../models/audit-log.model"
import { IAuditFilters, IAuditLog } from "../interfaces/audit.interface"

type NewAuditLog = Omit<IAuditLog, "createdAt">

class AuditRepository {
    async create(data: NewAuditLog){
        const log = await AuditLogModel.create(data)
        return log.toObject()
    }

    async createMany(data: NewAuditLog[]){
        if (data.length === 0) return []
        const logs = await AuditLogModel.insertMany(data)
        return logs.map((log) => log.toObject())
    }

    async findAll(filters: IAuditFilters){
        const { action, entity, entityId, actorId, from, to, page, limit } = filters

        const query: Record<string, unknown> = {}
        if (action) query.action = action
        if (entity) query.entity = entity
        if (entityId) query.entityId = entityId
        if (actorId) query["actor.id"] = actorId
        if (from || to) {
            query.createdAt = {
                ...(from ? { $gte: from } : {}),
                ...(to ? { $lt: to } : {}),
            }
        }

        const [data, total] = await Promise.all([
            AuditLogModel.find(query)
                .sort({ createdAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            AuditLogModel.countDocuments(query),
        ])
        return { data, total }
    }

    async findById(id: string){
        return AuditLogModel.findById(id).lean()
    }
}

export const auditRepository = new AuditRepository()
