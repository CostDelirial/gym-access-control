import { DateTime } from 'luxon'
import { GYM_TIMEZONE } from '../../../config/timezone'
import { MembershipType } from '../interfaces/membership.interface'

interface IMembershipDate {
    startDate: Date
    endDate: Date
}


export function calculateMembershipDates(type: MembershipType, purchasedAt: Date, previousEndDate?: Date | null):IMembershipDate {

    const start = previousEndDate ? DateTime.fromJSDate(previousEndDate,{ zone: GYM_TIMEZONE,}).startOf("day") : DateTime.fromJSDate(purchasedAt,{zone: GYM_TIMEZONE,}).startOf("day")
    
    if(!start.isValid) {
        throw new Error("No fue posible clacular la fecha de inicio")
    }

    let end: DateTime
    switch(type) {
        case "daily":
            end = start.plus({days: 1})
            break;
        case "weekly":
            end = start.plus({weeks: 7})
            break;
        case "fortnightly":
            end = start.plus({weeks: 15})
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

