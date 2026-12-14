import { Schema, model } from "mongoose"
import { IUser, USER_ROLES } from "../interfaces/user.interface"

const userSchema = new Schema<IUser>({
    name: {type: String, required: true, trim: true, minlength: 3, maxlength: 50},
    email: {type: String, required: true, unique: true, lowercase: true, trim: true},
    password: {type: String, required: true, select: false},
    status: {type: Boolean, default: true},
    role: {type: String, enum: USER_ROLES, default: "user"},
    photoUrl: {type: String, default: null},
    // Versión de sesión: va dentro del token (claim "sv"). Al cambiar la contraseña sube y
    // todos los tokens anteriores dejan de servir. No se devuelve en las respuestas
    sessionVersion: {type: Number, default: 0, select: false},

},{
    timestamps: true,
    versionKey: false,
})

const UserModel = model<IUser>("User", userSchema)
export default UserModel