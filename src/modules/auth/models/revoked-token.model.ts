import { Schema, model } from "mongoose"

export interface IRevokedToken {
    /** jti del token cerrado con logout */
    jti: string
    userId: string
    /** Cuando el token habría vencido solo; después Mongo borra el registro */
    expiresAt: Date
}

const revokedTokenSchema = new Schema<IRevokedToken>({
    jti: { type: String, required: true, unique: true },
    userId: { type: String, required: true },
    expiresAt: { type: Date, required: true },
}, { timestamps: true, versionKey: false })

// TTL: un token vencido ya es rechazado por jwt.verify, así que su registro sobra
revokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const RevokedTokenModel = model<IRevokedToken>("RevokedToken", revokedTokenSchema)
