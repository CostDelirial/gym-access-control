import { Request, Response, NextFunction } from "express"
import { partnerService } from "../services/partner.service"

import { createdPartnerSchema,updatePartnerSchema, partnerFiltersSchema } from "../validators/parter.validator"
import { AppError } from "../../../shared/errors/app-error"

class PartnerController {
 async createPartner(req: Request, res: Response, next: NextFunction):Promise<void>{
    try{
        const validatedData = createdPartnerSchema.parse(req.body)
        const partner = await partnerService.createPartner(validatedData)
        res.status(201).json({
            success: true,
            message: "EL socio se creo correctamente",
            data: partner
        })
    }catch(error){
        next(error)
    }
 }

 async getPartners(req: Request, res: Response, next: NextFunction):Promise<void>{
    try{
        const filters = partnerFiltersSchema.parse(req.query)
        const result = await partnerService.getParners(filters)

        res.status(200).json({
            success: true,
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

export const partnerController = new PartnerController()