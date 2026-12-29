import React, { useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardFilter } from '../../context/DashboardFilterProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';

/**
 * Paginador reutilizable de la tabla: la página vive en el contexto del
 * dashboard y alimenta tanto la tabla virtualizada como la lista móvil.
 */
export const TablePagination: React.FC = () => {
  const data = useDashboardData();
  const filter = useDashboardFilter();
  const ui = useDashboardUI();
  const currentPage = ui.currentPage ?? 1;
  const pageSize = ui.pageSize ?? 100;
  const setCurrentPage = ui.setCurrentPage;
  const total = data.filteredItems?.length ?? 0;
  const totalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(total / pageSize));
  // Con agrupación activa la tabla muestra todas las filas (no se pagina para no
  // partir un grupo entre páginas): el paginador no tendría efecto.
  const isGrouped = (filter.groupByColumn ?? 'none') !== 'none';

  // Si los filtros reducen el total, una página fuera de rango dejaría la vista vacía.
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage?.(totalPages);
  }, [currentPage, totalPages, setCurrentPage]);

  if (!setCurrentPage || totalPages <= 1 || isGrouped) return null;

  const go = (page: number) => setCurrentPage(Math.min(Math.max(1, page), totalPages));

  return (
    // Solo en móvil: la tabla de escritorio virtualiza todas las filas y no pagina.
    <div className="flex items-center gap-1.5 shrink-0 md:hidden" role="group" aria-label="Paginación de la tabla">
      <button
        type="button"
        onClick={() => go(currentPage - 1)}
        disabled={currentPage <= 1}
        aria-label="Página anterior"
        title="Página anterior"
        className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface-elevated)] text-[var(--app-ink)] transition-colors hover:bg-[var(--app-chrome-hover)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="whitespace-nowrap text-[11px] font-semibold text-[var(--app-ink-muted)]">
        Página {currentPage} de {totalPages}
      </span>
      <button
        type="button"
        onClick={() => go(currentPage + 1)}
        disabled={currentPage >= totalPages}
        aria-label="Página siguiente"
        title="Página siguiente"
        className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface-elevated)] text-[var(--app-ink)] transition-colors hover:bg-[var(--app-chrome-hover)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
};
