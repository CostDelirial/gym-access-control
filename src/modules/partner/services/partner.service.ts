import { partnerRepository } from "../repositories/partner.repository"
import { CreatePartnerInput,CreatePartnerWithMembershipInput,PartnerFiltersInput,PartnerSearchInput,UpdatePartnerInput } from "../validators/partner.validator" 
import { AppError } from "../../../shared/errors/app-error"
import mongoose from "mongoose"
import { notify } from "../../../realtime/notifier"
import { membershipRepository } from "../../membership/repositories/membership.repository"
import { membershipService } from "../../membership/services/membership.service"
import { logger } from "../../../shared/utils/logger"
import { auditService } from "../../audit/services/audit.service"
import { computeChanges } from "../../audit/utils/audit-diff"
import { inTransaction, transactional } from "../../../shared/db/transaction"

/** Campos editables de un socio que se comparan en la auditoría */
const PARTNER_AUDIT_FIELDS = ["name", "lastName", "phone", "email", "photoUrl"] as const
import { attendanceRepository } from "../../attendance/repositories/attendance.repository"
import { SOCKET_EVENTS, AUDIENCES } from "../../../realtime/events"


class PartnerService {
    //////////////////////////////////////////////////////////
        async createPartner(data: CreatePartnerInput){
            const partner = await this.insertPartner(data)
            notify(SOCKET_EVENTS.PARTNER_CREATED, partner, { roles: AUDIENCES.partners })
            await auditService.record({ action: "partner.created", entity: "partner", entityId: partner._id.toString(), snapshot: partner })
            return partner
        }
    ////////////////////////////////////////////////////////// Socio nuevo que paga su primera membresía en el mismo momento.
        async createPartnerWithMembership(data: CreatePartnerWithMembershipInput){
            const { membership: membershipData, ...partnerData } = data
            const partner = await this.insertPartner(partnerData)

            let membership
            try{
                membership = await membershipService.createForPartner(partner._id, membershipData)
            }catch(error){
                // Con replica set la transacción ya deshace el alta; sin ella (standalone) se compensa a mano
                if(!inTransaction()){
                    try{
                        await partnerRepository.deleteById(partner._id.toString())
                    }catch(rollbackError){
                        logger.error({ err: rollbackError, partnerId: partner._id }, "No se pudo revertir el alta del socio")
                    }
                }
                throw error
            }

            notify(SOCKET_EVENTS.PARTNER_CREATED, partner, { roles: AUDIENCES.partners })
            notify(SOCKET_EVENTS.MEMBERSHIP_CREATED, membership, { roles: AUDIENCES.memberships })
            await auditService.recordMany([
                { action: "partner.created", entity: "partner", entityId: partner._id.toString(), snapshot: partner,
                  metadata: { membershipId: membership._id.toString() } },
                { action: "membership.created", entity: "membership", entityId: membership._id.toString(), snapshot: membership,
                  metadata: { partnerId: partner._id.toString() } },
            ])
            return { partner, membership }
        }
    ////////////////////////////////////////////////////////// Normaliza el correo, verifica que no se repita y guarda al socio (sin avisar) 
        private async insertPartner(data: CreatePartnerInput){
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
        const changes = computeChanges(partner as unknown as Record<string, unknown>, updatePartner as unknown as Record<string, unknown>, PARTNER_AUDIT_FIELDS)
        if(changes){
            await auditService.record({ action: "partner.updated", entity: "partner", entityId: id, changes })
        }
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
        // Secuencial: una transacción de MongoDB no admite operaciones en paralelo sobre la misma sesión
        const hasMemberships = await membershipRepository.existsForPartner(partnerId)
        const hasAttendance = await attendanceRepository.existsForPartner(partnerId)
        if(hasMemberships || hasAttendance){
            throw new AppError("El socio tiene historial de membresías o entradas; desactívalo en lugar de eliminarlo", 409)
        }

        const deletePartner = await partnerRepository.deleteById(id)

        if(!deletePartner){
            throw new AppError("Socio no encontrado", 404)
        }
        notify(SOCKET_EVENTS.PARTNER_DELETED, { _id: deletePartner._id }, { roles: AUDIENCES.partners })
        await auditService.record({ action: "partner.deleted", entity: "partner", entityId: id, snapshot: deletePartner })
        return deletePartner
    }
    ////////////////////////////////////////////////////////
    async desactivePartner(id: string){
        return this.setActive(id, false)
    }

    async activatePartner(id: string){
        return this.setActive(id, true)
    }

    private async setActive(id: string, active: boolean){
        if(!mongoose.isValidObjectId(id)){
            throw new AppError("Id de socio invalido", 400)
        }
        const before = await partnerRepository.findById(id)
        if(!before){
            throw new AppError("Socio no encontrado", 404)
        }
        const partner = await partnerRepository.activePartner(id, active)
        if(!partner){
            throw new AppError("Socio no encontrado", 404)
        }
        notify(SOCKET_EVENTS.PARTNER_UPDATED, partner, { roles: AUDIENCES.partners })
        // Solo se audita si de verdad cambió (activar a uno ya activo no es un cambio)
        if(before.active !== active){
            await auditService.record({
                action: active ? "partner.activated" : "partner.deactivated",
                entity: "partner",
                entityId: id,
                changes: { active: { from: before.active, to: active } },
            })
        }
        return partner
    }
}

// Cada operación de escritura (datos + auditoría) corre en una transacción cuando hay replica set
transactional(PartnerService, ["createPartner", "createPartnerWithMembership", "updatePartner", "deletePartner", "desactivePartner", "activatePartner"])

export const partnerService = new PartnerService()