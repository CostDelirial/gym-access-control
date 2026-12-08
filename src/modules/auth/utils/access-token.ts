import jwt, { JwtPayload } from "jsonwebtoken"
import { env } from "../../../config/env"
import { AuthenticatedUserPayload } from "../interfaces/auth-request.interface"
import { isUserRole } from "../../users/interfaces/user.interface"


export const verifyAccessToken = (token: string): AuthenticatedUserPayload => {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtPayload

    if (typeof decoded.sub !== "string" || !isUserRole(decoded.role)) {
        throw new Error("Token con formato inválido")
    }

    return { id: decoded.sub, role: decoded.role }
}
