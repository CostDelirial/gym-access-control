import { DateTime } from "luxon"
import { GYM_TIMEZONE } from "../../../config/timezone"
import { dashboardRepository } from "../repositories/dashboard.repository"

class DashboardService {
    async getSummary(expiringDays: number, now: Date = new Date()){
        const local = DateTime.fromJSDate(now, { zone: GYM_TIMEZONE })
        const startOfDay = local.startOf("day").toJSDate()
        const startOfMonth = local.startOf("month").toJSDate()
        const expiringUntil = local.plus({ days: expiringDays }).toJSDate()

        const [partners, withAccess, expiring, checkInsToday, revenueToday, revenueMonth] = await Promise.all([
            dashboardRepository.countPartners(),
            dashboardRepository.countPartnersWithAccess(now),
            dashboardRepository.findExpiringPartners(now, expiringUntil),
            dashboardRepository.countGrantedCheckInsSince(startOfDay),
            dashboardRepository.sumRevenueSince(startOfDay),
            dashboardRepository.sumRevenueSince(startOfMonth),
        ])

        return {
            partners: { ...partners, withAccess },
            expiringSoon: { days: expiringDays, count: expiring.length, partners: expiring },
            checkInsToday,
            revenue: { today: revenueToday, month: revenueMonth },
            generatedAt: now,
        }
    }
}

export const dashboardService = new DashboardService()
