import { Schema, model } from "mongoose"
import { FINGERPRINT_STATUSES, IPartner } from "../interfaces/partner.interface"

///////////////////////////// Los límites de longitud deben coincidir con los del validador zod (partner.validator.ts)
const partnerSchema = new Schema<IPartner>({
    zkUserId: { type: Number, default: null, min: 1 },
    name: { type: String, required: true, trim: true, minlength: 3, maxlength: 80 },
    lastName: { type: String, required: true, trim: true, minlength: 3, maxlength: 100 },
    phone: { type: String,required: false, trim: true, match: /^\d{10}$/ },
    email: { type: String, default: null, lowercase: true, trim: true, maxlength: 254 },
    photoUrl: { type: String, default: null, trim: true, maxlength: 500 },
    fingerprintStatus: { type: String, enum: FINGERPRINT_STATUSES, default: "not_enrolled" },
    active: { type: Boolean, default: true },
}, { timestamps: true, versionKey: false, strict: true })

///////////////////////////El identificador del ZKTeco debe ser unico
partnerSchema.index({ zkUserId: 1 }, { unique: true, partialFilterExpression: { zkUserId: { $type: "number" } } })

export const PartnerModel = model<IPartner>(
    "Partner",
    partnerSchema
)
