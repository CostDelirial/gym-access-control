import { membershipService } from "../modules/membership/services/membership.service"
import { logger } from "../shared/utils/logger"

let timer: NodeJS.Timeout | null = null

const run = async (): Promise<void> => {
    try {
        const count = await membershipService.expireOverdue()
        if (count > 0) logger.info({ count }, "Membresías marcadas como vencidas")
    } catch (error) {
        // Un fallo no detiene el job: se reintenta en la siguiente vuelta
        logger.error({ err: error }, "Falló el job de vencimiento de membresías")
    }
}

/** Ejecuta el vencimiento al arrancar y luego cada intervalMs */
export const startMembershipExpirationJob = (intervalMs: number): void => {
    if (timer) return
    void run()
    timer = setInterval(() => void run(), intervalMs)
    timer.unref()
}

export const stopMembershipExpirationJob = (): void => {
    if (timer) clearInterval(timer)
    timer = null
}
