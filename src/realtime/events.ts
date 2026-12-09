import { UserRole } from "../modules/users/interfaces/user.interface"


 ////////////////////////Catálogo de eventos que el backend emite cuando cambia algo en la base de datos.

export const SOCKET_EVENTS = {
    /////////////////Socio creado → payload: socio 
    PARTNER_CREATED: "partner:created",
    //////////////////////// Socio editado, activado o desactivado → payload: socio 
    PARTNER_UPDATED: "partner:updated",
    ////////////////////////Socio eliminado → payload: { _id } 
    PARTNER_DELETED: "partner:deleted",

    ///////////////////Membresía vendida → payload: membresía 
    MEMBERSHIP_CREATED: "membership:created",
    //////////////// Membresía modificada (p. ej. cancelada) → payload: membresía 
    MEMBERSHIP_UPDATED: "membership:updated",
    //////////////// Membresías vencidas por el job automático → payload: { count, memberships: [{ _id, partnerId }] }
    MEMBERSHIPS_EXPIRED: "membership:expired",

    //////////////// Entrada registrada (permitida o negada) → payload: asistencia con datos del socio
    ATTENDANCE_CREATED: "attendance:created",

    //////////////// Nuevo registro en la bitácora de auditoría → payload: registro de auditoría
    AUDIT_CREATED: "audit:created",

    /////////////////// Usuario creado (POST /users o admin inicial) → payload: usuario sin password
    USER_CREATED: "user:created",
    /////////////////// Usuario editado (por un admin o por él mismo en /me) → payload: usuario sin password 
    USER_UPDATED: "user:updated",
} as const

export type SocketEvent = (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS]

/**
 * Quién recibe cada tipo de recurso. Debe coincidir con quién puede LEERLO por HTTP
 * (ver authorize() en las rutas), para no filtrar datos a roles sin permiso.
 */
export const AUDIENCES = {
    partners: ["admin"],
    memberships: ["admin"],
    users: ["admin"],
    attendance: ["admin", "employee"],
    audit: ["admin"],
} as const satisfies Record<string, readonly UserRole[]>
