import { z } from "zod"


export const createdPartnerSchema = z.object({
    name: z.string().trim().min(3,"El nombnre debe tener al menos 3 caracteres ").max(80,"El nombre no puede superar 80 caracteres"),
    lastName: z.string().trim().min(3, "lso apellidos debn tener al menos 3 caracteres").max(100, "Los apellidos no deben superar lso 100 caracteres"),
    phone: z.string().trim().regex(/^\d{10}$/, "El telefono debe tener exactamente 10 digitos"),
    email: z.string().trim().email("Correo electronico invalida").max(254).optional()
}).strict()

export const updatePartnerSchema = z.object({
    name: z.string().trim().min(3,"El nombnre debe tener al menos 3 caracteres ").max(80,"El nombre no puede superar 80 caracteres").optional(),
    lastName: z.string().trim().min(3, "lso apellidos debn tener al menos 3 caracteres").max(100, "Los apellidos no deben superar los 100 caracteres").optional(),
    phone: z.string().trim().regex(/^\d{10}$/, "El telefono debe tener exactamente 10 digitos").optional(),
    email: z.string().trim().email("Correo electronico invalida").max(254).optional(),
    photoUrl: z.string().trim().max(500).nullable().optional(), 

}).strict().refine((data) => Object.keys(data).length > 0, {message: "Debes proporcionar al menos un campo para actualizar"})


export const partnerFiltersSchema = z.object({
    search: z.string().trim().max(100).optional(),
    active: z.enum(["true","false"])
    .optional()
    .transform((value) => {
        if(value === undefined) return undefined
        return value === "true"
    }),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10)
}).strict()

export const partnerActiveStatusSchema = z.object({
    active: z.enum(["true","false"])
    .transform((value) => {
        return value === "true" })
})

export const getByPartnerId = z.object({
    partnerId: z.string().regex(/^[a-f\d]{24}$/i, "El ID no es válido"),
}).strict()

export type CreatePartnerInput = z.infer<typeof createdPartnerSchema>
export type UpdatePartnerInput = z.infer<typeof updatePartnerSchema>
export type PartnerFiltersInput = z.infer<typeof partnerFiltersSchema>
export type PartnerActiveStatusInput = z.infer<typeof partnerActiveStatusSchema>
export type GetByPartnerId = z.infer<typeof getByPartnerId>
