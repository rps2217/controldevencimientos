import React, { useMemo, useState } from 'react';
import {
  X, ChevronDown, ChevronLeft, ChevronRight, Sparkles, Barcode as BarcodeIcon,
  Edit2, Trash2, Printer, Share2, MoreHorizontal, AlertCircle, CheckCircle2
} from 'lucide-react';
import { InventoryItem, EventCategory, SheetRecord, FormatRule } from '../../../types';
import { getItemStatus, ItemStatusResult } from '../../../utils/dateCalculations';
import { createColumnsContext } from '../../../utils/pureCalculations';
import { findColumnBySemantic } from '../../../utils/columnAliases';
import { getMasterCatalogIndex } from '../../../utils/masterCatalogResolver';
import { Barcode } from '../../common/Barcode';
import { STORAGE_KEYS, readStorage, booleanMapSchema } from '../../../utils/appStorage';
import { evaluateItemFormatRules } from '../../../utils/formatRulesEngine';

// Subcomponents existentes (reutilizados para no duplicar lógica)
import { ItemDetailMasterRefCard } from './ItemDetailMasterRefCard';
import { ItemDetailStatusBanner } from './ItemDetailStatusBanner';
import { ItemDetailFieldsGrid } from './ItemDetailFieldsGrid';
import { ItemDetailParentChild } from './ItemDetailParentChild';

interface ItemDetailMobileProps {
  product: InventoryItem | null;
  onClose: () => void;
  onEdit: (product: InventoryItem) => void;
  onCopy?: (product: InventoryItem) => void;
  onDeleteRow?: (product: InventoryItem) => void;
  onPrintBarcode?: (product: InventoryItem) => void;
  onPrintBluetooth?: (product: InventoryItem) => void;
  onNewEventForProduct: (sku: string, category?: EventCategory) => void;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
  currentIndex?: number;
  totalCount?: number;
  allMainItems: InventoryItem[];
  policies: SheetRecord[];
  products?: SheetRecord[];
  customAliases?: Record<string, string[]>;
  formatRules?: FormatRule[];
  onOpenParentChildInspector?: (entityType: 'sku' | 'proveedor' | 'bodega', entityValue: string) => void;
  onSelectRelatedItem?: (item: InventoryItem) => void;
  onDraftCanje?: (product: InventoryItem) => void;
  onRegisterMerma?: (product: InventoryItem) => void;
  onOpenDrainageReport?: () => void;
}

const EMPTY_STATUS: ItemStatusResult = {
  code: 'NORMAL',
  actionType: 'SIN_ACCION',
  label: 'Sin datos',
  actionLabel: 'Sin datos',
  actionColor: '',
  color: '',
  icon: <></>,
  actionIcon: <></>,
  daysToRetire: null,
  daysToExpiry: null,
};

export const ItemDetailMobile: React.FC<ItemDetailMobileProps> = ({
  product,
  onClose,
  onEdit,
  onCopy,
  onDeleteRow,
  onPrintBarcode,
  onPrintBluetooth,
  onNewEventForProduct,
  onNavigatePrev,
  onNavigateNext,
  currentIndex,
  totalCount,
  allMainItems,
  policies = [],
  products = [],
  customAliases,
  formatRules = [],
  onOpenParentChildInspector,
  onSelectRelatedItem,
  onDraftCanje,
  onRegisterMerma,
  onOpenDrainageReport
}) => {
  // ===== TODOS LOS HOOKS AL PRINCIPIO (Reglas de React Hooks) =====
  const [hiddenFields, setHiddenFields] = useState<Record<string, boolean>>(() =>
    readStorage<Record<string, boolean>>(STORAGE_KEYS.DETAIL_HIDDEN_FIELDS, booleanMapSchema, {})
  );
  const [showAllFields, setShowAllFields] = useState(false);
  const [showBarcode, setShowBarcode] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const [, setExpandedRelatedContext] = useState<{
    title: string;
    entityValue: string;
    entityType: 'sku' | 'proveedor' | 'bodega';
    batches: InventoryItem[];
  } | null>(null);

  const safeProduct: InventoryItem | null = product;

  const productKeys = useMemo<string[]>(
    () => (safeProduct ? Object.keys(safeProduct).filter(k => !k.startsWith('_')) : []),
    [safeProduct]
  );

  const columnsContext = useMemo(
    () => createColumnsContext(productKeys),
    [productKeys]
  );

  const semanticMeta = useMemo(() => {
    const skuKey =
      findColumnBySemantic(productKeys, 'sku', customAliases) ||
      productKeys.find(k => /sku|c[oó]digo|code|item/i.test(k)) ||
      'SKU';
    const nameKey =
      findColumnBySemantic(productKeys, 'descripcion', customAliases) ||
      productKeys.find(k => /descrip|nombre|name|title/i.test(k)) ||
      '';
    const providerCol = findColumnBySemantic(productKeys, 'proveedor', customAliases);
    const bodegaCol = findColumnBySemantic(productKeys, 'frc_bod', customAliases);

    const hasSku = findColumnBySemantic(productKeys, 'sku', customAliases) !== undefined;
    const hasFechaVc =
      findColumnBySemantic(productKeys, 'fecha_vc', customAliases) !== undefined ||
      (findColumnBySemantic(productKeys, 'mes', customAliases) !== undefined &&
        findColumnBySemantic(productKeys, 'anio', customAliases) !== undefined);
    const hasTipoEvento = findColumnBySemantic(productKeys, 'tipo_evento', customAliases) !== undefined;

    let detailMode: 'vencimiento' | 'incidencia' | 'catalogo' | 'politica' = 'vencimiento';
    if (hasTipoEvento) {
      detailMode = 'incidencia';
    } else if (hasSku) {
      detailMode = hasFechaVc ? 'vencimiento' : 'catalogo';
    }

    return { skuKey, nameKey, providerCol, bodegaCol, detailMode };
  }, [productKeys, customAliases]);

  const { skuKey, nameKey, providerCol, bodegaCol, detailMode } = semanticMeta;

  const sku = safeProduct && safeProduct[skuKey] != null && String(safeProduct[skuKey]).trim() !== '' ? String(safeProduct[skuKey]) : '-';
  const name = nameKey && safeProduct && safeProduct[nameKey] != null ? String(safeProduct[nameKey]) : 'Detalle del Registro';
  const providerVal = safeProduct && providerCol ? safeProduct[providerCol] : undefined;
  const bodegaVal = safeProduct && bodegaCol ? safeProduct[bodegaCol] : undefined;

  const status = useMemo(
    () => (safeProduct ? getItemStatus(safeProduct, productKeys, columnsContext) : EMPTY_STATUS),
    [safeProduct, productKeys, columnsContext]
  );

  const masterSummary = useMemo(() => {
    if (!sku || sku === '-' || products.length === 0) return null;
    return getMasterCatalogIndex(products, customAliases).getBySku(sku);
  }, [sku, products, customAliases]);

  const formatResult = useMemo(() => {
    if (formatRules.length === 0) return null;
    return safeProduct ? evaluateItemFormatRules(safeProduct, productKeys, formatRules, detailMode, customAliases) : null;
  }, [safeProduct, productKeys, formatRules, detailMode, customAliases]);

  const canDelete = Boolean(onDeleteRow);
  const canEdit = Boolean(onEdit);
  const canPrintBarcode = Boolean(onPrintBarcode);
  const canPrintBluetooth = Boolean(onPrintBluetooth);
  const canCopy = Boolean(onCopy);

  if (!product) return null;

  const toggleFieldVisibility = (field: string) => {
    setHiddenFields(prev => {
      const next = { ...prev, [field]: !prev[field] };
      try {
        localStorage.setItem(STORAGE_KEYS.DETAIL_HIDDEN_FIELDS, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleShowAllFields = () => {
    setShowAllFields(true);
    try {
      localStorage.removeItem(STORAGE_KEYS.DETAIL_HIDDEN_FIELDS);
    } catch {
      // Ignore storage errors
    }
  };

  const handleNavigatePrev = () => {
    setExpandedRelatedContext(null);
    onNavigatePrev?.();
  };

  const handleNavigateNext = () => {
    setExpandedRelatedContext(null);
    onNavigateNext?.();
  };

  const handleToggleActions = () => setShowActions(prev => !prev);

  return (
    <div className="fixed inset-0 z-50 bg-[var(--app-canvas)] flex flex-col overflow-hidden animate-in fade-in duration-200">
      {/* Header móvil */}
      <div className="flex-shrink-0 px-3.5 py-2.5 border-b border-[var(--app-border)] bg-[var(--app-chrome)] z-10">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--app-surface-elevated)] border border-[var(--app-border)] text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)] transition-colors cursor-pointer shrink-0"
            aria-label="Cerrar detalle"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex-1 min-w-0 pl-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-semibold text-[var(--app-ink-muted)] whitespace-nowrap">
                {detailMode === 'vencimiento' ? 'Vencimiento' : detailMode === 'incidencia' ? 'Incidencia' : detailMode === 'catalogo' ? 'Catálogo' : 'Política'}
              </span>
              {detailMode === 'vencimiento' && status && (
                <span className={`shrink-0 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${status.color}`}>
                  {status.icon}
                  <span>{status.label}</span>
                </span>
              )}
            </div>
            <h1 className="text-base font-bold text-[var(--app-ink)] leading-tight truncate mt-0.5">{name}</h1>
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--app-ink-muted)] mt-0.5 min-w-0">
              <span className="font-mono tabular-nums shrink-0">{sku}</span>
              {providerVal && (
                <>
                  <span aria-hidden="true" className="text-[var(--app-border-strong)]">·</span>
                  <span className="truncate">{String(providerVal)}</span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleActions}
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 border ${
              showActions
                ? 'bg-[#2a241c] text-[#fcfaf6] border-transparent dark:bg-[#14171c] dark:text-[#eef1f6] dark:border-[var(--app-border-strong)]'
                : 'bg-[var(--app-surface-elevated)] border-[var(--app-border)] text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)]'
            }`}
            aria-label="Más acciones"
            aria-expanded={showActions}
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Navegación fija entre registros (fuera del padding del cuerpo) */}
      {totalCount && totalCount > 1 && (
        <div className="flex-shrink-0 px-3.5 py-2 border-b border-[var(--app-border)] bg-[var(--app-chrome)]/85">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={handleNavigatePrev}
              disabled={!currentIndex || currentIndex <= 1}
              aria-label="Registro anterior"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--app-border-strong)] bg-[var(--app-surface-elevated)] text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold tabular-nums text-[var(--app-ink-muted)] whitespace-nowrap">
              {currentIndex || 1} / {totalCount}
            </span>
            <button
              type="button"
              onClick={handleNavigateNext}
              disabled={!currentIndex || currentIndex >= totalCount}
              aria-label="Registro siguiente"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--app-border-strong)] bg-[var(--app-surface-elevated)] text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Contenido scrollable */}
      <div className="flex-1 overflow-y-auto p-3.5 pb-6">
        {/* Estado y catálogo maestro */}
        <div className="flex flex-col gap-3 mb-3.5">
          <ItemDetailStatusBanner
            status={status}
            detailMode={detailMode}
            onDraftCanje={onDraftCanje ? () => onDraftCanje(product) : undefined}
            onRegisterMerma={onRegisterMerma ? () => onRegisterMerma(product) : undefined}
            onOpenDrainageReport={onOpenDrainageReport}
          />
          {masterSummary && <ItemDetailMasterRefCard masterSummary={masterSummary} />}
        </div>

        {/* Campos del registro */}
        <div className="border border-[var(--app-border)] rounded-2xl p-4 bg-[var(--app-surface)] shadow-sm">
          <ItemDetailFieldsGrid
            product={product}
            productKeys={productKeys}
            orderedKeys={productKeys}
            hiddenFields={hiddenFields}
            showAllFields={showAllFields}
            isConfiguringFields={false}
            setShowAllFields={setShowAllFields}
            setIsConfiguringFields={setShowAllFields}
            toggleFieldVisibility={toggleFieldVisibility}
            handleShowAllFields={handleShowAllFields}
            customAliases={customAliases}
            formatResult={formatResult}
            isIncidencia={detailMode === 'incidencia'}
          />
          {!showAllFields && hiddenFields[skuKey ?? 'SKU'] === false && (
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={handleShowAllFields}
                className="flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
              >
                <ChevronDown className="w-3 h-3 rotate-180" />
                Mostrar todos los campos
              </button>
            </div>
          )}
        </div>

        {/* Código de barras */}
        {sku && sku !== '-' && (
          <div className="mt-3.5 border border-[var(--app-border)] rounded-2xl p-4 bg-[var(--app-surface)] shadow-sm">
            <div className={`flex items-center justify-between ${showBarcode ? 'pb-3 border-b border-[var(--app-border)] mb-3' : ''}`}>
              <button
                type="button"
                onClick={() => setShowBarcode(!showBarcode)}
                className="flex items-center gap-2 text-sm font-bold text-[var(--app-ink)] transition-colors hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer w-full justify-between"
              >
                <span className="flex items-center gap-2">
                  <BarcodeIcon className="w-4 h-4 text-indigo-500" />
                  <span>Código de Barras ({sku})</span>
                </span>
                <ChevronDown className={`w-4 h-4 text-[var(--app-ink-muted)] transition-transform ${showBarcode ? 'rotate-180' : ''}`} />
              </button>
            </div>
            {showBarcode && (
              <div className="flex items-center justify-center p-4 bg-white rounded-xl border border-[var(--app-border)]">
                <Barcode value={sku} width={2} height={60} showText={true} />
              </div>
            )}
          </div>
        )}

        {/* Registros relacionados */}
        <div className="mt-3.5 border border-[var(--app-border)] rounded-2xl p-4 bg-[var(--app-surface)] shadow-sm">
          <ItemDetailParentChild
            sku={sku}
            provider={providerVal ? String(providerVal) : undefined}
            warehouse={bodegaVal ? String(bodegaVal) : undefined}
            allMainItems={allMainItems}
            products={products}
            policies={policies}
            onSelectRelatedItem={onSelectRelatedItem || onEdit}
            onNewEventForProduct={onNewEventForProduct}
            onOpenInspector={onOpenParentChildInspector}
            customAliases={customAliases}
            onExpandFullView={(ctx) => setExpandedRelatedContext(ctx)}
          />
        </div>
      </div>

      {/* Barra inferior ergonómica: máximo 2 acciones principales */}
      <div className="flex-shrink-0 px-3.5 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] border-t border-[var(--app-border)] bg-[var(--app-chrome)]">
        <div className="flex items-center gap-2.5">
          {canEdit && (
            <button
              type="button"
              onClick={() => { onClose(); onEdit(product); }}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-white text-sm font-semibold hover:bg-blue-700 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
            >
              <Edit2 className="w-4 h-4 shrink-0" />
              <span>Editar</span>
            </button>
          )}
          {onNewEventForProduct && (
            <button
              type="button"
              onClick={() => { onClose(); onNewEventForProduct(sku); }}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--app-border-strong)] bg-[var(--app-surface-elevated)] px-4 text-[var(--app-ink)] text-sm font-semibold hover:bg-[var(--app-chrome-hover)] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>Nuevo Evento</span>
            </button>
          )}
        </div>
      </div>

      {/* Bottom Sheet limpio para acciones secundarias y destructivas */}
      {showActions && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="Acciones del registro">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
            onClick={() => setShowActions(false)}
          />
          <div className="relative z-10 rounded-t-3xl bg-[var(--app-surface-elevated)] border-t border-[var(--app-border-strong)] px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl animate-in slide-in-from-bottom duration-200">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[var(--app-border-strong)]" aria-hidden="true" />
            <div className="mb-2 px-1 text-xs font-semibold text-[var(--app-ink-muted)]">
              Acciones adicionales
            </div>
            <div className="grid grid-cols-2 gap-2">
              {canPrintBarcode && (
                <button
                  type="button"
                  onClick={() => { setShowActions(false); onClose(); onPrintBarcode?.(product); }}
                  className="flex h-11 items-center gap-2.5 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] px-3 text-sm font-medium text-[var(--app-ink)] cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-[var(--app-ink-muted)] shrink-0" />
                  <span className="truncate">Imprimir</span>
                </button>
              )}
              {canPrintBluetooth && (
                <button
                  type="button"
                  onClick={() => { setShowActions(false); onClose(); onPrintBluetooth?.(product); }}
                  className="flex h-11 items-center gap-2.5 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] px-3 text-sm font-medium text-[var(--app-ink)] cursor-pointer"
                >
                  <BarcodeIcon className="w-4 h-4 text-indigo-500 shrink-0" />
                  <span className="truncate">Etiqueta BT</span>
                </button>
              )}
              {canCopy && (
                <button
                  type="button"
                  onClick={() => { setShowActions(false); onClose(); onCopy?.(product); }}
                  className="flex h-11 items-center gap-2.5 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] px-3 text-sm font-medium text-[var(--app-ink)] cursor-pointer"
                >
                  <Share2 className="w-4 h-4 text-[var(--app-ink-muted)] shrink-0" />
                  <span className="truncate">Duplicar</span>
                </button>
              )}
              {onDraftCanje && (
                <button
                  type="button"
                  onClick={() => { setShowActions(false); onClose(); onDraftCanje(product); }}
                  className="flex h-11 items-center gap-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 text-sm font-medium text-amber-800 dark:text-amber-300 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span className="truncate">Canje</span>
                </button>
              )}
              {onRegisterMerma && (
                <button
                  type="button"
                  onClick={() => { setShowActions(false); onClose(); onRegisterMerma(product); }}
                  className="flex h-11 items-center gap-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 px-3 text-sm font-medium text-orange-800 dark:text-orange-300 cursor-pointer"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span className="truncate">Merma</span>
                </button>
              )}
              {onOpenDrainageReport && (
                <button
                  type="button"
                  onClick={() => { setShowActions(false); onClose(); onOpenDrainageReport(); }}
                  className="flex h-11 items-center gap-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 px-3 text-sm font-medium text-blue-800 dark:text-blue-300 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">Drenaje</span>
                </button>
              )}
            </div>
            {canDelete && (
              <button
                type="button"
                onClick={() => { setShowActions(false); onClose(); onDeleteRow?.(product); }}
                className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 text-sm font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Eliminar registro</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowActions(false)}
              className="mt-2 flex h-11 w-full items-center justify-center rounded-xl text-sm font-semibold text-[var(--app-ink-muted)] hover:bg-[var(--app-chrome-hover)] cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};