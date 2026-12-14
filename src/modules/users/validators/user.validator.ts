import { z } from "zod"
import { USER_ROLES } from "../interfaces/user.interface"
import { passwordToCompare, strongPassword } from "../../../shared/validators/password"
import { formBoolean } from "../../../shared/validators/form-fields"

const myProfileFieldsSchema = z.object({
    name: z.string().trim().min(3).max(50).optional(),
    email: z.string().trim().email().max(254).optional(),
    password: strongPassword.optional(),
    // Con un token robado no se debe poder tomar la cuenta: cambiar correo o contraseña exige la actual
    currentPassword: passwordToCompare.optional(),
}).strict()

const requiresCurrentPassword = <T extends z.ZodType<{ email?: string, password?: string, currentPassword?: string }>>(schema: T) =>
    schema.refine((data) => (data.email === undefined && data.password === undefined) || data.currentPassword !== undefined, {
        message: "Para cambiar el correo o la contraseña escribe tu contraseña actual",
        path: ["currentPassword"],
    })

/** PATCH /users/me sin foto: al menos un campo */
export const updateMyProfileSchema = requiresCurrentPassword(myProfileFieldsSchema
    .refine((data) => data.name !== undefined || data.email !== undefined || data.password !== undefined, {message: "al menos un elemento es requerido"}))

/** PATCH /users/me con foto: los campos son opcionales */
export const updateMyProfileWithPhotoSchema = requiresCurrentPassword(myProfileFieldsSchema)

export const createUserSchema = z.object({
    name: z.string().trim().min(3).max(50),
    email: z.string().trim().email().max(254),
    password: strongPassword,
    role: z.enum(USER_ROLES).default("user"),
    status: formBoolean(z.boolean()).optional(),
}).strict()

export const updateUserFieldsSchema = z.object({
    name: z.string().trim().min(3).max(50).optional(),
    email: z.string().trim().email().max(254).optional(),
    password: strongPassword.optional(),
    status: formBoolean(z.boolean()).optional(),
    role: z.enum(USER_ROLES).optional()
}).strict()

/** PATCH /users/:id sin foto: al menos un campo */
export const updateUserSchema = updateUserFieldsSchema.refine(
    (data) => Object.keys(data).length > 0,
    {
        message: "Se debe proporcionar al menos un campo para actualizar.",
    }
)

export const userIdSchema = z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Formato de ID de usuario inválido"),
})