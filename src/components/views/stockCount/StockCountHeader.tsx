import React from 'react';
import {
  ArrowLeft,
  Barcode,
  BarChart3,
  Cloud,
  FileSpreadsheet,
  Layers,
  Loader2,
  MapPin,
  PanelRight,
  Zap,
} from 'lucide-react';
import { StockCountSession } from '../../../types';
import { formatLocaleNumber } from '../../../utils/pureCalculations';

export type StockCountViewState = 'LIST' | 'COUNTING' | 'RESULTS';
export type StockCountResultsScope = 'SESSION' | 'CAMPAIGN';

interface StockCountHeaderProps {
  viewState: StockCountViewState;
  setViewState: (view: StockCountViewState) => void;
  resultsScope: StockCountResultsScope;
  currentSession: StockCountSession | null;
  sessions: StockCountSession[];
  setActiveSessionId: (id: string) => void;
  isSyncingCloud: boolean;
  lastCloudSyncDate: string | null;
  erpSnapshotCount: number;
  isBlind: boolean;
  handleCloudSync: (force?: boolean) => Promise<void>;
  setIsErpUploadModalOpen: (open: boolean) => void;
  handleSwitchToTerminal: () => void;
  onClose?: () => void;
  navigate: (path: string) => void;
  showDesktopAuditSplit?: boolean;
  onToggleDesktopAuditSplit?: () => void;
}

export const StockCountHeader: React.FC<StockCountHeaderProps> = ({
  viewState,
  setViewState,
  resultsScope,
  currentSession,
  sessions,
  setActiveSessionId,
  isSyncingCloud,
  lastCloudSyncDate,
  erpSnapshotCount,
  isBlind,
  handleCloudSync,
  setIsErpUploadModalOpen,
  handleSwitchToTerminal,
  onClose,
  navigate,
  showDesktopAuditSplit,
  onToggleDesktopAuditSplit,
}) => {
  const handleExitToInventory = () => {
    if (onClose) {
      onClose();
    } else {
      navigate('/');
    }
  };

  return (
    <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
      {/* Row 1: Identity, Cloud Sync & ERP Trigger */}
      <div className="px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={handleExitToInventory}
            className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            title="Volver al inventario principal"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Inventario</span>
          </button>

          <div className="hidden sm:flex w-9 h-9 bg-blue-600 text-white rounded-xl items-center justify-center shrink-0">
            <Barcode className="w-4 h-4" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                Conteo de Existencias
              </h2>
              {currentSession && (viewState === 'COUNTING' || (viewState === 'RESULTS' && resultsScope === 'SESSION')) && (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wide shrink-0 ${
                    currentSession.modo === 'BLIND'
                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {currentSession.modo === 'BLIND' ? 'A Ciegas' : 'Contra Doc.'}
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
              {viewState === 'LIST' && 'Muebles, pasillos y creación de sesiones.'}
              {viewState === 'COUNTING' &&
                `${currentSession?.nombre || 'Sesión activa'} · ${currentSession?.conteos.length || 0} lecturas`}
              {viewState === 'RESULTS' &&
                (resultsScope === 'CAMPAIGN'
                  ? 'Consolidación general de tienda y snapshots ERP.'
                  : `Cuadratura de mueble: ${currentSession?.nombre || 'Sin selección'}`)}
            </p>
          </div>
        </div>

        {/* Right: ERP File Trigger + Single Cloud Sync */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsErpUploadModalOpen(true)}
            className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              erpSnapshotCount > 0
                ? 'bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                : 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600'
            }`}
            title="Cargar o actualizar archivo de stock ERP (.xlsx, .csv)"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span className="tabular-nums">
              {erpSnapshotCount > 0 ? `ERP: ${formatLocaleNumber(erpSnapshotCount)} SKUs` : 'Cargar ERP'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleCloudSync(false)}
            disabled={isSyncingCloud}
            className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Sincronizar sesiones y campañas con Google Sheets"
          >
            {isSyncingCloud ? (
              <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
            ) : (
              <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            )}
            <span className="hidden sm:inline">
              {isSyncingCloud ? 'Sincronizando...' : 'Sincronizar Nube'}
            </span>
            {lastCloudSyncDate && (
              <span className="text-[10px] text-slate-400 font-mono tabular-nums hidden lg:inline">
                ({lastCloudSyncDate})
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Row 2: Desktop 3-Tab Sub-bar + Quick Session Switcher */}
      <div className="hidden md:flex px-6 py-2 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 items-center justify-between gap-3">
        <nav className="flex items-center gap-1.5" aria-label="Navegación de conteo">
          <button
            type="button"
            onClick={handleSwitchToTerminal}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer tabular-nums ${
              viewState === 'COUNTING'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Conteo {currentSession ? `(${currentSession.conteos.length})` : ''}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewState('LIST')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer tabular-nums ${
              viewState === 'LIST'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Muebles y Pasillos ({sessions.length})</span>
          </button>

          {!(isBlind && viewState === 'COUNTING') && (
            <button
              type="button"
              onClick={() => setViewState('RESULTS')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                viewState === 'RESULTS'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
              title="Resultados, cuadratura por mueble y consolidación de Campaña"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Resultados</span>
            </button>
          )}

          {!isBlind && viewState === 'COUNTING' && currentSession && onToggleDesktopAuditSplit && (
            <>
              <span className="text-slate-300 dark:text-slate-700 mx-1">|</span>
              <button
                type="button"
                onClick={onToggleDesktopAuditSplit}
                className={`hidden xl:flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                  showDesktopAuditSplit
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
                title="Mostrar u ocultar panel lateral de cuadratura en vivo"
              >
                <PanelRight className="w-3.5 h-3.5" />
                <span>{showDesktopAuditSplit ? 'Auditoría lateral visible' : 'Mostrar auditoría lateral'}</span>
              </button>
            </>
          )}
        </nav>

        {sessions.length > 0 && (
          <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 max-w-[260px]">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={currentSession?.id || ''}
              onChange={(e) => {
                if (e.target.value === '__NEW__') {
                  setViewState('LIST');
                } else if (e.target.value) {
                  setActiveSessionId(e.target.value);
                  setViewState('COUNTING');
                }
              }}
              aria-label="Seleccionar mueble o sesión"
              className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none cursor-pointer w-full truncate tabular-nums"
            >
              {!currentSession && (
                <option value="" className="bg-white dark:bg-slate-900">
                  Seleccionar mueble...
                </option>
              )}
              {sessions.map((s) => (
                <option
                  key={s.id}
                  value={s.id}
                  className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                >
                  {s.nombre} ({s.conteos.reduce((a, b) => a + b.cantidad, 0)} u)
                </option>
              ))}
              <option value="__NEW__" className="bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 font-bold">
                + Nuevo mueble...
              </option>
            </select>
          </div>
        )}
      </div>
    </header>
  );
};
