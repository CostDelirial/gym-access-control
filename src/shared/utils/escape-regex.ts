/**
 * Escapa los caracteres especiales de una expresión regular para poder usar
 * texto del usuario dentro de $regex sin ejecutar patrones arbitrarios (ReDoS).
 */
export const escapeRegex = (value: string): string =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
