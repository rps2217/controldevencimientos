import { normalizeHeaderString } from './columnAliases';

const PLACEHOLDER_VALUE_RE = /^(-+|—+|n\/?a|s\/?n|sin\s*datos?)$/i;

/**
 * Sanitizes a cell value into a non-empty string, ignoring empty placeholders.
 */
function sanitizeSearchToken(value: unknown): string {
  if (value === null || value === undefined) return '';
  const trimmed = String(value).trim();
  if (!trimmed || PLACEHOLDER_VALUE_RE.test(trimmed)) return '';
  return trimmed;
}

/**
 * Identifies the GUIA_INTERNA column tolerating casing, accents, spaces, or underscores.
 */
export function isGuiaInternaHeader(header: string): boolean {
  return normalizeHeaderString(header) === 'guia_interna';
}

/**
 * Builds the Gmail search query combining the guide number and optional product SKU
 * separated by a single space ("<GUIA_INTERNA> <SKU>").
 * Returns null if the guide value is empty or a placeholder.
 */
export function buildGuiaInternaSearchQuery(guideValue: unknown, skuValue?: unknown): string | null {
  const guide = sanitizeSearchToken(guideValue);
  if (!guide) return null;

  const sku = sanitizeSearchToken(skuValue);
  return sku ? `${guide} ${sku}` : guide;
}

/**
 * Builds the Gmail inbox search URL for a guide number + product SKU.
 * Returns null when there is no valid guide number.
 */
export function buildGuiaInternaGmailSearchUrl(guideValue: unknown, skuValue?: unknown): string | null {
  const query = buildGuiaInternaSearchQuery(guideValue, skuValue);
  if (!query) return null;
  return `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(query)}`;
}
