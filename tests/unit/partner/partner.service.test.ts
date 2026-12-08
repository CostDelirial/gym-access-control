import { describe, it, expect, vi } from "vitest"
import { Types } from "mongoose"

vi.mock("../../../src/modules/partner/repositories/partner.repository", () => ({
    partnerRepository: {
        create: vi.fn(),
        findAll: vi.fn(),
        findById: vi.fn(),
        findByEmail: vi.fn(),
        updateById: vi.fn(),
        deleteById: vi.fn(),
        activePartner: vi.fn(),
    },
}))

import { partnerService } from "../../../src/modules/partner/services/partner.service"
import { partnerRepository } from "../../../src/modules/partner/repositories/partner.repository"

const repo = vi.mocked(partnerRepository)
const ID = new Types.ObjectId().toString()
const partner = { name: "Juan", lastName: "Pérez", phone: "5512345678" }

describe("partnerService.createPartner", () => {
    it("normaliza el correo antes de guardar", async () => {
        repo.findByEmail.mockResolvedValue(null)
        repo.create.mockResolvedValue({ _id: ID } as any)

        await partnerService.createPartner({ ...partner, email: " Juan@MAIL.com " })

        expect(repo.findByEmail).toHaveBeenCalledWith("juan@mail.com")
        expect(repo.create).toHaveBeenCalledWith({ ...partner, email: "juan@mail.com" })
    })

    it("no busca duplicados si no hay correo", async () => {
        repo.create.mockResolvedValue({ _id: ID } as any)
        await partnerService.createPartner(partner)
        expect(repo.findByEmail).not.toHaveBeenCalled()
    })

    it("409 si el correo ya existe", async () => {
        repo.findByEmail.mockResolvedValue({ _id: new Types.ObjectId() } as any)
        await expect(partnerService.createPartner({ ...partner, email: "a@mail.com" })).rejects.toMatchObject({ statusCode: 409 })
    })

    it("convierte el error 11000 de Mongo en 409", async () => {
        repo.create.mockRejectedValue({ code: 11000 })
        await expect(partnerService.createPartner(partner)).rejects.toMatchObject({ statusCode: 409 })
    })
})

describe("partnerService.updatePartner", () => {
    it("400 con id inválido", async () => {
        await expect(partnerService.updatePartner("abc", { name: "X" } as any)).rejects.toMatchObject({ statusCode: 400 })
    })

    it("404 si no existe", async () => {
        repo.findById.mockResolvedValue(null)
        await expect(partnerService.updatePartner(ID, { name: "Pedro" } as any)).rejects.toMatchObject({ statusCode: 404 })
    })

    it("409 si el correo es de otro socio", async () => {
        repo.findById.mockResolvedValue({ _id: ID } as any)
        repo.findByEmail.mockResolvedValue({ _id: new Types.ObjectId() } as any)
        await expect(partnerService.updatePartner(ID, { email: "x@mail.com" } as any)).rejects.toMatchObject({ statusCode: 409 })
    })

    it("actualiza con el correo normalizado", async () => {
        repo.findById.mockResolvedValue({ _id: ID } as any)
        repo.findByEmail.mockResolvedValue(null)
        repo.updateById.mockResolvedValue({ _id: ID } as any)

        await partnerService.updatePartner(ID, { email: "NUEVO@mail.com" } as any)

        expect(repo.updateById).toHaveBeenCalledWith(ID, { email: "nuevo@mail.com" })
    })
})

describe("partnerService activar / desactivar / consultar", () => {
    it("desactivar llama al repositorio con false", async () => {
        repo.activePartner.mockResolvedValue({ _id: ID, active: false } as any)
        await partnerService.desactivePartner(ID)
        expect(repo.activePartner).toHaveBeenCalledWith(ID, false)
    })

    it("activar llama al repositorio con true", async () => {
        repo.activePartner.mockResolvedValue({ _id: ID, active: true } as any)
        await partnerService.activatePartner(ID)
        expect(repo.activePartner).toHaveBeenCalledWith(ID, true)
    })

    it("activar 404 si no existe", async () => {
        repo.activePartner.mockResolvedValue(null)
        await expect(partnerService.activatePartner(ID)).rejects.toMatchObject({ statusCode: 404 })
    })

    it("getPartnerById solo lee: nunca borra", async () => {
        repo.findById.mockResolvedValue({ _id: ID } as any)
        await partnerService.getPartnerById(ID)
        expect(repo.deleteById).not.toHaveBeenCalled()
    })
})
