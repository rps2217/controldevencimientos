import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarClock, FileSpreadsheet, Database, Barcode, Menu } from 'lucide-react';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useModalsActions } from '../../context/ModalsContext';
import { isModuleEnabled } from '../../utils/modulesRegistry';

/**
 * Navegación inferior ergonómica para móvil y tablet (< lg).
 * Permite cambiar entre los módulos principales con el pulgar sin abrir
 * el menú hamburguesa superior. Se integra en el flujo flex (no overlay),
 * evitando solapamientos con la tabla o el pie de paginación.
 */
export const MobileBottomNav: React.FC = () => {
  const { activeView, setActiveView } = useDashboardUI();
  const { sheetConfig, tableCapabilities } = useDashboardData();
  const { setIsMobileMenuOpen } = useModalsActions();
  const navigate = useNavigate();
  const location = useLocation();

  const canCount = tableCapabilities?.has('conteo') ?? false;
  const enabledModules = sheetConfig?.enabledModules ?? {};

  const primaryItems = [
    { view: 'main', label: 'Venc.', fullLabel: 'Vencimientos', icon: CalendarClock },
    ...(canCount && isModuleEnabled('conteo', enabledModules)
      ? [{ view: 'conteo', label: 'Conteo', fullLabel: 'Conteo', icon: Barcode }]
      : []),
    ...(isModuleEnabled('events', enabledModules)
      ? [{ view: 'events', label: 'Eventos', fullLabel: 'Incidencias FRC', icon: FileSpreadsheet }]
      : []),
    ...(isModuleEnabled('products', enabledModules)
      ? [{ view: 'products', label: 'Catálogo', fullLabel: 'Catálogo', icon: Database }]
      : []),
  ].slice(0, 4);

  const handleNav = (view: string) => {
    navigate('/');
    setActiveView(view);
  };

  return (
    <nav
      aria-label="Navegación rápida móvil"
      className="lg:hidden shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div
        className="grid h-14 items-center px-1"
        style={{ gridTemplateColumns: `repeat(${primaryItems.length + 1}, minmax(0, 1fr))` }}
      >
        {primaryItems.map(({ view, label, fullLabel, icon: Icon }) => {
          const isActive = activeView === view && location.pathname === '/';
          return (
            <button
              key={view}
              type="button"
              onClick={() => handleNav(view)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={fullLabel}
              className={`touch-compact relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-lg transition-colors cursor-pointer ${
                isActive
                  ? 'text-blue-600 dark:text-blue-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {isActive && (
                <span className="absolute top-0.5 h-0.5 w-6 rounded-full bg-blue-600 dark:bg-blue-400" />
              )}
              <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={isActive ? 2.25 : 1.75} />
              <span className="text-[10px] leading-none tracking-tight whitespace-nowrap truncate max-w-full px-0.5">
                {label}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(true)}
          aria-label="Más módulos y opciones"
          className="touch-compact flex h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
        >
          <Menu className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
          <span className="text-[10px] leading-none tracking-tight whitespace-nowrap">Más</span>
        </button>
      </div>
    </nav>
  );
};
