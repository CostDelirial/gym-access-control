import { z } from "zod"
import { DateTime } from "luxon"
import { GYM_TIMEZONE } from "../../../config/timezone"

const objectId = (message: string) => z.string().regex(/^[a-f\d]{24}$/i, message)

/** "YYYY-MM-DD" interpretado como día del gimnasio (no UTC) */
const gymDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe tener el formato YYYY-MM-DD")
    .transform((value, ctx) => {
        const day = DateTime.fromISO(value, { zone: GYM_TIMEZONE })
        if(!day.isValid){
            ctx.addIssue({ code: "custom", message: "La fecha no es válida" })
            return z.NEVER
        }
        return day.startOf("day")
    })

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
    .refine((data) => !data.from || !data.to || data.from.toMillis() <= data.to.toMillis(), {
        message: "La fecha inicial no puede ser posterior a la final",
        path: ["from"],
    })
    .transform((data) => ({
        ...data,
        from: data.from?.toJSDate(),
        to: data.to?.plus({ days: 1 }).toJSDate(),
    }))

export type CheckInInput = z.infer<typeof checkInSchema>
export type AttendanceFiltersInput = z.infer<typeof attendanceFiltersSchema>
