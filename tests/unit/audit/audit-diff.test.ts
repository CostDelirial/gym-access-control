import { describe, it, expect } from "vitest"
import { Types } from "mongoose"
import { computeChanges, toSnapshot, HIDDEN } from "../../../src/modules/audit/utils/audit-diff"

describe("computeChanges", () => {
    it("devuelve solo los campos que cambiaron, con antes y después", () => {
        const changes = computeChanges(
            { name: "Juan", phone: "5511111111", email: null },
            { name: "Juan", phone: "5522222222", email: "juan@mail.com" },
            ["name", "phone", "email"],
        )
        expect(changes).toEqual({
            phone: { from: "5511111111", to: "5522222222" },
            email: { from: null, to: "juan@mail.com" },
        })
    })

    it("devuelve null si nada cambió (undefined y null cuentan igual)", () => {
        expect(computeChanges({ name: "Ana", photoUrl: undefined }, { name: "Ana", photoUrl: null }, ["name", "photoUrl"])).toBeNull()
    })

    it("compara fechas y ObjectId por valor", () => {
        const id = new Types.ObjectId()
        const before = { at: new Date("2026-12-01T06:00:00Z"), ref: id }
        const after = { at: new Date("2026-12-01T06:00:00Z"), ref: new Types.ObjectId(id.toHexString()) }
        expect(computeChanges(before, after, ["at", "ref"])).toBeNull()
    })

    it("nunca guarda el valor de la contraseña", () => {
        expect(computeChanges({ password: "hash1" }, { password: "hash2" }, ["password"]))
            .toEqual({ password: { from: HIDDEN, to: HIDDEN } })
    })
})

describe("toSnapshot", () => {
    it("quita la contraseña y normaliza ids y fechas", () => {
        const id = new Types.ObjectId()
        expect(toSnapshot({ _id: id, name: "Ana", password: "hash", createdAt: new Date("2026-12-01T00:00:00Z") }))
            .toEqual({ _id: id.toHexString(), name: "Ana", createdAt: "2026-12-01T00:00:00.000Z" })
    })

    it("acepta documentos de Mongoose (toObject) y null", () => {
        expect(toSnapshot({ toObject: () => ({ a: 1 }) })).toEqual({ a: 1 })
        expect(toSnapshot(null)).toBeNull()
    })
})
