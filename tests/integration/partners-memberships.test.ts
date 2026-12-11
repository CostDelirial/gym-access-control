import { describe, it, expect, beforeEach, vi, afterEach } from "vitest"
import { api, loginAs, bearer, newPartner } from "./helpers"
import { MembershipModel } from "../../src/modules/membership/models/membership.model"

let admin: string

beforeEach(async () => {
    admin = await loginAs("admin")
})

const createPartner = async (overrides: Record<string, unknown> = {}) => {
    const res = await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner(overrides))
    expect(res.status).toBe(201)
    return res.body.data as { _id: string; active: boolean }
}

const buy = (partnerId: string, type: string, price = 100) =>
    api().post("/api/v1/memberships").set(bearer(admin)).send({ partnerId, type, price })

describe("/partners", () => {
    it("solo un admin puede gestionar socios", async () => {
        const employee = await loginAs("employee")
        expect((await api().get("/api/v1/partners").set(bearer(employee))).status).toBe(403)
        expect((await api().get("/api/v1/partners")).status).toBe(401)
    })

    it("crea un socio activo con el correo normalizado", async () => {
        const partner = await createPartner({ email: "  Juan@MAIL.com " })
        expect(partner).toMatchObject({ active: true, email: "juan@mail.com", fingerprintStatus: "not_enrolled" })
    })

    it("409 si el correo ya pertenece a otro socio", async () => {
        await createPartner({ email: "juan@mail.com" })
        const res = await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner({ email: "JUAN@mail.com" }))
        expect(res.status).toBe(409)
    })

    it("lista con búsqueda, filtro y paginación", async () => {
        await createPartner({ name: "María", lastName: "Gómez" })
        await createPartner({ name: "Mario", lastName: "Ruiz" })
        const pedro = await createPartner({ name: "Pedro", lastName: "Sánchez" })
        await api().patch(`/api/v1/partners/${pedro._id}/deactivate`).set(bearer(admin)).expect(200)

        const search = await api().get("/api/v1/partners?search=Mar").set(bearer(admin))
        expect(search.body.data).toHaveLength(2)

        const inactive = await api().get("/api/v1/partners?active=false").set(bearer(admin))
        expect(inactive.body.data.map((p: any) => p.name)).toEqual(["Pedro"])

        const page = await api().get("/api/v1/partners?limit=2&page=2").set(bearer(admin))
        expect(page.body.data).toHaveLength(1)
        expect(page.body.pagination).toEqual({ total: 3, page: 2, limit: 2, totalPages: 2 })
    })

    it("la búsqueda trata los caracteres especiales como texto (sin regex inyectada)", async () => {
        await createPartner()
        const res = await api().get(`/api/v1/partners?search=${encodeURIComponent(".*")}`).set(bearer(admin))
        expect(res.status).toBe(200)
        expect(res.body.data).toHaveLength(0)
    })

    it("actualiza un socio y valida los datos", async () => {
        const partner = await createPartner()
        const ok = await api().patch(`/api/v1/partners/${partner._id}`).set(bearer(admin)).send({ phone: "5598765432" })
        expect(ok.status).toBe(200)
        expect(ok.body.data.phone).toBe("5598765432")

        expect((await api().patch(`/api/v1/partners/${partner._id}`).set(bearer(admin)).send({ phone: "12" })).status).toBe(400)
        expect((await api().patch(`/api/v1/partners/${partner._id}`).set(bearer(admin)).send({})).status).toBe(400)
        expect((await api().patch("/api/v1/partners/507f1f77bcf86cd799439011").set(bearer(admin)).send({ name: "Otro" })).status).toBe(404)
    })

    it("GET /partners/search busca por varias palabras y por teléfono, sin exponer el correo", async () => {
        await createPartner({ name: "Juan", lastName: "Pérez López", phone: "5511111111", email: "juan@mail.com" })
        await createPartner({ name: "Juana", lastName: "Martínez", phone: "5522222222" })
        const pedro = await createPartner({ name: "Pedro", lastName: "Pérez", phone: "5533333333" })
        await api().patch(`/api/v1/partners/${pedro._id}/deactivate`).set(bearer(admin)).expect(200)

        const employee = await loginAs("employee")
        const search = (query: string, token = employee) =>
            api().get(`/api/v1/partners/search?${query}`).set(bearer(token))

        const juanPerez = await search("q=juan%20per")
        expect(juanPerez.status).toBe(200)
        expect(juanPerez.body.data.map((p: any) => p.name)).toEqual(["Juan"])
        expect(juanPerez.body.data[0]).not.toHaveProperty("email")
        expect(juanPerez.body.data[0]).toMatchObject({ lastName: "Pérez López", phone: "5511111111", active: true })

        expect((await search("q=juan")).body.data.map((p: any) => p.name)).toEqual(["Juan", "Juana"])
        // Sin acentos encuentra con acentos, y al revés
        expect((await search("q=perez")).body.data.map((p: any) => p.name)).toEqual(["Juan", "Pedro"])
        expect((await search("q=mart%C3%ADnez")).body.data.map((p: any) => p.name)).toEqual(["Juana"])
        expect((await search("q=33333")).body.data.map((p: any) => p.name)).toEqual(["Pedro"])
        expect((await search("q=PÉREZ&active=true")).body.data.map((p: any) => p.name)).toEqual(["Juan"])
        expect((await search("q=juan&limit=1")).body.data).toHaveLength(1)
        // Los caracteres especiales se buscan como texto
        expect((await search(`q=${encodeURIComponent(".*")}`)).body.data).toHaveLength(0)

        expect((await search("q=j")).status).toBe(400)
        expect((await search("q=juan", admin)).status).toBe(200)
        expect((await search("q=juan", await loginAs("user"))).status).toBe(403)
    })

    it("GET /partners/:id devuelve el detalle (400 id inválido, 404 inexistente)", async () => {
        const partner = await createPartner({ name: "Detalle" })
        const res = await api().get(`/api/v1/partners/${partner._id}`).set(bearer(admin))
        expect(res.status).toBe(200)
        expect(res.body.data.name).toBe("Detalle")
        expect((await api().get("/api/v1/partners/abc").set(bearer(admin))).status).toBe(400)
        expect((await api().get("/api/v1/partners/507f1f77bcf86cd799439011").set(bearer(admin))).status).toBe(404)
    })

    it("DELETE elimina a un socio sin historial, pero no a uno con membresías (409)", async () => {
        const nuevo = await createPartner()
        expect((await api().delete(`/api/v1/partners/${nuevo._id}`).set(bearer(admin))).status).toBe(200)
        expect((await api().get(`/api/v1/partners/${nuevo._id}`).set(bearer(admin))).status).toBe(404)

        const cliente = await createPartner()
        await buy(cliente._id, "daily").expect(201)
        expect((await api().delete(`/api/v1/partners/${cliente._id}`).set(bearer(admin))).status).toBe(409)
        expect((await api().get(`/api/v1/partners/${cliente._id}`).set(bearer(admin))).status).toBe(200)

        expect((await api().delete("/api/v1/partners/507f1f77bcf86cd799439011").set(bearer(admin))).status).toBe(404)
    })

    it("desactiva y reactiva un socio", async () => {
        const partner = await createPartner()
        const off = await api().patch(`/api/v1/partners/${partner._id}/deactivate`).set(bearer(admin))
        expect(off.body.data.active).toBe(false)
        const on = await api().patch(`/api/v1/partners/${partner._id}/activate`).set(bearer(admin))
        expect(on.body.data.active).toBe(true)
    })
})

describe("POST /partners/with-membership", () => {
    const enroll = (body: Record<string, unknown>, token = admin) =>
        api().post("/api/v1/partners/with-membership").set(bearer(token)).send(body)

    it("registra al socio nuevo y su primera membresía, que empieza hoy", async () => {
        const res = await enroll(newPartner({ email: "Nuevo@Mail.com", membership: { type: "weekly", price: 250 } }))

        expect(res.status).toBe(201)
        const { partner, membership } = res.body.data
        expect(partner).toMatchObject({ name: "Juan", email: "nuevo@mail.com", active: true })
        expect(membership).toMatchObject({ partnerId: partner._id, type: "weekly", price: 250, status: "active" })
        expect((new Date(membership.endDate).getTime() - new Date(membership.startDate).getTime()) / 86_400_000).toBe(7)
        expect(new Date(membership.startDate).getTime()).toBeLessThanOrEqual(Date.now())

        // Queda con acceso de inmediato
        const access = await api().get(`/api/v1/memberships/partner/${partner._id}/access`).set(bearer(admin))
        expect(access.body.data.hasAccess).toBe(true)
    })

    it("400 sin crear nada si falta la membresía o sus datos son inválidos", async () => {
        const PartnerCount = () => api().get("/api/v1/partners").set(bearer(admin)).then((r) => r.body.pagination.total)

        expect((await enroll(newPartner())).status).toBe(400)
        const invalid = await enroll(newPartner({ membership: { type: "yearly", price: -1 } }))
        expect(invalid.status).toBe(400)
        expect(invalid.body.errors.map((e: any) => e.field).sort()).toEqual(["membership.price", "membership.type"])
        expect((await enroll(newPartner({ membership: { type: "daily", price: 50, startDate: "2026-01-01" } }))).status).toBe(400)
        expect((await enroll(newPartner({ phone: "123", membership: { type: "daily", price: 50 } }))).status).toBe(400)

        expect(await PartnerCount()).toBe(0)
        expect(await MembershipModel.countDocuments()).toBe(0)
    })

    it("409 si el correo ya existe, sin crear membresía", async () => {
        await createPartner({ email: "juan@mail.com" })
        const res = await enroll(newPartner({ email: "JUAN@mail.com", membership: { type: "daily", price: 50 } }))
        expect(res.status).toBe(409)
        expect(await MembershipModel.countDocuments()).toBe(0)
    })

    it("un empleado también puede dar de alta al socio con su membresía", async () => {
        const res = await enroll(newPartner({ membership: { type: "daily", price: 50 } }), await loginAs("employee"))
        expect(res.status).toBe(201)
    })

    it("401 sin sesión", async () => {
        const res = await api().post("/api/v1/partners/with-membership").send(newPartner({ membership: { type: "daily", price: 50 } }))
        expect(res.status).toBe(401)
    })
})

describe("/memberships", () => {
    afterEach(() => vi.useRealTimers())

    it("crea una membresía semanal de 7 días que empieza hoy (hora del gimnasio)", async () => {
        const partner = await createPartner()
        const res = await buy(partner._id, "weekly", 250)

        expect(res.status).toBe(201)
        const { startDate, endDate, status, price } = res.body.data
        expect(status).toBe("active")
        expect(price).toBe(250)
        const days = (new Date(endDate).getTime() - new Date(startDate).getTime()) / 86_400_000
        expect(days).toBe(7)
        expect(new Date(startDate).getTime()).toBeLessThanOrEqual(Date.now())
    })

    it.each([
        ["daily", 1],
        ["fortnightly", 15],
    ])("%s dura %i días", async (type, expectedDays) => {
        const partner = await createPartner()
        const { startDate, endDate } = (await buy(partner._id, type)).body.data
        expect((new Date(endDate).getTime() - new Date(startDate).getTime()) / 86_400_000).toBe(expectedDays)
    })

    it("una segunda compra empieza cuando termina la vigente", async () => {
        const partner = await createPartner()
        const first = (await buy(partner._id, "weekly")).body.data
        const second = (await buy(partner._id, "monthly")).body.data
        expect(second.startDate).toBe(first.endDate)
    })

    it("si la anterior ya venció, la nueva empieza hoy y no en el pasado", async () => {
        const partner = await createPartner()
        await MembershipModel.create({
            partnerId: partner._id,
            type: "monthly",
            startDate: new Date("2025-01-01T06:00:00Z"),
            endDate: new Date("2025-02-01T06:00:00Z"),
            price: 500,
        })
        const res = await buy(partner._id, "daily")
        expect(new Date(res.body.data.startDate).getTime()).toBeGreaterThan(Date.now() - 86_400_000)
    })

    it("rechaza socios inactivos (403), inexistentes (404) y datos inválidos (400)", async () => {
        const partner = await createPartner()
        await api().patch(`/api/v1/partners/${partner._id}/deactivate`).set(bearer(admin))
        expect((await buy(partner._id, "daily")).status).toBe(403)
        expect((await buy("507f1f77bcf86cd799439011", "daily")).status).toBe(404)
        expect((await buy(partner._id, "yearly")).status).toBe(400)
        expect((await buy(partner._id, "daily", -5)).status).toBe(400)
        expect(await MembershipModel.countDocuments()).toBe(0)
    })

    it("historial por socio, detalle y listado con filtros", async () => {
        const ana = await createPartner({ name: "Ana" })
        const luis = await createPartner({ name: "Luis" })
        const m1 = (await buy(ana._id, "daily")).body.data
        await buy(ana._id, "weekly")
        await buy(luis._id, "monthly")

        const history = await api().get(`/api/v1/memberships/partner/${ana._id}`).set(bearer(admin))
        expect(history.status).toBe(200)
        expect(history.body.message).toBe("Historial de membresías del socio")
        expect(history.body.data).toHaveLength(2)

        const detail = await api().get(`/api/v1/memberships/${m1._id}`).set(bearer(admin))
        expect(detail.body.data.type).toBe("daily")

        const monthly = await api().get("/api/v1/memberships?type=monthly").set(bearer(admin))
        expect(monthly.body.pagination.total).toBe(1)

        // Mismo formato de paginación que /partners
        const byPartner = await api().get(`/api/v1/memberships?partnerId=${ana._id}&limit=1`).set(bearer(admin))
        expect(byPartner.body.pagination).toEqual({ total: 2, page: 1, limit: 1, totalPages: 2 })
        expect(byPartner.body.data).toHaveLength(1)
    })

    it("cancela una membresía vigente, y no deja cancelarla dos veces", async () => {
        const partner = await createPartner()
        const m = (await buy(partner._id, "monthly")).body.data

        const cancel = await api().patch(`/api/v1/memberships/${m._id}/cancel`).set(bearer(admin))
        expect(cancel.status).toBe(200)
        expect(cancel.body.data.status).toBe("cancelled")

        expect((await api().patch(`/api/v1/memberships/${m._id}/cancel`).set(bearer(admin))).status).toBe(409)
    })

    it("con membresías encadenadas solo se puede cancelar la más reciente", async () => {
        const partner = await createPartner()
        const first = (await buy(partner._id, "weekly")).body.data
        const second = (await buy(partner._id, "weekly")).body.data

        const blocked = await api().patch(`/api/v1/memberships/${first._id}/cancel`).set(bearer(admin))
        expect(blocked.status).toBe(409)

        await api().patch(`/api/v1/memberships/${second._id}/cancel`).set(bearer(admin)).expect(200)
        await api().patch(`/api/v1/memberships/${first._id}/cancel`).set(bearer(admin)).expect(200)
    })

    it("una membresía cancelada no se toma en cuenta para encadenar la siguiente", async () => {
        const partner = await createPartner()
        const m = (await buy(partner._id, "monthly")).body.data
        await api().patch(`/api/v1/memberships/${m._id}/cancel`).set(bearer(admin)).expect(200)

        const next = (await buy(partner._id, "daily")).body.data
        expect(next.startDate).toBe(m.startDate)
    })

    it("400 con id inválido y 404 con id inexistente", async () => {
        expect((await api().get("/api/v1/memberships/abc").set(bearer(admin))).status).toBe(400)
        expect((await api().get("/api/v1/memberships/507f1f77bcf86cd799439011").set(bearer(admin))).status).toBe(404)
    })

    it("un empleado no puede vender membresías (403)", async () => {
        const partner = await createPartner()
        const employee = await loginAs("employee")
        const res = await api().post("/api/v1/memberships").set(bearer(employee)).send({ partnerId: partner._id, type: "daily", price: 50 })
        expect(res.status).toBe(403)
    })
})
