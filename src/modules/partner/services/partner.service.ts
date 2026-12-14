import { partnerRepository } from "../repositories/partner.repository"
import { CreatePartnerInput, CreatePartnerWithMembershipInput, PartnerFiltersInput, PartnerSearchInput, UpdatePartnerInput } from "../validators/partner.validator"
import { AppError } from "../../../shared/errors/app-error"
import mongoose from "mongoose"
import { notify } from "../../../realtime/notifier"
import { membershipRepository } from "../../membership/repositories/membership.repository"
import { membershipService } from "../../membership/services/membership.service"
import { logger } from "../../../shared/utils/logger"
import { auditService } from "../../audit/services/audit.service"
import { computeChanges } from "../../audit/utils/audit-diff"
import { afterCommit, inTransaction, transactional } from "../../../shared/db/transaction"
import { ICreatePartner } from "../interfaces/partner.interface"
import { partnerPhotos } from "../../../shared/storage/photo-storage"

import { attendanceRepository } from "../../attendance/repositories/attendance.repository"
import { SOCKET_EVENTS, AUDIENCES } from "../../../realtime/events"

/** Campos editables de un socio que se comparan en la auditoría */
const PARTNER_AUDIT_FIELDS = ["name", "lastName", "phone", "email", "photoUrl"] as const

type PartnerUpdate = UpdatePartnerInput & { photoUrl?: string | null }

const assertPartnerId = (id: string) => {
    if(!mongoose.isValidObjectId(id)){
        throw new AppError("Id del socio invalido", 400)
    }
}


/**
 * Las operaciones con foto tienen dos pasos:
 *  1. el método público guarda la imagen en disco (fuera de la transacción) y, si lo que sigue falla,
 *     la borra (PhotoStorage.withNewPhoto);
 *  2. el método "...Record" hace el trabajo en la base dentro de una transacción.
 * La foto anterior se borra con afterCommit: solo cuando el cambio ya quedó confirmado.
 */
class PartnerService {
    //////////////////////////////////////////////////////////
        async createPartner(data: CreatePartnerInput, photo?: Buffer){
            return partnerPhotos.withNewPhoto(photo, (photoUrl) => this.createPartnerRecord({ ...data, photoUrl: photoUrl ?? null }))
        }

        /** @internal Paso transaccional de createPartner */
        async createPartnerRecord(data: ICreatePartner){
            const partner = await this.insertPartner(data)
            notify(SOCKET_EVENTS.PARTNER_CREATED, partner, { roles: AUDIENCES.partners })
            await auditService.record({ action: "partner.created", entity: "partner", entityId: partner._id.toString(), snapshot: partner })
            return partner
        }
    ////////////////////////////////////////////////////////// Socio nuevo que paga su primera membresía en el mismo momento.
        async createPartnerWithMembership(data: CreatePartnerWithMembershipInput, photo?: Buffer){
            return partnerPhotos.withNewPhoto(photo, (photoUrl) =>
                this.createPartnerWithMembershipRecord({ ...data, photoUrl: photoUrl ?? null }))
        }

        /** @internal Paso transaccional de createPartnerWithMembership */
        async createPartnerWithMembershipRecord(data: CreatePartnerWithMembershipInput & { photoUrl: string | null }){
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
        private async insertPartner(data: ICreatePartner){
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
    /** Actualiza datos y/o la foto. Con foto nueva, la anterior se borra al confirmar el cambio */
    async updatePartner(id: string, data: UpdatePartnerInput, photo?: Buffer) {
        // Se valida antes de procesar la imagen: no tiene caso guardarla si el id no sirve
        assertPartnerId(id)
        return partnerPhotos.withNewPhoto(photo, (photoUrl) =>
            this.updatePartnerRecord(id, photoUrl ? { ...data, photoUrl } : data))
    }

    /** @internal Paso transaccional de updatePartner */
    async updatePartnerRecord(id: string, data: PartnerUpdate) {
        assertPartnerId(id)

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
        // La foto reemplazada se borra solo cuando el cambio ya quedó guardado
        if(data.photoUrl && partner.photoUrl && partner.photoUrl !== data.photoUrl){
            const previous = partner.photoUrl
            afterCommit(() => partnerPhotos.discard(previous))
        }
        return updatePartner
    }

    /** Quita la foto del socio (idempotente: sin foto no hace nada) */
    async removePhoto(id: string) {
        assertPartnerId(id)
        const partner = await partnerRepository.findById(id)
        if(!partner){
            throw new AppError("Socio no encontrado", 404)
        }
        if(!partner.photoUrl){
            return partner
        }
        const updated = await partnerRepository.updateById(id, { photoUrl: null })
        if(!updated){
            throw new AppError("Socio no encontrado", 404)
        }
        notify(SOCKET_EVENTS.PARTNER_UPDATED, updated, { roles: AUDIENCES.partners })
        await auditService.record({ action: "partner.updated", entity: "partner", entityId: id,
            changes: { photoUrl: { from: partner.photoUrl, to: null } } })
        const previous = partner.photoUrl
        afterCommit(() => partnerPhotos.discard(previous))
        return updated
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
        const photo = deletePartner.photoUrl
        afterCommit(() => partnerPhotos.discard(photo))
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

// Cada operación de escritura (datos + auditoría) corre en una transacción cuando hay replica set.
// Los métodos con foto (createPartner, createPartnerWithMembership, updatePartner) NO van aquí: manejan el
// archivo por fuera y delegan en su paso "...Record", que sí es transaccional
transactional(PartnerService, [
    "createPartnerRecord", "createPartnerWithMembershipRecord", "updatePartnerRecord",
    "removePhoto", "deletePartner", "desactivePartner", "activatePartner",
])

export const partnerService = new PartnerService()