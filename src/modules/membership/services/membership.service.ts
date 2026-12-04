import { Types } from 'mongoose'

import { partnerRepository } from '../../partner/repositories/partner.repository'
import { membershipRepository } from '../repositories/membership.repository'
import { calculateMembershipDates } from '../utils/membership-dayes'
import { ICreateMembership } from '../interfaces/membership.interface'
import { AppError } from '../../../shared/errors/app-error'
import { CreateMembershipInput } from "../validators/membership.validator"


class MembershipService {
    async create(data: CreateMembershipInput) {
        //validar Id del socio
        if(!Types.ObjectId.isValid(data.partnerId)) {
            throw new AppError("El id del socio no es valido", 400)
        }
        //buscar al socio
        const partner = await partnerRepository.findById(data.partnerId)
        if(!partner){
            throw new AppError("el socio no existe",404)
        }

        //verificar si esta activo
        if(!partner.active){
            throw new AppError("El socio no esta activo y no puede adquiri una membresía", 403)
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

        return membershipRepository.create(membershipData)
    }
}
export const membershipService = new MembershipService()