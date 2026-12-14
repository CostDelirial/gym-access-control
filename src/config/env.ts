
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
    
    JWT_ACCESS_EXPIRES_IN: z.string().default("8h"),

    
    AUDIT_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(180),

   
    REQUIRE_REPLICA_SET: z.enum(["true","false"]).optional(),

   
    MEMBERSHIP_EXPIRATION_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),

    
    LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    LOGIN_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).default(15),
    
    LOGIN_IP_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(30),

    
    // Carpeta de fotos de socios y usuarios (relativa al directorio de arranque). En producción: un volumen con respaldo
    UPLOADS_DIR: z.string().min(1).default("uploads"),

    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),

    
    INITIAL_ADMIN_NAME: z.string().trim().min(2).max(80).optional(),
    INITIAL_ADMIN_EMAIL: z.string().trim().email().max(200).optional(),
  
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