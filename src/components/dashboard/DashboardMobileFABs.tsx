import React from 'react';
import { Plus, Truck } from 'lucide-react';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';

export const DashboardMobileFABs: React.FC = () => {
  const { activeSheet, handleOpenModal } = useDashboardData();
  const { activeView } = useDashboardUI();
  if (activeView === 'schema' || activeView === 'analytics' || !activeSheet) return null;
  return (
    <div className="fixed bottom-6 right-5 z-40 flex flex-col items-end gap-2.5 pb-[env(safe-area-inset-bottom)] md:hidden">
      {activeView === 'recepBultos' && <a href="/recepcion-bultos" className="flex items-center gap-2 rounded-full bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg"><Truck size={16} /><span>Terminal Rápida</span></a>}
      <button type="button" onClick={() => handleOpenModal()} className="flex h-12 w-12 items-center justify-center rounded-full border border-blue-500/30 bg-blue-600 text-white shadow-lg" title="Nuevo Registro" aria-label="Nuevo Registro"><Plus size={20} /></button>
    </div>
  );
};

