import React, { useMemo, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  AlertCircle,
  Barcode,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Keyboard,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Scan,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { useConfirm } from '../common/ConfirmDialog';
import { useBarcodeScanner } from '../../hooks/useBarcodeScanner';
import { InventoryItem } from '../../types';
import { getItemStatus } from '../../utils/dateCalculations';
import { findColumnBySemantic } from '../../utils/columnAliases';
import { getErrorMessage, parseAnyDate, parseLocaleNumber } from '../../utils/pureCalculations';
import { MobileCountHeader } from './MobileCountHeader';

type MobileCountTab = 'conteo' | 'lecturas' | 'cuadratura' | 'sesion';

interface SessionReading {
  sku: string;
  descripcion: string;
  cantidad: number;
  teorico: number;
  mm: string;
  yyyy: string;
  fechaVc: string;
  timestamp: string;
  rowIndex: number;
  entityKey?: string;
}

const MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 8 }, (_, index) => CURRENT_YEAR - 1 + index);
const CAMERA_ELEMENT_ID = 'mobile-count-camera';

const TABS: Array<{ key: MobileCountTab; label: string; icon: LucideIcon }> = [
  { key: 'conteo', label: 'Conteo', icon: Scan },
  { key: 'lecturas', label: 'Lecturas', icon: FileText },
  { key: 'cuadratura', label: 'Cuadratura', icon: Clock },
  { key: 'sesion', label: 'Sesión', icon: ClipboardList },
];

function getItemExpiry(
  item: InventoryItem,
  mesCol?: string,
  anioCol?: string,
  fechaVcCol?: string
): { mm: string; yyyy: string } {
  const rawMonth = mesCol ? String(item[mesCol] ?? '').trim() : '';
  const rawYear = anioCol ? String(item[anioCol] ?? '').trim() : '';
  if (/^\d{1,2}$/.test(rawMonth) && /^\d{4}$/.test(rawYear)) {
    const month = Number(rawMonth);
    if (month >= 1 && month <= 12) {
      return { mm: String(month).padStart(2, '0'), yyyy: rawYear };
    }
  }

  const rawDate = fechaVcCol ? item[fechaVcCol] : undefined;
  const parsed = rawDate !== undefined && rawDate !== null && rawDate !== '' ? parseAnyDate(rawDate) : null;
  if (parsed) {
    return {
      mm: String(parsed.getMonth() + 1).padStart(2, '0'),
      yyyy: String(parsed.getFullYear()),
    };
  }
  return { mm: '', yyyy: '' };
}

function buildFechaVc(mm: string, yyyy: string): string {
  const month = Number(mm);
  const year = Number(yyyy);
  if (!month || !year) return '';
  const lastDay = new Date(year, month, 0).getDate();
  return `${String(lastDay).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

function sameRow(a: InventoryItem, b: InventoryItem): boolean {
  if (a._entityKey && b._entityKey && a._entityKey === b._entityKey) return true;
  return a._rowIndex > 0 && a._rowIndex === b._rowIndex;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
}

const KPI_TONE: Record<string, string> = {
  default: 'text-slate-100',
  emerald: 'text-emerald-400',
  amber: 'text-amber-400',
  rose: 'text-rose-400',
};

const Kpi: React.FC<{ label: string; value: React.ReactNode; tone?: keyof typeof KPI_TONE }> = ({
  label,
  value,
  tone = 'default',
}) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2.5">
    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
    <p className={`mt-0.5 text-xl font-black ${KPI_TONE[tone]}`}>{value}</p>
  </div>
);

const ReadingRow: React.FC<{ reading: SessionReading; onRemove?: () => void }> = ({ reading, onRemove }) => (
  <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2.5">
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 font-mono text-[11px] font-bold text-blue-300">
      {reading.sku.slice(0, 4)}
    </span>
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-bold text-slate-100">{reading.sku}</p>
      <p className="truncate text-[11px] text-slate-500">{reading.descripcion || 'Sin descripción'}</p>
      <p className="mt-0.5 truncate text-[11px] text-slate-500">
        {reading.mm && reading.yyyy ? `Vence ${reading.mm}/${reading.yyyy}` : 'Sin vencimiento'} · {formatTime(reading.timestamp)}
      </p>
    </div>
    <div className="shrink-0 text-right">
      <p className="text-lg font-black text-emerald-400">{reading.cantidad}</p>
      <p className="text-[10px] uppercase tracking-wider text-slate-500">unid.</p>
    </div>
    {onRemove && (
      <button
        type="button"
        onClick={onRemove}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-950/50 hover:text-rose-300"
        aria-label={`Quitar ${reading.sku} de la sesión`}
      >
        <X className="h-4 w-4" />
      </button>
    )}
  </div>
);

export interface MobileCountViewProps {
  onClose?: () => void;
  sheetTitle?: string;
}

export const MobileCountView: React.FC<MobileCountViewProps> = ({ onClose, sheetTitle = 'Vencimientos' }) => {
  const { items, headers, setItems, handleInlineSave, sheetConfig } = useDashboardData();
  const { showToast } = useDashboardUI();
  const confirm = useConfirm();

  const [activeTab, setActiveTab] = useState<MobileCountTab>('conteo');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentItem, setCurrentItem] = useState<InventoryItem | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [expiryEnabled, setExpiryEnabled] = useState(false);
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [saving, setSaving] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [readings, setReadings] = useState<SessionReading[]>([]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const customAliases = sheetConfig?.customAliases;

  const skuCol = useMemo(() => findColumnBySemantic(headers, 'sku', customAliases), [headers, customAliases]);
  const descCol = useMemo(() => findColumnBySemantic(headers, 'descripcion', customAliases), [headers, customAliases]);
  const qtyCol = useMemo(() => findColumnBySemantic(headers, 'cantidad', customAliases), [headers, customAliases]);
  const fechaVcCol = useMemo(() => findColumnBySemantic(headers, 'fecha_vc', customAliases), [headers, customAliases]);
  const mesCol = useMemo(() => findColumnBySemantic(headers, 'mes', customAliases), [headers, customAliases]);
  const anioCol = useMemo(() => findColumnBySemantic(headers, 'anio', customAliases), [headers, customAliases]);
  const hasExpiryColumns = Boolean(fechaVcCol || (mesCol && anioCol));

  const searchResults = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (term.length < 2) return [];
    return items
      .filter((item) => {
        const sku = skuCol ? String(item[skuCol] ?? '').toLowerCase() : '';
        const description = descCol ? String(item[descCol] ?? '').toLowerCase() : '';
        return sku.includes(term) || description.includes(term);
      })
      .slice(0, 8);
  }, [items, searchTerm, skuCol, descCol]);

  const findItemBySku = (raw: string): InventoryItem | undefined => {
    const code = raw.trim().toLowerCase();
    if (!code || !skuCol) return undefined;
    return items.find((item) => String(item[skuCol] ?? '').trim().toLowerCase() === code);
  };

  const selectItem = (item: InventoryItem, mode: 'scan' | 'pick') => {
    const sku = skuCol ? String(item[skuCol] ?? '').trim() : '';
    const existing = readings.find((reading) => reading.sku === sku);
    const base = existing?.cantidad ?? 0;
    const expiry = getItemExpiry(item, mesCol, anioCol, fechaVcCol);

    setCurrentItem(item);
    setQuantity(mode === 'scan' ? base + 1 : Math.max(base, 1));
    setMonth(expiry.mm);
    setYear(expiry.yyyy);
    setExpiryEnabled(hasExpiryColumns && Boolean(expiry.mm && expiry.yyyy));
    setSearchTerm('');
    setActiveTab('conteo');
  };

  const handleScanCode = (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    const item = findItemBySku(code);
    if (!item) {
      showToast?.(`SKU ${code} no está en la hoja activa`, 'error', 'No catalogado');
      return;
    }

    const sku = skuCol ? String(item[skuCol] ?? '').trim() : '';
    const currentSku = currentItem && skuCol ? String(currentItem[skuCol] ?? '').trim() : '';
    if (currentItem && sku && sku === currentSku) {
      setQuantity((previous) => previous + 1);
      showToast?.(`${sku} +1`, 'success', 'Escaneo');
      return;
    }

    selectItem(item, 'scan');
    showToast?.(`${sku} listo para contar`, 'success', 'Escaneo');
  };

  const handleSearchSubmit = () => {
    const term = searchTerm.trim();
    if (!term) {
      searchInputRef.current?.focus();
      return;
    }
    if (findItemBySku(term)) {
      handleScanCode(term);
      return;
    }
    if (searchResults.length === 1) {
      selectItem(searchResults[0], 'pick');
      return;
    }
    if (searchResults.length === 0) {
      showToast?.(`Sin coincidencias para "${term}"`, 'warning', 'Búsqueda');
      return;
    }
    showToast?.('Selecciona un producto de la lista', 'info', 'Búsqueda');
  };

  const scanner = useBarcodeScanner({
    elementId: CAMERA_ELEMENT_ID,
    active: cameraActive,
    onScan: (code) => {
      handleScanCode(code);
      setCameraActive(false);
    },
    stopOnScan: true,
    qrbox: 220,
    fps: 12,
  });

  const handleToggleCamera = () => {
    if (cameraActive) {
      void scanner.stop();
      setCameraActive(false);
      return;
    }
    setCameraActive(true);
  };

  const status = currentItem ? getItemStatus(currentItem, headers) : null;
  const theoreticalQty = currentItem && qtyCol ? parseLocaleNumber(currentItem[qtyCol], 0) : 0;

  const totals = useMemo(
    () => ({
      skus: readings.length,
      unidades: readings.reduce((sum, reading) => sum + reading.cantidad, 0),
      diferencias: readings.filter((reading) => reading.cantidad !== reading.teorico).length,
      conVencimiento: readings.filter((reading) => Boolean(reading.mm && reading.yyyy)).length,
      diferenciaNeta: readings.reduce((sum, reading) => sum + (reading.cantidad - reading.teorico), 0),
    }),
    [readings]
  );

  const reconciliation = useMemo(
    () => readings.map((reading) => ({ ...reading, diferencia: reading.cantidad - reading.teorico })),
    [readings]
  );

  const handleSave = async () => {
    if (!currentItem) return;
    const sku = skuCol ? String(currentItem[skuCol] ?? '').trim() : '';
    if (!sku) {
      showToast?.('El registro no tiene SKU y no se puede guardar', 'error', 'Conteo');
      return;
    }

    const counted = Math.max(0, Math.round(Number(quantity) || 0));
    const updates: Record<string, string> = {};
    if (qtyCol) updates[qtyCol] = String(counted);

    let fechaVc = '';
    if (expiryEnabled) {
      const mm = month.padStart(2, '0');
      const yyyy = year.trim();
      if (!/^(0[1-9]|1[0-2])$/.test(mm) || !/^\d{4}$/.test(yyyy)) {
        showToast?.('Selecciona mes y año de vencimiento', 'warning', 'Vencimiento');
        return;
      }
      fechaVc = buildFechaVc(mm, yyyy);
      if (mesCol) updates[mesCol] = mm;
      if (anioCol) updates[anioCol] = yyyy;
      if (fechaVcCol) updates[fechaVcCol] = fechaVc;
    }

    if (Object.keys(updates).length === 0) {
      showToast?.('La hoja no tiene columnas de cantidad ni vencimiento editables', 'error', 'Sin columnas');
      return;
    }

    setSaving(true);
    try {
      const updated: InventoryItem = { ...currentItem, ...updates };
      if (handleInlineSave) {
        await handleInlineSave(updated);
      } else {
        setItems((previous) => previous.map((item) => (sameRow(item, currentItem) ? updated : item)));
      }

      const existing = readings.find((reading) => reading.sku === sku);
      const reading: SessionReading = {
        sku,
        descripcion: descCol ? String(currentItem[descCol] ?? '') : '',
        cantidad: counted,
        teorico: existing?.teorico ?? parseLocaleNumber(qtyCol ? currentItem[qtyCol] : 0, 0),
        mm: expiryEnabled ? month.padStart(2, '0') : existing?.mm ?? '',
        yyyy: expiryEnabled ? year.trim() : existing?.yyyy ?? '',
        fechaVc: expiryEnabled ? fechaVc : existing?.fechaVc ?? '',
        timestamp: new Date().toISOString(),
        rowIndex: currentItem._rowIndex,
        entityKey: currentItem._entityKey,
      };

      setReadings((previous) => {
        const index = previous.findIndex((item) => item.sku === sku);
        if (index === -1) return [reading, ...previous];
        const next = [...previous];
        next[index] = reading;
        return next;
      });

      showToast?.(`${sku}: ${counted} unidad(es) guardadas`, 'success', 'Conteo');
      setCurrentItem(null);
      setQuantity(1);
      setExpiryEnabled(false);
      setMonth('');
      setYear('');
      setSearchTerm('');
      searchInputRef.current?.focus();
    } catch (error: unknown) {
      showToast?.(`No se pudo guardar: ${getErrorMessage(error)}`, 'error', 'Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  const removeReading = (sku: string) => {
    setReadings((previous) => previous.filter((reading) => reading.sku !== sku));
    showToast?.(`${sku} quitado de la sesión`, 'info', 'Lecturas');
  };

  const handleClearSession = async () => {
    const accepted = await confirm({
      title: 'Cerrar sesión de conteo',
      message: 'Se vaciará la lista de lecturas de esta sesión. Los conteos ya guardados en la hoja NO se revierten.',
      confirmLabel: 'Cerrar sesión',
      variant: 'warning',
    });
    if (!accepted) return;
    setReadings([]);
    setCurrentItem(null);
    setSearchTerm('');
    showToast?.('Sesión de conteo reiniciada', 'info', 'Sesión');
  };

  const renderConteo = () => (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-black">
        <div
          id={CAMERA_ELEMENT_ID}
          className={cameraActive ? 'min-h-[220px] w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover' : 'hidden'}
        />
        {!cameraActive && (
          <button
            type="button"
            onClick={handleToggleCamera}
            className="flex w-full flex-col items-center justify-center gap-3 px-6 py-9 text-center transition-colors hover:bg-slate-900/60"
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
              <Scan className="h-8 w-8" />
            </span>
            <span className="text-lg font-black text-slate-100">Activar cámara</span>
            <span className="max-w-xs text-sm leading-relaxed text-slate-400">
              Escanea el código de barras del producto. También puedes usar el lector láser o escribir el SKU.
            </span>
          </button>
        )}
        {cameraActive && (
          <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/90 px-3 py-2">
            <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-300">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  scanner.status === 'RUNNING' ? 'animate-pulse bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span className="truncate">
                {scanner.status === 'RUNNING'
                  ? 'Buscando código...'
                  : scanner.status === 'STARTING'
                    ? 'Iniciando cámara...'
                    : 'Cámara detenida'}
              </span>
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              {scanner.cameras.length > 1 && (
                <button
                  type="button"
                  onClick={() => void scanner.switchCamera()}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-300"
                  aria-label="Cambiar cámara"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleCamera}
                className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
        {cameraActive && scanner.error && (
          <div className="flex items-start gap-2 border-t border-rose-900/60 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <p>{scanner.error}</p>
              <button
                type="button"
                onClick={() => void scanner.start()}
                className="mt-1 font-bold text-rose-100 underline"
              >
                Reintentar
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-3">
        <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          <Search className="h-3.5 w-3.5" /> Buscar o escribir SKU
        </label>
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Barcode className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
            <input
              ref={searchInputRef}
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleSearchSubmit();
                }
              }}
              autoComplete="off"
              placeholder="SKU o descripción"
              className="h-14 w-full rounded-xl border border-slate-700 bg-slate-950 pl-11 pr-10 text-base font-semibold text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  searchInputRef.current?.focus();
                }}
                className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-800 hover:text-slate-200"
                aria-label="Limpiar búsqueda"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleSearchSubmit}
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition-colors hover:bg-emerald-700"
            aria-label="Buscar"
          >
            <Search className="h-6 w-6" />
          </button>
        </div>
        <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-500">
          <Keyboard className="h-3.5 w-3.5" /> Lector láser: enfoca el campo y dispara. Enter también busca.
        </p>
        {searchResults.length > 0 && (
          <ul className="mt-2 max-h-64 divide-y divide-slate-800 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950">
            {searchResults.map((item) => {
              const sku = skuCol ? String(item[skuCol] ?? '') : '';
              return (
                <li key={`${item._entityKey ?? 'row'}-${item._rowIndex}`}>
                  <button
                    type="button"
                    onClick={() => selectItem(item, 'pick')}
                    className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-slate-900"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 font-mono text-[11px] font-bold text-blue-300">
                      {sku.slice(0, 4)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-200">
                        {descCol ? String(item[descCol] ?? sku) : sku}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        SKU {sku} · Stock {qtyCol ? String(item[qtyCol] ?? '-') : '-'}
                      </span>
                    </span>
                    <Plus className="h-4 w-4 shrink-0 text-emerald-400" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-400">
        <span>
          {totals.skus} SKU(s) en sesión
        </span>
        <span>
          Total: <span className="text-base font-black text-emerald-400">{totals.unidades}</span>
        </span>
      </div>

      {currentItem && (
        <div className="rounded-2xl border border-emerald-500/30 bg-slate-900 p-4 shadow-lg shadow-emerald-950/30">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Producto seleccionado</p>
              <p className="mt-1 truncate text-2xl font-black text-white">
                {skuCol ? String(currentItem[skuCol] ?? '') : ''}
              </p>
              <p className="mt-0.5 line-clamp-2 text-sm text-slate-300">
                {descCol ? String(currentItem[descCol] ?? '') : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCurrentItem(null)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-800 hover:text-slate-200"
              aria-label="Quitar selección"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {status && (
              <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold ${status.color}`}>
                {status.icon}
                {status.label}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-300">
              <Package className="h-3.5 w-3.5" /> Teórico: {theoreticalQty}
            </span>
            {status && status.daysToExpiry !== null && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-300">
                <CalendarDays className="h-3.5 w-3.5" />
                {status.daysToExpiry >= 0
                  ? `${status.daysToExpiry} días para vencer`
                  : `vencido hace ${Math.abs(status.daysToExpiry)} días`}
              </span>
            )}
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Cantidad contada</span>
              <div className="flex gap-1">
                {[5, 10, 25].map((step) => (
                  <button
                    key={step}
                    type="button"
                    onClick={() => setQuantity((previous) => previous + step)}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700"
                  >
                    +{step}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setQuantity((previous) => Math.max(0, previous - 1))}
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-slate-700 bg-slate-800 text-slate-200 active:scale-95"
                aria-label="Restar unidad"
              >
                <Minus className="h-7 w-7" />
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={quantity}
                onChange={(event) => setQuantity(Math.max(0, Number(event.target.value) || 0))}
                className="h-16 min-w-0 flex-1 rounded-2xl border border-slate-700 bg-slate-950 text-center text-4xl font-black text-white focus:border-emerald-500 focus:outline-none"
                aria-label="Cantidad contada"
              />
              <button
                type="button"
                onClick={() => setQuantity((previous) => previous + 1)}
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-emerald-500 text-white active:scale-95"
                aria-label="Sumar unidad"
              >
                <Plus className="h-8 w-8" />
              </button>
            </div>
          </div>

          {hasExpiryColumns && (
            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <label className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-bold text-slate-200">
                  <CalendarDays className="h-4 w-4 text-blue-400" /> Capturar vencimiento
                </span>
                <input
                  type="checkbox"
                  checked={expiryEnabled}
                  onChange={(event) => setExpiryEnabled(event.target.checked)}
                  className="h-5 w-5 accent-emerald-500"
                />
              </label>
              {expiryEnabled && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">Mes</span>
                    <select
                      value={month}
                      onChange={(event) => setMonth(event.target.value)}
                      className="h-12 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-base font-semibold text-slate-100 focus:border-emerald-500 focus:outline-none"
                    >
                      <option value="">MM</option>
                      {MONTHS.map((label, index) => (
                        <option key={label} value={String(index + 1).padStart(2, '0')}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">Año</span>
                    <select
                      value={year}
                      onChange={(event) => setYear(event.target.value)}
                      className="h-12 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-base font-semibold text-slate-100 focus:border-emerald-500 focus:outline-none"
                    >
                      <option value="">YYYY</option>
                      {YEAR_OPTIONS.map((option) => (
                        <option key={option} value={String(option)}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {expiryEnabled && month && year && (
                <p className="mt-2 text-xs text-slate-400">
                  Se guardará como <span className="font-bold text-slate-200">{buildFechaVc(month, year)}</span> (último día del mes).
                </p>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="mt-4 flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 text-xl font-black text-white shadow-lg shadow-emerald-950/40 transition-colors hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-60"
          >
            {saving ? <RefreshCw className="h-6 w-6 animate-spin" /> : <CheckCircle2 className="h-6 w-6" />}
            {saving ? 'Guardando...' : 'Guardar conteo'}
          </button>
        </div>
      )}

      {!currentItem && readings.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Últimas lecturas</h2>
            <button
              type="button"
              onClick={() => setActiveTab('lecturas')}
              className="text-xs font-bold text-emerald-400"
            >
              Ver todas
            </button>
          </div>
          <div className="space-y-2">
            {readings.slice(0, 4).map((reading) => (
              <ReadingRow key={reading.sku} reading={reading} />
            ))}
          </div>
        </div>
      )}

      {!currentItem && readings.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-4 py-8 text-center">
          <Package className="mx-auto h-10 w-10 text-slate-600" />
          <p className="mt-3 text-base font-bold text-slate-200">Sin lecturas todavía</p>
          <p className="mt-1 text-sm text-slate-500">Escanea o busca un SKU para capturar su cantidad y vencimiento.</p>
        </div>
      )}
    </div>
  );

  const renderLecturas = () => (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Kpi label="SKUs" value={totals.skus} />
        <Kpi label="Unidades" value={totals.unidades} tone="emerald" />
        <Kpi label="Con venc." value={totals.conVencimiento} />
      </div>
      {readings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-4 py-10 text-center">
          <FileText className="mx-auto h-10 w-10 text-slate-600" />
          <p className="mt-3 text-base font-bold text-slate-200">Aún no hay lecturas</p>
          <p className="mt-1 text-sm text-slate-500">Cada conteo guardado aparecerá aquí.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {readings.map((reading) => (
            <ReadingRow key={reading.sku} reading={reading} onRemove={() => removeReading(reading.sku)} />
          ))}
        </div>
      )}
    </div>
  );

  const renderCuadratura = () => (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Kpi label="Cuadrados" value={readings.length - totals.diferencias} tone="emerald" />
        <Kpi label="Diferencias" value={totals.diferencias} tone="amber" />
        <Kpi label="Dif. neta" value={`${totals.diferenciaNeta > 0 ? '+' : ''}${totals.diferenciaNeta}`} tone={totals.diferenciaNeta === 0 ? 'emerald' : totals.diferenciaNeta > 0 ? 'amber' : 'rose'} />
      </div>
      {readings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-4 py-10 text-center">
          <Clock className="mx-auto h-10 w-10 text-slate-600" />
          <p className="mt-3 text-base font-bold text-slate-200">Sin datos para cuadrar</p>
          <p className="mt-1 text-sm text-slate-500">Guarda al menos un conteo para comparar contra el stock teórico.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-800">
          <div className="grid grid-cols-[1.4fr_0.7fr_0.7fr_0.8fr] gap-2 bg-slate-900 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            <span>SKU</span>
            <span className="text-right">Teórico</span>
            <span className="text-right">Contado</span>
            <span className="text-right">Dif.</span>
          </div>
          <div className="divide-y divide-slate-800">
            {reconciliation.map((row) => (
              <div
                key={row.sku}
                className="grid grid-cols-[1.4fr_0.7fr_0.7fr_0.8fr] items-center gap-2 bg-slate-950 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-200">{row.sku}</p>
                  <p className="truncate text-[10px] text-slate-500">{row.descripcion || '—'}</p>
                </div>
                <span className="text-right text-sm text-slate-400">{row.teorico}</span>
                <span className="text-right text-sm font-bold text-slate-100">{row.cantidad}</span>
                <span
                  className={`text-right text-sm font-black ${
                    row.diferencia === 0 ? 'text-emerald-400' : row.diferencia > 0 ? 'text-amber-400' : 'text-rose-400'
                  }`}
                >
                  {row.diferencia > 0 ? '+' : ''}
                  {row.diferencia}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs leading-relaxed text-slate-500">
        El stock teórico se captura al seleccionar el SKU y no cambia durante la sesión. Una diferencia positiva es sobrante y una negativa es faltante.
      </p>
    </div>
  );

  const renderSesion = () => (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Sesión activa</p>
        <h2 className="mt-1 text-xl font-black text-white">{sheetTitle}</h2>
        <p className="mt-1 text-sm text-slate-400">
          {new Date().toLocaleDateString('es-CL', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Kpi label="Lecturas" value={totals.skus} />
          <Kpi label="Unidades" value={totals.unidades} tone="emerald" />
          <Kpi label="Diferencias" value={totals.diferencias} tone="amber" />
          <Kpi label="Con vencimiento" value={totals.conVencimiento} />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <h3 className="text-sm font-bold text-slate-200">Columnas detectadas</h3>
        <ul className="mt-2 space-y-1 text-sm text-slate-400">
          <li>
            SKU: <span className="font-semibold text-slate-200">{skuCol ?? 'no detectada'}</span>
          </li>
          <li>
            Cantidad: <span className="font-semibold text-slate-200">{qtyCol ?? 'no detectada'}</span>
          </li>
          <li>
            Vencimiento:{' '}
            <span className="font-semibold text-slate-200">
              {fechaVcCol ?? (mesCol && anioCol ? `${mesCol} + ${anioCol}` : 'no detectado')}
            </span>
          </li>
        </ul>
        {!qtyCol && (
          <p className="mt-2 flex items-start gap-2 text-xs text-amber-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            No hay columna de cantidad: el conteo no se podrá guardar en esta hoja.
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={() => void handleClearSession()}
        disabled={readings.length === 0}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl border border-rose-800 bg-rose-950/40 text-base font-bold text-rose-200 transition-colors hover:bg-rose-950/70 disabled:opacity-40"
      >
        <Trash2 className="h-5 w-5" /> Cerrar y limpiar sesión
      </button>
      <p className="text-xs leading-relaxed text-slate-500">
        Cerrar la sesión solo limpia la lista local. Los conteos guardados permanecen en la hoja y se sincronizan con Google Sheets.
      </p>
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-slate-950 text-slate-100">
      <MobileCountHeader
        onClose={onClose}
        sheetTitle={sheetTitle}
        scanActive={cameraActive}
        onToggleScan={handleToggleCamera}
      />

      <main className="min-h-0 flex-1 overflow-y-auto px-3 py-3 pb-6">
        {activeTab === 'conteo' && renderConteo()}
        {activeTab === 'lecturas' && renderLecturas()}
        {activeTab === 'cuadratura' && renderCuadratura()}
        {activeTab === 'sesion' && renderSesion()}
      </main>

      <nav className="flex-shrink-0 border-t border-slate-800 bg-slate-950 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-4">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`flex min-h-[64px] flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors ${
                  active ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon className="h-6 w-6" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
