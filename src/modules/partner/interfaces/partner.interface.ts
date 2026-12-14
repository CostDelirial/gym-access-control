import type { Types } from "mongoose"

export const FINGERPRINT_STATUSES = [
    "not_enrolled",
    "pending",
    "enrolled",
    "failed",
] as const

export type FingerprintStatus = (typeof FINGERPRINT_STATUSES)[number]

export interface ICreatePartner {
    name: string
    lastName: string
    phone?: string
    email?: string
    photoUrl?: string | null
}

export interface IUpdatePartner {
    id: string
    name?: string
    lastName?: string
    phone?: string
    email?: string | null
    photoUrl?: string | null
}

export interface IPartnerFilters {
    search?: string
    active?: boolean
    //membershipStatus?:  "active" | "expired" |"none"
    page?: number
    limit?: number
}

/** Lo que ve recepción al buscar: sin correo ni datos internos */
export type IPartnerSearchResult = Pick<IPartner, "_id" | "name" | "lastName" | "phone" | "photoUrl" | "active" | "fingerprintStatus">

export interface IPartner {
    _id: Types.ObjectId
    zkUserId: number | null
    name: string
    lastName: string
    phone?: string
    email?: string | null
    photoUrl?: string | null
    fingerprintStatus: FingerprintStatus
    active: boolean
}
