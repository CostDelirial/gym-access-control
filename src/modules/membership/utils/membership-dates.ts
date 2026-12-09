import { DateTime } from 'luxon'
import { GYM_TIMEZONE } from '../../../config/timezone'
import { MembershipType } from '../interfaces/membership.interface'

interface IMembershipDate {
    startDate: Date
    endDate: Date
}


export function calculateMembershipDates(type: MembershipType, purchasedAt: Date, previousEndDate?: Date | null):IMembershipDate {

    //////////////////// Si la membresía anterior sigue vigente, la nueva empieza cuando esa termina.
    //////////////////// Si ya venció (o no hay), empieza el día de la compra: nunca en el pasado.
    const startBase = previousEndDate && previousEndDate > purchasedAt ? previousEndDate : purchasedAt
    const start = DateTime.fromJSDate(startBase, { zone: GYM_TIMEZONE }).startOf("day")

    if(!start.isValid) {
        throw new Error("No fue posible calcular la fecha de inicio")
    }

    let end: DateTime
    switch(type) {
        case "daily":
            end = start.plus({days: 1})
            break;
        case "weekly":
            end = start.plus({days: 7})
            break;
        case "fortnightly":
            end = start.plus({days: 15})
            break;
        case "monthly":
            end = start.plus({months: 1})
            break;
        default:
            throw new Error("Tipo de membresia no valido")
    }
    return {
        startDate: start.toJSDate(),
        endDate: end.toJSDate()
    }
}

