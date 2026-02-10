/**
 * Genera un identificador único universal.
 * Usa crypto.randomUUID() si está disponible, o un fallback basado en Math.random.
 */
export function uuid() {
    return typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `id-${Math.random().toString(16).slice(2)}-${Date.now()}`;
}
