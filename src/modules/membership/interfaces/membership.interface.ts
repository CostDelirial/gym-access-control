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