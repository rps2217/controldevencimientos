import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarClock, Database, Settings, PanelLeftClose, PanelLeftOpen, FileSpreadsheet, FileText, CalendarDays, PieChart } from 'lucide-react';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useModalsActions } from '../../context/ModalsContext';
import { isModuleEnabled } from '../../utils/modulesRegistry';
import { AppBrandIcon } from '../common/AppBrandIcon';

export const Sidebar: React.FC<{ forceExpanded?: boolean; hideHeader?: boolean; onNavigate?: () => void }> = ({ forceExpanded = false, hideHeader = false, onNavigate }) => {
  const { isSidebarCollapsed: collapsed = false, setIsSidebarCollapsed = () => {}, activeView, setActiveView } = useDashboardUI();
  const { sheetConfig } = useDashboardData();
  const { setIsConfigOpen } = useModalsActions();
  const navigate = useNavigate();
  const location = useLocation();
  const isSettingsActive = location.pathname === '/ajustes';
  const isCollapsed = forceExpanded ? false : collapsed;

  const itemClass = (active: boolean) =>
    `flex w-full items-center ${isCollapsed ? 'justify-center' : 'gap-3 px-3'} rounded-lg py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
      active
        ? 'bg-blue-600 text-white shadow-xs'
        : 'text-[var(--app-ink)]/85 hover:bg-[var(--app-chrome-hover)] hover:text-[var(--app-ink)]'
    }`;

  return (
    <aside className={`${forceExpanded ? 'w-full' : isCollapsed ? 'w-16' : 'w-60'} flex shrink-0 flex-col border-r border-[var(--app-border)] bg-[var(--app-chrome)] transition-all`}>
      {!hideHeader && (
        <div className={`flex items-center border-b border-[var(--app-border)] px-3.5 h-13 ${isCollapsed ? 'justify-center' : 'justify-between'}`}>
          {!isCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <AppBrandIcon className="w-7 h-7 shrink-0" />
              <span className="truncate text-sm font-bold tracking-tight text-[var(--app-ink)]">
                Vencimientos
              </span>
            </div>
          )}
          {!forceExpanded && (
            <button
              type="button"
              onClick={() => setIsSidebarCollapsed(!isCollapsed)}
              className="rounded-lg p-1.5 text-[var(--app-ink-muted)] hover:bg-[var(--app-chrome-hover)] hover:text-[var(--app-ink)] transition-colors cursor-pointer"
              aria-label={isCollapsed ? 'Expandir menú' : 'Colapsar menú'}
              title={isCollapsed ? 'Expandir menú' : 'Colapsar menú'}
            >
              {isCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
          )}
        </div>
      )}
      <nav className="flex-1 space-y-1 p-2.5">
        <button
          type="button"
          className={itemClass(activeView === 'main' && location.pathname === '/')}
          title={isCollapsed ? 'Vencimientos' : undefined}
          aria-current={activeView === 'main' && location.pathname === '/' ? 'page' : undefined}
          onClick={() => { navigate('/'); setActiveView('main'); onNavigate?.(); }}
        >
          <CalendarClock size={18} className="shrink-0" />
          {!isCollapsed && <span>Vencimientos</span>}
        </button>

        {[
          { view: 'events', label: 'Incidencias', icon: FileSpreadsheet },
          { view: 'products', label: 'Catálogo', icon: Database },
          { view: 'policies', label: 'Políticas', icon: FileText },
          { view: 'calendar', label: 'Agenda', icon: CalendarDays },
          { view: 'analytics', label: 'Analítica', icon: PieChart },
        ]
          .filter((mod) => isModuleEnabled(mod.view, sheetConfig?.enabledModules ?? {}))
          .map((mod) => {
            const Icon = mod.icon;
            const isActive = activeView === mod.view && location.pathname === '/';
            return (
              <button
                key={mod.view}
                type="button"
                className={itemClass(isActive)}
                title={isCollapsed ? mod.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => { navigate('/'); setActiveView(mod.view); onNavigate?.(); }}
              >
                <Icon size={18} className="shrink-0" />
                {!isCollapsed && <span>{mod.label}</span>}
              </button>
            );
          })}
      </nav>
      <div className="border-t border-[var(--app-border)] p-2.5">
        <button
          type="button"
          className={itemClass(isSettingsActive)}
          title={isCollapsed ? 'Ajustes' : undefined}
          aria-current={isSettingsActive ? 'page' : undefined}
          onClick={() => { navigate('/ajustes'); setIsConfigOpen(false); onNavigate?.(); }}
        >
          <Settings size={18} className="shrink-0" />
          {!isCollapsed && <span>Ajustes</span>}
        </button>
      </div>
    </aside>
  );
};

