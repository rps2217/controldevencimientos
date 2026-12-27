/**
 * Normalización de texto compartida por el motor de referencias:
 * RUT de proveedor y comparación tolerante (acentos, mayúsculas, puntuación).
 */


export function normalizeRut(rut: unknown): string {
  if (!rut) return '';
  return String(rut).replace(/[^0-9kK]/g, '').toUpperCase();
}

/**
 * Validates a Chilean RUT using the standard Modulo 11 check digit algorithm.
 * Returns false for empty, malformed, too-short, or mismatched check digits.
 */
export function isValidChileanRut(rut: unknown): boolean {
  const clean = normalizeRut(rut);
  if (!/^\d{7,8}[0-9K]$/.test(clean)) return false;

  const body = clean.slice(0, -1);
  const providedDv = clean.slice(-1);

  let sum = 0;
  let multiplier = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }

  const remainder = 11 - (sum % 11);
  const expectedDv = remainder === 11 ? '0' : remainder === 10 ? 'K' : String(remainder);
  return providedDv === expectedDv;
}

/**
 * Formats a normalized Chilean RUT into standard display format (e.g. "76.123.456-7").
 */
export function formatChileanRut(rut: unknown): string {
  const clean = normalizeRut(rut);
  if (!/^\d{2,8}[0-9K]$/.test(clean)) return String(rut ?? '').trim();
  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);
  const withDots = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${withDots}-${dv}`;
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
