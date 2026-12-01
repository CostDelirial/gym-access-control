import { Schema, model } from "mongoose"
import { IPartner } from "../interfaces/partner.interface"
const partnerSchema = new Schema<IPartner>({
    zkUserId: {type: Number, default: null, min: 3},
    name: { type: String, required: true, trim: true, minLength:3, maxlength:20},
    lastName: { type: String,required: true, trim: true, minlength: 8, maxlength: 20 },
    email: { type: String, default: null, lowercase: true, trim: true, maxlength: 200},
    photoUrl: {type: String, default: null, enum: ["no_enrolled","pending","enrolled","failed"], defaul: "not_enrolled"},
    active: {type: Boolean, default: true},

},{ timestamps: true, versionKey: false, strict: true})

//El idenrtificar del ZKTeco debe ser unico 
partnerSchema.index({zkUserId: 1},{ unique: true, partialFilterExpression: {zkUserId: {$type: "number"}}})


export const PartnerModel = model<IPartner>(
    "Partner",
    partnerSchema    
)