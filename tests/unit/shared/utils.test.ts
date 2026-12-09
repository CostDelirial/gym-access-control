import { describe, it, expect } from "vitest"
import { AppError } from "../../../src/shared/errors/app-error"
import { escapeRegex } from "../../../src/shared/utils/escape-regex"
import { DataHasher } from "../../../src/shared/utils/hasher"

describe("AppError", () => {
    it("guarda mensaje y código de estado", () => {
        const error = new AppError("No encontrado", 404)
        expect(error).toBeInstanceOf(Error)
        expect(error.message).toBe("No encontrado")
        expect(error.statusCode).toBe(404)
        expect(error.isOperational).toBe(true)
        expect(error.name).toBe("AppError")
    })

    it("usa 500 por defecto", () => {
        expect(new AppError("fallo").statusCode).toBe(500)
    })
})

describe("escapeRegex", () => {
    it("escapa los caracteres especiales", () => {
        expect(escapeRegex("a.b*c+?^$(){}|[]\\")).toBe("a\\.b\\*c\\+\\?\\^\\$\\(\\)\\{\\}\\|\\[\\]\\\\")
    })

    it("el resultado coincide de forma literal", () => {
        const regex = new RegExp(escapeRegex("(.*)"))
        expect(regex.test("(.*)")).toBe(true)
        expect(regex.test("cualquier cosa")).toBe(false)
    })

    it("deja intacto el texto normal", () => {
        expect(escapeRegex("Juan Pérez")).toBe("Juan Pérez")
    })
})

describe("DataHasher", () => {
    it("genera un hash que valida la contraseña correcta", async () => {
        const hash = await DataHasher.hashPassword("Secreta123!")
        expect(hash).not.toBe("Secreta123!")
        expect(await DataHasher.comparePassword("Secreta123!", hash)).toBe(true)
        expect(await DataHasher.comparePassword("otra", hash)).toBe(false)
    })

    it("rechaza contraseñas vacías", async () => {
        await expect(DataHasher.hashPassword("   ")).rejects.toThrow("requerida")
    })

    it("rechaza contraseñas de más de 72 bytes", async () => {
        await expect(DataHasher.hashPassword("ñ".repeat(37))).rejects.toThrow("72 bytes")
    })

    it("compare devuelve false con datos vacíos o hash inválido", async () => {
        expect(await DataHasher.comparePassword("", "x")).toBe(false)
        expect(await DataHasher.comparePassword("x", "")).toBe(false)
        expect(await DataHasher.comparePassword("x", "no-es-un-hash")).toBe(false)
    })
})

import { accentInsensitiveRegex } from "../../../src/shared/utils/escape-regex"

describe("accentInsensitiveRegex", () => {
    const matches = (query: string, text: string) => new RegExp(accentInsensitiveRegex(query), "i").test(text)

    it("ignora acentos en ambos sentidos y la ñ", () => {
        expect(matches("perez", "Pérez")).toBe(true)
        expect(matches("PÉREZ", "Perez")).toBe(true)
        expect(matches("nunez", "Núñez")).toBe(true)
        expect(matches("jose", "Juan")).toBe(false)
    })

    it("sigue escapando caracteres especiales", () => {
        expect(matches(".*", "cualquier cosa")).toBe(false)
        expect(matches("a.b", "a.b")).toBe(true)
    })
})
