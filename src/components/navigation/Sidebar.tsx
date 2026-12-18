import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarClock, Database, Settings, PanelLeftClose, PanelLeftOpen, FileSpreadsheet, FileText, CalendarDays, PieChart, Barcode } from 'lucide-react';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useModalsActions } from '../../context/ModalsContext';
import { isModuleEnabled } from '../../utils/modulesRegistry';

export const Sidebar: React.FC<{ forceExpanded?: boolean; onNavigate?: () => void }> = ({ forceExpanded = false, onNavigate }) => {
  const { isSidebarCollapsed: collapsed = false, setIsSidebarCollapsed = () => {}, activeView, setActiveView } = useDashboardUI();
  const { sheetConfig, tableCapabilities } = useDashboardData();
  const canCount = tableCapabilities?.has('conteo') ?? false;
  const showCount = canCount && isModuleEnabled('conteo', sheetConfig?.enabledModules ?? {});
  const { setIsConfigOpen } = useModalsActions();
  const navigate = useNavigate();
  const location = useLocation();
  const isSettingsActive = location.pathname === '/ajustes';
  const isCollapsed = forceExpanded ? false : collapsed;

  const itemClass = (active: boolean) => `flex w-full items-center ${isCollapsed ? 'justify-center' : 'gap-3 px-3'} rounded-xl py-3 text-sm font-semibold transition-colors ${active ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`;

  return (
    <aside className={`${isCollapsed ? 'w-20' : 'w-64'} flex shrink-0 flex-col border-r border-slate-200 bg-white shadow-[1px_0_4px_rgba(15,23,42,0.06)] transition-all dark:border-slate-800 dark:bg-slate-900 dark:shadow-none`}>
      <div className={`flex items-center border-b border-slate-100 p-4 dark:border-slate-800 ${isCollapsed ? 'justify-center' : 'justify-between'}`}>
        {!isCollapsed && <span className="px-1 text-xs font-bold uppercase tracking-widest text-slate-400">Módulos</span>}
        {!forceExpanded && (
          <button type="button" onClick={() => setIsSidebarCollapsed(!isCollapsed)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={isCollapsed ? 'Expandir menú' : 'Colapsar menú'}>
            {isCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        )}
      </div>
      <nav className="flex-1 space-y-2 p-3">
        <button type="button" className={itemClass(activeView === 'main')} title={isCollapsed ? 'Vencimientos' : undefined} onClick={() => { navigate('/'); setActiveView('main'); onNavigate?.(); }}>
          <CalendarClock size={20} />
          {!isCollapsed && <span>Vencimientos</span>}
        </button>

        {showCount && (
          <button type="button" className={itemClass(activeView === 'conteo')} title={isCollapsed ? 'Conteo' : undefined} onClick={() => { navigate('/'); setActiveView('conteo'); onNavigate?.(); }}>
            <Barcode size={20} />
            {!isCollapsed && <span>Conteo</span>}
          </button>
        )}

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
                <Icon size={20} />
                {!isCollapsed && <span>{mod.label}</span>}
              </button>
            );
          })}
      </nav>
      <div className="border-t border-slate-100 p-3 dark:border-slate-800">
        <button type="button" className={itemClass(isSettingsActive)} title={isCollapsed ? 'Ajustes' : undefined} onClick={() => { navigate('/ajustes'); setIsConfigOpen(false); onNavigate?.(); }}>
          <Settings size={20} />
          {!isCollapsed && <span>Ajustes</span>}
        </button>
      </div>
    </aside>
  );
};

