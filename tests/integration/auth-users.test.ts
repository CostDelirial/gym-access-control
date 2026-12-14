import { describe, it, expect } from "vitest"
import { api, loginAs, bearer, PASSWORD } from "./helpers"
import UserModel from "../../src/modules/users/models/user.model"
import { RevokedTokenModel } from "../../src/modules/auth/models/revoked-token.model"
import { userService } from "../../src/modules/users/services/user.service"
import { ensureInitialAdmin } from "../../src/bootstrap/initial-admin"

describe("Salud del servidor", () => {
    it("GET /health/live y /health/ready responden OK con la base conectada", async () => {
        expect((await api().get("/api/v1/health/live")).status).toBe(200)
        const ready = await api().get("/api/v1/health/ready")
        expect(ready.status).toBe(200)
        expect(ready.body.status).toBe("ready")
    })

    it("una ruta inexistente responde 404", async () => {
        const res = await api().get("/api/v1/no-existe")
        expect(res.status).toBe(404)
        expect(res.body.success).toBe(false)
    })
})

describe("POST /auth/login", () => {
    const user = { name: "Ana Torres", email: "Ana@Gym.test", password: "12345678" }
    // Sin registro público: los usuarios se crean desde el servicio (como lo hace POST /users)
    const createUser = () => userService.createUser(user)

    it("ya no existe el registro público (404)", async () => {
        const res = await api().post("/api/v1/auth/register").send(user)
        expect(res.status).toBe(404)
        expect(await UserModel.countDocuments()).toBe(0)
    })

    it("guarda la contraseña cifrada y permite iniciar sesión", async () => {
        await createUser()

        const stored = await UserModel.findOne({ email: "ana@gym.test" }).select("+password").lean()
        expect(stored!.password).not.toBe(user.password)
        expect(stored!.password).toMatch(/^\$2[aby]\$10\$/)

        const login = await api().post("/api/v1/auth/login").send({ email: "ana@gym.test", password: user.password })
        expect(login.status).toBe(200)
        expect(login.body.data.accessToken).toEqual(expect.any(String))
        expect(login.body.data.user).not.toHaveProperty("password")
    })

    it("400 con detalle por campo si los datos son inválidos", async () => {
        const res = await api().post("/api/v1/auth/login").send({ email: "x", password: "1" })
        expect(res.status).toBe(400)
        expect(res.body.errors.map((e: any) => e.field).sort()).toEqual(["email", "password"])
    })

    it("401 con contraseña incorrecta o correo inexistente, con el mismo mensaje", async () => {
        await createUser()
        const wrongPass = await api().post("/api/v1/auth/login").send({ email: "ana@gym.test", password: "otraClave1" })
        const noUser = await api().post("/api/v1/auth/login").send({ email: "nadie@gym.test", password: "otraClave1" })
        expect(wrongPass.status).toBe(401)
        expect(noUser.status).toBe(401)
        expect(wrongPass.body.message).toBe(noUser.body.message)
    })

    it("bloquea con 429 tras demasiados intentos fallidos para el mismo correo", async () => {
        await createUser()
        const attempt = (email: string, password: string) =>
            api().post("/api/v1/auth/login").send({ email, password })

        // Límite por defecto: 10 intentos por correo + IP
        for (let i = 0; i < 10; i++) {
            expect((await attempt("ana@gym.test", "otraClave1")).status).toBe(401)
        }
        const blocked = await attempt("ana@gym.test", user.password)
        expect(blocked.status).toBe(429)
        expect(blocked.headers["retry-after"]).toBeDefined()

        // El bloqueo no afecta a otro correo (usa su propio contador)
        expect((await attempt("otro@gym.test", "otraClave1")).status).toBe(401)
    })

    it("un login correcto reinicia el contador de intentos", async () => {
        await createUser()
        for (let i = 0; i < 9; i++) {
            await api().post("/api/v1/auth/login").send({ email: user.email, password: "otraClave1" }).expect(401)
        }
        await api().post("/api/v1/auth/login").send({ email: user.email, password: user.password }).expect(200)
        // Si no se hubiera reiniciado, este sería el intento 11 y respondería 429
        await api().post("/api/v1/auth/login").send({ email: user.email, password: "otraClave1" }).expect(401)
        await api().post("/api/v1/auth/login").send({ email: user.email, password: "otraClave1" }).expect(401)
    })

    it("401 si el usuario está desactivado", async () => {
        await createUser()
        await UserModel.updateOne({ email: "ana@gym.test" }, { status: false })
        const res = await api().post("/api/v1/auth/login").send({ email: "ana@gym.test", password: user.password })
        expect(res.status).toBe(401)
    })
})

describe("POST /auth/logout", () => {
    const loginToken = async () => {
        const res = await api().post("/api/v1/auth/login").send({ email: "admin@gym.test", password: PASSWORD })
        return res.body.data.accessToken as string
    }

    it("cierra la sesión: el mismo token deja de servir", async () => {
        const token = await loginAs("admin")
        await api().get("/api/v1/users/me").set(bearer(token)).expect(200)

        const logout = await api().post("/api/v1/auth/logout").set(bearer(token))
        expect(logout.status).toBe(200)
        expect(logout.body).toEqual({ success: true, message: "Sesión cerrada" })

        const after = await api().get("/api/v1/users/me").set(bearer(token))
        expect(after.status).toBe(401)
        expect(after.body.message).toBe("La sesión fue cerrada")
        // Un segundo logout con el mismo token también es 401
        expect((await api().post("/api/v1/auth/logout").set(bearer(token))).status).toBe(401)
    })

    it("solo cierra esa sesión: otro login del mismo usuario sigue activo", async () => {
        const reception = await loginAs("admin")
        const phone = await loginToken()

        await api().post("/api/v1/auth/logout").set(bearer(reception)).expect(200)

        expect((await api().get("/api/v1/users/me").set(bearer(phone))).status).toBe(200)
        // Y puede volver a iniciar sesión normalmente
        expect((await api().get("/api/v1/users/me").set(bearer(await loginToken()))).status).toBe(200)
    })

    it("guarda la revocación solo hasta que el token habría vencido", async () => {
        const token = await loginAs("admin")
        await api().post("/api/v1/auth/logout").set(bearer(token)).expect(200)

        const { exp, jti } = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString())
        const revoked = await RevokedTokenModel.findOne({ jti }).lean()
        expect(revoked!.expiresAt.getTime()).toBe(exp * 1000)
    })

    it("401 sin token", async () => {
        expect((await api().post("/api/v1/auth/logout")).status).toBe(401)
    })
})

describe("/users", () => {
    it("un usuario desactivado pierde el acceso al instante, con un token que aún no vence", async () => {
        const admin = await loginAs("admin")
        const employee = await loginAs("employee")
        await api().get("/api/v1/users/me").set(bearer(employee)).expect(200)

        const target = await UserModel.findOne({ email: "employee@gym.test" }).lean()
        await api().patch(`/api/v1/users/${target!._id}`).set(bearer(admin)).send({ status: false }).expect(200)

        const res = await api().get("/api/v1/users/me").set(bearer(employee))
        expect(res.status).toBe(401)
        expect(res.body.message).toBe("La cuenta no está activa")

        // Al reactivarlo, el mismo token vuelve a servir (no se hizo logout)
        await api().patch(`/api/v1/users/${target!._id}`).set(bearer(admin)).send({ status: true }).expect(200)
        await api().get("/api/v1/users/me").set(bearer(employee)).expect(200)
    })

    it("un usuario borrado de la base ya no puede usar su token", async () => {
        const token = await loginAs("user")
        await UserModel.deleteOne({ email: "user@gym.test" })
        expect((await api().get("/api/v1/users/me").set(bearer(token))).status).toBe(401)
    })

    it("un cambio de rol aplica de inmediato sin volver a iniciar sesión", async () => {
        const admin = await loginAs("admin")
        const employee = await loginAs("employee")
        await api().get("/api/v1/attendance").set(bearer(employee)).expect(200)

        const target = await UserModel.findOne({ email: "employee@gym.test" }).lean()
        await api().patch(`/api/v1/users/${target!._id}`).set(bearer(admin)).send({ role: "user" }).expect(200)
        expect((await api().get("/api/v1/attendance").set(bearer(employee))).status).toBe(403)

        await api().patch(`/api/v1/users/${target!._id}`).set(bearer(admin)).send({ role: "admin" }).expect(200)
        await api().get("/api/v1/dashboard/summary").set(bearer(employee)).expect(200)
    })

    it("401 sin token", async () => {
        expect((await api().get("/api/v1/users")).status).toBe(401)
    })

    it("GET /users/me devuelve el perfil sin contraseña", async () => {
        const token = await loginAs("user")
        const res = await api().get("/api/v1/users/me").set(bearer(token))
        expect(res.status).toBe(200)
        expect(res.body.data.email).toBe("user@gym.test")
        expect(res.body.data).not.toHaveProperty("password")
    })

    it("PATCH /users/me no permite cambiarse el rol", async () => {
        const token = await loginAs("user")
        const res = await api().patch("/api/v1/users/me").set(bearer(token)).send({ role: "admin" })
        expect(res.status).toBe(400)
        expect((await UserModel.findOne({ email: "user@gym.test" }).lean())!.role).toBe("user")
    })

    it("PATCH /users/me cambia la contraseña y la nueva sirve para entrar", async () => {
        const token = await loginAs("user")
        // Exige la contraseña actual y la política fuerte (ver security.test.ts)
        await api().patch("/api/v1/users/me").set(bearer(token)).send({ password: "NuevaClave9!", currentPassword: PASSWORD }).expect(200)
        const login = await api().post("/api/v1/auth/login").send({ email: "user@gym.test", password: "NuevaClave9!" })
        expect(login.status).toBe(200)
        const old = await api().post("/api/v1/auth/login").send({ email: "user@gym.test", password: PASSWORD })
        expect(old.status).toBe(401)
    })

    it("un usuario normal no puede listar usuarios (403)", async () => {
        const token = await loginAs("user")
        expect((await api().get("/api/v1/users").set(bearer(token))).status).toBe(403)
    })

    it("un admin lista usuarios sin exponer contraseñas", async () => {
        const token = await loginAs("admin")
        await loginAs("employee")
        const res = await api().get("/api/v1/users").set(bearer(token))
        expect(res.status).toBe(200)
        expect(res.body.data).toHaveLength(2)
        res.body.data.forEach((u: any) => expect(u).not.toHaveProperty("password"))
    })

    it("un empleado crea un usuario básico pero no un admin", async () => {
        const token = await loginAs("employee")
        const base = { name: "Nuevo", password: "Fuerte123!" }

        const ok = await api().post("/api/v1/users").set(bearer(token)).send({ ...base, email: "n1@gym.test" })
        expect(ok.status).toBe(201)
        expect(ok.body.data.role).toBe("user")

        const denied = await api().post("/api/v1/users").set(bearer(token)).send({ ...base, email: "n2@gym.test", role: "admin" })
        expect(denied.status).toBe(403)
        expect(await UserModel.countDocuments({ email: "n2@gym.test" })).toBe(0)
    })

    it("un admin actualiza a otro usuario y 400 con id inválido", async () => {
        const token = await loginAs("admin")
        await loginAs("user")
        const target = await UserModel.findOne({ email: "user@gym.test" }).lean()

        const res = await api().patch(`/api/v1/users/${target!._id}`).set(bearer(token)).send({ role: "employee" })
        expect(res.status).toBe(200)
        expect(res.body.data.role).toBe("employee")

        expect((await api().patch("/api/v1/users/123").set(bearer(token)).send({ role: "employee" })).status).toBe(400)
    })
})


describe("Admin inicial (primer arranque)", () => {
    const config = {
        INITIAL_ADMIN_NAME: "Dueño del gym",
        INITIAL_ADMIN_EMAIL: "Dueno@Gym.test",
        INITIAL_ADMIN_PASSWORD: "ClaveInicial1!",
    }

    it("crea el admin si no existe ninguno, y ese admin puede entrar", async () => {
        expect(await ensureInitialAdmin(config)).toBe("created")

        const admin = await UserModel.findOne({ email: "dueno@gym.test" }).select("+password").lean()
        expect(admin).toMatchObject({ role: "admin", status: true })
        expect(admin!.password).not.toBe(config.INITIAL_ADMIN_PASSWORD)

        const login = await api().post("/api/v1/auth/login").send({ email: "dueno@gym.test", password: "ClaveInicial1!" })
        expect(login.status).toBe(200)
        expect(login.body.data.user.role).toBe("admin")
    })

    it("no hace nada en los siguientes arranques", async () => {
        await ensureInitialAdmin(config)
        expect(await ensureInitialAdmin({ ...config, INITIAL_ADMIN_EMAIL: "otro@gym.test" })).toBe("exists")
        expect(await UserModel.countDocuments({ role: "admin" })).toBe(1)
    })

    it("si ya hay un admin no exige las variables", async () => {
        await loginAs("admin")
        expect(await ensureInitialAdmin({})).toBe("exists")
    })

    it("falla con un mensaje claro si no hay admin ni datos para crearlo", async () => {
        await loginAs("employee")
        await expect(ensureInitialAdmin({ INITIAL_ADMIN_EMAIL: "a@gym.test" })).rejects.toThrow("INITIAL_ADMIN_PASSWORD")
        expect(await UserModel.countDocuments({ role: "admin" })).toBe(0)
    })
})
