import type { OfflineMutation } from '../db/indexedDbService';

/** Reintentos tras los que una mutación en cola se considera fallida/conflicto. */
const FAILED_ATTEMPTS_THRESHOLD = 3;

/** Una mutación está fallida si quedó marcada como tal o agotó reintentos.
 *  lastError puede sobrevivir a un reintento (resetMutationForRetry solo limpia
 *  status/attempts), por eso deliberadamente no cuenta como fallo. */
export function isFailedMutation(m: Pick<OfflineMutation, 'status' | 'attempts'>): boolean {
  return m.status === 'failed' || (m.attempts || 0) >= FAILED_ATTEMPTS_THRESHOLD;
}

/** Orden estricto de vaciado: FIFO por fecha de creación, sin mutar la entrada. */
export function sortQueueFifo(queue: OfflineMutation[]): OfflineMutation[] {
  return [...queue].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

const CU_COL_REGEX = /^cu(_|\s)?(vc|calculado)?$|^codigo(_|\s)?unico$/i;
const QTY_COL_REGEX = /^(cant|cantidad|stock|unidades)$/i;
const LOT_COL_REGEX = /^(lote|batch|partida)(\b|_)/i;
const COMPOSITE_CU_REGEX = /(\d{4})(0[1-9]|1[0-2])$/;

function normalizeCuVc(raw: unknown): string {
  const clean = String(raw ?? '').replace(/\s+/g, '').trim().toUpperCase();
  if (clean.length >= 7 && COMPOSITE_CU_REGEX.test(clean)) return clean;
  return '';
}

export function headersHaveQuantityColumn(headers: string[]): boolean {
  return headers.some((h) => QTY_COL_REGEX.test(h.trim()));
}

/**
 * Extrae una clave de deduplicación CU_VC (o CU_VC::LOTE) para un append en cola.
 * Devuelve null si la hoja maneja cantidades o si el registro no trae un CU_VC compuesto válido,
 * garantizando que nunca se omitan filas legítimas.
 */
export function getAppendCuVcDedupKey(
  mutation: Pick<OfflineMutation, 'values' | 'entityKey' | 'keyValue' | 'entityKeyCol' | 'keyColumn'>,
  headers: string[]
): string | null {
  if (!headers || headers.length === 0) return null;
  if (headersHaveQuantityColumn(headers)) return null;

  const cuColIdx = headers.findIndex((h) => CU_COL_REGEX.test(h.trim()));
  const lotColIdx = headers.findIndex((h) => LOT_COL_REGEX.test(h.trim()));

  let rawCu: unknown = '';
  let rawLot: unknown = '';

  if (Array.isArray(mutation.values)) {
    if (cuColIdx >= 0) rawCu = mutation.values[cuColIdx];
    if (lotColIdx >= 0) rawLot = mutation.values[lotColIdx];
  } else if (mutation.values && typeof mutation.values === 'object') {
    const obj = mutation.values as Record<string, unknown>;
    rawCu = (cuColIdx >= 0 ? obj[headers[cuColIdx]] : undefined) ?? obj.CU_VC ?? obj.cu_vc ?? obj.CU;
    rawLot = (lotColIdx >= 0 ? obj[headers[lotColIdx]] : undefined) ?? obj.LOTE ?? obj.lote;
  }

  let cuVc = normalizeCuVc(rawCu);
  if (!cuVc) {
    const keyCol = mutation.entityKeyCol || mutation.keyColumn || '';
    if (keyCol && CU_COL_REGEX.test(keyCol.trim())) {
      cuVc = normalizeCuVc(mutation.entityKey || mutation.keyValue);
    }
  }
  if (!cuVc) return null;

  const lot = String(rawLot ?? '').trim().toUpperCase();
  return lot ? `${cuVc}::${lot}` : cuVc;
}

/**
 * Construye un índice Set O(1) de claves CU_VC (o CU_VC::LOTE) existentes en una hoja.
 */
export function buildSheetCuVcKeySet(rows: unknown[][], headers: string[]): Set<string> {
  const keys = new Set<string>();
  if (!rows || rows.length <= 1 || !headers || headers.length === 0) return keys;
  if (headersHaveQuantityColumn(headers)) return keys;

  const cuColIdx = headers.findIndex((h) => CU_COL_REGEX.test(h.trim()));
  if (cuColIdx < 0) return keys;
  const lotColIdx = headers.findIndex((h) => LOT_COL_REGEX.test(h.trim()));

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    const cuVc = normalizeCuVc(row[cuColIdx]);
    if (!cuVc) continue;
    const lot = lotColIdx >= 0 ? String(row[lotColIdx] ?? '').trim().toUpperCase() : '';
    keys.add(lot ? `${cuVc}::${lot}` : cuVc);
  }
  return keys;
}
