import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest"
import { createServer, Server as HttpServer } from "http"
import type { AddressInfo } from "net"
import { io as connect, Socket as ClientSocket } from "socket.io-client"
import jwt from "jsonwebtoken"

import app from "../../src/index"
import { initSocket, closeSocket } from "../../src/realtime/socket"
import { SOCKET_EVENTS } from "../../src/realtime/events"
import { env } from "../../src/config/env"
import UserModel from "../../src/modules/users/models/user.model"
import { api, loginAs, bearer, newPartner, PASSWORD } from "./helpers"

let httpServer: HttpServer
let url: string
const clients: ClientSocket[] = []

beforeAll(async () => {
    httpServer = createServer(app)
    initSocket(httpServer)
    await new Promise<void>((resolve) => httpServer.listen(0, resolve))
    url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`
})

afterEach(() => {
    clients.splice(0).forEach((client) => client.disconnect())
})

afterAll(async () => {
    await closeSocket()
})

/** Conecta un cliente y espera a que el servidor lo acepte (o lo rechace) */
const connectClient = (token?: string) =>
    new Promise<ClientSocket>((resolve, reject) => {
        const client = connect(url, { auth: token ? { token } : {}, transports: ["websocket"], reconnection: false })
        clients.push(client)
        client.on("connect", () => resolve(client))
        client.on("connect_error", reject)
    })

/** Espera un evento concreto; falla si no llega a tiempo */
const waitFor = <T = any>(client: ClientSocket, event: string, ms = 2000) =>
    new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`No llegó el evento ${event}`)), ms)
        client.once(event, (payload: T) => { clearTimeout(timer); resolve(payload) })
    })

/** Registra todo lo que recibe un cliente, para comprobar que NO le llegó algo */
const record = (client: ClientSocket) => {
    const received: string[] = []
    client.onAny((event) => received.push(event))
    return received
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe("Conexión por socket", () => {
    it("rechaza conexiones sin token", async () => {
        await expect(connectClient()).rejects.toThrow("Se requiere autenticacion")
    })

    it("rechaza tokens inválidos o expirados", async () => {
        await expect(connectClient("basura")).rejects.toThrow("Incorrecto o expiro")
        const expired = jwt.sign({ role: "admin" }, env.JWT_ACCESS_SECRET, { subject: "x", expiresIn: -10 })
        await expect(connectClient(expired)).rejects.toThrow("Incorrecto o expiro")
    })

    it("acepta un token válido (también con prefijo Bearer)", async () => {
        const token = await loginAs("admin")
        expect((await connectClient(token)).connected).toBe(true)
        expect((await connectClient(`Bearer ${token}`)).connected).toBe(true)
    })
})

describe("Eventos de socios y membresías", () => {
    it("el admin recibe partner:created, partner:updated y membership:* al instante", async () => {
        const admin = await loginAs("admin")
        const socket = await connectClient(admin)

        const created = waitFor(socket, SOCKET_EVENTS.PARTNER_CREATED)
        const res = await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner({ name: "Lucía" }))
        const partner = await created
        expect(partner).toMatchObject({ _id: res.body.data._id, name: "Lucía", active: true })

        const updated = waitFor(socket, SOCKET_EVENTS.PARTNER_UPDATED)
        await api().patch(`/api/v1/partners/${partner._id}/deactivate`).set(bearer(admin))
        expect((await updated).active).toBe(false)

        const reactivated = waitFor(socket, SOCKET_EVENTS.PARTNER_UPDATED)
        await api().patch(`/api/v1/partners/${partner._id}/activate`).set(bearer(admin))
        expect((await reactivated).active).toBe(true)

        const sold = waitFor(socket, SOCKET_EVENTS.MEMBERSHIP_CREATED)
        await api().post("/api/v1/memberships").set(bearer(admin)).send({ partnerId: partner._id, type: "weekly", price: 200 })
        const membership = await sold
        expect(membership).toMatchObject({ partnerId: partner._id, type: "weekly", status: "active" })

        const cancelled = waitFor(socket, SOCKET_EVENTS.MEMBERSHIP_UPDATED)
        await api().patch(`/api/v1/memberships/${membership._id}/cancel`).set(bearer(admin))
        expect(await cancelled).toMatchObject({ _id: membership._id, status: "cancelled" })
    })

    it("un empleado NO recibe datos de socios ni membresías (no puede leerlos por HTTP)", async () => {
        const admin = await loginAs("admin")
        const employeeSocket = await connectClient(await loginAs("employee"))
        const adminSocket = await connectClient(admin)
        const employeeReceived = record(employeeSocket)

        const adminGotIt = waitFor(adminSocket, SOCKET_EVENTS.PARTNER_CREATED)
        await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner())
        await adminGotIt
        await pause(150)

        expect(employeeReceived).toEqual([])
    })

    it("una petición rechazada no emite nada", async () => {
        const admin = await loginAs("admin")
        const socket = await connectClient(admin)
        const received = record(socket)

        await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner({ phone: "123" })).expect(400)
        await api().post("/api/v1/memberships").set(bearer(admin)).send({ partnerId: "507f1f77bcf86cd799439011", type: "daily", price: 1 }).expect(404)
        await pause(150)

        expect(received).toEqual([])
    })

    it("el alta con membresía avisa partner:created y membership:created", async () => {
        const admin = await loginAs("admin")
        const socket = await connectClient(admin)
        const partnerEvent = waitFor(socket, SOCKET_EVENTS.PARTNER_CREATED)
        const membershipEvent = waitFor(socket, SOCKET_EVENTS.MEMBERSHIP_CREATED)

        const res = await api().post("/api/v1/partners/with-membership").set(bearer(admin))
            .send(newPartner({ membership: { type: "daily", price: 50 } })).expect(201)

        expect((await partnerEvent)._id).toBe(res.body.data.partner._id)
        expect((await membershipEvent).partnerId).toBe(res.body.data.partner._id)
    })
})

describe("Auditoría en vivo", () => {
    it("el admin recibe audit:created; recepción no", async () => {
        const admin = await loginAs("admin")
        const adminSocket = await connectClient(admin)
        const employeeSocket = await connectClient(await loginAs("employee"))
        const employeeReceived = record(employeeSocket)

        const audited = waitFor(adminSocket, SOCKET_EVENTS.AUDIT_CREATED)
        await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner()).expect(201)

        expect(await audited).toMatchObject({ action: "partner.created", entity: "partner", actor: { email: "admin@gym.test" } })
        await pause(150)
        expect(employeeReceived).not.toContain(SOCKET_EVENTS.AUDIT_CREATED)
    })
})

describe("Logout y sockets", () => {
    it("el logout desconecta solo los sockets de esa sesión y el token ya no puede reconectar", async () => {
        const token = await loginAs("admin")
        const other = (await api().post("/api/v1/auth/login").send({ email: "admin@gym.test", password: PASSWORD })).body.data.accessToken
        const closing = await connectClient(token)
        const staying = await connectClient(other)

        const disconnected = new Promise<string>((resolve) => closing.once("disconnect", resolve))
        await api().post("/api/v1/auth/logout").set(bearer(token)).expect(200)

        expect(await disconnected).toBe("io server disconnect")
        await pause(150)
        expect(staying.connected).toBe(true)
        await expect(connectClient(token)).rejects.toThrow("La sesión fue cerrada")
    })
})

describe("Eventos de usuarios", () => {
    it("los admins ven altas de usuarios sin password", async () => {
        const admin = await loginAs("admin")
        const socket = await connectClient(admin)

        const created = waitFor(socket, SOCKET_EVENTS.USER_CREATED)
        await api().post("/api/v1/users").set(bearer(admin)).send({ name: "Nuevo", email: "nuevo@gym.test", password: "Secreta123!" }).expect(201)
        const user = await created

        expect(user).toMatchObject({ email: "nuevo@gym.test", role: "user" })
        expect(user).not.toHaveProperty("password")
    })

    it("un usuario recibe user:updated solo de SU perfil", async () => {
        const anaToken = await loginAs("user", "ana@gym.test")
        const luisToken = await loginAs("user", "luis@gym.test")
        const anaSocket = await connectClient(anaToken)
        const luisSocket = await connectClient(luisToken)
        const luisReceived = record(luisSocket)

        const updated = waitFor(anaSocket, SOCKET_EVENTS.USER_UPDATED)
        await api().patch("/api/v1/users/me").set(bearer(anaToken)).send({ name: "Ana María" })

        const payload = await updated
        expect(payload).toMatchObject({ name: "Ana María", email: "ana@gym.test" })
        expect(payload).not.toHaveProperty("password")
        await pause(150)
        expect(luisReceived).toEqual([])
    })

    it("al desactivar a un usuario se cierran sus sockets", async () => {
        const admin = await loginAs("admin")
        const userToken = await loginAs("user")
        const userSocket = await connectClient(userToken)
        const target = await UserModel.findOne({ email: "user@gym.test" }).lean()

        const disconnected = new Promise<string>((resolve) => userSocket.once("disconnect", resolve))
        await api().patch(`/api/v1/users/${target!._id}`).set(bearer(admin)).send({ status: false }).expect(200)

        expect(await disconnected).toBe("io server disconnect")
        // Y no puede volver a conectarse con su token
        await expect(connectClient(userToken)).rejects.toThrow("La cuenta no está activa")
    })

    it("al cambiar el rol se corta el socket y al reconectar recibe los eventos del rol nuevo", async () => {
        const admin = await loginAs("admin")
        const employeeToken = await loginAs("employee")
        const before = await connectClient(employeeToken)
        const target = await UserModel.findOne({ email: "employee@gym.test" }).lean()

        const disconnected = new Promise<string>((resolve) => before.once("disconnect", resolve))
        await api().patch(`/api/v1/users/${target!._id}`).set(bearer(admin)).send({ role: "admin" }).expect(200)
        expect(await disconnected).toBe("io server disconnect")

        // Mismo token, pero ahora entra a la sala de admin y recibe datos de socios
        const after = await connectClient(employeeToken)
        const created = waitFor(after, SOCKET_EVENTS.PARTNER_CREATED)
        await api().post("/api/v1/partners").set(bearer(admin)).send(newPartner()).expect(201)
        await created
    })
})
