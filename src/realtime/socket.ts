import type { Server as HttpServer } from "http"
import { Server, Socket } from "socket.io"

import { env } from "../config/env"
import { logger } from "../shared/utils/logger"
import { authenticateToken, TokenRevokedError } from "../modules/auth/utils/access-token"
import { AuthenticatedUserPayload } from "../modules/auth/interfaces/auth-request.interface"
import { UserRole } from "../modules/users/interfaces/user.interface"

export interface SocketData {
    user: AuthenticatedUserPayload
}

let io: Server | null = null

//////////////////////////////////// Nombres de las salas: una por rol y una por usuario */
export const rooms = {
    role: (role: UserRole) => `role:${role}`,
    user: (userId: string) => `user:${userId}`,
}

//////////////////////////////////// El token puede venir en `auth.token` (recomendado) o en el header Authorization */
const extractToken = (socket: Socket): string => {
    const fromAuth = socket.handshake.auth?.token
    if (typeof fromAuth === "string" && fromAuth.trim()) {
        return fromAuth.replace(/^Bearer\s+/i, "").trim()
    }
    const header = socket.handshake.headers.authorization
    return header?.startsWith("Bearer ") ? header.slice(7).trim() : ""
}

export const initSocket = (httpServer: HttpServer): Server => {
    io = new Server(httpServer, {
        cors: { origin: env.CORS_ORIGIN, methods: ["GET", "POST"] },
    })

    ////////////////////////////////////Solo se conectan usuarios con un token válido, igual que en la API HTTP
    io.use(async (socket, next) => {
        const token = extractToken(socket)
        if (!token) return next(new Error("Se requiere autenticacion por token"))
        try {
            (socket.data as SocketData).user = await authenticateToken(token)
            next()
        } catch (error) {
            next(new Error(error instanceof TokenRevokedError ? error.message : "Incorrecto o expiro el token"))
        }
    })

    io.on("connection", (socket) => {
        const { user } = socket.data as SocketData
        void socket.join([rooms.role(user.role), rooms.user(user.id)])
        logger.debug({ socketId: socket.id, userId: user.id, role: user.role }, "socket conectado")

        socket.on("disconnect", (reason) => {
            logger.debug({ socketId: socket.id, userId: user.id, reason }, "socket desconectado")
        })
    })

    logger.info("Socket.IO inicializado")
    return io
}

///////////////////////////// Devuelve la instancia o null si no se inicializó (p. ej. en pruebas unitarias) */
export const getIO = (): Server | null => io

////////////////////////////// Cierra todos los sockets y también el servidor HTTP al que está unido */
export const closeSocket = async (): Promise<void> => {
    if (!io) return
    const current = io
    io = null
    await new Promise<void>((resolve) => current.close(() => resolve()))
}
