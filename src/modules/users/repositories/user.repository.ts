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
        return UserModel.findById(id).select({ status: 1, role: 1, name: 1, email: 1 })
            .lean<{ status: boolean, role: IUser["role"], name: string, email: string }>()
    }

    async existsByRole(role: IUser["role"]){
        return (await UserModel.exists({ role })) !== null
    }

    async findByEmail(email: string ){
        return UserModel.findOne({email}).select("+password").lean()
    }
    
    async create(data: Pick<IUser,"name" | "email" | "password"> & Partial<Pick<IUser,"role" | "status">>){
        return UserModel.create(data)
    }

    async updateById(id: string, data: Partial<IUser>){
        return UserModel.findByIdAndUpdate(id, {$set: data},{ returnDocument: "after", runValidators: true }).select("-password").lean();
    }


}

export const userRepository = new UserRepository()