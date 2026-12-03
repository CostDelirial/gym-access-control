 import { Types }  from "mongoose"
 import { MembershipModel } from "../models/membership.model"
 import { ICreateMembership, MembershipStatus } from "../interfaces/membership.interface"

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
    async findAll(){
        return await MembershipModel.find()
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
        return await MembershipModel.findByIdAndUpdate(id, { $set: { status } }, { new: true, runValidators: true })
    }

}

export const membershipRepository = new MembershipRepository()