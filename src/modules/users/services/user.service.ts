import { afterCommit, transactional } from "../../../shared/db/transaction"
import { userPhotos } from "../../../shared/storage/photo-storage"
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
type NewUser = Pick<IUser,"name" | "email" | "password"> & Partial<Pick<IUser,"role" | "status">>
type UserUpdate = Partial<Pick<IUser,"name" | "email" | "password" | "status" | "role" | "photoUrl">>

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
async updateMyProfile (userId: string, data:{ name?: string, email?: string, password?: string, currentPassword?: string}, photo?: Buffer){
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

    return this.updateUser(userId, allowed, photo)
}
////////////////////////////////////////////////////////////////
/////////////////////////////////////////////////////////////////
    /**
     * Alta de usuario con foto opcional. La imagen se guarda fuera de la transacción y se borra
     * si el alta falla (ver PhotoStorage.withNewPhoto); el alta en sí es createUserRecord.
     */
    async createUser(data: NewUser, photo?: Buffer){
        return userPhotos.withNewPhoto(photo, (photoUrl) => this.createUserRecord(data, photoUrl ?? null))
    }

    /** @internal Paso transaccional de createUser */
    async createUserRecord(data: NewUser, photoUrl: string | null){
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
            ...(data.status !== undefined && { status: data.status }),
            photoUrl,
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
    /** Actualiza datos y/o la foto. Con foto nueva, la anterior se borra al confirmar el cambio */
    async updateUser(id: string, data: UserUpdate, photo?: Buffer){
        return userPhotos.withNewPhoto(photo, (photoUrl) =>
            this.updateUserRecord(id, photoUrl ? { ...data, photoUrl } : data))
    }

    /** @internal Paso transaccional de updateUser */
    async updateUserRecord(id: string, data: UserUpdate){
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
        const changes = computeChanges(user as unknown as Record<string, unknown>, updatedUser as unknown as Record<string, unknown>, ["name", "email", "status", "role", "photoUrl"]) ?? {}
        // El valor de la contraseña nunca se guarda: solo que cambió
        if(data.password) changes.password = { from: HIDDEN, to: HIDDEN }
        if(Object.keys(changes).length > 0){
            await auditService.record({ action: userUpdateAction(changes), entity: "user", entityId: id, changes })
        }
        // La foto reemplazada se borra solo cuando el cambio ya quedó guardado
        if(data.photoUrl && user.photoUrl && user.photoUrl !== data.photoUrl){
            const previous = user.photoUrl
            afterCommit(() => userPhotos.discard(previous))
        }
        return updatedUser
    }

    /** Quita la foto del usuario (idempotente: sin foto no hace nada) */
    async removePhoto(id: string){
        const user = await userRepository.findById(id)
        if(!user){
            throw new AppError("El usuario no existe",404)
        }
        if(!user.photoUrl){
            return user
        }
        const updatedUser = await userRepository.updateById(id, { photoUrl: null })
        if(!updatedUser){
            throw new AppError("El usuario no existe",404)
        }
        notify(SOCKET_EVENTS.USER_UPDATED, updatedUser, { roles: AUDIENCES.users, userIds: [id] })
        await auditService.record({ action: "user.updated", entity: "user", entityId: id,
            changes: { photoUrl: { from: user.photoUrl, to: null } } })
        const previous = user.photoUrl
        afterCommit(() => userPhotos.discard(previous))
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
        // sessionVersion es interno (va dentro del token): tampoco se devuelve
        const {password, sessionVersion, ...safeUser} = user
        return safeUser
    }
}
// Escrituras + auditoria en una sola transaccion cuando hay replica set
// createUser/updateUser manejan la foto por fuera y delegan en su paso "...Record", que sí es transaccional
transactional(UserService, ["createUserRecord", "updateUserRecord", "removePhoto"])

export const userService = new UserService()