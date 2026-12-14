import React from 'react';
import { CalendarClock, X, Sliders, Layers, Building2 } from 'lucide-react';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardFilter } from '../../context/DashboardFilterProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { useModalsActions } from '../../context/ModalsContext';
import { buildProviderNameMap, resolveProviderDisplay } from '../../utils/providerNameMap';

const horizonLabel = (offset: number) =>
  offset === 0 ? 'Este mes' : '+' + offset + ' mes' + (offset > 1 ? 'es' : '');
const horizonTitle = (offset: number) =>
  offset === 0 ? 'Productos que vencen en el mes en curso' : offset === 1 ? 'Productos que vencen el próximo mes' : 'Productos con vencimiento en +' + offset + ' meses';

/**
 * Barra de filtros ortogonales (no duplicados por Slices):
 * - Horizonte Mensual de vencimiento (`dynamicMonthFilter`)
 * - Estado de Bodega / FRC (`frcBodFilter`)
 * - Filtros rápidos contextuales (`quickChips`)
 * - Resumen y limpieza rápida de filtros activos de columna / slice
 */
export const DashboardFilterPanels: React.FC = () => {
  const { tableCapabilities: caps, activeSheet, products } = useDashboardData();
  const {
    quickChips = [],
    activeQuickChip = null,
    setActiveQuickChip = () => {},
    handleFilterToggle = (prev: any[], _val: any, _isMulti?: boolean) => prev,
    dynamicMonthFilter = [],
    setDynamicMonthFilter,
    dynamicMonthRange = null,
    setDynamicMonthRange,
    frcBodValues = [],
    frcBodCounts = {},
    frcBodFilter = [],
    setFrcBodFilter,
    columnFilters = {},
    activeSlice = null,
    pmRadarFilter = [],
    eventFilter = [],
    eventResolutionFilter = [],
    clearAllFilters,
  } = useDashboardFilter();
  const { areFiltersVisible = false, activeView, filterBarConfig } = useDashboardUI();
  const modalsActions = useModalsActions();

  const canExpire = caps?.has('vencimiento') ?? false;

  const providerNameMap = React.useMemo(
    () => buildProviderNameMap(products),
    [products],
  );

  // Horizonte configurable en el Administrador de Vistas (pestaña Filtros rápidos)
  const configuredOffsets = filterBarConfig?.horizonOffsets;
  const horizonOptions = (configuredOffsets && configuredOffsets.length > 0
    ? [...configuredOffsets].sort((a, b) => a - b)
    : [0, 1, 2, 3]
  ).map((offset) => ({ offset, label: horizonLabel(offset), title: horizonTitle(offset) }));
  const canLogEvents = caps?.has('incidencia') ?? false;

  if (!areFiltersVisible) return null;

  const columnFilterEntries = Object.entries(columnFilters).filter(([, vals]) => vals && vals.length > 0);
  const hasOrthogonalOrExtraFilters =
    dynamicMonthFilter.length > 0 ||
    dynamicMonthRange !== null ||
    frcBodFilter.length > 0 ||
    Boolean(activeQuickChip) ||
    columnFilterEntries.length > 0 ||
    pmRadarFilter.length > 0 ||
    eventFilter.length > 0 ||
    eventResolutionFilter.length > 0;

  return (
    <div className="flex shrink-0 items-center justify-between gap-2.5 overflow-x-auto border-b border-slate-200 bg-white px-3 py-1.5 text-xs shadow-[0_1px_2px_rgba(15,23,42,0.05)] backdrop-blur-xs transition-all no-scrollbar dark:border-slate-800 dark:bg-slate-900/95 dark:shadow-none sm:px-6">

      {/* ORTHOGONAL EXPIRY HORIZON FILTER */}
      {canExpire && activeSheet && setDynamicMonthFilter && (
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1 shrink-0 mr-0.5 whitespace-nowrap">
            <CalendarClock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span className="hidden sm:inline">Horizonte</span>
          </span>

          {horizonOptions.map(opt => {
            const active = dynamicMonthFilter.includes(opt.offset);
            return (
              <button
                key={opt.offset}
                type="button"
                onClick={(e) => {
                  setDynamicMonthRange?.(null);
                  setDynamicMonthFilter((prev: number[]) =>
                    handleFilterToggle(prev, opt.offset, e.ctrlKey || e.metaKey)
                  );
                }}
                title={`${opt.title} (Ctrl/Cmd+clic para acumular meses)`}
                className={`px-3 py-2 rounded-lg text-sm font-semibold transition-all shrink-0 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                }`}
              >
                {opt.label}
              </button>
            );
          })}

          {(dynamicMonthFilter.length > 0 || dynamicMonthRange !== null) && (
            <button
              type="button"
              onClick={() => {
                setDynamicMonthFilter([]);
                setDynamicMonthRange?.(null);
              }}
              className="text-xs text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 px-1.5 py-1 rounded-lg transition-colors shrink-0 cursor-pointer"
              title="Limpiar horizonte mensual"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* ORTHOGONAL INCIDENCE WAREHOUSE / FRC_BOD FILTER */}
      {canLogEvents && activeSheet && frcBodValues.length > 0 && setFrcBodFilter && (
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1 shrink-0 mr-0.5 whitespace-nowrap">
            <Building2 className="w-3.5 h-3.5 text-indigo-500" />
            <span className="hidden sm:inline">Bodega FRC</span>
          </span>
          {frcBodValues.slice(0, 6).map((val) => {
            const active = frcBodFilter.includes(val);
            const count = frcBodCounts[val] ?? 0;
            return (
              <button
                key={val}
                type="button"
                onClick={(e) => setFrcBodFilter((prev: string[]) => handleFilterToggle(prev, val, e.ctrlKey || e.metaKey))}
                className={`px-3 py-2 rounded-lg text-sm font-semibold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                }`}
              >
                <span className="truncate max-w-[110px]">{val}</span>
                <span className="font-mono tabular-nums text-[10px] opacity-80">({count})</span>
              </button>
            );
          })}
        </div>
      )}

      {/* QUICK CONTEXT CHIPS (Provider / Responsible / Origin) */}
      {quickChips.length > 0 && activeView !== 'schema' && activeView !== 'analytics' && (
        <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-slate-200 dark:border-slate-800">
          <span className="text-[11px] font-semibold text-slate-400 hidden lg:inline whitespace-nowrap">
            {canExpire ? 'Proveedor' : 'Rápidos'}
          </span>
          {quickChips.map((chip: string, idx: number) => (
            <button
              type="button"
              key={idx}
              onClick={() => setActiveQuickChip(activeQuickChip === chip ? null : chip)}
              className={`text-sm px-3 py-2 rounded-lg font-semibold transition-colors shrink-0 cursor-pointer whitespace-nowrap max-w-[160px] truncate ${
                activeQuickChip === chip
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
              title={resolveProviderDisplay(chip, providerNameMap) !== chip ? resolveProviderDisplay(chip, providerNameMap) + ' (RUT ' + chip + ')' : chip}
            >
              {resolveProviderDisplay(chip, providerNameMap)}
            </button>
          ))}
        </div>
      )}

      {/* ACTIVE COLUMN / SLICE FILTERS SUMMARY & RESET */}
      <div className="flex items-center gap-1.5 ml-auto shrink-0">
        {columnFilterEntries.length > 0 && (
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap flex items-center gap-1">
            <Sliders className="w-3 h-3 text-blue-500" />
            <span className="font-mono tabular-nums">{columnFilterEntries.length}</span> col. filtradas
          </span>
        )}

        {activeSlice && (
          <span className="text-[11px] font-medium text-blue-700 dark:text-blue-300 whitespace-nowrap flex items-center gap-1">
            <Layers className="w-3 h-3" />
            <span className="truncate max-w-[120px]">{activeSlice.name}</span>
          </span>
        )}

        {hasOrthogonalOrExtraFilters && clearAllFilters && (
          <button
            type="button"
            onClick={clearAllFilters}
            className="text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold px-2 py-1 rounded-lg transition-colors flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
            title="Restablecer todos los filtros activos"
          >
            <X className="w-3.5 h-3.5" />
            <span>Limpiar todo</span>
          </button>
        )}

        {!hasOrthogonalOrExtraFilters && (
          <button
            type="button"
            onClick={() => modalsActions.setIsSliceManagerOpen(true)}
            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            Personalizar Slices
          </button>
        )}
      </div>

    </div>
  );
};
