import { describe, it, expect, beforeEach } from "vitest"
import { api, loginAs, bearer, newPartner } from "./helpers"
import { MembershipModel } from "../../src/modules/membership/models/membership.model"
import { AttendanceModel } from "../../src/modules/attendance/models/attendance.model"
import { membershipService } from "../../src/modules/membership/services/membership.service"

const DAY = 86_400_000
let admin: string

beforeEach(async () => {
    admin = await loginAs("admin")
})

const createPartner = async (overrides: Record<string, unknown> = {}) => {
    const res = await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner(overrides))
    expect(res.status).toBe(201)
    return res.body.data as { _id: string }
}

const buy = (partnerId: string, type: string, price = 100) =>
    api().post("/api/v1/memberships").set(bearer(admin)).send({ partnerId, type, price }).expect(201)

const access = (partnerId: string, token = admin) =>
    api().get(`/api/v1/memberships/partner/${partnerId}/access`).set(bearer(token))

const checkIn = (partnerId: string, token = admin) =>
    api().post("/api/v1/attendance").set(bearer(token)).send({ partnerId })

describe("GET /memberships/partner/:id/access", () => {
    it("sin membresía no tiene acceso; al comprar sí", async () => {
        const partner = await createPartner()

        const before = await access(partner._id)
        expect(before.status).toBe(200)
        expect(before.body.data).toMatchObject({ hasAccess: false, reason: "no_membership", daysLeft: 0 })

        await buy(partner._id, "weekly")
        const after = await access(partner._id)
        expect(after.body.data).toMatchObject({ hasAccess: true, reason: null, partnerActive: true })
        expect(after.body.data.daysLeft).toBeGreaterThanOrEqual(6)
        expect(after.body.data.currentMembership.type).toBe("weekly")
    })

    it("un socio desactivado no tiene acceso aunque haya pagado", async () => {
        const partner = await createPartner()
        await buy(partner._id, "monthly")
        await api().patch(`/api/v1/partners/${partner._id}/deactivate`).set(bearer(admin)).expect(200)

        expect((await access(partner._id)).body.data).toMatchObject({ hasAccess: false, reason: "partner_inactive" })
    })

    it("recepción (employee) puede consultarlo; un usuario normal no", async () => {
        const partner = await createPartner()
        expect((await access(partner._id, await loginAs("employee"))).status).toBe(200)
        expect((await access(partner._id, await loginAs("user"))).status).toBe(403)
        expect((await access("507f1f77bcf86cd799439011")).status).toBe(404)
    })
})

describe("/attendance", () => {
    it("registra entradas permitidas y negadas, y las lista con los datos del socio", async () => {
        const employee = await loginAs("employee")
        const conMembresia = await createPartner({ name: "Carlos" })
        const sinMembresia = await createPartner({ name: "Sofía" })
        await buy(conMembresia._id, "daily")

        const ok = await checkIn(conMembresia._id, employee)
        expect(ok.status).toBe(201)
        expect(ok.body.message).toBe("Entrada permitida")
        expect(ok.body.data.attendance).toMatchObject({ granted: true, reason: null, source: "manual" })
        expect(ok.body.data.attendance.partnerId.name).toBe("Carlos")
        expect(ok.body.data.attendance.membershipId).toBeTruthy()

        const denied = await checkIn(sinMembresia._id, employee)
        expect(denied.status).toBe(201)
        expect(denied.body.message).toBe("Entrada negada")
        expect(denied.body.data.attendance).toMatchObject({ granted: false, reason: "no_membership" })

        const all = await api().get("/api/v1/attendance").set(bearer(employee))
        expect(all.status).toBe(200)
        expect(all.body.pagination).toEqual({ total: 2, page: 1, limit: 20, totalPages: 1 })

        const onlyDenied = await api().get("/api/v1/attendance?granted=false").set(bearer(employee))
        expect(onlyDenied.body.data.map((a: any) => a.partnerId.name)).toEqual(["Sofía"])

        const byPartner = await api().get(`/api/v1/attendance?partnerId=${conMembresia._id}`).set(bearer(employee))
        expect(byPartner.body.data).toHaveLength(1)
    })

    it("filtra por rango de días del gimnasio", async () => {
        const partner = await createPartner()
        await AttendanceModel.create([
            // 30 nov 23:30 hora de CDMX = 1 dic 05:30 UTC: debe contar como 30 de noviembre
            { partnerId: partner._id, granted: true, source: "manual", checkedAt: new Date("2026-12-01T05:30:00Z") },
            { partnerId: partner._id, granted: true, source: "manual", checkedAt: new Date("2026-12-01T18:00:00Z") },
        ])

        const dec1 = await api().get("/api/v1/attendance?from=2026-12-01&to=2026-12-01").set(bearer(admin))
        expect(dec1.body.data).toHaveLength(1)
        const nov30 = await api().get("/api/v1/attendance?from=2026-11-30&to=2026-11-30").set(bearer(admin))
        expect(nov30.body.data).toHaveLength(1)

        expect((await api().get("/api/v1/attendance?from=2026-12-05&to=2026-12-01").set(bearer(admin))).status).toBe(400)
    })

    it("404 con socio inexistente (sin guardar nada) y 403 para usuarios normales", async () => {
        expect((await checkIn("507f1f77bcf86cd799439011")).status).toBe(404)
        expect((await checkIn("abc")).status).toBe(400)
        expect(await AttendanceModel.countDocuments()).toBe(0)

        const partner = await createPartner()
        expect((await checkIn(partner._id, await loginAs("user"))).status).toBe(403)
    })

    it("un socio con entradas registradas no se puede eliminar", async () => {
        const partner = await createPartner()
        await checkIn(partner._id).expect(201)
        expect((await api().delete(`/api/v1/partners/${partner._id}`).set(bearer(admin))).status).toBe(409)
    })
})

describe("Vencimiento automático de membresías", () => {
    it("marca como expired solo las activas cuyo periodo terminó", async () => {
        const partner = await createPartner()
        const now = Date.now()
        const [vencida, vigente, cancelada] = await MembershipModel.create([
            { partnerId: partner._id, type: "daily", startDate: new Date(now - 2 * DAY), endDate: new Date(now - DAY), price: 50 },
            { partnerId: partner._id, type: "weekly", startDate: new Date(now - DAY), endDate: new Date(now + 6 * DAY), price: 200 },
            { partnerId: partner._id, type: "daily", status: "cancelled", startDate: new Date(now - 3 * DAY), endDate: new Date(now - 2 * DAY), price: 50 },
        ])

        expect(await membershipService.expireOverdue()).toBe(1)

        expect((await MembershipModel.findById(vencida!._id))!.status).toBe("expired")
        expect((await MembershipModel.findById(vigente!._id))!.status).toBe("active")
        expect((await MembershipModel.findById(cancelada!._id))!.status).toBe("cancelled")

        // Segunda vuelta: ya no hay nada que vencer
        expect(await membershipService.expireOverdue()).toBe(0)
    })
})

describe("GET /dashboard/summary", () => {
    it("resume socios, accesos, por vencer, entradas de hoy e ingresos", async () => {
        const vigente = await createPartner({ name: "Vigente" })
        const porVencer = await createPartner({ name: "PorVencer" })
        const inactivo = await createPartner({ name: "Inactivo" })
        await createPartner({ name: "SinMembresia" })

        await buy(vigente._id, "monthly", 500)
        await buy(porVencer._id, "daily", 50)
        await buy(inactivo._id, "daily", 50)
        await api().patch(`/api/v1/partners/${inactivo._id}/deactivate`).set(bearer(admin)).expect(200)
        // Una venta cancelada no cuenta como ingreso
        const cancelada = await createPartner({ name: "Cancelada" })
        const m = (await buy(cancelada._id, "weekly", 999)).body.data
        await api().patch(`/api/v1/memberships/${m._id}/cancel`).set(bearer(admin)).expect(200)

        await checkIn(vigente._id).expect(201)
        await checkIn(inactivo._id).expect(201) // negada: no cuenta

        const res = await api().get("/api/v1/dashboard/summary").set(bearer(admin))
        expect(res.status).toBe(200)
        const data = res.body.data
        expect(data.partners).toEqual({ total: 5, active: 4, withAccess: 2 })
        expect(data.checkInsToday).toBe(1)
        expect(data.revenue).toEqual({ today: 600, month: 600 })
        expect(data.expiringSoon.days).toBe(3)
        expect(data.expiringSoon.partners.map((p: any) => p.name)).toEqual(["PorVencer"])
    })

    it("solo admin; valida expiringDays", async () => {
        expect((await api().get("/api/v1/dashboard/summary").set(bearer(await loginAs("employee")))).status).toBe(403)
        expect((await api().get("/api/v1/dashboard/summary?expiringDays=0").set(bearer(admin))).status).toBe(400)
        expect((await api().get("/api/v1/dashboard/summary?expiringDays=40").set(bearer(admin))).status).toBe(400)
    })
})
