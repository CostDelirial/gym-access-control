import { z } from "zod"
import { formNumber } from "../../../shared/validators/form-fields"

/** Tope de cordura para un cobro (evita montos absurdos que inflan los ingresos del dashboard) */
export const MAX_MEMBERSHIP_PRICE = 100_000

export const createMembershipSchema = z.object({
    partnerId: z.string().regex(/^[a-f\d]{24}$/i, "El ID del socio no es válido"),

    type: z.enum(["daily","weekly", "fortnightly", "monthly" ]),

    // formNumber: en el alta con foto (multipart) el precio llega como texto
    price: formNumber(z.number().finite("El precio debe ser un número válido").min(0, "El precio de ser mayor o igual a cero ")
        .max(MAX_MEMBERSHIP_PRICE, `El precio no puede superar ${MAX_MEMBERSHIP_PRICE}`)
        .multipleOf(0.01, "El precio admite como máximo 2 decimales"))
}).strict()

export const getMembershipByIdSchema = z.object({
    membershipId: z.string().regex(/^[a-f\d]{24}$/i, "El ID no es válido"),
}).strict()

export const getMembershipsSchema = z.object({
    partnerId: z.string().regex(/^[a-f\d]{24}$/i, "El ID del socio no es válido").optional(),
    type: z.enum(["daily","weekly", "fortnightly", "monthly" ]).optional(),
    status: z.enum(["active", "cancelled","expired"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10)
}).strict()



////////////////////////////

////////////////////////////
export type CreateMembershipInput = z.infer<typeof createMembershipSchema>
export type GetMembershipByIdSchema = z.infer<typeof getMembershipByIdSchema>
export type GetMembershipsSchema = z.infer<typeof getMembershipsSchema>