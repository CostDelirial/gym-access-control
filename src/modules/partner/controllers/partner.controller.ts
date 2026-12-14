import { Request, Response, NextFunction } from "express"
import { partnerService } from "../services/partner.service"

import { createdPartnerSchema,createPartnerWithMembershipSchema,updatePartnerSchema, updatePartnerFieldsSchema, partnerFiltersSchema, partnerSearchSchema } from "../validators/partner.validator"
import { AppError } from "../../../shared/errors/app-error"
import { partnerPhotos } from "../../../shared/storage/photo-storage"

class PartnerController {
 async createPartner(req: Request, res: Response, next: NextFunction):Promise<void>{
    try{
        const validatedData = createdPartnerSchema.parse(req.body)
        // req.file existe solo si llegó como multipart/form-data con el campo "photo"
        const partner = await partnerService.createPartner(validatedData, req.file?.buffer)
        res.status(201).json({
            success: true,
            message: "El socio se creó correctamente",
            data: partner
        })
    }catch(error){
        next(error)
    }
 }

 async createPartnerWithMembership(req: Request, res: Response, next: NextFunction):Promise<void>{
    try{
        const validatedData = createPartnerWithMembershipSchema.parse(req.body)
        const result = await partnerService.createPartnerWithMembership(validatedData, req.file?.buffer)
        res.status(201).json({
            success: true,
            message: "El socio y su membresía se registraron correctamente",
            data: result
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

 async searchPartners(req: Request, res: Response, next: NextFunction):Promise<void>{
    try{
        const filters = partnerSearchSchema.parse(req.query)
        const partners = await partnerService.searchPartners(filters)
        res.status(200).json({
            success: true,
            message: "Resultados de la búsqueda",
            data: partners
        })
    }catch(error){
        next(error)
    }
 }

 async getPartnerById(req: Request<{id: string}>, res: Response, next: NextFunction):Promise<void>{
    try{
        const partner = await partnerService.getPartnerById(req.params.id)
        res.status(200).json({
            success: true,
            message: "Detalle del socio",
            data: partner
        })
    }catch(error){
        next(error)
    }
 }

 async deletePartner(req: Request<{id: string}>, res: Response, next: NextFunction):Promise<void>{
    try{
        const partner = await partnerService.deletePartner(req.params.id)
        res.status(200).json({
            success: true,
            message: "El socio fue eliminado correctamente",
            data: partner
        })
    }catch(error){
        next(error)
    }
 }

 async updatePartner(req: Request<{id: string}>, res: Response, next: NextFunction):Promise<void>{
    try{
        const id = req.params.id
        if(!id || !id.trim()){
            throw new AppError("Id del socio no proporcionado",400)
        }
        // Con foto los demás campos son opcionales; sin foto debe venir al menos uno
        const data = (req.file ? updatePartnerFieldsSchema : updatePartnerSchema).parse(req.body ?? {})
        const updatePertner = await partnerService.updatePartner(id, data, req.file?.buffer)
        res.status(200).json({
            success: true,
            message: "El socio se actualizo correctamente",
            data: updatePertner
        })
    }catch(error){
        next(error)
    }
 }

 async getPhoto(req: Request<{id: string}>, res: Response, next: NextFunction):Promise<void>{
    try{
        const partner = await partnerService.getPartnerById(req.params.id)
        await partnerPhotos.send(res, partner.photoUrl)
    }catch(error){
        next(error)
    }
 }

 async removePhoto(req: Request<{id: string}>, res: Response, next: NextFunction):Promise<void>{
    try{
        const partner = await partnerService.removePhoto(req.params.id)
        res.status(200).json({
            success: true,
            message: "Se quitó la foto del socio",
            data: partner
        })
    }catch(error){
        next(error)
    }
 }

 async activePartner(req: Request<{id: string}>, res: Response, next: NextFunction):Promise<void>{
    try{
        const id = req.params.id
        if(!id || !id.trim()){
            throw new AppError("Id del socio no proporcionado",400)
        }
        const partner = await partnerService.activatePartner(id)

        res.status(200).json({
            success: true,
            message: "El socio fue reactivado correctamente",
            data: partner
        })
    }catch(error){
        next(error)
    }
 }
 async desactivePartner(req: Request<{id: string}>, res: Response, next: NextFunction):Promise<void>{
    try{
        const id = req.params.id
        if(!id || !id.trim()){
            throw new AppError("Id del socio no proporcionado",400)
        }
        const partner = await partnerService.desactivePartner(id)   
        res.status(200).json({
            success: true,
            message: "El socio fue desactivado correctamente",
            data: partner
        })
    }catch(error){
        next(error)
    }    
 
}
}
export const partnerController = new PartnerController()