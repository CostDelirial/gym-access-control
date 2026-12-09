import { partnerRepository } from "../repositories/partner.repository"
import { CreatePartnerInput,PartnerFiltersInput,PartnerSearchInput,UpdatePartnerInput } from "../validators/partner.validator" 
import { AppError } from "../../../shared/errors/app-error"
import mongoose from "mongoose"
import { notify } from "../../../realtime/notifier"
import { membershipRepository } from "../../membership/repositories/membership.repository"
import { attendanceRepository } from "../../attendance/repositories/attendance.repository"
import { SOCKET_EVENTS, AUDIENCES } from "../../../realtime/events"


class PartnerService {
    //////////////////////////////////////////////////////////
        async createPartner(data: CreatePartnerInput){
            const email = data.email?.trim().toLocaleLowerCase()

            if(email){
                const existingPartner = await partnerRepository.findByEmail(email)
                if(existingPartner){
                    throw new AppError("El correo ya fue registrado",409)
                }

            }
            let partner
            try{
                partner = await partnerRepository.create({...data,email: email || undefined })
            }catch(error){
                if(typeof error === "object" && error !== null && "code" in error && error.code === 11000){
                    throw new AppError("El socio ya existe",409)
                }
                throw error
            }
            notify(SOCKET_EVENTS.PARTNER_CREATED, partner, { roles: AUDIENCES.partners })
            return partner
        }
    ///////////////////////////////////////////////////////////
    async getParners(filters: PartnerFiltersInput){
        return partnerRepository.findAll(filters)
    }
    /////////////////////////////////////////////////////////
    async searchPartners(filters: PartnerSearchInput){
        return partnerRepository.search(filters)
    }
    /////////////////////////////////////////////////////////
    async getPartnerById(id: string){
        if(!mongoose.isValidObjectId(id)) {
            throw new AppError("Id del socio incorrecto", 400)
        }
        // Solo lectura: antes llamaba a deleteById y borraba al socio
        const partner = await partnerRepository.findById(id)

        if(!partner){
            throw new AppError("no se encontro al socio", 404)
        }
        return partner
    }
    /////////////////////////////////////////////////////////
    async updatePartner (id: string, data: UpdatePartnerInput) {
        if(!mongoose.isValidObjectId(id)){
            throw new AppError("Id del socio invalido",400)
        }

        const partner = await partnerRepository.findById(id)

        if(!partner){
            throw new AppError("El socio no se encontro registrado",404)
        }

        if(data.email !== undefined && data.email !== null && data.email !== ""){
            const email = data.email.trim().toLocaleLowerCase()

            const existingParner = await partnerRepository.findByEmail(email)
            if(existingParner && existingParner._id.toString() !== id) {
                throw new AppError("El correo ya esta registrado",409)
            }

            data = {...data, email}
        }
        let updatePartner
        try{
            updatePartner = await partnerRepository.updateById(id, data)
        }catch(error){
            if(typeof error === "object" && error !== null && "code" in error && error.code === 11000){
                throw new AppError("El correo ya existe", 409)
            }
            throw error
        }
        if(!updatePartner){
            throw new AppError("El socio no se encuentra", 404)
        }
        notify(SOCKET_EVENTS.PARTNER_UPDATED, updatePartner, { roles: AUDIENCES.partners })
        return updatePartner
    }

    /////////////////////////////////////////////////////////
    async deletePartner(id: string) {
        if(!mongoose.isValidObjectId(id)){
            throw new AppError("Id de socio invalido", 400)
        }
        // Borrar a un socio con historial dejaría membresías y entradas huérfanas
        // (y se perdería el registro de pagos): en ese caso se debe desactivar
        const partnerId = new mongoose.Types.ObjectId(id)
        const [hasMemberships, hasAttendance] = await Promise.all([
            membershipRepository.existsForPartner(partnerId),
            attendanceRepository.existsForPartner(partnerId),
        ])
        if(hasMemberships || hasAttendance){
            throw new AppError("El socio tiene historial de membresías o entradas; desactívalo en lugar de eliminarlo", 409)
        }

        const deletePartner = await partnerRepository.deleteById(id)

        if(!deletePartner){
            throw new AppError("Socio no encontrado", 404)
        }
        notify(SOCKET_EVENTS.PARTNER_DELETED, { _id: deletePartner._id }, { roles: AUDIENCES.partners })
        return deletePartner
    }
    ////////////////////////////////////////////////////////
    async desactivePartner(id: string){
        if(!mongoose.isValidObjectId(id)){
            throw new AppError("Id de socio invalido", 400)
        }

        const partner = await partnerRepository.activePartner(id, false)
        if(!partner){
            throw new AppError("Socio no encontrado", 404)
        }
        notify(SOCKET_EVENTS.PARTNER_UPDATED, partner, { roles: AUDIENCES.partners })
        return partner
    }

    async activatePartner(id: string){
        if(!mongoose.isValidObjectId(id)){
            throw new AppError("Id de socio invalido", 400)
        }
        const partner = await partnerRepository.activePartner(id, true)
        if(!partner){
            throw new AppError("Socio no encontrado", 404)
        }
        notify(SOCKET_EVENTS.PARTNER_UPDATED, partner, { roles: AUDIENCES.partners })
        return partner
    }
}

export const partnerService = new PartnerService()