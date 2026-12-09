import { describe, it, expect, beforeEach } from "vitest"
import { api, loginAs, bearer, newPartner, PASSWORD } from "./helpers"
import { AuditLogModel } from "../../src/modules/audit/models/audit-log.model"
import { MembershipModel } from "../../src/modules/membership/models/membership.model"
import UserModel from "../../src/modules/users/models/user.model"
import { membershipService } from "../../src/modules/membership/services/membership.service"
import { ensureInitialAdmin } from "../../src/bootstrap/initial-admin"

const DAY = 86_400_000
let admin: string

beforeEach(async () => {
    admin = await loginAs("admin")
})

/** Registros de la bitácora, del más antiguo al más reciente */
const logs = (filter: Record<string, unknown> = {}) =>
    AuditLogModel.find(filter).sort({ createdAt: 1, _id: 1 }).lean()

const lastLog = async (action: string) => (await logs({ action })).at(-1)!

const adminActor = { type: "user", name: "Usuario admin", email: "admin@gym.test", role: "admin" }

describe("Auditoría de socios", () => {
    it("registra alta, edición, desactivación, activación y borrado con quién lo hizo", async () => {
        const created = await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner()).expect(201)
        const id = created.body.data._id

        await api().patch(`/api/v1/partners/${id}`).set(bearer(admin)).send({ phone: "5599999999", name: "Juan" }).expect(200)
        await api().patch(`/api/v1/partners/${id}/deactivate`).set(bearer(admin)).expect(200)
        await api().patch(`/api/v1/partners/${id}/activate`).set(bearer(admin)).expect(200)
        await api().delete(`/api/v1/partners/${id}`).set(bearer(admin)).expect(200)

        const history = await logs({ entity: "partner", entityId: id })
        expect(history.map((l) => l.action)).toEqual([
            "partner.created", "partner.updated", "partner.deactivated", "partner.activated", "partner.deleted",
        ])
        for (const log of history) expect(log.actor).toMatchObject(adminActor)

        expect(history[0]!.snapshot).toMatchObject({ _id: id, name: "Juan", phone: "5512345678" })
        // Solo el campo que cambió de verdad (el nombre se mandó igual)
        expect(history[1]!.changes).toEqual({ phone: { from: "5512345678", to: "5599999999" } })
        expect(history[2]!.changes).toEqual({ active: { from: true, to: false } })
        expect(history[4]!.snapshot).toMatchObject({ _id: id, name: "Juan", phone: "5599999999" })
        expect(history[0]!.ip).toBeTruthy()
    })

    it("no registra nada si la operación no cambió nada o fue rechazada", async () => {
        const id = (await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner()).expect(201)).body.data._id
        await api().patch(`/api/v1/partners/${id}`).set(bearer(admin)).send({ name: "Juan" }).expect(200)
        await api().patch(`/api/v1/partners/${id}/activate`).set(bearer(admin)).expect(200)
        await api().patch(`/api/v1/partners/${id}`).set(bearer(admin)).send({ phone: "1" }).expect(400)

        expect((await logs({ entity: "partner" })).map((l) => l.action)).toEqual(["partner.created"])
    })
})

describe("Auditoría de membresías", () => {
    it("registra venta y cancelación", async () => {
        const partner = (await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner()).expect(201)).body.data
        const sale = await api().post("/api/v1/memberships").set(bearer(admin)).send({ partnerId: partner._id, type: "monthly", price: 500 }).expect(201)
        await api().patch(`/api/v1/memberships/${sale.body.data._id}/cancel`).set(bearer(admin)).expect(200)

        const created = await lastLog("membership.created")
        expect(created).toMatchObject({ entityId: sale.body.data._id, actor: adminActor, metadata: { partnerId: partner._id } })
        expect(created.snapshot).toMatchObject({ type: "monthly", price: 500 })

        const cancelled = await lastLog("membership.cancelled")
        expect(cancelled.changes).toEqual({ status: { from: "active", to: "cancelled" } })
        expect(cancelled.metadata).toEqual({ partnerId: partner._id, price: 500 })
    })

    it("el alta de socio con membresía deja dos registros", async () => {
        const res = await api().post("/api/v1/partners/with-membership").set(bearer(admin))
            .send(newPartner({ membership: { type: "daily", price: 50 } })).expect(201)
        const { partner, membership } = res.body.data

        expect((await lastLog("partner.created")).metadata).toEqual({ membershipId: membership._id })
        expect((await lastLog("membership.created")).metadata).toEqual({ partnerId: partner._id })
    })

    it("el vencimiento automático queda a nombre del sistema", async () => {
        const partner = (await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner()).expect(201)).body.data
        const now = Date.now()
        const [old] = await MembershipModel.create([
            { partnerId: partner._id, type: "daily", startDate: new Date(now - 2 * DAY), endDate: new Date(now - DAY), price: 50 },
        ])

        await membershipService.expireOverdue()

        const expired = await lastLog("membership.expired")
        expect(expired).toMatchObject({
            entityId: old!._id.toString(),
            actor: { type: "system", id: null, name: "Sistema" },
            changes: { status: { from: "active", to: "expired" } },
            ip: null,
        })
    })
})

describe("Auditoría de usuarios y sesiones", () => {
    it("registra alta, cambio de rol, contraseña (oculta) y desactivación", async () => {
        const created = await api().post("/api/v1/users").set(bearer(admin))
            .send({ name: "Laura", email: "laura@gym.test", password: "Recep2026!", role: "employee" }).expect(201)
        const id = created.body.data._id

        await api().patch(`/api/v1/users/${id}`).set(bearer(admin)).send({ role: "admin" }).expect(200)
        await api().patch(`/api/v1/users/${id}`).set(bearer(admin)).send({ password: "OtraClave1!" }).expect(200)
        await api().patch(`/api/v1/users/${id}`).set(bearer(admin)).send({ status: false }).expect(200)

        const history = await logs({ entity: "user", entityId: id })
        expect(history.map((l) => l.action)).toEqual(["user.created", "user.role_changed", "user.updated", "user.deactivated"])
        expect(history[0]!.snapshot).not.toHaveProperty("password")
        expect(history[1]!.changes).toEqual({ role: { from: "employee", to: "admin" } })
        expect(history[2]!.changes).toEqual({ password: { from: "[oculto]", to: "[oculto]" } })
        expect(history[3]!.changes).toEqual({ status: { from: true, to: false } })
        expect(JSON.stringify(history)).not.toContain("OtraClave1!")
    })

    it("un cambio de perfil propio queda a nombre del propio usuario", async () => {
        const token = await loginAs("user", "ana@gym.test")
        await api().patch("/api/v1/users/me").set(bearer(token)).send({ name: "Ana María" }).expect(200)

        const log = await lastLog("user.updated")
        expect(log.actor).toMatchObject({ type: "user", email: "ana@gym.test", role: "user" })
        expect(log.entityId).toBe(log.actor.id)
    })

    it("registra login, login fallido (con el motivo real) y logout", async () => {
        const failed = await api().post("/api/v1/auth/login").send({ email: "admin@gym.test", password: "Incorrecta1" })
        expect(failed.status).toBe(401)
        await api().post("/api/v1/auth/login").send({ email: "nadie@gym.test", password: "Incorrecta1" }).expect(401)
        const token = (await api().post("/api/v1/auth/login").send({ email: "admin@gym.test", password: PASSWORD }).expect(200)).body.data.accessToken
        await api().post("/api/v1/auth/logout").set(bearer(token)).expect(200)

        const failures = await logs({ action: "auth.login_failed" })
        expect(failures.map((l) => l.metadata)).toEqual([
            { email: "admin@gym.test", reason: "wrong_password" },
            { email: "nadie@gym.test", reason: "unknown_email" },
        ])
        expect(failures[0]!.actor.type).toBe("anonymous")
        expect(failures[1]!.entityId).toBeNull()

        expect((await lastLog("auth.login")).actor).toMatchObject(adminActor)
        expect((await lastLog("auth.logout")).actor).toMatchObject(adminActor)
    })

    it("el admin inicial queda creado por el sistema", async () => {
        await UserModel.deleteMany({})
        await ensureInitialAdmin({ INITIAL_ADMIN_NAME: "Dueño", INITIAL_ADMIN_EMAIL: "dueno@gym.test", INITIAL_ADMIN_PASSWORD: "ClaveInicial1!" })
        expect((await lastLog("user.created")).actor).toMatchObject({ type: "system" })
    })
})

describe("GET /audit", () => {
    const seed = async () => {
        const partner = (await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner()).expect(201)).body.data
        await api().patch(`/api/v1/partners/${partner._id}/deactivate`).set(bearer(admin)).expect(200)
        return partner
    }

    it("solo el admin puede verla; recepción y usuarios reciben 403, sin token 401", async () => {
        expect((await api().get("/api/v1/audit").set(bearer(await loginAs("employee")))).status).toBe(403)
        expect((await api().get("/api/v1/audit").set(bearer(await loginAs("user")))).status).toBe(403)
        expect((await api().get("/api/v1/audit")).status).toBe(401)
        expect((await api().get("/api/v1/audit/catalog").set(bearer(await loginAs("employee", "e2@gym.test")))).status).toBe(403)
    })

    it("lista del más reciente al más antiguo, paginado y con filtros", async () => {
        const partner = await seed()

        const all = await api().get("/api/v1/audit?entity=partner").set(bearer(admin))
        expect(all.status).toBe(200)
        expect(all.body.data.map((l: any) => l.action)).toEqual(["partner.deactivated", "partner.created"])
        expect(all.body.pagination).toEqual({ total: 2, page: 1, limit: 20, totalPages: 1 })

        const byRecord = await api().get(`/api/v1/audit?entity=partner&entityId=${partner._id}&action=partner.created`).set(bearer(admin))
        expect(byRecord.body.data).toHaveLength(1)

        const adminId = (await UserModel.findOne({ email: "admin@gym.test" }).lean())!._id.toString()
        const byActor = await api().get(`/api/v1/audit?actorId=${adminId}&limit=1`).set(bearer(admin))
        expect(byActor.body.pagination.totalPages).toBeGreaterThan(1)

        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date())
        const byDay = await api().get(`/api/v1/audit?entity=partner&from=${today}&to=${today}`).set(bearer(admin))
        expect(byDay.body.data).toHaveLength(2)
        expect((await api().get("/api/v1/audit?entity=partner&from=2020-01-01&to=2020-01-01").set(bearer(admin))).body.data).toHaveLength(0)
    })

    it("400 con filtros inválidos", async () => {
        for (const query of ["action=partner.hackeado", "entity=pagos", "entityId=abc", "from=2026-12-05&to=2026-12-01", "foo=1"]) {
            expect((await api().get(`/api/v1/audit?${query}`).set(bearer(admin))).status).toBe(400)
        }
    })

    it("detalle por id (400 / 404) y catálogo de filtros", async () => {
        await seed()
        const log = await lastLog("partner.created")
        const detail = await api().get(`/api/v1/audit/${log._id}`).set(bearer(admin))
        expect(detail.status).toBe(200)
        expect(detail.body.data.action).toBe("partner.created")
        expect((await api().get("/api/v1/audit/abc").set(bearer(admin))).status).toBe(400)
        expect((await api().get("/api/v1/audit/507f1f77bcf86cd799439011").set(bearer(admin))).status).toBe(404)

        const catalog = await api().get("/api/v1/audit/catalog").set(bearer(admin))
        expect(catalog.body.data.entities).toEqual(["user", "partner", "membership"])
        expect(catalog.body.data.actions).toContain("membership.cancelled")
    })

    it("no hay forma de modificar ni borrar la bitácora", async () => {
        await seed()
        const log = await lastLog("partner.created")
        expect((await api().delete(`/api/v1/audit/${log._id}`).set(bearer(admin))).status).toBe(404)
        expect((await api().patch(`/api/v1/audit/${log._id}`).set(bearer(admin)).send({ action: "x" })).status).toBe(404)
        await expect(AuditLogModel.updateOne({ _id: log._id }, { action: "auth.login" })).rejects.toThrow("no se puede modificar")
        await expect(AuditLogModel.deleteMany({})).rejects.toThrow("no se puede modificar")
        expect(await AuditLogModel.countDocuments()).toBeGreaterThan(0)
    })
})
