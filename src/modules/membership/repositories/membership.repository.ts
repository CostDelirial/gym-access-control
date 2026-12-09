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
        
        return { data, total }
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
    //////////////////////////////////////////////////////////membresia que cubre el momento indicado
    async findCurrentByPartner(partnerId: Types.ObjectId, at: Date){
        return await MembershipModel.findOne({
            partnerId,
            status: { $ne: "cancelled" },
            startDate: { $lte: at },
            endDate: { $gt: at },
        }).sort({ endDate: -1 })
    }
    //////////////////////////////////////////////////////////¿el socio tiene historial?
    async existsForPartner(partnerId: Types.ObjectId){
        return (await MembershipModel.exists({ partnerId })) !== null
    }
    //////////////////////////////////////////////////////////marcar como vencidas las activas cuyo fin ya paso
    async expireOverdue(now: Date){
        const overdue = await MembershipModel.find({ status: "active", endDate: { $lte: now } })
            .select({ _id: 1, partnerId: 1 })
            .lean()
        if (overdue.length === 0) return []

        ////////////////////////////////////////////////se repite la condicion por si alguna se cancelo entre la busqueda y la actualizacion
        await MembershipModel.updateMany(
            { _id: { $in: overdue.map((m) => m._id) }, status: "active" },
            { $set: { status: "expired" } }
        )
        return overdue
    }

}

export const membershipRepository = new MembershipRepository()