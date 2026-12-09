import { Schema, model } from "mongoose"
import { ATTENDANCE_DENIED_REASONS, ATTENDANCE_SOURCES, IAttendance } from "../interfaces/attendance.interface"

const attendanceSchema = new Schema<IAttendance>({
    partnerId: { type: Schema.Types.ObjectId, ref: "Partner", required: true },
    granted: { type: Boolean, required: true },
    reason: { type: String, enum: [...ATTENDANCE_DENIED_REASONS, null], default: null },
    membershipId: { type: Schema.Types.ObjectId, ref: "Membership", default: null },
    source: { type: String, enum: ATTENDANCE_SOURCES, required: true },
    registeredBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    checkedAt: { type: Date, required: true, default: Date.now },
}, { timestamps: true, versionKey: false, strict: true })

// Listado del día / por rango de fechas
attendanceSchema.index({ checkedAt: -1 })
// Historial de entradas de un socio
attendanceSchema.index({ partnerId: 1, checkedAt: -1 })

export const AttendanceModel = model<IAttendance>("Attendance", attendanceSchema)
