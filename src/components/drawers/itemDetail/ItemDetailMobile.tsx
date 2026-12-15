import React, { useMemo, useState } from 'react';
import { 
  X, ChevronDown, ChevronLeft, ChevronRight, Sparkles, Barcode as BarcodeIcon, 
  Edit2, Trash2, Printer, Share2, MoreHorizontal, AlertCircle, CheckCircle2 
} from 'lucide-react';
import { InventoryItem, EventCategory, SheetRecord, FormatRule } from '../../../types';
import { getItemStatus, formatDisplayDate, ItemStatusResult } from '../../../utils/dateCalculations';
import { findColumnBySemantic } from '../../../utils/columnAliases';
import { findMasterProduct, getMasterProductSummary } from '../../../utils/referenceResolver';
import { Barcode } from '../../common/Barcode';
import { STORAGE_KEYS, readStorage, booleanMapSchema } from '../../../utils/appStorage';
import { evaluateItemFormatRules } from '../../../utils/formatRulesEngine';

// Subcomponents existentes (reutilizados para no duplicar lógica)
import { ItemDetailHeader } from './ItemDetailHeader';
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
  const [expandedRelatedContext, setExpandedRelatedContext] = useState<{
    title: string;
    entityValue: string;
    entityType: 'sku' | 'proveedor' | 'bodega';
    batches: InventoryItem[];
  } | null>(null);

  // Producto nulo-safe para cálculos de memo
  const safeProduct: InventoryItem | null = product;
  const productKeys: string[] = safeProduct ? Object.keys(safeProduct).filter(k => !k.startsWith('_')) : [];

  const skuKey = findColumnBySemantic(productKeys, 'sku', customAliases) || productKeys.find(k => /sku|c[oó]digo|code|item/i.test(k)) || 'SKU';
  const nameKey = findColumnBySemantic(productKeys, 'descripcion', customAliases) || productKeys.find(k => /descrip|nombre|name|title/i.test(k)) || '';
  const providerCol = findColumnBySemantic(productKeys, 'proveedor', customAliases);
  const bodegaCol = findColumnBySemantic(productKeys, 'frc_bod', customAliases);

  const hasSku = findColumnBySemantic(productKeys, 'sku', customAliases) !== undefined;
  const hasFechaVc = (
    findColumnBySemantic(productKeys, 'fecha_vc', customAliases) !== undefined ||
    (findColumnBySemantic(productKeys, 'mes', customAliases) !== undefined &&
      findColumnBySemantic(productKeys, 'anio', customAliases) !== undefined)
  );
  const hasTipoEvento = findColumnBySemantic(productKeys, 'tipo_evento', customAliases) !== undefined;

  let detailMode: 'vencimiento' | 'incidencia' | 'catalogo' | 'politica' = 'vencimiento';

  if (hasTipoEvento) {
    detailMode = 'incidencia';
  } else if (hasSku) {
    if (hasFechaVc) {
      detailMode = 'vencimiento';
    } else {
      detailMode = 'catalogo';
    }
  }

  const sku = safeProduct && safeProduct[skuKey] != null && String(safeProduct[skuKey]).trim() !== '' ? String(safeProduct[skuKey]) : '-';
  const name = nameKey && safeProduct && safeProduct[nameKey] != null ? String(safeProduct[nameKey]) : 'Detalle del Registro';
  const providerVal = safeProduct ? safeProduct[providerCol!] : undefined;
  const bodegaVal = safeProduct ? safeProduct[bodegaCol!] : undefined;

  const status = safeProduct ? getItemStatus(safeProduct, productKeys) : ({ code: 'NORMAL', actionType: 'SIN_ACCION', label: 'Sin datos', actionLabel: 'Sin datos', actionColor: '', color: '', icon: <></>, actionIcon: <></>, daysToRetire: null, daysToExpiry: null } as ItemStatusResult);

  const masterProduct = useMemo(() => {
    if (!sku || sku === '-' || products.length === 0) return null;
    return findMasterProduct(sku, products, customAliases);
  }, [sku, products, customAliases]);

  const masterSummary = useMemo(() => {
    if (!masterProduct) return null;
    return getMasterProductSummary(masterProduct, customAliases);
  }, [masterProduct, customAliases]);

  const formatResult = useMemo(() => {
    if (formatRules.length === 0) return null;
    return safeProduct ? evaluateItemFormatRules(safeProduct, productKeys, formatRules, detailMode, customAliases) : null;
  }, [safeProduct, productKeys, formatRules, detailMode, customAliases]);

  const orderedKeys = useMemo(() => productKeys, [productKeys]);

  const canDelete = Boolean(onDeleteRow);
  const canEdit = Boolean(onEdit);
  const canPrintBarcode = Boolean(onPrintBarcode);
  const canPrintBluetooth = Boolean(onPrintBluetooth);
  const canCopy = Boolean(onCopy);

  const hasSecondaryActions = Boolean(
    onCopy || onPrintBarcode || onPrintBluetooth || onDraftCanje || onRegisterMerma || onOpenDrainageReport
  );

  if (!product) return null;

  const toggleFieldVisibility = (field: string) => {
    setHiddenFields(prev => {
      const next = { ...prev, [field]: !prev[field] };
      try {
        localStorage.setItem(STORAGE_KEYS.DETAIL_HIDDEN_FIELDS, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleShowAllFields = () => {
    setShowAllFields(true);
    try {
      localStorage.removeItem(STORAGE_KEYS.DETAIL_HIDDEN_FIELDS);
    } catch {}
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
    <div className="fixed inset-0 z-50 bg-white dark:bg-slate-900 flex flex-col overflow-hidden animate-in fade-in duration-200">
      {/* Header móvil */}
      <div className="flex-shrink-0 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 backdrop-blur-md z-10">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            aria-label="Cerrar detalle"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex-1 min-w-0 pl-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                {detailMode === 'vencimiento' ? 'Vencimiento' : detailMode === 'incidencia' ? 'Incidencia' : detailMode === 'catalogo' ? 'Catálogo' : 'Política'}
              </span>
              {status && (
                <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold">{status.label}</span>
              )}
            </div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">{name}</h1>
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
              <span className="font-mono text-xs">{sku}</span>
              <span className="w-0.5 h-3 bg-slate-400 dark:bg-slate-600 mx-1"></span>
              {providerVal && (
                <span className="truncate max-w-[120px]">{String(providerVal)}</span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleActions}
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            aria-label="Más acciones"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Contenido scrollable */}
      <div className="flex-1 overflow-y-auto p-4 pb-24">
        {/* Navegación entre registros */}
        {totalCount && totalCount > 1 && (
          <div className="flex-shrink-0 px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-white/50 dark:bg-slate-800/50">
            <div className="flex items-center justify-between px-1">
              <button
                type="button"
                onClick={handleNavigatePrev}
                disabled={!currentIndex || currentIndex <= 1}
                aria-label="Registro anterior"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {currentIndex || 1} / {totalCount}
              </span>
              <button
                type="button"
                onClick={handleNavigateNext}
                disabled={!currentIndex || currentIndex >= totalCount}
                aria-label="Registro siguiente"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Estado y catálogo maestro */}
        <div className="flex flex-col gap-4">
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
        <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-white dark:bg-slate-900 shadow-sm">
          <ItemDetailFieldsGrid
            product={product}
            productKeys={productKeys}
            orderedKeys={orderedKeys}
            hiddenFields={hiddenFields}
            showAllFields={showAllFields}
            isConfiguringFields={false}
            setShowAllFields={setShowAllFields}
            setIsConfiguringFields={setShowAllFields}
            toggleFieldVisibility={toggleFieldVisibility}
            handleShowAllFields={handleShowAllFields}
            customAliases={customAliases}
            formatResult={formatResult}
          />
          {!showAllFields && hiddenFields[skuKey ?? 'SKU'] === false && (
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={handleShowAllFields}
                className="flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
              >
                <ChevronDown className="w-3 h-3 rotate-180" />
                Mostrar todos los campos
              </button>
            </div>
          )}
        </div>

        {/* Código de barras */}
        {sku && sku !== '-' && (
          <div className="mt-4 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-white dark:bg-slate-900 shadow-sm">
            <div className="flex items-center justify-between py-3 border-b border-slate-100 dark:border-slate-800 mb-3">
              <button
                type="button"
                onClick={() => setShowBarcode(!showBarcode)}
                className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-200 transition-colors hover:text-blue-600 dark:hover:text-blue-400"
              >
                <BarcodeIcon className="w-4 h-4 text-indigo-500" />
                <span>Código de Barras ({sku})</span>
                <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${showBarcode ? 'rotate-180' : ''}`} />
              </button>
            </div>
            {showBarcode && (
              <div className="flex items-center justify-center p-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700">
                <Barcode value={sku} width={2} height={60} showText={true} />
              </div>
            )}
          </div>
        )}

        {/* Registros relacionados */}
        <div className="mt-4 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-white dark:bg-slate-900 shadow-sm">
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

      {/* Barra de acciones flotante inferior */}
      <div className="flex-shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 backdrop-blur-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Acciones principales */}
          <div className="flex flex-wrap gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={() => { onClose(); onEdit(product); }}
                className="flex items-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-white text-sm font-medium shadow-sm hover:bg-blue-700 active:bg-blue-800 transition-colors"
              >
                <Edit2 className="w-4 h-4" />
                <span>Editar</span>
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => { onClose(); onDeleteRow?.(product); }}
                className="flex items-center gap-2 rounded-xl bg-rose-600 px-3 py-2 text-white text-sm font-medium shadow-sm hover:bg-rose-700 active:bg-rose-800 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>Eliminar</span>
              </button>
            )}
          </div>

          {/* Acciones secundarias */}
          {(canPrintBarcode || canPrintBluetooth || canCopy || hasSecondaryActions) && showActions ? (
            <div className="flex flex-wrap gap-2">
              {canPrintBarcode && (
                <button
                  type="button"
                  onClick={() => { onClose(); onPrintBarcode?.(product); }}
                  className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir</span>
                </button>
              )}
              {canPrintBluetooth && (
                <button
                  type="button"
                  onClick={() => { onClose(); onPrintBluetooth?.(product); }}
                  className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  <BarcodeIcon className="w-4 h-4 text-indigo-500" />
                  <span>Etiqueta</span>
                </button>
              )}
              {canCopy && (
                <button
                  type="button"
                  onClick={() => { onClose(); onCopy?.(product); }}
                  className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Copiar</span>
                </button>
              )}
              {hasSecondaryActions && (
                <button
                  type="button"
                  onClick={handleToggleActions}
                  className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  <MoreHorizontal className="w-4 h-4" />
                  <span>Más</span>
                </button>
              )}
              {hasSecondaryActions && showActions && (
                <>
                  {onDraftCanje && (
                    <button
                      type="button"
                      onClick={() => { onClose(); onDraftCanje(product); }}
                      className="flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-900/30 px-3 py-2 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-800/50 transition-colors"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Canje</span>
                    </button>
                  )}
                  {onRegisterMerma && (
                    <button
                      type="button"
                      onClick={() => { onClose(); onRegisterMerma(product); }}
                      className="flex items-center gap-2 rounded-xl bg-orange-50 dark:bg-orange-900/30 px-3 py-2 text-orange-700 dark:text-orange-400 hover:bg-orange-100 dark:hover:bg-orange-800/50 transition-colors"
                    >
                      <AlertCircle className="w-4 h-4" />
                      <span>Merma</span>
                    </button>
                  )}
                  {onOpenDrainageReport && (
                    <button
                      type="button"
                      onClick={() => { onClose(); onOpenDrainageReport(); }}
                      className="flex items-center gap-2 rounded-xl bg-blue-50 dark:bg-blue-900/30 px-3 py-2 text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-800/50 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Drenaje</span>
                    </button>
                  )}
                </>
              )}
            </div>
          ) : null}

          {/* Botón de nuevo evento */}
          {onNewEventForProduct && (
            <button
              type="button"
              onClick={() => { onClose(); onNewEventForProduct(sku); }}
              className="flex w-full items-center gap-2 rounded-xl bg-indigo-600 px-3 py-2.5 text-white text-sm font-medium shadow-md hover:bg-indigo-700 active:bg-indigo-800 transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              <span>Nuevo Evento</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};