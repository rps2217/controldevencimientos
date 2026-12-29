import { useState, useCallback, useRef, startTransition } from 'react';
import { InventoryItem, SheetConfig, SheetRecord, EventCategory } from '../../../types';
import { appendRow, updateRow, deleteRow, clearSheetsCache } from '../../../lib/sheets';
import { rowToObject, getErrorMessage, parseLocaleNumber } from '../../../utils/pureCalculations';
import { EVENT_CATEGORIES } from '../../../utils/dateCalculations';
import { findColumnBySemantic } from '../../../utils/columnAliases';
import { resolveItemIdentity } from '../../../utils/entityIdentityResolver';
import { findExistingItemByCuVc } from '../../../utils/cuVcConsolidator';
import { indexedDbService } from '../../../db/indexedDbService';
import { isDemoMode } from '../../../utils/appStorage';
import { saveStoredDemoItems } from '../../../utils/dashboardConfigUtils';
import { ToastType } from '../../../components/common/ToastContainer';
import { ConfirmOptions } from '../../../components/common/ConfirmDialog';
import { syncMemoryCacheFromItems } from './sheetMemoryCache';

export interface SaveItemOptions {
  keepOpen?: boolean;
  /** Guardado instantáneo local-first: encola el delta en IndexedDB y sincroniza en segundo plano sin bloquear la UI. */
  nonBlocking?: boolean;
  /** Override atómico de campos para evitar condiciones de carrera con setState antes de guardar. */
  formDataOverride?: Record<string, string>;
  /** Notifica el ID de mutación apenas queda persistida localmente en la cola offline. */
  onEnqueued?: (mutationId: string) => void;
}

export interface DeleteItemOptions {
  /** Eliminación instantánea local-first: actualiza en memoria, cancela appends pendientes o encola delete en segundo plano. */
  nonBlocking?: boolean;
}

const deferredSheetSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleDeferredSheetCacheSave(
  sheetTitle: string,
  physicalHeaders: string[],
  nextItems: InventoryItem[],
  delayMs = 600
): void {
  const existingTimer = deferredSheetSaveTimers.get(sheetTitle);
  if (existingTimer) clearTimeout(existingTimer);
  const timer = setTimeout(() => {
    deferredSheetSaveTimers.delete(sheetTitle);
    const cachedRows = syncMemoryCacheFromItems(sheetTitle, physicalHeaders, nextItems);
    void indexedDbService.saveCachedSheet(sheetTitle, cachedRows).catch(cacheErr => {
      console.warn('Error saving deferred cache to IndexedDB:', cacheErr);
    });
  }, delayMs);
  deferredSheetSaveTimers.set(sheetTitle, timer);
}

export interface UseInventoryMutationsParams {
  activeSheet: { sheetId: number; title: string; index?: number } | null;
  activeView: string;
  tableCapabilities: Set<string>;
  sheetConfig: SheetConfig;
  headers: string[];
  items: InventoryItem[];
  allMainItems: InventoryItem[];
  products: SheetRecord[];
  policies: SheetRecord[];
  editingItem: InventoryItem | null;
  formData: Record<string, string>;
  validateForm: (dataOverride?: Record<string, string>) => Record<string, string>;
  setFormErrors: (errors: Record<string, string>) => void;
  handleCloseModal: () => void;
  setItems: React.Dispatch<React.SetStateAction<InventoryItem[]>>;
  setAllMainItems: React.Dispatch<React.SetStateAction<InventoryItem[]>>;
  setProducts: React.Dispatch<React.SetStateAction<SheetRecord[]>>;
  setPolicies: React.Dispatch<React.SetStateAction<SheetRecord[]>>;
  enqueueMutation: (mutation: any) => Promise<any>;
  removeMutation?: (id: string) => Promise<void>;
  syncQueue?: (targetMutationId?: string) => Promise<any>;
  fetchData: (config?: SheetConfig, targetView?: string, forceRefresh?: boolean) => Promise<any>;
  showToast: (message: string, type?: ToastType, title?: string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  selectedEventCategory: EventCategory;
}

function getSchemaKeys(schema: SheetConfig['schema'], sheetTitle?: string): string[] {
  if (!sheetTitle || !schema) return [];
  return Object.entries(schema[sheetTitle] || {})
    .filter(([_, conf]) => Boolean(conf.isKey))
    .map(([colName]) => colName);
}

export function useInventoryMutations({
  activeSheet,
  activeView,
  tableCapabilities,
  sheetConfig,
  headers,
  items,
  allMainItems,
  products: _products,
  policies: _policies,
  editingItem,
  formData,
  validateForm,
  setFormErrors,
  handleCloseModal,
  setItems,
  setAllMainItems,
  setProducts,
  setPolicies,
  enqueueMutation,
  removeMutation,
  syncQueue,
  fetchData,
  showToast,
  confirm,
  selectedEventCategory
}: UseInventoryMutationsParams) {
  const [isSaving, setIsSaving] = useState(false);
  const backgroundSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncQueueRef = useRef(syncQueue);
  syncQueueRef.current = syncQueue;

  const scheduleBackgroundSync = useCallback(() => {
    if (!syncQueueRef.current || typeof navigator === 'undefined' || !navigator.onLine) return;
    if (backgroundSyncTimerRef.current) {
      clearTimeout(backgroundSyncTimerRef.current);
    }
    backgroundSyncTimerRef.current = setTimeout(() => {
      backgroundSyncTimerRef.current = null;
      if (navigator.onLine && syncQueueRef.current) {
        void syncQueueRef.current();
      }
    }, 1200);
  }, []);

  const handleSave = useCallback(async (e: React.FormEvent, options?: SaveItemOptions): Promise<InventoryItem | null> => {
    e.preventDefault();
    if (!activeSheet || headers.length === 0) return null;

    const effectiveFormData = options?.formDataOverride
      ? { ...formData, ...options.formDataOverride }
      : formData;

    const errors = validateForm(effectiveFormData);
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return null;
    }
    setFormErrors({});

    const originalItems = [...items];
    const originalMainItems = [...allMainItems];
    const isDemo = isDemoMode();
    const isNonBlocking = Boolean(options?.nonBlocking);

    try {
      if (!isNonBlocking) setIsSaving(true);
      const now = new Date();
      const currentFormattedDateTime = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 19)
        .replace('T', ' ');

      // Intelligent CU_VC Collision Detection: solo donde la hoja tiene dominio de vencimiento
      let targetExistingItem = editingItem;
      let isConsolidatingWithExisting = false;

      if (!targetExistingItem && tableCapabilities.has('vencimiento')) {
        const matched = findExistingItemByCuVc(effectiveFormData, items, headers, sheetConfig.customAliases);
        if (matched.exists && matched.existingItem) {
          targetExistingItem = matched.existingItem;
          isConsolidatingWithExisting = true;
        }
      }

      // If consolidating with an existing row, sum up the quantities safely (avoid NaN)
      const mergedFormData = { ...effectiveFormData };
      if (isConsolidatingWithExisting && targetExistingItem) {
        const qtyCol = findColumnBySemantic(headers, 'cantidad') || headers.find(h => /cant|stock|unidades/i.test(h));
        if (qtyCol) {
          const currentQty = parseLocaleNumber(targetExistingItem[qtyCol], 0);
          const addQty = parseLocaleNumber(effectiveFormData[qtyCol], 0);
          mergedFormData[qtyCol] = String((Number.isFinite(currentQty) ? currentQty : 0) + (Number.isFinite(addQty) ? addQty : 0));
        }
      }

      if (tableCapabilities.has('incidencia')) {
        const eventCol = findColumnBySemantic(headers, 'tipo_evento') || headers.find(h => /^frc(_|\s)?even/i.test(h.trim()) || /tipo.*evento|evento|tipo.*registro/i.test(h));
        if (eventCol) {
          const userChoice = effectiveFormData[eventCol]?.trim();
          if (userChoice) {
            const upper = userChoice.toUpperCase() as EventCategory;
            const exactCatDef = EVENT_CATEGORIES[upper];
            if (exactCatDef) {
              mergedFormData[eventCol] = upper === 'VENCIMIENTO' ? 'VENCIMIENTO' : (exactCatDef.rawCode || exactCatDef.name || userChoice);
            } else {
              mergedFormData[eventCol] = userChoice;
            }
          } else if (selectedEventCategory) {
            mergedFormData[eventCol] = selectedEventCategory === 'VENCIMIENTO'
              ? 'VENCIMIENTO'
              : (EVENT_CATEGORIES[selectedEventCategory]?.rawCode || EVENT_CATEGORIES[selectedEventCategory]?.name || selectedEventCategory);
          }
        }
      }

      // Auto-generate ID_FRC for FRC / incidence sheets if empty
      if (tableCapabilities.has('incidencia')) {
        const idCol = headers.find(h => /^id_frc$/i.test(h.trim())) || (!tableCapabilities.has('vencimiento') ? findColumnBySemantic(headers, 'id') : undefined);
        if (idCol && !mergedFormData[idCol]) {
          mergedFormData[idCol] = crypto.randomUUID();
        }
      }

      // Ponytail Protocol: Filter out virtual columns (computed dynamically, never written to physical sheet)
      const tableSchema = sheetConfig.schema?.[activeSheet.title] || {};
      const physicalHeaders = headers.filter(h => {
        const colDef = tableSchema[h];
        return !colDef?.isVirtual && colDef?.type !== 'calculated';
      });

      const rowValues = physicalHeaders.map(h => {
        const val = mergedFormData[h] !== undefined && mergedFormData[h] !== null ? String(mergedFormData[h]) : '';
        const colSchema = tableSchema[h];
        if (!val && (colSchema?.type === 'datetime' || /timestamp|created_at|fecha_creaci[oó]n|fecha_registro/i.test(h))) {
          return currentFormattedDateTime;
        }
        return val;
      });

      // Calculate row index safely in a single pass (avoids intermediate arrays and Math.max call-stack limit)
      let maxRowIndex = 1;
      for (let i = 0; i < items.length; i++) {
        const rawIdx = items[i]?._rowIndex;
        const n = typeof rawIdx === 'number' ? rawIdx : parseInt(String(rawIdx || '0'), 10);
        if (n > maxRowIndex) maxRowIndex = n;
      }
      const nextRowIndex = targetExistingItem
        ? (targetExistingItem._rowIndex || 2)
        : (maxRowIndex + 1);

      // Optimistic update
      const newItem: InventoryItem = { ...rowToObject(physicalHeaders, rowValues), ...mergedFormData, _rowIndex: nextRowIndex };

      const schemaKeys = getSchemaKeys(sheetConfig.schema, activeSheet.title);
      const identityInfo = resolveItemIdentity(newItem, physicalHeaders, activeSheet.title, schemaKeys);
      newItem._entityKey = identityInfo.keyValue;
      newItem._entityKeyCol = identityInfo.keyColumn || undefined;
      newItem._isSyntheticKey = identityInfo.isSynthetic;

      let nextItems: InventoryItem[];
      if (targetExistingItem) {
        nextItems = items.map(item => (item._rowIndex === targetExistingItem!._rowIndex ? newItem : item));
      } else {
        nextItems = [...items, newItem];
      }

      if (isNonBlocking) {
        startTransition(() => {
          setItems(nextItems);
          if (activeView === 'main') setAllMainItems(nextItems);
          if (activeView === 'products') setProducts(nextItems);
          if (activeView === 'policies') setPolicies(nextItems);
        });
      } else {
        setItems(nextItems);
        if (activeView === 'main') setAllMainItems(nextItems);
        if (activeView === 'products') setProducts(nextItems);
        if (activeView === 'policies') setPolicies(nextItems);
      }

      // Persistir en localStorage solo en Modo Demostración
      if (isDemo) {
        saveStoredDemoItems(activeView, nextItems);
      }

      // Actualizar caché diferido en una sola pasada para no clonar toda la matriz en cada escaneo
      if (isNonBlocking) {
        scheduleDeferredSheetCacheSave(activeSheet.title, physicalHeaders, nextItems);
      } else {
        try {
          const cachedRows = syncMemoryCacheFromItems(activeSheet.title, physicalHeaders, nextItems);
          await indexedDbService.saveCachedSheet(activeSheet.title, cachedRows);
        } catch (cacheErr) {
          console.warn('Error saving to IndexedDB:', cacheErr);
        }
      }

      if (!options?.keepOpen) {
        handleCloseModal();
      }

      const isUpdate = Boolean(targetExistingItem && targetExistingItem._rowIndex && targetExistingItem._rowIndex > 1);
      const targetRowIndex = isUpdate ? targetExistingItem!._rowIndex : undefined;

      if (isDemo) {
        if (isConsolidatingWithExisting) {
          showToast('Registro consolidado con éxito: Se sumó la cantidad al vencimiento existente (Modo Local)', 'success', 'Consolidación Inteligente');
        } else {
          showToast(isUpdate ? 'Registro actualizado con éxito (Modo Local)' : 'Registro guardado con éxito (Modo Local)', 'success', 'Operación Exitosa');
        }
        return newItem;
      }

      const clientMutationId = `mut_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      // Modo Local-First / Queue-First (captura rápida móvil): persiste el delta y libera la UI en milisegundos
      if (isNonBlocking) {
        const created = await enqueueMutation({
          id: clientMutationId,
          type: isUpdate ? 'update' : 'append',
          sheetTitle: activeSheet.title,
          rowIndex: targetRowIndex,
          entityKey: identityInfo.keyValue,
          entityKeyCol: identityInfo.keyColumn || undefined,
          keyValue: identityInfo.keyValue,
          keyColumn: identityInfo.keyColumn || undefined,
          headers: physicalHeaders,
          values: rowValues
        });
        options?.onEnqueued?.(created?.id || clientMutationId);
        scheduleBackgroundSync();
        return newItem;
      }

      try {
        if (isUpdate && targetRowIndex) {
          await updateRow(activeSheet.title, targetRowIndex, rowValues, {
            entityKey: identityInfo.keyValue,
            keyValue: identityInfo.keyValue,
            entityKeyCol: identityInfo.keyColumn || undefined
          });
        } else {
          const appendRes = await appendRow(activeSheet.title, rowValues, {
            entityKey: identityInfo.keyValue,
            entityKeyCol: identityInfo.keyColumn || undefined,
            clientMutationId
          });
          if (appendRes?.newRow && appendRes.newRow > 1 && appendRes.newRow !== newItem._rowIndex) {
            const realRowIndex = appendRes.newRow;
            newItem._rowIndex = realRowIndex;
            const correctedItems = nextItems.map(it =>
              it._entityKey === newItem._entityKey && it._rowIndex === nextRowIndex
                ? { ...it, _rowIndex: realRowIndex }
                : it
            );
            setItems(correctedItems);
            if (activeView === 'main') setAllMainItems(correctedItems);
            if (activeView === 'products') setProducts(correctedItems);
            if (activeView === 'policies') setPolicies(correctedItems);
            syncMemoryCacheFromItems(activeSheet.title, physicalHeaders, correctedItems);
          }
        }
        clearSheetsCache(activeSheet.title);
        if (isConsolidatingWithExisting) {
          showToast('Registro consolidado con éxito: Se sumó la cantidad en Google Sheets.', 'success', 'Consolidación Inteligente');
        } else {
          showToast(isUpdate ? 'Registro actualizado en Google Sheets con éxito.' : 'Registro guardado en Google Sheets con éxito.', 'success', 'Guardado');
        }
      } catch (saveErr) {
        console.warn('Network error during save, adding to offline queue:', saveErr);
        const created = await enqueueMutation({
          id: clientMutationId,
          type: isUpdate ? 'update' : 'append',
          sheetTitle: activeSheet.title,
          rowIndex: targetRowIndex,
          entityKey: identityInfo.keyValue,
          entityKeyCol: identityInfo.keyColumn || undefined,
          keyValue: identityInfo.keyValue,
          keyColumn: identityInfo.keyColumn || undefined,
          headers: physicalHeaders,
          values: rowValues
        });
        options?.onEnqueued?.(created?.id || clientMutationId);
        showToast('Sin conexión con Google Sheets. Los cambios se guardaron localmente en la cola offline.', 'info', 'Modo Offline');
      }
      return newItem;
    } catch (err: unknown) {
      // Rollback completo en memoria
      setItems(originalItems);
      if (activeView === 'main') setAllMainItems(originalMainItems);
      if (activeView === 'products') setProducts(originalItems);
      if (activeView === 'policies') setPolicies(originalItems);
      const tableSchema = sheetConfig.schema?.[activeSheet.title] || {};
      const physicalHeaders = headers.filter(h => {
        const colDef = tableSchema[h];
        return !colDef?.isVirtual && colDef?.type !== 'calculated';
      });
      syncMemoryCacheFromItems(activeSheet.title, physicalHeaders, originalItems);
      showToast(`Error guardando datos (rollback aplicado): ${getErrorMessage(err)}`, 'error', 'Error');
      return null;
    } finally {
      if (!isNonBlocking) setIsSaving(false);
    }
  }, [
    activeSheet,
    headers,
    validateForm,
    setFormErrors,
    items,
    allMainItems,
    editingItem,
    tableCapabilities,
    selectedEventCategory,
    formData,
    sheetConfig.customAliases,
    sheetConfig.schema,
    setItems,
    activeView,
    setAllMainItems,
    setProducts,
    setPolicies,
    handleCloseModal,
    showToast,
    enqueueMutation,
    scheduleBackgroundSync
  ]);

  const handleDelete = useCallback(async (item: InventoryItem, options?: DeleteItemOptions): Promise<boolean> => {
    if (!activeSheet) return false;
    const confirmed = await confirm({
      title: 'Eliminar fila',
      message: `¿Estás seguro de que deseas eliminar la fila ${item._rowIndex}? Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar'
    });
    if (!confirmed) return false;

    const originalItems = [...items];
    const originalMainItems = [...allMainItems];
    const isDemo = isDemoMode();
    const isNonBlocking = Boolean(options?.nonBlocking);

    try {
      if (!isNonBlocking) setIsSaving(true);

      const deletedRowIdx = typeof item._rowIndex === 'number' ? item._rowIndex : Number(item._rowIndex);
      const shiftRowsAfterDelete = (list: InventoryItem[]): InventoryItem[] => {
        const out: InventoryItem[] = [];
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          if (it._rowIndex === item._rowIndex) continue;
          if (Number.isFinite(deletedRowIdx) && typeof it._rowIndex === 'number' && it._rowIndex > deletedRowIdx) {
            out.push({ ...it, _rowIndex: it._rowIndex - 1 });
          } else {
            out.push(it);
          }
        }
        return out;
      };

      const nextItems = shiftRowsAfterDelete(items);

      setItems(nextItems);
      if (isDemo) saveStoredDemoItems(activeView, nextItems);
      if (activeView === 'products') setProducts(nextItems);
      if (activeView === 'policies') setPolicies(nextItems);

      if (activeView === 'main') {
        const nextMain = allMainItems === items ? nextItems : shiftRowsAfterDelete(allMainItems);
        setAllMainItems(nextMain);
        if (isDemo && nextMain !== nextItems) saveStoredDemoItems('main', nextMain);
      }

      const tableSchema = sheetConfig.schema?.[activeSheet.title] || {};
      const physicalHeaders = headers.filter(h => {
        const colDef = tableSchema[h];
        return !colDef?.isVirtual && colDef?.type !== 'calculated';
      });

      if (isNonBlocking) {
        scheduleDeferredSheetCacheSave(activeSheet.title, physicalHeaders, nextItems);
      } else {
        try {
          const cachedRows = syncMemoryCacheFromItems(activeSheet.title, physicalHeaders, nextItems);
          void indexedDbService.saveCachedSheet(activeSheet.title, cachedRows).catch(cacheErr => {
            console.warn('Error updating cache after delete:', cacheErr);
          });
        } catch (cacheErr) {
          console.warn('Error updating cache after delete:', cacheErr);
        }
      }

      if (isDemo) {
        showToast('Registro eliminado en modo demostración', 'success', 'Eliminación Completada');
        return true;
      }

      const schemaKeys = getSchemaKeys(sheetConfig.schema, activeSheet.title);
      const ident = resolveItemIdentity(item, physicalHeaders, activeSheet.title, schemaKeys);

      // En captura rápida móvil: si el append aún no salió hacia Sheets, cancelarlo en cola ahorra 2 viajes de red
      if (isNonBlocking) {
        if (removeMutation && ident.keyValue) {
          try {
            const queue = await indexedDbService.getOfflineQueue();
            const pendingAppend = queue.find(
              m =>
                m.type === 'append' &&
                m.status === 'pending' &&
                m.sheetTitle === activeSheet.title &&
                (m.entityKey === ident.keyValue || m.keyValue === ident.keyValue)
            );
            if (pendingAppend) {
              await removeMutation(pendingAppend.id);
              return true;
            }
          } catch {
            // Si no se pudo consultar la cola, continuar con encolado normal de delete
          }
        }

        await enqueueMutation({
          type: 'delete',
          sheetId: activeSheet.sheetId,
          sheetTitle: activeSheet.title,
          rowIndex: item._rowIndex as number,
          entityKey: ident.keyValue,
          entityKeyCol: ident.keyColumn || undefined,
          keyValue: ident.keyValue,
          keyColumn: ident.keyColumn || undefined,
          headers: physicalHeaders
        });
        scheduleBackgroundSync();
        return true;
      }

      try {
        await deleteRow(activeSheet.sheetId, item._rowIndex as number, activeSheet.title, {
          entityKey: ident.keyValue,
          keyValue: ident.keyValue,
          entityKeyCol: ident.keyColumn || undefined,
        });
        showToast('Registro eliminado de Google Sheets', 'success', 'Eliminación Completada');
      } catch (delErr) {
        console.warn('Error al eliminar en la nube, agregando a cola offline:', delErr);
        await enqueueMutation({
          type: 'delete',
          sheetId: activeSheet.sheetId,
          sheetTitle: activeSheet.title,
          rowIndex: item._rowIndex as number,
          entityKey: ident.keyValue,
          entityKeyCol: ident.keyColumn || undefined,
          keyValue: ident.keyValue,
          keyColumn: ident.keyColumn || undefined,
          headers: physicalHeaders
        });
        showToast('Sin conexión. La eliminación se guardó localmente en cola offline.', 'info', 'Modo Offline');
      }
      await fetchData(sheetConfig, activeView, true);
      return true;
    } catch (err: unknown) {
      setItems(originalItems);
      setAllMainItems(originalMainItems);
      showToast(`Error al eliminar fila: ${getErrorMessage(err)}`, 'error', 'Error de Eliminación');
      return false;
    } finally {
      if (!isNonBlocking) setIsSaving(false);
    }
  }, [
    activeSheet,
    items,
    allMainItems,
    activeView,
    headers,
    sheetConfig,
    confirm,
    showToast,
    fetchData,
    setItems,
    setAllMainItems,
    setProducts,
    setPolicies,
    enqueueMutation,
    removeMutation,
    scheduleBackgroundSync
  ]);

  return {
    isSaving,
    handleSave,
    handleDelete,
    handleInlineSave: useCallback(async (
      targetItem: InventoryItem,
      columnHeader?: string,
      newValue?: string
    ) => {
      if (!targetItem) return;

      const sheetTitle = activeSheet?.title || activeView;
      const tableSchema = sheetConfig.schema?.[sheetTitle] || {};
      const physicalHeaders = headers.filter(h => {
        if (h.startsWith('_')) return false;
        const colDef = tableSchema[h];
        return !colDef?.isVirtual && colDef?.type !== 'calculated';
      });
      const isDemo = isDemoMode();

      // Construct the updated item
      const updatedItem: InventoryItem = {
        ...targetItem,
        ...(columnHeader !== undefined && newValue !== undefined ? { [columnHeader]: newValue } : {})
      };

      // Resolve entity identity
      const schemaKeys = getSchemaKeys(sheetConfig.schema, sheetTitle);
      const identityInfo = resolveItemIdentity(updatedItem, physicalHeaders, sheetTitle, schemaKeys);
      updatedItem._entityKey = identityInfo.keyValue;
      updatedItem._entityKeyCol = identityInfo.keyColumn || undefined;
      updatedItem._isSyntheticKey = identityInfo.isSynthetic;

      const targetRowIndex = updatedItem._rowIndex;

      // Optimistic update in memory
      const nextItems = items.map(it => {
        if (targetRowIndex && it._rowIndex === targetRowIndex) return updatedItem;
        if (it._entityKey && updatedItem._entityKey && it._entityKey === updatedItem._entityKey) return updatedItem;
        return it;
      });

      setItems(nextItems);
      if (activeView === 'main') setAllMainItems(nextItems);
      if (activeView === 'products') setProducts(nextItems);
      if (activeView === 'policies') setPolicies(nextItems);
      saveStoredDemoItems(activeView, nextItems);

      // Save to memory cache and IndexedDB cached sheet
      try {
        const cachedRows = syncMemoryCacheFromItems(sheetTitle, physicalHeaders, nextItems);
        await indexedDbService.saveCachedSheet(sheetTitle, cachedRows);
      } catch (cacheErr) {
        console.warn('Error saving inline edit to IndexedDB:', cacheErr);
      }

      if (isDemo) {
        showToast('Cambio guardado localmente', 'success', 'Edición Rápida');
        return;
      }

      const rowValues = physicalHeaders.map(h => 
        updatedItem[h] !== undefined && updatedItem[h] !== null ? String(updatedItem[h]) : ''
      );

      setIsSaving(true);
      try {
        if (targetRowIndex && targetRowIndex > 1) {
          await updateRow(sheetTitle, targetRowIndex, rowValues, {
            entityKey: identityInfo.keyValue,
            keyValue: identityInfo.keyValue,
            entityKeyCol: identityInfo.keyColumn || undefined
          });
          clearSheetsCache(sheetTitle);
          showToast('Dato sincronizado en Google Sheets', 'success', 'Edición Rápida');
        } else {
          await enqueueMutation({
            type: 'update',
            sheetTitle,
            rowIndex: targetRowIndex,
            entityKey: identityInfo.keyValue,
            entityKeyCol: identityInfo.keyColumn || undefined,
            keyValue: identityInfo.keyValue,
            keyColumn: identityInfo.keyColumn || undefined,
            headers: physicalHeaders,
            values: rowValues
          });
          showToast('Cambio encolado para sincronización', 'info', 'Edición Rápida');
        }
      } catch (saveErr) {
        console.warn('Network error during inline save, adding to offline queue:', saveErr);
        await enqueueMutation({
          type: 'update',
          sheetTitle,
          rowIndex: targetRowIndex,
          entityKey: identityInfo.keyValue,
          entityKeyCol: identityInfo.keyColumn || undefined,
          keyValue: identityInfo.keyValue,
          keyColumn: identityInfo.keyColumn || undefined,
          headers: physicalHeaders,
          values: rowValues
        });
        showToast('Guardado en cola offline (sin conexión)', 'info', 'Modo Offline');
      } finally {
        setIsSaving(false);
      }
    }, [
      activeSheet,
      activeView,
      headers,
      sheetConfig.schema,
      items,
      setItems,
      setAllMainItems,
      setProducts,
      setPolicies,
      enqueueMutation,
      showToast
    ])
  };
}
