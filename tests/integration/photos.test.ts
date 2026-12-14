import { describe, it, expect, vi } from "vitest"
import sharp from "sharp"
import { existsSync, readdirSync } from "node:fs"
import path from "node:path"
import { api, loginAs, bearer, PASSWORD } from "./helpers"
import { env } from "../../src/config/env"
import { PartnerModel } from "../../src/modules/partner/models/partner.model"
import { membershipService } from "../../src/modules/membership/services/membership.service"

/** Imagen JPEG real de 800×600 (con EXIF, para comprobar que se elimina) */
const jpeg = (color = { r: 200, g: 30, b: 30 }) =>
    sharp({ create: { width: 800, height: 600, channels: 3, background: color } })
        .withExif({ IFD0: { Make: "TelefonoEspia", Copyright: "ubicacion-secreta" } })
        .jpeg()
        .toBuffer()

const filesIn = (folder: "partners" | "users") => {
    const dir = path.resolve(env.UPLOADS_DIR, folder)
    return existsSync(dir) ? readdirSync(dir) : []
}
const fileOf = (key: string) => path.resolve(env.UPLOADS_DIR, key)
const KEY = (folder: string) => new RegExp(`^${folder}/[0-9a-f-]{36}\\.webp$`)

const partnerForm = (req: ReturnType<ReturnType<typeof api>["post"]>, fields: Record<string, string> = {}) => {
    const all = { name: "Juan", lastName: "Pérez López", phone: "5512345678", ...fields }
    for (const [key, value] of Object.entries(all)) req.field(key, value)
    return req
}

describe("Fotos de socios", () => {
    it("POST /partners con foto: la normaliza a WebP 500×500 sin EXIF y la sirve con token", async () => {
        const admin = await loginAs("admin")
        const res = await partnerForm(api().post("/api/v1/partners").set(bearer(admin)))
            .attach("photo", await jpeg(), { filename: "foto.jpg", contentType: "image/jpeg" })

        expect(res.status).toBe(201)
        expect(res.body.data.photoUrl).toMatch(KEY("partners"))
        expect(existsSync(fileOf(res.body.data.photoUrl))).toBe(true)

        const photo = await api().get(`/api/v1/partners/${res.body.data._id}/photo`).set(bearer(admin)).buffer(true)
        expect(photo.status).toBe(200)
        expect(photo.headers["content-type"]).toBe("image/webp")
        expect(photo.headers["cache-control"]).toContain("private")
        const meta = await sharp(photo.body).metadata()
        expect(meta).toMatchObject({ format: "webp", width: 500, height: 500 })
        expect(meta.exif).toBeUndefined()
    })

    it("la foto la ve recepción (employee) pero no un usuario básico ni alguien sin token", async () => {
        const admin = await loginAs("admin")
        const created = await partnerForm(api().post("/api/v1/partners").set(bearer(admin)))
            .attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })
        const url = `/api/v1/partners/${created.body.data._id}/photo`

        expect((await api().get(url).set(bearer(await loginAs("employee")))).status).toBe(200)
        expect((await api().get(url).set(bearer(await loginAs("user")))).status).toBe(403)
        expect((await api().get(url)).status).toBe(401)
    })

    it("sigue aceptando JSON sin foto (photoUrl null) y GET /photo responde 404", async () => {
        const admin = await loginAs("admin")
        const res = await api().post("/api/v1/partners").set(bearer(admin)).send({ name: "Ana", lastName: "Ruiz Mora", phone: "5512345679" })
        expect(res.status).toBe(201)
        expect(res.body.data.photoUrl).toBeNull()
        expect((await api().get(`/api/v1/partners/${res.body.data._id}/photo`).set(bearer(admin))).status).toBe(404)
    })

    it("POST /partners/with-membership con foto (multipart, campos anidados y precio como texto)", async () => {
        const employee = await loginAs("employee")
        const res = await partnerForm(api().post("/api/v1/partners/with-membership").set(bearer(employee)), {
            email: "", // un input vacío del formulario cuenta como "no enviado"
            "membership[type]": "weekly",
            "membership[price]": "350.50",
        }).attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })

        expect(res.status).toBe(201)
        expect(res.body.data.partner.photoUrl).toMatch(KEY("partners"))
        expect(res.body.data.partner.email).toBeNull()
        expect(res.body.data.membership).toMatchObject({ type: "weekly", price: 350.5 })
    })

    it("si la membresía falla, no queda ni el socio ni la foto en disco", async () => {
        const admin = await loginAs("admin")
        vi.spyOn(membershipService, "createForPartner").mockRejectedValueOnce(new Error("falla"))
        const res = await partnerForm(api().post("/api/v1/partners/with-membership").set(bearer(admin)), {
            "membership[type]": "daily", "membership[price]": "50",
        }).attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })

        expect(res.status).toBe(500)
        expect(await PartnerModel.countDocuments()).toBe(0)
        await vi.waitFor(() => expect(filesIn("partners")).toHaveLength(0))
    })

    it("409 por correo duplicado no deja la foto huérfana", async () => {
        const admin = await loginAs("admin")
        await api().post("/api/v1/partners").set(bearer(admin)).send({ name: "Ana", lastName: "Ruiz Mora", phone: "5512345679", email: "ana@mail.com" })
        const res = await partnerForm(api().post("/api/v1/partners").set(bearer(admin)), { email: "ANA@mail.com" })
            .attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })

        expect(res.status).toBe(409)
        await vi.waitFor(() => expect(filesIn("partners")).toHaveLength(0))
    })

    it("PATCH /partners/:id solo con foto la reemplaza y borra la anterior", async () => {
        const admin = await loginAs("admin")
        const created = await partnerForm(api().post("/api/v1/partners").set(bearer(admin)))
            .attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })
        const oldKey = created.body.data.photoUrl

        const res = await api().patch(`/api/v1/partners/${created.body.data._id}`).set(bearer(admin))
            .attach("photo", await jpeg({ r: 0, g: 0, b: 255 }), { filename: "b.png", contentType: "image/jpeg" })

        expect(res.status).toBe(200)
        expect(res.body.data.photoUrl).toMatch(KEY("partners"))
        expect(res.body.data.photoUrl).not.toBe(oldKey)
        expect(existsSync(fileOf(res.body.data.photoUrl))).toBe(true)
        await vi.waitFor(() => expect(existsSync(fileOf(oldKey))).toBe(false))
    })

    it("el cliente ya no puede fijar photoUrl a mano", async () => {
        const admin = await loginAs("admin")
        const created = await api().post("/api/v1/partners").set(bearer(admin)).send({ name: "Ana", lastName: "Ruiz Mora", phone: "5512345679" })
        const res = await api().patch(`/api/v1/partners/${created.body.data._id}`).set(bearer(admin)).send({ photoUrl: "https://evil.test/x.png" })
        expect(res.status).toBe(400)
        const viaCreate = await api().post("/api/v1/partners").set(bearer(admin)).send({ name: "Eva", lastName: "Ruiz Mora", phone: "5512345670", photoUrl: "x" })
        expect(viaCreate.status).toBe(400)
    })

    it("DELETE /partners/:id/photo quita la foto y borra el archivo (idempotente)", async () => {
        const admin = await loginAs("admin")
        const created = await partnerForm(api().post("/api/v1/partners").set(bearer(admin)))
            .attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })
        const url = `/api/v1/partners/${created.body.data._id}/photo`

        const res = await api().delete(url).set(bearer(admin))
        expect(res.status).toBe(200)
        expect(res.body.data.photoUrl).toBeNull()
        await vi.waitFor(() => expect(existsSync(fileOf(created.body.data.photoUrl))).toBe(false))
        expect((await api().get(url).set(bearer(admin))).status).toBe(404)
        expect((await api().delete(url).set(bearer(admin))).status).toBe(200)
        expect((await api().delete(url).set(bearer(await loginAs("employee")))).status).toBe(403)
    })

    it("al borrar al socio también se borra su foto", async () => {
        const admin = await loginAs("admin")
        const created = await partnerForm(api().post("/api/v1/partners").set(bearer(admin)))
            .attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })
        expect((await api().delete(`/api/v1/partners/${created.body.data._id}`).set(bearer(admin))).status).toBe(200)
        await vi.waitFor(() => expect(filesIn("partners")).toHaveLength(0))
    })
})

describe("Fotos de usuarios (empleados)", () => {
    it("POST /users con foto (un empleado da de alta a un usuario)", async () => {
        const employee = await loginAs("employee")
        const res = await api().post("/api/v1/users").set(bearer(employee))
            .field("name", "Nuevo Usuario").field("email", "nuevo@gym.test").field("password", PASSWORD)
            .attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })

        expect(res.status).toBe(201)
        expect(res.body.data.photoUrl).toMatch(KEY("users"))
        expect(res.body.data.password).toBeUndefined()
        expect(res.body.data.sessionVersion).toBeUndefined()
    })

    it("el admin crea un empleado con foto (status como texto) y la consulta", async () => {
        const admin = await loginAs("admin")
        const res = await api().post("/api/v1/users").set(bearer(admin))
            .field("name", "Empleado Nuevo").field("email", "emp2@gym.test").field("password", PASSWORD)
            .field("role", "employee").field("status", "true")
            .attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })

        expect(res.status).toBe(201)
        expect(res.body.data).toMatchObject({ role: "employee", status: true })
        const photo = await api().get(`/api/v1/users/${res.body.data._id}/photo`).set(bearer(admin))
        expect(photo.status).toBe(200)
        expect(photo.headers["content-type"]).toBe("image/webp")
    })

    it("PATCH /users/me solo con foto no pide la contraseña actual y reemplaza la anterior", async () => {
        const employee = await loginAs("employee")
        const first = await api().patch("/api/v1/users/me").set(bearer(employee))
            .attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })
        expect(first.status).toBe(200)

        const second = await api().patch("/api/v1/users/me").set(bearer(employee)).field("name", "Nombre Nuevo")
            .attach("photo", await jpeg({ r: 0, g: 200, b: 0 }), { filename: "b.jpg", contentType: "image/jpeg" })
        expect(second.status).toBe(200)
        expect(second.body.data.name).toBe("Nombre Nuevo")
        await vi.waitFor(() => expect(existsSync(fileOf(first.body.data.photoUrl))).toBe(false))

        const mine = await api().get("/api/v1/users/me/photo").set(bearer(employee))
        expect(mine.status).toBe(200)
        expect((await api().delete("/api/v1/users/me/photo").set(bearer(employee))).body.data.photoUrl).toBeNull()
    })

    it("cambiar el correo con foto sigue exigiendo la contraseña actual", async () => {
        const employee = await loginAs("employee")
        const res = await api().patch("/api/v1/users/me").set(bearer(employee)).field("email", "otro@gym.test")
            .attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })
        expect(res.status).toBe(400)
        await vi.waitFor(() => expect(filesIn("users")).toHaveLength(0))
    })

    it("PATCH /users/:id con foto (admin) y la foto de otro usuario es solo para el admin", async () => {
        const admin = await loginAs("admin")
        const employee = await loginAs("employee")
        const employeeId = (await api().get("/api/v1/users/me").set(bearer(employee))).body.data._id

        const res = await api().patch(`/api/v1/users/${employeeId}`).set(bearer(admin))
            .attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })
        expect(res.status).toBe(200)
        expect(res.body.data.photoUrl).toMatch(KEY("users"))
        expect((await api().get(`/api/v1/users/${employeeId}/photo`).set(bearer(employee))).status).toBe(403)
    })
})

describe("Pentest · subida de archivos", () => {
    it("rechaza un archivo que dice ser JPEG pero no es una imagen", async () => {
        const admin = await loginAs("admin")
        const res = await partnerForm(api().post("/api/v1/partners").set(bearer(admin)))
            .attach("photo", Buffer.from("<?php system($_GET['c']); ?>"), { filename: "shell.jpg", contentType: "image/jpeg" })
        expect(res.status).toBe(400)
        expect(await PartnerModel.countDocuments()).toBe(0)
        expect(filesIn("partners")).toHaveLength(0)
    })

    it("rechaza tipos no permitidos (SVG con script, aunque diga ser JPEG)", async () => {
        const admin = await loginAs("admin")
        const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
        for (const [buffer, contentType] of [[svg, "image/svg+xml"], [svg, "image/jpeg"]] as const) {
            const res = await partnerForm(api().post("/api/v1/partners").set(bearer(admin)))
                .attach("photo", buffer, { filename: "x.svg", contentType })
            expect(res.status).toBe(400)
        }
    })

    it("una foto de más de 5 MB responde 413", async () => {
        const admin = await loginAs("admin")
        const res = await partnerForm(api().post("/api/v1/partners").set(bearer(admin)))
            .attach("photo", Buffer.alloc(5 * 1024 * 1024 + 1), { filename: "big.jpg", contentType: "image/jpeg" })
        expect(res.status).toBe(413)
    })

    it("la foto en otro campo o dos fotos responden 400", async () => {
        const admin = await loginAs("admin")
        const other = await partnerForm(api().post("/api/v1/partners").set(bearer(admin)))
            .attach("foto", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })
        expect(other.status).toBe(400)
        const two = await partnerForm(api().post("/api/v1/partners").set(bearer(admin)))
            .attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })
            .attach("photo", await jpeg(), { filename: "b.jpg", contentType: "image/jpeg" })
        expect(two.status).toBe(400)
    })

    it("un empleado no puede subir fotos donde no tiene permiso (no se procesa nada)", async () => {
        const employee = await loginAs("employee")
        const res = await partnerForm(api().post("/api/v1/partners").set(bearer(employee)))
            .attach("photo", await jpeg(), { filename: "a.jpg", contentType: "image/jpeg" })
        expect(res.status).toBe(403)
        expect(filesIn("partners")).toHaveLength(0)
    })

    it("campos __proto__ en el formulario no contaminan Object.prototype", async () => {
        const admin = await loginAs("admin")
        const res = await partnerForm(api().post("/api/v1/partners").set(bearer(admin)), { "__proto__[polluted]": "si" })
        expect(res.status).toBe(400)
        expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    })

    it("una clave de foto manipulada en la base no permite leer otros archivos (path traversal)", async () => {
        const admin = await loginAs("admin")
        const partner = await PartnerModel.create({ name: "Ana", lastName: "Ruiz Mora", phone: "5512345679", photoUrl: "partners/../../package.json" })
        const res = await api().get(`/api/v1/partners/${partner._id}/photo`).set(bearer(admin))
        expect(res.status).toBe(400)
        expect(res.text).not.toContain("dependencies")
    })
})
