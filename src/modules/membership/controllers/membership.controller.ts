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
                message: "La membrecia se creo correctamente",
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
                mesasge: "Historial de membresias del usuario",
                data: memberships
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
                message: "Historial ded membresias",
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

            const memberships = await membershipService.getAll(filters)
            res.status(200).json({
                success: true,
                message: "listado de membresias",
                data: memberships
            })
        }catch(error){
            next(error)
        }
    }

}

export const membershipController = new MembershipController()