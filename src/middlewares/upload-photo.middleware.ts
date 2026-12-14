import { Request, Response, NextFunction } from "express"
import multer from "multer"
import { AppError } from "../shared/errors/app-error"

/** 5 MB: sobra para una foto de teléfono y acota la memoria (el archivo se procesa en RAM) */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024

/** Primer filtro, barato: el MIME que declara el cliente. El formato real lo verifica sharp al procesarla */
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"])

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_PHOTO_BYTES,
        files: 1,
        // Los campos de texto tienen los mismos límites que un cuerpo JSON (10 KB)
        fields: 20,
        fieldSize: 10 * 1024,
        parts: 21,
    },
    fileFilter: (_req, file, callback) => {
        if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
            return callback(new AppError("Formato de imagen no permitido. Usa JPEG, PNG o WebP", 400))
        }
        callback(null, true)
    },
}).single("photo")

const MULTER_ERRORS: Record<string, [number, string]> = {
    LIMIT_FILE_SIZE: [413, `La foto no puede superar ${MAX_PHOTO_BYTES / 1024 / 1024} MB`],
    LIMIT_FILE_COUNT: [400, "Solo se permite una foto"],
    LIMIT_UNEXPECTED_FILE: [400, 'La foto debe enviarse en el campo "photo"'],
    LIMIT_FIELD_COUNT: [400, "Demasiados campos en el formulario"],
    LIMIT_FIELD_VALUE: [413, "Un campo del formulario es demasiado largo"],
    LIMIT_FIELD_KEY: [400, "Nombre de campo demasiado largo"],
    LIMIT_PART_COUNT: [400, "Formulario con demasiadas partes"],
}

/** Un formulario envía los campos vacíos como "": se tratan como "no enviado" (igual que omitirlos en JSON) */
const dropEmptyFields = (value: unknown): unknown => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return value
    const result: Record<string, unknown> = {}
    for (const [key, field] of Object.entries(value)) {
        if (field === "") continue
        result[key] = dropEmptyFields(field)
    }
    return result
}

/**
 * Acepta `multipart/form-data` con una foto opcional en el campo `photo` (req.file).
 * Si la petición es JSON no hace nada: los endpoints siguen aceptando JSON sin foto.
 * Los campos anidados usan corchetes: `membership[type]=weekly`.
 */
export const uploadPhoto = (req: Request, res: Response, next: NextFunction): void => {
    upload(req, res, (error: unknown) => {
        if (error instanceof multer.MulterError) {
            const [status, message] = MULTER_ERRORS[error.code] ?? [400, "Formulario inválido"]
            return next(new AppError(message, status))
        }
        if (error) return next(error)
        if (req.is("multipart/form-data")) {
            req.body = dropEmptyFields(req.body ?? {})
        }
        next()
    })
}
