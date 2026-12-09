import { describe, it, expect, vi } from "vitest"
import { Types } from "mongoose"

vi.mock("../../../src/modules/attendance/repositories/attendance.repository", () => ({
    attendanceRepository: { create: vi.fn(async (data) => ({ _id: new Types.ObjectId(), ...data })), findAll: vi.fn() },
}))
vi.mock("../../../src/modules/membership/services/membership.service", () => ({
    membershipService: { getAccessStatus: vi.fn() },
}))
vi.mock("../../../src/realtime/notifier", () => ({ notify: vi.fn() }))

import { attendanceService } from "../../../src/modules/attendance/services/attendance.service"
import { attendanceFiltersSchema } from "../../../src/modules/attendance/validators/attendance.validator"
import { attendanceRepository } from "../../../src/modules/attendance/repositories/attendance.repository"
import { membershipService } from "../../../src/modules/membership/services/membership.service"
import { notify } from "../../../src/realtime/notifier"

const PARTNER_ID = "507f1f77bcf86cd799439011"
const USER_ID = "507f1f77bcf86cd799439033"

describe("attendanceService.checkIn", () => {
    it("registra una entrada permitida con la membresía vigente y avisa a recepción", async () => {
        const membershipId = new Types.ObjectId()
        vi.mocked(membershipService.getAccessStatus).mockResolvedValue({
            hasAccess: true, reason: null, currentMembership: { _id: membershipId },
        } as any)

        const { attendance, access } = await attendanceService.checkIn(PARTNER_ID, { source: "manual", registeredBy: USER_ID })

        const saved = vi.mocked(attendanceRepository.create).mock.calls[0]![0]
        expect(saved).toMatchObject({ granted: true, reason: null, membershipId, source: "manual" })
        expect(saved.partnerId.toString()).toBe(PARTNER_ID)
        expect(saved.registeredBy!.toString()).toBe(USER_ID)
        expect(access.hasAccess).toBe(true)
        expect(notify).toHaveBeenCalledWith("attendance:created", attendance, { roles: ["admin", "employee"] })
    })

    it("también guarda las entradas negadas, con el motivo", async () => {
        vi.mocked(membershipService.getAccessStatus).mockResolvedValue({
            hasAccess: false, reason: "no_membership", currentMembership: null,
        } as any)

        await attendanceService.checkIn(PARTNER_ID, { source: "device" })

        const saved = vi.mocked(attendanceRepository.create).mock.calls[0]![0]
        expect(saved).toMatchObject({ granted: false, reason: "no_membership", membershipId: null, registeredBy: null, source: "device" })
    })

    it("propaga el 404 si el socio no existe y no guarda nada", async () => {
        vi.mocked(membershipService.getAccessStatus).mockRejectedValue(Object.assign(new Error("no"), { statusCode: 404 }))
        await expect(attendanceService.checkIn(PARTNER_ID, { source: "manual" })).rejects.toMatchObject({ statusCode: 404 })
        expect(attendanceRepository.create).not.toHaveBeenCalled()
    })
})

describe("attendanceFiltersSchema", () => {
    it("interpreta las fechas como días del gimnasio y hace 'to' inclusivo", () => {
        const parsed = attendanceFiltersSchema.parse({ from: "2026-12-01", to: "2026-12-01" })
        // America/Mexico_City es UTC-6
        expect(parsed.from?.toISOString()).toBe("2026-12-01T06:00:00.000Z")
        expect(parsed.to?.toISOString()).toBe("2026-12-02T06:00:00.000Z")
        expect(parsed).toMatchObject({ page: 1, limit: 20 })
    })

    it("convierte granted a booleano", () => {
        expect(attendanceFiltersSchema.parse({ granted: "false" }).granted).toBe(false)
    })

    it("rechaza rangos invertidos, fechas inválidas y campos desconocidos", () => {
        expect(attendanceFiltersSchema.safeParse({ from: "2026-12-05", to: "2026-12-01" }).success).toBe(false)
        expect(attendanceFiltersSchema.safeParse({ from: "2026-13-40" }).success).toBe(false)
        expect(attendanceFiltersSchema.safeParse({ foo: "1" }).success).toBe(false)
    })
})
