import React, { useMemo } from 'react';
import { FilterX } from 'lucide-react';
import { useDashboard } from '../context/DashboardContext';
import { InventoryItem } from '../types';
import { getItemStatus, getItemResolutionStatus, formatDisplayDate } from '../utils/dateCalculations';
import { createColumnsContext } from '../utils/pureCalculations';
import { findColumnBySemantic } from '../utils/columnAliases';
import { buildProviderNameMap, resolveProviderDisplay } from '../utils/providerNameMap';
import type { DisplayRow } from '../features/inventory/hooks/useInventoryFiltering';

const EMPTY_ITEMS: InventoryItem[] = [];
const EMPTY_HEADERS: string[] = [];

/**
 * Vista de lista para pantallas pequeñas: la tabla exige ~1.400 px de scroll
 * horizontal, así que en móvil se muestran tarjetas con los datos clave.
 * Reutiliza la página ya calculada por el dashboard (no re-virtualiza).
 */
export const InventoryMobileList: React.FC = () => {
  const dashboard = useDashboard();
  const items = dashboard.filteredItems ?? EMPTY_ITEMS;
  const displayRows = dashboard.paginatedDisplayRows as DisplayRow[] | undefined;
  const headers = dashboard.allTableHeaders ?? dashboard.headers ?? EMPTY_HEADERS;
  const selectedIds = useMemo(
    () => new Set((dashboard.selectedRowIds ?? []).map(Number)),
    [dashboard.selectedRowIds]
  );
  const providerMap = useMemo(() => buildProviderNameMap(dashboard.products), [dashboard.products]);
  const canExpire = dashboard.tableCapabilities?.has('vencimiento') ?? false;
  const canResolve = dashboard.tableCapabilities?.has('incidencia') ?? false;
  const hasActiveFilters = dashboard.hasActiveFilters ?? false;
  const activeRowIndex = dashboard.selectedProduct?._rowIndex;

  const columnsContext = useMemo(() => createColumnsContext(headers), [headers]);
  const { skuCol, descCol, dateCol, qtyCol, providerCol } = useMemo(() => ({
    skuCol: findColumnBySemantic(headers, 'sku'),
    descCol: findColumnBySemantic(headers, 'descripcion'),
    dateCol: findColumnBySemantic(headers, 'fecha_vc'),
    qtyCol: findColumnBySemantic(headers, 'cantidad'),
    providerCol: findColumnBySemantic(headers, 'proveedor'),
  }), [headers]);

  const rows: DisplayRow[] = displayRows && displayRows.length > 0
    ? displayRows
    : items.map((item, index) => ({ type: 'item', item, index }));

  const openItem = (item: InventoryItem) => {
    if (dashboard.onClickItem) dashboard.onClickItem(item);
    else dashboard.setSelectedProduct?.(item);
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--app-table-bg)]">
      <div className="flex-1 overflow-y-auto divide-y divide-[var(--app-border)] pb-20">
        {rows.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
            <p className="text-sm font-medium text-[var(--app-ink-muted)]">
              {hasActiveFilters ? 'Sin resultados para los filtros activos.' : 'Sin registros para mostrar.'}
            </p>
            {hasActiveFilters && dashboard.clearAllFilters && (
              <button
                type="button"
                onClick={dashboard.clearAllFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--app-ink)] hover:bg-[var(--app-table-hover)] transition-colors cursor-pointer"
              >
                <FilterX className="h-3.5 w-3.5" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>
        )}
        {rows.map((row, idx) => {
          if (row.type === 'header') {
            return (
              <div
                key={`h-${row.groupKey}-${idx}`}
                className="sticky top-0 z-10 bg-[var(--app-table-group)] border-b border-[var(--app-border-strong)] px-3.5 py-1.5 text-[11px] font-bold tracking-wide text-[var(--app-ink)] flex items-center justify-between"
              >
                <span className="truncate">{row.groupKey}</span>
                <span className="font-mono tabular-nums text-[10px] font-semibold text-[var(--app-ink-muted)] shrink-0 ml-2">
                  {row.count}
                </span>
              </div>
            );
          }
          const item = row.item;
          const rowIndex = Number(item._rowIndex);
          const checked = selectedIds.has(rowIndex);
          const isActive = Number(activeRowIndex) === rowIndex;
          const status = canExpire ? getItemStatus(item, headers, columnsContext) : null;
          const resolution = canResolve && !canExpire ? getItemResolutionStatus(item, headers, columnsContext) : null;
          const showActionTag = Boolean(
            status &&
            (status.code === 'EXPIRED' || status.code === 'RETIRE_NOW' || status.code === 'UPCOMING') &&
            (status.actionType === 'CANJE_PROVEEDOR' || status.actionType === 'MERMA_DIRECTA')
          );
          const sku = skuCol ? String(item[skuCol] ?? '') : String(item.SKU ?? item.sku ?? '');
          const desc = descCol ? String(item[descCol] ?? '') : '';
          const dateVal = dateCol ? item[dateCol] : undefined;
          const qty = qtyCol ? item[qtyCol] : undefined;
          const provider = providerCol ? item[providerCol] : undefined;
          const hasDate = dateVal !== undefined && dateVal !== null && String(dateVal).trim() !== '';
          const hasQty = qty !== undefined && qty !== null && String(qty).trim() !== '';
          const hasProvider = provider !== undefined && provider !== null && String(provider).trim() !== '';

          return (
            <div
              key={`mob-item-${item._rowIndex ?? item._entityKey ?? 'row'}-${idx}`}
              onClick={() => openItem(item)}
              className={`flex cursor-pointer items-start gap-1.5 px-2 py-2.5 transition-colors ${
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
                  dashboard.onSelectRow?.(rowIndex, !checked);
                }}
                className="flex h-11 w-11 shrink-0 -my-1 items-center justify-center cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => dashboard.onSelectRow?.(rowIndex, e.target.checked)}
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
        })}
      </div>
    </div>
  );
};
