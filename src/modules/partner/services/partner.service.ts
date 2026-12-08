import { partnerRepository } from "../repositories/partner.repository"
import { CreatePartnerInput,PartnerFiltersInput,UpdatePartnerInput } from "../validators/partner.validator" 
import { AppError } from "../../../shared/errors/app-error"
import mongoose from "mongoose"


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
            try{
                return await partnerRepository.create({...data,email: email || undefined })
            }catch(error){
                if(typeof error === "object" && error !== null && "code" in error && error.code === 11000){
                    throw new AppError("El socio ya existe",409)
                }
                throw error
            }

        }
    ///////////////////////////////////////////////////////////
    async getParners(filters: PartnerFiltersInput){
        return partnerRepository.findAll(filters)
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
        try{
            const updatePartner = await partnerRepository.updateById(id, data)
            if(!updatePartner){
                throw new AppError("El socio no se encuentra", 404)
            }
            return updatePartner
        }catch(error){
            if(typeof error === "object" && error !== null && "code" in error && error.code === 11000){
                throw new AppError("El correo ya existe", 409)
            }
            throw error
        }
    }

    /////////////////////////////////////////////////////////
    async deletePartner(id: string) {
        if(!mongoose.isValidObjectId(id)){
            throw new AppError("Id de socio invalido", 400)
        }
        const deletePartner = await partnerRepository.deleteById(id)

        if(!deletePartner){
            throw new AppError("Socio no encontrado", 404)
        }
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
        return partner
    }
}

export const partnerService = new PartnerService()