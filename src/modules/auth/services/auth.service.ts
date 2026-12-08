import jwt, { SignOptions } from "jsonwebtoken"

import { env } from "../../../config/env"
import { userRepository } from "../../users/repositories/user.repository"
import { userService } from "../../users/services/user.service"
import { DataHasher } from "../../../shared/utils/hasher"

import { AuthResponse, AuthenticatedUser, LoginInput, RegisterInput } from "../interfaces/auth.interface"
import { AppError } from "../../../shared/errors/app-error"

// Hash bcrypt válido (cost 10) usado cuando el usuario no existe
const DUMMY_HASH = "$2b$10$xNirMPq8t9Ep9TDl.8Hg5euj5oaoPmI0uUWhh1QiwbEkM6n4CBcp."

const createAccessToken =(user: AuthenticatedUser): string => {
    return jwt.sign({ role: user.role }, env.JWT_ACCESS_SECRET, {
        subject: user.id,
        expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"]
    })
}

const buildAuthResponse = ( user: AuthenticatedUser): AuthResponse => ({
    user,
    accessToken: createAccessToken(user),
    tokenType: "Bearer",
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
})

class AuthService {
    async register(input: RegisterInput): Promise<AuthResponse> {
        const createdUser = await userService.createUser({
            name: input.name,
            email: input.email.toLowerCase(),
            password: input.password,
        })
        const user: AuthenticatedUser = {
            id: createdUser._id.toString(),
            name: createdUser.name,
            email: createdUser.email,
            role: createdUser.role,
        }
        return buildAuthResponse(user)
    }

    async login(input: LoginInput): Promise<AuthResponse> {
        const email = input.email.toLowerCase()

        const user = await userRepository.findByEmail(email)

        // Siempre se compara contra un hash (real o ficticio) para que el tiempo de respuesta
        // no revele si el correo existe
        const passwordisValid = await DataHasher.comparePassword(input.password, user?.password ?? DUMMY_HASH)
        if(!user || !user.status || !passwordisValid){
            throw new AppError("Usuario o password incorrecto", 401)
        }

    const authenticatedUser: AuthenticatedUser = {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role
    }

    return buildAuthResponse(authenticatedUser)
    }
}


export const authService = new AuthService()