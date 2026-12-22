import React from 'react';
import { X } from 'lucide-react';
import { Sidebar } from '../navigation/Sidebar';
import { useModalsActions, useModalsState } from '../../context/ModalsContext';
import { useUiSettings } from '../../context/UiSettingsContext';
import { AppBrandIcon } from '../common/AppBrandIcon';

export const DashboardMobileDrawer: React.FC = () => {
  const modalsActions = useModalsActions();
  const modalsState = useModalsState();
  const { themeMode, setThemeMode } = useUiSettings();

  const isOpen = modalsState.isMobileMenuOpen;
  const onClose = () => modalsActions.setIsMobileMenuOpen?.(false);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 lg:hidden flex">
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-72 max-w-[82vw] bg-white dark:bg-slate-900 h-full shadow-2xl flex flex-col z-10 animate-in slide-in-from-left duration-200">
        <div className="px-4 h-14 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <AppBrandIcon className="w-7 h-7 shrink-0" />
            <span className="font-bold text-slate-900 dark:text-slate-100 text-base tracking-tight truncate">Vencimientos</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Cerrar menú"
            aria-label="Cerrar menú"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto flex">
          <Sidebar forceExpanded hideHeader onNavigate={onClose} />
        </div>
        <div className="border-t border-slate-100 dark:border-slate-800 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium">
            <button
              type="button"
              onClick={() => setThemeMode('light')}
              className={`py-1.5 rounded-md transition-colors cursor-pointer touch-compact ${
                themeMode === 'light'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Claro
            </button>
            <button
              type="button"
              onClick={() => setThemeMode('dark-gray')}
              className={`py-1.5 rounded-md transition-colors cursor-pointer touch-compact ${
                themeMode === 'dark-gray'
                  ? 'bg-slate-900 text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Oscuro
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
