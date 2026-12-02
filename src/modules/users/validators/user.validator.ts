import { z } from "zod"
import { USER_ROLES } from "../interfaces/user.interface"

export const updateMyProfileSchema = z.object({
    name: z.string().trim().min(3).max(50).optional(),
    email: z.string().trim().email().max(254).optional(),
    password: z.string().min(8).max(72).optional()
})
.strict()
.refine( (data) => Object.keys(data).length > 0, {message: "al menos un elemento es requerido"})

export const createUserSchema = z.object({
    name: z.string().trim().min(3).max(50),
    email: z.string().trim().email().max(254),
    password: z.string().min(8).max(72).regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/, "La contraseña debe contener al menos una letra mayúscula, una letra minúscula, un número y un carácter especial"),
    role: z.enum(USER_ROLES).default("user"),
    status: z.boolean().optional(),
}).strict()

export const updateUserSchema = z.object({
    name: z.string().trim().min(3).max(50).optional(),
    email: z.string().trim().email().max(254).optional(),
    password: z.string().min(8).max(72).optional(),
    status: z.boolean().optional(),
    role: z.enum(USER_ROLES).optional()
}).strict().refine(
    (data) => Object.keys(data).length > 0,
    {
        message: "Se debe proporcionar al menos un campo para actualizar.",
    }
)

export const userIdSchema = z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Formato de ID de usuario inválido"),
})