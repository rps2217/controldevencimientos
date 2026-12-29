import React, { useMemo } from 'react';
import {
  Sliders, SlidersHorizontal, Filter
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
  } = useDashboardUI();
  const modalsActions = useModalsActions();
  const rightDrawer = useRightDrawer();

  const onOpenSliceManager = () => modalsActions.setIsSliceManagerOpen(true);
  const onOpenViewConfig = () => rightDrawer.setIsRightDrawerOpen(true);
  const slices = visibleTableSlices ?? currentTableSlices ?? [];
  const totalItemsCount = domainItemsCount ?? items.length ?? 0;
  const hasSlices = slices.length > 0 && activeView !== 'schema' && activeView !== 'analytics';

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

  return (
    <div className="bg-[var(--app-chrome)] border-b border-[var(--app-border)] shrink-0 px-3 sm:px-5 py-1 flex items-center justify-between gap-2.5 text-xs transition-colors">

      {/* LEFT ZONE: AppSheet Segmented Slices Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1 min-w-0 py-0.5">
        {hasSlices ? (
          <>
            {/* Tab: Todas */}
            <button
              type="button"
              onClick={() => onSelectSlice?.(null)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                !activeSliceId
                  ? 'bg-[#2a241c] text-[#fcfaf6] dark:bg-[#14171c] dark:text-[#eef1f6] border border-transparent dark:border-[var(--app-border-strong)] shadow-xs'
                  : 'text-[var(--app-ink)]/80 hover:bg-[var(--app-chrome-hover)]'
              }`}
            >
              <span>Todas</span>
              <span className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-md ${
                !activeSliceId
                  ? 'bg-white/20 text-white'
                  : 'bg-[var(--app-contrast-well)] text-[var(--app-ink)] border border-[var(--app-border)]'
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
                      : 'text-[var(--app-ink)]/85 hover:bg-[var(--app-chrome-hover)]'
                  }`}
                >
                  <SliceIcon iconName={slice.icon} className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[var(--app-ink-muted)]'}`} />
                  <span className="truncate max-w-[150px]">{slice.name}</span>
                  <span className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-md ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-[var(--app-contrast-well)] text-[var(--app-ink)] border border-[var(--app-border)]'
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
              className="flex min-h-[38px] min-w-[38px] items-center justify-center p-2 rounded-lg text-[var(--app-ink-muted)] hover:text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)] transition-colors shrink-0 cursor-pointer ml-0.5"
              title="Gestionar y personalizar Slices / Vistas"
              aria-label="Gestionar Slices"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </>
        ) : (
          <span className="text-[var(--app-ink-muted)] font-semibold px-2 text-xs whitespace-nowrap">
            {activeView === 'schema' ? 'Estructura de Datos' : activeView === 'analytics' ? 'Analítica' : activeView}
          </span>
        )}
      </div>

      {/* RIGHT ZONE: Progressive Filters & View Drawer */}
      <div className="flex items-center gap-1.5 shrink-0">
        {activeView !== 'schema' && activeView !== 'analytics' && (
          <button
            type="button"
            onClick={() => setAreFiltersVisible?.(!areFiltersVisible)}
            aria-expanded={areFiltersVisible}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all border shadow-2xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              areFiltersVisible || activeFiltersCount > 0
                ? 'bg-blue-50 dark:bg-blue-950/75 text-blue-700 dark:text-blue-200 border-blue-300 dark:border-blue-700'
                : 'text-[var(--app-ink)] bg-[var(--app-surface-elevated)] border-[var(--app-border-strong)] hover:bg-[var(--app-chrome-hover)]'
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

        {activeView !== 'schema' && activeView !== 'analytics' && (
          <button
            type="button"
            onClick={onOpenViewConfig}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[var(--app-ink)] bg-[var(--app-surface-elevated)] border border-[var(--app-border-strong)] hover:bg-[var(--app-chrome-hover)] transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Abrir Panel Lateral de Control, Densidad y Vistas"
            aria-label="Abrir Panel Lateral de Control, Densidad y Vistas"
          >
            <Sliders className="w-3.5 h-3.5 text-[var(--app-ink-muted)] shrink-0" />
            <span className="hidden sm:inline">Vistas & Ajustes</span>
          </button>
        )}
      </div>
    </div>
  );
};
