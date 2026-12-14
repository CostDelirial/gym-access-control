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
vi.mock("../../../src/modules/membership/repositories/membership.repository", () => ({
    membershipRepository: { existsForPartner: vi.fn(async () => false) },
}))
vi.mock("../../../src/modules/membership/services/membership.service", () => ({
    membershipService: { createForPartner: vi.fn() },
}))
vi.mock("../../../src/realtime/notifier", () => ({ notify: vi.fn() }))
vi.mock("../../../src/modules/attendance/repositories/attendance.repository", () => ({
    attendanceRepository: { existsForPartner: vi.fn(async () => false) },
}))

import { partnerService } from "../../../src/modules/partner/services/partner.service"
import { partnerRepository } from "../../../src/modules/partner/repositories/partner.repository"
import { membershipRepository } from "../../../src/modules/membership/repositories/membership.repository"
import { attendanceRepository } from "../../../src/modules/attendance/repositories/attendance.repository"
import { membershipService } from "../../../src/modules/membership/services/membership.service"
import { notify } from "../../../src/realtime/notifier"

const repo = vi.mocked(partnerRepository)
const ID = new Types.ObjectId().toString()
const partner = { name: "Juan", lastName: "Pérez", phone: "5512345678" }

describe("partnerService.createPartner", () => {
    it("normaliza el correo antes de guardar", async () => {
        repo.findByEmail.mockResolvedValue(null)
        repo.create.mockResolvedValue({ _id: ID } as any)

        await partnerService.createPartner({ ...partner, email: " Juan@MAIL.com " })

        expect(repo.findByEmail).toHaveBeenCalledWith("juan@mail.com")
        // Sin foto se guarda photoUrl: null
        expect(repo.create).toHaveBeenCalledWith({ ...partner, email: "juan@mail.com", photoUrl: null })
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


describe("partnerService.deletePartner", () => {
    it("elimina a un socio sin historial", async () => {
        vi.mocked(membershipRepository.existsForPartner).mockResolvedValue(false)
        vi.mocked(attendanceRepository.existsForPartner).mockResolvedValue(false)
        repo.deleteById.mockResolvedValue({ _id: new Types.ObjectId(ID) } as any)

        await partnerService.deletePartner(ID)
        expect(repo.deleteById).toHaveBeenCalledWith(ID)
    })

    it.each([
        ["membresías", true, false],
        ["entradas", false, true],
    ])("409 si tiene historial de %s", async (_label, memberships, attendance) => {
        vi.mocked(membershipRepository.existsForPartner).mockResolvedValue(memberships)
        vi.mocked(attendanceRepository.existsForPartner).mockResolvedValue(attendance)

        await expect(partnerService.deletePartner(ID)).rejects.toMatchObject({ statusCode: 409 })
        expect(repo.deleteById).not.toHaveBeenCalled()
    })
})


describe("partnerService.createPartnerWithMembership", () => {
    const input = { ...partner, email: " Nuevo@MAIL.com ", membership: { type: "monthly" as const, price: 500 } }
    const saved = { _id: new Types.ObjectId(ID), ...partner, email: "nuevo@mail.com", active: true } as any

    it("crea al socio y su membresía, y avisa de ambos al final", async () => {
        repo.findByEmail.mockResolvedValue(null)
        repo.create.mockResolvedValue(saved)
        vi.mocked(membershipService.createForPartner).mockResolvedValue({ _id: new Types.ObjectId(), type: "monthly" } as any)

        const result = await partnerService.createPartnerWithMembership(input)

        // El socio se guarda sin el campo membership y con el correo normalizado
        expect(repo.create).toHaveBeenCalledWith({ ...partner, email: "nuevo@mail.com", photoUrl: null })
        expect(vi.mocked(membershipService.createForPartner).mock.calls[0]![0].toString()).toBe(ID)
        expect(membershipService.createForPartner).toHaveBeenCalledWith(saved._id, { type: "monthly", price: 500 })
        expect(result.partner).toBe(saved)
        expect(vi.mocked(notify).mock.calls.map((call) => call[0])).toEqual(["partner:created", "membership:created"])
    })

    it("si la membresía falla, borra al socio recién creado y no avisa nada", async () => {
        repo.findByEmail.mockResolvedValue(null)
        repo.create.mockResolvedValue(saved)
        vi.mocked(membershipService.createForPartner).mockRejectedValue(new Error("mongo caído"))

        await expect(partnerService.createPartnerWithMembership(input)).rejects.toThrow("mongo caído")

        expect(repo.deleteById).toHaveBeenCalledWith(ID)
        expect(notify).not.toHaveBeenCalled()
    })

    it("409 por correo repetido sin crear nada", async () => {
        repo.findByEmail.mockResolvedValue({ _id: new Types.ObjectId() } as any)

        await expect(partnerService.createPartnerWithMembership(input)).rejects.toMatchObject({ statusCode: 409 })
        expect(repo.create).not.toHaveBeenCalled()
        expect(membershipService.createForPartner).not.toHaveBeenCalled()
    })
})
