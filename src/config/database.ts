import mongoose from "mongoose"
import { env } from "./env"
import { logger } from "../shared/utils/logger"
import { detectTransactionSupport } from "../shared/db/transaction"
import { AuditLogModel } from "../modules/audit/models/audit-log.model"

/** En producción las transacciones son obligatorias salvo que se desactive explícitamente */
const replicaSetRequired = (): boolean =>
    env.REQUIRE_REPLICA_SET ? env.REQUIRE_REPLICA_SET === "true" : env.NODE_ENV === "production"


export const connectDatabase = async ():Promise<void> => {
    try{

        logger.info("Iniciando la conexión")
        await mongoose.connect(env.MONGO_URI, {serverSelectionTimeoutMS: 5000,})
        const replicaSet = await detectTransactionSupport()
        logger.info({
            database: mongoose.connection.name,
            host: mongoose.connection.host,
            replicaSet,
        },
            "MongoDB esta conectado"
        )
        if(!replicaSet){
            if(replicaSetRequired()){
                throw new Error("MongoDB debe ejecutarse como replica set (transacciones). Revisa MONGO_URI (?replicaSet=rs0)")
            }
            logger.warn("MongoDB sin replica set: las operaciones se ejecutan sin transacción")
        }
        // Aplica cambios de índices en colecciones ya existentes (p. ej. el TTL de retención de la auditoría)
        await AuditLogModel.syncIndexes()
    } catch(error){
        logger.error({ err: error}, "MongoDB no se conecto")
        throw error
    }
    
}

export const disconnectDatabase = async():Promise<void> => {
    try {
        await mongoose.disconnect()
        logger.info("MongoDb se desconecto con exito")
    } catch(error) {
        logger.error({ err: error }, "Error de desconexión de MongoDB")
        throw error
    }
}