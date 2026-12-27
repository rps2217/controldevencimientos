import React from 'react';
import { Compass, Link2, RotateCcw } from 'lucide-react';
import {
  demoItemsKey,
  getEffectiveScriptUrl,
  isDemoMode,
  isUsingBuiltInScriptUrl,
  setDemoEntry,
  STORAGE_KEYS,
} from '../../utils/appStorage';

export interface EnvironmentSettingsPanelProps {
  onCloseModal: () => void;
  onEditBackendUrl: () => void;
}

export const EnvironmentSettingsPanel: React.FC<EnvironmentSettingsPanelProps> = ({
  onCloseModal,
  onEditBackendUrl,
}) => {
  const inDemo = isDemoMode();

  const handleActivateDemo = () => {
    try {
      localStorage.removeItem(STORAGE_KEYS.SCRIPT_URL);
      localStorage.removeItem(STORAGE_KEYS.SECURITY_TOKEN);
      localStorage.removeItem(STORAGE_KEYS.SPREADSHEET_ID);
    } catch (err) {
      console.warn('LocalStorage error:', err);
    }
    setDemoEntry(true);
    window.location.reload();
  };

  const handleResetDemoData = () => {
    try {
      localStorage.removeItem(demoItemsKey('main'));
      localStorage.removeItem(demoItemsKey('events'));
      localStorage.removeItem(demoItemsKey('products'));
      localStorage.removeItem(demoItemsKey('policies'));
    } catch (err) {
      console.warn('LocalStorage error:', err);
    }
    window.location.reload();
  };

  const handleConnectSheets = () => {
    onCloseModal();
    onEditBackendUrl();
  };

  const handleReconnectProduction = () => {
    try {
      localStorage.removeItem(STORAGE_KEYS.SCRIPT_URL);
    } catch (err) {
      console.warn('LocalStorage error:', err);
    }
    setDemoEntry(false);
    window.location.reload();
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      <div className="p-4 rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/60 flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <Compass className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          <span className="text-xs font-extrabold text-amber-800 dark:text-amber-300 uppercase tracking-wider">
            Gestor de Entorno y Datos de Demostración
          </span>
        </div>
        <p className="text-xs text-amber-800/80 dark:text-amber-300/80 leading-relaxed">
          Administra la fuente de datos activa. Alterna entre tu planilla de Google Sheets en producción o el Modo Demostración local para pruebas y capacitación.
        </p>
      </div>

      {/* Estado Actual */}
      <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/60 shadow-2xs space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h4 className="text-[10px] uppercase font-extrabold tracking-wider text-slate-400 dark:text-slate-500 mb-1">
              Estado Actual del Sistema
            </h4>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {inDemo ? 'Modo Demostración (Local Offline)' : 'Conectado a Google Apps Script'}
              </span>
              {inDemo ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                  Demo Activo
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                  En Línea
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {inDemo && (
              <button
                type="button"
                onClick={handleReconnectProduction}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Reconectar a Producción</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleConnectSheets}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{inDemo ? 'Ajustes de Conexión' : 'Configurar Conexión'}</span>
            </button>
          </div>
        </div>

        {!inDemo && (
          <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/60 rounded-xl space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Endpoint Activo
              </span>
              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full">
                {isUsingBuiltInScriptUrl() ? 'URL Integrada' : 'URL Personalizada'}
              </span>
            </div>
            <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate">
              {getEffectiveScriptUrl() || 'URL de Apps Script'}
            </p>
          </div>
        )}
      </div>

      {/* Opciones de Modo Demostración */}
      <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/60 shadow-2xs space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 rounded-xl shrink-0">
            <Compass className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h4 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">
              {inDemo ? 'Acciones de Demostración' : 'Cambiar a Modo Demostración'}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-normal">
              {inDemo
                ? 'Estás operando sobre el conjunto de datos de prueba local. Puedes restablecer los datos iniciales en cualquier momento.'
                : 'El Modo Demostración te permite explorar vencimientos, catálogo, políticas e incidencias con datos de ejemplo sin escribir en tu Google Sheet.'}
            </p>

            <div className="flex flex-wrap gap-2.5 mt-4">
              {inDemo ? (
                <button
                  type="button"
                  onClick={handleResetDemoData}
                  className="px-4 py-2.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                  <span>Restablecer Datos de Prueba Iniciales</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleActivateDemo}
                  className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Activar Modo Demostración</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
