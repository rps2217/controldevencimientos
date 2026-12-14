/**
 * Normalización de texto compartida por el motor de referencias:
 * RUT de proveedor y comparación tolerante (acentos, mayúsculas, puntuación).
 */


export function normalizeRut(rut: unknown): string {
  if (!rut) return '';
  return String(rut).replace(/[^0-9kK]/g, '').toUpperCase();
}

/**
 * Normalizes text removing accents, punctuation, and multiple spaces for robust comparison.
 */
export function normalizeCleanText(text: unknown): string {
  if (!text) return '';
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
