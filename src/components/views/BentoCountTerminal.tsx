import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Barcode,
  Camera,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Layers,
  MapPin,
  Volume2,
  VolumeX,
  Edit3,
  Check,
  X,
  PackageCheck,
  Search,
  Lock,
  Unlock,
  Sparkles,
  ArrowRight,
  Keyboard
} from 'lucide-react';
import type { StockCountEntry, StockCountSession } from '../../types';
import type { MasterCatalogIndex, MasterProductSummary } from '../../utils/referenceResolver';
import { formatLocaleNumber } from '../../utils/pureCalculations';
import { playBeep } from '../../utils/stockCountUtils';
import { MobileExpiryPrompt } from './MobileExpiryPrompt';
import { CampaignSkuErpBadge } from '../campaign/CampaignSkuBadges';

export interface BentoCountTerminalProps {
  currentSession: StockCountSession;
  activeLocation: string;
  onChangeLocation: (newLoc: string) => void;
  isLocationLocked: boolean;
  onToggleLocationLock: () => void;
  lastScannedItem: (StockCountEntry & { totalAcumulado: number; scanCount: number }) | null;
  onCommitScan: (sku: string, qty: number, mm?: string, yyyy?: string) => void;
  onIncrementSku: (sku: string) => void;
  onDecrementSku: (sku: string) => void;
  onRemoveSkuAllEntries: (sku: string, desc?: string) => void;
  onRemoveEntry: (id: string) => void;
  onUndoLastEntry: () => void;
  groupedSkuEntries: Array<{
    sku: string;
    descripcion: string;
    totalCantidad: number;
    readingsCount: number;
    mm?: string;
    yyyy?: string;
    ubicaciones: string[];
    entries: StockCountEntry[];
  }>;
  pendingItems: Array<{
    sku: string;
    descripcion: string;
    teorico: number;
  }>;
  theoreticalItemsMap?: Map<string, number>;
  masterCatalogIndex?: MasterCatalogIndex;
  onOpenLiveCamera: () => void;
  onGoToReconciliation: () => void;
  onFinalizeSession?: () => void;
  onTypedSkuChange?: (val: string) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'warning' | 'info', title?: string) => void;
  campaignSkuStats?: {
    inErp: boolean;
    stockTeorico: number | null;
    ventaAjuste: number;
    stockEfectivo: number | null;
    totalFisicoCampana: number;
    diferencia: number | null;
    isValidatedInCampaign: boolean;
  } | null;
  yearsList: string[];
  expiryPromptSku: string | null;
  setExpiryPromptSku: (sku: string | null) => void;
  tempMm: string;
  setTempMm: (mm: string) => void;
  tempYyyy: string;
  setTempYyyy: (yyyy: string) => void;
  onBackToSessions?: () => void;
  onBackToCampaign?: () => void;
  onFinishFurnitureAndNext?: () => void;
}

const QUICK_PACKS = [1, 6, 10, 20, 30, 50];

/**
 * Terminal de Conteo de Escritorio:
 * Disposición operativa limpia de 2 columnas diseñada para lectura láser USB/Bluetooth,
 * entrada manual rápida con multiplicador, feedback LIFO inmediato y cierre directo a Cuadratura.
 */
export const BentoCountTerminal: React.FC<BentoCountTerminalProps> = ({
  currentSession,
  activeLocation,
  onChangeLocation,
  isLocationLocked,
  onToggleLocationLock,
  lastScannedItem,
  onCommitScan,
  onIncrementSku,
  onDecrementSku,
  onUndoLastEntry,
  groupedSkuEntries,
  pendingItems,
  theoreticalItemsMap,
  masterCatalogIndex,
  onOpenLiveCamera,
  onGoToReconciliation,
  onFinalizeSession,
  onTypedSkuChange,
  showToast,
  campaignSkuStats,
  yearsList,
  expiryPromptSku,
  setExpiryPromptSku,
  tempMm,
  setTempMm,
  tempYyyy,
  setTempYyyy,
  onBackToSessions,
  onBackToCampaign,
  onFinishFurnitureAndNext,
  onRemoveSkuAllEntries
}) => {
  const isBlind = currentSession.modo === 'BLIND';

  const [inputBuffer, setInputBuffer] = useState<string>('');
  const [multiplier, setMultiplier] = useState<number>(1);
  const [soundHapticsEnabled, setSoundHapticsEnabled] = useState<boolean>(true);
  const [isEditingLocation, setIsEditingLocation] = useState<boolean>(false);
  const [tempLocation, setTempLocation] = useState<string>(activeLocation || currentSession.ubicacion || 'Mueble 1');
  const [pulseCountAnim, setPulseCountAnim] = useState<boolean>(false);
  const [activeSideTab, setActiveSideTab] = useState<'RECENT' | 'PENDING'>('RECENT');
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [showNumpad, setShowNumpad] = useState<boolean>(false);
  const [pendingExpiryQty, setPendingExpiryQty] = useState<number>(1);

  const [catalogSearchResults, setCatalogSearchResults] = useState<MasterProductSummary[]>([]);
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const laserHardwareInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);

  const typedCatalogMatch = useMemo(() => {
    const clean = inputBuffer.trim();
    if (!clean || !masterCatalogIndex) return null;
    return masterCatalogIndex.getBySku(clean) || null;
  }, [inputBuffer, masterCatalogIndex]);

  const progressPercent = useMemo(() => {
    if (!currentSession?.skuScope || currentSession.skuScope.length === 0) return 0;
    const totalExpected = currentSession.skuScope.length;
    const countedInScope = groupedSkuEntries.filter(e => currentSession.skuScope?.includes(e.sku)).length;
    return Math.round((countedInScope / totalExpected) * 100);
  }, [currentSession, groupedSkuEntries]);

  const triggerHaptic = (type: 'success' | 'alert' | 'undo') => {
    if (!soundHapticsEnabled) return;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        if (type === 'success') navigator.vibrate(35);
        else if (type === 'alert') navigator.vibrate([60, 40, 60]);
        else if (type === 'undo') navigator.vibrate(70);
      } catch {}
    }
  };

  useEffect(() => {
    if (!isEditingLocation && !expiryPromptSku) {
      laserHardwareInputRef.current?.focus({ preventScroll: true });
    }
  }, [isEditingLocation, expiryPromptSku, currentSession.id]);

  useEffect(() => {
    if (lastScannedItem) {
      setPulseCountAnim(true);
      const t = setTimeout(() => setPulseCountAnim(false), 200);
      return () => clearTimeout(t);
    }
  }, [lastScannedItem?.sku, lastScannedItem?.totalAcumulado]);

  const handleInputChange = (val: string) => {
    setInputBuffer(val);
    onTypedSkuChange?.(val);
    const clean = val.trim();
    if (!clean || !masterCatalogIndex) {
      setCatalogSearchResults([]);
      setIsSearchDropdownOpen(false);
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      return;
    }

    const exact = masterCatalogIndex.getBySku(clean);
    if (exact) {
      setIsSearchDropdownOpen(false);
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      return;
    }

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      const results = masterCatalogIndex.search(clean, 5);
      setCatalogSearchResults(results);
      setIsSearchDropdownOpen(results.length > 0);
    }, 150);
  };

  const processScanCode = (code: string, qtyOverride?: number) => {
    const cleanCode = code.trim();
    if (!cleanCode) return;

    const rawQtyInput = qtyInputRef.current ? Number(qtyInputRef.current.value) : NaN;
    const qty = qtyOverride !== undefined
      ? qtyOverride
      : (!Number.isNaN(rawQtyInput) && rawQtyInput >= 0 ? rawQtyInput : multiplier);

    if (currentSession.requiereVencimiento) {
      const existing = currentSession.conteos.find(c => c.sku === cleanCode && c.mm && c.yyyy);
      // Mitigación lote incorrecto: siempre confirmar lote (preselecciona último si existe).
      setPendingExpiryQty(qty);
      setExpiryPromptSku(cleanCode);
      setTempMm(existing?.mm || '');
      setTempYyyy(existing?.yyyy || '');
      return;
    }

    onCommitScan(cleanCode, qty);
    triggerHaptic('success');
    if (soundHapticsEnabled) playBeep('success');

    setMultiplier(1);
    setIsSearchDropdownOpen(false);
    setCatalogSearchResults([]);
    onTypedSkuChange?.('');
  };

  const handleCompleteWithZeros = () => {
    const uncounted = pendingItems.filter(item => !groupedSkuEntries.some(g => g.sku === item.sku));
    if (uncounted.length === 0) {
      showToast('No hay productos pendientes por completar con ceros', 'info');
      return;
    }
    uncounted.forEach(item => onCommitScan(item.sku, 0));
    showToast(`Se registraron ${uncounted.length} productos con cantidad 0`, 'success');
  };

  const handleHardwareScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const domSku = laserHardwareInputRef.current?.value || '';
    const code = (inputBuffer || domSku).trim();
    if (!code) return;

    const domQty = qtyInputRef.current?.value;
    const qty = domQty !== undefined && domQty !== '' && Number.isFinite(Number(domQty))
      ? Number(domQty)
      : multiplier;

    processScanCode(code, qty);
    setInputBuffer('');
    if (laserHardwareInputRef.current) laserHardwareInputRef.current.value = '';
    if (qtyInputRef.current) qtyInputRef.current.value = '1';
  };

  const handleNumpadPress = (val: string) => {
    if (val === 'CLEAR') {
      handleInputChange('');
      triggerHaptic('undo');
    } else if (val === 'BACKSPACE') {
      handleInputChange(inputBuffer.slice(0, -1));
    } else if (val === 'ENTER') {
      const code = (inputBuffer || laserHardwareInputRef.current?.value || '').trim();
      if (code) {
        processScanCode(code);
        setInputBuffer('');
      }
    } else {
      handleInputChange(inputBuffer + val);
    }
  };

  const handleSaveLocation = () => {
    const clean = tempLocation.trim();
    if (clean) {
      onChangeLocation(clean);
      setIsEditingLocation(false);
      showToast(`Ubicación fijada: ${clean}`, 'info');
    }
  };

  const activeTeorico = !isBlind && lastScannedItem && theoreticalItemsMap
    ? (theoreticalItemsMap.get(lastScannedItem.sku) ?? null)
    : null;
  const activeDifference = (lastScannedItem && activeTeorico !== null)
    ? (lastScannedItem.totalAcumulado - activeTeorico)
    : null;

  const totalUnitsInSession = currentSession.conteos.reduce((a, b) => a + b.cantidad, 0);
  const uniqueSkusCount = groupedSkuEntries.length;
  const totalReadingsCount = currentSession.conteos.length;

  const filteredRecentItems = useMemo(() => {
    if (!searchFilter.trim()) return groupedSkuEntries.slice(0, 40);
    const q = searchFilter.toLowerCase().trim();
    return groupedSkuEntries.filter(g =>
      g.sku.toLowerCase().includes(q) || g.descripcion.toLowerCase().includes(q)
    ).slice(0, 40);
  }, [groupedSkuEntries, searchFilter]);

  const filteredPendingItems = useMemo(() => {
    if (isBlind) return [];
    if (!searchFilter.trim()) return pendingItems.slice(0, 40);
    const q = searchFilter.toLowerCase().trim();
    return pendingItems.filter(p =>
      p.sku.toLowerCase().includes(q) || p.descripcion.toLowerCase().includes(q)
    ).slice(0, 40);
  }, [pendingItems, searchFilter, isBlind]);

  return (
    <div className="flex-1 flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-4 sm:p-5 overflow-y-auto">
      <div className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">

        {/* ======================================================== */}
        {/* COLUMNA IZQUIERDA: ENTRADA DE LECTURAS Y VISOR ACTIVO    */}
        {/* ======================================================== */}
        <div className="lg:col-span-7 flex flex-col gap-4">

          {/* Barra operativa del mueble */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                {onBackToSessions && (
                  <button
                    type="button"
                    onClick={onBackToSessions}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                    title="Cambiar o ver otros muebles"
                  >
                    <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span className="truncate max-w-[160px]">{currentSession.nombre}</span>
                  </button>
                )}

                {onBackToCampaign && (
                  <button
                    type="button"
                    onClick={onBackToCampaign}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                    title="Volver a consolidación de Campaña en tienda"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Campaña</span>
                  </button>
                )}

                {isEditingLocation ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={tempLocation}
                      onChange={(e) => setTempLocation(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveLocation();
                        if (e.key === 'Escape') setIsEditingLocation(false);
                      }}
                      placeholder="Pasillo o Mueble..."
                      className="px-2.5 py-1 bg-white dark:bg-slate-950 border border-blue-500 rounded-lg text-xs font-semibold outline-none w-40"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleSaveLocation}
                      className="p-1.5 bg-emerald-600 text-white rounded-lg cursor-pointer"
                      aria-label="Confirmar ubicación"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingLocation(false)}
                      className="p-1.5 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
                      aria-label="Cancelar edición"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setTempLocation(activeLocation || currentSession.ubicacion || currentSession.nombre);
                      setIsEditingLocation(true);
                    }}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                    title="Editar ubicación / mueble"
                  >
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    <span className="truncate max-w-[140px]">{activeLocation || currentSession.ubicacion || currentSession.nombre}</span>
                    <Edit3 className="w-3 h-3 text-slate-400" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onToggleLocationLock}
                  className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
                    isLocationLocked
                      ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                  title={isLocationLocked ? 'Ubicación FIJA' : 'Ubicación LIBRE'}
                >
                  {isLocationLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSoundHapticsEnabled(!soundHapticsEnabled);
                    triggerHaptic('success');
                  }}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title={soundHapticsEnabled ? 'Sonido Activo' : 'Silencio'}
                >
                  {soundHapticsEnabled ? <Volume2 className="w-4 h-4 text-blue-600 dark:text-blue-400" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onUndoLastEntry();
                    triggerHaptic('undo');
                    playBeep('skip');
                  }}
                  disabled={totalReadingsCount === 0}
                  className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1.5 cursor-pointer"
                  title="Deshacer última lectura (Ctrl+Z)"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Deshacer</span>
                </button>

                {onFinishFurnitureAndNext && (
                  <button
                    type="button"
                    onClick={onFinishFurnitureAndNext}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
                    title="Cerrar este mueble y abrir el siguiente"
                  >
                    <span>Siguiente Mueble</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onFinalizeSession || onGoToReconciliation}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="Finalizar conteo, ver cuadratura y guardar en _AUDITORIA_INVENTARIO"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isBlind && currentSession.estado !== 'COMPLETED' ? 'Finalizar Conteo' : 'Finalizar y Cuadrar'}</span>
                </button>
              </div>
            </div>

            {/* Formulario principal de pistoleo y búsqueda */}
            <form onSubmit={handleHardwareScanSubmit} className="relative flex flex-col gap-2.5 pt-1">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={laserHardwareInputRef}
                    type="text"
                    value={inputBuffer}
                    onChange={(e) => handleInputChange(e.target.value)}
                    placeholder="Escanear o buscar SKU..."
                    autoComplete="off"
                    className="w-full h-11 pl-10 pr-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-blue-600 dark:focus:border-blue-500 rounded-xl text-sm font-mono font-semibold text-slate-900 dark:text-white outline-none"
                  />
                </div>

                <div className="w-24 shrink-0">
                  <input
                    ref={qtyInputRef}
                    type="number"
                    min="0"
                    value={multiplier}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setMultiplier(Number.isFinite(v) && v >= 0 ? v : 1);
                    }}
                    aria-label="Cantidad a registrar"
                    title="Cantidad por lectura"
                    className="w-full h-11 px-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-blue-600 rounded-xl text-sm font-mono tabular-nums font-bold text-center text-slate-900 dark:text-white outline-none"
                  />
                </div>

                <button
                  type="submit"
                  className="h-11 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl cursor-pointer shrink-0 transition-colors"
                >
                  Registrar
                </button>
              </div>

              {/* Vista previa en vivo del SKU tipado (en BLIND oculta estrictamente datos teóricos) */}
              {(typedCatalogMatch || (!isBlind && campaignSkuStats)) && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400 shrink-0">
                      {inputBuffer.trim()}
                    </span>
                    {typedCatalogMatch && (
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {typedCatalogMatch.name}
                      </span>
                    )}
                  </div>
                  {!isBlind && campaignSkuStats && (
                    <CampaignSkuErpBadge stats={campaignSkuStats} compact />
                  )}
                </div>
              )}

              {/* Autocompletado del catálogo */}
              {isSearchDropdownOpen && catalogSearchResults.length > 0 && (
                <div className="absolute top-12 left-0 right-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-30 max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {catalogSearchResults.map(prod => (
                    <button
                      key={prod.sku}
                      type="button"
                      onClick={() => {
                        processScanCode(prod.sku);
                        setInputBuffer('');
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between text-xs cursor-pointer"
                    >
                      <div className="truncate pr-2">
                        <span className="font-mono font-bold text-blue-600 dark:text-blue-400 mr-2">{prod.sku}</span>
                        <span className="text-slate-800 dark:text-slate-200 font-medium">{prod.name}</span>
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0">{prod.provider || prod.category}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Multiplicadores rápidos, Cámara y Teclado táctil opcional */}
              <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                    Empaque:
                  </span>
                  {QUICK_PACKS.map(val => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setMultiplier(val);
                        if (qtyInputRef.current) qtyInputRef.current.value = String(val);
                        triggerHaptic('success');
                      }}
                      className={`px-2.5 py-1 rounded-lg font-mono tabular-nums text-xs font-semibold cursor-pointer transition-colors ${
                        multiplier === val
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      ×{val}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowNumpad(prev => !prev)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                      showNumpad
                        ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Keyboard className="w-3.5 h-3.5" />
                    <span>Teclado</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenLiveCamera}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Cámara</span>
                  </button>
                </div>
              </div>
            </form>

            {/* Teclado táctil colapsable para pantallas táctiles / PDA sin teclado */}
            {showNumpad && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 gap-1.5 font-mono max-w-md">
                {['7', '8', '9'].map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleNumpadPress(d)}
                    className="h-10 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold text-base rounded-lg cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleNumpadPress('CLEAR')}
                  className="h-10 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 font-bold text-xs rounded-lg border border-rose-200 dark:border-rose-800 cursor-pointer"
                >
                  CLR
                </button>
                {['4', '5', '6'].map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleNumpadPress(d)}
                    className="h-10 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold text-base rounded-lg cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleNumpadPress('BACKSPACE')}
                  className="h-10 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-amber-600 dark:text-amber-400 font-bold text-sm rounded-lg cursor-pointer"
                >
                  ⌫
                </button>
                {['1', '2', '3'].map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleNumpadPress(d)}
                    className="h-10 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold text-base rounded-lg cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleNumpadPress('ENTER')}
                  className="row-span-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg cursor-pointer"
                >
                  OK
                </button>
                <button
                  type="button"
                  onClick={() => handleNumpadPress('0')}
                  className="col-span-2 h-10 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold text-base rounded-lg cursor-pointer"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => handleNumpadPress('-')}
                  className="h-10 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-base rounded-lg cursor-pointer"
                >
                  -
                </button>
              </div>
            )}
          </div>

          {/* Visor del último producto escaneado o prompt de vencimiento */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
            {expiryPromptSku ? (
              <MobileExpiryPrompt
                sku={expiryPromptSku}
                quantity={pendingExpiryQty}
                yearsList={yearsList}
                tempYyyy={tempYyyy}
                tempMm={tempMm}
                onSelectYear={(y) => {
                  setTempYyyy(y);
                }}
                onSelectMonth={(m) => {
                  setTempMm(m);
                }}
                onUseLast={tempMm && tempYyyy ? () => {
                  onCommitScan(expiryPromptSku, pendingExpiryQty, tempMm, tempYyyy);
                  setExpiryPromptSku(null);
                  triggerHaptic('success');
                } : undefined}
                onSkip={() => {
                  onCommitScan(expiryPromptSku, pendingExpiryQty, undefined, undefined);
                  setExpiryPromptSku(null);
                  triggerHaptic('success');
                }}
                onClose={() => {
                  setExpiryPromptSku(null);
                  playBeep('skip');
                }}
              />
            ) : lastScannedItem ? (
              <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                        {lastScannedItem.sku}
                      </span>
                      {lastScannedItem.mm && lastScannedItem.yyyy && (
                        <>
                          <span>·</span>
                          <span className="font-mono text-amber-600 dark:text-amber-400 font-semibold">
                            Vto {lastScannedItem.mm}/{lastScannedItem.yyyy}
                          </span>
                        </>
                      )}
                      {!isBlind && campaignSkuStats && (
                        <CampaignSkuErpBadge stats={campaignSkuStats} compact />
                      )}
                    </div>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-1 leading-snug">
                      {lastScannedItem.descripcion || 'Producto sin descripción'}
                    </h3>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 block">
                      Total en mueble
                    </span>
                    <div
                      className={`text-4xl sm:text-5xl font-mono tabular-nums font-black text-emerald-600 dark:text-emerald-400 transition-transform duration-150 ${
                        pulseCountAnim ? 'scale-105' : 'scale-100'
                      }`}
                    >
                      {formatLocaleNumber(lastScannedItem.totalAcumulado)}
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      +{lastScannedItem.cantidad} última · {lastScannedItem.scanCount} {lastScannedItem.scanCount === 1 ? 'lectura' : 'lecturas'}
                    </span>
                  </div>
                </div>

                {/* Comparativa teórica en vivo (solo DOCUMENT; nunca en BLIND) */}
                {!isBlind && activeTeorico !== null && (
                  <div
                    className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                      activeDifference === 0
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                        : activeDifference! > 0
                        ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-300'
                        : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    {activeDifference === 0 ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Cuadrado · Teórico ERP: {formatLocaleNumber(activeTeorico)} u.</span>
                      </>
                    ) : activeDifference! > 0 ? (
                      <>
                        <PackageCheck className="w-4 h-4 shrink-0" />
                        <span>Sobrante: +{formatLocaleNumber(activeDifference!)} u. · Teórico ERP: {formatLocaleNumber(activeTeorico)} u.</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>Faltante: {formatLocaleNumber(activeDifference!)} u. · Teórico ERP: {formatLocaleNumber(activeTeorico)} u.</span>
                      </>
                    )}
                  </div>
                )}

                {/* Controles rápidos para ajustar cantidad del SKU activo */}
                <div className="grid grid-cols-6 gap-2 font-mono font-bold text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      onDecrementSku(lastScannedItem.sku);
                      triggerHaptic('undo');
                    }}
                    className="py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                    title="Restar 1 unidad"
                  >
                    -1
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onIncrementSku(lastScannedItem.sku);
                      triggerHaptic('success');
                      if (soundHapticsEnabled) playBeep('success');
                    }}
                    className="py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl cursor-pointer"
                    title="Sumar 1 unidad"
                  >
                    +1
                  </button>
                  {[5, 10, 25, 50].map(inc => (
                    <button
                      key={inc}
                      type="button"
                      onClick={() => {
                        onCommitScan(lastScannedItem.sku, inc);
                        triggerHaptic('success');
                        if (soundHapticsEnabled) playBeep('success');
                      }}
                      className="py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-slate-800 dark:text-slate-200 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                    >
                      +{inc}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="py-10 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3">
                  <Barcode className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Listo para pistolear
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                  Escanea con pistola láser USB/Bluetooth, digita un código arriba o usa la cámara. Cada producto quedará arriba en el historial.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* ======================================================== */}
        {/* COLUMNA DERECHA: TOTALES Y LISTA LIFO EN VIVO            */}
        {/* ======================================================== */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-3">

          {/* Resumen limpio de sesión (mantiene observable legible "<N> lecturas") */}
          <div className="grid grid-cols-3 gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Unidades</span>
              <span className="text-xl font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                {formatLocaleNumber(totalUnitsInSession)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">SKUs</span>
              <span className="text-xl font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                {uniqueSkusCount}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Registro</span>
              <span className="text-sm font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200 inline-block mt-1">
                {totalReadingsCount} {totalReadingsCount === 1 ? 'lectura' : 'lecturas'}
              </span>
            </div>
          </div>

          {/* Progreso de alcance por proveedor si aplica */}
          {currentSession.skuScope && currentSession.skuScope.length > 0 && (
            <div className="p-2.5 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Avance del alcance
                </span>
                <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                  {groupedSkuEntries.filter(e => currentSession.skuScope?.includes(e.sku)).length} / {currentSession.skuScope.length} SKUs ({progressPercent}%)
                </span>
              </div>
              <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-blue-600 h-full rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Pestañas Contados vs Pendientes (Pendientes oculto en modo BLIND) */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveSideTab('RECENT')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer tabular-nums ${
                  activeSideTab === 'RECENT'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Contados ({groupedSkuEntries.length})
              </button>
              {!isBlind && (
                <button
                  type="button"
                  onClick={() => setActiveSideTab('PENDING')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer tabular-nums ${
                    activeSideTab === 'PENDING'
                      ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Pendientes ({pendingItems.length})
                </button>
              )}
            </div>
          </div>

          {/* Buscador rápido de lista */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filtrar lista contada..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:border-blue-500"
            />
          </div>

          {/* Lista LIFO o Pendientes */}
          <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 pr-1">
            {activeSideTab === 'RECENT' || isBlind ? (
              filteredRecentItems.length === 0 ? (
                <div className="py-10 text-center text-slate-400 text-xs">
                  Sin productos contados aún en este mueble.
                </div>
              ) : (
                filteredRecentItems.map((item, idx) => {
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
                      className={`py-2.5 px-2 flex items-center justify-between gap-2 select-none ${
                        idx === 0 ? 'bg-blue-50/60 dark:bg-blue-950/25 rounded-lg' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono tabular-nums font-bold text-xs text-slate-900 dark:text-slate-100">
                            {item.sku}
                          </span>
                          {idx === 0 && (
                            <span className="text-[10px] font-bold uppercase text-blue-600 dark:text-blue-400">
                              Último
                            </span>
                          )}
                          {item.mm && item.yyyy && (
                            <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
                              {item.mm}/{item.yyyy}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                          {item.descripcion || 'Producto sin descripción'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDecrementSku(item.sku);
                          }}
                          className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center cursor-pointer"
                          aria-label={`Restar 1 a ${item.sku}`}
                        >
                          -
                        </button>
                        <span className="font-mono tabular-nums font-bold text-sm text-slate-900 dark:text-white min-w-[32px] text-center">
                          {formatLocaleNumber(item.totalCantidad)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onIncrementSku(item.sku);
                          }}
                          className="w-7 h-7 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center cursor-pointer"
                          aria-label={`Sumar 1 a ${item.sku}`}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })
              )
            ) : filteredPendingItems.length === 0 ? (
              <div className="py-10 text-center text-emerald-600 dark:text-emerald-400 text-xs flex flex-col items-center gap-1">
                <CheckCircle2 className="w-5 h-5" />
                <span>¡Todo contado! No hay pendientes.</span>
              </div>
            ) : (
              <>
                {currentSession.skuScope && currentSession.skuScope.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCompleteWithZeros}
                    className="w-full py-2 mb-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <PackageCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Completar pendientes con cantidad 0</span>
                  </button>
                )}
                {filteredPendingItems.map(item => (
                  <div
                    key={item.sku}
                    onClick={() => {
                      handleInputChange(item.sku);
                      showToast(`SKU ${item.sku} cargado.`, 'info');
                    }}
                    className="py-2.5 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-amber-700 dark:text-amber-400">{item.sku}</span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400">
                          ERP: {formatLocaleNumber(item.teorico)} u.
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 truncate mt-0.5">{item.descripcion}</p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        processScanCode(item.sku, 1);
                      }}
                      className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0"
                    >
                      Contar
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
