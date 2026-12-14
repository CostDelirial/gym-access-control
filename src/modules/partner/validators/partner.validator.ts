import { z } from "zod"
import { createMembershipSchema } from "../../membership/validators/membership.validator"

export const createdPartnerSchema = z.object({
    name: z.string().trim().min(3,"El nombre debe tener al menos 3 caracteres ").max(80,"El nombre no puede superar 80 caracteres"),
    lastName: z.string().trim().min(3, "Los apellidos deben tener al menos 3 caracteres").max(100, "Los apellidos no deben superar los 100 caracteres"),
    phone: z.string().trim().regex(/^\d{10}$/, "El telefono debe tener exactamente 10 digitos").optional(),
    email: z.string().trim().email("Correo electrónico inválido").max(254).optional()
}).strict()

// Alta de socio nuevo que paga su primera membresía en el mismo momento
export const createPartnerWithMembershipSchema = createdPartnerSchema.extend({
    membership: createMembershipSchema.pick({ type: true, price: true }).strict(),
}).strict()

// photoUrl ya no se acepta del cliente: la foto solo se cambia subiendo el archivo (campo "photo").
// Así nunca se guarda una URL arbitraria (javascript:, data:, hosts externos)
export const updatePartnerFieldsSchema = z.object({
    name: z.string().trim().min(3,"El nombre debe tener al menos 3 caracteres ").max(80,"El nombre no puede superar 80 caracteres").optional(),
    lastName: z.string().trim().min(3, "Los apellidos deben tener al menos 3 caracteres").max(100, "Los apellidos no deben superar los 100 caracteres").optional(),
    phone: z.string().trim().regex(/^\d{10}$/, "El telefono debe tener exactamente 10 digitos").optional(),
    email: z.string().trim().email("Correo electrónico inválido").max(254).optional(),
}).strict()

/** Sin foto, al menos un campo debe venir */
export const updatePartnerSchema = updatePartnerFieldsSchema
    .refine((data) => Object.keys(data).length > 0, {message: "Debes proporcionar al menos un campo para actualizar"})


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

// Búsqueda rápida para recepción: "juan per" encuentra a Juan Pérez; también por teléfono
export const partnerSearchSchema = z.object({
    q: z.string().trim().min(2, "Escribe al menos 2 caracteres para buscar").max(100),
    active: z.enum(["true","false"])
    .optional()
    .transform((value) => value === undefined ? undefined : value === "true"),
    limit: z.coerce.number().int().min(1).max(20).default(10)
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
export type CreatePartnerWithMembershipInput = z.infer<typeof createPartnerWithMembershipSchema>
export type UpdatePartnerInput = z.infer<typeof updatePartnerSchema>
export type PartnerFiltersInput = z.infer<typeof partnerFiltersSchema>
export type PartnerSearchInput = z.infer<typeof partnerSearchSchema>
export type PartnerActiveStatusInput = z.infer<typeof partnerActiveStatusSchema>
export type GetByPartnerId = z.infer<typeof getByPartnerId>
