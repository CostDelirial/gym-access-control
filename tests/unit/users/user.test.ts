import { describe, it, expect, vi } from "vitest"
import { Types } from "mongoose"

vi.mock("../../../src/modules/users/repositories/user.repository", () => ({
    userRepository: {
        findAll: vi.fn(),
        findById: vi.fn(),
        findByEmail: vi.fn(),
        create: vi.fn(),
        updateById: vi.fn(),
    },
}))

import { userService } from "../../../src/modules/users/services/user.service"
import { userController } from "../../../src/modules/users/controllers/user.controller"
import { userRepository } from "../../../src/modules/users/repositories/user.repository"
import { DataHasher } from "../../../src/shared/utils/hasher"
import { mockRequest, mockResponse, mockNext } from "../../helpers/http"

const repo = vi.mocked(userRepository)
const ID = new Types.ObjectId().toString()

describe("userService.createUser", () => {
    it("hashea la contraseña, normaliza el correo y no devuelve el password", async () => {
        repo.findByEmail.mockResolvedValue(null)
        repo.create.mockImplementation(async (data: any) => ({ toObject: () => ({ _id: ID, ...data }) }) as any)

        const user: any = await userService.createUser({ name: "Ana", email: "ANA@mail.com", password: "Secreta123!" })

        const saved = repo.create.mock.calls[0]![0]
        expect(saved.email).toBe("ana@mail.com")
        expect(saved.password).not.toBe("Secreta123!")
        expect(await DataHasher.comparePassword("Secreta123!", saved.password)).toBe(true)
        expect(user).not.toHaveProperty("password")
    })

    it("409 si el correo ya existe", async () => {
        repo.findByEmail.mockResolvedValue({ _id: "otro" } as any)
        await expect(userService.createUser({ name: "Ana", email: "a@mail.com", password: "Secreta123!" }))
            .rejects.toMatchObject({ statusCode: 409 })
        expect(repo.create).not.toHaveBeenCalled()
    })
})

describe("userService.updateUser", () => {
    it("404 si el usuario no existe", async () => {
        repo.findById.mockResolvedValue(null)
        await expect(userService.updateUser(ID, { name: "X" })).rejects.toMatchObject({ statusCode: 404 })
    })

    it("409 si el correo pertenece a otro usuario", async () => {
        repo.findById.mockResolvedValue({ _id: ID } as any)
        repo.findByEmail.mockResolvedValue({ _id: new Types.ObjectId() } as any)
        await expect(userService.updateUser(ID, { email: "otro@mail.com" })).rejects.toMatchObject({ statusCode: 409 })
    })

    it("permite conservar su propio correo y hashea la nueva contraseña", async () => {
        repo.findById.mockResolvedValue({ _id: ID } as any)
        repo.findByEmail.mockResolvedValue({ _id: new Types.ObjectId(ID) } as any)
        repo.updateById.mockResolvedValue({ _id: ID } as any)

        await userService.updateUser(ID, { email: "MIO@mail.com", password: "Nueva123!" })

        const data = repo.updateById.mock.calls[0]![1]
        expect(data.email).toBe("mio@mail.com")
        expect(await DataHasher.comparePassword("Nueva123!", data.password!)).toBe(true)
    })
})

describe("userService.updateMyProfile", () => {
    it("ignora role y status aunque lleguen", async () => {
        repo.findById.mockResolvedValue({ _id: ID } as any)
        repo.updateById.mockResolvedValue({ _id: ID } as any)

        await userService.updateMyProfile(ID, { name: "Nuevo", role: "admin", status: false } as any)

        expect(repo.updateById).toHaveBeenCalledWith(ID, { name: "Nuevo" })
    })
})

describe("userController.createUser (permisos por rol)", () => {
    const body = { name: "Nuevo", email: "nuevo@mail.com", password: "Secreta123!" }
    const run = async (requesterRole: string, role?: string) => {
        repo.findByEmail.mockResolvedValue(null)
        repo.create.mockImplementation(async (data: any) => ({ toObject: () => ({ _id: ID, ...data }) }) as any)
        const req = mockRequest({ body: role ? { ...body, role } : body, user: { id: ID, role: requesterRole } })
        const res = mockResponse()
        const next = mockNext()
        await userController.createUser(req, res, next)
        return { res, next }
    }

    it("un empleado puede crear un usuario básico", async () => {
        const { res, next } = await run("employee")
        expect(res.statusCode).toBe(201)
        expect(next).not.toHaveBeenCalled()
    })

    it.each(["admin", "employee"])("un empleado NO puede crear un %s", async (role) => {
        const { next } = await run("employee", role)
        expect(next.mock.calls[0]![0]).toMatchObject({ statusCode: 403 })
        expect(repo.create).not.toHaveBeenCalled()
    })

    it("un admin puede crear otro admin", async () => {
        const { res } = await run("admin", "admin")
        expect(res.statusCode).toBe(201)
        expect(repo.create.mock.calls[0]![0].role).toBe("admin")
    })
})
