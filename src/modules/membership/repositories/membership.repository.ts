 import { Types }  from "mongoose"
 import { MembershipModel } from "../models/membership.model"
 import { ICreateMembership, MembershipStatus, IMembershipFilters } from "../interfaces/membership.interface"

 export class MembershipRepository {
    ///////////////////////////////////////////////////////////crear Membresia
    async create(data: ICreateMembership){
        return await MembershipModel.create(data)
    }
    //////////////////////////////////////////////////////////buscar membresia
    async findById(id: string){
        return await MembershipModel.findById(id)
    }
    //////////////////////////////////////////////////////////buscar membresias o enlistarlas
    async findAll(filters: IMembershipFilters){
        const { partnerId, status, type, page = 1, limit = 10 } = filters

        const query: Record<string, unknown> = {}

        if(partnerId){
            query.partnerId = new Types.ObjectId(partnerId)
        }

        if(status){
            query.status = status
        }

        if(type){
            query.type= type 
        }

        const skip = (page -1)* limit

        const [data, total] = await Promise.all([
            MembershipModel.find(query)
            .sort({purchasedAt: -1})
            .skip(skip)
            .limit(limit)
            .lean(),

            MembershipModel.countDocuments(query)
        ])
        
        return {
            data,
            total,
            page,
            limit,
            totalPage: Math.ceil(total / limit)
        }
    }
    //////////////////////////////////////////////////////////Encontrar membresias de un socio
    async findLatestByPartner(partnerId: Types.ObjectId){
        return await MembershipModel.findOne({partnerId,status:{ $ne: "cancelled"},}).sort({endDate: -1})
    }    
    //////////////////////////////////////////////////////////historial de membresias de un socio
    async findAllByPartner(partnerId: Types.ObjectId){
        return await MembershipModel.find({ partnerId,}).sort({purchasedAt: -1})
    }
    //////////////////////////////////////////////////////////actaulizar un estatusd emembresia
    async updateStatus(id: string, status: MembershipStatus){
        return await MembershipModel.findByIdAndUpdate(id, { $set: { status } }, { returnDocument: "after", runValidators: true })
    }

}

export const membershipRepository = new MembershipRepository()