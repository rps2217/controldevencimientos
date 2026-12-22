import React, { useMemo } from 'react';
import { useDashboard } from '../context/DashboardContext';
import { InventoryItem } from '../types';
import { getItemStatus, formatDisplayDate } from '../utils/dateCalculations';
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
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white dark:bg-slate-900">
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 pb-24">
        {rows.length === 0 && (
          <p className="p-8 text-center text-sm text-slate-400">Sin registros para mostrar.</p>
        )}
        {rows.map((row, idx) => {
          if (row.type === 'header') {
            return (
              <div
                key={'h-' + row.groupKey}
                className="sticky top-0 z-10 bg-blue-100/95 dark:bg-blue-950/70 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-blue-800 dark:text-blue-200 backdrop-blur"
              >
                {row.groupKey}
                <span className="ml-1 font-normal text-blue-600/80 dark:text-blue-300/80">({row.count})</span>
              </div>
            );
          }
          const item = row.item;
          const rowIndex = Number(item._rowIndex);
          const checked = selectedIds.has(rowIndex);
          const isActive = Number(activeRowIndex) === rowIndex;
          const status = canExpire ? getItemStatus(item, headers, columnsContext) : null;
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
              key={item._entityKey ?? rowIndex ?? idx}
              onClick={() => openItem(item)}
              className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 transition-colors ${
                isActive
                  ? 'bg-blue-50 dark:bg-blue-950/40'
                  : 'active:bg-slate-100 dark:active:bg-slate-800'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => dashboard.onSelectRow?.(rowIndex, e.target.checked)}
                aria-label={'Seleccionar ' + (sku || 'fila')}
                className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-800"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-sm font-bold text-slate-800 dark:text-slate-100">
                    {sku || '-'}
                  </span>
                  {status && (
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${status.color}`}>
                      {status.label}
                    </span>
                  )}
                </div>
                {desc && (
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">{desc}</p>
                )}
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {hasDate && <span>Vto: {formatDisplayDate(dateVal)}</span>}
                  {hasQty && <span>Cant: {String(qty)}</span>}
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
