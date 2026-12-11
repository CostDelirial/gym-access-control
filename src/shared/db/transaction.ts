import { AsyncLocalStorage } from "node:async_hooks"
import mongoose from "mongoose"
import { logger } from "../utils/logger"

// Con esto, toda operación de Mongoose dentro de withTransaction usa la sesión de la
// transacción automáticamente, sin pasar `session` a cada repositorio
mongoose.set("transactionAsyncLocalStorage", true)

interface TransactionState {
    /** Efectos que solo deben ocurrir si la transacción se confirma (avisos por socket) */
    afterCommit: (() => void)[]
}

const storage = new AsyncLocalStorage<TransactionState>()
let supported = false

/**
 * Las transacciones requieren replica set. Se detecta una vez al conectar.
 * En producción el arranque falla si no hay replica set (ver server.ts).
 */
export const detectTransactionSupport = async (): Promise<boolean> => {
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 })
    supported = typeof hello.setName === "string"
    return supported
}

export const transactionsSupported = (): boolean => supported

export const inTransaction = (): boolean => storage.getStore() !== undefined

/** Ejecuta fn al confirmar la transacción en curso; si no hay transacción, de inmediato */
export const afterCommit = (fn: () => void): void => {
    const state = storage.getStore()
    if (state) state.afterCommit.push(fn)
    else fn()
}

/**
 * Ejecuta fn de forma atómica: o se guardan TODAS sus escrituras o ninguna.
 * - Los avisos por socket (notify) se emiten solo después del commit.
 * - Si MongoDB reintenta la transacción (conflicto de escritura), fn se vuelve a ejecutar completa.
 * - Anidada dentro de otra transacción, se une a ella.
 * - Sin replica set (desarrollo con MongoDB standalone) se ejecuta sin transacción.
 */
export const withTransaction = async <T>(fn: () => Promise<T>): Promise<T> => {
    if (storage.getStore() || !supported) return fn()

    let state: TransactionState = { afterCommit: [] }
    const result = await mongoose.connection.transaction(() => {
        // Estado nuevo en cada intento: un intento abortado no deja avisos pendientes
        state = { afterCommit: [] }
        return storage.run(state, fn)
    })

    for (const callback of state.afterCommit) {
        try {
            callback()
        } catch (error) {
            logger.error({ err: error }, "Falló un efecto posterior al commit")
        }
    }
    return result
}

type AsyncMethodNames<T> = { [K in keyof T]: T[K] extends (...args: never[]) => Promise<unknown> ? K : never }[keyof T]

/**
 * Envuelve en withTransaction los métodos indicados de una clase de servicio.
 * Uso, justo después de la clase: transactional(PartnerService, ["createPartner", "updatePartner"])
 */
export const transactional = <T extends object>(
    service: { prototype: T },
    methods: readonly AsyncMethodNames<T>[],
): void => {
    const proto = service.prototype as Record<PropertyKey, unknown>
    for (const name of methods) {
        const original = proto[name] as (...args: unknown[]) => Promise<unknown>
        proto[name] = function (this: unknown, ...args: unknown[]) {
            return withTransaction(() => original.apply(this, args))
        }
    }
}
