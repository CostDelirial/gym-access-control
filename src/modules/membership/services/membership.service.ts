import { Types } from 'mongoose'

import { partnerRepository } from '../../partner/repositories/partner.repository'
import { membershipRepository } from '../repositories/membership.repository'
import { calculateMembershipDates } from '../utils/membership-dates'
import { ICreateMembership } from '../interfaces/membership.interface'
import { AppError } from '../../../shared/errors/app-error'
import { CreateMembershipInput, GetMembershipsSchema } from "../validators/membership.validator"
import { notify } from '../../../realtime/notifier'
import { SOCKET_EVENTS, AUDIENCES } from '../../../realtime/events'


class MembershipService {
    async create(data: CreateMembershipInput) {
        //validar Id del socio
        if(!Types.ObjectId.isValid(data.partnerId)) {
            throw new AppError("El id del socio no es valido", 400)
        }
        //buscar al socio
        const partner = await partnerRepository.findById(data.partnerId)
        if(!partner){
            throw new AppError("El socio no existe",404)
        }

        //verificar si esta activo
        if(!partner.active){
            throw new AppError("El socio no esta activo y no puede adquirir una membresía", 403)
        }

        //convertir el id en objectId
        const partnerId = new Types.ObjectId(data.partnerId)

        //buscar la ultima membresia no cancelada
        const previousMembership = await membershipRepository.findLatestByPartner(partnerId)
         
        // registrar el momento de pago
        const purchasedAt = new Date()

        const { startDate, endDate } = calculateMembershipDates(data.type, purchasedAt,previousMembership?.endDate ?? null )

        // preparar Data para mongo
        const membershipData: ICreateMembership = {
            partnerId,
            type: data.type,
            startDate,
            endDate,
            purchasedAt,
            price: data.price
        }

        const membership = await membershipRepository.create(membershipData)
        notify(SOCKET_EVENTS.MEMBERSHIP_CREATED, membership, { roles: AUDIENCES.memberships })
        return membership
    }
    //////////////////////////////////////////////////////////////////
    async getByPartner(partnerId: string){
        if(!Types.ObjectId.isValid(partnerId)){
            throw new AppError("El ID del socio no es válido",400)
        }

        const partner = await partnerRepository.findById(partnerId)

        if(!partner){
            throw new AppError("El socio no existe", 404)
        }

        const objectId = new Types.ObjectId(partnerId)

        return membershipRepository.findAllByPartner(objectId)

    }
    //////////////////////////////////////////////////////////////////
    async getMembershipId(membershipId: string){
        if(!Types.ObjectId.isValid(membershipId)){
            throw new AppError("El ID de la membresía no es válido",400)
        }

        const membership = await membershipRepository.findById(membershipId)

        if(!membership){
            throw new AppError("La membresía no existe", 404)
        }

        return membership
    }
    //////////////////////////////////////////////////////////////////
    async  cancelMembership(membershipId: string){
        if(!Types.ObjectId.isValid(membershipId)){
            throw new AppError("El ID de la membresia no es valido",400)
        }

        const membership = await membershipRepository.findById(membershipId)

        if(!membership){
            throw new AppError("La membresia no existe", 404)
        }

        if(membership.status === "cancelled") {
            throw new AppError("La membresia ya esta cancelada",409)
        }

        if(membership.endDate <= new Date()){
            throw new AppError("No se puede cancelar una membresia vencida", 409)
        }
        const cancelled = await membershipRepository.updateStatus(membershipId,"cancelled")
        if(cancelled){
            notify(SOCKET_EVENTS.MEMBERSHIP_UPDATED, cancelled, { roles: AUDIENCES.memberships })
        }
        return cancelled
    }

    async getAll(filters: GetMembershipsSchema){
        return membershipRepository.findAll(filters)
    }
}
export const membershipService = new MembershipService()