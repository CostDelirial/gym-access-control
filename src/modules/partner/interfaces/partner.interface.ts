export type FingerprintStatus = 
| "not_enrolled"
| "pending"
| "enrolled"
| "failed"

export interface ICreatePartner {
    name: string
    lastName: string
    phone?: string
    email?: string
    photoUrl: string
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

export interface IPartner {
    zkUserId: number | null
    name: string
    lastName: string
    phone?: string
    email?: string | null
    photoUrl?: string | null 
    fingerprintStatus: FingerprintStatus
    active: boolean
}