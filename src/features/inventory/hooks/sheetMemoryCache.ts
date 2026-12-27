import type { SheetMatrix } from '../../../lib/sheets';
import type { InventoryItem, SpreadsheetMetadata } from '../../../types';

/**
 * Caché en memoria de sesión compartida entre carga (`useInventoryData`) y
 * mutaciones (`useInventoryMutations`, `useInventoryIngestion`, `useInventoryBulkActions`).
 *
 * Mantener un único registro evita el problema clásico de editar una fila en
 * `Catálogo` o `Políticas`, cambiar de pestaña y ver datos viejos durante 60 s.
 */
export interface MemorySheetEntry {
  rows: SheetMatrix;
  ts: number;
}

export interface SessionMetaEntry {
  meta: SpreadsheetMetadata;
  titles: string[];
  at: number;
}

const memorySheetCache = new Map<string, MemorySheetEntry>();
export const prefetchInflight = new Set<string>();
let sessionMetaCache: SessionMetaEntry | null = null;
let cacheBackendId: string | null = null;

export const SESSION_META_TTL_MS = 5 * 60_000;
export const RELATIONAL_FRESH_MS = 60_000;

/**
 * Las cachés se indexan por título de hoja, que NO identifica un backend: dos
 * planillas pueden tener la misma pestaña. Al cambiar la URL del script (u otro
 * destino), se descartan para no reutilizar metadata ni filas de la hoja anterior.
 */
export function ensureCacheForBackend(backendId: string): void {
  if (cacheBackendId === backendId) return;
  cacheBackendId = backendId;
  memorySheetCache.clear();
  sessionMetaCache = null;
}

export function getMemoryCachedSheet(sheetTitle: string): MemorySheetEntry | undefined {
  return memorySheetCache.get(sheetTitle);
}

export function setMemoryCachedSheet(sheetTitle: string, rows: SheetMatrix, ts: number = Date.now()): void {
  if (!sheetTitle) return;
  memorySheetCache.set(sheetTitle, { rows, ts });
}

export function invalidateMemoryCachedSheet(sheetTitle?: string): void {
  if (!sheetTitle) {
    memorySheetCache.clear();
    return;
  }
  memorySheetCache.delete(sheetTitle);
}

/**
 * Actualiza la caché en memoria a partir del arreglo de ítems ya mutado en React
 * y devuelve la matriz lista para persistir en IndexedDB (evitando duplicar el mapeo).
 */
export function buildSheetMatrixFromItems(headers: string[], items: InventoryItem[]): SheetMatrix {
  return [
    headers,
    ...items.map(it => headers.map(h => (it[h] !== undefined && it[h] !== null ? String(it[h]) : '')))
  ];
}

export function syncMemoryCacheFromItems(
  sheetTitle: string | undefined,
  headers: string[],
  items: InventoryItem[]
): SheetMatrix {
  const matrix = buildSheetMatrixFromItems(headers, items);
  if (sheetTitle) {
    memorySheetCache.set(sheetTitle, { rows: matrix, ts: Date.now() });
  }
  return matrix;
}

export function isRelationalSheetFresh(sheetTitle?: string): boolean {
  const entry = sheetTitle ? memorySheetCache.get(sheetTitle) : undefined;
  return Boolean(entry && Date.now() - entry.ts < RELATIONAL_FRESH_MS);
}

export function getSessionMeta(): SessionMetaEntry | null {
  return sessionMetaCache;
}

export function setSessionMeta(entry: SessionMetaEntry): void {
  sessionMetaCache = entry;
}

export function clearSessionMeta(): void {
  sessionMetaCache = null;
}
