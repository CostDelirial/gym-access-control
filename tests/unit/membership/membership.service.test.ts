import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { Types } from "mongoose"

vi.mock("../../../src/modules/partner/repositories/partner.repository", () => ({
    partnerRepository: { findById: vi.fn() },
}))
vi.mock("../../../src/modules/membership/repositories/membership.repository", () => ({
    membershipRepository: {
        create: vi.fn(async (data) => ({ _id: new Types.ObjectId(), status: "active", ...data })),
        findById: vi.fn(),
        findAll: vi.fn(),
        findLatestByPartner: vi.fn(),
        findAllByPartner: vi.fn(),
        updateStatus: vi.fn(),
    },
}))

import { membershipService } from "../../../src/modules/membership/services/membership.service"
import { partnerRepository } from "../../../src/modules/partner/repositories/partner.repository"
import { membershipRepository } from "../../../src/modules/membership/repositories/membership.repository"

const PARTNER_ID = "507f1f77bcf86cd799439011"
const MEMBERSHIP_ID = "507f1f77bcf86cd799439022"
const partnerRepo = vi.mocked(partnerRepository)
const membershipRepo = vi.mocked(membershipRepository)

const activePartner = { _id: new Types.ObjectId(PARTNER_ID), active: true } as any

describe("membershipService.create", () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-12-08T18:00:00Z"))
    })
    afterEach(() => vi.useRealTimers())

    it("crea la membresía con fechas calculadas", async () => {
        partnerRepo.findById.mockResolvedValue(activePartner)
        membershipRepo.findLatestByPartner.mockResolvedValue(null)

        const result: any = await membershipService.create({ partnerId: PARTNER_ID, type: "weekly", price: 200 })

        const saved = membershipRepo.create.mock.calls[0]![0]
        expect(saved.partnerId).toBeInstanceOf(Types.ObjectId)
        expect(saved.partnerId.toString()).toBe(PARTNER_ID)
        expect(saved.price).toBe(200)
        expect(saved.startDate.toISOString()).toBe("2026-12-08T06:00:00.000Z")
        expect(saved.endDate.toISOString()).toBe("2026-12-15T06:00:00.000Z")
        expect(result.type).toBe("weekly")
    })

    it("encadena con la membresía vigente anterior", async () => {
        partnerRepo.findById.mockResolvedValue(activePartner)
        membershipRepo.findLatestByPartner.mockResolvedValue({ endDate: new Date("2026-12-20T06:00:00Z") } as any)

        await membershipService.create({ partnerId: PARTNER_ID, type: "daily", price: 50 })

        const saved = membershipRepo.create.mock.calls[0]![0]
        expect(saved.startDate.toISOString()).toBe("2026-12-20T06:00:00.000Z")
        expect(saved.endDate.toISOString()).toBe("2026-12-21T06:00:00.000Z")
    })

    it("404 si el socio no existe", async () => {
        partnerRepo.findById.mockResolvedValue(null)
        await expect(membershipService.create({ partnerId: PARTNER_ID, type: "daily", price: 50 }))
            .rejects.toMatchObject({ statusCode: 404 })
        expect(membershipRepo.create).not.toHaveBeenCalled()
    })

    it("403 si el socio está inactivo", async () => {
        partnerRepo.findById.mockResolvedValue({ ...activePartner, active: false })
        await expect(membershipService.create({ partnerId: PARTNER_ID, type: "daily", price: 50 }))
            .rejects.toMatchObject({ statusCode: 403 })
    })

    it("400 si el id del socio no es válido", async () => {
        await expect(membershipService.create({ partnerId: "xyz", type: "daily", price: 50 }))
            .rejects.toMatchObject({ statusCode: 400 })
        expect(partnerRepo.findById).not.toHaveBeenCalled()
    })
})

describe("membershipService.cancelMembership", () => {
    const future = new Date(Date.now() + 86_400_000)
    const past = new Date(Date.now() - 86_400_000)

    it("cancela una membresía vigente", async () => {
        membershipRepo.findById.mockResolvedValue({ status: "active", endDate: future } as any)
        membershipRepo.updateStatus.mockResolvedValue({ status: "cancelled" } as any)

        await membershipService.cancelMembership(MEMBERSHIP_ID)

        expect(membershipRepo.updateStatus).toHaveBeenCalledWith(MEMBERSHIP_ID, "cancelled")
    })

    it("409 si ya estaba cancelada", async () => {
        membershipRepo.findById.mockResolvedValue({ status: "cancelled", endDate: future } as any)
        await expect(membershipService.cancelMembership(MEMBERSHIP_ID)).rejects.toMatchObject({ statusCode: 409 })
    })

    it("409 si ya venció", async () => {
        membershipRepo.findById.mockResolvedValue({ status: "active", endDate: past } as any)
        await expect(membershipService.cancelMembership(MEMBERSHIP_ID)).rejects.toMatchObject({ statusCode: 409 })
        expect(membershipRepo.updateStatus).not.toHaveBeenCalled()
    })

    it("404 si no existe", async () => {
        membershipRepo.findById.mockResolvedValue(null)
        await expect(membershipService.cancelMembership(MEMBERSHIP_ID)).rejects.toMatchObject({ statusCode: 404 })
    })

    it("400 con id inválido", async () => {
        await expect(membershipService.cancelMembership("abc")).rejects.toMatchObject({ statusCode: 400 })
    })
})

describe("membershipService consultas", () => {
    it("getByPartner devuelve el historial del socio", async () => {
        partnerRepo.findById.mockResolvedValue(activePartner)
        membershipRepo.findAllByPartner.mockResolvedValue([{ type: "daily" }] as any)

        const result = await membershipService.getByPartner(PARTNER_ID)

        expect(result).toHaveLength(1)
        expect(membershipRepo.findAllByPartner.mock.calls[0]![0].toString()).toBe(PARTNER_ID)
    })

    it("getByPartner 404 si el socio no existe", async () => {
        partnerRepo.findById.mockResolvedValue(null)
        await expect(membershipService.getByPartner(PARTNER_ID)).rejects.toMatchObject({ statusCode: 404 })
    })

    it("getMembershipId 404 si no existe", async () => {
        membershipRepo.findById.mockResolvedValue(null)
        await expect(membershipService.getMembershipId(MEMBERSHIP_ID)).rejects.toMatchObject({ statusCode: 404 })
    })

    it("getAll pasa los filtros al repositorio", async () => {
        membershipRepo.findAll.mockResolvedValue({ data: [], total: 0 } as any)
        await membershipService.getAll({ page: 2, limit: 5, status: "active" })
        expect(membershipRepo.findAll).toHaveBeenCalledWith({ page: 2, limit: 5, status: "active" })
    })
})
