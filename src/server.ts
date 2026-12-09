import app from "./index";
import { env } from "./config/env"
import { connectDatabase, disconnectDatabase } from "./config/database"
import { logger } from "./shared/utils/logger"
import { initSocket, closeSocket } from "./realtime/socket"
import { ensureInitialAdmin } from "./bootstrap/initial-admin"
import { startMembershipExpirationJob, stopMembershipExpirationJob } from "./jobs/membership-expiration.job"

const bootstrap = async ():Promise<void> => {
  try{
    //conectar MongoDB
    await connectDatabase()
    //primer arranque: crea el admin inicial si no existe ninguno
    await ensureInitialAdmin()
    //iniciar express
    const server = app.listen(env.PORT, () => {
      logger.info({ port: env.PORT,environment: env.NODE_ENV},`servidor escuchando en puerto: ${env.PORT}`
      )
    })
    //tiempo real: Socket.IO comparte el mismo puerto que la API
    initSocket(server)
    //marca como "expired" las membresías vencidas (al arrancar y periódicamente)
    startMembershipExpirationJob(env.MEMBERSHIP_EXPIRATION_INTERVAL_MINUTES * 60 * 1000)

    //apagar servidor
    let isShuttingDown = false
    const shutdown = async (signal: string):Promise<void> => {
      if(isShuttingDown) return

      isShuttingDown = true

      logger.info({signal}, "Se inicio el apagado")

      stopMembershipExpirationJob()

      try{
        // Desconecta los sockets y cierra el servidor HTTP
        await closeSocket()
      }catch(error){
        logger.error({err:error}, "Error al cerrar el servidor HTTP")
        process.exitCode = 1
      }

      try{
        await disconnectDatabase()
      }catch {
        process.exitCode = 1
      }

      logger.info("La aplicacion se cerro satisfactoriamente")
    }

    process.once("SIGTERM", () => {
      void shutdown("SIGTERM")
    })

    process.once("SIGINT", () => {
      void shutdown("SIGINT")
    })

  } catch(error){
    logger.fatal({err: error}, "La aplicación falló al iniciar")
    process.exitCode = 1
  }
}

void bootstrap()
