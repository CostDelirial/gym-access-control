import { transactional } from "../../../shared/db/transaction"
import { Types } from 'mongoose'

import { partnerRepository } from '../../partner/repositories/partner.repository'
import { membershipRepository } from '../repositories/membership.repository'
import { calculateMembershipDates } from '../utils/membership-dates'
import { AccessDeniedReason, IAccessStatus, ICreateMembership } from '../interfaces/membership.interface'
import { AppError } from '../../../shared/errors/app-error'
import { CreateMembershipInput, GetMembershipsSchema } from "../validators/membership.validator"
import { notify } from '../../../realtime/notifier'
import { SOCKET_EVENTS, AUDIENCES } from '../../../realtime/events'
import { auditService } from '../../audit/services/audit.service'

const DAY_MS = 24 * 60 * 60 * 1000

class MembershipService {
    async create(data: CreateMembershipInput) {
        ///////////////////////validar Id del socio
        if(!Types.ObjectId.isValid(data.partnerId)) {
            throw new AppError("El id del socio no es valido", 400)
        }
        //////////////////////////buscar al socio
        const partner = await partnerRepository.findById(data.partnerId)
        if(!partner){
            throw new AppError("El socio no existe",404)
        }

        ///////////////////////////////verificar si esta activo
        if(!partner.active){
            throw new AppError("El socio no esta activo y no puede adquirir una membresía", 403)
        }

        const membership = await this.createForPartner(new Types.ObjectId(data.partnerId), data)
        notify(SOCKET_EVENTS.MEMBERSHIP_CREATED, membership, { roles: AUDIENCES.memberships })
        await auditService.record({
            action: "membership.created", entity: "membership", entityId: membership._id.toString(),
            snapshot: membership, metadata: { partnerId: data.partnerId },
        })
        return membership
    }
    //////////////////////////////////////////////////////////////////
    /**
     * Calcula las fechas y guarda la membresía. NO valida al socio ni avisa por socket:
     * eso lo hace quien la llama (create, o el alta de socio con membresía)
     */
    async createForPartner(partnerId: Types.ObjectId, data: Pick<CreateMembershipInput, "type" | "price">) {
        /////////////////////buscar la ultima membresia no cancelada
        const previousMembership = await membershipRepository.findLatestByPartner(partnerId)

        //////////////////// registrar el momento de pago
        const purchasedAt = new Date()

        const { startDate, endDate } = calculateMembershipDates(data.type, purchasedAt,previousMembership?.endDate ?? null )

        //////////////////////// preparar Data para mongo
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

        ////////////////////////////// Si hay otra membresía encadenada después de esta, cancelarla dejaría un hueco
        ////////////////////////////// entre las fechas: se debe cancelar primero la más reciente
        const latest = await membershipRepository.findLatestByPartner(membership.partnerId)
        if(latest && latest._id.toString() !== membershipId){
            throw new AppError("El socio tiene una membresía posterior; cancela primero la más reciente", 409)
        }
        const cancelled = await membershipRepository.updateStatus(membershipId,"cancelled")
        if(cancelled){
            notify(SOCKET_EVENTS.MEMBERSHIP_UPDATED, cancelled, { roles: AUDIENCES.memberships })
            await auditService.record({
                action: "membership.cancelled", entity: "membership", entityId: membershipId,
                changes: { status: { from: membership.status, to: "cancelled" } },
                metadata: { partnerId: membership.partnerId.toString(), price: membership.price },
            })
        }
        return cancelled
    }

    async getAll(filters: GetMembershipsSchema){
        return membershipRepository.findAll(filters)
    }
    //////////////////////////////////////////////////////////////////
    /**
     * ¿Puede entrar el socio en este momento? Se calcula por fechas, no por el campo status,
     * para no depender de que el job de vencimiento ya haya corrido.
     */
    async getAccessStatus(partnerId: string, at: Date = new Date()): Promise<IAccessStatus>{
        if(!Types.ObjectId.isValid(partnerId)){
            throw new AppError("El ID del socio no es válido",400)
        }

        const partner = await partnerRepository.findById(partnerId)
        if(!partner){
            throw new AppError("El socio no existe", 404)
        }

        const objectId = new Types.ObjectId(partnerId)
        const [current, latest] = await Promise.all([
            membershipRepository.findCurrentByPartner(objectId, at),
            membershipRepository.findLatestByPartner(objectId),
        ])

        ////////////////////////// Hasta cuándo tiene pagado contando membresías encadenadas a futuro
        const paidUntil = latest && latest.endDate > at ? latest.endDate : null

        let reason: AccessDeniedReason | null = null
        if(!partner.active) reason = "partner_inactive"
        else if(!current) reason = paidUntil ? "membership_not_started" : "no_membership"

        return {
            partnerId,
            partnerActive: partner.active,
            hasAccess: reason === null,
            reason,
            currentMembership: current ?? null,
            paidUntil,
            daysLeft: paidUntil ? Math.ceil((paidUntil.getTime() - at.getTime()) / DAY_MS) : 0,
        }
    }
    ////////////////////////////////////////////////////////////////// Marca como "expired" las membresías activas cuyo periodo terminó. Lo ejecuta el job periódico 
    async expireOverdue(now: Date = new Date()){
        const expired = await membershipRepository.expireOverdue(now)
        if(expired.length > 0){
            notify(SOCKET_EVENTS.MEMBERSHIPS_EXPIRED, { count: expired.length, memberships: expired }, { roles: AUDIENCES.memberships })
            // Lo hace el job, fuera de una petición: el actor queda como "system"
            await auditService.recordMany(expired.map((m) => ({
                action: "membership.expired" as const, entity: "membership" as const, entityId: m._id.toString(),
                changes: { status: { from: "active", to: "expired" } },
                metadata: { partnerId: m.partnerId.toString() },
            })))
        }
        return expired.length
    }
}
// Escrituras + auditoria en una sola transaccion cuando hay replica set
transactional(MembershipService, ["create", "cancelMembership", "expireOverdue"])

export const membershipService = new MembershipService()