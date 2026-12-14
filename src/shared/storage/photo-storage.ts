import sharp from "sharp"
import { randomUUID } from "node:crypto"
import { mkdir, rename, unlink } from "node:fs/promises"
import path from "node:path"
import type { Response } from "express"
import { env } from "../../config/env"
import { AppError } from "../errors/app-error"
import { logger } from "../utils/logger"

/** Formatos REALES aceptados (los detecta sharp leyendo el contenido, no la extensión ni el MIME del cliente) */
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"])
/** Tope contra "bombas de descompresión": una imagen de 25 MP ya es más que suficiente para un avatar */
const MAX_INPUT_PIXELS = 25_000_000
const OUTPUT_SIZE = 500
const OUTPUT_QUALITY = 80

const isNotFound = (error: unknown) =>
    typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"

/**
 * Fotos de perfil guardadas en disco, una carpeta por tipo (socios, usuarios).
 *
 * - Toda imagen se re-codifica a WebP 500×500: se descarta cualquier contenido incrustado
 *   (scripts en SVG/polyglots) y los metadatos EXIF (incluida la ubicación GPS del teléfono).
 * - En la base se guarda solo la "clave" (`partners/<uuid>.webp`), nunca una ruta absoluta.
 * - Las claves se validan con una expresión estricta antes de tocar el disco (sin path traversal).
 */
export class PhotoStorage {
    private readonly keyPattern: RegExp

    constructor(private readonly folder: string) {
        this.keyPattern = new RegExp(`^${folder}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.webp$`)
    }

    private get directory(): string {
        return path.resolve(env.UPLOADS_DIR, this.folder)
    }

    /** Ruta absoluta de una clave válida; lanza 400 si la clave no tiene el formato esperado */
    private resolve(key: string): string {
        if (!this.keyPattern.test(key)) {
            throw new AppError("Ruta de fotografía no válida", 400)
        }
        return path.join(this.directory, path.basename(key))
    }

    /** Valida, normaliza (WebP 500×500 sin metadatos) y guarda la imagen. Devuelve su clave */
    async save(buffer: Buffer): Promise<string> {
        let metadata: sharp.Metadata
        try {
            metadata = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata()
        } catch {
            throw new AppError("El archivo no es una imagen válida", 400)
        }
        if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
            throw new AppError("Formato de imagen no permitido. Usa JPEG, PNG o WebP", 400)
        }

        const key = `${this.folder}/${randomUUID()}.webp`
        const finalPath = this.resolve(key)
        // Se escribe a un temporal y luego se renombra: nunca queda un archivo a medias con el nombre final
        const tempPath = `${finalPath}.tmp`

        try {
            await mkdir(this.directory, { recursive: true })
            await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
                .rotate() // respeta la orientación EXIF antes de descartar los metadatos
                .resize(OUTPUT_SIZE, OUTPUT_SIZE, { fit: "cover", position: "attention" })
                .webp({ quality: OUTPUT_QUALITY })
                .toFile(tempPath)
            await rename(tempPath, finalPath)
            return key
        } catch (error) {
            await unlink(tempPath).catch(() => undefined)
            logger.error({ err: error }, "No se pudo procesar la fotografía")
            throw new AppError("No se pudo procesar la fotografía", 400)
        }
    }

    /** Borra la foto. Si ya no existe no es error (borrar dos veces es seguro) */
    async remove(key: string): Promise<void> {
        try {
            await unlink(this.resolve(key))
        } catch (error) {
            if (!isNotFound(error)) throw error
        }
    }

    /** Borrado "de limpieza": nunca lanza, solo deja el error en el log */
    discard(key: string | null | undefined): void {
        if (!key) return
        this.remove(key).catch((error) => logger.error({ err: error, key }, "No se pudo borrar la fotografía"))
    }

    /**
     * Guarda la foto (si hay) y ejecuta `fn` con su clave. Si `fn` falla —validación, duplicado,
     * transacción revertida—, la foto recién guardada se borra: no quedan archivos huérfanos.
     * `fn` debe ser el paso transaccional, para que un fallo en el commit también se compense.
     */
    async withNewPhoto<T>(buffer: Buffer | undefined, fn: (key: string | undefined) => Promise<T>): Promise<T> {
        if (!buffer) return fn(undefined)
        const key = await this.save(buffer)
        try {
            return await fn(key)
        } catch (error) {
            this.discard(key)
            throw error
        }
    }

    /** Envía la foto con caché privada: la clave cambia con cada foto nueva, así que es inmutable */
    async send(res: Response, key: string | null | undefined): Promise<void> {
        if (!key) throw new AppError("Sin fotografía", 404)
        const filePath = this.resolve(key)
        await new Promise<void>((resolve, reject) => {
            res.sendFile(filePath, {
                headers: {
                    "Content-Type": "image/webp",
                    "Cache-Control": "private, max-age=86400, immutable",
                },
            }, (error) => {
                if (!error) return resolve()
                reject(isNotFound(error) ? new AppError("Sin fotografía", 404) : error)
            })
        })
    }
}

export const partnerPhotos = new PhotoStorage("partners")
export const userPhotos = new PhotoStorage("users")
