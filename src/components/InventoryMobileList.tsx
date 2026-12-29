import React, { memo, useCallback, useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { FilterX } from 'lucide-react';
import { useDashboardData } from '../context/DashboardDataProvider';
import { useDashboardFilter } from '../context/DashboardFilterProvider';
import { useDashboardUI } from '../context/DashboardUIProvider';
import { InventoryItem } from '../types';
import { getItemStatus, getItemResolutionStatus, formatDisplayDate } from '../utils/dateCalculations';
import { createColumnsContext, type CalculationColumnsContext } from '../utils/pureCalculations';
import { findColumnBySemantic } from '../utils/columnAliases';
import { buildProviderNameMap, resolveProviderDisplay } from '../utils/providerNameMap';
import type { DisplayRow } from '../features/inventory/hooks/useInventoryFiltering';

const EMPTY_ITEMS: InventoryItem[] = [];
const EMPTY_HEADERS: string[] = [];
const VIRTUALIZATION_THRESHOLD = 50;

interface MobileSemanticCols {
  skuCol: string | undefined;
  descCol: string | undefined;
  dateCol: string | undefined;
  qtyCol: string | undefined;
  providerCol: string | undefined;
}

interface MobileInventoryRowProps {
  item: InventoryItem;
  idx: number;
  headers: string[];
  columnsContext: CalculationColumnsContext;
  cols: MobileSemanticCols;
  providerMap: Map<string, string>;
  canExpire: boolean;
  canResolve: boolean;
  checked: boolean;
  isActive: boolean;
  onSelectRow?: (rowIndex: number, selected: boolean) => void;
  onOpenItem: (item: InventoryItem) => void;
}

const MobileInventoryRow = memo<MobileInventoryRowProps>(({
  item,
  idx,
  headers,
  columnsContext,
  cols,
  providerMap,
  canExpire,
  canResolve,
  checked,
  isActive,
  onSelectRow,
  onOpenItem,
}) => {
  const rowIndex = Number(item._rowIndex);
  const status = canExpire ? getItemStatus(item, headers, columnsContext) : null;
  const resolution = canResolve && !canExpire ? getItemResolutionStatus(item, headers, columnsContext) : null;
  const showActionTag = Boolean(
    status &&
    (status.code === 'EXPIRED' || status.code === 'RETIRE_NOW' || status.code === 'UPCOMING') &&
    (status.actionType === 'CANJE_PROVEEDOR' || status.actionType === 'MERMA_DIRECTA')
  );
  const sku = cols.skuCol ? String(item[cols.skuCol] ?? '') : String(item.SKU ?? item.sku ?? '');
  const desc = cols.descCol ? String(item[cols.descCol] ?? '') : '';
  const dateVal = cols.dateCol ? item[cols.dateCol] : undefined;
  const qty = cols.qtyCol ? item[cols.qtyCol] : undefined;
  const provider = cols.providerCol ? item[cols.providerCol] : undefined;
  const hasDate = dateVal !== undefined && dateVal !== null && String(dateVal).trim() !== '';
  const hasQty = qty !== undefined && qty !== null && String(qty).trim() !== '';
  const hasProvider = provider !== undefined && provider !== null && String(provider).trim() !== '';

  return (
    <div
      onClick={() => onOpenItem(item)}
      className={`flex cursor-pointer items-start gap-1.5 px-2 py-2.5 transition-colors border-b border-[var(--app-border)] ${
        isActive
          ? 'bg-blue-100/75 dark:bg-blue-950/75'
          : checked
          ? 'bg-blue-100/50 dark:bg-blue-950/45'
          : idx % 2 === 1
          ? 'bg-[var(--app-table-alt)] active:bg-[var(--app-table-hover)]'
          : 'bg-[var(--app-table-bg)] active:bg-[var(--app-table-hover)]'
      }`}
    >
      {/* Hitbox táctil mínimo de 44×44px */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          onSelectRow?.(rowIndex, !checked);
        }}
        className="flex h-11 w-11 shrink-0 -my-1 items-center justify-center cursor-pointer"
      >
        <input
          type="checkbox"
          checked={checked}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => onSelectRow?.(rowIndex, e.target.checked)}
          aria-label={'Seleccionar ' + (sku || 'fila')}
          className="h-5 w-5 cursor-pointer rounded border-[var(--app-border-strong)] bg-[var(--app-surface-elevated)] text-blue-600 focus:ring-blue-500"
        />
      </div>

      <div className="min-w-0 flex-1 pr-2">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono tabular-nums text-[13px] font-semibold text-[var(--app-ink)]">
            {sku || '-'}
          </span>
          {status && (
            <span className={`shrink-0 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${status.color}`}>
              {status.label}
            </span>
          )}
          {resolution && (
            <span
              className={`shrink-0 inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                resolution.isResolved
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/75 dark:text-emerald-200'
                  : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/75 dark:text-amber-200'
              }`}
            >
              {resolution.isResolved ? 'Realizado' : 'Pendiente'}
            </span>
          )}
        </div>
        {desc && (
          <p className="truncate text-xs text-[var(--app-ink)]/85 mt-0.5">{desc}</p>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--app-ink-muted)] tabular-nums">
          {hasDate && <span>Vto: {formatDisplayDate(dateVal)}</span>}
          {hasDate && (hasQty || hasProvider || showActionTag) && <span aria-hidden="true" className="text-[var(--app-border-strong)]">·</span>}
          {hasQty && <span>Cant: {String(qty)}</span>}
          {hasQty && (hasProvider || showActionTag) && <span aria-hidden="true" className="text-[var(--app-border-strong)]">·</span>}
          {showActionTag && status && (
            <span className={status.actionType === 'CANJE_PROVEEDOR' ? 'font-semibold text-indigo-700 dark:text-indigo-300' : 'font-semibold text-rose-700 dark:text-rose-300'}>
              {status.actionType === 'CANJE_PROVEEDOR' ? 'Canje' : 'Merma'}
            </span>
          )}
          {showActionTag && hasProvider && <span aria-hidden="true" className="text-[var(--app-border-strong)]">·</span>}
          {hasProvider && <span className="truncate">{resolveProviderDisplay(provider, providerMap)}</span>}
        </div>
      </div>
    </div>
  );
});

MobileInventoryRow.displayName = 'MobileInventoryRow';

/**
 * Vista de lista para pantallas pequeñas: la tabla exige ~1.400 px de scroll
 * horizontal, así que en móvil se muestran tarjetas con los datos clave.
 * Usa contextos divididos para evitar re-renders innecesarios y virtualiza
 * automáticamente cuando la lista supera 50 filas (por ejemplo con agrupación activa).
 */
export const InventoryMobileList: React.FC = () => {
  const data = useDashboardData();
  const filter = useDashboardFilter();
  const ui = useDashboardUI();

  const items = data.filteredItems ?? EMPTY_ITEMS;
  const displayRows = ui.paginatedDisplayRows as DisplayRow[] | undefined;
  const headers = data.allTableHeaders ?? data.headers ?? EMPTY_HEADERS;
  const customAliases = data.sheetConfig?.customAliases;
  const selectedIds = useMemo(
    () => new Set((ui.selectedRowIds ?? []).map(Number)),
    [ui.selectedRowIds]
  );
  const providerMap = useMemo(() => buildProviderNameMap(data.products), [data.products]);
  const canExpire = data.tableCapabilities?.has('vencimiento') ?? false;
  const canResolve = data.tableCapabilities?.has('incidencia') ?? false;
  const hasActiveFilters = filter.hasActiveFilters ?? false;
  const activeRowIndex = ui.selectedProduct?._rowIndex;

  const columnsContext = useMemo(() => createColumnsContext(headers), [headers]);
  const cols = useMemo<MobileSemanticCols>(() => ({
    skuCol: findColumnBySemantic(headers, 'sku', customAliases),
    descCol: findColumnBySemantic(headers, 'descripcion', customAliases),
    dateCol: findColumnBySemantic(headers, 'fecha_vc', customAliases),
    qtyCol: findColumnBySemantic(headers, 'cantidad', customAliases),
    providerCol: findColumnBySemantic(headers, 'proveedor', customAliases),
  }), [headers, customAliases]);

  const rows: DisplayRow[] = useMemo(() => {
    if (displayRows && displayRows.length > 0) return displayRows;
    return items.map((item, index) => ({ type: 'item', item, index }));
  }, [displayRows, items]);

  const { onClickItem, setSelectedProduct, onSelectRow } = ui;
  const openItem = useCallback((item: InventoryItem) => {
    if (onClickItem) onClickItem(item);
    else setSelectedProduct?.(item);
  }, [onClickItem, setSelectedProduct]);

  const handleSelectRow = useCallback((rowIndex: number, selected: boolean) => {
    onSelectRow?.(rowIndex, selected);
  }, [onSelectRow]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const shouldVirtualize = rows.length > VIRTUALIZATION_THRESHOLD;

  const rowVirtualizer = useVirtualizer({
    count: shouldVirtualize ? rows.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (rows[index]?.type === 'header' ? 32 : 76),
    overscan: 8,
  });

  const renderRow = (row: DisplayRow, idx: number) => {
    if (row.type === 'header') {
      return (
        <div
          className="sticky top-0 z-10 bg-[var(--app-table-group)] border-b border-[var(--app-border-strong)] px-3.5 py-1.5 text-[11px] font-bold tracking-wide text-[var(--app-ink)] flex items-center justify-between"
        >
          <span className="truncate">{row.groupKey}</span>
          <span className="font-mono tabular-nums text-[10px] font-semibold text-[var(--app-ink-muted)] shrink-0 ml-2">
            {row.count}
          </span>
        </div>
      );
    }

    const rowIndex = Number(row.item._rowIndex);
    return (
      <MobileInventoryRow
        item={row.item}
        idx={idx}
        headers={headers}
        columnsContext={columnsContext}
        cols={cols}
        providerMap={providerMap}
        canExpire={canExpire}
        canResolve={canResolve}
        checked={selectedIds.has(rowIndex)}
        isActive={Number(activeRowIndex) === rowIndex}
        onSelectRow={onSelectRow ? handleSelectRow : undefined}
        onOpenItem={openItem}
      />
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--app-table-bg)]">
      <div ref={scrollRef} className="flex-1 overflow-y-auto pb-20">
        {rows.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
            <p className="text-sm font-medium text-[var(--app-ink-muted)]">
              {hasActiveFilters ? 'Sin resultados para los filtros activos.' : 'Sin registros para mostrar.'}
            </p>
            {hasActiveFilters && filter.clearAllFilters && (
              <button
                type="button"
                onClick={filter.clearAllFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--app-ink)] hover:bg-[var(--app-table-hover)] transition-colors cursor-pointer"
              >
                <FilterX className="h-3.5 w-3.5" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>
        )}

        {shouldVirtualize ? (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const row = rows[virtualRow.index];
              if (!row) return null;
              return (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  {renderRow(row, virtualRow.index)}
                </div>
              );
            })}
          </div>
        ) : (
          rows.map((row, idx) => (
            <React.Fragment
              key={
                row.type === 'header'
                  ? `h-${row.groupKey}-${idx}`
                  : `mob-item-${row.item._rowIndex ?? row.item._entityKey ?? 'row'}-${idx}`
              }
            >
              {renderRow(row, idx)}
            </React.Fragment>
          ))
        )}
      </div>
    </div>
  );
};
