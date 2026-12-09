import { env } from "../config/env"
import { userRepository } from "../modules/users/repositories/user.repository"
import { userService } from "../modules/users/services/user.service"
import { logger } from "../shared/utils/logger"

type InitialAdminConfig = Pick<typeof env, "INITIAL_ADMIN_NAME" | "INITIAL_ADMIN_EMAIL" | "INITIAL_ADMIN_PASSWORD">

/**
 * Como no hay registro público, el primer admin se crea al arrancar el servidor
 * con los datos de INITIAL_ADMIN_*. Solo ocurre si la base no tiene NINGÚN admin:
 * en los siguientes arranques no hace nada (y esas variables se pueden quitar).
 * Si falta el admin y no hay datos para crearlo, el arranque falla: sin admin nadie podría entrar.
 */
export const ensureInitialAdmin = async (config: InitialAdminConfig = env): Promise<"exists" | "created"> => {
    if (await userRepository.existsByRole("admin")) return "exists"

    const { INITIAL_ADMIN_NAME, INITIAL_ADMIN_EMAIL, INITIAL_ADMIN_PASSWORD } = config
    if (!INITIAL_ADMIN_NAME || !INITIAL_ADMIN_EMAIL || !INITIAL_ADMIN_PASSWORD) {
        throw new Error(
            "No existe ningún admin. Define INITIAL_ADMIN_NAME, INITIAL_ADMIN_EMAIL e INITIAL_ADMIN_PASSWORD en el .env para crearlo en el primer arranque"
        )
    }

    const admin = await userService.createUser({
        name: INITIAL_ADMIN_NAME,
        email: INITIAL_ADMIN_EMAIL,
        password: INITIAL_ADMIN_PASSWORD,
        role: "admin",
    })
    // Nunca se registra la contraseña
    logger.warn({ email: admin.email }, "Se creó el admin inicial. Cambia su contraseña después del primer inicio de sesión")
    return "created"
}
