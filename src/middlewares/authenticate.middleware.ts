import { Request, Response, NextFunction} from "express"

import { AuthenticatedRequest } from "../modules/auth/interfaces/auth-request.interface"
import { verifyAccessToken } from "../modules/auth/utils/access-token"

export const authenticate = (req: Request, res: Response, next: NextFunction): void => {
    const authorization = req.headers.authorization
    const token = authorization?.startsWith("Bearer ") ? authorization.slice(7).trim() : ""

    if(!token) {
        res.status(401).json({
            success: false,
            message: "Se requiere autenticacion por token"
        })
        return
    }

    try{
        (req as AuthenticatedRequest).user = verifyAccessToken(token)
    }catch{
        res.status(401).json({
            success: false,
            message: "Incorrecto o expiro el token"
        })
        return
    }

    next()
}
