import { Request, Response, NextFunction } from "express"
import { dashboardService } from "../services/dashboard.service"
import { dashboardSummarySchema } from "../validators/dashboard.validator"

class DashboardController {
    async getSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
        try{
            const { expiringDays } = dashboardSummarySchema.parse(req.query)
            const summary = await dashboardService.getSummary(expiringDays)
            res.status(200).json({
                success: true,
                message: "Resumen del gimnasio",
                data: summary
            })
        }catch(error){
            next(error)
        }
    }
}

export const dashboardController = new DashboardController()
