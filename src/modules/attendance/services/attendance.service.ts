import { Types } from "mongoose"
import { attendanceRepository } from "../repositories/attendance.repository"
import { membershipService } from "../../membership/services/membership.service"
import { AttendanceSource, IAttendanceFilters } from "../interfaces/attendance.interface"
import { notify } from "../../../realtime/notifier"
import { SOCKET_EVENTS, AUDIENCES } from "../../../realtime/events"

class AttendanceService {
    /**
     * Registra un intento de entrada. Se guarda SIEMPRE, se permita o no,
     * para que recepción vea los rechazos y quede el historial.
     */
    async checkIn(partnerId: string, options: { source: AttendanceSource, registeredBy?: string | null }){
        const now = new Date()
        // Lanza 400/404 si el socio no es válido o no existe
        const access = await membershipService.getAccessStatus(partnerId, now)

        const current = access.currentMembership as { _id: Types.ObjectId } | null
        const attendance = await attendanceRepository.create({
            partnerId: new Types.ObjectId(partnerId),
            granted: access.hasAccess,
            reason: access.reason,
            membershipId: current?._id ?? null,
            source: options.source,
            registeredBy: options.registeredBy ? new Types.ObjectId(options.registeredBy) : null,
            checkedAt: now,
        })

        notify(SOCKET_EVENTS.ATTENDANCE_CREATED, attendance, { roles: AUDIENCES.attendance })
        return { attendance, access }
    }

    async getAll(filters: IAttendanceFilters){
        return attendanceRepository.findAll(filters)
    }
}

export const attendanceService = new AttendanceService()
