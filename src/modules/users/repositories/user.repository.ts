import { IUser } from "../interfaces/user.interface";
import UserModel from "../models/user.model";

class UserRepository {
    async findAll() {
        return UserModel.find().select("-password").lean();
    }

    async findById(id: string){
        return UserModel.findById(id).select("-password").lean();
    }

    /** Solo lo necesario para validar una sesión en cada petición */
    async findAuthState(id: string){
        return UserModel.findById(id).select({ status: 1, role: 1, name: 1, email: 1, sessionVersion: 1 })
            .lean<{ status: boolean, role: IUser["role"], name: string, email: string, sessionVersion?: number }>()
    }

    /** Hash de la contraseña, solo para verificar la contraseña actual */
    async findPasswordHash(id: string): Promise<string | null>{
        const user = await UserModel.findById(id).select("+password").lean()
        return user?.password ?? null
    }

    /** Admins activos distintos de `excludeId` (para no dejar el sistema sin administrador) */
    async countOtherActiveAdmins(excludeId: string): Promise<number>{
        return UserModel.countDocuments({ role: "admin", status: true, _id: { $ne: excludeId } })
    }

    async existsByRole(role: IUser["role"]){
        return (await UserModel.exists({ role })) !== null
    }

    async findByEmail(email: string ){
        return UserModel.findOne({email}).select("+password +sessionVersion").lean()
    }
    
    async create(data: Pick<IUser,"name" | "email" | "password"> & Partial<Pick<IUser,"role" | "status" | "photoUrl">>){
        return UserModel.create(data)
    }

    /** `revokeSessions` sube la versión de sesión: los tokens emitidos antes dejan de ser válidos */
    async updateById(id: string, data: Partial<IUser>, options: { revokeSessions?: boolean } = {}){
        const update = { $set: data, ...(options.revokeSessions ? { $inc: { sessionVersion: 1 } } : {}) }
        return UserModel.findByIdAndUpdate(id, update,{ returnDocument: "after", runValidators: true }).select("-password").lean();
    }


}

export const userRepository = new UserRepository()