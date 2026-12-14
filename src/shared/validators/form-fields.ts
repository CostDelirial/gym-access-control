import { z } from "zod"

/**
 * En multipart/form-data todos los campos llegan como texto. Estos helpers convierten SOLO
 * textos con la forma exacta esperada; cualquier otro valor pasa tal cual y lo rechaza el esquema.
 * Así el mismo esquema sirve para JSON y para formularios con foto.
 */

/** "350" o "350.50" → número. "", "abc" o "1e3" no se convierten (y fallan la validación) */
export const formNumber = <T extends z.ZodType>(schema: T) =>
    z.preprocess((value) => typeof value === "string" && /^\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : value, schema)

/** "true" / "false" → boolean */
export const formBoolean = <T extends z.ZodType>(schema: T) =>
    z.preprocess((value) => value === "true" ? true : value === "false" ? false : value, schema)
