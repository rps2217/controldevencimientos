import React, { useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useDashboard } from '../context/DashboardContext';
import { InventoryItem } from '../types';
import { findColumnBySemantic } from '../utils/columnAliases';
import { formatDisplayDate, getItemStatus } from '../utils/dateCalculations';
import type { DisplayRow } from '../features/inventory/hooks/useInventoryFiltering';
import { cn } from '../shared/lib/classNames';
import { findTableSchema } from '../utils/virtualColumnsEvaluator';
import { buildProviderNameMap, resolveProviderDisplay } from '../utils/providerNameMap';

/**
 * Tabla principal de vencimientos.
 *
 * Invariantes visuales:
 * - SKU y Descripción siempre visibles: van primero y quedan fijas
 *   (sticky) al desplazar horizontalmente.
 * - El resto de columnas respeta la configuración de vista del usuario.
 * - Si hay agrupación activa, se renderizan los encabezados de grupo
 *   (filas de tipo header de paginatedDisplayRows) colapsables; si no, plano.
 * - Clic en una fila abre el detalle del ítem.
 */
export const InventoryTable: React.FC = React.memo(() => {
  const dashboard = useDashboard();
  const items = dashboard.filteredItems ?? [];
  const displayRows = dashboard.paginatedDisplayRows as DisplayRow[] | undefined;
  const groupByColumn = dashboard.groupByColumn as string | undefined;
  const allHeaders = useMemo(() => dashboard.headers ?? [], [dashboard.headers]);
  const headers = dashboard.effectiveVisibleHeaders ?? dashboard.visibleHeaders ?? allHeaders;
  const selected = useMemo(
    () => new Set((dashboard.selectedRowIds ?? []).map(Number)),
    [dashboard.selectedRowIds],
  );
  // La columna virtual Estado respeta la configuración de Vistas & Ajustes:
  // el ojo de "Estado / Radar PM" (hiddenColumns) y visible=false en el esquema.
  const hiddenCols = dashboard.hiddenColumns?.[dashboard.activeView] ?? [];
  const statusSchema = findTableSchema(dashboard.activeSheet?.title, dashboard.sheetConfig, dashboard.activeView)?.['_status'];
  // Estado (badge de vencimiento) solo en el dominio de vencimientos:
  // en Incidencias/Catálogo no aplica y solo ocupa espacio.
  const showEstado =
    (dashboard.tableCapabilities?.has('vencimiento') || dashboard.activeView === 'main') &&
    !hiddenCols.includes('_status') &&
    statusSchema?.visible !== false;

  // RUT de proveedor -> nombre (catálogo maestro), solo display: el valor
  // real (RUT) se conserva para filtros, agrupación y tooltip.
  const providerNameMap = useMemo(
    () => buildProviderNameMap(dashboard.products),
    [dashboard.products],
  );
  const isRutProviderCol = (header: string) => /rut/i.test(header) && /proveedor/i.test(header);

  const skuCol = useMemo(() => findColumnBySemantic(allHeaders, 'sku'), [allHeaders]);
  const descriptionCol = useMemo(() => findColumnBySemantic(allHeaders, 'descripcion'), [allHeaders]);
  // Configuración de columnas del panel (Vistas & Ajustes → Columnas):
  // mandan la visibilidad (headers ya viene filtrado), el orden del panel y
  // el pin configurado. Sin pin configurado: SKU + Descripción por defecto.
  const configuredPinnedLeft: string[] | undefined =
    dashboard.sheetConfig?.stickyColumns?.[dashboard.activeView]?.left;
  const wantedPinnedLeft = configuredPinnedLeft
    ?? [skuCol, descriptionCol].filter((value): value is string => Boolean(value));

  const shownHeaders = useMemo(() => {
    const pinned = headers.filter((h) => wantedPinnedLeft.includes(h));
    const rest = headers.filter((h) => !wantedPinnedLeft.includes(h));
    return [...pinned, ...rest];
  }, [headers, wantedPinnedLeft]);

  // Estado como una columna más del orden del panel: se inserta donde esté
  // _status en el orden de columnas visibles; si allí no aparece, va al final.
  const displayCols = useMemo(() => {
    if (!showEstado) return shownHeaders;
    const manageable = dashboard.allManageableColumns ?? [];
    const visibleManageableIds = manageable.filter((c) => c.isVisible).map((c) => c.id);
    const statusIdx = visibleManageableIds.indexOf('_status');
    if (statusIdx === -1) return [...shownHeaders, '_status'];
    const before = visibleManageableIds
      .slice(0, statusIdx)
      .filter((id) => shownHeaders.includes(id)).length;
    const result = [...shownHeaders];
    result.splice(before, 0, '_status');
    return result;
  }, [shownHeaders, showEstado, dashboard.allManageableColumns]);
  const isEstadoLast = displayCols[displayCols.length - 1] === '_status';


  // Columnas de fecha: se muestran en formato local (DD/MM/YYYY), igual que en la ficha
  const dateCols = useMemo(() => {
    const cols = new Set<string>();
    for (const semantic of ['fecha_vc', 'fecha_retiro'] as const) {
      const col = findColumnBySemantic(allHeaders, semantic);
      if (col) cols.add(col);
    }
    allHeaders.forEach((h) => {
      if (/fecha|vencimiento|retiro/i.test(h) && !/dias|d[ií]as/i.test(h)) cols.add(h);
    });
    return cols;
  }, [allHeaders]);

  // Columnas fijas a la izquierda, configurables por tabla en
  // sheetConfig.stickyColumns[activeView].left (pin en Vistas & Ajustes).
  // Sin configuración mandan los defaults: SKU y Descripción.
  const pinnedLeft = shownHeaders.filter((h) => wantedPinnedLeft.includes(h));
  const pinnedLeftOffset = new Map<string, number>();
  {
    let acc = 48; // casilla de selección
    for (const h of pinnedLeft) {
      pinnedLeftOffset.set(h, acc);
      acc += h === skuCol ? 144 : h === descriptionCol ? 256 : 160;
    }
  }
  const lastPinnedLeft = pinnedLeft[pinnedLeft.length - 1];
  const pinnedMinWidth = (header: string) =>
    header === skuCol ? 'min-w-36' : header === descriptionCol ? 'min-w-64 max-w-sm' : 'min-w-40';
  // La descripción solo se ancla desde md (en móvil taparía la pantalla);
  // el resto de columnas pineadas se ancla siempre.
  const pinnedStickyClass = (header: string) =>
    header === descriptionCol ? 'md:sticky' : 'sticky';

  // Densidad de filas (Vistas & Ajustes → Diseño & Densidad)
  const density = dashboard.tableDensity ?? 'compact';
  const cellPad =
    density === 'comfortable' ? 'px-4 py-4' : density === 'ultra' ? 'px-2.5 py-1.5' : 'px-3 py-3';
  const cellText = density === 'ultra' ? 'text-xs' : 'text-sm';

  // Anchos personalizados por arrastre en cabecera: solo se aplican si hay alguno.
  const customColWidth = (header: string): number | undefined =>
    dashboard.hasCustomColWidths && dashboard.getColWidth
      ? dashboard.getColWidth(header, header)
      : undefined;

  // Filas a renderizar: las agrupadas (con encabezados) cuando hay
  // agrupación activa; si no, todos los ítems filtrados. Ojo: sin agrupar,
  // paginatedDisplayRows pagina a 100 y el resto quedaría inalcanzable.
  const hasGroupHeaders = Array.isArray(displayRows) && displayRows.some((r) => r.type === 'header');
  const rows: DisplayRow[] = hasGroupHeaders
    ? (displayRows as DisplayRow[])
    : items.map((item, index) => ({ type: 'item' as const, item, index }));

  // Virtualización: con muchas filas solo se montan en el DOM las visibles
  // (+ overscan). Antes se renderizaban todas (miles de celdas) en cada filtro.
  const shouldVirtualize = rows.length > 60;
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) =>
      rows[index]?.type === 'header'
        ? 41
        : density === 'comfortable'
          ? 57
          : density === 'ultra'
            ? 37
            : 49,
    overscan: 10,
    enabled: shouldVirtualize,
  });
  const virtualItems = rowVirtualizer.getVirtualItems();
  const paddingTop = virtualItems.length > 0 ? virtualItems[0].start : 0;
  const paddingBottom =
    virtualItems.length > 0
      ? rowVirtualizer.getTotalSize() - virtualItems[virtualItems.length - 1].end
      : 0;

  // Selección masiva eficiente: un solo updater de conjunto (no N llamadas)
  const applySelectionToIds = (ids: number[], checked: boolean) => {
    if (typeof dashboard.setSelectedRowIds === 'function') {
      dashboard.setSelectedRowIds((prev) => {
        const next = new Set((prev ?? []).map(Number));
        ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
        return [...next];
      });
    } else {
      ids.forEach((id) => dashboard.onSelectRow?.(id, checked));
    }
  };

  const visibleIds = items.map((item) => Number(item._rowIndex));
  const selectedVisibleCount = visibleIds.filter((id) => selected.has(id)).length;
  const allVisibleSelected = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;

  const renderItemRow = (item: InventoryItem, rowIdx: number, virtualIndex?: number) => {
    const index = Number(item._rowIndex);
    const status = getItemStatus(item, allHeaders);
    const isSelected = selected.has(index);
    const stickyBg = isSelected
      ? 'bg-blue-50 group-hover:bg-blue-50 dark:bg-blue-950 dark:group-hover:bg-blue-950'
      : rowIdx % 2 === 1
        ? 'bg-slate-50 group-hover:bg-blue-50 dark:bg-slate-800 dark:group-hover:bg-slate-800'
        : 'bg-white group-hover:bg-blue-50 dark:bg-slate-900 dark:group-hover:bg-slate-800';
    const openItem = () => {
      if (dashboard.onClickItem) dashboard.onClickItem(item);
      else dashboard.setSelectedProduct?.(item);
    };
    // Fila activa: la que alimenta el panel de detalle abierto.
    const isActive = Number(dashboard.selectedProduct?._rowIndex) === Number(item._rowIndex);
    return (
      <tr
        key={item._entityKey ?? item._rowIndex}
        ref={virtualIndex !== undefined ? rowVirtualizer.measureElement : undefined}
        data-index={virtualIndex}
        onClick={openItem}
        className={cn(
          'group cursor-pointer border-b border-slate-100 transition-colors dark:border-slate-800',
          isActive && 'ring-1 ring-inset ring-blue-500',
          isSelected
            ? 'bg-blue-50/70 hover:bg-blue-50 dark:bg-blue-950/30 dark:hover:bg-blue-950/40'
            : rowIdx % 2 === 1
              ? 'bg-slate-50/60 hover:bg-blue-50/50 dark:bg-slate-800/20 dark:hover:bg-slate-800/60'
              : 'hover:bg-blue-50/50 dark:hover:bg-slate-800/60',
        )}
      >
        <td
          className={cn('sticky left-0 z-[5] w-12 text-center', cellPad, stickyBg)}
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="checkbox"
            checked={isSelected}
            onChange={(e) => dashboard.onSelectRow?.(index, e.target.checked)}
            aria-label="Seleccionar fila"
            className="h-4 w-4 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-800"
          />
        </td>
        {displayCols.map((header) => {
          if (header === '_status') {
            return (
              <td
                key={header}
                className={cn(
                  'whitespace-nowrap',
                  cellPad,
                  cellText,
                  isEstadoLast && 'sticky right-0 z-[5] border-l border-slate-200 dark:border-slate-700',
                  isEstadoLast && stickyBg,
                )}
              >
                <span className={cn('inline-flex rounded-full border px-2 py-1 text-xs font-semibold', status.color)}>
                  {status.label}
                </span>
              </td>
            );
          }
          const value = item[header];
          const rawText = value === undefined || value === null || value === ''
            ? '-'
            : dateCols.has(header)
              ? String(formatDisplayDate(value))
              : String(value);
          const text = isRutProviderCol(header) && rawText !== '-'
            ? resolveProviderDisplay(rawText, providerNameMap)
            : rawText;
          const emphasis =
            header === skuCol
              ? 'font-mono font-bold text-blue-700 dark:text-blue-300'
              : header === descriptionCol
                ? 'font-medium text-slate-800 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-300';
          const pinnedOffset = pinnedLeftOffset.get(header);
          const colW = customColWidth(header);
          return (
            <td
              key={header}
              title={rawText !== text ? 'RUT: ' + rawText : text}
              style={{
                ...(pinnedOffset !== undefined ? { left: pinnedOffset } : {}),
                ...(colW !== undefined ? { width: colW } : {}),
              }}
              className={cn(
                'max-w-xs truncate',
                cellPad,
                cellText,
                emphasis,
                pinnedOffset !== undefined && pinnedStickyClass(header),
                pinnedOffset !== undefined && 'z-[5]',
                pinnedOffset !== undefined && pinnedMinWidth(header),
                pinnedOffset !== undefined && stickyBg,
                header === lastPinnedLeft && 'border-r border-slate-200 dark:border-slate-700',
              )}
            >
              {text}
            </td>
          );
        })}
      </tr>
    );
  };

  const renderGroupHeader = (row: Extract<DisplayRow, { type: 'header' }>, virtualIndex?: number) => {
    const rawLabel = row.groupKey === '(Sin asignar / Vacío)' ? 'Sin asignar' : row.groupKey;
    const label = groupByColumn && isRutProviderCol(groupByColumn)
      ? resolveProviderDisplay(rawLabel, providerNameMap)
      : rawLabel;
    const groupIds = row.items.map((item) => Number(item._rowIndex));
    const groupSelectedCount = groupIds.filter((id) => selected.has(id)).length;
    const allGroupSelected = groupIds.length > 0 && groupSelectedCount === groupIds.length;
    const someGroupSelected = groupSelectedCount > 0 && !allGroupSelected;
    return (
      <tr key={'group-' + row.groupKey} ref={virtualIndex !== undefined ? rowVirtualizer.measureElement : undefined} data-index={virtualIndex} className="border-b border-blue-200 bg-blue-100/80 dark:border-blue-950 dark:bg-blue-950/40">
        <td colSpan={displayCols.length + 1} className="sticky left-0 bg-blue-100 px-3 py-2 dark:bg-blue-950">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={allGroupSelected}
              ref={(el) => { if (el) el.indeterminate = someGroupSelected; }}
              onChange={(e) => applySelectionToIds(groupIds, e.target.checked)}
              onClick={(e) => e.stopPropagation()}
              aria-label={'Seleccionar todos los registros del grupo ' + label}
              title="Seleccionar todos los registros del grupo"
              className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-800"
            />
          <button
            type="button"
            aria-expanded={!row.isCollapsed}
            onClick={() => dashboard.toggleGroupCollapse?.(row.groupKey)}
            className="flex flex-1 items-center gap-2 text-left font-bold text-blue-800 transition-colors hover:text-blue-600 dark:text-blue-200 dark:hover:text-blue-300"
            title={row.isCollapsed ? 'Expandir grupo' : 'Contraer grupo'}
          >
            {row.isCollapsed ? <ChevronRight size={16} className="shrink-0" /> : <ChevronDown size={16} className="shrink-0" />}
            <span className="truncate text-sm uppercase tracking-wide">
              {groupByColumn && groupByColumn !== 'none' ? groupByColumn + ': ' : ''}
              {label}
            </span>
            <span className="shrink-0 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-700 dark:bg-blue-900/60 dark:text-blue-200">
              {row.count} {row.count === 1 ? 'registro' : 'registros'}
            </span>
          </button>
          </div>
        </td>
      </tr>
    );
  };

  if (items.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-12 text-center">
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Sin registros para mostrar</p>
        <p className="max-w-xs text-xs leading-relaxed text-slate-400 dark:text-slate-500">
          Ajusta los filtros o agrega un nuevo vencimiento para verlo aquí.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-300/80 bg-white shadow-md dark:border-slate-800 dark:bg-slate-900 dark:shadow-sm">
      {hasGroupHeaders && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Grupos
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => dashboard.expandAllGroups?.()}
              className="rounded-lg px-3 py-1.5 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
              title="Expandir todos los grupos"
            >
              Expandir todos
            </button>
            <button
              type="button"
              onClick={() => dashboard.collapseAllGroups?.()}
              className="rounded-lg px-3 py-1.5 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
              title="Contraer todos los grupos"
            >
              Contraer todos
            </button>
          </div>
        </div>
      )}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-max border-collapse text-left text-sm">
        <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800">
          <tr>
            <th className="sticky left-0 z-20 w-12 border-b border-slate-200 bg-slate-50 px-3 py-3 text-center dark:border-slate-700 dark:bg-slate-800">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                ref={(el) => { if (el) el.indeterminate = someVisibleSelected; }}
                onChange={(e) => applySelectionToIds(visibleIds, e.target.checked)}
                aria-label="Seleccionar todos los registros visibles"
                title="Seleccionar todos los registros visibles"
                className="h-4 w-4 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-800"
              />
            </th>
            {displayCols.map((header) => {
              if (header === '_status') {
                return (
                  <th
                    key={header}
                    className={cn(
                      'border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-300',
                      cellPad,
                      isEstadoLast && 'sticky right-0 z-20 border-l bg-slate-50 dark:bg-slate-800',
                    )}
                  >
                    Estado
                  </th>
                );
              }
              const pinnedOffset = pinnedLeftOffset.get(header);
              const colW = customColWidth(header);
              return (
                <th
                  key={header}
                  style={{
                    ...(pinnedOffset !== undefined ? { left: pinnedOffset } : {}),
                    ...(colW !== undefined ? { width: colW } : {}),
                  }}
                  className={cn(
                    'border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-300',
                    cellPad,
                    pinnedOffset === undefined && 'relative',
                    pinnedOffset !== undefined && pinnedStickyClass(header),
                    pinnedOffset !== undefined && 'z-20 bg-slate-50 dark:bg-slate-800',
                    pinnedOffset !== undefined && pinnedMinWidth(header),
                    header === lastPinnedLeft && 'border-r border-slate-200 dark:border-slate-700',
                    header === skuCol && 'font-mono',
                  )}
                >
                  {header}
                  <span
                    onMouseDown={(e) => dashboard.handleStartResize?.(header, colW ?? dashboard.getColWidth?.(header, header) ?? 180, e)}
                    className="absolute right-0 top-0 h-full w-2 cursor-col-resize opacity-0 transition-opacity hover:bg-blue-400/40 hover:opacity-100"
                    title="Arrastrar para ajustar el ancho"
                  />
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {shouldVirtualize ? (
            <>
              <tr aria-hidden="true">
                <td colSpan={displayCols.length + 1} style={{ height: paddingTop, padding: 0, border: 0 }} />
              </tr>
              {virtualItems.map((virtualRow) => {
                const row = rows[virtualRow.index];
                if (!row) return null;
                return row.type === 'header'
                  ? renderGroupHeader(row, virtualRow.index)
                  : renderItemRow(row.item, row.index, virtualRow.index);
              })}
              <tr aria-hidden="true">
                <td colSpan={displayCols.length + 1} style={{ height: paddingBottom, padding: 0, border: 0 }} />
              </tr>
            </>
          ) : (
            rows.map((row) =>
              row.type === 'header'
                ? renderGroupHeader(row)
                : renderItemRow(row.item, row.index),
            )
          )}
        </tbody>
      </table>
      </div>
    </div>
  );
});

InventoryTable.displayName = 'InventoryTable';
