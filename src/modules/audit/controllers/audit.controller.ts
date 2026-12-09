import { Request, Response, NextFunction } from "express"
import { auditService } from "../services/audit.service"
import { auditFiltersSchema, auditIdSchema } from "../validators/audit.validator"
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "../interfaces/audit.interface"

class AuditController {
    async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
        try{
            const filters = auditFiltersSchema.parse(req.query)
            const result = await auditService.getAll(filters)
            res.status(200).json({
                success: true,
                message: "Bitácora de auditoría",
                data: result.data,
                pagination: {
                    total: result.total,
                    page: filters.page,
                    limit: filters.limit,
                    totalPages: Math.ceil(result.total / filters.limit)
                }
            })
        }catch(error){
            next(error)
        }
    }

    async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
        try{
            const { id } = auditIdSchema.parse({ id: req.params.id })
            const log = await auditService.getById(id)
            res.status(200).json({ success: true, message: "Detalle del registro de auditoría", data: log })
        }catch(error){
            next(error)
        }
    }

    /** Valores posibles de los filtros, para armar los selectores del front */
    getCatalog(_req: Request, res: Response): void {
        res.status(200).json({
            success: true,
            message: "Catálogo de la bitácora",
            data: { actions: AUDIT_ACTIONS, entities: AUDIT_ENTITIES }
        })
    }
}

export const auditController = new AuditController()
