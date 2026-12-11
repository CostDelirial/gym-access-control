import { describe, it, expect, vi, beforeEach } from "vitest"
import { api, loginAs, bearer, newPartner } from "./helpers"
import { withTransaction, afterCommit, inTransaction, transactionsSupported } from "../../src/shared/db/transaction"
import { PartnerModel } from "../../src/modules/partner/models/partner.model"
import { MembershipModel } from "../../src/modules/membership/models/membership.model"
import { AuditLogModel, AUDIT_RETENTION_SECONDS } from "../../src/modules/audit/models/audit-log.model"
import { auditRepository } from "../../src/modules/audit/repositories/audit.repository"
import { membershipService } from "../../src/modules/membership/services/membership.service"
import { env } from "../../src/config/env"

describe("Retención de la auditoría", () => {
    it("el índice TTL borra los registros después de AUDIT_RETENTION_DAYS (180 días = 6 meses)", async () => {
        expect(env.AUDIT_RETENTION_DAYS).toBe(180)
        const indexes = await AuditLogModel.collection.indexes()
        const ttl = indexes.find((index) => index.expireAfterSeconds !== undefined)
        expect(ttl?.key).toEqual({ createdAt: 1 })
        expect(ttl?.expireAfterSeconds).toBe(180 * 24 * 60 * 60)
        expect(AUDIT_RETENTION_SECONDS).toBe(15_552_000)
        // El índice viejo { createdAt: -1 } se reemplaza
        expect(indexes.some((index) => index.key.createdAt === -1 && Object.keys(index.key).length === 1)).toBe(false)
    })
})

// Solo aplica si la base de pruebas es replica set (MONGO_URI_TEST=...?replicaSet=rs0)
describe("Transacciones (replica set)", () => {
    // Se decide al ejecutar (la conexión se abre en beforeAll), no al recolectar las pruebas
    beforeEach((ctx) => {
        if (!transactionsSupported()) ctx.skip()
    })

    it("withTransaction revierte todo si la función lanza", async () => {
        await expect(withTransaction(async () => {
            await PartnerModel.create(newPartner())
            expect(inTransaction()).toBe(true)
            throw new Error("falla a propósito")
        })).rejects.toThrow("falla a propósito")

        expect(await PartnerModel.countDocuments()).toBe(0)
    })

    it("afterCommit se ejecuta solo después del commit, y nunca si se revierte", async () => {
        const committed = vi.fn()
        await withTransaction(async () => {
            afterCommit(committed)
            expect(committed).not.toHaveBeenCalled()
        })
        expect(committed).toHaveBeenCalledOnce()

        const aborted = vi.fn()
        await expect(withTransaction(async () => {
            afterCommit(aborted)
            throw new Error("abort")
        })).rejects.toThrow()
        expect(aborted).not.toHaveBeenCalled()
    })

    it("alta de socio + membresía: si la membresía falla no queda ni el socio ni su auditoría", async () => {
        const admin = await loginAs("admin")
        vi.spyOn(membershipService, "createForPartner").mockRejectedValueOnce(new Error("falla membresía"))

        const res = await api().post("/api/v1/partners/with-membership").set(bearer(admin))
            .send(newPartner({ membership: { type: "daily", price: 50 } }))

        expect(res.status).toBe(500)
        expect(await PartnerModel.countDocuments()).toBe(0)
        expect(await MembershipModel.countDocuments()).toBe(0)
        expect(await AuditLogModel.countDocuments({ entity: "partner" })).toBe(0)
    })

    it("si la bitácora de auditoría falla, el cambio también se revierte", async () => {
        const admin = await loginAs("admin")
        const created = await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner())
        expect(created.status).toBe(201)

        vi.spyOn(auditRepository, "createMany").mockRejectedValueOnce(new Error("bitácora caída"))
        const res = await api().patch(`/api/v1/partners/${created.body.data._id}`).set(bearer(admin)).send({ name: "Pedro" })

        expect(res.status).toBe(500)
        const partner = await PartnerModel.findById(created.body.data._id).lean()
        expect(partner?.name).toBe("Juan")
    })
})
