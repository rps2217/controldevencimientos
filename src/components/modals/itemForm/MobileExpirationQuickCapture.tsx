import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Keyboard,
  Loader2,
  Maximize2,
  PackageCheck,
  QrCode,
  ScanBarcode,
  X,
} from 'lucide-react';
import { InventoryItem, SheetConfig, SheetProperties, SheetRecord } from '../../../types';
import { extractCuVcFromRow } from '../../../utils/cuVcConsolidator';
import { getMasterCatalogIndex, getMasterProductSummary } from '../../../utils/referenceResolver';
import {
  QUICK_MONTH_OPTIONS,
  QUICK_YEAR_OPTIONS,
  buildBlankQuickCaptureReset,
  buildExistingCuVcIndex,
  buildExpiryMonthYearUpdates,
  extractMonthYearFromFormData,
  hasCuVcInIndex,
  resolveLiveSessionItem,
  resolveMobileCaptureColumns,
  resolveScannedOrTypedSku,
} from './mobileQuickCaptureUtils';
import { MobileQuickCameraPanel } from './MobileQuickCameraPanel';
import {
  MobileSessionCaptureList,
  SessionCaptureEntry,
  SessionEntrySyncStatus,
} from './MobileSessionCaptureList';
import { isDemoMode } from '../../../utils/appStorage';
import type { OfflineMutation } from '../../../db/indexedDbService';
import type { SaveItemOptions } from '../../../features/inventory/hooks/useInventoryMutations';

interface MobileExpirationQuickCaptureProps {
  onClose: () => void;
  onSwitchToFullForm: () => void;
  editingItem: InventoryItem | null;
  onSetEditingItem?: (item: InventoryItem | null) => void;
  existingItems: InventoryItem[];
  activeSheet: SheetProperties;
  headers: string[];
  formData: Record<string, string>;
  formErrors?: Record<string, string>;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  onBatchUpdateFormData?: (updates: Record<string, string>) => void;
  onSave: (e: React.FormEvent, options?: SaveItemOptions) => Promise<InventoryItem | null | void>;
  onDeleteItem?: (item: InventoryItem) => Promise<boolean | void>;
  isSaving: boolean;
  sheetConfig: SheetConfig;
  products: SheetRecord[];
  policies?: SheetRecord[];
  offlineQueue?: OfflineMutation[];
  isOffline?: boolean;
  onRetryMutation?: (id: string) => Promise<unknown>;
}

interface QuickMonthGridProps {
  selectedMm: string;
  onSelectMonth: (mmCode: string) => void;
}

const QuickMonthGrid: React.FC<QuickMonthGridProps> = React.memo(({ selectedMm, onSelectMonth }) => {
  const selectedMonthMeta = useMemo(
    () => QUICK_MONTH_OPTIONS.find(m => m.code === selectedMm),
    [selectedMm]
  );

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-[var(--app-ink)]">
          MM<span className="text-sky-600 dark:text-sky-400 ml-0.5">*</span>
        </span>
        {selectedMonthMeta ? (
          <span className="text-xs font-medium text-sky-700 dark:text-sky-300 tabular-nums">
            {selectedMonthMeta.code} · {selectedMonthMeta.name}
          </span>
        ) : (
          <span className="text-xs text-[var(--app-ink-muted)]">Selecciona mes</span>
        )}
      </div>

      <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Mes de vencimiento">
        {QUICK_MONTH_OPTIONS.map(month => {
          const isSelected = selectedMm === month.code;
          return (
            <button
              key={month.code}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectMonth(month.code)}
              className={`min-h-[46px] rounded-lg border text-sm font-mono font-semibold tabular-nums flex items-center justify-center transition-all active:scale-95 cursor-pointer select-none ${
                isSelected
                  ? 'bg-sky-600 dark:bg-sky-500 border-sky-700 dark:border-sky-300 text-white shadow-sm ring-1 ring-sky-500/30'
                  : 'bg-[var(--app-surface-elevated)] border-[var(--app-border-strong)] text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)]'
              }`}
            >
              {month.code}
            </button>
          );
        })}
      </div>
    </div>
  );
});

QuickMonthGrid.displayName = 'QuickMonthGrid';

interface QuickYearGridProps {
  selectedYyyy: string;
  onSelectYear: (yearCode: string) => void;
}

const QuickYearGrid: React.FC<QuickYearGridProps> = React.memo(({ selectedYyyy, onSelectYear }) => {
  const isCustomYear = Boolean(
    selectedYyyy && !QUICK_YEAR_OPTIONS.includes(selectedYyyy as '2027' | '2028')
  );

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-[var(--app-ink)]">
          YYYY<span className="text-sky-600 dark:text-sky-400 ml-0.5">*</span>
        </span>
        {isCustomYear ? (
          <span className="text-xs font-mono font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
            Seleccionado: {selectedYyyy}
          </span>
        ) : !selectedYyyy ? (
          <span className="text-xs text-[var(--app-ink-muted)]">Selecciona año</span>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Año de vencimiento">
        {QUICK_YEAR_OPTIONS.map(year => {
          const isSelected = selectedYyyy === year;
          return (
            <button
              key={year}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectYear(year)}
              className={`min-h-[48px] rounded-lg border text-base font-mono font-bold tabular-nums flex items-center justify-center transition-all active:scale-95 cursor-pointer select-none ${
                isSelected
                  ? 'bg-sky-600 dark:bg-sky-500 border-sky-700 dark:border-sky-300 text-white shadow-sm ring-1 ring-sky-500/30'
                  : 'bg-[var(--app-surface-elevated)] border-[var(--app-border-strong)] text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)]'
              }`}
            >
              {year}
            </button>
          );
        })}
      </div>
    </div>
  );
});

QuickYearGrid.displayName = 'QuickYearGrid';

export const MobileExpirationQuickCapture: React.FC<MobileExpirationQuickCaptureProps> = ({
  onClose,
  onSwitchToFullForm,
  editingItem,
  onSetEditingItem,
  existingItems,
  activeSheet,
  headers,
  formData,
  formErrors,
  onChange,
  onBatchUpdateFormData,
  onSave,
  onDeleteItem,
  isSaving,
  sheetConfig,
  products,
  policies,
  offlineQueue,
  isOffline,
  onRetryMutation,
}) => {
  const customAliases = sheetConfig?.customAliases;
  const cols = useMemo(
    () => resolveMobileCaptureColumns(headers, customAliases),
    [headers, customAliases]
  );

  // Cámara continua / visor persistente
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [keepCameraOpen, setKeepCameraOpen] = useState(true);
  const [lastScanFeedback, setLastScanFeedback] = useState<string | null>(null);

  // Modo PDA activo listo para dispositivos industriales (gatillo físico / teclado HID)
  const [isPdaMode, setIsPdaMode] = useState(true);
  const [hideSoftKeyboard, setHideSoftKeyboard] = useState(false);

  // Lista de capturas de la sesión activa (para editar / eliminar rápido)
  const [sessionEntries, setSessionEntries] = useState<SessionCaptureEntry[]>([]);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [dismissedFormErrorsSig, setDismissedFormErrorsSig] = useState<string | null>(null);

  const skuInputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const wedgeBufferRef = useRef('');
  const wedgeLastKeyAtRef = useRef(0);
  const isSubmittingRef = useRef(false);

  // Mantener refs actualizadas para callbacks estables (evita re-renders de grids/cámara/lista al escribir SKU)
  const formDataRef = useRef(formData);
  formDataRef.current = formData;
  const existingItemsRef = useRef(existingItems);
  existingItemsRef.current = existingItems;
  const editingSessionIdRef = useRef(editingSessionId);
  editingSessionIdRef.current = editingSessionId;

  const applyUpdates = useCallback(
    (updates: Record<string, string>) => {
      if (onBatchUpdateFormData) {
        onBatchUpdateFormData(updates);
      } else {
        Object.entries(updates).forEach(([name, value]) => {
          onChange({
            target: { name, value },
          } as React.ChangeEvent<HTMLInputElement>);
        });
      }
    },
    [onBatchUpdateFormData, onChange]
  );

  const skuValue = String(formData[cols.skuCol] || '');
  const { mm: selectedMm, yyyy: selectedYyyy } = useMemo(
    () => extractMonthYearFromFormData(formData, headers, customAliases),
    [formData, headers, customAliases]
  );

  const selectedMmRef = useRef(selectedMm);
  selectedMmRef.current = selectedMm;
  const selectedYyyyRef = useRef(selectedYyyy);
  selectedYyyyRef.current = selectedYyyy;

  const cuVcInfo = useMemo(
    () => extractCuVcFromRow(formData, headers, customAliases),
    [formData, headers, customAliases]
  );

  // Índices en O(1) para catálogo maestro y registros existentes
  const masterCatalogIndex = useMemo(
    () => getMasterCatalogIndex(products, customAliases),
    [products, customAliases]
  );

  const cuVcIndex = useMemo(
    () => buildExistingCuVcIndex(existingItems, headers, customAliases),
    [existingItems, headers, customAliases]
  );

  const masterSummary = useMemo(() => {
    const clean = skuValue.trim();
    if (!clean || products.length === 0) return null;
    return masterCatalogIndex.getBySku(clean);
  }, [skuValue, products.length, masterCatalogIndex]);

  const resolvedDescriptor = useMemo(() => {
    if (!skuValue.trim()) return '';
    if (masterSummary?.name) return masterSummary.name;
    if (cols.descCol) {
      const fromForm = String(formData[cols.descCol] || '').trim();
      if (fromForm) return fromForm;
    }
    return '';
  }, [skuValue, masterSummary, cols.descCol, formData]);

  const existingDuplicateMatch = useMemo(() => {
    if (editingItem || !cuVcInfo.cuVc || !cuVcInfo.isValidComposite) return false;
    return hasCuVcInIndex(cuVcIndex, cuVcInfo.cuVc, cuVcInfo.lot);
  }, [editingItem, cuVcInfo, cuVcIndex]);

  const applyScannedCode = useCallback(
    (rawCode: string) => {
      const resolution = resolveScannedOrTypedSku({
        rawCode,
        products,
        headers,
        customAliases,
      });

      const currentForm = formDataRef.current;
      const nextUpdates = { ...resolution.updates };
      if (!editingItem && cols.cantCol && !String(currentForm[cols.cantCol] || '').trim()) {
        nextUpdates[cols.cantCol] = '1';
      }

      applyUpdates(nextUpdates);
      setValidationError(null);

      if (resolution.gs1Summary) {
        setLastScanFeedback(`GS1: ${resolution.gs1Summary}`);
      } else if (resolution.matchedProduct) {
        const sum = getMasterProductSummary(resolution.matchedProduct, customAliases);
        setLastScanFeedback(`Código ${resolution.sku} · ${sum.name}`);
      } else if (resolution.sku) {
        setLastScanFeedback(`Código leído: ${resolution.sku}`);
      }

      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(40);
        } catch {
          // Navegador sin soporte háptico
        }
      }

      if (isPdaMode) {
        window.setTimeout(() => {
          skuInputRef.current?.focus();
        }, 30);
      }
    },
    [products, headers, customAliases, editingItem, cols.cantCol, applyUpdates, isPdaMode]
  );

  const applyScannedCodeRef = useRef(applyScannedCode);
  applyScannedCodeRef.current = applyScannedCode;

  const handleToggleKeepCamera = useCallback(() => {
    setKeepCameraOpen(prev => !prev);
  }, []);

  const handleCloseCamera = useCallback(() => {
    setIsCameraOpen(false);
  }, []);

  const handleScanDecoded = useCallback((decodedText: string) => {
    applyScannedCodeRef.current(decodedText);
  }, []);

  // Mantener cursor listo para pistola / láser PDA
  useEffect(() => {
    if (isPdaMode) {
      const timer = window.setTimeout(() => {
        skuInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [isPdaMode]);

  // Receptor global keyboard-wedge para lectores hardware PDA (listener único estable)
  useEffect(() => {
    if (!isPdaMode) return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        return;
      }

      const now = Date.now();
      if (now - wedgeLastKeyAtRef.current > 120) {
        wedgeBufferRef.current = '';
      }

      if (e.key === 'Enter' || e.key === 'Tab') {
        const buffered = wedgeBufferRef.current.trim();
        if (buffered.length >= 4) {
          e.preventDefault();
          wedgeBufferRef.current = '';
          applyScannedCodeRef.current(buffered);
        } else {
          wedgeBufferRef.current = '';
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        wedgeBufferRef.current += e.key;
        wedgeLastKeyAtRef.current = now;
      }
    };

    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isPdaMode]);

  const handleSkuInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setValidationError(null);
    if (val.includes('(') || val.includes('\u001D') || val.length > 20) {
      const maybeGs1 = resolveScannedOrTypedSku({
        rawCode: val,
        products,
        headers,
        customAliases,
      });
      if (maybeGs1.gs1Summary) {
        applyScannedCode(val);
        return;
      }
    }
    if (!editingItem && cols.cantCol && !String(formData[cols.cantCol] || '').trim()) {
      applyUpdates({ [e.target.name]: val, [cols.cantCol]: '1' });
      return;
    }
    onChange(e);
  };

  const handleSkuInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const raw = skuValue.trim();
      if (raw) {
        applyScannedCode(raw);
      }
    }
  };

  const handleSelectMonth = useCallback(
    (mmCode: string) => {
      setValidationError(null);
      const updates = buildExpiryMonthYearUpdates({
        mm: mmCode,
        yyyy: selectedYyyyRef.current,
        headers,
        customAliases,
      });
      if (!editingItem && cols.cantCol && !String(formDataRef.current[cols.cantCol] || '').trim()) {
        updates[cols.cantCol] = '1';
      }
      applyUpdates(updates);
    },
    [headers, customAliases, editingItem, cols.cantCol, applyUpdates]
  );

  const handleSelectYear = useCallback(
    (yearCode: string) => {
      setValidationError(null);
      const updates = buildExpiryMonthYearUpdates({
        mm: selectedMmRef.current,
        yyyy: yearCode,
        headers,
        customAliases,
      });
      if (!editingItem && cols.cantCol && !String(formDataRef.current[cols.cantCol] || '').trim()) {
        updates[cols.cantCol] = '1';
      }
      applyUpdates(updates);
    },
    [headers, customAliases, editingItem, cols.cantCol, applyUpdates]
  );

  const resetFormForNextCapture = useCallback(() => {
    const blank = buildBlankQuickCaptureReset(headers, customAliases, {
      sheetConfig,
      activeSheetTitle: activeSheet.title,
      products,
      policies,
    });
    applyUpdates(blank);
    onSetEditingItem?.(null);
    setEditingSessionId(null);
    setValidationError(null);
    setDismissedFormErrorsSig(null);
    if (isPdaMode) {
      window.setTimeout(() => {
        skuInputRef.current?.focus();
      }, 40);
    }
  }, [headers, customAliases, sheetConfig, activeSheet.title, products, policies, applyUpdates, onSetEditingItem, isPdaMode]);

  const handleSubmitQuickSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || isSaving) return;

    const cleanSku = skuValue.trim();
    if (!cleanSku) {
      setValidationError('Ingresa o escanea un SKU antes de guardar.');
      skuInputRef.current?.focus();
      return;
    }
    if (!selectedMm) {
      setValidationError('Selecciona el mes de vencimiento (01 a 12).');
      return;
    }
    if (!selectedYyyy) {
      setValidationError('Selecciona el año de vencimiento (2027 o 2028).');
      return;
    }

    const currentForm = formDataRef.current;
    const formDataOverride: Record<string, string> = {
      [cols.skuCol]: cleanSku,
      ...buildExpiryMonthYearUpdates({
        mm: selectedMm,
        yyyy: selectedYyyy,
        headers,
        customAliases,
      }),
    };
    if (!editingItem && cols.cantCol && !String(currentForm[cols.cantCol] || '').trim()) {
      formDataOverride[cols.cantCol] = '1';
    }

    setValidationError(null);
    setDismissedFormErrorsSig(null);
    isSubmittingRef.current = true;
    let enqueuedMutationId: string | undefined;

    try {
      const result = await onSave(e, {
        keepOpen: true,
        nonBlocking: true,
        formDataOverride,
        onEnqueued: (mutationId) => {
          enqueuedMutationId = mutationId;
        },
      });
      if (result === null) {
        return;
      }

      const savedItem: InventoryItem = result || ({
        ...currentForm,
        ...formDataOverride,
        ...(cols.cuVcCol ? { [cols.cuVcCol]: cuVcInfo.cuVc } : {}),
        _rowIndex: editingItem?._rowIndex ?? (existingItems.length + 2),
        _entityKey: editingItem?._entityKey || cuVcInfo.cuVc || cleanSku,
      } as InventoryItem);

      const savedDesc =
        (cols.descCol ? String(savedItem[cols.descCol] || '').trim() : '') ||
        masterSummary?.name ||
        '';
      const savedCu =
        extractCuVcFromRow(savedItem, headers, customAliases).cuVc ||
        cuVcInfo.cuVc ||
        `${cleanSku}${selectedYyyy}${selectedMm}`;

      const timeLabel = new Date().toLocaleTimeString('es-CL', {
        hour: '2-digit',
        minute: '2-digit',
      });

      const isExistingConsolidation = Boolean(!editingSessionId && !editingItem && existingDuplicateMatch);
      const isLocalDemo = isDemoMode();
      const initialSyncStatus: SessionEntrySyncStatus = isLocalDemo
        ? 'local'
        : enqueuedMutationId
          ? (isOffline || (typeof navigator !== 'undefined' && !navigator.onLine) ? 'pending' : 'syncing')
          : 'synced';

      setSessionEntries(prev => {
        if (editingSessionId) {
          return prev.map(entry =>
            entry.sessionId === editingSessionId
              ? {
                  ...entry,
                  mutationId: enqueuedMutationId,
                  item: savedItem,
                  sku: cleanSku,
                  mm: selectedMm,
                  yyyy: selectedYyyy,
                  cuVc: savedCu,
                  descripcion: savedDesc,
                  savedAtLabel: timeLabel,
                  consolidated: false,
                  syncStatus: initialSyncStatus,
                }
              : entry
          );
        }

        const existingEntryIdx = prev.findIndex(entry => {
          if (savedItem._entityKey && entry.item._entityKey) {
            return savedItem._entityKey === entry.item._entityKey;
          }
          return entry.cuVc === savedCu;
        });

        if (existingEntryIdx !== -1) {
          const updatedEntry: SessionCaptureEntry = {
            ...prev[existingEntryIdx],
            mutationId: enqueuedMutationId,
            item: savedItem,
            sku: cleanSku,
            mm: selectedMm,
            yyyy: selectedYyyy,
            cuVc: savedCu,
            descripcion: savedDesc || prev[existingEntryIdx].descripcion,
            savedAtLabel: timeLabel,
            consolidated: true,
            syncStatus: initialSyncStatus,
          };
          return [
            updatedEntry,
            ...prev.filter((_, idx) => idx !== existingEntryIdx),
          ];
        }

        const newEntry: SessionCaptureEntry = {
          sessionId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          mutationId: enqueuedMutationId,
          item: savedItem,
          sku: cleanSku,
          mm: selectedMm,
          yyyy: selectedYyyy,
          cuVc: savedCu,
          descripcion: savedDesc,
          savedAtLabel: timeLabel,
          consolidated: isExistingConsolidation,
          syncStatus: initialSyncStatus,
        };
        return [newEntry, ...prev];
      });

      setLastScanFeedback(
        editingSessionId
          ? `Actualizado: ${cleanSku} · ${selectedMm}/${selectedYyyy}`
          : isLocalDemo
            ? `Guardado local: ${cleanSku} · ${selectedMm}/${selectedYyyy}`
            : `Registrado: ${cleanSku} · ${selectedMm}/${selectedYyyy}`
      );

      resetFormForNextCapture();
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const handleStartEditSessionEntry = useCallback(
    (entry: SessionCaptureEntry) => {
      const liveItem = resolveLiveSessionItem(entry.item, existingItemsRef.current);
      const nextUpdates: Record<string, string> = {};
      headers.forEach(h => {
        nextUpdates[h] =
          liveItem[h] !== undefined && liveItem[h] !== null ? String(liveItem[h]) : '';
      });

      const ymUpdates = buildExpiryMonthYearUpdates({
        mm: entry.mm,
        yyyy: entry.yyyy,
        headers,
        customAliases,
      });
      Object.assign(nextUpdates, ymUpdates);

      onSetEditingItem?.(liveItem);
      applyUpdates(nextUpdates);
      setEditingSessionId(entry.sessionId);
      setValidationError(null);
      setLastScanFeedback(`Editando ${entry.sku} (${entry.mm}/${entry.yyyy})`);
      scrollContainerRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' });
      skuInputRef.current?.focus();
    },
    [headers, customAliases, onSetEditingItem, applyUpdates]
  );

  const handleDeleteSessionEntry = useCallback(
    async (entry: SessionCaptureEntry) => {
      if (!onDeleteItem) return;
      const liveItem = resolveLiveSessionItem(entry.item, existingItemsRef.current);
      setDeletingSessionId(entry.sessionId);
      try {
        const result = await onDeleteItem(liveItem);
        if (result === false) return;

        setSessionEntries(prev => prev.filter(e => e.sessionId !== entry.sessionId));
        if (editingSessionIdRef.current === entry.sessionId) {
          resetFormForNextCapture();
        }
        setLastScanFeedback(`Eliminado de la sesión: ${entry.sku}`);
      } finally {
        setDeletingSessionId(null);
      }
    },
    [onDeleteItem, resetFormForNextCapture]
  );

  const handleCancelAction = () => {
    if (editingSessionId) {
      resetFormForNextCapture();
    } else {
      onClose();
    }
  };

  const handleRetrySessionEntry = useCallback(
    (entry: SessionCaptureEntry) => {
      if (!entry.mutationId || !onRetryMutation) return;
      void onRetryMutation(entry.mutationId);
    },
    [onRetryMutation]
  );

  // Derivar estado de sincronización en vivo desde la cola offline (SSOT)
  const resolvedSessionEntries = useMemo(() => {
    if (sessionEntries.length === 0) return sessionEntries;
    const isLocalDemo = isDemoMode();
    const queueById = new Map<string, OfflineMutation>();
    if (offlineQueue && offlineQueue.length > 0) {
      for (const m of offlineQueue) {
        queueById.set(m.id, m);
      }
    }
    return sessionEntries.map(entry => {
      if (isLocalDemo) {
        return entry.syncStatus === 'local' ? entry : { ...entry, syncStatus: 'local' as const };
      }
      if (!entry.mutationId) {
        return entry.syncStatus === 'synced' ? entry : { ...entry, syncStatus: 'synced' as const };
      }
      const queued = queueById.get(entry.mutationId);
      if (!queued) {
        return { ...entry, syncStatus: 'synced' as const, syncError: undefined };
      }
      const mappedStatus: SessionEntrySyncStatus =
        queued.status === 'failed'
          ? 'failed'
          : queued.status === 'syncing'
            ? 'syncing'
            : queued.status === 'completed'
              ? 'synced'
              : 'pending';
      return {
        ...entry,
        syncStatus: mappedStatus,
        syncError: queued.lastError,
      };
    });
  }, [sessionEntries, offlineQueue]);

  // Errores de validación provenientes del esquema completo (incluye campos ocultos)
  const formErrorEntries = useMemo(() => {
    if (!formErrors) return [];
    return Object.entries(formErrors).filter(([, msg]) => Boolean(msg));
  }, [formErrors]);
  const formErrorsSig = useMemo(
    () => (formErrorEntries.length > 0 ? formErrorEntries.map(([k, m]) => `${k}:${m}`).join('|') : null),
    [formErrorEntries]
  );
  const visibleFormErrorSummary = useMemo(() => {
    if (!formErrorsSig || dismissedFormErrorsSig === formErrorsSig) return null;
    const [firstKey, firstMsg] = formErrorEntries[0];
    const label = firstKey === '__event_category' ? 'Tipo de registro' : firstKey;
    const extraCount = formErrorEntries.length - 1;
    return extraCount > 0
      ? `${label}: ${firstMsg} (+${extraCount} más)`
      : `${label}: ${firstMsg}`;
  }, [formErrorEntries, formErrorsSig, dismissedFormErrorsSig]);

  const activeErrorMessage = validationError || visibleFormErrorSummary;
  const isHiddenFieldError = Boolean(!validationError && visibleFormErrorSummary);

  const isReadyToSave = Boolean(skuValue.trim() && selectedMm && selectedYyyy);

  return (
    <div
      data-testid="mobile-vencimiento-quick-capture"
      className="fixed inset-0 z-50 flex flex-col bg-[var(--app-canvas)] text-[var(--app-ink)] overflow-hidden"
    >
      {/* Top App Bar */}
      <header className="shrink-0 min-h-[52px] bg-[var(--app-chrome)] border-b border-[var(--app-border)] px-2 py-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Volver"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)] active:scale-95 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-base font-bold leading-tight truncate">
              {editingSessionId ? 'Editar captura' : 'Nuevo producto'}
            </h2>
            <p className="text-xs text-[var(--app-ink-muted)] truncate tabular-nums">
              {activeSheet?.title || 'VENCIMIENTOS'}
              {sessionEntries.length > 0 ? ` · ${sessionEntries.length} en sesión` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-pressed={isPdaMode}
            onClick={() => setIsPdaMode(prev => !prev)}
            className={`min-h-[40px] px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isPdaMode
                ? 'bg-emerald-600/15 dark:bg-emerald-500/20 border-emerald-600/40 dark:border-emerald-400/50 text-emerald-800 dark:text-emerald-200'
                : 'bg-[var(--app-surface)] border-[var(--app-border)] text-[var(--app-ink-muted)]'
            }`}
            title="Habilita lector hardware PDA y captura continua por gatillo"
          >
            <ScanBarcode className="w-4 h-4 shrink-0" />
            <span>PDA</span>
          </button>

          <button
            type="button"
            onClick={onSwitchToFullForm}
            className="min-h-[40px] px-2.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] hover:bg-[var(--app-chrome-hover)] text-xs font-semibold text-[var(--app-ink)] flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title="Cambiar a formulario completo con todos los campos"
          >
            <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            <span>Completo</span>
          </button>
        </div>
      </header>

      {/* Main Scrollable Form + Session List */}
      <form
        onSubmit={handleSubmitQuickSave}
        className="flex flex-col flex-1 min-h-0"
      >
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3"
        >
          {/* PDA Ready Control Strip */}
          {isPdaMode && (
            <div className="flex items-center justify-between gap-2 px-3 py-1 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] text-xs">
              <div className="flex items-center gap-2 min-w-0 text-[var(--app-ink-muted)]">
                <ScanBarcode className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="truncate font-medium">
                  Modo PDA activo · Gatillo listo
                </span>
              </div>
              <button
                type="button"
                aria-pressed={hideSoftKeyboard}
                onClick={() => {
                  setHideSoftKeyboard(prev => !prev);
                  skuInputRef.current?.focus();
                }}
                className={`min-h-[38px] px-2.5 rounded-md border text-xs font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer whitespace-nowrap ${
                  hideSoftKeyboard
                    ? 'bg-sky-600/15 dark:bg-sky-500/20 border-sky-600/40 dark:border-sky-400/50 text-sky-800 dark:text-sky-200'
                    : 'bg-[var(--app-contrast-well)] border-[var(--app-border)] text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
                }`}
                title="Oculta el teclado en pantalla cuando escaneas con láser PDA"
              >
                <Keyboard className="w-3.5 h-3.5 shrink-0" />
                <span>{hideSoftKeyboard ? 'Sin teclado' : 'Con teclado'}</span>
              </button>
            </div>
          )}

          {/* Persistent / Toggleable Camera Viewfinder */}
          {isCameraOpen && (
            <MobileQuickCameraPanel
              keepCameraOpen={keepCameraOpen}
              onToggleKeepCameraOpen={handleToggleKeepCamera}
              onCloseCamera={handleCloseCamera}
              onScanDecoded={handleScanDecoded}
            />
          )}

          {/* Validation / Feedback Banner */}
          {activeErrorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 px-3 py-2 text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2"
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="break-words">{activeErrorMessage}</span>
                  {isHiddenFieldError && (
                    <button
                      type="button"
                      onClick={onSwitchToFullForm}
                      className="block mt-1 underline underline-offset-2 font-bold text-rose-900 dark:text-rose-100 cursor-pointer"
                    >
                      Abrir formulario completo para corregirlo
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setValidationError(null);
                  if (formErrorsSig) setDismissedFormErrorsSig(formErrorsSig);
                }}
                aria-label="Cerrar error"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {lastScanFeedback && !activeErrorMessage && (
            <div className="rounded-lg border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="truncate">{lastScanFeedback}</span>
              </div>
              <button
                type="button"
                onClick={() => setLastScanFeedback(null)}
                aria-label="Ocultar aviso"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 1. SKU Input with embedded Camera Scan button */}
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="mobile-quick-sku"
                className="block text-sm font-semibold text-[var(--app-ink)]"
              >
                {cols.skuCol || 'SKU_VC'}
                <span className="text-sky-600 dark:text-sky-400 ml-0.5">*</span>
              </label>

              {isReadyToSave && (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300 tabular-nums">
                  Listo · {selectedMm}/{selectedYyyy}
                </span>
              )}
            </div>

            <div
              className={`flex items-center rounded-lg border bg-[var(--app-surface-elevated)] transition-colors ${
                validationError && !skuValue.trim()
                  ? 'border-rose-500 ring-2 ring-rose-500/20'
                  : 'border-[var(--app-border-strong)] focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/20'
              }`}
            >
              <input
                ref={skuInputRef}
                id="mobile-quick-sku"
                name={cols.skuCol}
                type="text"
                value={skuValue}
                onChange={handleSkuInputChange}
                onKeyDown={handleSkuInputKeyDown}
                inputMode={isPdaMode && hideSoftKeyboard ? 'none' : 'text'}
                enterKeyHint="done"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Ingresa o escanea el código"
                className="flex-1 min-w-0 bg-transparent px-3.5 py-2.5 text-base font-mono font-semibold tabular-nums text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] placeholder:font-sans placeholder:font-normal outline-none min-h-[50px]"
              />

              {skuValue && (
                <button
                  type="button"
                  onClick={() => {
                    applyUpdates({
                      [cols.skuCol]: '',
                      ...(cols.descCol ? { [cols.descCol]: '' } : {}),
                    });
                    skuInputRef.current?.focus();
                  }}
                  aria-label="Limpiar SKU"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--app-ink-muted)] hover:text-[var(--app-ink)] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                aria-pressed={isCameraOpen}
                aria-label={isCameraOpen ? 'Ocultar cámara' : 'Escanear con cámara'}
                onClick={() => setIsCameraOpen(prev => !prev)}
                className={`min-w-[48px] min-h-[48px] mr-0.5 flex items-center justify-center rounded-r-lg transition-colors cursor-pointer shrink-0 ${
                  isCameraOpen
                    ? 'bg-sky-600/15 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300'
                    : 'text-[var(--app-ink-muted)] hover:text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)]'
                }`}
              >
                <QrCode className="w-5 h-5" />
              </button>
            </div>

            {skuValue.trim().length > 0 && (masterSummary || resolvedDescriptor) ? (
              <div
                data-testid="mobile-catalog-descriptor"
                className="rounded-lg border border-sky-500/35 dark:border-sky-400/35 bg-sky-500/8 dark:bg-sky-500/12 px-3 py-2 flex items-start gap-2"
              >
                <PackageCheck className="w-4 h-4 shrink-0 mt-0.5 text-sky-700 dark:text-sky-300" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold leading-snug text-[var(--app-ink)] line-clamp-2">
                    {resolvedDescriptor || 'Producto en catálogo sin descriptor'}
                  </p>
                  {(masterSummary?.provider ||
                    masterSummary?.category ||
                    (masterSummary?.sku && masterSummary.sku !== skuValue.trim())) && (
                    <p className="text-xs text-[var(--app-ink-muted)] truncate mt-0.5">
                      {[
                        masterSummary?.provider,
                        masterSummary?.category,
                        masterSummary?.sku && masterSummary.sku !== skuValue.trim()
                          ? `SKU ${masterSummary.sku}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>
            ) : skuValue.trim().length > 0 ? (
              <p className="text-xs text-[var(--app-ink-muted)] truncate">
                Código no encontrado en catálogo · selecciona mes y año
              </p>
            ) : null}
          </div>

          {/* 2. 12 Month Buttons (01 - 12) */}
          <QuickMonthGrid
            selectedMm={selectedMm}
            onSelectMonth={handleSelectMonth}
          />

          {/* 3. Quick Year Buttons (2027 & 2028) */}
          <QuickYearGrid
            selectedYyyy={selectedYyyy}
            onSelectYear={handleSelectYear}
          />

          {existingDuplicateMatch && (
            <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Este producto y vencimiento ya existen · se sumará al guardar</span>
            </p>
          )}

          {/* 4. Session Capture List (Edit, Delete & Live Sync Status) */}
          <MobileSessionCaptureList
            entries={resolvedSessionEntries}
            editingSessionId={editingSessionId}
            deletingSessionId={deletingSessionId}
            isSaving={isSaving}
            hasDeleteHandler={Boolean(onDeleteItem)}
            onEditEntry={handleStartEditSessionEntry}
            onDeleteEntry={handleDeleteSessionEntry}
            onRetryEntry={onRetryMutation ? handleRetrySessionEntry : undefined}
          />
        </div>

        {/* Sticky Thumb-Zone Footer Actions (Cancel | Save) */}
        <footer className="shrink-0 border-t border-[var(--app-border)] bg-[var(--app-chrome)] px-3.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={isSaving}
            onClick={handleCancelAction}
            className="min-h-[46px] rounded-xl border border-[var(--app-border-strong)] bg-[var(--app-surface)] hover:bg-[var(--app-chrome-hover)] font-semibold text-sm text-[var(--app-ink)] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            {editingSessionId ? 'Cancelar edición' : 'Cancelar'}
          </button>

          <button
            type="submit"
            disabled={isSaving}
            className={`min-h-[46px] rounded-xl font-bold text-sm text-white shadow-sm flex items-center justify-center gap-2 transition-colors active:scale-[0.99] disabled:opacity-50 cursor-pointer whitespace-nowrap ${
              isReadyToSave
                ? 'bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400'
                : 'bg-sky-600/85 hover:bg-sky-600 dark:bg-sky-500/85 dark:hover:bg-sky-500'
            }`}
          >
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {isSaving
                ? 'Guardando...'
                : editingSessionId
                  ? 'Actualizar'
                  : 'Guardar'}
            </span>
          </button>
        </footer>
      </form>
    </div>
  );
};
