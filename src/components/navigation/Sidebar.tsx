import React from 'react';
import {
  Database, FileSpreadsheet, Package, FileText, TableProperties, List, Settings, PanelLeftClose, PanelLeftOpen, PieChart, Barcode, Calendar, Truck, Network
} from 'lucide-react';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { useModalsActions } from '../../context/ModalsContext';
import { isModuleEnabled } from '../../utils/modulesRegistry';

interface SidebarItemProps {
  key?: string;
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  collapsed?: boolean;
  badge?: string;
  title?: string;
}

const SidebarItem: React.FC<SidebarItemProps> = ({ icon, label, active, onClick, collapsed, badge, title }) => {
  return (
    <button
      onClick={onClick}
      title={title ?? (collapsed ? label : undefined)}
      className={`w-full flex items-center ${collapsed ? 'justify-center px-0' : 'gap-3 px-3'} py-2.5 rounded-xl font-semibold text-xs transition-colors cursor-pointer active:scale-95 ${
        active 
          ? 'bg-blue-600 text-white shadow-xs' 
          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/90 dark:hover:bg-slate-800/90 hover:text-slate-900 dark:hover:text-slate-100'
      }`}
    >
      <div className={`${active ? 'text-white' : 'text-slate-400 dark:text-slate-500'} shrink-0`}>
        {icon}
      </div>
      {!collapsed && <span className="truncate">{label}</span>}
      {badge && !collapsed && (
        <span className="ml-auto text-[10px] font-bold tracking-wider px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/70 dark:text-blue-200">
          {badge}
        </span>
      )}
      {active && !collapsed && !badge && (
        <div className="ml-auto w-1.5 h-1.5 rounded-full bg-white/90"></div>
      )}
    </button>
  );
};

export interface SidebarProps {
  /** El drawer móvil lo mantiene siempre expandido; no comparte el estado de colapso. */
  forceExpanded?: boolean;
  /** Gancho de navegación (el drawer móvil se cierra al elegir una vista). */
  onNavigate?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ forceExpanded = false, onNavigate }) => {
  const { sheetConfig, tableCapabilities } = useDashboardData();
  const {
    isSidebarCollapsed: rawCollapsed = false,
    setIsSidebarCollapsed = () => {},
    activeView,
    setActiveView,
    setSelectedProduct,
    otherSheets = [],
  } = useDashboardUI();
  const modalsActions = useModalsActions();

  const isSidebarCollapsed = forceExpanded ? false : rawCollapsed;
  const enabledModules = sheetConfig?.enabledModules ?? {};
  const onOpenConfig = () => { modalsActions.setIsConfigOpen(true); onNavigate?.(); };
  // Solo se ofrece el conteo físico si la hoja puede contar (SKU + cantidad).
  const canCount = tableCapabilities?.has('conteo') ?? false;

  const navigate = (view: string) => {
    setActiveView(view);
    setSelectedProduct?.(null);
    onNavigate?.();
  };
  return (
    <div className={`${isSidebarCollapsed ? 'w-20' : 'w-64'} bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 z-20 transition-all duration-300`}>
      <div className={`p-4 border-b border-slate-100 dark:border-slate-800 flex items-center ${isSidebarCollapsed ? 'justify-center' : 'justify-between'}`}>
        {!isSidebarCollapsed && <p className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest px-2">Módulos</p>}
        {!forceExpanded && (
          <button
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            className="p-2 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
            title={isSidebarCollapsed ? "Expandir menú" : "Colapsar menú"}
          >
            {isSidebarCollapsed ? <PanelLeftOpen className="w-5 h-5" /> : <PanelLeftClose className="w-5 h-5" />}
          </button>
        )}
      </div>
      
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-4">
        {/* DOMINIO: OPERACIÓN */}
        <div>
          {!isSidebarCollapsed && (
            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5 px-3">
              Operación
            </p>
          )}
          <div className="flex flex-col gap-1">
            {isModuleEnabled('main', enabledModules) && (
              <SidebarItem 
                icon={<Database className="w-5 h-5" />} 
                label="Vencimientos & Radar" 
                active={activeView === 'main'} 
                onClick={() => navigate('main')}
                collapsed={isSidebarCollapsed}
              />
            )}
            {isModuleEnabled('events', enabledModules) && (
              <SidebarItem 
                icon={<FileSpreadsheet className="w-5 h-5" />} 
                label="Incidencias & FRC" 
                active={activeView === 'events'} 
                onClick={() => navigate('events')}
                collapsed={isSidebarCollapsed}
              />
            )}
            {isModuleEnabled('products', enabledModules) && (
              <SidebarItem 
                icon={<Package className="w-5 h-5" />} 
                label="Catálogo Productos" 
                active={activeView === 'products'} 
                onClick={() => navigate('products')}
                collapsed={isSidebarCollapsed}
              />
            )}
            {isModuleEnabled('policies', enabledModules) && (
              <SidebarItem 
                icon={<FileText className="w-5 h-5" />} 
                label="Políticas de Canje" 
                active={activeView === 'policies'} 
                onClick={() => navigate('policies')}
                collapsed={isSidebarCollapsed}
              />
            )}
            {canCount && isModuleEnabled('conteo', enabledModules) && (
              <SidebarItem 
                icon={<Barcode className="w-5 h-5" />} 
                label="Conteo de Stock" 
                title="Módulo de conteo masivo de existencias físicas"
                active={activeView === 'conteo'} 
                onClick={() => navigate('conteo')}
                collapsed={isSidebarCollapsed}
              />
            )}
            {isModuleEnabled('recepBultos', enabledModules) && (
              <SidebarItem 
                icon={<Truck className="w-5 h-5" />} 
                label="Recepción de Bultos" 
                active={activeView === 'recepBultos'} 
                onClick={() => navigate('recepBultos')}
                collapsed={isSidebarCollapsed}
              />
            )}
          </div>
        </div>

        {/* DOMINIO: GESTIÓN & ANÁLISIS */}
        {(isModuleEnabled('calendar', enabledModules) || isModuleEnabled('analytics', enabledModules)) && (
          <div>
            {!isSidebarCollapsed ? (
              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5 px-3">
                Gestión & Análisis
              </p>
            ) : (
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
            )}
            <div className="flex flex-col gap-1">
              {isModuleEnabled('calendar', enabledModules) && (
                <SidebarItem 
                  icon={<Calendar className="w-5 h-5" />} 
                  label="Agenda & Calendario" 
                  active={activeView === 'calendar'} 
                  onClick={() => navigate('calendar')}
                  collapsed={isSidebarCollapsed}
                />
              )}
              {isModuleEnabled('analytics', enabledModules) && (
                <SidebarItem 
                  icon={<PieChart className="w-5 h-5" />} 
                  label="Analítica & Dashboard" 
                  active={activeView === 'analytics'} 
                  onClick={() => navigate('analytics')}
                  collapsed={isSidebarCollapsed}
                />
              )}
            </div>
          </div>
        )}

        {/* DOMINIO: SISTEMA & ESTRUCTURA */}
        {isModuleEnabled('schema', enabledModules) && (
          <div>
            {!isSidebarCollapsed ? (
              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5 px-3">
                Sistema
              </p>
            ) : (
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
            )}
            <div className="flex flex-col gap-1">
              <SidebarItem 
                icon={<TableProperties className="w-5 h-5" />} 
                label="Estructura de Datos" 
                active={activeView === 'schema'} 
                onClick={() => navigate('schema')}
                collapsed={isSidebarCollapsed}
              />
            </div>
          </div>
        )}

        {otherSheets.length > 0 && (
          <div>
            {!isSidebarCollapsed ? (
              <p className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-3 px-3 border-t border-slate-100 dark:border-slate-800 pt-6">Otras Pestañas</p>
            ) : (
              <div className="border-t border-slate-100 dark:border-slate-800 pt-6 mb-3 mx-2"></div>
            )}
            <div className="flex flex-col gap-1">
              {otherSheets.map((title: string) => (
                <SidebarItem 
                  key={title}
                  icon={<List className="w-5 h-5" />} 
                  label={title} 
                  active={activeView === title} 
                  onClick={() => navigate(title)}
                  collapsed={isSidebarCollapsed}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="p-3 border-t border-slate-100 dark:border-slate-800">
        <button 
          onClick={onOpenConfig} 
          title={isSidebarCollapsed ? "Configuración" : undefined}
          className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3'} py-2.5 rounded-xl font-semibold text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-100/90 dark:hover:bg-slate-800/90 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer active:scale-95`}
        >
          <Settings className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
          {!isSidebarCollapsed && <span>Configuración</span>}
        </button>
      </div>
    </div>
  );
};
