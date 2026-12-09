import { z } from "zod"
import { DateTime } from "luxon"
import { GYM_TIMEZONE } from "../../config/timezone"

/** "YYYY-MM-DD" interpretado como día del gimnasio (no UTC): devuelve el inicio de ese día */
export const gymDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe tener el formato YYYY-MM-DD")
    .transform((value, ctx) => {
        const day = DateTime.fromISO(value, { zone: GYM_TIMEZONE })
        if(!day.isValid){
            ctx.addIssue({ code: "custom", message: "La fecha no es válida" })
            return z.NEVER
        }
        return day.startOf("day")
    })

/** Ambos extremos inclusivos: from=2026-12-01&to=2026-12-01 es todo ese día */
export const gymDayRange = <T extends { from?: DateTime, to?: DateTime }>(data: T) => ({
    ...data,
    from: data.from?.toJSDate(),
    to: data.to?.plus({ days: 1 }).toJSDate(),
})

export const validGymDayRange = (data: { from?: DateTime, to?: DateTime }) =>
    !data.from || !data.to || data.from.toMillis() <= data.to.toMillis()
