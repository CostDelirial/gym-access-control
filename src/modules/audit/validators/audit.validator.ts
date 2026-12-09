import { z } from "zod"
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "../interfaces/audit.interface"
import { gymDay, gymDayRange, validGymDayRange } from "../../../shared/validators/gym-day"

const objectId = (message: string) => z.string().regex(/^[a-f\d]{24}$/i, message)

export const auditFiltersSchema = z.object({
    action: z.enum(AUDIT_ACTIONS).optional(),
    entity: z.enum(AUDIT_ENTITIES).optional(),
    entityId: objectId("El ID del registro no es válido").optional(),
    actorId: objectId("El ID del usuario no es válido").optional(),
    from: gymDay.optional(),
    to: gymDay.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict()
    .refine(validGymDayRange, { message: "La fecha inicial no puede ser posterior a la final", path: ["from"] })
    .transform(gymDayRange)

export const auditIdSchema = z.object({
    id: objectId("El ID del registro de auditoría no es válido"),
}).strict()

export type AuditFiltersInput = z.infer<typeof auditFiltersSchema>
