import { defineConfig } from "vitest/config"

const baseEnv = {
    NODE_ENV: "test",
    JWT_ACCESS_SECRET: "test-secret-que-tiene-mas-de-32-caracteres",
    JWT_ACCESS_EXPIRES_IN: "15m",
}

export default defineConfig({
    test: {
        // La caché de módulos en disco (activa por defecto en Vitest 5) se corrompe al
        // editar archivos en este entorno: todas las suites fallan con
        // "Cannot read properties of undefined (reading 'config')". Se desactiva.
        fsModuleCache: false,
        restoreMocks: true,
        clearMocks: true,
        coverage: {
            provider: "v8",
            include: ["src/**/*.ts"],
            exclude: ["src/server.ts"],
            reporter: ["text", "html"],
        },
        projects: [
            {
                test: {
                    name: "unit",
                    environment: "node",
                    include: ["tests/unit/**/*.test.ts"],
                    restoreMocks: true,
                    clearMocks: true,
                    // Las unitarias nunca se conectan: la URI solo existe para que env.ts valide
                    env: { ...baseEnv, MONGO_URI: "mongodb://localhost:27017/sin_conexion_test" },
                },
            },
            {
                test: {
                    name: "integration",
                    environment: "node",
                    include: ["tests/integration/**/*.test.ts"],
                    setupFiles: ["tests/integration/setup.ts"],
                    // Comparten la misma base de datos: los archivos se ejecutan uno tras otro
                    fileParallelism: false,
                    testTimeout: 15000,
                    hookTimeout: 30000,
                    env: {
                        ...baseEnv,
                        // Base de datos SEPARADA de la real (gymMongo). Se puede cambiar con MONGO_URI_TEST
                        MONGO_URI: process.env.MONGO_URI_TEST ?? "mongodb://127.0.0.1:27017/gymMongo_test",
                    },
                },
            },
        ],
    },
})
