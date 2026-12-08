import { PartnerModel } from "../models/partner.model"
import { IPartner, IPartnerFilters } from "../interfaces/partner.interface"
import { CreatePartnerInput,UpdatePartnerInput } from "../validators/partner.validator"
import { escapeRegex } from "../../../shared/utils/escape-regex"

class PartnerRepository {
    async create(data: CreatePartnerInput): Promise<IPartner>{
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

    async findById(id: string): Promise<IPartner | null> {
        return PartnerModel.findById(id).lean<IPartner>()
    }

    async findByEmail(email: string):Promise<IPartner | null>{
        return PartnerModel.findOne({ email: email.toLowerCase()}).lean<IPartner>()
    }

    async updateById(id: string, data: UpdatePartnerInput): Promise<IPartner | null>{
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