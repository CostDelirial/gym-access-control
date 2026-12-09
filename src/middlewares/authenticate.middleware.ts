import { Request, Response, NextFunction} from "express"

import { AuthenticatedRequest, AuthenticatedUserPayload } from "../modules/auth/interfaces/auth-request.interface"
import { verifyAccessToken } from "../modules/auth/utils/access-token"
import { revokedTokenRepository } from "../modules/auth/repositories/revoked-token.repository"

export const authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authorization = req.headers.authorization
    const token = authorization?.startsWith("Bearer ") ? authorization.slice(7).trim() : ""

    if(!token) {
        res.status(401).json({
            success: false,
            message: "Se requiere autenticacion por token"
        })
        return
    }

    let user: AuthenticatedUserPayload
    try{
        user = verifyAccessToken(token)
    }catch{
        res.status(401).json({
            success: false,
            message: "Incorrecto o expiro el token"
        })
        return
    }

    // Sesión cerrada con logout. Si la consulta falla, es un error del servidor (500), no del token
    try{
        if(await revokedTokenRepository.isRevoked(user.jti)){
            res.status(401).json({ success: false, message: "La sesión fue cerrada" })
            return
        }
    }catch(error){
        next(error)
        return
    }

    (req as AuthenticatedRequest).user = user
    next()
}
