import { Types } from "mongoose"
import { AttendanceModel } from "../models/attendance.model"
import { IAttendanceFilters, ICreateAttendance } from "../interfaces/attendance.interface"

// Datos del socio que necesita la pantalla de recepción
const PARTNER_FIELDS = "name lastName photoUrl active"

class AttendanceRepository {
    async create(data: ICreateAttendance){
        const attendance = await AttendanceModel.create(data)
        return AttendanceModel.findById(attendance._id).populate("partnerId", PARTNER_FIELDS).lean()
    }

    async findAll(filters: IAttendanceFilters){
        const { partnerId, granted, from, to, page, limit } = filters

        const query: Record<string, unknown> = {}
        if(partnerId) query.partnerId = new Types.ObjectId(partnerId)
        if(granted !== undefined) query.granted = granted
        if(from || to){
            query.checkedAt = {
                ...(from ? { $gte: from } : {}),
                ...(to ? { $lt: to } : {}),
            }
        }

        const [data, total] = await Promise.all([
            AttendanceModel.find(query)
                .sort({ checkedAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .populate("partnerId", PARTNER_FIELDS)
                .lean(),
            AttendanceModel.countDocuments(query),
        ])
        return { data, total }
    }

    async existsForPartner(partnerId: Types.ObjectId){
        return (await AttendanceModel.exists({ partnerId })) !== null
    }
}

export const attendanceRepository = new AttendanceRepository()
