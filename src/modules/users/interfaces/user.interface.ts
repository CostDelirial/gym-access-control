export const USER_ROLES = ["employee", "admin", "user"] as const

export type UserRole = (typeof USER_ROLES)[number]

export const isUserRole = (value: unknown): value is UserRole =>
    typeof value === "string" && (USER_ROLES as readonly string[]).includes(value)

export interface IUser {
    _id: string
    name: string
    email: string
    password: string
    status: boolean
    role: UserRole
    /** Clave de la foto en disco (`users/<uuid>.webp`); se descarga con GET /users/:id/photo */
    photoUrl?: string | null
    /** Sube con cada cambio de contraseña: invalida los tokens emitidos antes */
    sessionVersion?: number
    createdAt: Date
}
