import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { indexedDbService, OfflineMutation, AuditLogEntry, MutationValues } from '../db/indexedDbService';
import { appendRow, updateRow, deleteRow, getSheetData, pingGoogleSheets } from '../lib/sheets';
import type { SheetMatrix } from '../lib/sheets';
import { matchRowIndexByIdentity, buildRowIdentityIndex } from '../utils/entityIdentityResolver';
import { findColumnBySemantic } from '../utils/columnAliases';
import { backendMirrorService } from '../services/backendMirrorService';
import { planMirrorDispatch, clampMirrorIntervalSec } from '../utils/mirrorSyncPolicy';
import { getErrorMessage } from '../utils/pureCalculations';
import {
  isFailedMutation,
  sortQueueFifo,
  getAppendCuVcDedupKey,
  buildSheetCuVcKeySet,
  headersHaveQuantityColumn,
} from '../utils/offlineQueueUtils';
import type { SheetConfig } from '../types';

import { STORAGE_KEYS, getRawStorageItem, readStorage, sheetConfigShapeSchema } from '../utils/appStorage';
export type ConnectionHealthStatus = 'connected' | 'syncing' | 'offline' | 'unconfigured' | 'error';

function getMutationDescription(mutation: {
  type: 'append' | 'update' | 'delete';
  sheetTitle: string;
  rowIndex?: number;
  keyValue?: string;
  entityKey?: string;
  values?: MutationValues;
}): string {
  const target = mutation.keyValue || mutation.entityKey || (mutation.rowIndex ? `Fila #${mutation.rowIndex}` : '');

  if (mutation.type === 'append') {
    if (mutation.values) {
      if (Array.isArray(mutation.values)) {
        const skuVal = mutation.values[0] || mutation.values[1] || '';
        const descVal = mutation.values[2] || mutation.values[3] || '';
        const preview = [skuVal, descVal].filter(Boolean).join(' - ');
        return `Nuevo registro creado: ${preview || 'Sin datos'} en ${mutation.sheetTitle}`;
      } else if (typeof mutation.values === 'object') {
        const sku = mutation.values.sku || mutation.values.SKU || mutation.values.id || '';
        const desc = mutation.values.descripcion || mutation.values.DESCRIPCION || '';
        const preview = [sku, desc].filter(Boolean).join(' - ');
        return `Nuevo registro creado: ${preview || 'Item'} en ${mutation.sheetTitle}`;
      }
    }
    return `Nuevo registro creado en ${mutation.sheetTitle}`;
  }

  if (mutation.type === 'update') {
    return `Actualizado: ${target || 'Registro'} en ${mutation.sheetTitle}`;
  }

  if (mutation.type === 'delete') {
    return `Eliminado: ${target || 'Registro'} en ${mutation.sheetTitle}`;
  }

  return `Operación en ${mutation.sheetTitle}`;
}

export function useOfflineSync(onSyncSuccess?: (successCount?: number) => Promise<void>) {
  const [offlineQueue, setOfflineQueue] = useState<OfflineMutation[]>([]);
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);
  const [isOffline, setIsOffline] = useState<boolean>(!navigator.onLine);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastCachedAt, setLastCachedAt] = useState<string | null>(null);

  // Telemetría y Salud de Conexión en Tiempo Real
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionHealthStatus>(
    !navigator.onLine ? 'offline' : 'connected'
  );
  const [healthErrorMessage, setHealthErrorMessage] = useState<string | null>(null);

  const isSyncingRef = useRef<boolean>(false);
  isSyncingRef.current = isSyncing;
  const pendingResyncRef = useRef<boolean>(false);
  const mirrorPlanCacheRef = useRef<{
    raw: string | null;
    plan: { config: NonNullable<SheetConfig['backendMirror']>; plan: ReturnType<typeof planMirrorDispatch> } | null;
  }>({ raw: null, plan: null });

  const onSyncSuccessRef = useRef(onSyncSuccess);
  useEffect(() => {
    onSyncSuccessRef.current = onSyncSuccess;
  }, [onSyncSuccess]);

  // Refresh audit log from IndexedDB
  const refreshAuditLog = useCallback(async () => {
    try {
      const logs = await indexedDbService.getAuditLog(100);
      setAuditLog(logs);
      return logs;
    } catch (e) {
      console.warn('Error refreshing audit log:', e);
      return [];
    }
  }, []);

  // Helper para agregar entradas personalizadas al registro de auditoría
  const addAuditEntry = useCallback(
    async (entry: {
      action: AuditLogEntry['action'];
      sheetTitle: string;
      description: string;
      status?: AuditLogEntry['status'];
      entityKey?: string;
      details?: Record<string, unknown>;
      errorMessage?: string;
    }) => {
      const created = await indexedDbService.addAuditLogEntry(entry);
      await refreshAuditLog();
      return created;
    },
    [refreshAuditLog]
  );

  // Limpiar todo el historial de auditoría
  const clearAuditLog = useCallback(async () => {
    await indexedDbService.clearAuditLog();
    setAuditLog([]);
  }, []);

  // Refresh offline queue from IndexedDB
  const refreshQueue = useCallback(async () => {
    try {
      const queue = await indexedDbService.getOfflineQueue();
      // Ensure strict FIFO ordering by creation date
      const sorted = sortQueueFifo(queue);
      setOfflineQueue(sorted);
      return sorted;
    } catch (e) {
      console.warn('Error refreshing offline queue:', e);
      return [];
    }
  }, []);

  // Test de latencia y ping hacia Google Apps Script
  const testConnectionHealth = useCallback(async (): Promise<{
    success: boolean;
    latencyMs: number;
    status: ConnectionHealthStatus;
    error?: string;
  }> => {
    if (!navigator.onLine) {
      setIsOffline(true);
      setConnectionStatus('offline');
      setLatencyMs(null);
      setHealthErrorMessage('Sin conexión a Internet en el navegador');
      return { success: false, latencyMs: 0, status: 'offline', error: 'Sin conexión a Internet' };
    }

    try {
      const res = await pingGoogleSheets();

      if (!res.urlConfigured) {
        setConnectionStatus('unconfigured');
        setLatencyMs(null);
        setHealthErrorMessage('URL de Google Apps Script no configurada');
        return { success: false, latencyMs: 0, status: 'unconfigured', error: 'URL no configurada' };
      }

      if (res.success) {
        setConnectionStatus('connected');
        setLatencyMs(res.latencyMs);
        setHealthErrorMessage(null);
        setIsOffline(false);
        return { success: true, latencyMs: res.latencyMs, status: 'connected' };
      } else {
        setConnectionStatus('error');
        setLatencyMs(res.latencyMs || null);
        setHealthErrorMessage(res.error || 'Error de respuesta en Apps Script');
        return { success: false, latencyMs: res.latencyMs, status: 'error', error: res.error };
      }
    } catch (err: unknown) {
      setConnectionStatus('error');
      setLatencyMs(null);
      setHealthErrorMessage(getErrorMessage(err) || 'Fallo de conexión');
      return { success: false, latencyMs: 0, status: 'error', error: getErrorMessage(err) };
    }
  }, []);

  /** Config y plan de despacho vigentes, o `null` si el espejo está apagado. */
  const readMirrorPlan = useCallback(() => {
    try {
      const raw = getRawStorageItem(STORAGE_KEYS.SHEET_CONFIG);
      if (raw === mirrorPlanCacheRef.current.raw) {
        return mirrorPlanCacheRef.current.plan;
      }
      const parsed = raw ? readStorage<SheetConfig>(STORAGE_KEYS.SHEET_CONFIG, sheetConfigShapeSchema, {}) : null;
      const config = parsed?.backendMirror;
      const result = config?.enabled ? { config, plan: planMirrorDispatch(config.syncMode) } : null;
      mirrorPlanCacheRef.current = { raw, plan: result };
      return result;
    } catch {
      return null;
    }
  }, []);

  /**
   * Replica al espejo y, si falla, lo encola para reintento (delegado al
   * servicio: así el panel y el hook comparten una sola ruta).
   *
   * El defecto anterior era doble: el modo no se leía, y el `.catch()` del
   * fire-and-forget nunca se disparaba porque `mirrorMutation` no lanza, sino que
   * devuelve `{ success: false }`. Un espejo caído quedaba divergiendo en
   * silencio.
   */
  const mirrorWithRetry = useCallback(async (
    config: NonNullable<SheetConfig['backendMirror']>,
    mutation: OfflineMutation
  ) => {
    const res = await backendMirrorService.replicate(config, mutation);
    if (!res.success) {
      console.warn('[OfflineSync] No se pudo replicar al espejo; queda en el buzón de reintento:', res.error);
    }
  }, []);

  /** Drena el buzón del espejo respetando el backoff de cada pendiente. */
  const drainMirrorRetries = useCallback(async () => {
    const vigente = readMirrorPlan();
    if (!vigente) return;
    await backendMirrorService.drainRetries(vigente.config);
  }, [readMirrorPlan]);

  // Enqueue a mutation to IndexedDB, state, and Audit Log (non-blocking audit write & state update)
  const enqueueMutation = useCallback(
    async (mutation: {
      id?: string;
      type: 'append' | 'update' | 'delete';
      sheetTitle: string;
      sheetId?: number;
      rowIndex?: number;
      entityKey?: string;
      entityKeyCol?: string;
      keyValue?: string;
      keyColumn?: string;
      headers?: string[];
      values?: MutationValues;
    }) => {
      const created = await indexedDbService.enqueueMutation(mutation);

      // Actualizar estado React inmediatamente sin re-leer todo IndexedDB
      setOfflineQueue(prev =>
        sortQueueFifo([...prev.filter(m => m.id !== created.id), created])
      );

      // Auditoría en segundo plano para no bloquear el hilo de captura móvil
      const desc = getMutationDescription(mutation);
      void indexedDbService
        .addAuditLogEntry({
          action: mutation.type,
          sheetTitle: mutation.sheetTitle,
          entityKey: mutation.keyValue || mutation.entityKey,
          description: desc,
          status: 'pending',
          mutationId: created.id,
          details: {
            type: mutation.type,
            rowIndex: mutation.rowIndex,
            keyValue: mutation.keyValue,
            values: mutation.values
          }
        })
        .then(() => refreshAuditLog())
        .catch(() => {});

      // Despacho al espejo según el modo configurado.
      const vigente = readMirrorPlan();
      if (vigente?.plan.mirror) {
        if (vigente.plan.awaitBeforeSheets) {
          // mirror_first: se espera el espejo.
          await mirrorWithRetry(vigente.config, created);
        } else {
          // dual_write: en paralelo, sin bloquear la operación del operario.
          void mirrorWithRetry(vigente.config, created);
        }
      }

      return created;
    },
    [refreshAuditLog, readMirrorPlan, mirrorWithRetry]
  );

  // Synchronize the queue of mutations with Google Sheets in FIFO order
  const syncQueue = useCallback(async (targetMutationId?: string) => {
    if (isSyncingRef.current) {
      if (!targetMutationId) {
        pendingResyncRef.current = true;
      }
      return { success: false, count: 0, errors: ['Sincronización en curso'] };
    }

    let currentQueue = await indexedDbService.getOfflineQueue();
    if (currentQueue.length === 0) {
      return { success: true, count: 0, errors: [] };
    }

    if (targetMutationId) {
      currentQueue = currentQueue.filter(m => m.id === targetMutationId);
      if (currentQueue.length === 0) {
        return { success: true, count: 0, errors: [] };
      }
    }

    // Sort strictly FIFO
    currentQueue = sortQueueFifo(currentQueue);

    setIsSyncing(true);
    setConnectionStatus('syncing');
    let successCount = 0;
    const errors: string[] = [];
    const freshSheetsCache = new Map<string, SheetMatrix>();
    const freshIndexesCache = new Map<string, Map<string, number>>();
    const freshCuVcSetsCache = new Map<string, Set<string>>();
    const processedIds = new Set<string>();

    try {
      let keepDraining = true;
      while (keepDraining) {
        keepDraining = false;
        pendingResyncRef.current = false;

        for (const mutation of currentQueue) {
          if (processedIds.has(mutation.id)) continue;
          // Skip mutations that have failed more than 4 times unless explicitly retried individually
          if (!targetMutationId && mutation.attempts && mutation.attempts >= 5 && mutation.status === 'failed') {
            continue;
          }
          processedIds.add(mutation.id);

          try {
            await indexedDbService.updateMutationStatus(mutation.id, 'syncing');
            await indexedDbService.updateAuditLogStatus(mutation.id, 'syncing');

            if (mutation.type === 'append') {
              // Red de seguridad: evitar duplicar CU_VC en hojas sin columna de cantidad (ej. VENCIMIENTOS)
              let dedupKey: string | null = null;
              let dedupSet: Set<string> | undefined;
              const mutationHeaders = mutation.headers && mutation.headers.length > 0 ? mutation.headers : [];
              const mayHaveCuVcDedup =
                mutationHeaders.length === 0 || !headersHaveQuantityColumn(mutationHeaders);

              if (mayHaveCuVcDedup) {
                try {
                  let currentRows = freshSheetsCache.get(mutation.sheetTitle);
                  if (!currentRows) {
                    currentRows = await getSheetData(mutation.sheetTitle, true);
                    if (currentRows && currentRows.length > 0) {
                      freshSheetsCache.set(mutation.sheetTitle, currentRows);
                      const sheetHeaders = (currentRows[0] || []).map(String);
                      freshIndexesCache.set(
                        mutation.sheetTitle,
                        buildRowIdentityIndex(currentRows, sheetHeaders)
                      );
                    }
                  }

                  if (currentRows && currentRows.length > 0) {
                    const effectiveHeaders =
                      mutationHeaders.length > 0 ? mutationHeaders : (currentRows[0] || []).map(String);
                    dedupKey = getAppendCuVcDedupKey(mutation, effectiveHeaders);
                    if (dedupKey) {
                      dedupSet = freshCuVcSetsCache.get(mutation.sheetTitle);
                      if (!dedupSet) {
                        dedupSet = buildSheetCuVcKeySet(currentRows, effectiveHeaders);
                        freshCuVcSetsCache.set(mutation.sheetTitle, dedupSet);
                      }
                    }
                  }
                } catch (e) {
                  // Fail-open: si no se pudo verificar la hoja, proceder con el append (protegido por clientMutationId)
                  console.warn('[OfflineSync] No se pudo verificar duplicado CU_VC antes de subir:', e);
                }
              }

              if (dedupKey && dedupSet?.has(dedupKey)) {
                console.info(
                  `[OfflineSync] Append omitido: CU_VC "${dedupKey}" ya existe en "${mutation.sheetTitle}".`
                );
              } else {
                await appendRow(
                  mutation.sheetTitle,
                  Array.isArray(mutation.values) ? mutation.values : [],
                  {
                    entityKey: mutation.entityKey || mutation.keyValue,
                    entityKeyCol: mutation.entityKeyCol || mutation.keyColumn,
                    clientMutationId: mutation.id,
                  }
                );
                // Registrar inmediatamente la clave para frenar duplicados seguidos en la misma tanda
                if (dedupKey && dedupSet) {
                  dedupSet.add(dedupKey);
                }
                // Invalidate cached sheet so subsequent FIFO updates/deletes locate the newly appended row
                freshSheetsCache.delete(mutation.sheetTitle);
                freshIndexesCache.delete(mutation.sheetTitle);
              }
            } else if (mutation.type === 'update') {
            let targetRowIndex: number | null = (typeof mutation.rowIndex === 'number' && !isNaN(mutation.rowIndex) && mutation.rowIndex > 1) 
              ? Math.floor(mutation.rowIndex) 
              : null;

            // Re-resolve rowIndex by entity key if available to prevent corrupting shifted rows or fixing null indexes
            const entityKey = mutation.keyValue || mutation.entityKey;
            try {
              let currentRows = freshSheetsCache.get(mutation.sheetTitle);
              let currentIndex = freshIndexesCache.get(mutation.sheetTitle);

              if (!currentRows) {
                currentRows = await getSheetData(mutation.sheetTitle, true);
                if (currentRows && currentRows.length > 0) {
                  freshSheetsCache.set(mutation.sheetTitle, currentRows);
                  const effectiveHeaders = (mutation.headers && mutation.headers.length > 0) 
                    ? mutation.headers 
                    : (currentRows[0] || []).map(String);
                  currentIndex = buildRowIdentityIndex(currentRows, effectiveHeaders);
                  freshIndexesCache.set(mutation.sheetTitle, currentIndex);
                }
              }

              if (currentRows && currentRows.length > 0) {
                const effectiveHeaders = (mutation.headers && mutation.headers.length > 0) 
                  ? mutation.headers 
                  : (currentRows[0] || []).map(String);

                // If no direct entityKey was stored, try to extract it from the values array or object
                let searchKey = entityKey;
                if (!searchKey && mutation.values) {
                  if (Array.isArray(mutation.values)) {
                    // Check if any column is SKU or CU_VC
                    const skuCol = findColumnBySemantic(effectiveHeaders, 'sku');
                    const cuCol = effectiveHeaders.find(h => /^cu(_|\s)?(vc|calculado)?$/i.test(h.trim()));
                    if (cuCol) {
                      const cIdx = effectiveHeaders.indexOf(cuCol);
                      if (cIdx >= 0 && mutation.values[cIdx]) searchKey = String(mutation.values[cIdx]).trim();
                    } else if (skuCol) {
                      const sIdx = effectiveHeaders.indexOf(skuCol);
                      if (sIdx >= 0 && mutation.values[sIdx]) searchKey = String(mutation.values[sIdx]).trim();
                    }
                  } else if (typeof mutation.values === 'object') {
                    const cuVal = mutation.values.CU_VC || mutation.values.cu_vc || mutation.values.CU;
                    const skuVal = mutation.values.SKU || mutation.values.sku || mutation.values.id;
                    if (cuVal) searchKey = String(cuVal).trim();
                    else if (skuVal) searchKey = String(skuVal).trim();
                  }
                }

                if (searchKey) {
                  const resolvedRowIndex = matchRowIndexByIdentity(
                    {
                      keyColumn: mutation.keyColumn || mutation.entityKeyCol || null,
                      keyValue: searchKey,
                      isSynthetic: false,
                      rowIndex: targetRowIndex || 0
                    },
                    currentRows,
                    effectiveHeaders,
                    currentIndex
                  );
                  if (resolvedRowIndex && resolvedRowIndex > 1) {
                    targetRowIndex = resolvedRowIndex;
                  }
                }
              }
            } catch (e) {
              console.warn('[OfflineSync] Could not re-resolve rowIndex by key, fallback to available rowIndex:', e);
            }

            if (targetRowIndex && targetRowIndex > 1) {
              await updateRow(mutation.sheetTitle, targetRowIndex, Array.isArray(mutation.values) ? mutation.values : [], {
                entityKey: entityKey,
                keyValue: entityKey,
                entityKeyCol: mutation.keyColumn || mutation.entityKeyCol,
              });
              // Invalidate cached sheet so next mutation fetches updated state
              freshSheetsCache.delete(mutation.sheetTitle);
              freshIndexesCache.delete(mutation.sheetTitle);
              freshCuVcSetsCache.delete(mutation.sheetTitle);
            } else {
              // Fallback: If row could not be found to update, append it so data is never lost
              console.warn(`[OfflineSync] Row index could not be located for update in "${mutation.sheetTitle}". Appending instead to preserve data.`);
              await appendRow(
                mutation.sheetTitle,
                Array.isArray(mutation.values) ? mutation.values : [],
                {
                  entityKey: entityKey,
                  entityKeyCol: mutation.keyColumn || mutation.entityKeyCol,
                  clientMutationId: mutation.id,
                }
              );
              freshSheetsCache.delete(mutation.sheetTitle);
              freshIndexesCache.delete(mutation.sheetTitle);
              freshCuVcSetsCache.delete(mutation.sheetTitle);
            }
          } else if (mutation.type === 'delete') {
            let targetRowIndex: number | null = (typeof mutation.rowIndex === 'number' && !isNaN(mutation.rowIndex) && mutation.rowIndex > 1) 
              ? Math.floor(mutation.rowIndex) 
              : null;

            // Re-resolve rowIndex by entity key if available
            const entityKey = mutation.keyValue || mutation.entityKey;
            if (entityKey) {
              try {
                let currentRows = freshSheetsCache.get(mutation.sheetTitle);
                let currentIndex = freshIndexesCache.get(mutation.sheetTitle);

                if (!currentRows) {
                  currentRows = await getSheetData(mutation.sheetTitle, true);
                  if (currentRows && currentRows.length > 0) {
                    freshSheetsCache.set(mutation.sheetTitle, currentRows);
                    const effectiveHeaders = (mutation.headers && mutation.headers.length > 0) 
                      ? mutation.headers 
                      : (currentRows[0] || []).map(String);
                    currentIndex = buildRowIdentityIndex(currentRows, effectiveHeaders);
                    freshIndexesCache.set(mutation.sheetTitle, currentIndex);
                  }
                }

                if (currentRows && currentRows.length > 0) {
                  const effectiveHeaders = (mutation.headers && mutation.headers.length > 0) 
                    ? mutation.headers 
                    : (currentRows[0] || []).map(String);

                  const resolvedRowIndex = matchRowIndexByIdentity(
                    {
                      keyColumn: mutation.keyColumn || mutation.entityKeyCol || null,
                      keyValue: entityKey,
                      isSynthetic: false,
                      rowIndex: targetRowIndex || 0
                    },
                    currentRows,
                    effectiveHeaders,
                    currentIndex
                  );
                  if (resolvedRowIndex && resolvedRowIndex > 1) {
                    targetRowIndex = resolvedRowIndex;
                  }
                }
              } catch (e) {
                console.warn('[OfflineSync] Could not re-resolve rowIndex by key for deletion:', e);
              }
            }

            if (targetRowIndex && targetRowIndex > 1) {
              await deleteRow(mutation.sheetId || 0, targetRowIndex, mutation.sheetTitle, {
                entityKey: mutation.keyValue || mutation.entityKey,
                keyValue: mutation.keyValue || mutation.entityKey,
                entityKeyCol: mutation.keyColumn || mutation.entityKeyCol,
              });
              // Invalidate cached sheet
              freshSheetsCache.delete(mutation.sheetTitle);
              freshIndexesCache.delete(mutation.sheetTitle);
              freshCuVcSetsCache.delete(mutation.sheetTitle);
            } else {
              console.warn(`[OfflineSync] Row for deletion not found in "${mutation.sheetTitle}", skipping.`);
            }
          }

          // Remove from IndexedDB on success and mark audit as synced
          await indexedDbService.removeMutation(mutation.id);
          await indexedDbService.updateAuditLogStatus(mutation.id, 'synced');
          successCount++;
        } catch (err: unknown) {
          console.error(`[OfflineSync] Error procesando mutación ${mutation.id} (${mutation.type}):`, err);
          errors.push(getErrorMessage(err) || 'Error de sincronización');
          await indexedDbService.updateMutationStatus(mutation.id, 'failed', getErrorMessage(err) || 'Error en red');
          await indexedDbService.updateAuditLogStatus(mutation.id, 'failed', getErrorMessage(err) || 'Fallo de red');
        }
        }

        if (!targetMutationId && navigator.onLine) {
          const latestQueue = sortQueueFifo(await indexedDbService.getOfflineQueue());
          const newlyPending = latestQueue.filter(
            m => !processedIds.has(m.id) && m.status === 'pending'
          );
          if (pendingResyncRef.current || newlyPending.length > 0) {
            currentQueue = latestQueue;
            keepDraining = newlyPending.length > 0;
          }
        }
      }

      // Refresh state after sync attempt
      await refreshQueue();
      await refreshAuditLog();
      setIsOffline(!navigator.onLine);
      setConnectionStatus(!navigator.onLine ? 'offline' : (errors.length === 0 ? 'connected' : 'error'));

      if (successCount > 0 && onSyncSuccessRef.current) {
        await onSyncSuccessRef.current(successCount);
      }

      return {
        success: errors.length === 0,
        count: successCount,
        errors
      };
    } finally {
      setIsSyncing(false);
    }
  }, [refreshQueue, refreshAuditLog]);

  // Remove an individual mutation from the queue (optimistic React state update)
  const removeMutation = useCallback(async (id: string) => {
    await indexedDbService.removeMutation(id);
    setOfflineQueue(prev => prev.filter(m => m.id !== id));
    void refreshAuditLog();
  }, [refreshAuditLog]);

  // Discard an individual mutation with audit log tracking (AppSheet-like but with full audit and data copy)
  const discardMutation = useCallback(async (id: string, reason?: string) => {
    const res = await indexedDbService.discardMutation(id, reason);
    await refreshQueue();
    await refreshAuditLog();
    return res;
  }, [refreshQueue, refreshAuditLog]);

  // Discard all failed / conflict mutations at once
  const discardAllFailedMutations = useCallback(async () => {
    const count = await indexedDbService.discardAllFailedMutations();
    await refreshQueue();
    await refreshAuditLog();
    return count;
  }, [refreshQueue, refreshAuditLog]);

  // Retry an individual failed mutation (resets attempts and retries sync)
  const retryMutation = useCallback(async (id: string) => {
    await indexedDbService.resetMutationForRetry(id);
    await refreshQueue();
    await refreshAuditLog();
    return await syncQueue(id);
  }, [refreshQueue, refreshAuditLog, syncQueue]);

  // Retry all failed mutations
  const retryAllFailedMutations = useCallback(async () => {
    const queue = await indexedDbService.getOfflineQueue();
    const failedList = queue.filter(isFailedMutation);
    for (const m of failedList) {
      await indexedDbService.resetMutationForRetry(m.id);
    }
    await refreshQueue();
    await refreshAuditLog();
    return await syncQueue();
  }, [refreshQueue, refreshAuditLog, syncQueue]);

  // Convert an update mutation into an append (Save as New)
  const forkMutationAsAppend = useCallback(async (id: string) => {
    const res = await indexedDbService.forkMutationAsAppend(id);
    await refreshQueue();
    await refreshAuditLog();
    if (res && navigator.onLine) {
      syncQueue(res.id);
    }
    return res;
  }, [refreshQueue, refreshAuditLog, syncQueue]);

  const failedMutations = useMemo(() => {
    return offlineQueue.filter(isFailedMutation);
  }, [offlineQueue]);

  // Clear all pending mutations in the queue
  const clearQueue = useCallback(async () => {
    await indexedDbService.clearOfflineQueue();
    setOfflineQueue([]);
  }, []);

  const syncQueueRef = useRef(syncQueue);
  syncQueueRef.current = syncQueue;

  const testConnectionHealthRef = useRef(testConnectionHealth);
  testConnectionHealthRef.current = testConnectionHealth;

  // Initial load and event listeners for network changes
  useEffect(() => {
    refreshQueue();
    refreshAuditLog();

    // Initial ping
    testConnectionHealthRef.current();

    const handleOnline = () => {
      setIsOffline(false);
      testConnectionHealthRef.current();
      // Auto-trigger reconciliation on internet restoration if queue has items
      indexedDbService.getOfflineQueue().then((q) => {
        if (q.length > 0 && !isSyncingRef.current) {
          console.warn('[OfflineSync] Conexión restablecida. Auto-sincronizando cola offline...');
          syncQueueRef.current();
        }
      });
    };

    const handleOffline = () => {
      setIsOffline(true);
      setConnectionStatus('offline');
      setLatencyMs(null);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Periodic check every 60s for health and queue sync
    const intervalId = setInterval(() => {
      if (navigator.onLine && !isSyncingRef.current) {
        testConnectionHealthRef.current();
        indexedDbService.getOfflineQueue().then((q) => {
          if (q.some(m => m.status === 'pending')) {
            syncQueueRef.current();
          }
        });
      }
    }, 60000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(intervalId);
    };
  }, [refreshQueue, refreshAuditLog]);

  const drainMirrorRetriesRef = useRef(drainMirrorRetries);
  drainMirrorRetriesRef.current = drainMirrorRetries;

  /**
   * Drenado periódico del buzón del espejo. Se usa `autoSyncIntervalSec`, que
   * hasta ahora se guardaba en la configuración y no leía nadie. Corre en su
   * propio temporizador a propósito: el de salud (60 s fijos) regula la conexión
   * con Apps Script, no el espejo, y mezclarlos ataría dos ritmos distintos.
   */
  useEffect(() => {
    const intervalo = clampMirrorIntervalSec(readMirrorPlan()?.config.autoSyncIntervalSec);
    const id = setInterval(() => {
      if (navigator.onLine) drainMirrorRetriesRef.current();
    }, intervalo * 1000);
    return () => clearInterval(id);
  }, [readMirrorPlan]);

  return {
    offlineQueue,
    auditLog,
    isOffline,
    setIsOffline,
    isSyncing,
    setIsSyncing,
    lastCachedAt,
    setLastCachedAt,
    latencyMs,
    connectionStatus,
    healthErrorMessage,
    testConnectionHealth,
    enqueueMutation,
    syncQueue,
    removeMutation,
    discardMutation,
    discardAllFailedMutations,
    retryMutation,
    retryAllFailedMutations,
    forkMutationAsAppend,
    failedMutations,
    failedCount: failedMutations.length,
    clearQueue,
    refreshQueue,
    refreshAuditLog,
    addAuditEntry,
    clearAuditLog
  };
}
