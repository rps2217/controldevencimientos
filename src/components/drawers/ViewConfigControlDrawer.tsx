import React, { useState, useMemo } from 'react';
import {
  X,
  Sliders,
  Eye,
  EyeOff,
  Layers,
  Sparkles,
  RotateCcw,
  Maximize2,
  Minimize2,
  Table,
  FileSpreadsheet,
  Settings2,
  CheckCircle2,
  Tag,
  ArrowUpAZ,
  ArrowDownZA,
  LayoutGrid,
  Pin,
  Settings,
  Mail,
  MessageSquare,
  Flame,
  Printer,
  Barcode,
  Download,
  Bluetooth,
  PanelRight,
  PanelBottom,
  AppWindow,
  Rows
} from 'lucide-react';
import { TableSlice } from '../../types';
import { ManageableColumn } from '../../hooks/useColumnManager';
import { getSlicesForTable } from '../../utils/sliceRegistry';
import { exportToExcel } from '../../utils/exportUtils';
import { buildBulkActionContext, isActionEnabledForTable } from '../../utils/bulkActionsRegistry';
import { useDashboard } from '../../context/DashboardContext';
import { useModalsActions } from '../../context/ModalsContext';
import { useRightDrawer } from '../../context/RightDrawerContext';

import { getEffectiveScriptUrl, isUsingBuiltInScriptUrl } from '../../utils/appStorage';

const DENSITY_OPTIONS = [
  { id: 'comfortable', label: 'Cómoda', desc: 'Espaciosa' },
  { id: 'compact', label: 'Compacta', desc: 'Estándar' },
  { id: 'ultra', label: 'Ultra', desc: 'Máx. Datos' },
] as const;

export const ViewConfigControlDrawer: React.FC = () => {
  const dashboard = useDashboard();
  const modalsActions = useModalsActions();
  const rightDrawer = useRightDrawer();

  const isOpen = rightDrawer.isRightDrawerOpen ?? false;
  const onClose = () => rightDrawer.setIsRightDrawerOpen(false);
  const allHeaders = useMemo(
    () => dashboard.allTableHeaders ?? dashboard.headers ?? [],
    [dashboard.allTableHeaders, dashboard.headers]
  );
  const manageableColumns = useMemo(
    () => dashboard.allManageableColumns ?? [],
    [dashboard.allManageableColumns]
  );
  const hiddenColumns = useMemo(
    () => dashboard.hiddenColumns?.[dashboard.activeView] || [],
    [dashboard.hiddenColumns, dashboard.activeView]
  );
  const onToggleColumnVisibility = (h: string) => dashboard.toggleVisibility?.(h);
  const onResetColumns = () => dashboard.resetColumnOrder?.();
  const onShowAllColumns = () => dashboard.showAllColumns?.();
  const activeTableKey = dashboard.activeView;
  const activeSliceId = dashboard.activeSliceId;
  const onSelectSlice = (sliceId: string | null) => {
    if (!sliceId) {
      dashboard.handleSelectSlice?.(null);
    } else {
      const found = dashboard.currentTableSlices?.find((s: TableSlice) => s.id === sliceId);
      dashboard.handleSelectSlice?.(found || null);
    }
  };
  const customSlices = dashboard.customSlices ?? [];
  const onOpenSliceEditor = (slice?: TableSlice) => {
    modalsActions.openSliceEditor(slice || null);
  };
  const isZenMode = dashboard.isZenMode ?? false;
  const onToggleZenMode = () => {
    const next = !dashboard.isZenMode;
    dashboard.setIsZenMode?.(next);
    dashboard.showToast?.(next ? 'Modo Zen activado (Presiona Esc para salir)' : 'Modo Zen desactivado', 'info', 'Enfoque');
  };
  const tableDensity = dashboard.tableDensity ?? 'comfortable';
  const onChangeTableDensity = (d: 'comfortable' | 'compact' | 'ultra') => dashboard.setTableDensity?.(d);
  const sheetConfig = dashboard.sheetConfig;
  const onOpenGlobalConfig = () => modalsActions.setIsConfigOpen?.(true);
  const onOpenBulkActionsConfig = () => modalsActions.setIsBulkActionsConfigOpen?.(true);
  const onOpenSchemaEditor = () => dashboard.setActiveView?.('schema');
  const totalItemsCount = dashboard.domainItemsCount ?? dashboard.items?.length ?? 0;
  const filteredItemsCount = dashboard.filteredItems?.length ?? 0;
  const groupByColumn = dashboard.groupByColumn ?? 'none';
  const setGroupByColumn = dashboard.handleSetGroupByColumn;
  const groupByDirection = dashboard.groupByDirection ?? 'asc';
  const onToggleGroupByDirection = dashboard.handleSetGroupByDirection
    ? () => dashboard.handleSetGroupByDirection?.(dashboard.groupByDirection === 'desc' ? 'asc' : 'desc')
    : undefined;
  const isSummaryView = dashboard.isSummaryView ?? false;
  const onToggleSummaryView = () => dashboard.handleToggleSummaryView?.();
  const areFiltersVisible = dashboard.areFiltersVisible ?? true;
  const onToggleFiltersVisible = () => dashboard.setAreFiltersVisible?.((prev: boolean) => !prev);
  const isStickyEnabled = dashboard.sheetConfig?.enableStickyColumns === true;
  const onToggleStickyColumns = () => dashboard.handleToggleStickyColumns?.();
  const detailDrawerPosition = dashboard.detailDrawerPosition || 'right';
  const setDetailDrawerPosition = dashboard.setDetailDrawerPosition;
  const hasCustomColWidths = dashboard.hasCustomColWidths ?? false;
  const handleResetColWidths = () => dashboard.handleResetColWidths?.();
  const onOpenTicketConfig = () => modalsActions.setIsTicketConfigOpen?.(true);
  const activeSheetTitle = dashboard.activeSheet?.title;
  const filteredItems = dashboard.filteredItems ?? [];
  const products = dashboard.products ?? [];
  const policies = dashboard.policies ?? [];
  const drainageReportItems = dashboard.drainageReportItems ?? [];
  const visibleHeaders = dashboard.visibleHeaders ?? [];
  const handlePrintTicket = dashboard.handlePrintTicket;
  const setIsGmailModalOpen = modalsActions.setIsGmailModalOpen;
  const setIsWhatsAppModalOpen = modalsActions.setIsWhatsAppModalOpen;
  const setIsPmReportOpen = modalsActions.setIsPmReportOpen;
  const [activeTab, setActiveTab] = useState<'view' | 'columns' | 'slices' | 'actions' | 'system'>('view');
  const [columnSearch, setColumnSearch] = useState('');

  const bulkActionCtx = useMemo(() => {
    return buildBulkActionContext(allHeaders, activeTableKey, activeSheetTitle, dashboard.sheetConfig?.tableCapabilities?.[activeTableKey]);
  }, [allHeaders, activeTableKey, activeSheetTitle, dashboard.sheetConfig?.tableCapabilities]);

  const isWhatsAppActive = isActionEnabledForTable('whatsapp', bulkActionCtx, sheetConfig);
  const isGmailActive = isActionEnabledForTable('gmail', bulkActionCtx, sheetConfig);
  const isPmReportActive = isActionEnabledForTable('pm_report', bulkActionCtx, sheetConfig);
  const isTicketActive = isActionEnabledForTable('ticket', bulkActionCtx, sheetConfig);
  const isBarcodeTicketActive = isActionEnabledForTable('barcode_ticket', bulkActionCtx, sheetConfig);
  const isExcelActive = isActionEnabledForTable('excel', bulkActionCtx, sheetConfig);

  // Filter manageable columns by search term
  const effectiveColumns = useMemo(() => {
    if (manageableColumns.length > 0) return manageableColumns;
    return allHeaders.map((h: string) => ({
      id: h,
      label: h,
      isVisible: !hiddenColumns.includes(h),
      isVirtual: false,
      isSchemaHidden: false
    }));
  }, [manageableColumns, allHeaders, hiddenColumns]);

  const filteredManageableColumns = useMemo(() => {
    const q = columnSearch.toLowerCase().trim();
    if (!q) return effectiveColumns;
    return effectiveColumns.filter((c: ManageableColumn) => 
      c.label.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)
    );
  }, [effectiveColumns, columnSearch]);

  const visibleColumnsCount = effectiveColumns.filter((c: ManageableColumn) => c.isVisible).length;
  const totalColumnsCount = effectiveColumns.length;

  // Misma fuente que la barra de slices: evita que el drawer muestre nativos que la
  // barra no ofrece (o al revés) cuando la detección por capacidad los descarta.
  const tableSlices = getSlicesForTable(activeTableKey, customSlices, dashboard.sheetConfig?.slices, allHeaders, dashboard.sheetConfig?.customAliases, dashboard.sheetConfig?.tableCapabilities?.[activeTableKey]);
  const tableBuiltInSlices = tableSlices.filter(s => s.isBuiltIn);
  const tableCustomSlices = tableSlices.filter(s => !s.isBuiltIn);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden select-none">
      {/* Backdrop con desenfoque suave */}
      <div 
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity animate-fade-in"
        onClick={onClose}
      />

      <div className="absolute inset-y-0 right-0 max-w-full flex pl-10 pointer-events-none">
        <div className="w-screen max-w-md pointer-events-auto bg-white dark:bg-slate-900 shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col transform transition-transform duration-300 ease-in-out">
          
          {/* Header del Panel Lateral */}
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 backdrop-blur-md flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
                <Sliders className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                Ajustes
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleZenMode}
                title={isZenMode ? "Salir de Modo Zen" : "Activar Modo Zen (Pantalla completa)"}
                className={`p-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                  isZenMode 
                    ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700' 
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                {isZenMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span className="text-[10px] font-bold">{isZenMode ? 'Zen Activo' : 'Pantalla Zen'}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 border-2 border-indigo-500 dark:border-indigo-400/80 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 hover:scale-105 active:scale-95 shadow-sm shadow-indigo-100 dark:shadow-none transition-all duration-200 cursor-pointer flex items-center justify-center"
                title="Cerrar panel lateral"
              >
                <X className="w-4 h-4 stroke-[2.5]" />
              </button>
            </div>
          </div>

          {/* Sub-Tabs de navegación interna */}
          <div className="flex border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 pt-2 gap-1 overflow-x-auto text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('view')}
              className={`pb-2 px-3 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'view'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-bold'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Table className="w-3.5 h-3.5" />
              Aspecto & Zen
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('columns')}
              className={`pb-2 px-3 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'columns'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-bold'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Columnas ({visibleColumnsCount}/{totalColumnsCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('slices')}
              className={`pb-2 px-3 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'slices'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-bold'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Slices & Filtros
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('actions')}
              className={`pb-2 px-3 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'actions'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-bold'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              Acciones & Exportar
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('system')}
              className={`pb-2 px-3 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'system'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-bold'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              Ajustes
            </button>
          </div>

          {/* Cuerpo del Drawer con Scroll */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5 text-slate-700 dark:text-slate-200">

            {/* TAB 1: ASPECTO Y MODO ZEN */}
            {activeTab === 'view' && (
              <div className="space-y-4 animate-fade-in">
                
                {/* Banner de Modo Zen */}
                <div className={`p-3.5 rounded-xl border transition-all ${
                  isZenMode
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800'
                    : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                }`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-bold flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                        <Sparkles className="w-4 h-4 text-amber-500" />
                        Modo Zen de Lectura Rápida
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        Oculta barras laterales y maximiza la tabla de vencimientos para auditar con total concentración y espacio horizontal.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleZenMode}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-xs ${
                        isZenMode
                          ? 'bg-amber-600 text-white hover:bg-amber-700'
                          : 'bg-indigo-600 text-white hover:bg-indigo-700'
                      }`}
                    >
                      {isZenMode ? 'Desactivar' : 'Activar Zen'}
                    </button>
                  </div>
                </div>

                {/* Selector de Densidad de Tabla */}
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Table className="w-3.5 h-3.5" />
                    Densidad de Filas
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {DENSITY_OPTIONS.map(d => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => onChangeTableDensity(d.id)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          tableDensity === d.id
                            ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-bold shadow-xs'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-750'
                        }`}
                      >
                        <div className="text-xs">{d.label}</div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 font-normal">{d.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Agrupación Dinámica (Shifted from main view) */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/60">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-blue-500" />
                      Agrupación de Filas
                    </span>
                    {groupByColumn !== 'none' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-bold">
                        Activo
                      </span>
                    )}
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <select
                        value={groupByColumn}
                        onChange={(e) => setGroupByColumn?.(e.target.value)}
                        className="w-full text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 shadow-2xs focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer appearance-none"
                      >
                        <option value="none">Sin agrupar (Lista plana)</option>
                        {allHeaders.map((h: string) => {
                          const colDef = activeSheetTitle ? sheetConfig?.schema?.[activeSheetTitle]?.[h] : undefined;
                          const label = colDef?.label || h;
                          const isVirtual = colDef?.isVirtual || colDef?.type === 'calculated';
                          return (
                            <option key={h} value={h}>
                              {isVirtual ? `⚡ ${label} (Virtual)` : label} {label !== h && !isVirtual ? `(${h})` : ''}
                            </option>
                          );
                        })}
                      </select>
                      <div className="absolute right-3 top-3.5 pointer-events-none border-l-4 border-r-4 border-t-4 border-transparent border-t-slate-500" />
                    </div>
                    {groupByColumn !== 'none' && onToggleGroupByDirection && (
                      <button
                        type="button"
                        onClick={onToggleGroupByDirection}
                        className="p-2.5 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-600 dark:text-slate-300 transition-all flex items-center justify-center shrink-0"
                        title={`Orden de grupo: ${groupByDirection === 'desc' ? 'Z a A' : 'A a Z'}`}
                      >
                        {groupByDirection === 'desc' ? (
                          <ArrowDownZA className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        ) : (
                          <ArrowUpAZ className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Opciones de Presentación (Shifted from header dropdowns) */}
                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/60">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Presentación y Pantalla
                  </label>

                  <div className="space-y-2 bg-white dark:bg-slate-900/40 p-3 rounded-xl border border-slate-100 dark:border-slate-800/80">
                    {/* Vista Resumida */}
                    {onToggleSummaryView && (
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Vista Resumida</span>
                        <button
                          type="button"
                          onClick={onToggleSummaryView}
                          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                            isSummaryView ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'
                          }`}
                          aria-label="Vista Resumida" aria-pressed={isSummaryView}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                              isSummaryView ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    )}


                    {/* Fijar Columnas (Sticky) */}
                    {onToggleStickyColumns && (
                      <div className="flex items-center justify-between gap-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800/50">
                        <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                          <Pin className="w-3 h-3 text-slate-400 shrink-0" />
                          Fijar Primera Columna (Sticky)
                        </span>
                        <button
                          type="button"
                          onClick={onToggleStickyColumns}
                          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                            isStickyEnabled ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'
                          }`}
                          aria-label="Fijar Primera Columna" aria-pressed={isStickyEnabled}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                              isStickyEnabled ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    )}

                    {/* Ubicación del Panel de Detalle */}
                    {setDetailDrawerPosition && (
                      <div className="flex flex-col gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/50">
                        <span className="font-semibold text-slate-700 dark:text-slate-200 text-xs flex items-center justify-between">
                          <span>Disposición de Ficha de Detalle</span>
                          <span className="text-[10px] text-slate-400 font-normal">
                            {detailDrawerPosition === 'right' && 'Lateral Derecha'}
                            {detailDrawerPosition === 'bottom' && 'Muelle Inferior'}
                            {detailDrawerPosition === 'floating' && 'Ventana Flotante'}
                            {detailDrawerPosition === 'inline' && 'Fila en Tabla'}
                          </span>
                        </span>
                        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/90 rounded-xl">
                          <button
                            type="button"
                            onClick={() => setDetailDrawerPosition('right')}
                            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                              detailDrawerPosition === 'right'
                                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            <PanelRight className="w-3.5 h-3.5" />
                            <span>Lateral</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetailDrawerPosition('bottom')}
                            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                              detailDrawerPosition === 'bottom'
                                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            <PanelBottom className="w-3.5 h-3.5" />
                            <span>Muelle</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetailDrawerPosition('floating')}
                            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                              detailDrawerPosition === 'floating'
                                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            <AppWindow className="w-3.5 h-3.5" />
                            <span>Flotante</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetailDrawerPosition('inline')}
                            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                              detailDrawerPosition === 'inline'
                                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            <Rows className="w-3.5 h-3.5" />
                            <span>En Fila</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Restablecer Columnas y Anchos */}
                  <div className="flex gap-2">
                    {hasCustomColWidths && handleResetColWidths && (
                      <button
                        type="button"
                        onClick={handleResetColWidths}
                        className="flex-1 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 shadow-2xs transition-all cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                        Ajustar Columnas
                      </button>
                    )}
                  </div>
                </div>

                {/* Métricas rápidas de la vista activa */}
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between">
                    <span>Estado del Tablero</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-mono font-bold">
                      {filteredItemsCount} / {totalItemsCount} Filas
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                    <div className="flex justify-between">
                      <span>Columnas Visibles:</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{visibleColumnsCount} de {totalColumnsCount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Slice Activo:</span>
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                        {activeSliceId ? 'Filtro Especial' : 'Todas las Filas'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Acceso a Configuración de Acciones Masivas */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBulkActionsConfig();
                    }}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between transition-all"
                  >
                    <span className="flex items-center gap-2">
                      <Sliders className="w-3.5 h-3.5 text-indigo-500" />
                      Configurar Botones y Acciones Masivas
                    </span>
                    <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold">Personalizar →</span>
                  </button>
                </div>

              </div>
            )}

            {/* TAB 2: GESTOR DE VISIBILIDAD DE COLUMNAS */}
            {activeTab === 'columns' && (
              <div className="space-y-3 animate-fade-in">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Alternar Columnas
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onShowAllColumns}
                      className="px-2 py-1 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200"
                    >
                      Mostrar Todas
                    </button>
                    <button
                      type="button"
                      onClick={onResetColumns}
                      className="px-2 py-1 rounded-md text-[10px] font-bold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 flex items-center gap-1"
                      title="Restablecer visibilidad predeterminada"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restablecer
                    </button>
                  </div>
                </div>

                {/* Input de búsqueda de columnas */}
                <input
                  type="text"
                  placeholder="Buscar columna..."
                  value={columnSearch}
                  onChange={(e) => setColumnSearch(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                />

                {/* Lista de Columnas con Checkbox / Toggles */}
                <div className="max-h-[50vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-800/40">
                  {filteredManageableColumns.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">
                      No se encontraron columnas con ese nombre.
                    </div>
                  ) : (
                    filteredManageableColumns.map((col: ManageableColumn) => {
                      const isHidden = !col.isVisible;
                      return (
                        <div
                          key={col.id}
                          onClick={() => onToggleColumnVisibility(col.id)}
                          className="px-3 py-2 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-750 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0 pr-2">
                            <span className={`text-xs font-medium truncate ${
                              isHidden ? 'text-slate-400 line-through dark:text-slate-500' : 'text-slate-700 dark:text-slate-200'
                            }`}>
                              {col.label}
                            </span>
                            {col.id === '_status' && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded-md font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 shrink-0">
                                Radar PM
                              </span>
                            )}
                            {col.id === '_res_status' && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded-md font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 shrink-0">
                                Gestión
                              </span>
                            )}
                            {col.id === '_actions' && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded-md font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 shrink-0">
                                Acciones
                              </span>
                            )}
                            {col.id === '_row' && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded-md font-mono font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shrink-0">
                                # Fila
                              </span>
                            )}
                            {col.isVirtual && col.id !== '_status' && col.id !== '_res_status' && col.id !== '_actions' && col.id !== '_row' && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded-md font-mono font-bold bg-purple-50 text-purple-700 dark:bg-purple-950/70 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60 shrink-0" title="Columna Virtual Calculada">
                                fx
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            className={`p-1 rounded-md transition-colors ${
                              isHidden 
                                ? 'text-slate-300 dark:text-slate-600 hover:text-slate-500' 
                                : 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60'
                            }`}
                            aria-label={`${isHidden ? 'Mostrar' : 'Ocultar'} columna ${col.label}`} aria-pressed={!isHidden}
                          >
                            {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>

                <p className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                  Tip: Ocultar columnas secundarias mejora la velocidad de desplazamiento en pantallas pequeñas.
                </p>
              </div>
            )}

            {/* TAB 3: SLICES Y VISTAS FILTRADAS */}
            {activeTab === 'slices' && (
              <div className="space-y-4 animate-fade-in">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Slices Preconfigurados & Personalizados
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSliceEditor();
                    }}
                    className="px-2 py-1 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 flex items-center gap-1"
                  >
                    + Nuevo Slice
                  </button>
                </div>

                <div className="space-y-2">
                  {/* Vista Predeterminada */}
                  <button
                    type="button"
                    onClick={() => onSelectSlice(null)}
                    className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                      activeSliceId === null
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-bold'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Table className="w-4 h-4 text-slate-400" />
                      <div>
                        <div className="text-xs font-semibold">Todas las Filas</div>
                        <div className="text-[10px] text-slate-400">Sin segmentación de slice</div>
                      </div>
                    </div>
                    {activeSliceId === null && <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
                  </button>

                  {/* Slices Nativos */}
                  {tableBuiltInSlices.map((slice: TableSlice) => (
                    <button
                      key={slice.id}
                      type="button"
                      onClick={() => onSelectSlice(slice.id)}
                      className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                        activeSliceId === slice.id
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-bold'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full ${
                            slice.color === 'emerald' ? 'bg-emerald-500' :
                            slice.color === 'amber' ? 'bg-amber-500' :
                            slice.color === 'rose' ? 'bg-rose-500' : 'bg-indigo-500'
                          }`} />
                          {slice.name}
                        </div>
                        <div className="text-[10px] text-slate-400">{slice.description}</div>
                      </div>
                      {activeSliceId === slice.id && <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
                    </button>
                  ))}

                  {/* Slices Custom del Usuario */}
                  {tableCustomSlices.map(slice => (
                    <button
                      key={slice.id}
                      type="button"
                      onClick={() => onSelectSlice(slice.id)}
                      className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                        activeSliceId === slice.id
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-bold'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-indigo-500" />
                          {slice.name}
                          <span className="text-[9px] px-1 py-0.2 bg-slate-100 dark:bg-slate-700 text-slate-500 rounded font-normal">Personalizado</span>
                        </div>
                        <div className="text-[10px] text-slate-400">{slice.description}</div>
                      </div>
                      {activeSliceId === slice.id && <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 4: ACCIONES Y EXPORTAR */}
            {activeTab === 'actions' && (
              <div className="space-y-4 animate-fade-in">
                <div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Comunicación & Reportes
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Genera borradores, envía alertas y recopila informes gerenciales.
                  </p>
                </div>

                <div className="space-y-2">
                  {/* Borrador Gmail */}
                  {isGmailActive && setIsGmailModalOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        setIsGmailModalOpen(true);
                      }}
                      className="w-full text-left p-3 hover:bg-red-50 dark:hover:bg-red-950/20 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-3 transition-all rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-3xs cursor-pointer group hover:border-red-200 dark:hover:border-red-900"
                    >
                      <div className="w-8 h-8 rounded-lg bg-red-100 dark:bg-red-900/60 text-red-600 dark:text-red-300 flex items-center justify-center shrink-0">
                        <Mail className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-800 dark:text-slate-100 text-xs">Borrador Gmail</div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">Generar correo formateado en HTML</div>
                      </div>
                      <span className="text-[10px] text-slate-400">Abrir →</span>
                    </button>
                  )}

                  {/* WhatsApp Web */}
                  {isWhatsAppActive && setIsWhatsAppModalOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        setIsWhatsAppModalOpen(true);
                      }}
                      className="w-full text-left p-3 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-3 transition-all rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-3xs cursor-pointer group hover:border-emerald-200 dark:hover:border-emerald-900"
                    >
                      <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <MessageSquare className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-800 dark:text-slate-100 text-xs">WhatsApp Web</div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">Enviar mensaje predefinido con stock/alertas</div>
                      </div>
                      <span className="text-[10px] text-slate-400">Enviar →</span>
                    </button>
                  )}

                  {/* Reporte PM */}
                  {isPmReportActive && setIsPmReportOpen && drainageReportItems && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        setIsPmReportOpen(true);
                      }}
                      className="w-full text-left p-3 hover:bg-orange-50 dark:hover:bg-orange-950/20 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-3 transition-all rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-3xs cursor-pointer group hover:border-orange-200 dark:hover:border-orange-900"
                    >
                      <div className="w-8 h-8 rounded-lg bg-orange-100 dark:bg-orange-900/60 text-orange-600 dark:text-orange-300 flex items-center justify-center shrink-0">
                        <Flame className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-800 dark:text-slate-100 text-xs">Reporte PM ({drainageReportItems.length})</div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">Resumen de drenaje crítico para compras</div>
                      </div>
                      <span className="text-[10px] text-slate-400">Ver →</span>
                    </button>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Archivos & Físico
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Exportaciones en formato tabular e impresiones térmicas.
                  </p>
                </div>

                <div className="space-y-2">
                  {/* Descargar Excel */}
                  {isExcelActive && filteredItems && (
                    <button
                      type="button"
                      onClick={() => {
                        const allData = { products: products || [], policies: policies || [], events: [] };
                        const exportHeaders = (visibleHeaders && visibleHeaders.length > 0) ? visibleHeaders : allHeaders;
                        
                        const columnLabelsMap: Record<string, string> = {};
                        const schemaForSheet = activeSheetTitle ? sheetConfig.schema?.[activeSheetTitle] : undefined;
                        if (schemaForSheet) {
                          Object.keys(schemaForSheet).forEach(colId => {
                            if (schemaForSheet[colId]?.label) {
                              columnLabelsMap[colId] = schemaForSheet[colId].label;
                            }
                          });
                        }

                        exportToExcel(
                          `${activeTableKey}_${new Date().toISOString().split('T')[0]}`, 
                          exportHeaders, 
                          filteredItems, 
                          'Inventario', 
                          undefined, 
                          allData, 
                          columnLabelsMap
                        );
                        onClose();
                      }}
                      className="w-full text-left p-3 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-3 transition-all rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-3xs cursor-pointer group hover:border-emerald-200 dark:hover:border-emerald-900"
                    >
                      <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <FileSpreadsheet className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-800 dark:text-slate-100 text-xs">Descargar Excel (.xlsx)</div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">{filteredItems.length} registros en la vista actual</div>
                      </div>
                      <span className="text-[10px] text-slate-400">Descargar →</span>
                    </button>
                  )}

                  {/* Imprimir Ticket Térmico */}
                  {isTicketActive && handlePrintTicket && filteredItems && (
                    <button
                      type="button"
                      onClick={() => {
                        handlePrintTicket(filteredItems, 'standard');
                        onClose();
                      }}
                      className="w-full text-left p-3 hover:bg-indigo-50 dark:hover:bg-indigo-950/20 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-3 transition-all rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-3xs cursor-pointer group hover:border-indigo-200 dark:hover:border-indigo-900"
                    >
                      <div className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                        <Printer className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-800 dark:text-slate-100 text-xs">Imprimir Ticket Térmico</div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">Formato continuo para impresoras 80mm/58mm</div>
                      </div>
                      <span className="text-[10px] text-slate-400">Imprimir →</span>
                    </button>
                  )}

                  {/* Imprimir Código de Barras */}
                  {isBarcodeTicketActive && handlePrintTicket && filteredItems && (
                    <button
                      type="button"
                      onClick={() => {
                        handlePrintTicket(filteredItems, 'barcode');
                        onClose();
                      }}
                      className="w-full text-left p-3 hover:bg-indigo-50 dark:hover:bg-indigo-950/20 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-3 transition-all rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-3xs cursor-pointer group hover:border-indigo-200 dark:hover:border-indigo-900"
                    >
                      <div className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                        <Barcode className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-800 dark:text-slate-100 text-xs">Imprimir Códigos de Barra</div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">Impresión masiva de etiquetas de barra por SKU</div>
                      </div>
                      <span className="text-[10px] text-slate-400">Imprimir →</span>
                    </button>
                  )}
                  {/* Impresora Portátil Marklife P15 (Bluetooth) */}
                  <button
                    type="button"
                    onClick={() => {
                      modalsActions.openBluetoothPrinter?.(filteredItems);
                      onClose();
                    }}
                    className="w-full text-left p-3 hover:bg-indigo-50 dark:hover:bg-indigo-950/20 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-3 transition-all rounded-xl border border-indigo-100 dark:border-indigo-900/50 bg-white dark:bg-slate-900 shadow-3xs cursor-pointer group hover:border-indigo-300 dark:hover:border-indigo-700"
                  >
                    <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Bluetooth className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-800 dark:text-slate-100 text-xs flex items-center gap-1.5">
                        <span>Etiquetas Marklife P15</span>
                        <span className="text-[9px] bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.2 rounded-full font-bold">Bluetooth BLE</span>
                      </div>
                      <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">Impresión térmica directa ({filteredItems.length} registros)</div>
                    </div>
                    <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold">Imprimir →</span>
                  </button>
                </div>
              </div>
            )}

            {/* TAB 4: AJUSTES DE SISTEMA Y CONECTIVIDAD */}
            {activeTab === 'system' && (
              <div className="space-y-3 animate-fade-in">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Herramientas y Conectividad
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      modalsActions.openBluetoothPrinter?.();
                    }}
                    className="w-full p-2.5 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between transition-all text-left"
                  >
                    <span className="flex items-center gap-2">
                      <Bluetooth className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      Impresora Marklife P15 (Bluetooth BLE)
                    </span>
                    <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold">Vincular →</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenGlobalConfig();
                    }}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between transition-all text-left"
                  >
                    <span className="flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      Google Sheets & Web App Script
                    </span>
                    <span className="text-[10px] text-slate-400">Configurar →</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSchemaEditor();
                    }}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between transition-all text-left"
                  >
                    <span className="flex items-center gap-2">
                      <Table className="w-4 h-4 text-indigo-600" />
                      Editor de Esquema & Tipos de Datos
                    </span>
                    <span className="text-[10px] text-slate-400">Abrir →</span>
                  </button>

                  {onOpenTicketConfig && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenTicketConfig();
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between transition-all text-left"
                    >
                      <span className="flex items-center gap-2">
                        <Settings className="w-4 h-4 text-blue-500" />
                        Configurar Impresión de Ticket Térmico
                      </span>
                      <span className="text-[10px] text-slate-400">Configurar →</span>
                    </button>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 space-y-1">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">Hoja Activa: {activeTableKey}</div>
                  <div>
                    URL de sincronización configurada:{' '}
                    {getEffectiveScriptUrl()
                      ? (isUsingBuiltInScriptUrl() ? 'Conectado (URL Integrada)' : 'Conectado (URL Personalizada)')
                      : 'Modo Demostración (Local)'}
                  </div>
                </div>
              </div>
            )}

          </div>

          {/* Footer del Drawer */}
          <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex items-center justify-center text-xs shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border-2 border-indigo-500 dark:border-indigo-400/80 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 hover:scale-105 active:scale-95 rounded-lg font-bold text-xs cursor-pointer transition-all duration-200 shadow-sm shadow-indigo-100 dark:shadow-none flex items-center gap-1.5"
            >
              <X className="w-3.5 h-3.5 stroke-[2.5]" />
              Cerrar
            </button>
          </div>

        </div>
      </div>
    </div>
  );
};
export default ViewConfigControlDrawer;
