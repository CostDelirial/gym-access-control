import { z } from "zod"
import { gymDay, gymDayRange, validGymDayRange } from "../../../shared/validators/gym-day"

const objectId = (message: string) => z.string().regex(/^[a-f\d]{24}$/i, message)

export const checkInSchema = z.object({
    partnerId: objectId("El ID del socio no es válido"),
}).strict()

export const attendanceFiltersSchema = z.object({
    partnerId: objectId("El ID del socio no es válido").optional(),
    granted: z.enum(["true", "false"]).optional()
        .transform((value) => value === undefined ? undefined : value === "true"),
    // Ambos extremos inclusivos: from=2026-12-01&to=2026-12-01 es todo ese día
    from: gymDay.optional(),
    to: gymDay.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict()
    .refine(validGymDayRange, {
        message: "La fecha inicial no puede ser posterior a la final",
        path: ["from"],
    })
    .transform(gymDayRange)

export type CheckInInput = z.infer<typeof checkInSchema>
export type AttendanceFiltersInput = z.infer<typeof attendanceFiltersSchema>
