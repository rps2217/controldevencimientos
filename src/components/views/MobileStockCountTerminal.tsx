import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  ArrowLeft,
  ScanBarcode,
  Search,
  Minus,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
  Zap,
  RefreshCw,
  X,
  CheckCircle2,
  MapPin,
  ChevronDown,
  ShieldAlert,
  Lock,
  Unlock,
  Cloud,
  CloudOff,
  Loader2,
  AlertTriangle,
  PackageCheck,
  Info,
  Layers,
  Package,
  ChevronRight,
  ArrowRight,
} from 'lucide-react';
import type { StockCountEntry, StockCountSession } from '../../types';
import type { GroupedSkuEntry } from '../../utils/countAggregation';
import type { MasterCatalogIndex } from '../../utils/referenceResolver';
import { formatLocaleNumber } from '../../utils/pureCalculations';
import { playBeep } from '../../utils/stockCountUtils';
import { useBarcodeScanner } from '../../hooks/useBarcodeScanner';
import { MobileExpiryPrompt } from './MobileExpiryPrompt';

export interface MobileStockCountTerminalProps {
  currentSession: StockCountSession;
  sessions: StockCountSession[];
  onSelectSession: (sessionId: string) => void;
  activeLocation: string;
  onChangeLocation: (newLoc: string) => void;
  isLocationLocked?: boolean;
  onToggleLocationLock?: () => void;
  lastScannedItem: (StockCountEntry & { totalAcumulado: number; scanCount: number }) | null;
  onCommitScan: (sku: string, qty: number, mm?: string, yyyy?: string, isOmitted?: boolean) => void;
  onIncrementSku: (sku: string) => void;
  onDecrementSku: (sku: string) => void;
  onSetSkuQuantity: (sku: string, targetQty: number) => void;
  onUndoLastEntry: () => void;
  groupedSkuEntries: GroupedSkuEntry[];
  pendingItems: Array<{
    sku: string;
    descripcion: string;
    teorico: number;
  }>;
  theoreticalItemsMap?: Map<string, number>;
  masterCatalogIndex: MasterCatalogIndex;
  showToast: (message: string, type?: 'success' | 'error' | 'warning' | 'info', title?: string) => void;
  yearsList: string[];
  expiryPromptSku: string | null;
  setExpiryPromptSku: (sku: string | null) => void;
  tempMm: string;
  setTempMm: (mm: string) => void;
  tempYyyy: string;
  setTempYyyy: (yyyy: string) => void;
  onBackToSessions: () => void;
  onGoToReconciliation: () => void;
  onFinalizeSession: () => void;
  onFinishFurnitureAndNext?: () => void;
  onRemoveSkuAllEntries?: (sku: string, desc?: string) => void;
  onCompletePendingWithZeros?: () => void;
  onApplyMovementAdjust?: (sku: string, value: number) => void;
  lastCloudSyncDate?: string | null;
  isSyncingCloud?: boolean;
  onCloudSync?: () => void;
}

const MULTIPLIER_OPTIONS = [1, 5, 6, 10, 12, 20, 50];
const INLINE_SCANNER_ID = 'mobile-inline-count-scanner';


export const MobileStockCountTerminal: React.FC<MobileStockCountTerminalProps> = ({
  currentSession,
  sessions,
  onSelectSession,
  activeLocation,
  onChangeLocation,
  isLocationLocked = false,
  onToggleLocationLock,
  lastScannedItem,
  onCommitScan,
  onIncrementSku,
  onDecrementSku,
  onSetSkuQuantity,
  onUndoLastEntry,
  groupedSkuEntries,
  pendingItems,
  theoreticalItemsMap,
  masterCatalogIndex,
  showToast,
  yearsList,
  expiryPromptSku,
  setExpiryPromptSku,
  tempMm,
  setTempMm,
  tempYyyy,
  setTempYyyy,
  onBackToSessions,
  onGoToReconciliation,
  onFinalizeSession,
  onFinishFurnitureAndNext,
  onRemoveSkuAllEntries,
  onCompletePendingWithZeros,
  onApplyMovementAdjust,
  lastCloudSyncDate,
  isSyncingCloud = false,
  onCloudSync,
}) => {
  const isBlind = currentSession.modo === 'BLIND';

  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [searchInput, setSearchInput] = useState<string>('');
  const [multiplier, setMultiplier] = useState<number>(1);
  const [showMultiplierMenu, setShowMultiplierMenu] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'COUNTED' | 'PENDING'>('COUNTED');
  const [editingSku, setEditingSku] = useState<string | null>(null);
  const [editingQtyValue, setEditingQtyValue] = useState<string>('');
  const [isEditingLocation, setIsEditingLocation] = useState<boolean>(false);
  const [tempLocation, setTempLocation] = useState<string>(activeLocation || currentSession.ubicacion || '');
  const [highlightPulse, setHighlightPulse] = useState<boolean>(false);
  const [pendingCommitQty, setPendingCommitQty] = useState<number>(1);
  const [movementSku, setMovementSku] = useState<string | null>(null);
  const [movementValue, setMovementValue] = useState<string>('');
  const [visibleCount, setVisibleCount] = useState<number>(80);
  const [recentLotsBySku, setRecentLotsBySku] = useState<Record<string, Array<{ mm: string; yyyy: string }>>>({});

  // Cargar lotes recientes por sesión (mitiga reasignación de lote incorrecto en reescaneos)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`stock_count_recent_lots_${currentSession.id}`);
      if (raw) {
        setRecentLotsBySku(JSON.parse(raw));
        return;
      }
    } catch {
      // ignore
    }
    // Semilla desde conteos existentes (si no hay cache local)
    const seed: Record<string, Array<{ mm: string; yyyy: string }>> = {};
    for (const c of currentSession.conteos) {
      if (!c.mm || !c.yyyy) continue;
      const arr = seed[c.sku] || [];
      if (!arr.some(l => l.mm === c.mm && l.yyyy === c.yyyy)) arr.push({ mm: c.mm, yyyy: c.yyyy });
      seed[c.sku] = arr.slice(0, 4);
    }
    setRecentLotsBySku(seed);
  }, [currentSession.id]); // solo al cambiar sesión; evita pisar selección en memoria

  useEffect(() => {
    try {
      localStorage.setItem(`stock_count_recent_lots_${currentSession.id}`, JSON.stringify(recentLotsBySku));
    } catch {
      // ignore quota/private mode
    }
  }, [recentLotsBySku, currentSession.id]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [lastFeedback, setLastFeedback] = useState<{ tone: 'success' | 'warning' | 'info'; text: string } | null>(null);

  // Visual highlight transition on the #1 row whenever a new scan lands
  useEffect(() => {
    if (!lastScannedItem) return;
    setHighlightPulse(true);
    const t = setTimeout(() => setHighlightPulse(false), 320);
    return () => clearTimeout(t);
  }, [lastScannedItem?.id]);

  // Auto-ocultar feedback breve
  useEffect(() => {
    if (!lastFeedback) return;
    const t = setTimeout(() => setLastFeedback(null), 2200);
    return () => clearTimeout(t);
  }, [lastFeedback]);

  const rememberLot = (sku: string, mm?: string, yyyy?: string) => {
    if (!mm || !yyyy) return;
    setRecentLotsBySku(prev => {
      const current = prev[sku] || [];
      const next = [{ mm, yyyy }, ...current.filter(l => !(l.mm === mm && l.yyyy === yyyy))].slice(0, 4);
      return { ...prev, [sku]: next };
    });
  };

  // Process barcode / manual SKU commit with expiry check if session requires it
  const processCode = (rawCode: string, qtyOverride?: number) => {
    const cleanSku = rawCode.trim();
    if (!cleanSku) return;

    const qty = qtyOverride ?? multiplier;
    const inCatalog = !!masterCatalogIndex.getBySku(cleanSku) || (theoreticalItemsMap?.has(cleanSku) ?? false);
    const inScope = !currentSession.skuScope || currentSession.skuScope.length === 0 || currentSession.skuScope.includes(cleanSku);

    if (currentSession.requiereVencimiento) {
      const previousMatch = currentSession.conteos.find(c => c.sku === cleanSku && c.mm && c.yyyy);
      if (previousMatch) {
        // Mitigación: si ya existe vencimiento, pedimos confirmación rápida (usar último / otro / sin fecha)
        // para evitar asignar lote equivocado en el mismo SKU.
        setPendingCommitQty(qty);
        setExpiryPromptSku(cleanSku);
        setTempMm(previousMatch.mm || '');
        setTempYyyy(previousMatch.yyyy || '');
        rememberLot(cleanSku, previousMatch.mm, previousMatch.yyyy);
        setLastFeedback({ tone: 'info', text: `${cleanSku} · lote previo ${previousMatch.mm}/${previousMatch.yyyy}. Confirma.` });
        return;
      } else {
        const remembered = (recentLotsBySku[cleanSku] || [])[0];
        setPendingCommitQty(qty);
        setExpiryPromptSku(cleanSku);
        setTempMm(remembered?.mm || '');
        setTempYyyy(remembered?.yyyy || '');
        setLastFeedback({ tone: 'info', text: remembered ? `${cleanSku} · confirma lote ${remembered.mm}/${remembered.yyyy} o cámbialo.` : `${cleanSku} · selecciona vencimiento` });
      }
    } else {
      onCommitScan(cleanSku, qty, undefined, undefined, false);
      if (!inScope) {
        setLastFeedback({ tone: 'warning', text: `${cleanSku} · fuera de alcance (+${qty})` });
      } else if (!inCatalog) {
        setLastFeedback({ tone: 'warning', text: `${cleanSku} · no catalogado (+${qty})` });
      } else {
        setLastFeedback({ tone: 'success', text: `${cleanSku} · +${qty}` });
      }
      if (multiplier !== 1) setMultiplier(1);
    }
  };

  // Inline live camera scanner (pauses cleanly when toggled off or when expiry sheet is open)
  const {
    status: scannerStatus,
    error: scannerError,
    cameras,
    selectedCameraId,
    torchOn,
    hasTorch,
    start: startCamera,
    switchCamera,
    toggleTorch,
  } = useBarcodeScanner({
    elementId: INLINE_SCANNER_ID,
    active: isCameraOpen && !expiryPromptSku,
    repeatWindowMs: 1100,
    throttleMs: 350,
    qrbox: (viewfinderWidth, viewfinderHeight) => ({
      width: Math.max(160, Math.floor(viewfinderWidth * 0.85)),
      height: Math.max(84, Math.floor(viewfinderHeight * 0.6)),
    }),
    aspectRatio: 1.5,
    onScan: (decodedCode) => {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try { navigator.vibrate(25); } catch {}
      }
      processCode(decodedCode);
    },
  });

  // Catalog search results for manual SKU / description autocomplete (debounced for mobile perf)
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 120);
    return () => clearTimeout(t);
  }, [searchInput]);

  const catalogResults = useMemo(() => {
    if (debouncedSearch.length < 2) return [];
    return masterCatalogIndex.search(debouncedSearch, 8);
  }, [debouncedSearch, masterCatalogIndex]);

  const totalUnits = useMemo(
    () => currentSession.conteos.reduce((acc, item) => acc + item.cantidad, 0),
    [currentSession.conteos]
  );

  const lotCountBySku = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const c of currentSession.conteos) {
      if (!c.mm || !c.yyyy) continue;
      const set = map.get(c.sku) || new Set<string>();
      set.add(`${c.mm}/${c.yyyy}`);
      map.set(c.sku, set);
    }
    const out = new Map<string, number>();
    for (const [sku, set] of map.entries()) out.set(sku, set.size);
    return out;
  }, [currentSession.conteos]);

  const recentLocations = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of currentSession.conteos) {
      const loc = (c.ubicacion || '').trim();
      if (!loc) continue;
      const key = loc.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(loc);
      if (out.length >= 4) break;
    }
    return out;
  }, [currentSession.conteos]);

  useEffect(() => {
    setVisibleCount(80);
  }, [currentSession.id, activeTab]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;

    const exact = masterCatalogIndex.getBySku(q);
    if (exact) {
      processCode(exact.sku);
      setSearchInput('');
      return;
    }

    if (/^[0-9A-Za-z._-]{3,}$/.test(q) && catalogResults.length === 0) {
      processCode(q);
      setSearchInput('');
      return;
    }

    if (catalogResults.length === 1) {
      processCode(catalogResults[0].sku);
      setSearchInput('');
      return;
    }

    if (catalogResults.length === 0) {
      processCode(q);
      setSearchInput('');
    }
  };

  const beginEditQty = (sku: string, currentQty: number) => {
    setEditingSku(sku);
    setEditingQtyValue(String(currentQty));
  };

  const commitQtyEdit = (sku: string, currentQty: number) => {
    const trimmed = editingQtyValue.trim();
    setEditingSku(null);
    if (!trimmed) return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const rounded = Math.round(parsed);
    if (rounded !== currentQty) {
      onSetSkuQuantity(sku, rounded);
    }
  };

  const handleSaveLocation = () => {
    const clean = tempLocation.trim();
    if (clean) {
      onChangeLocation(clean);
      showToast(`Ubicación actualizada: ${clean}`, 'info');
    }
    setIsEditingLocation(false);
  };

  const scopeProgressPercent = useMemo(() => {
    if (!currentSession.skuScope || currentSession.skuScope.length === 0) return 0;
    const countedInScope = groupedSkuEntries.filter(g => currentSession.skuScope?.includes(g.sku)).length;
    return Math.min(100, Math.round((countedInScope / currentSession.skuScope.length) * 100));
  }, [currentSession.skuScope, groupedSkuEntries]);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 select-none">
      {/* ================================================================= */}
      {/* COMPACT INDUSTRIAL TOP BAR (52px)                                 */}
      {/* ================================================================= */}
      <header className="shrink-0 bg-slate-900 dark:bg-slate-950 text-white border-b border-slate-800 pl-1.5 pr-1 py-1 flex items-center gap-1">
        <button
          type="button"
          onClick={onBackToSessions}
          className="w-11 h-11 flex items-center justify-center rounded-xl text-slate-200 hover:bg-slate-800 active:scale-95 transition-transform cursor-pointer shrink-0"
          aria-label="Volver a sesiones"
          title="Volver a Muebles"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="flex-1 min-w-0 px-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400 shrink-0">
              {isBlind ? 'A ciegas' : 'Contra doc.'}
            </span>
            <span className="w-1 h-1 rounded-full bg-slate-600 shrink-0" />
            <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500 truncate">
              Conteo de stock
            </span>
          </div>

          {sessions.length > 1 ? (
            <div className="relative flex items-center min-w-0 mt-0.5">
              <select
                value={currentSession.id}
                onChange={(e) => onSelectSession(e.target.value)}
                aria-label="Cambiar mueble o sesión"
                className="appearance-none w-full bg-transparent text-base font-bold leading-tight tracking-tight text-white pr-5 py-0 outline-none truncate cursor-pointer"
              >
                {sessions.map(s => (
                  <option key={s.id} value={s.id} className="bg-slate-900 text-white">
                    {s.nombre}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-0 shrink-0" />
            </div>
          ) : (
            <h1 className="text-sm font-bold leading-tight tracking-tight truncate mt-0.5">
              {currentSession.nombre}
            </h1>
          )}
        </div>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setSoundEnabled(prev => !prev)}
            className="w-11 h-11 flex items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800 active:scale-95 transition-transform cursor-pointer"
            aria-label={soundEnabled ? 'Silenciar sonido' : 'Activar sonido'}
            title={soundEnabled ? 'Sonido activo' : 'Silenciado'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
          </button>

          <button
            type="button"
            onClick={() => {
              onUndoLastEntry();
              if (soundEnabled) playBeep('skip');
            }}
            disabled={currentSession.conteos.length === 0}
            className="w-11 h-11 flex items-center justify-center rounded-xl text-slate-200 hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none active:scale-95 transition-transform cursor-pointer"
            aria-label="Deshacer última lectura"
            title="Deshacer última lectura"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsCameraOpen(prev => !prev)}
            className={`w-11 h-11 flex items-center justify-center rounded-xl active:scale-95 transition-colors cursor-pointer ${
              isCameraOpen
                ? 'bg-blue-600 text-white shadow-sm shadow-blue-900/40'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
            aria-label={isCameraOpen ? 'Ocultar cámara' : 'Abrir cámara'}
            title={isCameraOpen ? 'Ocultar cámara' : 'Activar cámara'}
          >
            <ScanBarcode className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* ================================================================= */}
      {/* SESSION REFERENCE LINE (Location, lock, sync, expiry)             */}
      {/* ================================================================= */}
      <div className="px-3 py-1.5 flex items-center justify-between gap-2 shrink-0 bg-slate-50/90 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-800/80">
        {isEditingLocation ? (
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <input
              type="text"
              value={tempLocation}
              onChange={(e) => setTempLocation(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveLocation();
                if (e.key === 'Escape') setIsEditingLocation(false);
              }}
              placeholder="Pasillo o Mueble..."
              autoFocus
              className="flex-1 h-10 min-w-0 px-2.5 text-base font-mono bg-white dark:bg-slate-900 border border-blue-500 rounded-lg text-slate-900 dark:text-white outline-none"
            />
            <button
              type="button"
              onClick={handleSaveLocation}
              className="h-10 px-3 bg-blue-600 text-white text-xs font-bold rounded-lg cursor-pointer active:scale-95 transition-transform"
            >
              OK
            </button>
            <button
              type="button"
              onClick={() => setIsEditingLocation(false)}
              className="h-10 px-2 text-xs font-semibold text-slate-500 dark:text-slate-400 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                if (isLocationLocked) {
                  showToast('Ubicación fijada. Desbloquéala para cambiarla.', 'info');
                  return;
                }
                setTempLocation(activeLocation || currentSession.ubicacion || currentSession.nombre);
                setIsEditingLocation(true);
              }}
              className="min-w-0 flex items-center gap-1.5 h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer active:scale-[0.98] transition-transform"
              title={isLocationLocked ? 'Ubicación fijada' : 'Toca para editar ubicación o mueble'}
              aria-label="Editar ubicación actual"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0 text-blue-500 dark:text-blue-400" />
              <span className="truncate text-[11px] font-mono font-semibold">
                {activeLocation || currentSession.ubicacion || currentSession.nombre}
              </span>
            </button>
            {onToggleLocationLock && (
              <button
                type="button"
                onClick={onToggleLocationLock}
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 cursor-pointer transition-colors active:scale-95 ${
                  isLocationLocked
                    ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                    : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                }`}
                aria-label={isLocationLocked ? 'Desbloquear ubicación' : 'Bloquear ubicación'}
                title={isLocationLocked ? 'Ubicación fijada (desbloquear)' : 'Fijar ubicación para evitar cambios accidentales'}
              >
                {isLocationLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {currentSession.requiereVencimiento && (
            <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-1 rounded-md bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              Vence
            </span>
          )}
          {onCloudSync && (
            <button
              type="button"
              onClick={onCloudSync}
              disabled={isSyncingCloud}
              className="h-9 pl-2 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-60 active:scale-95 transition-transform"
              title={lastCloudSyncDate ? `Última sync: ${lastCloudSyncDate}` : 'Sincronizar nube'}
              aria-label="Sincronizar con nube"
            >
              {isSyncingCloud
                ? <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                : lastCloudSyncDate
                  ? <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  : <CloudOff className="w-3.5 h-3.5 text-slate-400" />}
              <span className="text-[10px] font-bold uppercase tracking-wide">
                {isSyncingCloud ? 'Sync' : lastCloudSyncDate ? 'Sync' : 'Nube'}
              </span>
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isSyncingCloud ? 'bg-blue-500 animate-pulse' : lastCloudSyncDate ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
                aria-hidden="true"
              />
            </button>
          )}
        </div>
      </div>

      {/* Ubicaciones recientes (quick chips) */}
      {!isEditingLocation && recentLocations.length > 0 && (
        <div className="px-3.5 py-1.5 border-b border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-950 flex items-center gap-1.5 overflow-x-auto shrink-0">
          <span className="text-[10px] font-semibold text-slate-400 shrink-0">Ubic.:</span>
          {recentLocations.map((loc) => (
            <button
              key={loc}
              type="button"
              onClick={() => {
                if (isLocationLocked) {
                  showToast('Ubicación fijada. Desbloquéala para cambiarla.', 'info');
                  return;
                }
                onChangeLocation(loc);
                showToast(`Ubicación: ${loc}`, 'info');
              }}
              className={`min-h-[30px] px-2.5 rounded-full border text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                (activeLocation || '').trim().toLowerCase() === loc.toLowerCase()
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {loc}
            </button>
          ))}
        </div>
      )}

      {/* ================================================================= */}
      {/* COLLAPSIBLE INLINE LIVE CAMERA VIEWFINDER                         */}
      {/* ================================================================= */}
      {isCameraOpen && (
        <div className="mx-3 mt-1 mb-1 rounded-xl overflow-hidden bg-slate-950 relative h-44 shrink-0 border border-slate-200 dark:border-slate-800">
          <div
            id={INLINE_SCANNER_ID}
            className="w-full h-full [&_video]:w-full [&_video]:h-full [&_video]:object-cover"
          />

          {/* Industrial Horizontal Red Laser Reticle */}
          {scannerStatus === 'RUNNING' && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-[84%] h-[62%] border border-white/25 rounded-lg relative flex items-center justify-center shadow-[0_0_0_999px_rgba(2,6,23,0.32)]">
                <div className="w-full h-[2px] bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]" />
              </div>
            </div>
          )}

          {/* Torch & Camera Switch Overlay */}
          {(hasTorch || cameras.length > 1) && (
            <div className="absolute top-2 right-2 flex items-center gap-1.5 z-10">
              {cameras.length > 1 && (
                <button
                  type="button"
                  onClick={() => void switchCamera()}
                  className="w-10 h-10 rounded-full bg-slate-950/65 text-white border border-white/15 flex items-center justify-center active:scale-95 cursor-pointer"
                  aria-label="Cambiar cámara"
                  title="Cambiar cámara"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              )}
              {hasTorch && (
                <button
                  type="button"
                  onClick={() => void toggleTorch()}
                  className={`w-10 h-10 rounded-full border flex items-center justify-center active:scale-95 cursor-pointer ${
                    torchOn
                      ? 'bg-amber-500 border-amber-300 text-slate-950'
                      : 'bg-slate-950/65 border-white/15 text-white'
                  }`}
                  aria-label="Linterna"
                  title="Linterna"
                >
                  <Zap className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Starting overlay */}
          {scannerStatus === 'STARTING' && (
            <div className="absolute inset-0 bg-slate-950/85 flex flex-col items-center justify-center text-white gap-2">
              <RefreshCw className="w-6 h-6 animate-spin text-blue-400" />
              <span className="text-xs font-medium text-slate-300">Iniciando cámara...</span>
            </div>
          )}

          {/* Camera unavailable / permission error graceful fallback */}
          {scannerStatus === 'ERROR' && (
            <div className="absolute inset-0 bg-slate-900/95 flex flex-col items-center justify-center p-4 text-center text-white gap-2">
              <ShieldAlert className="w-6 h-6 text-amber-400 shrink-0" />
              <p className="text-xs text-slate-300 line-clamp-2 max-w-xs">{scannerError}</p>
              <div className="flex items-center gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => void startCamera(selectedCameraId || undefined)}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Reintentar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsCameraOpen(false);
                    setTimeout(() => searchInputRef.current?.focus(), 60);
                  }}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Usar Láser / Manual
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SEARCH / MANUAL SKU + MULTIPLIER + TOTALS STRIP                   */}
      {/* ================================================================= */}
      <div className="px-3 pt-1.5 pb-2 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 shrink-0 relative z-20">
        {lastFeedback && (
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className={`mb-2 flex items-center gap-2 rounded-xl border border-l-4 px-3 py-2 text-xs font-semibold shadow-sm ${
              lastFeedback.tone === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 border-l-emerald-500 text-emerald-800 dark:text-emerald-300'
                : lastFeedback.tone === 'warning'
                ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 border-l-amber-500 text-amber-800 dark:text-amber-300'
                : 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 border-l-blue-500 text-blue-800 dark:text-blue-300'
            }`}
          >
            <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
              lastFeedback.tone === 'success'
                ? 'bg-emerald-100 dark:bg-emerald-900/60'
                : lastFeedback.tone === 'warning'
                ? 'bg-amber-100 dark:bg-amber-900/60'
                : 'bg-blue-100 dark:bg-blue-900/60'
            }`}>
              {lastFeedback.tone === 'success' ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : lastFeedback.tone === 'warning' ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <Info className="w-3.5 h-3.5" />
              )}
            </span>
            <span className="truncate font-mono tabular-nums">{lastFeedback.text}</span>
          </div>
        )}
        <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
          <div className="flex-1 min-w-0 relative flex items-center h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 focus-within:border-blue-500 dark:focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-500/15 transition-colors">
            <Search className="w-4 h-4 ml-3 text-slate-400 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar SKU o producto..."
              autoComplete="off"
              enterKeyHint="search"
              className="w-full h-full pl-2 pr-10 bg-transparent text-base font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 dark:hover:text-slate-200 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Compact Multiplier Button */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowMultiplierMenu(prev => !prev)}
              className={`h-11 min-w-[48px] px-2.5 rounded-xl border text-sm font-mono tabular-nums font-bold cursor-pointer transition-colors active:scale-95 ${
                multiplier > 1
                  ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-500 text-blue-700 dark:text-blue-300'
                  : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
              title="Multiplicador por bulto o caja"
              aria-label={`Multiplicador actual x${multiplier}`}
            >
              ×{multiplier}
            </button>

            {showMultiplierMenu && (
              <div className="absolute right-0 top-full mt-1.5 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-30 flex items-center gap-1">
                {MULTIPLIER_OPTIONS.map(val => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setMultiplier(val);
                      setShowMultiplierMenu(false);
                    }}
                    className={`min-w-[38px] h-9 px-2 rounded-lg font-mono tabular-nums text-xs font-bold cursor-pointer ${
                      multiplier === val
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    ×{val}
                  </button>
                ))}
              </div>
            )}
          </div>
        </form>

        {/* Mini totals + pendientes toggle */}
        <div className="mt-1.5 flex items-center gap-1.5 overflow-x-auto">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 shrink-0">
            <Layers className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
            <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">SKUs</span>
            <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">{groupedSkuEntries.length}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 shrink-0">
            <Package className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
            <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Unid.</span>
            <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">{formatLocaleNumber(totalUnits)}</span>
          </div>
          {!isBlind && (
            <button
              type="button"
              onClick={() => setActiveTab(prev => (prev === 'COUNTED' ? 'PENDING' : 'COUNTED'))}
              className={`ml-auto flex items-center gap-1.5 rounded-lg border px-2.5 py-1 shrink-0 cursor-pointer transition-colors active:scale-95 ${
                activeTab === 'PENDING'
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
              }`}
              aria-pressed={activeTab === 'PENDING'}
            >
              <PackageCheck className="w-3.5 h-3.5" />
              <span className="text-[10px] font-bold uppercase tracking-wide">
                {activeTab === 'PENDING' ? 'Contados' : 'Pendientes'}
              </span>
              <span className={`min-w-[18px] px-1 rounded-full text-[10px] font-bold tabular-nums ${
                activeTab === 'PENDING'
                  ? 'bg-white/20 text-white'
                  : 'bg-blue-600 text-white'
              }`}>
                {activeTab === 'PENDING' ? groupedSkuEntries.length : pendingItems.length}
              </span>
            </button>
          )}
        </div>

        {/* Catalog Autocomplete Dropdown */}
        {catalogResults.length > 0 && (
          <div className="absolute left-3 right-3 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {catalogResults.map(prod => (
              <button
                key={prod.sku}
                type="button"
                onClick={() => {
                  processCode(prod.sku);
                  setSearchInput('');
                }}
                className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-mono tabular-nums font-bold text-xs text-blue-600 dark:text-blue-400">
                    {prod.sku}
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-200 truncate mt-0.5">
                    {prod.name}
                  </div>
                </div>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 shrink-0 font-mono tabular-nums">
                  +{multiplier}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Scope + pending quick actions */}
      <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0">
        {currentSession.skuScope && currentSession.skuScope.length > 0 ? (
          <div className="flex flex-1 min-w-0 items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 shrink-0">
              Alcance
              <span className="tabular-nums text-slate-900 dark:text-white">
                {groupedSkuEntries.filter(g => currentSession.skuScope?.includes(g.sku)).length}/{currentSession.skuScope.length}
              </span>
            </span>
            <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden min-w-[32px]">
              <div className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-300" style={{ width: `${scopeProgressPercent}%` }} />
            </div>
            <span className="text-[10px] font-bold tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {scopeProgressPercent}%
            </span>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
            {isBlind ? 'Conteo a ciegas' : 'Conteo contra documento'}
          </span>
        )}
        {!isBlind && pendingItems.length > 0 && onCompletePendingWithZeros && (
          <button
            type="button"
            onClick={onCompletePendingWithZeros}
            className="ml-auto min-h-[36px] px-2.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95 transition-transform"
            title="Registrar pendientes como cantidad 0"
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span className="tabular-nums">Completar 0 ({pendingItems.length})</span>
          </button>
        )}
      </div>

      {/* ================================================================= */}
      {/* HERO LIFO SCANNED PRODUCT LIST (Last Scanned Always Row #1)       */}
      {/* ================================================================= */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-4 bg-white dark:bg-slate-950">
        {activeTab === 'PENDING' && !isBlind ? (
          pendingItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center mb-3">
                <PackageCheck className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Todo contabilizado
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-[240px]">
                No quedan productos pendientes por contar en este mueble.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('COUNTED')}
                className="mt-4 min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                Ver contados ({groupedSkuEntries.length})
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {pendingItems.slice(0, visibleCount).map(item => (
                <div
                  key={item.sku}
                  className="px-3 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono tabular-nums font-bold text-[15px] tracking-tight text-slate-900 dark:text-slate-100 rounded-md bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 truncate">
                        {item.sku}
                      </span>
                      <span className="ml-auto inline-flex items-center gap-1 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300 shrink-0">
                        Teórico
                        <span className="font-mono tabular-nums">{formatLocaleNumber(item.teorico)}</span>
                      </span>
                    </div>
                    <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300 leading-snug line-clamp-2 mt-1">
                      {item.descripcion}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      processCode(item.sku, 1);
                      setActiveTab('COUNTED');
                    }}
                    className="h-11 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shrink-0 cursor-pointer active:scale-95 transition-transform flex items-center gap-1 shadow-sm shadow-blue-600/20"
                  >
                    <Plus className="w-4 h-4" />
                    Contar
                  </button>
                </div>
              ))}
              {pendingItems.length > visibleCount && (
                <div className="p-3">
                  <button
                    type="button"
                    onClick={() => setVisibleCount(v => v + 80)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Mostrar más ({pendingItems.length - visibleCount} pendientes)
                  </button>
                </div>
              )}
            </div>
          )
        ) : groupedSkuEntries.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center text-slate-500 dark:text-slate-400">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-center mb-3">
              <ScanBarcode className="w-7 h-7 text-blue-500 dark:text-blue-400" />
            </div>
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Listo para pistolear
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
              Apunta la cámara al código de barras o busca un SKU arriba. Cada producto escaneado aparecerá aquí primero.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {groupedSkuEntries.slice(0, visibleCount).map((item, idx) => {
              const isTopRecent = idx === 0;
              const isUncatalogued = !masterCatalogIndex.getBySku(item.sku) && !(theoreticalItemsMap && theoreticalItemsMap.has(item.sku));
              const teoricoVal = !isBlind && theoreticalItemsMap ? (theoreticalItemsMap.get(item.sku) ?? 0) : null;
              const isEditingThis = editingSku === item.sku;

              let pressTimer: ReturnType<typeof setTimeout> | null = null;
              const startPress = () => {
                pressTimer = setTimeout(() => {
                  if (onRemoveSkuAllEntries) {
                    onRemoveSkuAllEntries(item.sku, item.descripcion);
                  }
                }, 600);
              };
              const clearPress = () => {
                if (pressTimer) {
                  clearTimeout(pressTimer);
                  pressTimer = null;
                }
              };

              return (
                <div
                  key={item.sku}
                  onMouseDown={(e) => { if ((e.target as HTMLElement).closest('button,input')) return; startPress(); }}
                  onMouseUp={clearPress}
                  onMouseLeave={clearPress}
                  onTouchStart={(e) => { if ((e.target as HTMLElement).closest('button,input')) return; startPress(); }}
                  onTouchEnd={clearPress}
                  onTouchCancel={clearPress}
                  title="Mantén presionado para eliminar el producto"
                  className={`px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors duration-300 select-none ${
                    isTopRecent
                      ? highlightPulse
                        ? 'bg-emerald-50 dark:bg-emerald-950/35'
                        : 'bg-blue-50/70 dark:bg-blue-950/25'
                      : 'bg-white dark:bg-slate-950'
                  }`}
                >
                  {/* Left: SKU + Theoretical (non-blind) + Description */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                      <span className="font-mono tabular-nums font-bold text-[15px] text-slate-900 dark:text-slate-50 tracking-tight truncate max-w-full">
                        {item.sku}
                      </span>
                      {isTopRecent && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white shrink-0 shadow-sm">
                          <span className="w-1 h-1 rounded-full bg-white" aria-hidden="true" />
                          Último
                        </span>
                      )}
                      {item.mm && item.yyyy && (
                        <span className="inline-flex items-center rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 text-[10px] font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300 shrink-0">
                          {item.mm}/{item.yyyy}
                        </span>
                      )}

                      {!isBlind && teoricoVal !== null && (
                        <span
                          className="ml-auto text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0"
                          title="Stock teórico ERP"
                        >
                          <span className="text-[9px] font-sans font-bold uppercase tracking-wide">Teo.</span>{' '}
                          {formatLocaleNumber(teoricoVal)}
                        </span>
                      )}
                    </div>

                    <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300 leading-snug line-clamp-2 mt-1">
                      {item.descripcion || 'Producto sin descripción'}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      {isUncatalogued && (
                        <span className="inline-flex items-center rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          No catalogado
                        </span>
                      )}
                      {item.readingsCount > 1 && (
                        <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums">
                          {item.readingsCount} lecturas
                        </span>
                      )}
                      {(lotCountBySku.get(item.sku) || 0) > 1 && (
                        <span className="inline-flex items-center rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          {lotCountBySku.get(item.sku)} lotes
                        </span>
                      )}
                      {onApplyMovementAdjust && !isBlind && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const currentAdj = currentSession.ajustesMovimiento?.[item.sku] || 0;
                            setMovementSku(item.sku);
                            setMovementValue(String(currentAdj || ''));
                          }}
                          className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          title="Registrar venta/recepción durante el conteo"
                        >
                          {Number(currentSession.ajustesMovimiento?.[item.sku] || 0) !== 0
                            ? `Ajuste mov. ${Number(currentSession.ajustesMovimiento?.[item.sku] || 0) > 0 ? '+' : ''}${Number(currentSession.ajustesMovimiento?.[item.sku] || 0)}`
                            : 'Ajuste mov.'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Right: Direct (-) [ qty ] (+) Touch Stepper */}
                  <div className="shrink-0 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onDecrementSku(item.sku)}
                      className="w-11 h-11 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-95 active:bg-slate-200 dark:active:bg-slate-700 transition-transform cursor-pointer"
                      aria-label={`Restar 1 a ${item.sku}`}
                    >
                      <Minus className="w-4 h-4" />
                    </button>

                    {isEditingThis ? (
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={editingQtyValue}
                        onChange={(e) => setEditingQtyValue(e.target.value)}
                        onBlur={() => commitQtyEdit(item.sku, item.totalCantidad)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitQtyEdit(item.sku, item.totalCantidad);
                          } else if (e.key === 'Escape') {
                            setEditingSku(null);
                          }
                        }}
                        autoFocus
                        onFocus={(e) => e.currentTarget.select()}
                        aria-label={`Cantidad exacta para ${item.sku}`}
                        className="w-14 h-11 text-center font-mono tabular-nums font-bold text-base bg-white dark:bg-slate-900 text-slate-900 dark:text-white border-2 border-blue-500 rounded-xl outline-none shadow-sm"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => beginEditQty(item.sku, item.totalCantidad)}
                        className="min-w-[48px] h-11 px-1.5 rounded-xl border-2 border-blue-500/70 dark:border-blue-500/60 bg-white dark:bg-slate-900 font-mono tabular-nums font-bold text-base text-blue-700 dark:text-blue-300 flex items-center justify-center active:scale-95 active:bg-blue-50 dark:active:bg-blue-950/50 cursor-pointer shadow-sm transition-transform"
                        aria-label={`Editar cantidad de ${item.sku}: ${item.totalCantidad}`}
                        title="Toca para ingresar cantidad exacta"
                      >
                        {formatLocaleNumber(item.totalCantidad)}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onIncrementSku(item.sku)}
                      className="w-11 h-11 rounded-xl bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer shadow-sm shadow-blue-600/20"
                      aria-label={`Sumar 1 a ${item.sku}`}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
            {groupedSkuEntries.length > visibleCount && (
              <div className="p-3">
                <button
                  type="button"
                  onClick={() => setVisibleCount(v => v + 80)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Mostrar más ({groupedSkuEntries.length - visibleCount} restantes)
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* BOTTOM ACTION BAR (safe-area aware)                               */}
      {/* ================================================================= */}
      <div className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex items-center gap-2">
        {onFinishFurnitureAndNext && (
          <button
            type="button"
            onClick={onFinishFurnitureAndNext}
            className="h-12 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform shrink-0"
            title="Cerrar este mueble y abrir el siguiente"
          >
            <span>Siguiente</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={currentSession.estado === 'COMPLETED' && !isBlind ? onGoToReconciliation : onFinalizeSession}
          className="flex-1 h-12 min-w-0 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-transform shadow-lg shadow-emerald-600/20"
          title="Finalizar este mueble y ver cuadratura para guardar en _AUDITORIA_INVENTARIO"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {currentSession.estado === 'COMPLETED' && !isBlind ? 'Cuadratura' : 'Finalizar'}
          </span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* MOVEMENT ADJUSTMENT SHEET (ventas/recepciones durante conteo)     */}
      {/* ================================================================= */}
      {movementSku && onApplyMovementAdjust && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-3">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-blue-600 dark:text-blue-400">Ajuste de movimiento</p>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">Stock en movimiento (conteo en vivo)</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono">SKU: {movementSku}</p>
              </div>
              <button type="button" onClick={() => setMovementSku(null)} className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 mt-3">
              Usa valores negativos para ventas/salidas (ej. <span className="font-mono font-semibold">-2</span>) y positivos para recepciones/entradas (ej. <span className="font-mono font-semibold">5</span>).
            </p>

            <div className="mt-3 grid grid-cols-4 gap-2">
              {[-5, -1, 1, 5].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => {
                    const current = Number(String(movementValue).replace(',', '.')) || 0;
                    setMovementValue(String(current + delta));
                  }}
                  className={`min-h-[44px] rounded-xl border text-sm font-bold cursor-pointer ${delta < 0 ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300' : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'}`}
                >
                  {delta > 0 ? `+${delta}` : delta}
                </button>
              ))}
            </div>

            <div className="mt-3">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Ajuste total para este SKU</label>
              <input
                type="text"
                inputMode="decimal"
                value={movementValue}
                onChange={(e) => setMovementValue(e.target.value)}
                placeholder="Ej: -3"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono text-base outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => { setMovementSku(null); setMovementValue(''); }}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const normalized = movementValue.replace(',', '.').trim();
                  const num = Number(normalized || '0');
                  if (!Number.isFinite(num)) {
                    showToast('Ajuste inválido. Usa números como -2 o 5.', 'warning');
                    return;
                  }
                  onApplyMovementAdjust(movementSku, num);
                  setMovementSku(null);
                  setMovementValue('');
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold cursor-pointer"
              >
                Guardar ajuste
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* EXPIRY DATE PROMPT SHEET (Only when requiereVencimiento is true)  */}
      {/* ================================================================= */}
      {expiryPromptSku && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-3">
          <div className="w-full max-w-md">
            <MobileExpiryPrompt
              sku={expiryPromptSku}
              quantity={pendingCommitQty}
              yearsList={yearsList}
              tempYyyy={tempYyyy}
              tempMm={tempMm}
              recentLots={recentLotsBySku[expiryPromptSku] || []}
              onSelectYear={(y) => {
                setTempYyyy(y);
              }}
              onSelectMonth={(m) => {
                setTempMm(m);
              }}
              onUseLast={tempMm && tempYyyy ? () => {
                onCommitScan(expiryPromptSku, pendingCommitQty, tempMm, tempYyyy, false);
                rememberLot(expiryPromptSku, tempMm, tempYyyy);
                setLastFeedback({ tone: 'success', text: `${expiryPromptSku} · +${pendingCommitQty} · ${tempMm}/${tempYyyy}` });
                setExpiryPromptSku(null);
                if (multiplier !== 1) setMultiplier(1);
              } : undefined}
              onSkip={() => {
                onCommitScan(expiryPromptSku, pendingCommitQty, undefined, undefined, true);
                setLastFeedback({ tone: 'warning', text: `${expiryPromptSku} · sin vencimiento (+${pendingCommitQty})` });
                setExpiryPromptSku(null);
                if (multiplier !== 1) setMultiplier(1);
              }}
              onClose={() => {
                setExpiryPromptSku(null);
                if (soundEnabled) playBeep('skip');
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
