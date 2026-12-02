import React, { useEffect, useRef, useState } from 'react';
import {
  Menu, Search, X, FilterX, Scan, Barcode, RefreshCw, Sliders, Database, Package,
  FileText, Plus, PieChart, Calendar, Truck, Wrench, ChevronDown, Upload, Download,
  Flame, TableProperties, Code2, Settings, Sparkles, Command, Pencil, ListTodo
} from 'lucide-react';
import { ThemeSelector } from './ThemeSelector';
import { useDashboard } from '../../context/DashboardContext';
import { useModalsActions } from '../../context/ModalsContext';
import { useRightDrawer } from '../../context/RightDrawerContext';
import { useDebouncedSearch } from '../../hooks/useDebouncedSearch';
import { exportToExcel } from '../../utils/exportUtils';

export const DashboardTopNav: React.FC = () => {
  const dashboard = useDashboard();
  const modalsActions = useModalsActions();
  const rightDrawer = useRightDrawer();

  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);

  const setIsMobileMenuOpen = modalsActions.setIsMobileMenuOpen;
  const activeView = dashboard.activeView;
  const activeSheetTitle = dashboard.activeSheet?.title;
  const searchableHeaders = dashboard.searchableHeaders ?? [];
  const setSearchTerm = dashboard.setSearchTerm;
  const searchValue = dashboard.searchTerm ?? '';
  const {
    inputRef: searchInputRef,
    typed: typedSearch,
    onChange: commitSearch,
    clear: clearSearch
  } = useDebouncedSearch(searchValue, setSearchTerm);
  const hasActiveFilters = dashboard.hasActiveFilters ?? false;
  const clearAllFilters = dashboard.clearAllFilters ?? (() => {});
  const setIsScannerOpen = modalsActions.setIsScannerOpen;
  const setIsMobilePistoleoOpen = modalsActions.setIsMobilePistoleoOpen;
  const sheetConfig = dashboard.sheetConfig;
  const isOffline = dashboard.isOffline ?? false;
  const isSyncing = dashboard.isSyncing;
  const offlineQueue = dashboard.offlineQueue ?? [];
  const failedCount = dashboard.failedCount ?? 0;
  const syncQueue = dashboard.syncQueue;
  const retryAllFailedMutations = dashboard.retryAllFailedMutations;
  const fetchData = dashboard.fetchData;
  const loading = dashboard.loading ?? false;
  const latencyMs = dashboard.latencyMs;
  const onOpenSyncAudit = () => modalsActions.setIsSyncAuditOpen?.(true);
  const activeSheet = dashboard.activeSheet;
  const isModalOpen = dashboard.isModalOpen ?? false;
  const handleOpenModal = dashboard.handleOpenModal;
  const onOpenViewConfig = () => rightDrawer.setIsRightDrawerOpen(true);
  const onOpenStockCount = () => modalsActions.setIsStockCountOpen?.(true);

  const canCount = dashboard.tableCapabilities?.has('conteo') ?? false;
  const canExpire = dashboard.tableCapabilities?.has('vencimiento') ?? false;
  const canLogEvents = dashboard.tableCapabilities?.has('incidencia') ?? false;
  const drainageReportItems = dashboard.drainageReportItems ?? [];
  const filteredItems = dashboard.filteredItems ?? [];
  const headers = dashboard.headers ?? [];
  const visibleHeaders = dashboard.visibleHeaders ?? [];
  const products = dashboard.products ?? [];
  const policies = dashboard.policies ?? [];
  const columnLabelsMap = dashboard.columnLabelsMap ?? {};

  // Cerrar menú Herramientas al hacer clic fuera o presionar Escape
  useEffect(() => {
    if (!isToolsOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setIsToolsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsToolsOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isToolsOpen]);

  // Global Keyboard shortcut for Command Center Palette (Cmd+K / Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        modalsActions.setIsCommandPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalsActions]);

  const getViewMeta = () => {
    switch (activeView) {
      case 'main':
        return {
          title: 'Vencimientos',
          icon: <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
          actionLabel: 'Nuevo Vencimiento'
        };
      case 'events':
        return {
          title: 'Incidencias FRC',
          icon: <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
          actionLabel: 'Nueva Incidencia'
        };
      case 'products':
        return {
          title: 'Catálogo Maestro',
          icon: <Package className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
          actionLabel: 'Nuevo Producto'
        };
      case 'policies':
        return {
          title: 'Políticas Canje',
          icon: <FileText className="w-4 h-4 text-purple-600 dark:text-purple-400" />,
          actionLabel: 'Nueva Política'
        };
      case 'schema':
        return {
          title: 'Estructura & Datos',
          icon: <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
          actionLabel: 'Nuevo Registro'
        };
      case 'analytics':
        return {
          title: 'Analítica & Métricas',
          icon: <PieChart className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
          actionLabel: 'Nuevo'
        };
      case 'calendar':
        return {
          title: 'Agenda & Calendario',
          icon: <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
          actionLabel: 'Nueva Tarea'
        };
      case 'recepBultos':
        return {
          title: 'Recepción Bultos',
          icon: <Truck className="w-4 h-4 text-orange-600 dark:text-orange-400" />,
          actionLabel: 'Pistolear Bulto'
        };
      default:
        return {
          title: activeSheetTitle || activeView,
          icon: <Database className="w-4 h-4 text-blue-600" />,
          actionLabel: 'Nuevo Registro'
        };
    }
  };

  const viewMeta = getViewMeta();

  const handleExportCurrentExcel = () => {
    setIsToolsOpen(false);
    const exportHeaders = visibleHeaders.length > 0 ? visibleHeaders : headers;
    exportToExcel(
      `${activeView || 'inventario'}_${new Date().toISOString().split('T')[0]}`,
      exportHeaders,
      filteredItems,
      activeSheetTitle || 'Inventario',
      undefined,
      { products, policies, events: [] },
      columnLabelsMap
    );
  };

  return (
    <header className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 z-40 sticky top-0 shrink-0 shadow-2xs transition-all">
      {/* ROW 1: Brand / Module Title, Protagonist Search & Unified Actions */}
      <div className="px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2 sm:gap-4">

        {/* LEFT: Mobile Navigation Trigger & Unboxed Module Identity */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="lg:hidden h-10 w-10 flex items-center justify-center bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl transition-all shrink-0 cursor-pointer active:scale-95"
            title="Abrir menú de navegación"
            aria-label="Abrir menú de navegación"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2.5">
            <div className="text-slate-600 dark:text-slate-300 shrink-0">
              {viewMeta.icon}
            </div>
            <h1 className="font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 tracking-tight whitespace-nowrap">
              {viewMeta.title}
            </h1>
          </div>
        </div>

        {/* CENTER (Desktop Large Only): Protagonist Integrated Search Bar */}
        <div className="hidden lg:flex flex-1 justify-center max-w-xl px-2 min-w-0">
          {(activeView !== 'schema' || searchableHeaders.length > 0) ? (
            <div className="relative w-full h-10 flex items-center bg-slate-100/90 dark:bg-slate-800/80 hover:bg-slate-200/70 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15 rounded-xl transition-all shadow-2xs min-w-0">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 ml-3 shrink-0" />

              <input
                key={`search-desk-${activeView}`}
                ref={searchInputRef}
                type="text"
                value={typedSearch}
                onChange={(e) => commitSearch(e.target.value)}
                placeholder={activeView === 'analytics' ? "Buscar métricas..." : `Buscar en ${searchableHeaders.length} columnas...`}
                className="w-full bg-transparent pl-2.5 pr-2 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none"
              />

              {!typedSearch && (
                <button
                  type="button"
                  onClick={() => modalsActions.setIsCommandPaletteOpen(true)}
                  className="hidden xl:inline-flex px-1.5 py-0.5 text-[9px] font-mono text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-md mr-2 shadow-2xs hover:border-blue-400 cursor-pointer whitespace-nowrap shrink-0"
                  title="Abrir Centro de Comandos (⌘K)"
                >
                  ⌘K
                </button>
              )}

              {typedSearch && (
                <button
                  onClick={clearSearch}
                  className="w-6 h-6 flex items-center justify-center mr-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 rounded-full transition-colors cursor-pointer shrink-0"
                  title="Limpiar búsqueda"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {hasActiveFilters && (
                <button
                  onClick={clearAllFilters}
                  className="flex items-center gap-1 px-2 py-1 mr-1.5 text-[10px] font-bold text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-400 rounded-lg border border-red-200 dark:border-red-900/50 transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-95"
                  title="Limpiar todos los filtros"
                >
                  <FilterX className="w-3 h-3" />
                  <span>Limpiar</span>
                </button>
              )}

              <button
                onClick={() => setIsScannerOpen(true)}
                className="w-8 h-8 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-white dark:hover:bg-slate-700 rounded-lg transition-all mr-1 shrink-0 cursor-pointer active:scale-95"
                title="Escanear con cámara"
              >
                <Scan className="w-4 h-4" />
              </button>
            </div>
          ) : null}
        </div>

        {/* RIGHT: Primary Action, Grouped Tools Menu, Sync & Theme */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">

          {/* PRIMARY ACTION (+ Nuevo Registro) */}
          {activeView !== 'schema' && activeView !== 'analytics' && handleOpenModal && (
            <button
              disabled={!activeSheet || isModalOpen}
              onClick={() => handleOpenModal()}
              className="app-button bg-blue-600 text-white hover:bg-blue-700 shadow-blue-500/20 flex items-center gap-1.5 px-3 sm:px-4 whitespace-nowrap shrink-0"
              title={`Crear ${viewMeta.actionLabel}`}
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span className="hidden sm:inline">{viewMeta.actionLabel}</span>
            </button>
          )}

          {/* GROUPED TOOLS MENU (Alternativa 3: Consolidates secondary operational & admin actions) */}
          <div className="relative shrink-0" ref={toolsRef}>
            <button
              type="button"
              onClick={() => setIsToolsOpen(prev => !prev)}
              aria-haspopup="menu"
              aria-expanded={isToolsOpen}
              aria-label="Abrir menú de herramientas"
              className={`h-10 px-2.5 sm:px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-2xs whitespace-nowrap shrink-0 ${
                isToolsOpen
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                  : 'bg-white dark:bg-slate-800 border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/80'
              }`}
              title="Herramientas operativas, reportes y sistema"
            >
              <Wrench className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">Herramientas</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 ${isToolsOpen ? 'rotate-180' : ''}`} />
            </button>

            {isToolsOpen && (
              <div
                role="menu"
                aria-label="Herramientas y utilidades"
                className="absolute right-0 mt-2 w-72 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-2 z-50 text-xs animate-in fade-in slide-in-from-top-2 duration-150"
              >
                {/* Grupo 1: Operación & Reportes */}
                <div className="px-2.5 py-1 text-[11px] font-bold text-slate-400 dark:text-slate-500 tracking-wide">
                  Operación y Reportes
                </div>
                <div className="space-y-0.5 mb-2">
                  {activeSheet && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsToolsOpen(false);
                        modalsActions.setIsBulkImportOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                    >
                      <Upload className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">Importar Excel / CSV</div>
                        <div className="text-[10px] text-slate-400 truncate">Carga masiva asistida a esta hoja</div>
                      </div>
                    </button>
                  )}

                  {filteredItems.length > 0 && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleExportCurrentExcel}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                    >
                      <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">Exportar Vista (.xlsx)</div>
                        <div className="text-[10px] text-slate-400 truncate tabular-nums">{filteredItems.length} registros filtrados</div>
                      </div>
                    </button>
                  )}

                  {canCount && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsToolsOpen(false);
                        onOpenStockCount();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                    >
                      <Barcode className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">Conteo Físico / Cuadratura</div>
                        <div className="text-[10px] text-slate-400 truncate">Terminal de inventario y auditoría</div>
                      </div>
                    </button>
                  )}

                  {(canExpire || drainageReportItems.length > 0) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsToolsOpen(false);
                        modalsActions.setIsPmReportOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                    >
                      <Flame className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">Reporte PM / Drenaje</div>
                        <div className="text-[10px] text-slate-400 truncate tabular-nums">{drainageReportItems.length} ítems críticos</div>
                      </div>
                    </button>
                  )}

                  {(activeView === 'main' || activeView === 'events' || canExpire || canLogEvents) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsToolsOpen(false);
                        dashboard.setIsShiftMissionsOpen?.(!dashboard.isShiftMissionsOpen);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                    >
                      <ListTodo className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">
                          {dashboard.isShiftMissionsOpen ? 'Ocultar Misiones del Turno' : 'Mostrar Misiones del Turno'}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">Prioridades y checklist diario</div>
                      </div>
                    </button>
                  )}
                </div>

                {/* Grupo 2: Tabla & Automatización */}
                <div className="h-px bg-slate-100 dark:bg-slate-800 my-1.5" />
                <div className="px-2.5 py-1 text-[11px] font-bold text-slate-400 dark:text-slate-500 tracking-wide">
                  Vista y Automatización
                </div>
                <div className="space-y-0.5 mb-2">
                  {activeView !== 'schema' && activeView !== 'analytics' && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsToolsOpen(false);
                        onOpenViewConfig();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                    >
                      <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">Personalizar Columnas y Vista</div>
                        <div className="text-[10px] text-slate-400 truncate">Columnas, densidad, orden y agrupación</div>
                      </div>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsToolsOpen(false);
                      dashboard.setIsInlineEditMode?.(!dashboard.isInlineEditMode);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                  >
                    <Pencil className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">
                        {dashboard.isInlineEditMode ? 'Desactivar Edición Rápida' : 'Edición Rápida en Tabla'}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">Editar celdas directo en filas</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsToolsOpen(false);
                      modalsActions.setIsFormatRulesModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                  >
                    <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">Reglas de Formato</div>
                      <div className="text-[10px] text-slate-400 truncate">Resaltado condicional visual</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsToolsOpen(false);
                      modalsActions.setIsAutomationModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                  >
                    <Sliders className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">Bots y Automatización</div>
                      <div className="text-[10px] text-slate-400 truncate">Reglas automáticas de eventos</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsToolsOpen(false);
                      dashboard.setActiveView?.('schema');
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                  >
                    <TableProperties className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">Editor de Esquema</div>
                      <div className="text-[10px] text-slate-400 truncate">Columnas virtuales, fórmulas y tipos</div>
                    </div>
                  </button>
                </div>

                {/* Grupo 3: Sistema & Conexión */}
                <div className="h-px bg-slate-100 dark:bg-slate-800 my-1.5" />
                <div className="px-2.5 py-1 text-[11px] font-bold text-slate-400 dark:text-slate-500 tracking-wide">
                  Sistema y Conexión
                </div>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsToolsOpen(false);
                      modalsActions.setIsScriptModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                  >
                    <Code2 className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">Google Apps Script</div>
                      <div className="text-[10px] text-slate-400 truncate">Código de backend y sincronización</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsToolsOpen(false);
                      modalsActions.setIsConfigOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                  >
                    <Settings className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">Configuración Global</div>
                      <div className="text-[10px] text-slate-400 truncate">Hojas, aliases, espejo y entorno</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsToolsOpen(false);
                      modalsActions.setIsCommandPaletteOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                  >
                    <span className="flex items-center gap-2.5">
                      <Command className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span className="font-semibold">Centro de Comandos</span>
                    </span>
                    <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-500">
                      ⌘K
                    </kbd>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Theme Selector */}
          <div className="hidden sm:flex items-center shrink-0">
            <ThemeSelector />
          </div>

          {/* Unified Sync & Refresh Action */}
          <button
            onClick={() => {
              if (offlineQueue.length > 0 || failedCount > 0 || isOffline) {
                onOpenSyncAudit?.();
              } else {
                fetchData(sheetConfig, activeView, true);
              }
            }}
            className={`relative flex items-center gap-1.5 h-10 px-3 rounded-xl border transition-all cursor-pointer active:scale-95 shadow-2xs whitespace-nowrap shrink-0 ${
              isSyncing
                ? 'bg-blue-50/70 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-600'
                : failedCount > 0
                ? 'bg-rose-50/80 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                : isOffline || offlineQueue.length > 0
                ? 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                : 'bg-white dark:bg-slate-800 border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/80'
            }`}
            title={
              isSyncing ? "Sincronizando..." :
              failedCount > 0 ? `${failedCount} cambio(s) con error de sincronización (clic para revisar)` :
              isOffline ? "Modo Offline (clic para ver auditoría)" :
              offlineQueue.length > 0 ? `${offlineQueue.length} pendiente(s) (clic para ver auditoría)` :
              latencyMs !== null ? `Sincronizado (${latencyMs}ms). Clic para refrescar.` : "Sincronizado. Clic para refrescar."
            }
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncing || loading ? 'animate-spin text-blue-600' : ''}`} />

            {failedCount > 0 ? (
              <span className="font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-rose-600 text-white shrink-0">
                {failedCount}!
              </span>
            ) : offlineQueue.length > 0 ? (
              <span className="font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-600 text-white shrink-0">
                {offlineQueue.length}
              </span>
            ) : isOffline ? (
              <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            )}

            <span className="text-[11px] font-medium hidden xl:inline">
              {isSyncing ? 'Sincronizando' : failedCount > 0 ? 'Con errores' : isOffline ? 'Offline' : offlineQueue.length > 0 ? 'Pendiente' : 'Sincronizado'}
            </span>
          </button>

          {/* View Config Drawer Button (Mobile & Tablet) */}
          {activeView !== 'schema' && activeView !== 'analytics' && onOpenViewConfig && (
            <button
              onClick={onOpenViewConfig}
              className="md:hidden h-10 w-10 bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 rounded-xl shadow-2xs hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 transition-colors cursor-pointer shrink-0 active:scale-95"
              title="Filtros & Ajustes de Vista"
              aria-label="Filtros y Ajustes de Vista"
            >
              <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </button>
          )}
        </div>
      </div>

      {/* ROW 2 (Mobile & Tablet < 1024px): Dedicated Full-Width Search Input Bar */}
      {(activeView !== 'schema' || searchableHeaders.length > 0) && (
        <div className="lg:hidden px-3 sm:px-6 pb-2.5 pt-0.5 border-t border-slate-100 dark:border-slate-800/80">
          <div className="relative w-full h-10 flex items-center bg-slate-100/90 dark:bg-slate-800/80 focus-within:bg-white dark:focus-within:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15 rounded-xl transition-all shadow-2xs">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 ml-3 shrink-0" />

            <input
              key={`search-mob-${activeView}`}
              ref={searchInputRef}
              type="text"
              value={typedSearch}
              onChange={(e) => commitSearch(e.target.value)}
              placeholder={activeView === 'analytics' ? "Buscar y filtrar métricas..." : `Buscar en ${searchableHeaders.length} columnas...`}
              className="w-full bg-transparent pl-2.5 pr-2 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none"
            />

            {typedSearch && (
              <button
                onClick={clearSearch}
                className="w-6 h-6 flex items-center justify-center mr-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 rounded-full transition-colors cursor-pointer shrink-0"
                title="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {hasActiveFilters && (
              <button
                onClick={clearAllFilters}
                className="flex items-center gap-1 px-2 py-1 mr-1 text-[10px] font-bold text-red-600 bg-red-50 dark:bg-red-950/40 dark:text-red-400 rounded-lg border border-red-200 dark:border-red-900/50 shrink-0 cursor-pointer"
                title="Limpiar filtros"
              >
                <FilterX className="w-3 h-3" />
                <span>Limpiar</span>
              </button>
            )}

            {setIsMobilePistoleoOpen && canCount && (
              <button
                onClick={() => setIsMobilePistoleoOpen(true)}
                className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-extrabold text-white bg-gradient-to-r from-red-700 to-rose-700 rounded-lg shadow-xs mr-1 shrink-0 cursor-pointer active:scale-95"
                title="Terminal de Pistoleo Móvil"
              >
                <Barcode className="w-3 h-3 text-rose-200" />
                <span>Pistoleo</span>
              </button>
            )}
          </div>
        </div>
      )}
      {/* ROW 3: Actionable Offline / Sync Queue Strip (only shown when offline or pending/failed) */}
      {(isOffline || offlineQueue.length > 0 || failedCount > 0) && (
        <div
          role="status"
          className={`px-3 sm:px-6 py-1.5 border-t flex items-center justify-between gap-2 text-xs flex-wrap ${
            failedCount > 0
              ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200'
              : 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className={`w-2 h-2 rounded-full shrink-0 ${failedCount > 0 ? 'bg-rose-600' : 'bg-amber-500'}`} />
            <span className="font-semibold truncate">
              {isOffline
                ? `Sin conexión — ${offlineQueue.length} cambio(s) resguardado(s) en cola local`
                : failedCount > 0
                ? `${failedCount} cambio(s) fallaron al sincronizar (${offlineQueue.length} en cola)`
                : `${offlineQueue.length} cambio(s) pendiente(s) de sincronizar con Google Sheets`}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isOffline && failedCount > 0 && retryAllFailedMutations && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => void retryAllFailedMutations()}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                {isSyncing ? 'Reintentando...' : `Reintentar (${failedCount})`}
              </button>
            )}
            {!isOffline && failedCount === 0 && offlineQueue.length > 0 && syncQueue && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => void syncQueue()}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                {isSyncing ? 'Sincronizando...' : 'Sincronizar ahora'}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSyncAudit}
              className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-800 hover:bg-white dark:hover:bg-slate-700 border border-current/15 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Ver cola ({offlineQueue.length})
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
