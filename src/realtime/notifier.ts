import { getIO, rooms } from "./socket"
import { SocketEvent } from "./events"
import { logger } from "../shared/utils/logger"
import { UserRole } from "../modules/users/interfaces/user.interface"
import { afterCommit } from "../shared/db/transaction"

interface Targets {
    roles?: readonly UserRole[]
    userIds?: readonly string[]
}

/**
 * Avisa a los clientes conectados que algo cambió en la base de datos.
 * Se llama DESPUÉS de que la escritura tuvo éxito. Nunca lanza errores:
 * un fallo de tiempo real no debe romper la petición HTTP que ya se guardó.
 * Si un socket está en varias salas destino, recibe el evento una sola vez.
 */
export const notify = (event: SocketEvent, payload: unknown, targets: Targets): void => {
    // Dentro de una transacción, el aviso espera al commit (si se revierte, no se avisa)
    afterCommit(() => emit(event, payload, targets))
}

const emit = (event: SocketEvent, payload: unknown, targets: Targets): void => {
    const io = getIO()
    if (!io) return

    const destination = [
        ...(targets.roles ?? []).map(rooms.role),
        ...(targets.userIds ?? []).map(rooms.user),
    ]
    if (destination.length === 0) return

    try {
        io.to(destination).emit(event, payload)
    } catch (error) {
        logger.error({ err: error, event }, "No se pudo emitir el evento de socket")
    }
}

/** Expulsa solo los sockets abiertos con una sesión (token) concreta: se usa en el logout */
export const disconnectSession = (userId: string, jti: string): void => {
    afterCommit(() => void closeSessionSockets(userId, jti))
}

const closeSessionSockets = async (userId: string, jti: string): Promise<void> => {
    const io = getIO()
    if (!io) return
    try {
        const sockets = await io.in(rooms.user(userId)).fetchSockets()
        for (const socket of sockets) {
            if ((socket.data as { user?: { jti?: string } }).user?.jti === jti) socket.disconnect(true)
        }
    } catch (error) {
        logger.error({ err: error, userId }, "No se pudieron cerrar los sockets de la sesión")
    }
}

/** Expulsa los sockets de un usuario (p. ej. cuando lo desactivan) */
export const disconnectUser = (userId: string): void => {
    afterCommit(() => getIO()?.in(rooms.user(userId)).disconnectSockets(true))
}
