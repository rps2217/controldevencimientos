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
}

const MULTIPLIER_OPTIONS = [1, 5, 6, 10, 12, 20, 50];
const INLINE_SCANNER_ID = 'mobile-inline-count-scanner';

function useLongPress(onLongPress: () => void, ms = 600) {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = () => {
    timeoutRef.current = setTimeout(() => {
      onLongPress();
    }, ms);
  };
  const clear = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };
  return {
    onMouseDown: start,
    onMouseUp: clear,
    onMouseLeave: clear,
    onTouchStart: start,
    onTouchEnd: clear,
    onTouchCancel: clear,
  };
}

export const MobileStockCountTerminal: React.FC<MobileStockCountTerminalProps> = ({
  currentSession,
  sessions,
  onSelectSession,
  activeLocation,
  onChangeLocation,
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

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Visual highlight transition on the #1 row whenever a new scan lands
  useEffect(() => {
    if (!lastScannedItem) return;
    setHighlightPulse(true);
    const t = setTimeout(() => setHighlightPulse(false), 320);
    return () => clearTimeout(t);
  }, [lastScannedItem?.id]);

  // Process barcode / manual SKU commit with expiry check if session requires it
  const processCode = (rawCode: string, qtyOverride?: number) => {
    const cleanSku = rawCode.trim();
    if (!cleanSku) return;

    const qty = qtyOverride ?? multiplier;

    if (currentSession.requiereVencimiento) {
      const previousMatch = currentSession.conteos.find(c => c.sku === cleanSku && c.mm && c.yyyy);
      if (previousMatch) {
        onCommitScan(cleanSku, qty, previousMatch.mm, previousMatch.yyyy, false);
        if (multiplier !== 1) setMultiplier(1);
      } else {
        setPendingCommitQty(qty);
        setExpiryPromptSku(cleanSku);
        setTempMm('');
        setTempYyyy('');
      }
    } else {
      onCommitScan(cleanSku, qty, undefined, undefined, false);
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

  // Catalog search results for manual SKU / description autocomplete
  const catalogResults = useMemo(() => {
    const q = searchInput.trim();
    if (q.length < 2) return [];
    return masterCatalogIndex.search(q, 8);
  }, [searchInput, masterCatalogIndex]);

  const totalUnits = useMemo(
    () => currentSession.conteos.reduce((acc, item) => acc + item.cantidad, 0),
    [currentSession.conteos]
  );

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
      <header className="h-[52px] shrink-0 bg-slate-900 dark:bg-slate-950 text-white border-b border-slate-800 px-1.5 flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={onBackToSessions}
          className="w-11 h-11 flex items-center justify-center rounded-xl text-slate-200 hover:bg-slate-800 active:scale-95 transition-transform cursor-pointer shrink-0"
          aria-label="Volver a sesiones"
          title="Volver a Muebles"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="flex-1 min-w-0 flex flex-col items-center justify-center text-center px-1">
          <div className="flex items-center gap-1.5 max-w-full">
            <span className="text-sm font-bold tracking-tight truncate">
              Conteo
            </span>
            <span className="text-[11px] font-medium text-slate-400 shrink-0">
              · {isBlind ? 'A Ciegas' : 'Contra Doc.'}
            </span>
          </div>

          {sessions.length > 1 ? (
            <div className="relative flex items-center justify-center max-w-full">
              <select
                value={currentSession.id}
                onChange={(e) => onSelectSession(e.target.value)}
                aria-label="Cambiar mueble o sesión"
                className="appearance-none bg-transparent text-[11px] font-mono text-slate-300 pr-4 pl-1 py-0.5 outline-none truncate max-w-[180px] cursor-pointer text-center"
              >
                {sessions.map(s => (
                  <option key={s.id} value={s.id} className="bg-slate-900 text-white">
                    {s.nombre}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3 h-3 text-slate-400 pointer-events-none -ml-3.5 shrink-0" />
            </div>
          ) : (
            <span className="text-[11px] font-mono text-slate-300 truncate max-w-full">
              {currentSession.nombre}
            </span>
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
                ? 'bg-blue-600 text-white'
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
      {/* SESSION REFERENCE LINE (Location & Expiry indicator)              */}
      {/* ================================================================= */}
      <div className="px-3.5 pt-2 pb-1 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0">
        {isEditingLocation ? (
          <div className="flex items-center gap-1.5 flex-1">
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
              className="flex-1 h-8 px-2 text-xs font-mono bg-slate-100 dark:bg-slate-900 border border-blue-500 rounded-lg text-slate-900 dark:text-white outline-none"
            />
            <button
              type="button"
              onClick={handleSaveLocation}
              className="h-8 px-2.5 bg-blue-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              OK
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setTempLocation(activeLocation || currentSession.ubicacion || currentSession.nombre);
              setIsEditingLocation(true);
            }}
            className="flex items-center gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 truncate cursor-pointer"
            title="Toca para editar ubicación o mueble"
          >
            <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
            <span className="truncate">
              #{currentSession.nombre}
              {activeLocation && activeLocation !== currentSession.nombre ? ` · ${activeLocation}` : ''}
            </span>
          </button>
        )}

        <div className="flex items-center gap-2 shrink-0">
          {currentSession.requiereVencimiento && (
            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
              Con vencimiento
            </span>
          )}
          {onFinishFurnitureAndNext && (
            <button
              type="button"
              onClick={onFinishFurnitureAndNext}
              className="min-h-[36px] px-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              title="Cerrar este mueble y abrir el siguiente"
            >
              Siguiente
            </button>
          )}
          <button
            type="button"
            onClick={currentSession.estado === 'COMPLETED' && !isBlind ? onGoToReconciliation : onFinalizeSession}
            className="min-h-[36px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer active:scale-95 transition-transform"
            title="Finalizar este mueble y ver cuadratura para guardar en _AUDITORIA_INVENTARIO"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{currentSession.estado === 'COMPLETED' && !isBlind ? 'Cuadratura' : 'Finalizar'}</span>
          </button>
        </div>
      </div>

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
      <div className="px-3.5 py-2 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 shrink-0 relative z-20">
        <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
          <div className="flex-1 min-w-0 relative flex items-center border-b border-slate-300 dark:border-slate-700 focus-within:border-blue-600 dark:focus-within:border-blue-400">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar SKU o producto..."
              autoComplete="off"
              className="w-full h-10 pl-2 pr-7 bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 cursor-pointer"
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
              className={`h-10 min-w-[44px] px-2 rounded-lg border text-xs font-mono tabular-nums font-bold cursor-pointer transition-colors ${
                multiplier > 1
                  ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-500 text-blue-700 dark:text-blue-300'
                  : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
              title="Multiplicador por bulto o caja"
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

          {/* Totals Display (matches screenshot right-aligned Total: X (Y)) */}
          <div className="shrink-0 text-right pl-1">
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              Total : {groupedSkuEntries.length} ({formatLocaleNumber(totalUnits)})
            </div>
            {!isBlind && pendingItems.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab(prev => (prev === 'COUNTED' ? 'PENDING' : 'COUNTED'))}
                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer tabular-nums"
              >
                {activeTab === 'COUNTED'
                  ? `Ver pendientes (${pendingItems.length})`
                  : `Volver a contados (${groupedSkuEntries.length})`}
              </button>
            )}
          </div>
        </form>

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

      {/* Optional Slim Supplier Scope Progress Bar */}
      {currentSession.skuScope && currentSession.skuScope.length > 0 && (
        <div className="px-3.5 py-1.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 shrink-0">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0 tabular-nums">
            Alcance: {groupedSkuEntries.filter(g => currentSession.skuScope?.includes(g.sku)).length}/{currentSession.skuScope.length}
          </span>
          <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{ width: `${scopeProgressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* HERO LIFO SCANNED PRODUCT LIST (Last Scanned Always Row #1)       */}
      {/* ================================================================= */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-4 bg-white dark:bg-slate-950">
        {activeTab === 'PENDING' && !isBlind ? (
          pendingItems.length === 0 ? (
            <div className="py-12 px-6 text-center text-slate-500 dark:text-slate-400 text-sm">
              No quedan productos pendientes por contar.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {pendingItems.slice(0, 100).map(item => (
                <div
                  key={item.sku}
                  className="px-3.5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono tabular-nums font-bold text-[15px] text-slate-900 dark:text-slate-100">
                        {item.sku}
                      </span>
                      <span className="font-mono tabular-nums text-xs text-slate-400 dark:text-slate-500 shrink-0">
                        {formatLocaleNumber(item.teorico)}
                      </span>
                    </div>
                    <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300 line-clamp-2 uppercase mt-0.5">
                      {item.descripcion}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      processCode(item.sku, 1);
                      setActiveTab('COUNTED');
                    }}
                    className="h-11 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shrink-0 cursor-pointer active:scale-95 transition-transform"
                  >
                    + Contar
                  </button>
                </div>
              ))}
            </div>
          )
        ) : groupedSkuEntries.length === 0 ? (
          <div className="py-14 px-6 text-center flex flex-col items-center justify-center text-slate-500 dark:text-slate-400">
            <ScanBarcode className="w-8 h-8 text-slate-300 dark:text-slate-700 mb-2.5" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Listo para pistolear
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
              Apunta la cámara al código de barras o busca un SKU arriba. Cada producto escaneado aparecerá aquí primero.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {groupedSkuEntries.map((item, idx) => {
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
                  onMouseDown={startPress}
                  onMouseUp={clearPress}
                  onMouseLeave={clearPress}
                  onTouchStart={startPress}
                  onTouchEnd={clearPress}
                  onTouchCancel={clearPress}
                  title="Mantén presionado para eliminar el producto"
                  className={`px-3.5 py-3 flex items-center justify-between gap-2.5 transition-colors duration-300 select-none ${
                    isTopRecent
                      ? highlightPulse
                        ? 'bg-emerald-50 dark:bg-emerald-950/35'
                        : 'bg-blue-50/70 dark:bg-blue-950/25'
                      : 'bg-white dark:bg-slate-950'
                  }`}
                >
                  {/* Left: SKU + Theoretical (non-blind) + Description */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-2 min-w-0 truncate">
                        <span className="font-mono tabular-nums font-bold text-[15px] text-slate-900 dark:text-slate-50 tracking-tight">
                          {item.sku}
                        </span>
                        {isTopRecent && (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 shrink-0">
                            Último
                          </span>
                        )}
                        {item.mm && item.yyyy && (
                          <span className="text-[11px] font-mono tabular-nums text-amber-700 dark:text-amber-400 shrink-0">
                            {item.mm}/{item.yyyy}
                          </span>
                        )}
                      </div>

                      {!isBlind && teoricoVal !== null && (
                        <span
                          className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0"
                          title="Stock teórico ERP"
                        >
                          {formatLocaleNumber(teoricoVal)}
                        </span>
                      )}
                    </div>

                    <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300 leading-snug line-clamp-2 uppercase mt-0.5">
                      {item.descripcion || 'Producto sin descripción'}
                    </p>

                    {isUncatalogued && (
                      <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 block mt-0.5">
                        No catalogado
                      </span>
                    )}
                  </div>

                  {/* Right: Direct (-) [ qty ] (+) Touch Stepper */}
                  <div className="shrink-0 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onDecrementSku(item.sku)}
                      className="w-11 h-11 rounded-full border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-95 active:bg-slate-100 dark:active:bg-slate-800 transition-transform cursor-pointer"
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
                        className="w-14 h-11 text-center font-mono tabular-nums font-bold text-base bg-blue-50 dark:bg-slate-900 text-slate-900 dark:text-white border-b-2 border-blue-600 outline-none rounded-t-md"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => beginEditQty(item.sku, item.totalCantidad)}
                        className="min-w-[44px] h-11 px-1.5 border-b-2 border-slate-400 dark:border-slate-500 font-mono tabular-nums font-bold text-base text-slate-900 dark:text-white flex items-center justify-center active:bg-slate-100 dark:active:bg-slate-800 cursor-pointer"
                        aria-label={`Editar cantidad de ${item.sku}: ${item.totalCantidad}`}
                        title="Toca para ingresar cantidad exacta"
                      >
                        {formatLocaleNumber(item.totalCantidad)}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onIncrementSku(item.sku)}
                      className="w-11 h-11 rounded-full border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-900 dark:text-slate-100 active:scale-95 active:bg-blue-50 dark:active:bg-blue-950/50 transition-transform cursor-pointer"
                      aria-label={`Sumar 1 a ${item.sku}`}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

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
              onSelectYear={(y) => {
                setTempYyyy(y);
                if (tempMm) {
                  onCommitScan(expiryPromptSku, pendingCommitQty, tempMm, y, false);
                  setExpiryPromptSku(null);
                  if (multiplier !== 1) setMultiplier(1);
                }
              }}
              onSelectMonth={(m) => {
                setTempMm(m);
                if (tempYyyy) {
                  onCommitScan(expiryPromptSku, pendingCommitQty, m, tempYyyy, false);
                  setExpiryPromptSku(null);
                  if (multiplier !== 1) setMultiplier(1);
                }
              }}
              onSkip={() => {
                onCommitScan(expiryPromptSku, pendingCommitQty, undefined, undefined, true);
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
