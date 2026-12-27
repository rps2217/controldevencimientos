import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Menu, Search, X, FilterX, Scan, RefreshCw, Sliders, Database, CalendarClock, FileText, Plus, PieChart, Calendar, Truck, Wrench, ChevronDown, Upload, Download, Flame, TableProperties, Code2, Settings, Command, ExternalLink } from 'lucide-react';
import { ThemeSelector } from './ThemeSelector';
import { useDashboard } from '../../context/DashboardContext';
import { useModalsActions } from '../../context/ModalsContext';
import { useRightDrawer } from '../../context/RightDrawerContext';
import { useDebouncedSearch } from '../../hooks/useDebouncedSearch';
import { exportToExcel } from '../../utils/exportUtils';
import { parseGs1Barcode, formatGs1Summary } from '../../utils/gs1Parser';

export const INCIDENCIAS_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbyl4GhcNwT_gjVlplf54qgysIdcchRovGkCO4oeCG-BivOrCSzZFASud_qqmpdInmjy/exec';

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
  const gs1SearchInfo = useMemo(() => {
    const trimmed = typedSearch.trim();
    if (trimmed.length <= 8) return null;
    const parsed = parseGs1Barcode(trimmed);
    return parsed.isGs1 ? parsed : null;
  }, [typedSearch]);
  const hasActiveFilters = dashboard.hasActiveFilters ?? false;
  const clearAllFilters = dashboard.clearAllFilters ?? (() => {});
  const setIsScannerOpen = modalsActions.setIsScannerOpen;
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
  const canExpire = dashboard.tableCapabilities?.has('vencimiento') ?? false;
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
          icon: <CalendarClock className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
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
          icon: <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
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
    <header className="sticky top-0 z-40 shrink-0 border-b border-slate-200 bg-white transition-all dark:border-slate-800 dark:bg-slate-900">
      {/* ROW 1: Brand / Module Title, Protagonist Search & Unified Actions */}
      <div className="px-3 sm:px-5 h-13 flex items-center justify-between gap-2 sm:gap-4">

        {/* LEFT: Mobile Navigation Trigger & Unboxed Module Identity */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 min-w-0">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            className="lg:hidden h-9 w-9 flex items-center justify-center bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg transition-colors shrink-0 cursor-pointer active:scale-95 touch-compact"
            title="Abrir menú de navegación"
            aria-label="Abrir menú de navegación"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <div className="text-slate-600 dark:text-slate-300 shrink-0">
              {viewMeta.icon}
            </div>
            <h1 className="font-bold text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 tracking-tight whitespace-nowrap truncate">
              {viewMeta.title}
            </h1>
          </div>
        </div>

        {/* CENTER (Desktop Large Only): Protagonist Integrated Search Bar */}
        <div className="hidden lg:flex flex-1 justify-center max-w-xl px-2 min-w-0">
          {(activeView !== 'schema' || searchableHeaders.length > 0) ? (
            <div className="relative flex h-10 w-full min-w-0 items-center rounded-lg border border-slate-200 bg-slate-50/70 transition-all hover:border-slate-300 focus-within:bg-white focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:border-slate-600 dark:focus-within:bg-slate-900">
              <Search className="ml-3 h-4 w-4 shrink-0 text-slate-400 dark:text-slate-400" />

              <input
                key={`search-desk-${activeView}`}
                ref={searchInputRef}
                type="text"
                value={typedSearch}
                onChange={(e) => commitSearch(e.target.value)}
                placeholder={activeView === 'analytics' ? "Buscar métricas..." : `Buscar en ${searchableHeaders.length} columnas...`}
                className="w-full bg-transparent py-1.5 pl-2.5 pr-2 text-sm font-medium text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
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
                  type="button"
                  onClick={clearSearch}
                  className="touch-compact w-6 h-6 flex items-center justify-center mr-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer shrink-0"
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

          {/* INCIDENCIAS EXTERNAL SCRIPT LAUNCHER */}
          {activeView === 'events' && (
            <a
              href={INCIDENCIAS_APPS_SCRIPT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="app-button border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 flex items-center gap-1.5 px-3 sm:px-3.5 whitespace-nowrap shrink-0"
              title="Llamar al script de incidencias en Google Apps Script"
              aria-label="Ejecutar Script de Incidencias"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Ejecutar Script</span>
            </a>
          )}

          {/* GROUPED TOOLS MENU (Alternativa 3: Consolidates secondary operational & admin actions) */}
          <div className="relative shrink-0" ref={toolsRef}>
            <button
              type="button"
              onClick={() => setIsToolsOpen(prev => !prev)}
              aria-haspopup="menu"
              aria-expanded={isToolsOpen}
              aria-label="Abrir menú de herramientas"
              className={`h-9 sm:h-10 px-2.5 sm:px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0 touch-compact ${
                isToolsOpen
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/80'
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
                </div>

                {/* Grupo 2: Vista y Automatización */}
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
            className={`relative flex items-center gap-1.5 h-9 sm:h-10 px-2.5 sm:px-3 rounded-lg border transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0 touch-compact ${
              isSyncing
                ? 'bg-blue-50/70 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-600'
                : failedCount > 0
                ? 'bg-rose-50/80 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                : isOffline || offlineQueue.length > 0
                ? 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/80'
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
              <span className="font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white shrink-0">
                {failedCount}!
              </span>
            ) : offlineQueue.length > 0 ? (
              <span className="font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-600 text-white shrink-0">
                {offlineQueue.length}
              </span>
            ) : isOffline ? (
              <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
            ) : null}

            <span className="text-[11px] font-medium hidden xl:inline">
              {isSyncing ? 'Sincronizando' : failedCount > 0 ? 'Con errores' : isOffline ? 'Offline' : offlineQueue.length > 0 ? 'Pendiente' : 'Actualizar'}
            </span>
          </button>

        </div>
      </div>

      {/* ROW 2 (Mobile & Tablet < 1024px): Compact Full-Width Search Input Bar with Camera Scanner */}
      {(activeView !== 'schema' || searchableHeaders.length > 0) && (
        <div className="lg:hidden px-3 sm:px-5 pb-2 pt-0.5">
          <div className="relative flex h-10 w-full items-center rounded-lg border border-slate-200 bg-slate-50/70 transition-all focus-within:bg-white focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15 dark:border-slate-700 dark:bg-slate-800/70 dark:focus-within:bg-slate-900">
            <Search className="ml-3 h-4 w-4 shrink-0 text-slate-400" />

            <input
              key={`search-mob-${activeView}`}
              ref={searchInputRef}
              type="text"
              value={typedSearch}
              onChange={(e) => commitSearch(e.target.value)}
              placeholder={activeView === 'analytics' ? "Buscar métricas..." : `Buscar en ${searchableHeaders.length} columnas...`}
              className="w-full bg-transparent py-1.5 pl-2.5 pr-1.5 text-sm font-medium text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
            />

            {typedSearch && (
              <button
                type="button"
                onClick={clearSearch}
                className="touch-compact w-7 h-7 flex items-center justify-center mr-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer shrink-0"
                title="Limpiar búsqueda"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="touch-compact flex items-center gap-1 px-2 py-1 mr-1 text-[10px] font-bold text-red-600 bg-red-50 dark:bg-red-950/40 dark:text-red-400 rounded-md border border-red-200 dark:border-red-900/50 shrink-0 cursor-pointer"
                title="Limpiar filtros"
              >
                <FilterX className="w-3 h-3" />
                <span>Limpiar</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsScannerOpen(true)}
              className="touch-compact w-8 h-8 flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-white dark:hover:bg-slate-700 rounded-md transition-colors mr-1 shrink-0 cursor-pointer active:scale-95"
              title="Escanear con cámara"
              aria-label="Escanear código con cámara"
            >
              <Scan className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      {/* GS1 Detected Inline Strip (only visible when a GS1 DataMatrix / GS1-128 code is in the search box) */}
      {gs1SearchInfo && (
        <div
          role="status"
          className="px-3 sm:px-6 py-1.5 border-t border-blue-200/80 dark:border-blue-900/60 bg-blue-50/90 dark:bg-blue-950/40 flex items-center justify-between gap-2 text-xs flex-wrap"
        >
          <div className="flex items-center gap-2 min-w-0 text-blue-900 dark:text-blue-200">
            <Scan className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
            <span className="font-semibold truncate">
              GS1 detectado: {formatGs1Summary(gs1SearchInfo)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {(gs1SearchInfo.ean13Candidate || gs1SearchInfo.gtin14) && (
              <button
                type="button"
                onClick={() => commitSearch(gs1SearchInfo.ean13Candidate || gs1SearchInfo.gtin14 || '')}
                className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                Usar {gs1SearchInfo.ean13Candidate ? 'EAN' : 'GTIN'}
              </button>
            )}
            {gs1SearchInfo.lot && (
              <button
                type="button"
                onClick={() => commitSearch(gs1SearchInfo.lot || '')}
                className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-800 hover:bg-white dark:hover:bg-slate-700 border border-blue-300 dark:border-blue-800 text-blue-800 dark:text-blue-200 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                Buscar lote {gs1SearchInfo.lot}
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
