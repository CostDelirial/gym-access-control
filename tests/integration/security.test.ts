/**
 * Campaña de pentest automatizada: cada prueba es un ataque concreto contra la API.
 * Todas afirman el comportamiento SEGURO; si alguna falla, la vulnerabilidad volvió.
 */
import { describe, it, expect } from "vitest"
import jwt from "jsonwebtoken"
import { api, loginAs, bearer, newPartner, PASSWORD } from "./helpers"
import { env } from "../../src/config/env"
import UserModel from "../../src/modules/users/models/user.model"

const NEW_PASSWORD = "OtraClave456!"

const idOf = async (token: string) => (await api().get("/api/v1/users/me").set(bearer(token))).body.data._id as string

describe("Pentest · Autenticación y tokens", () => {
    it("rechaza un token con alg none", async () => {
        const admin = await loginAs("admin")
        const { sub, jti, exp } = jwt.decode(admin) as jwt.JwtPayload
        const forged = jwt.sign({ role: "admin", sub, jti, exp }, "", { algorithm: "none" })
        expect((await api().get("/api/v1/users").set(bearer(forged))).status).toBe(401)
    })

    it("rechaza un token firmado con otro algoritmo HMAC (solo se acepta HS256)", async () => {
        const admin = await loginAs("admin")
        const { sub } = jwt.decode(admin) as jwt.JwtPayload
        const other = jwt.sign({ role: "admin" }, env.JWT_ACCESS_SECRET, { algorithm: "HS512", subject: sub, jwtid: "x", expiresIn: "1h" })
        expect((await api().get("/api/v1/users").set(bearer(other))).status).toBe(401)
    })

    it("un empleado no se vuelve admin alterando el rol del token", async () => {
        const employee = await loginAs("employee")
        const [header, , signature] = employee.split(".")
        const payload = { ...(jwt.decode(employee) as jwt.JwtPayload), role: "admin" }
        const tampered = `${header}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${signature}`
        expect((await api().get("/api/v1/users").set(bearer(tampered))).status).toBe(401)
    })

    it("inyección NoSQL en el login ({ $ne: null }) se rechaza con 400", async () => {
        await loginAs("admin")
        const res = await api().post("/api/v1/auth/login").send({ email: { $ne: null }, password: { $ne: null } })
        expect(res.status).toBe(400)
        expect(res.body.data).toBeUndefined()
    })

    it("password spraying: muchos correos distintos desde la misma IP terminan en 429", async () => {
        const statuses: number[] = []
        for (let i = 0; i < env.LOGIN_IP_RATE_LIMIT_MAX + 1; i++) {
            const res = await api().post("/api/v1/auth/login").send({ email: `victima${i}@gym.test`, password: "Adivina123!" })
            statuses.push(res.status)
        }
        expect(statuses.at(-1)).toBe(429)
    })

    it("X-Forwarded-For falso no reinicia el límite de intentos (trust proxy desactivado por defecto)", async () => {
        for (let i = 0; i < env.LOGIN_RATE_LIMIT_MAX; i++) {
            await api().post("/api/v1/auth/login").set("X-Forwarded-For", `10.0.0.${i}`).send({ email: "ana@gym.test", password: "Adivina123!" })
        }
        const res = await api().post("/api/v1/auth/login").set("X-Forwarded-For", "10.9.9.9").send({ email: "ana@gym.test", password: "Adivina123!" })
        expect(res.status).toBe(429)
    })
})

describe("Pentest · Toma de cuenta con un token robado", () => {
    it("PATCH /users/me no cambia la contraseña sin la contraseña actual", async () => {
        const employee = await loginAs("employee")
        const res = await api().patch("/api/v1/users/me").set(bearer(employee)).send({ password: NEW_PASSWORD })
        expect(res.status).toBe(400)
        // La contraseña original sigue sirviendo
        expect((await api().post("/api/v1/auth/login").send({ email: "employee@gym.test", password: PASSWORD })).status).toBe(200)
    })

    it("PATCH /users/me no cambia el correo sin la contraseña actual", async () => {
        const employee = await loginAs("employee")
        const res = await api().patch("/api/v1/users/me").set(bearer(employee)).send({ email: "atacante@evil.test" })
        expect(res.status).toBe(400)
    })

    it("con la contraseña actual incorrecta responde 400 (no 401: el front cerraría la sesión) y no cambia nada", async () => {
        const employee = await loginAs("employee")
        const res = await api().patch("/api/v1/users/me").set(bearer(employee))
            .send({ password: NEW_PASSWORD, currentPassword: "NoEsLaMia1!" })
        expect(res.status).toBe(400)
        expect((await api().post("/api/v1/auth/login").send({ email: "employee@gym.test", password: PASSWORD })).status).toBe(200)
    })

    it("no se puede adivinar la contraseña actual por fuerza bruta en PATCH /users/me", async () => {
        const employee = await loginAs("employee")
        const statuses: number[] = []
        for (let i = 0; i < 6; i++) {
            const res = await api().patch("/api/v1/users/me").set(bearer(employee))
                .send({ password: NEW_PASSWORD, currentPassword: `Intento${i}!` })
            statuses.push(res.status)
        }
        expect(statuses.slice(0, 5).every((s) => s === 400)).toBe(true)
        expect(statuses[5]).toBe(429)
    })

    it("cambiar la contraseña cierra todas las sesiones abiertas con la anterior", async () => {
        const employee = await loginAs("employee")
        const otherDevice = (await api().post("/api/v1/auth/login").send({ email: "employee@gym.test", password: PASSWORD })).body.data.accessToken

        const res = await api().patch("/api/v1/users/me").set(bearer(employee))
            .send({ password: NEW_PASSWORD, currentPassword: PASSWORD })
        expect(res.status).toBe(200)

        expect((await api().get("/api/v1/users/me").set(bearer(otherDevice))).status).toBe(401)
        expect((await api().get("/api/v1/users/me").set(bearer(employee))).status).toBe(401)
        // Con la nueva contraseña se entra normalmente
        const relogin = await api().post("/api/v1/auth/login").send({ email: "employee@gym.test", password: NEW_PASSWORD })
        expect(relogin.status).toBe(200)
        expect((await api().get("/api/v1/users/me").set(bearer(relogin.body.data.accessToken))).status).toBe(200)
    })

    it("si el admin le cambia la contraseña a un usuario, sus sesiones se cierran", async () => {
        const admin = await loginAs("admin")
        const employee = await loginAs("employee")
        const res = await api().patch(`/api/v1/users/${await idOf(employee)}`).set(bearer(admin)).send({ password: NEW_PASSWORD })
        expect(res.status).toBe(200)
        expect((await api().get("/api/v1/users/me").set(bearer(employee))).status).toBe(401)
    })
})

describe("Pentest · Política de contraseñas", () => {
    it("PATCH /users/me no acepta una contraseña débil", async () => {
        const employee = await loginAs("employee")
        const res = await api().patch("/api/v1/users/me").set(bearer(employee)).send({ password: "12345678", currentPassword: PASSWORD })
        expect(res.status).toBe(400)
    })

    it("PATCH /users/:id (admin) no acepta una contraseña débil", async () => {
        const admin = await loginAs("admin")
        const employee = await loginAs("employee")
        const res = await api().patch(`/api/v1/users/${await idOf(employee)}`).set(bearer(admin)).send({ password: "12345678" })
        expect(res.status).toBe(400)
    })

    it("una contraseña de más de 72 bytes (multibyte) responde 400, no 500", async () => {
        const admin = await loginAs("admin")
        const res = await api().post("/api/v1/users").set(bearer(admin))
            .send({ name: "Largo", email: "largo@gym.test", password: `Aa1!${"ñ".repeat(60)}` })
        expect(res.status).toBe(400)
    })
})

describe("Pentest · Escalada de privilegios y bloqueo", () => {
    it("un empleado no puede crear un admin ni otro empleado", async () => {
        const employee = await loginAs("employee")
        for (const role of ["admin", "employee"]) {
            const res = await api().post("/api/v1/users").set(bearer(employee)).send({ name: "Malo", email: `${role}2@gym.test`, password: PASSWORD, role })
            expect(res.status).toBe(403)
        }
    })

    it("asignación masiva: PATCH /users/me no acepta role ni status", async () => {
        const employee = await loginAs("employee")
        expect((await api().patch("/api/v1/users/me").set(bearer(employee)).send({ role: "admin" })).status).toBe(400)
        expect((await api().patch("/api/v1/users/me").set(bearer(employee)).send({ status: true, name: "Hola" })).status).toBe(400)
    })

    it("un usuario básico no accede a socios, auditoría ni usuarios", async () => {
        const user = await loginAs("user")
        for (const path of ["/partners", "/partners/search?q=ju", "/audit", "/users", "/dashboard/summary", "/attendance"]) {
            expect((await api().get(`/api/v1${path}`).set(bearer(user))).status).toBe(403)
        }
    })

    it("no se puede desactivar ni degradar al último admin activo", async () => {
        const admin = await loginAs("admin")
        const adminId = await idOf(admin)

        expect((await api().patch(`/api/v1/users/${adminId}`).set(bearer(admin)).send({ status: false })).status).toBe(409)
        expect((await api().patch(`/api/v1/users/${adminId}`).set(bearer(admin)).send({ role: "employee" })).status).toBe(409)
        expect(await UserModel.countDocuments({ role: "admin", status: true })).toBe(1)
    })

    it("con dos admins sí se puede desactivar a uno", async () => {
        const admin = await loginAs("admin")
        const other = await loginAs("admin", "admin2@gym.test")
        expect((await api().patch(`/api/v1/users/${await idOf(other)}`).set(bearer(admin)).send({ status: false })).status).toBe(200)
    })
})

describe("Pentest · Entradas maliciosas", () => {
    it("photoUrl no se acepta del cliente (ni javascript:, ni data:, ni URLs externas)", async () => {
        const admin = await loginAs("admin")
        const partner = (await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner())).body.data
        for (const photoUrl of ["javascript:alert(document.cookie)", "data:text/html,<script>alert(1)</script>", "//evil.test/x.png"]) {
            const res = await api().patch(`/api/v1/partners/${partner._id}`).set(bearer(admin)).send({ photoUrl })
            expect(res.status).toBe(400)
        }
        // La foto solo se cambia subiendo el archivo (ver photos.test.ts)
        expect((await api().patch(`/api/v1/partners/${partner._id}`).set(bearer(admin)).send({ photoUrl: "https://cdn.gym.test/foto.jpg" })).status).toBe(400)
    })

    it("operadores de Mongo en la query string se rechazan", async () => {
        const admin = await loginAs("admin")
        expect((await api().get("/api/v1/partners?active[$ne]=true").set(bearer(admin))).status).toBe(400)
        expect((await api().get("/api/v1/partners?search[$regex]=.*").set(bearer(admin))).status).toBe(400)
    })

    it("la búsqueda no ejecuta expresiones regulares del usuario (ReDoS)", async () => {
        const admin = await loginAs("admin")
        await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner())
        const res = await api().get(`/api/v1/partners?search=${encodeURIComponent("(a+)+$")}`).set(bearer(admin))
        expect(res.status).toBe(200)
        expect(res.body.data).toHaveLength(0)
    })

    it("un precio absurdo de membresía se rechaza", async () => {
        const admin = await loginAs("admin")
        const res = await api().post("/api/v1/partners/with-membership").set(bearer(admin))
            .send(newPartner({ membership: { type: "daily", price: 1e300 } }))
        expect(res.status).toBe(400)
    })

    it("JSON malformado responde 400 y un cuerpo enorme 413 (no 500)", async () => {
        const bad = await api().post("/api/v1/auth/login").set("Content-Type", "application/json").send('{"email": ')
        expect(bad.status).toBe(400)
        const big = await api().post("/api/v1/auth/login").send({ email: "a@a.test", password: "x".repeat(20_000) })
        expect(big.status).toBe(413)
    })

    it("los errores no filtran stack traces ni detalles internos", async () => {
        const admin = await loginAs("admin")
        const res = await api().get("/api/v1/users/zzz").set(bearer(admin))
        expect(res.status).toBe(400)
        expect(JSON.stringify(res.body)).not.toMatch(/at \w+ \(|node_modules|mongoose/i)
    })
})

describe("Pentest · Exposición de datos", () => {
    it("ninguna respuesta de usuarios incluye el hash de la contraseña", async () => {
        const admin = await loginAs("admin")
        const created = await api().post("/api/v1/users").set(bearer(admin)).send({ name: "Pepe", email: "pepe@gym.test", password: PASSWORD })
        const responses = [
            created,
            await api().get("/api/v1/users").set(bearer(admin)),
            await api().get(`/api/v1/users/${created.body.data._id}`).set(bearer(admin)),
            await api().get("/api/v1/users/me").set(bearer(admin)),
            await api().get("/api/v1/audit").set(bearer(admin)),
        ]
        for (const res of responses) expect(JSON.stringify(res.body)).not.toMatch(/\$2[aby]\$/)
    })

    it("cabeceras de seguridad presentes y sin X-Powered-By", async () => {
        const res = await api().get("/api/v1/health/live")
        expect(res.headers["x-powered-by"]).toBeUndefined()
        expect(res.headers["x-content-type-options"]).toBe("nosniff")
        expect(res.headers["strict-transport-security"]).toBeDefined()
    })
})
