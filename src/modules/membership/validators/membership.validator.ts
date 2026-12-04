import { z } from "zod"

export const createMembershipSchema = z.object({
    partnerId: z.string().regex(/^[a-f\d]{24}$/i, "El ID del socio no es válido"),

    type: z.enum(["daily","weekly", "fortnightly", "monthly" ]),

    price: z.number().finite("El precio debe ser un número válido").min(0, "El precio de ser mayor o igual a cero ")
}).strict()

export type CreateMembershipInput = z.infer<typeof createMembershipSchema>