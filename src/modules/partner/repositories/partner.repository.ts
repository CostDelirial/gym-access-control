import { PartnerModel } from "../models/partner.model"
import { ICreatePartner, IPartner, IPartnerFilters, IPartnerSearchResult } from "../interfaces/partner.interface"
import { PartnerSearchInput, UpdatePartnerInput } from "../validators/partner.validator"
import { accentInsensitiveRegex, escapeRegex } from "../../../shared/utils/escape-regex"

class PartnerRepository {
    async create(data: ICreatePartner): Promise<IPartner>{
        const partner = await PartnerModel.create(data)
        return partner.toObject()
    }

    async findAll(filters: IPartnerFilters ):Promise<{data: IPartner[]; total: number}>{
        const { search, active, page = 1, limit= 10 } = filters

        const query: Record<string, unknown> = {}
        if(active !== undefined){
            query.active = active
        }

        if(search){
            const pattern = escapeRegex(search)
            query.$or = [
                { name: {$regex: pattern, $options: "i" }},
                { lastName: {$regex: pattern, $options: "i" }},
                { phone: {$regex: pattern, $options: "i" }},
                { email: {$regex: pattern, $options: "i" }}
            ]
        }

        const skip = (page - 1) * limit
        const [ data, total] = await Promise.all([
            PartnerModel.find(query)
            .sort({  createdAt: -1})
            .skip(skip)
            .limit(limit)
            .lean<IPartner[]>(),
            PartnerModel.countDocuments(query)
        ])

        return { data, total}
    }

    ////////////////////////// Cada palabra debe aparecer en el nombre, apellidos o teléfono (en cualquier orden, sin importar acentos) 
    async search({ q, active, limit }: PartnerSearchInput): Promise<IPartnerSearchResult[]>{
        const terms = q.split(/\s+/).filter(Boolean).slice(0, 5)
        const query: Record<string, unknown> = {
            $and: terms.map((term) => {
                const pattern = accentInsensitiveRegex(term)
                return { $or: [
                    { name: { $regex: pattern, $options: "i" } },
                    { lastName: { $regex: pattern, $options: "i" } },
                    { phone: { $regex: escapeRegex(term) } },
                ] }
            }),
        }
        if(active !== undefined) query.active = active

        return PartnerModel.find(query)
            .select({ name: 1, lastName: 1, phone: 1, photoUrl: 1, active: 1, fingerprintStatus: 1 })
            .sort({ name: 1, lastName: 1 })
            .limit(limit)
            .lean<IPartnerSearchResult[]>()
    }

    async findById(id: string): Promise<IPartner | null> {
        return PartnerModel.findById(id).lean<IPartner>()
    }

    async findByEmail(email: string):Promise<IPartner | null>{
        return PartnerModel.findOne({ email: email.toLowerCase()}).lean<IPartner>()
    }

    async updateById(id: string, data: UpdatePartnerInput & { photoUrl?: string | null }): Promise<IPartner | null>{
        return PartnerModel.findByIdAndUpdate(id,{$set: data},{ returnDocument: "after", runValidators: true }).lean<IPartner>()
    }

    async deleteById(id: string): Promise<IPartner | null>{
        return PartnerModel.findByIdAndDelete(id).lean<IPartner>()
    }

    async activePartner(id: string, active: boolean){
        return PartnerModel.findByIdAndUpdate(id,{$set: {active: active}},{ returnDocument: "after", runValidators: true }).lean<IPartner>()
    }
}

export const partnerRepository = new PartnerRepository()