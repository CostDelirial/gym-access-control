import { UserRole } from "../../users/interfaces/user.interface"

export interface LoginInput {
    email: string
    password: string
}

export interface AuthenticatedUser {
    id: string
    name: string
    email: string
    role: UserRole
}

export interface AuthResponse {
    user: AuthenticatedUser
    accessToken: string
    tokenType: "Bearer"
    expiresIn: string
}