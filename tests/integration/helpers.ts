import request from "supertest"
import app from "../../src/index"
import { userRepository } from "../../src/modules/users/repositories/user.repository"
import { DataHasher } from "../../src/shared/utils/hasher"
import type { UserRole } from "../../src/modules/users/interfaces/user.interface"

export const api = () => request(app)

export const PASSWORD = "Secreta123!"

/** Crea un usuario directo en la base y hace login por la API: devuelve su token */
export const loginAs = async (role: UserRole, email = `${role}@gym.test`) => {
    await userRepository.create({
        name: `Usuario ${role}`,
        email,
        password: await DataHasher.hashPassword(PASSWORD),
        role,
    })
    const res = await api().post("/api/v1/auth/login").send({ email, password: PASSWORD })
    if (res.status !== 200) throw new Error(`Login falló para ${email}: ${res.status} ${JSON.stringify(res.body)}`)
    return res.body.data.accessToken as string
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })

export const newPartner = (overrides: Record<string, unknown> = {}) => ({
    name: "Juan",
    lastName: "Pérez López",
    phone: "5512345678",
    ...overrides,
})
