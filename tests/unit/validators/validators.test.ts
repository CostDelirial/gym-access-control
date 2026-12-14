import { describe, it, expect } from "vitest"
import { loginSchema } from "../../../src/modules/auth/validators/auth.validator"
import { createMembershipSchema, getMembershipsSchema } from "../../../src/modules/membership/validators/membership.validator"
import { createdPartnerSchema, updatePartnerSchema, partnerFiltersSchema, partnerSearchSchema } from "../../../src/modules/partner/validators/partner.validator"
import { createUserSchema, updateMyProfileSchema, userIdSchema } from "../../../src/modules/users/validators/user.validator"

const VALID_ID = "507f1f77bcf86cd799439011"

describe("auth validators", () => {
    it("login rechaza contraseñas cortas", () => {
        expect(loginSchema.safeParse({ email: "ana@mail.com", password: "123" }).success).toBe(false)
    })
})

describe("membership validators", () => {
    it("create acepta datos válidos", () => {
        expect(createMembershipSchema.safeParse({ partnerId: VALID_ID, type: "monthly", price: 500 }).success).toBe(true)
    })

    it.each([
        { partnerId: "abc", type: "monthly", price: 500 },
        { partnerId: VALID_ID, type: "yearly", price: 500 },
        { partnerId: VALID_ID, type: "monthly", price: -1 },
        // Texto que no es un número exacto (formularios multipart)
        { partnerId: VALID_ID, type: "monthly", price: "abc" },
        { partnerId: VALID_ID, type: "monthly", price: "" },
        { partnerId: VALID_ID, type: "monthly", price: "1e3" },
        { partnerId: VALID_ID, type: "monthly", price: "-5" },
    ])("create rechaza %o", (input) => {
        expect(createMembershipSchema.safeParse(input).success).toBe(false)
    })

    it("create convierte el precio que llega como texto exacto desde un formulario multipart", () => {
        expect(createMembershipSchema.parse({ partnerId: VALID_ID, type: "monthly", price: "350.50" }).price).toBe(350.5)
    })

    it("filtros convierten page/limit y aplican valores por defecto", () => {
        expect(getMembershipsSchema.parse({})).toEqual({ page: 1, limit: 10 })
        expect(getMembershipsSchema.parse({ page: "3", limit: "20" })).toEqual({ page: 3, limit: 20 })
    })

    it("filtros rechazan limit mayor a 100", () => {
        expect(getMembershipsSchema.safeParse({ limit: "101" }).success).toBe(false)
    })
})

describe("partner validators", () => {
    const partner = { name: "Juan", lastName: "Pérez", phone: "5512345678" }

    it("create acepta datos válidos", () => {
        expect(createdPartnerSchema.safeParse(partner).success).toBe(true)
    })

    it("create rechaza un teléfono que no tenga 10 dígitos", () => {
        expect(createdPartnerSchema.safeParse({ ...partner, phone: "123" }).success).toBe(false)
    })

    it("update exige al menos un campo", () => {
        expect(updatePartnerSchema.safeParse({}).success).toBe(false)
        expect(updatePartnerSchema.safeParse({ name: "Pedro" }).success).toBe(true)
    })

    it("filtros convierten active de texto a booleano", () => {
        expect(partnerFiltersSchema.parse({ active: "true" }).active).toBe(true)
        expect(partnerFiltersSchema.parse({ active: "false" }).active).toBe(false)
        expect(partnerFiltersSchema.parse({}).active).toBeUndefined()
    })
})

describe("user validators", () => {
    it("create exige contraseña fuerte", () => {
        const base = { name: "Admin", email: "a@mail.com" }
        expect(createUserSchema.safeParse({ ...base, password: "debil1234" }).success).toBe(false)
        expect(createUserSchema.safeParse({ ...base, password: "Fuerte123!" }).success).toBe(true)
    })

    it("create asigna role user por defecto", () => {
        expect(createUserSchema.parse({ name: "Ana", email: "a@mail.com", password: "Fuerte123!" }).role).toBe("user")
    })

    it("updateMyProfile no permite cambiar role ni status", () => {
        expect(updateMyProfileSchema.safeParse({ role: "admin" }).success).toBe(false)
        expect(updateMyProfileSchema.safeParse({ status: false }).success).toBe(false)
    })

    it("userIdSchema valida ObjectId", () => {
        expect(userIdSchema.safeParse({ id: VALID_ID }).success).toBe(true)
        expect(userIdSchema.safeParse({ id: "123" }).success).toBe(false)
    })
})


describe("partnerSearchSchema", () => {
    it("exige al menos 2 caracteres y limita los resultados a 20", () => {
        expect(partnerSearchSchema.safeParse({ q: " a " }).success).toBe(false)
        expect(partnerSearchSchema.safeParse({ q: "ju", limit: "50" }).success).toBe(false)
        expect(partnerSearchSchema.parse({ q: " juan " })).toEqual({ q: "juan", limit: 10, active: undefined })
        expect(partnerSearchSchema.parse({ q: "juan", active: "true" }).active).toBe(true)
    })
})
