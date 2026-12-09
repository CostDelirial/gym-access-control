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
        findCurrentByPartner: vi.fn(),
        existsForPartner: vi.fn(),
        expireOverdue: vi.fn(),
    },
}))
vi.mock("../../../src/realtime/notifier", () => ({ notify: vi.fn() }))

import { membershipService } from "../../../src/modules/membership/services/membership.service"
import { partnerRepository } from "../../../src/modules/partner/repositories/partner.repository"
import { membershipRepository } from "../../../src/modules/membership/repositories/membership.repository"
import { notify } from "../../../src/realtime/notifier"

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

    const current = () => ({
        _id: new Types.ObjectId(MEMBERSHIP_ID),
        partnerId: new Types.ObjectId(PARTNER_ID),
        status: "active",
        endDate: future,
    }) as any

    it("cancela una membresía vigente", async () => {
        membershipRepo.findById.mockResolvedValue(current())
        membershipRepo.findLatestByPartner.mockResolvedValue(current())
        membershipRepo.updateStatus.mockResolvedValue({ status: "cancelled" } as any)

        await membershipService.cancelMembership(MEMBERSHIP_ID)

        expect(membershipRepo.updateStatus).toHaveBeenCalledWith(MEMBERSHIP_ID, "cancelled")
    })

    it("409 si hay una membresía posterior encadenada (dejaría un hueco)", async () => {
        membershipRepo.findById.mockResolvedValue(current())
        membershipRepo.findLatestByPartner.mockResolvedValue({ ...current(), _id: new Types.ObjectId() })

        await expect(membershipService.cancelMembership(MEMBERSHIP_ID)).rejects.toMatchObject({ statusCode: 409 })
        expect(membershipRepo.updateStatus).not.toHaveBeenCalled()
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


describe("membershipService.getAccessStatus", () => {
    const NOW = new Date("2026-12-08T18:00:00Z")
    const membership = (start: string, end: string) =>
        ({ _id: new Types.ObjectId(), startDate: new Date(start), endDate: new Date(end) }) as any

    it("permite el acceso con membresía vigente y calcula los días restantes", async () => {
        const m = membership("2026-12-08T06:00:00Z", "2026-12-15T06:00:00Z")
        partnerRepo.findById.mockResolvedValue(activePartner)
        membershipRepo.findCurrentByPartner.mockResolvedValue(m)
        membershipRepo.findLatestByPartner.mockResolvedValue(m)

        const access = await membershipService.getAccessStatus(PARTNER_ID, NOW)

        expect(access).toMatchObject({ hasAccess: true, reason: null, daysLeft: 7, currentMembership: m })
        expect(access.paidUntil?.toISOString()).toBe("2026-12-15T06:00:00.000Z")
    })

    it("paidUntil incluye las membresías encadenadas a futuro", async () => {
        partnerRepo.findById.mockResolvedValue(activePartner)
        membershipRepo.findCurrentByPartner.mockResolvedValue(membership("2026-12-08T06:00:00Z", "2026-12-09T06:00:00Z"))
        membershipRepo.findLatestByPartner.mockResolvedValue(membership("2026-12-09T06:00:00Z", "2026-12-16T06:00:00Z"))

        const access = await membershipService.getAccessStatus(PARTNER_ID, NOW)
        expect(access.paidUntil?.toISOString()).toBe("2026-12-16T06:00:00.000Z")
    })

    it("niega sin membresía", async () => {
        partnerRepo.findById.mockResolvedValue(activePartner)
        membershipRepo.findCurrentByPartner.mockResolvedValue(null)
        membershipRepo.findLatestByPartner.mockResolvedValue(membership("2026-11-01T06:00:00Z", "2026-11-08T06:00:00Z"))

        const access = await membershipService.getAccessStatus(PARTNER_ID, NOW)
        expect(access).toMatchObject({ hasAccess: false, reason: "no_membership", paidUntil: null, daysLeft: 0 })
    })

    it("niega si la membresía pagada todavía no empieza", async () => {
        partnerRepo.findById.mockResolvedValue(activePartner)
        membershipRepo.findCurrentByPartner.mockResolvedValue(null)
        membershipRepo.findLatestByPartner.mockResolvedValue(membership("2026-12-10T06:00:00Z", "2026-12-11T06:00:00Z"))

        const access = await membershipService.getAccessStatus(PARTNER_ID, NOW)
        expect(access).toMatchObject({ hasAccess: false, reason: "membership_not_started" })
    })

    it("niega a un socio inactivo aunque tenga membresía", async () => {
        const m = membership("2026-12-08T06:00:00Z", "2026-12-15T06:00:00Z")
        partnerRepo.findById.mockResolvedValue({ ...activePartner, active: false })
        membershipRepo.findCurrentByPartner.mockResolvedValue(m)
        membershipRepo.findLatestByPartner.mockResolvedValue(m)

        const access = await membershipService.getAccessStatus(PARTNER_ID, NOW)
        expect(access).toMatchObject({ hasAccess: false, reason: "partner_inactive" })
    })

    it("404 si el socio no existe y 400 con id inválido", async () => {
        partnerRepo.findById.mockResolvedValue(null)
        await expect(membershipService.getAccessStatus(PARTNER_ID)).rejects.toMatchObject({ statusCode: 404 })
        await expect(membershipService.getAccessStatus("xyz")).rejects.toMatchObject({ statusCode: 400 })
    })
})

describe("membershipService.expireOverdue", () => {
    it("avisa por socket solo cuando venció alguna", async () => {
        membershipRepo.expireOverdue.mockResolvedValueOnce([{ _id: new Types.ObjectId(), partnerId: new Types.ObjectId() }] as any)
        expect(await membershipService.expireOverdue()).toBe(1)
        expect(notify).toHaveBeenCalledWith("membership:expired", expect.objectContaining({ count: 1 }), { roles: ["admin"] })

        vi.mocked(notify).mockClear()
        membershipRepo.expireOverdue.mockResolvedValueOnce([])
        expect(await membershipService.expireOverdue()).toBe(0)
        expect(notify).not.toHaveBeenCalled()
    })
})
