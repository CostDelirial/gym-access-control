import { beforeAll, afterAll, beforeEach } from "vitest"
import mongoose from "mongoose"
import { env } from "../../src/config/env"
import { connectDatabase, disconnectDatabase } from "../../src/config/database"
import { loginIpRateLimiter, loginRateLimiter } from "../../src/modules/auth/routes/auth.routes"
import { profileRateLimiter } from "../../src/modules/users/routes/user.routes"

// Protección: estas pruebas BORRAN datos. Nunca deben correr contra la base real.
const dbName = new URL(env.MONGO_URI).pathname.slice(1)
if (!dbName.endsWith("_test")) {
    throw new Error(`Las pruebas de integración solo pueden usar una base terminada en "_test" (recibido: "${dbName}")`)
}

beforeAll(async () => {
    await connectDatabase()
    // Crea los índices (p. ej. email único) para que los duplicados se comporten igual que en producción
    await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()))
})

beforeEach(async () => {
    // Los contadores de intentos viven en memoria: cada prueba empieza limpia
    loginRateLimiter.reset()
    loginIpRateLimiter.reset()
    profileRateLimiter.reset()
    const collections = await mongoose.connection.db!.collections()
    await Promise.all(collections.map((collection) => collection.deleteMany({})))
})

afterAll(async () => {
    await disconnectDatabase()
})
