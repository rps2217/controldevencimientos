import React from 'react';
import { Plus, Truck } from 'lucide-react';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';

export const DashboardMobileFABs: React.FC = () => {
  const { activeSheet, handleOpenModal } = useDashboardData();
  const { activeView, selectedRowIds = [] } = useDashboardUI();
  // Evita colisión visual con FloatingBulkActionBar cuando hay selección activa
  if (activeView === 'schema' || activeView === 'analytics' || !activeSheet || selectedRowIds.length > 0) {
    return null;
  }
  return (
    <div className="fixed bottom-20 right-4 z-30 flex flex-col items-end gap-2.5 pb-[env(safe-area-inset-bottom)] lg:hidden">
      {activeView === 'recepBultos' && (
        <a
          href="/recepcion-bultos"
          className="flex h-11 items-center gap-2 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white shadow-lg"
        >
          <Truck size={16} />
          <span>Terminal Rápida</span>
        </a>
      )}
      <button
        type="button"
        onClick={() => handleOpenModal()}
        className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-600/25 active:scale-95 transition-transform cursor-pointer"
        title="Nuevo Registro"
        aria-label="Nuevo Registro"
      >
        <Plus size={22} />
      </button>
    </div>
  );
};

