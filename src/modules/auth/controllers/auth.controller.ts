import { Request, Response, NextFunction } from "express"

import { authService } from "../services/auth.service"
import { loginSchema } from "../validators/auth.validator"
import { AuthenticatedRequest } from "../interfaces/auth-request.interface"

class AuthController { 
async login( req: Request, res: Response, next: NextFunction):Promise<void> {
    try {
        const input = loginSchema.parse(req.body)
        const result = await authService.login(input)

        res.status(200).json({
            success: true,
            data: result
        })
    } catch(error) {
        next(error)
    }
}

async logout(req: Request, res: Response, next: NextFunction):Promise<void> {
    try {
        await authService.logout((req as AuthenticatedRequest).user!)
        res.status(200).json({
            success: true,
            message: "Sesión cerrada"
        })
    } catch(error) {
        next(error)
    }
}
}

export const authControler = new AuthController()