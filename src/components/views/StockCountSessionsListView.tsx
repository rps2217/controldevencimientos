import React, { useState } from 'react';
import {
  Barcode,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  CloudOff,
  CloudUpload,
  Database,
  EyeOff,
  FileSpreadsheet,
  Layers,
  Trash2,
  UploadCloud,
  Zap,
} from 'lucide-react';
import { StockCountSession, StockCountMode, InventoryItem } from '../../types';
import { formatLocaleNumber } from '../../utils/pureCalculations';

const CURRENT_YEAR = new Date().getFullYear();

export interface NewSessionConfig {
  nombre: string;
  modo: StockCountMode;
  requiereVencimiento: boolean;
  rangoAnos?: { desde: number; hasta: number };
  ubicacion: string;
  skuScope?: string[];
}

export interface StockCountSessionsListViewProps {
  sessions: StockCountSession[];
  sheetItems?: InventoryItem[];
  isSyncingCloud?: boolean;
  realProviders?: string[];
  erpSnapshotCount?: number;
  activeCampaignName?: string;
  onOpenUploadErp?: () => void;
  onCreateSession: (config: NewSessionConfig) => void;
  onOpenSession: (session: StockCountSession) => void;
  onDeleteSession: (sessionId: string, e: React.MouseEvent) => void;
  onBackupSessionToCloud: (session: StockCountSession) => void;
  onCloudSync?: (silent: boolean) => void;
}

export const StockCountSessionsListView: React.FC<StockCountSessionsListViewProps> = ({
  sessions,
  sheetItems = [],
  realProviders = [],
  erpSnapshotCount = 0,
  activeCampaignName,
  onOpenUploadErp,
  onCreateSession,
  onOpenSession,
  onDeleteSession,
  onBackupSessionToCloud,
}) => {
  const [newSessionName, setNewSessionName] = useState('');
  const [newSessionMode, setNewSessionMode] = useState<StockCountMode>('DOCUMENT');
  const [newSessionRequireExpiry, setNewSessionRequireExpiry] = useState<boolean>(false);
  const [newSessionYearFrom] = useState<number>(CURRENT_YEAR);
  const [newSessionYearTo] = useState<number>(CURRENT_YEAR + 3);
  const [newSessionLocation, setNewSessionLocation] = useState('');

  const [sessionType, setSessionType] = useState<'FREE' | 'PROVIDER'>('FREE');
  const [selectedProvider, setSelectedProvider] = useState<string>('');
  const [providerSearch, setProviderSearch] = useState<string>('');

  const providerSkus = React.useMemo(() => {
    if (!selectedProvider) return [];
    const cleanSel = selectedProvider.trim().toLowerCase();
    const skusSet = new Set<string>();
    sheetItems.forEach((item) => {
      const p = item.RUT_PROVEEDOR_VC || item.PROVEEDOR || item.proveedor || item.RUT_PROVEEDOR;
      if (p && String(p).trim().toLowerCase() === cleanSel && item.SKU) {
        skusSet.add(item.SKU.trim());
      }
    });
    return Array.from(skusSet);
  }, [selectedProvider, sheetItems]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    let finalName = '';
    let finalUbicacion = '';
    let skuScope: string[] | undefined = undefined;

    if (sessionType === 'PROVIDER') {
      if (!selectedProvider) {
        return;
      }
      finalName = `${selectedProvider} - Conteo Dirigido`;
      finalUbicacion = selectedProvider;
      skuScope = providerSkus;
    } else {
      finalName = newSessionName.trim() || `Mueble ${sessions.length + 1} - ${new Date().toLocaleDateString('es-CL')}`;
      finalUbicacion = newSessionLocation.trim() || finalName;
    }

    onCreateSession({
      nombre: finalName,
      modo: newSessionMode,
      requiereVencimiento: newSessionRequireExpiry,
      rangoAnos: newSessionRequireExpiry ? { desde: newSessionYearFrom, hasta: newSessionYearTo } : undefined,
      ubicacion: finalUbicacion,
      skuScope,
    });

    setNewSessionName('');
    setNewSessionLocation('');
    setSelectedProvider('');
    setProviderSearch('');
    setSessionType('FREE');
  };

  return (
    <div className="flex-1 overflow-y-auto p-3 sm:p-6 max-w-7xl mx-auto w-full">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 w-full">
        {/* Left: Clean 1-Step New Session Creator */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Nuevo Mueble o Sección</span>
              </h3>
              {activeCampaignName && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                  {activeCampaignName}
                </span>
              )}
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
              {/* Session Type Selector */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setSessionType('FREE')}
                  className={`flex-1 min-h-[38px] py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    sessionType === 'FREE'
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Por Mueble / Pasillo
                </button>
                <button
                  type="button"
                  onClick={() => setSessionType('PROVIDER')}
                  className={`flex-1 min-h-[38px] py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    sessionType === 'PROVIDER'
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Por Proveedor
                </button>
              </div>

              {sessionType === 'FREE' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Nombre del mueble o sección
                  </label>
                  <input
                    type="text"
                    value={newSessionName}
                    onChange={(e) => setNewSessionName(e.target.value)}
                    placeholder={`Ej: Mueble ${sessions.length + 1}, Pasillo 2 o Bodega`}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Proveedor o laboratorio
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={providerSearch}
                      onChange={(e) => {
                        setProviderSearch(e.target.value);
                        if (selectedProvider) setSelectedProvider('');
                      }}
                      placeholder="Buscar por RUT o nombre..."
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                    {providerSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setProviderSearch('');
                          setSelectedProvider('');
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-semibold hover:text-slate-600 cursor-pointer"
                      >
                        Limpiar
                      </button>
                    )}
                  </div>

                  {!selectedProvider && providerSearch.trim().length > 0 && (
                    <div className="border border-slate-200 dark:border-slate-700 rounded-xl max-h-40 overflow-y-auto bg-white dark:bg-slate-800 divide-y divide-slate-100 dark:divide-slate-700/50">
                      {realProviders
                        .filter((p) => p.toLowerCase().includes(providerSearch.toLowerCase()))
                        .slice(0, 15)
                        .map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => {
                              setSelectedProvider(p);
                              setProviderSearch(p);
                            }}
                            className="w-full min-h-[40px] text-left px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                          >
                            {p}
                          </button>
                        ))}
                      {realProviders.filter((p) => p.toLowerCase().includes(providerSearch.toLowerCase())).length === 0 && (
                        <div className="p-3 text-xs text-slate-400 text-center">
                          No se encontraron proveedores con ese nombre
                        </div>
                      )}
                    </div>
                  )}

                  {selectedProvider && (
                    <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60 rounded-xl flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {selectedProvider}
                        </p>
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                          {providerSkus.length} SKUs en alcance
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProvider('');
                          setProviderSearch('');
                        }}
                        className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer shrink-0"
                      >
                        Cambiar
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Mode Selector */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Modalidad
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewSessionMode('DOCUMENT')}
                    className={`min-h-[56px] p-2.5 rounded-xl border text-left transition-colors flex flex-col justify-between cursor-pointer ${
                      newSessionMode === 'DOCUMENT'
                        ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        Normal
                      </span>
                      {newSessionMode === 'DOCUMENT' && <Check className="w-3.5 h-3.5 text-blue-600" />}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                      Muestra stock teórico ERP
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewSessionMode('BLIND')}
                    className={`min-h-[56px] p-2.5 rounded-xl border text-left transition-colors flex flex-col justify-between cursor-pointer ${
                      newSessionMode === 'BLIND'
                        ? 'border-amber-500 bg-amber-50/80 dark:bg-amber-950/40'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <EyeOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        A Ciegas
                      </span>
                      {newSessionMode === 'BLIND' && <Check className="w-3.5 h-3.5 text-amber-600" />}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                      Sin mostrar stock teórico
                    </p>
                  </button>
                </div>
              </div>

              {/* Expiry Date Toggle (MM/YYYY) */}
              <div className="px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
                      Capturar vencimiento (MM/AAAA)
                    </span>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={newSessionRequireExpiry}
                    onChange={(e) => setNewSessionRequireExpiry(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>

              <button
                type="submit"
                disabled={sessionType === 'PROVIDER' && !selectedProvider}
                className="w-full min-h-[44px] py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Zap className="w-4 h-4" />
                <span>Crear y comenzar a pistolear</span>
              </button>
            </form>
          </div>

          {erpSnapshotCount === 0 && onOpenUploadErp && (
            <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Sin foto de stock ERP cargada</span>
              <button
                type="button"
                onClick={onOpenUploadErp}
                className="text-blue-600 dark:text-blue-400 font-semibold hover:underline flex items-center gap-1 cursor-pointer shrink-0"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Cargar archivo</span>
              </button>
            </div>
          )}
        </div>

        {/* Right: Existing Sessions List */}
        <div className="lg:col-span-7 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Muebles en Tienda
              </h3>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                {sessions.length}
              </span>
            </div>
          </div>

          {sessions.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center">
              <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center mb-3">
                <Barcode className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Aún no hay muebles contados
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm leading-relaxed">
                Crea tu primer mueble o pasillo en el panel izquierdo para comenzar a escanear productos.
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto flex flex-col gap-2.5 pr-0.5 max-h-[640px]">
              {sessions.map((s) => {
                const totalLecturas = s.conteos.length;
                const totalUnidades = s.conteos.reduce((acc, curr) => acc + curr.cantidad, 0);

                // Max 1 status tag per card
                const statusBadge = s.estado === 'COMPLETED'
                  ? { label: 'Cerrado', cls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' }
                  : s.modo === 'BLIND'
                    ? { label: 'A Ciegas', cls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800' }
                    : { label: 'En curso', cls: 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800' };

                return (
                  <div
                    key={s.id}
                    onClick={() => onOpenSession(s)}
                    className="p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-500 dark:hover:border-blue-500 transition-colors cursor-pointer flex items-center justify-between gap-2 group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                          s.estado === 'COMPLETED'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
                            : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400'
                        }`}
                      >
                        {s.estado === 'COMPLETED' ? (
                          <CheckCircle2 className="w-5 h-5" />
                        ) : (
                          <Zap className="w-5 h-5" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate">
                            {s.nombre}
                          </h4>
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border shrink-0 ${statusBadge.cls}`}>
                            {statusBadge.label}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1 flex-wrap tabular-nums">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {formatLocaleNumber(totalUnidades)} un.
                          </span>
                          <span>·</span>
                          <span>{totalLecturas} lecturas</span>
                          <span>·</span>
                          <span>{new Date(s.fechaInicio).toLocaleDateString('es-CL')}</span>
                          {s.requiereVencimiento && (
                            <>
                              <span>·</span>
                              <span className="text-slate-600 dark:text-slate-300">Con Vto.</span>
                            </>
                          )}
                          <span
                            className="inline-flex items-center"
                            title={s.sincronizadoNube ? 'Respaldado en nube' : 'Solo local'}
                          >
                            {s.sincronizadoNube ? (
                              <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <CloudOff className="w-3.5 h-3.5 text-slate-400" />
                            )}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onBackupSessionToCloud(s);
                        }}
                        className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        title="Respaldar sesión en la nube"
                      >
                        <CloudUpload className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenSession(s);
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <span>{s.estado === 'COMPLETED' ? 'Ver' : 'Contar'}</span>
                        <ChevronRight className="w-3.5 h-3.5 hidden sm:inline" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => onDeleteSession(s.id, e)}
                        className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        title="Eliminar mueble"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
