import { PartnerModel } from "../../partner/models/partner.model"
import { MembershipModel } from "../../membership/models/membership.model"
import { AttendanceModel } from "../../attendance/models/attendance.model"

export interface IExpiringPartner {
    partnerId: string
    name: string
    lastName: string
    phone?: string
    paidUntil: Date
}

class DashboardRepository {
    async countPartners(){
        const [total, active] = await Promise.all([
            PartnerModel.countDocuments({}),
            PartnerModel.countDocuments({ active: true }),
        ])
        return { total, active }
    }

    /** Socios activos con una membresía que cubre el momento indicado */
    async countPartnersWithAccess(at: Date){
        const partnerIds = await MembershipModel.distinct("partnerId", {
            status: { $ne: "cancelled" },
            startDate: { $lte: at },
            endDate: { $gt: at },
        })
        if(partnerIds.length === 0) return 0
        return PartnerModel.countDocuments({ _id: { $in: partnerIds }, active: true })
    }

    /** Socios activos cuyo último día pagado (contando encadenadas) cae en (from, until] */
    async findExpiringPartners(from: Date, until: Date, limit = 50): Promise<IExpiringPartner[]>{
        return MembershipModel.aggregate<IExpiringPartner>([
            { $match: { status: { $ne: "cancelled" } } },
            { $group: { _id: "$partnerId", paidUntil: { $max: "$endDate" } } },
            { $match: { paidUntil: { $gt: from, $lte: until } } },
            { $lookup: { from: PartnerModel.collection.name, localField: "_id", foreignField: "_id", as: "partner" } },
            { $unwind: "$partner" },
            { $match: { "partner.active": true } },
            { $sort: { paidUntil: 1 } },
            { $limit: limit },
            { $project: {
                _id: 0,
                partnerId: "$_id",
                name: "$partner.name",
                lastName: "$partner.lastName",
                phone: "$partner.phone",
                paidUntil: 1,
            } },
        ])
    }

    async countGrantedCheckInsSince(since: Date){
        return AttendanceModel.countDocuments({ granted: true, checkedAt: { $gte: since } })
    }

    /** Suma de ventas (no canceladas) por fecha de compra desde el momento indicado */
    async sumRevenueSince(since: Date): Promise<number>{
        const [result] = await MembershipModel.aggregate<{ total: number }>([
            { $match: { status: { $ne: "cancelled" }, purchasedAt: { $gte: since } } },
            { $group: { _id: null, total: { $sum: "$price" } } },
        ])
        return result?.total ?? 0
    }
}

export const dashboardRepository = new DashboardRepository()
