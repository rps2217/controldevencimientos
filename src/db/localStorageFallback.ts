/**
 * Espejo y respaldo local en `localStorage` para `IndexedDbService`.
 *
 * Centraliza el acceso seguro vía `appStorage` y mantiene cachés en memoria
 * para la cola offline y la bitácora de auditoría, evitando deserializaciones
 * JSON repetidas en cada mutación cuando IndexedDB no está disponible
 * (p. ej. modo privado o entornos Node/jsdom).
 */
import {
  STORAGE_KEYS,
  sheetCacheKey,
  readStorage,
  getRawStorageItem,
  writeRawStorage,
  writeJsonStorage,
  removeStorageItem,
  objectArraySchema,
  cachedSheetSchema,
  type CachedSheetFallback,
} from '../utils/appStorage';
import type { SheetRow } from '../lib/sheets';
import type { OfflineMutation, AuditLogEntry } from './indexedDbService';

let cachedLsQueue: OfflineMutation[] | null = null;
let cachedLsAudit: AuditLogEntry[] | null = null;

export function getCachedSheetFallback(
  sheetTitle: string
): { rows: SheetRow[]; timestamp: string } | null {
  const cached = readStorage<CachedSheetFallback | null>(
    sheetCacheKey(sheetTitle),
    cachedSheetSchema.nullable(),
    null
  );
  if (!cached) return null;
  return {
    rows: cached.rows as SheetRow[],
    timestamp: cached.timestamp || new Date().toISOString(),
  };
}

export function clearCachedSheetFallback(sheetTitle: string): void {
  removeStorageItem(sheetCacheKey(sheetTitle));
}

export function getFallbackQueue(): OfflineMutation[] {
  if (!cachedLsQueue) {
    cachedLsQueue = readStorage<OfflineMutation[]>(
      STORAGE_KEYS.OFFLINE_QUEUE,
      objectArraySchema,
      []
    );
  }
  return cachedLsQueue;
}

export function persistFallbackQueue(entries: OfflineMutation[]): void {
  cachedLsQueue = entries;
  writeJsonStorage(STORAGE_KEYS.OFFLINE_QUEUE, entries);
}

export function clearFallbackQueue(): void {
  cachedLsQueue = [];
  removeStorageItem(STORAGE_KEYS.OFFLINE_QUEUE);
}

export function getFallbackAuditLog(): AuditLogEntry[] {
  if (!cachedLsAudit) {
    cachedLsAudit = readStorage<AuditLogEntry[]>(
      STORAGE_KEYS.AUDIT_LOG,
      objectArraySchema,
      []
    );
  }
  return cachedLsAudit;
}

export function persistFallbackAuditLog(entries: AuditLogEntry[]): void {
  cachedLsAudit = entries;
  writeJsonStorage(STORAGE_KEYS.AUDIT_LOG, entries);
}

export function clearFallbackAuditLog(): void {
  cachedLsAudit = [];
  removeStorageItem(STORAGE_KEYS.AUDIT_LOG);
}

export function readFallbackSetting<T>(key: string, defaultValue: T): T {
  const ls = getRawStorageItem(key);
  if (ls === null) return defaultValue;
  try {
    return JSON.parse(ls) as T;
  } catch {
    return defaultValue;
  }
}

export function readFallbackSettingLoose<T>(key: string, defaultValue: T): T {
  const ls = getRawStorageItem(key);
  if (ls === null) return defaultValue;
  try {
    return JSON.parse(ls) as T;
  } catch {
    return ls as unknown as T;
  }
}

export function writeFallbackSetting<T>(key: string, value: T): void {
  writeRawStorage(key, typeof value === 'string' ? value : JSON.stringify(value));
}
