import { RevokedTokenModel } from "../models/revoked-token.model"

class RevokedTokenRepository {
    /** Idempotente: revocar dos veces el mismo token no falla */
    async revoke(jti: string, userId: string, expiresAt: Date){
        await RevokedTokenModel.updateOne(
            { jti },
            { $setOnInsert: { jti, userId, expiresAt } },
            { upsert: true }
        )
    }

    async isRevoked(jti: string){
        return (await RevokedTokenModel.exists({ jti })) !== null
    }
}

export const revokedTokenRepository = new RevokedTokenRepository()
