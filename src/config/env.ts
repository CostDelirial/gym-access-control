
import { config } from "dotenv";

config();
import  { z } from "zod";

const envSchema = z.object({

    NODE_ENV: z.enum(["development","production","test"]).default("development"),

    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    
    CORS_ORIGIN: z.string().default("http://localhost:5173"),

    MONGO_URI: z.string().min(1,"MONGO_URI is required").refine(
        (value) =>
            value.startsWith("mongodb://") ||
            value.startsWith("mongodb+srv://"),
            "Conexión no válida para MongoDB" 
    ),

    JWT_ACCESS_SECRET: z.string().min(32),
    // Duración de la sesión (un turno de trabajo). Sin refresh token: al vencer se vuelve a iniciar sesión
    JWT_ACCESS_EXPIRES_IN: z.string().default("8h"),

    // Días que se conservan los registros de auditoría (MongoDB los borra solo con un índice TTL)
    AUDIT_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(180),

    // Exige replica set (transacciones). Por defecto true en producción
    REQUIRE_REPLICA_SET: z.enum(["true","false"]).optional(),

    // Cada cuántos minutos se marcan como "expired" las membresías vencidas
    MEMBERSHIP_EXPIRATION_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),

    // Intentos de login permitidos por correo + IP dentro de la ventana
    LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    LOGIN_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).default(15),

    // Admin que se crea SOLO si la base no tiene ningún admin (primer arranque).
    // Después de crearlo se pueden borrar del .env
    INITIAL_ADMIN_NAME: z.string().trim().min(2).max(80).optional(),
    INITIAL_ADMIN_EMAIL: z.string().trim().email().max(200).optional(),
    // Misma política que POST /users
    INITIAL_ADMIN_PASSWORD: z.string().min(8).max(72)
        .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/, "Debe tener mayúscula, minúscula, número y un carácter especial (@$!%*?&)")
        .optional(),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
    console.error("Invalid environment configuration")
    console.error(parsedEnv.error.flatten().fieldErrors);

    process.exit(1);
}

export const env = parsedEnv.data;