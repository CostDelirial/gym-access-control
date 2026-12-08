import { describe, it, expect, vi } from "vitest"
import jwt from "jsonwebtoken"
import { Types } from "mongoose"

vi.mock("../../../src/modules/users/repositories/user.repository", () => ({
    userRepository: { findByEmail: vi.fn() },
}))
vi.mock("../../../src/modules/users/services/user.service", () => ({
    userService: { createUser: vi.fn() },
}))

import { authService } from "../../../src/modules/auth/services/auth.service"
import { userRepository } from "../../../src/modules/users/repositories/user.repository"
import { userService } from "../../../src/modules/users/services/user.service"
import { DataHasher } from "../../../src/shared/utils/hasher"
import { env } from "../../../src/config/env"

const userRepo = vi.mocked(userRepository)
const id = new Types.ObjectId()

const storedUser = async (overrides = {}) => ({
    _id: id,
    name: "Ana",
    email: "ana@mail.com",
    password: await DataHasher.hashPassword("Secreta123!"),
    status: true,
    role: "admin",
    ...overrides,
}) as any

describe("authService.login", () => {
    it("devuelve un token válido con credenciales correctas", async () => {
        userRepo.findByEmail.mockResolvedValue(await storedUser())

        const result = await authService.login({ email: "ANA@mail.com", password: "Secreta123!" })

        expect(userRepo.findByEmail).toHaveBeenCalledWith("ana@mail.com")
        expect(result.tokenType).toBe("Bearer")
        expect(result.user).toEqual({ id: id.toString(), name: "Ana", email: "ana@mail.com", role: "admin" })
        expect(result.user).not.toHaveProperty("password")

        const payload = jwt.verify(result.accessToken, env.JWT_ACCESS_SECRET) as jwt.JwtPayload
        expect(payload.sub).toBe(id.toString())
        expect(payload.role).toBe("admin")
    })

    it("401 con contraseña incorrecta", async () => {
        userRepo.findByEmail.mockResolvedValue(await storedUser())
        await expect(authService.login({ email: "ana@mail.com", password: "Incorrecta1!" }))
            .rejects.toMatchObject({ statusCode: 401 })
    })

    it("401 si el usuario no existe, y aun así compara la contraseña (tiempo constante)", async () => {
        userRepo.findByEmail.mockResolvedValue(null)
        const compare = vi.spyOn(DataHasher, "comparePassword")

        await expect(authService.login({ email: "x@mail.com", password: "Secreta123!" }))
            .rejects.toMatchObject({ statusCode: 401, message: "Usuario o password incorrecto" })
        expect(compare).toHaveBeenCalledOnce()
    })

    it("401 si el usuario está desactivado aunque la contraseña sea correcta", async () => {
        userRepo.findByEmail.mockResolvedValue(await storedUser({ status: false }))
        await expect(authService.login({ email: "ana@mail.com", password: "Secreta123!" }))
            .rejects.toMatchObject({ statusCode: 401 })
    })
})

describe("authService.register", () => {
    it("crea el usuario con el correo en minúsculas y devuelve token", async () => {
        vi.mocked(userService.createUser).mockResolvedValue({ _id: id, name: "Ana", email: "ana@mail.com", role: "user" } as any)

        const result = await authService.register({ name: "Ana", email: "ANA@Mail.com", password: "12345678" })

        expect(userService.createUser).toHaveBeenCalledWith({ name: "Ana", email: "ana@mail.com", password: "12345678" })
        expect(result.user.role).toBe("user")
        expect(result.accessToken).toEqual(expect.any(String))
    })
})
