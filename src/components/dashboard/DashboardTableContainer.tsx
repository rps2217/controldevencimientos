import React from 'react';
import { InventoryTable } from '../InventoryTable';
import { InventoryMobileList } from '../InventoryMobileList';
import { TablePagination } from './TablePagination';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardFilter } from '../../context/DashboardFilterProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { RelationalOperationsStrip } from '../relational/RelationalOperationsStrip';
import { useIsMobile } from '../../hooks/useIsMobile';

export const DashboardTableContainer: React.FC = () => {
  const data = useDashboardData();
  const filter = useDashboardFilter();
  const ui = useDashboardUI();
  const isMobile = useIsMobile();

  const totalItemsCount = data.domainItemsCount ?? data.items?.length ?? 0;
  const groupedItems = ui.groupedItems ?? null;
  const groupByDirection = filter.groupByDirection ?? 'asc';
  const toggleGroupByDirection = filter.toggleGroupByDirection;

  const filteredItems = data.filteredItems ?? [];
  const groupByColumn = filter.groupByColumn;
  const expandAllGroups = ui.expandAllGroups;
  const collapseAllGroups = ui.collapseAllGroups;

  const isWorkerProcessing = ui.isWorkerProcessing ?? false;
  // Hojas que no corresponden a un módulo canónico (metadata − VIEW_KEYS). Sin este
  // selector, una hoja no canónica no tenía forma de abrirse desde la interfaz.
  const otherSheets = ui.otherSheets ?? [];
  const activeView = ui.activeView;
  const setActiveView = ui.setActiveView;

  return (
    <div className="h-full flex flex-col bg-[var(--app-table-bg)] overflow-hidden min-h-0 relative">
      {/* Subtle top worker processing indicator */}
      {isWorkerProcessing && (
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-blue-500/20 overflow-hidden z-30">
          <div className="h-full bg-blue-600 dark:bg-blue-400 w-full transition-opacity" />
        </div>
      )}

      {otherSheets.length > 0 && (
        <div className="flex items-center gap-1.5 px-3 sm:px-5 py-1 border-b border-[var(--app-border)] bg-[var(--app-chrome)] overflow-x-auto no-scrollbar shrink-0">
          <span className="text-[11px] font-medium text-[var(--app-ink-muted)] shrink-0 mr-0.5 whitespace-nowrap">
            Hojas:
          </span>
          {otherSheets.map((title) => (
            <button
              key={title}
              type="button"
              onClick={() => setActiveView?.(title)}
              title={title}
              className={`touch-compact shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeView === title
                  ? 'bg-[#2a241c] text-[#fcfaf6] dark:bg-[#14171c] dark:text-[#eef1f6] border border-transparent dark:border-[var(--app-border)]'
                  : 'text-[var(--app-ink)]/80 hover:bg-[var(--app-chrome-hover)]'
              }`}
            >
              {title}
            </button>
          ))}
        </div>
      )}

      <RelationalOperationsStrip />

      {isMobile ? (
        <div className="flex-1 min-h-0">
          <InventoryMobileList />
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 flex-col">
          <InventoryTable />
        </div>
      )}

      {/* Minimalist Footer Bar */}
      <div className="px-3 sm:px-5 py-1.5 bg-[var(--app-chrome)] border-t border-[var(--app-border-strong)] text-xs text-[var(--app-ink-muted)] flex flex-col sm:flex-row justify-between items-center gap-2 shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap justify-between sm:justify-start w-full sm:w-auto">
          <span className="text-[11px] font-medium tabular-nums">
            {filteredItems.length === totalItemsCount ? (
              <span><strong className="text-[var(--app-ink)] font-semibold">{totalItemsCount}</strong> registros</span>
            ) : (
              <span>Mostrando <strong className="text-[var(--app-ink)] font-semibold">{filteredItems.length}</strong> de <strong className="text-[var(--app-ink)] font-semibold">{totalItemsCount}</strong></span>
            )}
          </span>

          {groupByColumn && groupByColumn !== 'none' && groupedItems && (
            <div className="flex items-center gap-1.5 sm:gap-2 border-l border-[var(--app-border-strong)] pl-2 sm:pl-2.5 overflow-x-auto no-scrollbar max-w-full text-[11px]">
              <span className="font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1 whitespace-nowrap">
                {groupedItems.length} grupos ({groupByColumn})
              </span>
              {toggleGroupByDirection && (
                <button
                  onClick={toggleGroupByDirection}
                  className="bg-[var(--app-surface-elevated)] border border-[var(--app-border)] hover:bg-[var(--app-table-hover)] text-[var(--app-ink)] font-bold px-1.5 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap text-[10px]"
                  title={`Orden: ${groupByDirection === 'desc' ? 'Descendente' : 'Ascendente'}`}
                >
                  {groupByDirection === 'desc' ? 'Z-A' : 'A-Z'}
                </button>
              )}
              {expandAllGroups && (
                <button
                  onClick={expandAllGroups}
                  className="text-[var(--app-ink-muted)] hover:text-blue-600 dark:hover:text-blue-400 font-medium cursor-pointer whitespace-nowrap text-[10px]"
                >
                  Expandir
                </button>
              )}
              <span className="text-[var(--app-border-strong)]">·</span>
              {collapseAllGroups && (
                <button
                  onClick={collapseAllGroups}
                  className="text-[var(--app-ink-muted)] hover:text-blue-600 dark:hover:text-blue-400 font-medium cursor-pointer whitespace-nowrap text-[10px]"
                >
                  Contraer
                </button>
              )}
            </div>
          )}
        </div>
        
        <div className="flex items-center gap-3 shrink-0">
          <TablePagination />
          {(ui.selectedRowIds?.length ?? 0) === 0 && (
            <div className="hidden shrink-0 items-center gap-2 whitespace-nowrap text-[11px] text-[var(--app-ink-muted)] xl:flex">
              <span>Clic en una fila para ver el detalle</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
