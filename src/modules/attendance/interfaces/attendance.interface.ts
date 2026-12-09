import { Types } from "mongoose"
import { AccessDeniedReason } from "../../membership/interfaces/membership.interface"

///////////////// manual: la registró recepción desde el front. device: llegó del lector de huellas (F22) 
export const ATTENDANCE_SOURCES = ["manual", "device"] as const
export type AttendanceSource = (typeof ATTENDANCE_SOURCES)[number]

export const ATTENDANCE_DENIED_REASONS = ["partner_inactive", "no_membership", "membership_not_started"] as const satisfies readonly AccessDeniedReason[]

export interface IAttendance {
    partnerId: Types.ObjectId
    granted: boolean
    //////////////////////Motivo del rechazo; null si se permitió la entrada 
    reason: AccessDeniedReason | null
    membershipId: Types.ObjectId | null
    source: AttendanceSource
    ///////////////////// Usuario que la registró (null si vino del dispositivo)
    registeredBy: Types.ObjectId | null
    checkedAt: Date
    createdAt: Date
    updatedAt: Date
}

export interface ICreateAttendance {
    partnerId: Types.ObjectId
    granted: boolean
    reason: AccessDeniedReason | null
    membershipId: Types.ObjectId | null
    source: AttendanceSource
    registeredBy: Types.ObjectId | null
    checkedAt: Date
}

export interface IAttendanceFilters {
    partnerId?: string
    granted?: boolean
    from?: Date
    to?: Date
    page: number
    limit: number
}
