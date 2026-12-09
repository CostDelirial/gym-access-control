import { z } from "zod"

export const dashboardSummarySchema = z.object({
    // Ventana para "por vencer", en días
    expiringDays: z.coerce.number().int().min(1).max(30).default(3),
}).strict()

export type DashboardSummaryInput = z.infer<typeof dashboardSummarySchema>
