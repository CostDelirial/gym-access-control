/**
 * Escapa los caracteres especiales de una expresión regular para poder usar
 * texto del usuario dentro de $regex sin ejecutar patrones arbitrarios (ReDoS).
 */
export const escapeRegex = (value: string): string =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const ACCENT_CLASSES: Record<string, string> = {
    a: "[aáàäâ]", e: "[eéèëê]", i: "[iíìïî]", o: "[oóòöô]", u: "[uúùüû]", n: "[nñ]",
}

/**
 * Patrón (ya escapado) que ignora acentos: "perez" encuentra "Pérez" y "pérez" encuentra "Perez".
 * Usar junto con $options: "i".
 */
export const accentInsensitiveRegex = (value: string): string =>
    escapeRegex(value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase())
        .replace(/[aeioun]/g, (char) => ACCENT_CLASSES[char]!)
