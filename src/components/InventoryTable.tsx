import React, { useMemo } from 'react';
import { InventoryItem, EventCategory } from '../types';
import { ColumnFilterMenu } from './views/ColumnFilterMenu';
import { InventoryTableRow } from './views/InventoryTableRow';
import { GripVertical, ChevronDown, FilterX } from 'lucide-react';
import { findColumnBySemantic } from '../utils/columnAliases';
import { EVENT_CATEGORIES } from '../utils/dateCalculations';
import { useDashboard } from '../context/DashboardContext';
import { useModalsActions } from '../context/ModalsContext';
import { isActionEnabledForTable, buildBulkActionContext } from '../utils/bulkActionsRegistry';
import { getStoredFormatRules } from '../utils/formatRulesEngine';
import { InlineItemDetailRow } from './views/InlineItemDetailRow';
import { DetailDrawerPosition } from '../utils/appStorage';

const EMPTY_ITEMS: InventoryItem[] = [];
const EMPTY_IDS: number[] = [];
const EMPTY_STRINGS: string[] = [];
const EMPTY_RECORD: Record<string, any> = {};
const EMPTY_ANY: any[] = [];
const NOOP = () => {};
const NOOP_FILTER_TOGGLE = (prev: string[], _val: string, _isMulti?: boolean) => prev;
const NUMERIC_HEADER_RE = /^(cant|cantidad|stock|saldo|dif|diferencia|precio|costo|valor|total|unidades|f[ií]sico|te[oó]rico|monto)/i;

export const InventoryTable: React.FC = () => {
  const dashboard = useDashboard();
  const filteredItems = dashboard.filteredItems ?? EMPTY_ITEMS;
  const selectedRowIds = dashboard.selectedRowIds ?? EMPTY_IDS;
  const setSelectedRowIds = dashboard.setSelectedRowIds ?? NOOP;
  const selectedRowIdSet = useMemo(() => new Set(selectedRowIds.map(Number)), [selectedRowIds]);
  const headers = dashboard.headers ?? EMPTY_STRINGS;
  const visibleHeaders = dashboard.effectiveVisibleHeaders ?? dashboard.visibleHeaders ?? EMPTY_STRINGS;
  const visibleColumnMeta = dashboard.visibleColumnMeta ?? EMPTY_ANY;
  const columnsContext = dashboard.columnsContext;
  const phoneCol = dashboard.phoneCol;
  const emailCol = dashboard.emailCol;
  // Las columnas virtuales de estado se rigen por la CAPACIDAD de la hoja, no por su
  // nombre de vista: asi una hoja no canonica con columnas de vencimiento/incidencia
  // recibe el mismo modulo que las canonicas (`main`/`events`).
  const caps = dashboard.tableCapabilities;
  const activeView = dashboard.activeView ?? 'main';
  const hiddenColumns = dashboard.hiddenColumns?.[activeView] || [];
  const showRowCol = !hiddenColumns.includes('_row');
  const showExpiryCol = (caps ? caps.has('vencimiento') : activeView === 'main') && !hiddenColumns.includes('_status');
  const hasIncidenciaDomain = caps ? caps.has('incidencia') : activeView === 'events';
  const showResolutionCol = hasIncidenciaDomain && !hiddenColumns.includes('_res_status');
  const showActionsCol = !hiddenColumns.includes('_actions');
  // Columnas extra del colSpan: checkbox (1) + fila + acciones + las virtuales de estado presentes.
  const extraCols = 1 + (showRowCol ? 1 : 0) + (showExpiryCol ? 1 : 0) + (showResolutionCol ? 1 : 0) + (showActionsCol ? 1 : 0);
  const tableContainerRef = dashboard.tableContainerRef;
  const getColWidth = useMemo(
    () => dashboard.getColWidth ?? (() => 150),
    [dashboard.getColWidth]
  );
  const handleStartResize = dashboard.handleStartResize ?? NOOP;
  const handleAutoFitColumn = dashboard.handleAutoFitColumn ?? NOOP;
  const resizingCol = dashboard.resizingCol ?? null;
  const pmRadarFilter = dashboard.pmRadarFilter ?? EMPTY_STRINGS;
  const setPmRadarFilter = dashboard.setPmRadarFilter ?? NOOP;
  const handleFilterToggle = dashboard.handleFilterToggle ?? NOOP_FILTER_TOGGLE;
  const onSelectRow = dashboard.onSelectRow ?? NOOP;
  const onClickItem = useMemo(
    () => dashboard.onClickItem ?? ((item: InventoryItem) => dashboard.setSelectedProduct?.(item)),
    [dashboard]
  );
  const activeDetailRowIndex = dashboard.selectedProduct?._rowIndex ?? null;
  const onDeleteRow = dashboard.onDeleteRow ?? dashboard.handleDelete;
  const handleOpenCopyModal = dashboard.handleOpenCopyModal;
  const onPmRadarFilterClick = dashboard.onPmRadarFilterClick ?? (() => {});
  const onEventResolutionFilterClick = dashboard.onEventResolutionFilterClick ?? (() => {});
  const onEventFilterClick = dashboard.onEventFilterClick ?? (() => {});
  const onFrcBodFilterClick = dashboard.onFrcBodFilterClick ?? (() => {});
  const onOpenQuickTraspaso = dashboard.onOpenQuickTraspaso ?? (() => {});
  const onOpenWhatsApp = dashboard.onOpenWhatsApp;
  const onOpenEmail = dashboard.onOpenEmail;
  const handleInlineSave = dashboard.handleInlineSave;
  const sheetConfig = dashboard.sheetConfig;
  const modalsActions = useModalsActions();
  const detailDrawerPosition: DetailDrawerPosition = dashboard.detailDrawerPosition ?? 'right';
  const isInlineDetail = detailDrawerPosition === 'inline';
  const bulkActionCtx = dashboard.bulkActionCtx ?? buildBulkActionContext(headers, activeView, dashboard.activeSheet?.title, sheetConfig?.tableCapabilities?.[activeView], sheetConfig?.customAliases, caps);
  const isCopyEnabled = dashboard.isCopyEnabled ?? isActionEnabledForTable(
    'copy_edit',
    bulkActionCtx,
    sheetConfig
  );
  const isBarcodeEnabled = isActionEnabledForTable('barcode_ticket', bulkActionCtx, sheetConfig);

  const isWhatsAppEnabled = dashboard.isWhatsAppEnabled ?? false;
  const isEmailEnabled = dashboard.isEmailEnabled ?? false;
  const frcBodFilter = dashboard.frcBodFilter ?? EMPTY_STRINGS;
  const setFrcBodFilter = dashboard.setFrcBodFilter ?? NOOP;
  const activeSheet = dashboard.activeSheet;
  const draggedCol = dashboard.draggedCol ?? null;
  const setDraggedCol = dashboard.setDraggedCol ?? NOOP;
  const dragOverCol = dashboard.dragOverCol ?? null;
  const setDragOverCol = dashboard.setDragOverCol ?? NOOP;
  const handleColumnDrop = dashboard.handleColumnDrop ?? NOOP;
  const eventFilter = dashboard.eventFilter ?? EMPTY_STRINGS;
  const setEventFilter = dashboard.setEventFilter ?? NOOP;
  const eventResolutionFilter = dashboard.eventResolutionFilter ?? EMPTY_STRINGS;
  const setEventResolutionFilter = dashboard.setEventResolutionFilter ?? NOOP;
  const columnFilters = dashboard.columnFilters ?? EMPTY_RECORD;
  const setColumnFilters = dashboard.setColumnFilters ?? NOOP;
  const columnOptionsMap = dashboard.columnOptionsMap ?? EMPTY_RECORD;
  const frcBodValues = dashboard.frcBodValues ?? EMPTY_STRINGS;
  const frcBodCounts = dashboard.frcBodCounts ?? EMPTY_RECORD;
  const frcBodCol = dashboard.frcBodCol ?? '';
  const virtualRows = dashboard.virtualRows ?? EMPTY_ANY;
  const paginatedDisplayRows = dashboard.paginatedDisplayRows ?? EMPTY_ANY;
  const paddingTop = dashboard.paddingTop ?? 0;
  const paddingBottom = dashboard.paddingBottom ?? 0;
  const groupByColumn = dashboard.groupByColumn;
  const onSelectGroupRows = dashboard.onSelectGroupRows;
  const toggleGroupCollapse = dashboard.toggleGroupCollapse;
  const measureElementRef = dashboard.measureElementRef;
  const sortConfig = dashboard.sortConfig ?? { key: null, direction: null };
  const handleToggleSort = dashboard.handleToggleSort ?? (() => {});
  const tableDensity = dashboard.tableDensity ?? 'compact';
  const expandAllGroups = dashboard.expandAllGroups;
  const collapseAllGroups = dashboard.collapseAllGroups;
  const isSticky = sheetConfig?.enableStickyColumns === true;
  const formatRules = useMemo(
    () => getStoredFormatRules(sheetConfig?.formatRules),
    [sheetConfig?.formatRules]
  );

  // Keyboard Arrow Navigation
  const [focusedRowIndex, setFocusedRowIndex] = React.useState<number | null>(null);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!filteredItems || filteredItems.length === 0) return;
      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName)) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedRowIndex(prev => (prev === null ? 0 : Math.min(prev + 1, filteredItems.length - 1)));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedRowIndex(prev => (prev === null ? 0 : Math.max(prev - 1, 0)));
      } else if (e.key === ' ' || e.key === 'Enter') {
        if (focusedRowIndex !== null && filteredItems[focusedRowIndex]) {
          const item = filteredItems[focusedRowIndex];
          const rowIdx = Number(item._rowIndex);
          onSelectRow(rowIdx, !selectedRowIdSet.has(rowIdx));
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filteredItems, focusedRowIndex, onSelectRow, selectedRowIdSet]);

  React.useEffect(() => {
    if (focusedRowIndex !== null && filteredItems[focusedRowIndex]) {
      onClickItem?.(filteredItems[focusedRowIndex]);
    }
  }, [focusedRowIndex, filteredItems, onClickItem]);

  // Calculate padding class based on table density
  const paddingClass = useMemo(() => {
    if (tableDensity === 'comfortable') return 'p-4';
    if (tableDensity === 'ultra') return 'p-1.5 text-[11px]';
    return 'p-2.5 text-xs'; // default is 'compact'
  }, [tableDensity]);

  // Dynamic width calculation for '#' column
  const rowColWidth = useMemo(() => {
    const defaultWidth = getColWidth('_row', '#');
    if (groupByColumn && groupByColumn !== 'none') {
      return Math.max(defaultWidth, 68);
    }
    return defaultWidth;
  }, [getColWidth, groupByColumn]);

  // Precompute semantic header matches once per header set (avoids regex scans per column per render)
  const { eventSemanticCol, traspasoSemanticCol, bodSemanticCol } = useMemo(() => ({
    eventSemanticCol: findColumnBySemantic(headers, 'tipo_evento'),
    traspasoSemanticCol: findColumnBySemantic(headers, 'n_traspaso'),
    bodSemanticCol: findColumnBySemantic(headers, 'frc_bod'),
  }), [headers]);

  return (
    <div className="flex-1 overflow-hidden flex flex-col h-full min-h-0 [contain:layout_style]">
      <div className="flex-1 overflow-auto relative p-0 [contain:strict]" ref={tableContainerRef}>
        <table className="text-left border-collapse block md:table w-full md:w-[max-content] md:table-fixed" style={{ minWidth: '100%', tableLayout: 'fixed' }}>
          <thead className="hidden md:table-header-group bg-[var(--app-table-thead)] sticky top-0 border-b-2 border-[var(--app-border-strong)] text-[11px] font-bold text-[var(--app-table-thead-ink)] uppercase tracking-wider select-none z-10 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
            <tr>
              <th 
                className={`${paddingClass} text-center bg-[var(--app-table-thead)] border-b-2 border-[var(--app-border-strong)] border-r border-[var(--app-border)]/70 ${
                  isSticky ? 'sticky left-0 z-20 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.18)]' : ''
                }`} 
                style={{ width: '48px', minWidth: '48px', maxWidth: '48px', ...(isSticky ? { left: 0 } : {}) }}
              >
                <div className="flex items-center justify-center">
                  <input
                    type="checkbox"
                    className="w-4 h-4 text-blue-600 rounded border-[var(--app-border-strong)] bg-[var(--app-surface-elevated)] focus:ring-blue-500 cursor-pointer"
                    checked={filteredItems.length > 0 && filteredItems.every((i: InventoryItem) => selectedRowIdSet.has(Number(i._rowIndex)))}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedRowIds(filteredItems.map((i: InventoryItem) => Number(i._rowIndex)));
                      } else {
                        setSelectedRowIds([]);
                      }
                    }}
                    title="Seleccionar todos"
                  />
                </div>
              </th>
              {showRowCol && (
                <th 
                  style={{ width: `${rowColWidth}px`, minWidth: `${rowColWidth}px`, maxWidth: `${rowColWidth}px`, ...(isSticky ? { left: '48px' } : {}) }} 
                  className={`${paddingClass} text-center text-[var(--app-table-thead-ink)] bg-[var(--app-table-thead)] border-b-2 border-[var(--app-border-strong)] border-r border-[var(--app-border)]/70 relative group font-bold ${
                    isSticky ? 'sticky left-[48px] z-20 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.18)]' : ''
                  }`}
                >
                  {groupByColumn && groupByColumn !== 'none' ? (
                    <div className="flex items-center justify-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={collapseAllGroups}
                        className="p-1 rounded bg-[var(--app-surface-elevated)] text-[var(--app-ink)] border border-[var(--app-border)] hover:bg-[var(--app-table-hover)] transition-colors cursor-pointer shrink-0"
                        title="Contraer todos los grupos"
                      >
                        <svg className="w-3 h-3 rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>
                      <button
                        onClick={expandAllGroups}
                        className="p-1 rounded bg-[var(--app-surface-elevated)] text-[var(--app-ink)] border border-[var(--app-border)] hover:bg-[var(--app-table-hover)] transition-colors cursor-pointer shrink-0"
                        title="Expandir todos los grupos"
                      >
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>
                    </div>
                  ) : (
                    <span>#</span>
                  )}
                  <div
                    onMouseDown={(e) => handleStartResize('_row', rowColWidth, e)}
                    onDoubleClick={() => handleAutoFitColumn('_row', '#')}
                    className={`absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-blue-400/80 transition-colors z-20 flex items-center justify-center ${
                      resizingCol?.colId === '_row' ? 'bg-blue-600 w-2.5' : ''
                    }`}
                  >
                    <div className="w-[1px] h-3.5 bg-[var(--app-border-strong)] group-hover:bg-blue-500"></div>
                  </div>
                </th>
              )}

              {showExpiryCol && (
                <th 
                  style={{ width: `${getColWidth('_status', 'Estado / Radar PM')}px`, minWidth: `${getColWidth('_status', 'Estado / Radar PM')}px`, maxWidth: `${getColWidth('_status', 'Estado / Radar PM')}px` }} 
                  className={`${paddingClass} bg-[var(--app-table-thead)] text-[var(--app-table-thead-ink)] border-b-2 border-[var(--app-border-strong)] border-r border-[var(--app-border)]/70 relative group font-bold`}
                >
                  <div className="flex items-center justify-between gap-1 w-full min-w-0 pr-1">
                    <span className="truncate pr-1">Estado / Radar PM</span>
                    <ColumnFilterMenu
                      title="Estado Radar PM"
                      options={[
                        { label: 'En Regla', value: 'en_regla', badgeClass: 'text-emerald-600 dark:text-emerald-400' },
                        { label: 'Drenaje PM', value: 'drainage', badgeClass: 'text-amber-600 dark:text-amber-400' },
                        { label: 'Próximo a Retiro', value: 'upcoming', badgeClass: 'text-rose-600 dark:text-rose-400' },
                        { label: 'Retirar YA / Vencido', value: 'retire_now', badgeClass: 'text-red-600 dark:text-red-400' },
                        { label: 'Canje Proveedor', value: 'canje_proveedor', badgeClass: 'text-indigo-600 dark:text-indigo-400 font-semibold' },
                        { label: 'Merma Directa', value: 'merma_directa', badgeClass: 'text-rose-600 dark:text-rose-400 font-semibold' }
                      ]}
                      selectedValues={pmRadarFilter}
                      onToggle={(val, isMulti) => setPmRadarFilter((prev: string[]) => handleFilterToggle(prev, val, isMulti))}
                      onClear={() => setPmRadarFilter([])}
                    />
                  </div>
                  <div
                    onMouseDown={(e) => handleStartResize('_status', getColWidth('_status', 'Estado / Radar PM'), e)}
                    onDoubleClick={() => handleAutoFitColumn('_status', 'Estado / Radar PM')}
                    className={`absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-blue-400/80 transition-colors z-20 flex items-center justify-center ${
                      resizingCol?.colId === '_status' ? 'bg-blue-600 w-2.5' : ''
                    }`}
                  >
                     <div className="w-[1px] h-3.5 bg-[var(--app-border-strong)] group-hover:bg-blue-500"></div>
                  </div>
                </th>
              )}

              {showResolutionCol && (
                <th 
                  style={{ width: `${getColWidth('_res_status', 'Estado Gestión')}px`, minWidth: `${getColWidth('_res_status', 'Estado Gestión')}px`, maxWidth: `${getColWidth('_res_status', 'Estado Gestión')}px` }} 
                  className={`${paddingClass} bg-[var(--app-table-thead)] text-[var(--app-table-thead-ink)] border-b-2 border-[var(--app-border-strong)] border-r border-[var(--app-border)]/70 relative group font-bold`}
                >
                  <div className="truncate pr-2">Estado Gestión</div>
                  <div
                    onMouseDown={(e) => handleStartResize('_res_status', getColWidth('_res_status', 'Estado Gestión'), e)}
                    onDoubleClick={() => handleAutoFitColumn('_res_status', 'Estado Gestión')}
                    className={`absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-blue-400/80 transition-colors z-20 flex items-center justify-center ${
                      resizingCol?.colId === '_res_status' ? 'bg-blue-600 w-2.5' : ''
                    }`}
                  >
                    <div className="w-[1px] h-3.5 bg-[var(--app-border-strong)] group-hover:bg-blue-500"></div>
                  </div>
                </th>
              )}

              {visibleHeaders.map((header: string, idx: number) => {
                const colSchema = sheetConfig.schema?.[activeSheet?.title || '']?.[header];
                const width = getColWidth(header, header, colSchema?.type);
                const isResizingThis = resizingCol?.colId === header;
                const isDraggingThis = draggedCol === header;
                const isDropTarget = dragOverCol === header && draggedCol !== header;
                
                const isEventCol = /^frc(_|\s)?even/i.test(header.trim()) || eventSemanticCol === header;
                const isTraspasoCol = /traspaso/i.test(header) || traspasoSemanticCol === header;
                const isBodCol = header === frcBodCol || /^frc(_|\s)?bod/i.test(header.trim()) || bodSemanticCol === header || /bodega/i.test(header.trim());

                const alignRight = idx > visibleHeaders.length - 3;
                const isNumericCol = colSchema?.type === 'number' || NUMERIC_HEADER_RE.test(header.trim());

                return (
                  <th 
                    key={header} 
                    style={{ width: `${width}px`, minWidth: `${width}px`, maxWidth: `${width}px` }}
                    className={`${paddingClass} ${isNumericCol ? 'text-right' : 'text-left'} bg-[var(--app-table-thead)] text-[var(--app-table-thead-ink)] border-b-2 border-[var(--app-border-strong)] border-r border-[var(--app-border)]/70 last:border-r-0 relative group transition-all cursor-grab active:cursor-grabbing hover:bg-[var(--app-table-thead-hover)] select-none ${
                      isDraggingThis ? 'opacity-40 scale-[0.98]' : ''
                    } ${
                      isDropTarget ? 'ring-2 ring-blue-500 ring-inset bg-blue-50/50 dark:bg-blue-950/50 shadow-inner' : ''
                    }`}
                    draggable={true}
                    onDragStart={(e) => {
                      setDraggedCol(header);
                      e.dataTransfer.setData('text/plain', header);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverCol !== header) {
                        setDragOverCol(header);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverCol === header) {
                        setDragOverCol(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const droppedHeader = e.dataTransfer.getData('text/plain');
                      setDraggedCol(null);
                      setDragOverCol(null);
                      if (droppedHeader) {
                        handleColumnDrop(header, droppedHeader);
                      }
                    }}
                    onDragEnd={() => {
                      setDraggedCol(null);
                      setDragOverCol(null);
                    }}
                    title="Mantén presionado y arrastra para reordenar columna"
                  >
                    <div className="flex items-center justify-between gap-1 w-full min-w-0 pr-1">
                      <div 
                        className="flex items-center gap-1 min-w-0 truncate cursor-pointer flex-1"
                        onClick={() => handleToggleSort(header)}
                        title={`Click para ordenar por ${header} (${sortConfig.column === header ? (sortConfig.direction === 'asc' ? 'Ascendente ➔ Descendente' : 'Descendente ➔ Quitar') : 'Ascendente'})`}
                      >
                        <GripVertical className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400 group-hover:text-blue-400 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                        <span className="truncate font-bold tracking-tight">{header}</span>
                        {sortConfig.column === header && (
                          <span className="shrink-0 text-blue-600 dark:text-blue-400 font-bold text-xs ml-0.5">
                            {sortConfig.direction === 'asc' ? '▲' : '▼'}
                          </span>
                        )}
                        {colSchema?.isKey && (
                          <span className="text-[9px] bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 px-1 py-0.2 rounded font-mono font-bold shrink-0">
                            ID
                          </span>
                        )}
                        {colSchema?.type === 'ref' && (
                          <span className="text-[9px] bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-300 px-1 py-0.2 rounded font-mono shrink-0">
                            REF
                          </span>
                        )}
                        {(colSchema?.isVirtual || colSchema?.type === 'calculated') && (
                          <span className="text-[9px] bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/80 px-1 py-0.2 rounded font-mono font-bold shrink-0" title="Columna Virtual Calculada (AppSheet)">
                            fx
                          </span>
                        )}
                      </div>

                      {isEventCol ? (
                        <ColumnFilterMenu
                          title="Incidencias"
                          options={(Object.keys(EVENT_CATEGORIES) as EventCategory[]).map(cat => ({
                            label: EVENT_CATEGORIES[cat].name,
                            value: cat,
                            badgeClass: EVENT_CATEGORIES[cat].badgeText
                          }))}
                          selectedValues={eventFilter}
                          onToggle={(val, isMulti) => setEventFilter(prev => handleFilterToggle(prev, val, isMulti))}
                          onClear={() => setEventFilter([])}
                          alignRight={alignRight}
                        />
                      ) : isBodCol && frcBodValues.length > 0 ? (
                        <ColumnFilterMenu
                          title="Bodegas (FRC_BOD)"
                          options={frcBodValues.map((bod: string) => ({
                            label: `${bod} (${frcBodCounts[bod] || 0})`,
                            value: bod,
                            badgeClass: 'text-sky-600 dark:text-sky-400 font-bold'
                          }))}
                          selectedValues={frcBodFilter}
                          onToggle={(val, isMulti) => setFrcBodFilter(prev => handleFilterToggle(prev, val, isMulti))}
                          onClear={() => setFrcBodFilter([])}
                          alignRight={alignRight}
                        />
                      ) : isTraspasoCol ? (
                        <ColumnFilterMenu
                          title="Traspaso / Estado"
                          options={[
                            { label: '--- Estado ---', value: 'header_status', disabled: true },
                            { label: 'Pendientes', value: 'pending', badgeClass: 'text-amber-600 dark:text-amber-400' },
                            { label: 'Realizados', value: 'completed', badgeClass: 'text-emerald-600 dark:text-emerald-400' },
                            { label: '--- Documentos ---', value: 'header_docs', disabled: true },
                            ...(columnOptionsMap[header] || [])
                          ]}
                          selectedValues={eventResolutionFilter}
                          onToggle={(val, isMulti) => setEventResolutionFilter(prev => handleFilterToggle(prev, val, isMulti))}
                          onClear={() => setEventResolutionFilter([])}
                          alignRight={alignRight}
                        />
                      ) : (
                        <ColumnFilterMenu
                          title={header}
                          options={columnOptionsMap[header] || []}
                          selectedValues={columnFilters[header] || []}
                          onToggle={(val, isMulti) => setColumnFilters(prev => ({
                            ...prev,
                            [header]: handleFilterToggle(prev[header] || [], val, isMulti)
                          }))}
                          onClear={() => setColumnFilters(prev => ({ ...prev, [header]: [] }))}
                          alignRight={alignRight}
                        />
                      )}
                    </div>
                    <div
                      onMouseDown={(e) => handleStartResize(header, width, e)}
                      onDoubleClick={() => handleAutoFitColumn(header, header)}
                      className={`absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-blue-400/80 transition-colors z-20 flex items-center justify-center ${
                        isResizingThis ? 'bg-blue-600 w-2.5' : ''
                      }`}
                    >
                      <div className="w-[1px] h-3.5 bg-[var(--app-border-strong)] group-hover:bg-blue-500"></div>
                    </div>
                  </th>
                );
              })}

              {/* Fixed Actions Column Header */}
              {showActionsCol && (
                <th
                  className={`${paddingClass} text-right bg-[var(--app-table-thead)] text-[var(--app-table-thead-ink)] border-b-2 border-[var(--app-border-strong)] border-l border-[var(--app-border)]/70 font-bold sticky right-0 z-10 shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.22)]`}
                  style={{ width: '110px', minWidth: '110px', maxWidth: '110px' }}
                >
                  Acciones
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--app-border)] bg-[var(--app-table-bg)] text-sm text-[var(--app-ink)] block md:table-row-group">
            {filteredItems.length === 0 ? (
              <tr>
                <td colSpan={visibleHeaders.length + extraCols} className="p-12 text-center bg-[var(--app-table-bg)]">
                  <div className="inline-flex flex-col items-center gap-3 max-w-sm">
                    <p className="text-sm font-medium text-[var(--app-ink-muted)]">
                      {dashboard.hasActiveFilters
                        ? 'No hay registros que coincidan con los filtros activos.'
                        : 'No hay datos cargados en esta hoja.'}
                    </p>
                    {dashboard.hasActiveFilters && dashboard.clearAllFilters && (
                      <button
                        type="button"
                        onClick={dashboard.clearAllFilters}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--app-ink)] hover:bg-[var(--app-table-hover)] transition-colors cursor-pointer"
                      >
                        <FilterX className="w-3.5 h-3.5" />
                        <span>Limpiar filtros</span>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (<>
              {paddingTop > 0 && (
                <tr><td style={{ height: `${paddingTop}px` }} colSpan={visibleHeaders.length + extraCols} /></tr>
              )}
              {virtualRows.map((virtualRow: any) => {
                const rowData = paginatedDisplayRows[virtualRow.index];
                const idx = virtualRow.index;
                if (!rowData) return null;

                // Render group header
                if (rowData.type === 'header') {
                  const isCollapsed = rowData.isCollapsed;
                  const groupItems: InventoryItem[] = rowData.items || [];
                  const groupRowIndexes: number[] = groupItems
                    .map((it) => it._rowIndex)
                    .filter((id): id is number => typeof id === 'number');
                  
                  const isAllGroupSelected = groupRowIndexes.length > 0 && groupRowIndexes.every(id => selectedRowIdSet.has(Number(id)));
                  const isSomeGroupSelected = groupRowIndexes.some(id => selectedRowIdSet.has(Number(id))) && !isAllGroupSelected;

                  return (
                    <tr
                      key={`group-hdr-${rowData.groupKey}-${idx}`}
                      data-index={virtualRow.index}
                      ref={measureElementRef}
                      onClick={() => toggleGroupCollapse?.(rowData.groupKey)}
                      className="bg-[var(--app-table-group)] hover:bg-[var(--app-table-hover)] cursor-pointer select-none border-y-2 border-[var(--app-border-strong)] transition-colors"
                      title={isCollapsed ? 'Clic para expandir grupo' : 'Clic para contraer grupo'}
                    >
                      <td
                        colSpan={visibleHeaders.length + extraCols}
                        className="p-2 sm:px-4 sm:py-2"
                      >
                        <div className="flex items-center gap-2 sm:gap-3.5 flex-wrap min-w-0 max-w-full overflow-hidden">
                          {/* Chevron Icon */}
                          <div className="w-5 h-5 rounded-md bg-blue-100 dark:bg-blue-900/70 text-blue-800 dark:text-blue-200 flex items-center justify-center shrink-0 border border-blue-200/80 dark:border-blue-700/70">
                            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isCollapsed ? '-rotate-90' : ''}`} />
                          </div>

                          {/* Group Field Name & Value */}
                          <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                            <span className="text-xs text-[var(--app-ink-muted)] font-semibold shrink-0">
                              {groupByColumn}:
                            </span>
                            <span className="font-extrabold text-[var(--app-ink)] text-xs sm:text-sm truncate max-w-[200px] sm:max-w-none">
                              {rowData.groupKey}
                            </span>
                          </div>

                          {/* Count Badge */}
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/80 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800 font-mono font-bold shrink-0">
                            {rowData.count} {rowData.count === 1 ? 'reg.' : 'registros'}
                          </span>

                          {/* Group Selection Checkbox Button */}
                          {groupRowIndexes.length > 0 && (
                            <div 
                              className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[var(--app-surface-elevated)] border border-[var(--app-border-strong)] hover:border-blue-500 transition-colors shadow-2xs cursor-pointer shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={isAllGroupSelected}
                                ref={(el) => {
                                  if (el) el.indeterminate = isSomeGroupSelected;
                                }}
                                onChange={(e) => {
                                  if (onSelectGroupRows) {
                                    onSelectGroupRows(groupRowIndexes, e.target.checked);
                                  } else {
                                    if (e.target.checked) {
                                      const newSelected = Array.from(new Set([...selectedRowIds.map(Number), ...groupRowIndexes.map(Number)]));
                                      setSelectedRowIds(newSelected);
                                    } else {
                                      const groupSet = new Set(groupRowIndexes.map(Number));
                                      setSelectedRowIds(selectedRowIds.filter((id: number) => !groupSet.has(Number(id))));
                                    }
                                  }
                                }}
                                className="w-3.5 h-3.5 rounded border-[var(--app-border-strong)] text-blue-600 focus:ring-blue-500 cursor-pointer"
                                title={isAllGroupSelected ? 'Deseleccionar grupo' : 'Seleccionar grupo'}
                              />
                              <span className="text-xs font-bold text-[var(--app-ink)]">
                                {isAllGroupSelected 
                                  ? 'Grupo' 
                                  : isSomeGroupSelected 
                                  ? `${groupRowIndexes.filter(id => selectedRowIdSet.has(Number(id))).length}/${groupRowIndexes.length}` 
                                  : 'Grupo'}
                              </span>
                            </div>
                          )}

                          {/* Collapse State Indicator */}
                          <span className="text-[11px] text-[var(--app-ink-muted)] italic shrink-0 ml-auto sm:ml-0">
                            {isCollapsed ? 'Contraído' : 'Expandido'}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                }
                
                const item = rowData.item;
                const isInlineActive = isInlineDetail && activeDetailRowIndex === item._rowIndex;
                const isFocused = focusedRowIndex !== null && filteredItems[focusedRowIndex]?._rowIndex === item._rowIndex;
                return (
                  <React.Fragment key={`row-group-${item._rowIndex ?? idx}-${idx}`}>
                    <InventoryTableRow
                      key={`item-${item._rowIndex ?? idx}-${idx}`}
                      item={item}
                      virtualIndex={idx}
                      headers={headers}
                      visibleColumnMeta={visibleColumnMeta}
                      columnsContext={columnsContext}
                      precomputedPhoneCol={phoneCol}
                      precomputedEmailCol={emailCol}
                      showRowCol={showRowCol}
                      showActionsCol={showActionsCol}
                      showExpiryCol={showExpiryCol}
                      showResolutionCol={showResolutionCol}
                      isIncidenciaModule={hasIncidenciaDomain}
                      isCatalog={caps?.has('catalogo') ?? false}
                      isSelected={selectedRowIdSet.has(Number(item._rowIndex))}
                      isActiveDetail={activeDetailRowIndex === item._rowIndex}
                      isFocused={isFocused}
                      frcBodFilter={frcBodFilter}
                      getColWidth={getColWidth}
                      measureElementRef={measureElementRef}
                      onSelectRow={onSelectRow}
                      onClickItem={onClickItem}
                      onDeleteRow={onDeleteRow}
                      onCopyRow={isCopyEnabled ? handleOpenCopyModal : undefined}
                      onPmRadarFilterClick={onPmRadarFilterClick}
                      onEventResolutionFilterClick={onEventResolutionFilterClick}
                      onEventFilterClick={onEventFilterClick}
                      onFrcBodFilterClick={onFrcBodFilterClick}
                      onOpenQuickTraspaso={onOpenQuickTraspaso}
                      onOpenWhatsApp={onOpenWhatsApp}
                      onOpenEmail={onOpenEmail}
                      isWhatsAppEnabled={isWhatsAppEnabled}
                      isEmailEnabled={isEmailEnabled}
                      isStickyEnabled={isSticky}
                      tableDensity={tableDensity}
                      formatRules={formatRules}
                      currentTableKey={dashboard.activeView}
                      customAliases={dashboard.sheetConfig?.customAliases}
                      onInlineSave={handleInlineSave}
                      isInlineEditMode={dashboard.isInlineEditMode ?? false}
                    />
                    {isInlineActive && (() => {
                      const currentNavIdx = filteredItems.findIndex(
                        (fi: InventoryItem) => (fi._entityKey && item._entityKey && fi._entityKey === item._entityKey) || fi._rowIndex === item._rowIndex
                      );
                      const handleNavPrev = currentNavIdx > 0 ? () => dashboard.setSelectedProduct?.(filteredItems[currentNavIdx - 1]) : undefined;
                      const handleNavNext = currentNavIdx >= 0 && currentNavIdx < filteredItems.length - 1 ? () => dashboard.setSelectedProduct?.(filteredItems[currentNavIdx + 1]) : undefined;

                      return (
                        <InlineItemDetailRow
                          product={item}
                          colSpan={visibleHeaders.length + extraCols}
                          onClose={() => dashboard.setSelectedProduct?.(null)}
                          onNavigatePrev={handleNavPrev}
                          onNavigateNext={handleNavNext}
                          currentIndex={currentNavIdx >= 0 ? currentNavIdx + 1 : undefined}
                          totalCount={filteredItems.length}
                          onEdit={(prod) => {
                            dashboard.setSelectedProduct?.(null);
                            dashboard.handleOpenModal?.(prod);
                          }}
                          onCopy={isCopyEnabled ? (prod) => {
                            dashboard.setSelectedProduct?.(null);
                            handleOpenCopyModal?.(prod);
                          } : undefined}
                          onDeleteRow={onDeleteRow}
                          onPrintBarcode={isBarcodeEnabled ? (prod) => dashboard.handlePrintTicket([prod], 'barcode') : undefined}
                          onPrintBluetooth={(prod) => modalsActions.openBluetoothPrinter([prod])}
                          allMainItems={dashboard.allMainItems ?? []}
                          policies={dashboard.policies ?? []}
                          products={dashboard.products ?? []}
                          customAliases={dashboard.sheetConfig?.customAliases}
                          formatRules={formatRules}
                          position={detailDrawerPosition}
                          onChangePosition={dashboard.setDetailDrawerPosition}
                          onOpenParentChildInspector={(entityType, entityValue) => {
                            modalsActions.openRelationalMenu?.(entityType, entityValue);
                          }}
                          onSelectRelatedItem={(relatedItem) => dashboard.setSelectedProduct?.(relatedItem)}
                        />
                      );
                    })()}
                  </React.Fragment>
                );
              })}
              {paddingBottom > 0 && (
                <tr><td style={{ height: `${paddingBottom}px` }} colSpan={visibleHeaders.length + extraCols} /></tr>
              )}
            </>)}
          </tbody>
        </table>
      </div>
    </div>
  );
};
