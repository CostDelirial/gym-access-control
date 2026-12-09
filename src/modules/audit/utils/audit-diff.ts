import { AuditChanges } from "../interfaces/audit.interface"

/** Campos que nunca se guardan en la bitácora con su valor real */
const SENSITIVE_FIELDS = new Set(["password"])
export const HIDDEN = "[oculto]"

/** Fechas, ObjectId y demás a un valor comparable y legible */
const normalize = (value: unknown): unknown => {
    if (value === undefined) return null
    if (value instanceof Date) return value.toISOString()
    if (value !== null && typeof value === "object" && "toHexString" in value && typeof value.toHexString === "function") {
        return value.toHexString()
    }
    return value
}

/** Devuelve solo los campos que cambiaron entre before y after, o null si no cambió nada */
export const computeChanges = (
    before: Record<string, unknown>,
    after: Record<string, unknown>,
    fields: readonly string[],
): AuditChanges | null => {
    const changes: AuditChanges = {}
    for (const field of fields) {
        const from = normalize(before[field])
        const to = normalize(after[field])
        if (JSON.stringify(from) !== JSON.stringify(to)) {
            changes[field] = SENSITIVE_FIELDS.has(field) ? { from: HIDDEN, to: HIDDEN } : { from, to }
        }
    }
    return Object.keys(changes).length > 0 ? changes : null
}

/** Copia plana de un documento sin campos sensibles, lista para guardar en la bitácora */
export const toSnapshot = (value: unknown): Record<string, unknown> | null => {
    if (value === null || value === undefined) return null
    const plain = typeof value === "object" && "toObject" in value && typeof value.toObject === "function"
        ? value.toObject()
        : value
    const snapshot: Record<string, unknown> = {}
    for (const [key, field] of Object.entries(plain as Record<string, unknown>)) {
        if (!SENSITIVE_FIELDS.has(key)) snapshot[key] = normalize(field)
    }
    return snapshot
}
