import { Request, Response, NextFunction } from "express"
import { membershipService } from "../services/membership.service"
import { createMembershipSchema,getMembershipByIdSchema, getMembershipsSchema } from "../validators/membership.validator"
import { getByPartnerId } from "../../partner/validators/partner.validator"

class MembershipController {
    async createMembership( req: Request, res: Response, next: NextFunction):Promise<void>{
        try{
            const input = createMembershipSchema.parse(req.body)
            const membership = await membershipService.create(input)
            res.status(201).json({
                success: true,
                message: "La membresía se creó correctamente",
                data: membership
            })
        }catch(error){
            next(error)
        }
    }

    async getByPartnerId( req: Request, res: Response, next: NextFunction):Promise<void>{
        try{

            const { partnerId } = getByPartnerId.parse({partnerId: req.params.partnerId})
            const memberships = await membershipService.getByPartner(partnerId)
            res.status(200).json({
                success: true,
                message: "Historial de membresías del socio",
                data: memberships
            })
        }catch(error){
            next(error)
        }
    }

    async getAccessStatus( req: Request, res: Response, next: NextFunction):Promise<void>{
        try{
            const { partnerId } = getByPartnerId.parse({partnerId: req.params.partnerId})
            const access = await membershipService.getAccessStatus(partnerId)
            res.status(200).json({
                success: true,
                message: access.hasAccess ? "El socio tiene acceso" : "El socio no tiene acceso",
                data: access
            })
        }catch(error){
            next(error)
        }
    }

    async getMemberships(req: Request, res: Response, next: NextFunction):Promise<void>{
        try{
            const { membershipId } = getMembershipByIdSchema.parse({membershipId: req.params.membershipId})
             const memberships = await membershipService.getMembershipId(membershipId)
            res.status(200).json({
                success: true,
                message: "Detalle de la membresía",
                data: memberships
            })
        }catch(error){
            next(error)
        }
    }

    async cancelMembership(req: Request, res: Response, next: NextFunction){
        try{
            const { membershipId } = getMembershipByIdSchema.parse({ membershipId: req.params.membershipId })

            const membership = await membershipService.cancelMembership(membershipId)

            res.status(200).json({
                success: true,
                message: "La membresia fue cancelada correctamente",
                data: membership
            })
        }catch(error){
            next(error)
        }
    }

    async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
        try{
            const filters = getMembershipsSchema.parse(req.query)

            const result = await membershipService.getAll(filters)
            res.status(200).json({
                success: true,
                message: "listado de membresias",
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

export const membershipController = new MembershipController()