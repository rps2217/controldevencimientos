import React, { useMemo } from 'react';
import {
  Sliders, SlidersHorizontal, Pencil, Filter, ListTodo
} from 'lucide-react';
import { SliceIcon } from '../slices/SliceIcon';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardFilter } from '../../context/DashboardFilterProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { useModalsActions } from '../../context/ModalsContext';
import { useRightDrawer } from '../../context/RightDrawerContext';
import { TableSlice } from '../../types';

export const DashboardPageHeader: React.FC = () => {
  const {
    items = [],
    domainItemsCount,
    tableCapabilities: caps,
    pmMetrics,
    eventResolutionMetrics,
  } = useDashboardData();
  const {
    visibleTableSlices,
    currentTableSlices,
    activeSliceId = null,
    handleSelectSlice: onSelectSlice = () => {},
    sliceCounts = {},
    pmRadarFilter,
    eventFilter,
    eventResolutionFilter,
    frcBodFilter,
    dynamicMonthFilter,
    dynamicMonthRange,
    activeQuickChip,
    columnFilters,
  } = useDashboardFilter();
  const {
    activeView,
    areFiltersVisible = false,
    setAreFiltersVisible,
    isShiftMissionsOpen = false,
    setIsShiftMissionsOpen,
    isInlineEditMode = false,
    setIsInlineEditMode,
  } = useDashboardUI();
  const modalsActions = useModalsActions();
  const rightDrawer = useRightDrawer();

  const onOpenSliceManager = () => modalsActions.setIsSliceManagerOpen(true);
  const onOpenViewConfig = () => rightDrawer.setIsRightDrawerOpen(true);
  const slices = visibleTableSlices ?? currentTableSlices ?? [];
  const totalItemsCount = domainItemsCount ?? items.length ?? 0;
  const hasSlices = slices.length > 0 && activeView !== 'schema' && activeView !== 'analytics';

  const showShiftButton =
    activeView === 'main' ||
    activeView === 'events' ||
    Boolean(caps?.has('vencimiento')) ||
    Boolean(caps?.has('incidencia'));

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if ((pmRadarFilter?.length ?? 0) > 0) count += pmRadarFilter!.length;
    if ((eventFilter?.length ?? 0) > 0) count += eventFilter!.length;
    if ((eventResolutionFilter?.length ?? 0) > 0) count += eventResolutionFilter!.length;
    if ((frcBodFilter?.length ?? 0) > 0) count += frcBodFilter!.length;
    if ((dynamicMonthFilter?.length ?? 0) > 0) count += dynamicMonthFilter!.length;
    if (dynamicMonthRange) count += 1;
    if (activeQuickChip) count += 1;
    if (columnFilters) {
      Object.values(columnFilters).forEach(vals => {
        if (vals && vals.length > 0) count += vals.length;
      });
    }
    return count;
  }, [
    pmRadarFilter,
    eventFilter,
    eventResolutionFilter,
    frcBodFilter,
    dynamicMonthFilter,
    dynamicMonthRange,
    activeQuickChip,
    columnFilters
  ]);

  const shiftAlertCount = useMemo(() => {
    let alerts = 0;
    if (caps?.has('vencimiento') || activeView === 'main') {
      alerts += (pmMetrics?.retireNow ?? 0) + (pmMetrics?.drainage ?? 0);
    }
    if (caps?.has('incidencia') || activeView === 'events') {
      alerts += eventResolutionMetrics?.pending ?? 0;
    }
    return alerts;
  }, [caps, activeView, pmMetrics, eventResolutionMetrics]);

  return (
    <div className="bg-slate-50/90 dark:bg-slate-900/90 backdrop-blur-xs border-b border-slate-200/80 dark:border-slate-800 shrink-0 px-3 sm:px-6 py-1.5 flex items-center justify-between gap-3 text-xs transition-colors">

      {/* LEFT ZONE: AppSheet Segmented Slices Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1 min-w-0 py-0.5">
        {hasSlices ? (
          <>
            {/* Tab: Todas */}
            <button
              type="button"
              onClick={() => onSelectSlice?.(null)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                !activeSliceId
                  ? 'bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <span>Todas</span>
              <span className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-md ${
                !activeSliceId
                  ? 'bg-white/20 dark:bg-slate-900/20 text-white dark:text-slate-900'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}>
                {totalItemsCount}
              </span>
            </button>

            {/* Slices Tabs */}
            {slices.map((slice: TableSlice) => {
              const isActive = activeSliceId === slice.id;
              const count = sliceCounts[slice.id] ?? 0;
              return (
                <button
                  type="button"
                  key={slice.id}
                  onClick={() => onSelectSlice?.(isActive ? null : slice)}
                  title={slice.description || slice.name}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <SliceIcon iconName={slice.icon} className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-slate-500 dark:text-slate-400'}`} />
                  <span className="truncate max-w-[150px]">{slice.name}</span>
                  <span className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-md ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}>
                    {count}
                  </span>
                </button>
              );
            })}

            {/* Manage Slices Button */}
            <button
              type="button"
              onClick={onOpenSliceManager}
              className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer ml-0.5"
              title="Gestionar y personalizar Slices / Vistas"
              aria-label="Gestionar Slices"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <span className="text-slate-500 dark:text-slate-400 font-semibold px-2 text-xs whitespace-nowrap">
            {activeView === 'schema' ? 'Estructura de Datos' : activeView === 'analytics' ? 'Analítica' : activeView}
          </span>
        )}
      </div>

      {/* RIGHT ZONE: Progressive Filters, Turno, Inline Edit & View Drawer */}
      <div className="flex items-center gap-1.5 shrink-0">
        {activeView !== 'schema' && activeView !== 'analytics' && (
          <button
            type="button"
            onClick={() => setAreFiltersVisible?.(!areFiltersVisible)}
            aria-expanded={areFiltersVisible}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all border shadow-2xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              areFiltersVisible || activeFiltersCount > 0
                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700'
                : 'text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80'
            }`}
            title={areFiltersVisible ? "Ocultar barra de filtros rápidos" : "Mostrar filtros rápidos y radar"}
          >
            <Filter className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Filtros</span>
            {activeFiltersCount > 0 && (
              <span className="font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-blue-600 text-white">
                {activeFiltersCount}
              </span>
            )}
          </button>
        )}

        {showShiftButton && setIsShiftMissionsOpen && (
          <button
            type="button"
            onClick={() => setIsShiftMissionsOpen(!isShiftMissionsOpen)}
            aria-expanded={isShiftMissionsOpen}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all border shadow-2xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              isShiftMissionsOpen
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                : 'text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80'
            }`}
            title={isShiftMissionsOpen ? "Ocultar misiones del turno" : "Ver misiones y checklist del turno"}
          >
            <ListTodo className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Turno</span>
            {shiftAlertCount > 0 && (
              <span className={`font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                isShiftMissionsOpen
                  ? 'bg-white/20 text-white dark:bg-slate-900/20 dark:text-slate-900'
                  : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
              }`}>
                {shiftAlertCount}
              </span>
            )}
          </button>
        )}

        {activeView !== 'schema' && activeView !== 'analytics' && (
          <button
            type="button"
            onClick={() => setIsInlineEditMode?.(!isInlineEditMode)}
            aria-pressed={isInlineEditMode}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all border shadow-2xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              isInlineEditMode
                ? 'bg-emerald-600 text-white border-emerald-700'
                : 'text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80'
            }`}
            title="Alternar modo de edición rápida en tabla"
          >
            <Pencil className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Edición</span>
          </button>
        )}

        {activeView !== 'schema' && activeView !== 'analytics' && (
          <button
            type="button"
            onClick={onOpenViewConfig}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Abrir Panel Lateral de Control, Densidad y Vistas"
            aria-label="Abrir Panel Lateral de Control, Densidad y Vistas"
          >
            <Sliders className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            <span className="hidden sm:inline">Vistas & Ajustes</span>
          </button>
        )}
      </div>
    </div>
  );
};
