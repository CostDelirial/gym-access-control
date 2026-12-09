import { Request, Response, NextFunction } from "express"
import { attendanceService } from "../services/attendance.service"
import { attendanceFiltersSchema, checkInSchema } from "../validators/attendance.validator"
import { AuthenticatedRequest } from "../../auth/interfaces/auth-request.interface"

class AttendanceController {
    async checkIn(req: Request, res: Response, next: NextFunction): Promise<void> {
        try{
            const { partnerId } = checkInSchema.parse(req.body)
            const requester = (req as AuthenticatedRequest).user
            const { attendance, access } = await attendanceService.checkIn(partnerId, {
                source: "manual",
                registeredBy: requester?.id ?? null,
            })
            res.status(201).json({
                success: true,
                message: access.hasAccess ? "Entrada permitida" : "Entrada negada",
                data: { attendance, access }
            })
        }catch(error){
            next(error)
        }
    }

    async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
        try{
            const filters = attendanceFiltersSchema.parse(req.query)
            const result = await attendanceService.getAll(filters)
            res.status(200).json({
                success: true,
                message: "Listado de entradas",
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
}

export const attendanceController = new AttendanceController()
