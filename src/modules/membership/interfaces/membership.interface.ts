import { Types } from "mongoose";

export type MembershipType =  "daily" | "weekly" | "fortnightly" | "monthly"

export type MembershipStatus = "active" | "cancelled" | "expired"

export interface ICreateMembership {
    partnerId: Types.ObjectId
    type: MembershipType
    startDate: Date
    endDate: Date
    purchasedAt: Date
    price: number
}

export interface IMembership {
    partnerId: Types.ObjectId
    type: MembershipType
    status: MembershipStatus
    startDate: Date
    endDate: Date
    purchasedAt: Date
    price: number
    createdAt: Date
    updatedAt: Date
}

export interface IMembershipFilters {
    partnerId?: string | null
    status?: MembershipStatus
    type?: MembershipType
    page?: number
    limit?: number
}

export type AccessDeniedReason = "partner_inactive" | "no_membership" | "membership_not_started"

export interface IAccessStatus {
    partnerId: string
    partnerActive: boolean
    hasAccess: boolean
    /** null cuando hasAccess es true */
    reason: AccessDeniedReason | null
    currentMembership: unknown | null
    /** Fin de la última membresía no cancelada (incluye las encadenadas a futuro) */
    paidUntil: Date | null
    daysLeft: number
}
