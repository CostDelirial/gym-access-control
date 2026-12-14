import { transactional } from "../../../shared/db/transaction"
import  { userRepository } from '../repositories/user.repository'
import { IUser } from "../interfaces/user.interface"
import { DataHasher } from '../../../shared/utils/hasher'
import { AppError } from '../../../shared/errors/app-error'
import { notify, disconnectUser } from '../../../realtime/notifier'
import { SOCKET_EVENTS, AUDIENCES } from '../../../realtime/events'
import { auditService } from '../../audit/services/audit.service'
import { computeChanges, HIDDEN } from '../../audit/utils/audit-diff'
import { AuditAction, AuditChanges } from '../../audit/interfaces/audit.interface'

/** La acción más específica según lo que cambió */
const userUpdateAction = (changes: AuditChanges): AuditAction => {
    if(changes.status) return changes.status.to ? "user.activated" : "user.deactivated"
    if(changes.role) return "user.role_changed"
    return "user.updated"
}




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
async updateMyProfile (userId: string, data:{ name?: string, email?: string, password?: string, currentPassword?: string}){
    // Cambiar correo o contraseña exige la contraseña actual: un token robado no basta para tomar la cuenta
    if(data.email !== undefined || data.password !== undefined){
        const hash = await userRepository.findPasswordHash(userId)
        const valid = await DataHasher.comparePassword(data.currentPassword ?? "", hash ?? "")
        if(!valid){
            // 400 y no 401: un 401 haría que el front cierre la sesión
            throw new AppError("La contraseña actual es incorrecta", 400)
        }
    }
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
        await auditService.record({ action: "user.created", entity: "user", entityId: safeUser._id.toString(), snapshot: safeUser })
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
        // Nunca dejar el sistema sin un administrador activo (nadie podría volver a gestionarlo)
        const losesAdmin = user.role === "admin" && user.status &&
            (data.status === false || (data.role !== undefined && data.role !== "admin"))
        if(losesAdmin && await userRepository.countOtherActiveAdmins(id) === 0){
            throw new AppError("No se puede desactivar ni quitar el rol al último administrador activo", 409)
        }
        const passwordChanged = Boolean(data.password)
        if(data.password){
            data.password = await DataHasher.hashPassword(data.password)
        }
        // Con contraseña nueva, todos los tokens emitidos con la anterior dejan de servir
        const updatedUser = await userRepository.updateById(id, data, { revokeSessions: passwordChanged })
        if(!updatedUser){
            throw new AppError("El usuario no existe",404)
        }
        // Lo reciben los admins (listado de usuarios) y el propio usuario (su perfil /me)
        notify(SOCKET_EVENTS.USER_UPDATED, updatedUser, { roles: AUDIENCES.users, userIds: [id] })
        // Un usuario desactivado deja de recibir eventos de inmediato.
        // Con un cambio de rol también se cortan sus sockets: al reconectar entran a las salas del rol nuevo
        if(data.status === false || passwordChanged || (data.role !== undefined && data.role !== user.role)){
            disconnectUser(id)
        }
        const changes = computeChanges(user as unknown as Record<string, unknown>, updatedUser as unknown as Record<string, unknown>, ["name", "email", "status", "role"]) ?? {}
        // El valor de la contraseña nunca se guarda: solo que cambió
        if(data.password) changes.password = { from: HIDDEN, to: HIDDEN }
        if(Object.keys(changes).length > 0){
            await auditService.record({ action: userUpdateAction(changes), entity: "user", entityId: id, changes })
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
// Escrituras + auditoria en una sola transaccion cuando hay replica set
transactional(UserService, ["createUser", "updateUser"])

export const userService = new UserService()