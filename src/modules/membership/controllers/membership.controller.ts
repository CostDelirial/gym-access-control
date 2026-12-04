import { Request, Response, NextFunction } from "express"
import { membershipService } from "../services/membership.service"
import { createMembershipSchema } from "../validators/membership.validator"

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
}

export const membershipController = new MembershipController()