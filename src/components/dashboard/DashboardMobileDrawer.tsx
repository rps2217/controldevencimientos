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
      <div className="relative w-72 max-w-[82vw] bg-[var(--app-chrome)] h-full shadow-2xl flex flex-col z-10 animate-in slide-in-from-left duration-200 border-r border-[var(--app-border-strong)]">
        <div className="px-4 h-14 border-b border-[var(--app-border)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <AppBrandIcon className="w-7 h-7 shrink-0" />
            <span className="font-bold text-[var(--app-ink)] text-base tracking-tight truncate">Vencimientos</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center text-[var(--app-ink-muted)] hover:text-[var(--app-ink)] rounded-lg hover:bg-[var(--app-chrome-hover)] transition-colors cursor-pointer"
            title="Cerrar menú"
            aria-label="Cerrar menú"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto flex">
          <Sidebar forceExpanded hideHeader onNavigate={onClose} />
        </div>
        <div className="border-t border-[var(--app-border)] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--app-contrast-well)] border border-[var(--app-border)] text-xs font-medium">
            <button
              type="button"
              onClick={() => setThemeMode('light')}
              className={`py-1.5 rounded-md transition-colors cursor-pointer touch-compact ${
                themeMode === 'light'
                  ? 'bg-[var(--app-surface-elevated)] text-[var(--app-ink)] shadow-xs font-semibold border border-[var(--app-border)]'
                  : 'text-[var(--app-ink-muted)]'
              }`}
            >
              Claro
            </button>
            <button
              type="button"
              onClick={() => setThemeMode('dark-gray')}
              className={`py-1.5 rounded-md transition-colors cursor-pointer touch-compact ${
                themeMode === 'dark-gray'
                  ? 'bg-[#14171c] text-[#eef1f6] shadow-xs font-semibold border border-[var(--app-border-strong)]'
                  : 'text-[var(--app-ink-muted)]'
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
