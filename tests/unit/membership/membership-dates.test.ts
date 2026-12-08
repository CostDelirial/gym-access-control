import { describe, it, expect } from "vitest"
import { DateTime } from "luxon"
import { calculateMembershipDates } from "../../../src/modules/membership/utils/membership-dates"
import { GYM_TIMEZONE } from "../../../src/config/timezone"

// 8 dic 2026, 12:00 hora del gimnasio
const purchasedAt = DateTime.fromISO("2026-12-08T12:00", { zone: GYM_TIMEZONE }).toJSDate()
const local = (date: Date) => DateTime.fromJSDate(date, { zone: GYM_TIMEZONE }).toISO()

describe("calculateMembershipDates", () => {
    it.each([
        ["daily", "2026-12-09"],
        ["weekly", "2026-12-15"],
        ["fortnightly", "2026-12-23"],
        ["monthly", "2027-01-08"],
    ] as const)("%s termina el %s", (type, expectedEnd) => {
        const { startDate, endDate } = calculateMembershipDates(type, purchasedAt, null)
        expect(local(startDate)).toBe("2026-12-08T00:00:00.000-06:00")
        expect(local(endDate)).toBe(`${expectedEnd}T00:00:00.000-06:00`)
    })

    it("empieza al inicio del día en la zona del gimnasio aunque en UTC ya sea otro día", () => {
        // 23:30 en CDMX = 05:30 UTC del día siguiente
        const lateNight = DateTime.fromISO("2026-12-08T23:30", { zone: GYM_TIMEZONE }).toJSDate()
        const { startDate } = calculateMembershipDates("daily", lateNight)
        expect(local(startDate)).toBe("2026-12-08T00:00:00.000-06:00")
    })

    it("si la membresía anterior sigue vigente, la nueva empieza cuando termina", () => {
        const previousEnd = DateTime.fromISO("2026-12-20T00:00", { zone: GYM_TIMEZONE }).toJSDate()
        const { startDate, endDate } = calculateMembershipDates("weekly", purchasedAt, previousEnd)
        expect(local(startDate)).toBe("2026-12-20T00:00:00.000-06:00")
        expect(local(endDate)).toBe("2026-12-27T00:00:00.000-06:00")
    })

    it("si la membresía anterior ya venció, empieza el día de la compra", () => {
        const previousEnd = DateTime.fromISO("2026-01-01T00:00", { zone: GYM_TIMEZONE }).toJSDate()
        const { startDate } = calculateMembershipDates("weekly", purchasedAt, previousEnd)
        expect(local(startDate)).toBe("2026-12-08T00:00:00.000-06:00")
    })

    it("lanza error con un tipo inválido", () => {
        expect(() => calculateMembershipDates("yearly" as any, purchasedAt)).toThrow("no valido")
    })

    it("lanza error con una fecha inválida", () => {
        expect(() => calculateMembershipDates("daily", new Date("no-fecha"))).toThrow("fecha de inicio")
    })
})
