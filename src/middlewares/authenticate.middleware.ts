import { Request, Response, NextFunction} from "express"

import { AuthenticatedRequest, AuthenticatedUserPayload } from "../modules/auth/interfaces/auth-request.interface"
import { checkSession, SessionError, verifyAccessToken } from "../modules/auth/utils/access-token"
import { setRequestActor } from "../shared/context/request-context"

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

    // Sesión cerrada con logout, o usuario desactivado/eliminado.
    // Si la consulta a la base falla, es un error del servidor (500), no del token
    try{
        user = await checkSession(user)
    }catch(error){
        if(error instanceof SessionError){
            res.status(401).json({ success: false, message: error.message })
            return
        }
        next(error)
        return
    }

    (req as AuthenticatedRequest).user = user
    // Para la auditoría: quién hace esta petición
    setRequestActor({ type: "user", id: user.id, name: user.name ?? null, email: user.email ?? null, role: user.role })
    next()
}
