import { z } from "zod"

export const loginSchema = z.object({
    email: z.string().trim().email().max(200),

    password: z.string().min(8).max(72)
}).strict()

export type LoginDTO = z.infer<typeof loginSchema>