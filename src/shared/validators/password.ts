import { z } from "zod"

/** bcrypt solo usa los primeros 72 BYTES: una contraseña más larga se truncaría sin avisar */
export const BCRYPT_MAX_BYTES = 72

export const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/

/**
 * Política única de contraseñas (alta de usuarios, PATCH /users/:id y PATCH /users/me):
 * 8 a 72 caracteres con mayúscula, minúscula, número y un carácter especial (@$!%*?&).
 */
export const strongPassword = z.string()
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .max(72, "La contraseña no puede superar 72 caracteres")
    .regex(STRONG_PASSWORD_REGEX, "La contraseña debe contener al menos una letra mayúscula, una letra minúscula, un número y un carácter especial (@$!%*?&)")

/** Contraseña que solo se compara (contraseña actual): sin política, pero con límite en bytes */
export const passwordToCompare = z.string()
    .min(1, "La contraseña es requerida")
    .refine((value) => Buffer.byteLength(value, "utf8") <= BCRYPT_MAX_BYTES, "La contraseña es demasiado larga")
