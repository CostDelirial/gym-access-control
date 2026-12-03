import { Schema, model } from "mongoose"
import { IMembership, MembershipType, MembershipStatus } from "../interfaces/membership.interface"

const membershipSchema = new Schema<IMembership>({
    partnerId: { type: Schema.Types.ObjectId, ref: "Partner", required: true, index: true },
    type: { type: String, enum:["daily", "weekly", "fortnightly", "monthly"] satisfies MembershipType[], required: true },
    status: { type: String, enum:["active", "cancelled", "expired"] satisfies MembershipStatus[], default: "active", required: true },
    startDate: { type: Date, required: true },
    endDate: {
        type: Date,
        required: true,
        validate: {
            validator: function (this: any, value: Date) { return value > this.startDate },
            message: "La fecha de vencimiento debe ser posterior al inicio"
        }
    },
    purchasedAt: { type: Date, required: true, default: Date.now },
    price: {
        type: Number,
        required: true,
        min: [0, "El precio debe ser mayor o igual a 0"],
    },    

},{
    timestamps: true,
    versionKey: false,
    strict: true
})

//Histortial de un socio
membershipSchema.index({
    partnerId: 1,
    purchasedAt: -1,
})

// Membresia por vigencia(socio activo)
membershipSchema.index({
    partnerId: 1,
    startDate: 1,
    endDate: 1,
})

export const MembershipModel = model<IMembership>(
    "Membership",
    membershipSchema
)


