import  { userRepository } from '../repositories/user.repository'
import { IUser } from "../interfaces/user.interface"
import { DataHasher } from '../../../shared/utils/hasher'
import { AppError } from '../../../shared/errors/app-error'
import { notify, disconnectUser } from '../../../realtime/notifier'
import { SOCKET_EVENTS, AUDIENCES } from '../../../realtime/events'




class UserService {
///////////////////////////////ME/////////////////////////////////
async getMyProfile(userId: string) {
    const user = await userRepository.findById(userId)
    if(!user){
        throw new AppError("Usuario no encontrado", 404)
    }
    return user
}
/////////////////////////////////////////////////////////////////
async updateMyProfile (userId: string, data:{ name?: string, email?: string, password?: string}){
    // Lista blanca explícita: un usuario nunca puede cambiar su propio role ni status,
    // aunque el controlador deje pasar campos de más.
    const allowed: Partial<Pick<IUser, "name" | "email" | "password">> = {}
    if(data.name !== undefined) allowed.name = data.name
    if(data.email !== undefined) allowed.email = data.email
    if(data.password !== undefined) allowed.password = data.password

    return this.updateUser(userId, allowed)
}
////////////////////////////////////////////////////////////////
/////////////////////////////////////////////////////////////////
    async createUser(data: Pick<IUser,"name" | "email" | "password"> & Partial<Pick<IUser,"role" | "status">>){
        const email = data.email.toLowerCase()

        const existingUser = await userRepository.findByEmail(email)
        
        if(existingUser){
            throw new AppError("El correo electronico ya esta en uso", 409)
        }
        const hashedPassword = await DataHasher.hashPassword(data.password)
        const newUser = await userRepository.create({
            name: data.name,
            email,
            password: hashedPassword,
            ...(data.role !== undefined && { role: data.role }),
            ...(data.status !== undefined && { status: data.status })
        })
        const safeUser = this.toSafeUser(newUser.toObject())
        notify(SOCKET_EVENTS.USER_CREATED, safeUser, { roles: AUDIENCES.users })
        return safeUser
    }

    async getUsers(){
        return userRepository.findAll()
    }
////////////////////////////////////////////////////////////////
    async updateUser(id: string, data: Partial<Pick<IUser,"name" | "email" | "password" | "status" | "role">>){
        const user = await userRepository.findById(id)
        if(!user){
            throw new AppError("El usuario no existe",404)
        }
        if(data.email){
          const existingUser = await userRepository.findByEmail(data.email.toLowerCase())
            if( existingUser && existingUser._id.toString() !== id){
                throw new AppError("El correo ya esta registrado",409)
            }
            data.email = data.email?.toLowerCase()
        }
        if(data.password){
            data.password = await DataHasher.hashPassword(data.password)
        }
        const updatedUser = await userRepository.updateById(id, data)
        if(!updatedUser){
            throw new AppError("El usuario no existe",404)
        }
        // Lo reciben los admins (listado de usuarios) y el propio usuario (su perfil /me)
        notify(SOCKET_EVENTS.USER_UPDATED, updatedUser, { roles: AUDIENCES.users, userIds: [id] })
        // Un usuario desactivado deja de recibir eventos de inmediato.
        // Con un cambio de rol también se cortan sus sockets: al reconectar entran a las salas del rol nuevo
        if(data.status === false || (data.role !== undefined && data.role !== user.role)){
            disconnectUser(id)
        }
        return updatedUser
    }
///////////////////////////////////////////////////////////////////////////
    async getUserById(id: string){
        const user = await userRepository.findById(id)
        if(!user){
            throw new AppError("El usuario no existe",404)
        }
        return user
    }
////////////////////////////////////////////////////////////////////////////
    private toSafeUser(user: IUser){
        const {password, ...safeUser} = user
        return safeUser
    }
}
export const userService = new UserService()