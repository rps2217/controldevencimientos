import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ListOrdered,
  RefreshCw,
  Building2,
  Activity,
  Download,
  AlertTriangle,
  CheckCircle2,
  Search,
  Sliders,
  ArrowRight,
  ExternalLink
} from 'lucide-react';
import type { InventoryItem, SheetRecord } from '../../types';
import {
  buildFefoWithdrawalQueue,
  type FefoBucket,
  type LocalRelationalSnapshot,
  type PolicyDivergenceItem,
  type SupplierExposureSummary
} from '../../utils/localRelationalStore';
import type { PharmacyDataHealthReport } from '../../utils/pharmacyDataHealth';
import { exportToExcel } from '../../utils/exportUtils';
import { PolicySimulatorPanel } from '../views/PolicySimulatorPanel';

export type RelationalTabKey = 'fefo' | 'divergences' | 'suppliers' | 'health';

interface RelationalOperationsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab: RelationalTabKey;
  snapshot: LocalRelationalSnapshot;
  divergences: PolicyDivergenceItem[];
  suppliers: SupplierExposureSummary[];
  healthReport: PharmacyDataHealthReport;
  customAliases?: Record<string, string[]>;
  isSaving?: boolean;
  onSyncDivergences?: (divergences: PolicyDivergenceItem[]) => Promise<void>;
  onJumpToMainWithSearch?: (term: string) => void;
}

const BUCKET_META: Record<FefoBucket, { label: string; tone: string }> = {
  EXPIRED: {
    label: 'Vencidos / Retraso',
    tone: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
  },
  RETIRE_7D: {
    label: 'Retirar (0–7d)',
    tone: 'bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800'
  },
  UPCOMING_30D: {
    label: 'Próximos (8–30d)',
    tone: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
  },
  DRAINAGE_60D: {
    label: 'Drenaje (31–60d)',
    tone: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
  },
  OK: {
    label: 'En Regla (>60d)',
    tone: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
  },
  NO_DATE: {
    label: 'Sin Fecha',
    tone: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
  }
};

const ACTION_LABELS: Record<string, string> = {
  MERMA_DIRECTA: 'Merma directa',
  CANJE_PROVEEDOR: 'Canje proveedor',
  VENTA_DRENAJE: 'Venta drenaje',
  REVISAR_SIN_POLITICA: 'Revisar sin política',
  MANTENER_GONDOLA: 'Mantener góndola'
};

const REASON_LABELS: Record<string, string> = {
  fecha_retiro: 'Fecha retiro',
  politica: 'Política',
  dias_retiro: 'Días retiro',
  proveedor: 'Proveedor',
  rut_proveedor: 'RUT proveedor'
};

export const RelationalOperationsDrawer: React.FC<RelationalOperationsDrawerProps> = ({
  isOpen,
  onClose,
  initialTab,
  snapshot,
  divergences,
  suppliers,
  healthReport,
  customAliases,
  isSaving = false,
  onSyncDivergences,
  onJumpToMainWithSearch
}) => {
  const [activeTab, setActiveTab] = useState<RelationalTabKey>(initialTab);
  const [selectedBucket, setSelectedBucket] = useState<FefoBucket | 'ALL'>('ALL');
  const [fefoSearch, setFefoSearch] = useState('');
  const [supplierFilter, setSupplierFilter] = useState<'ALL' | 'ALERTS' | 'NO_POLICY'>('ALL');
  const [supplierSearch, setSupplierSearch] = useState('');
  const [simulatorSupplierKey, setSimulatorSupplierKey] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const fefoQueue = useMemo(() => buildFefoWithdrawalQueue(snapshot), [snapshot]);

  const filteredFefo = useMemo(() => {
    const q = fefoSearch.trim().toLowerCase();
    return fefoQueue.entries.filter(entry => {
      if (selectedBucket !== 'ALL' && entry.bucket !== selectedBucket) return false;
      if (!q) return true;
      return (
        entry.sku.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.lot.toLowerCase().includes(q) ||
        entry.providerName.toLowerCase().includes(q)
      );
    });
  }, [fefoQueue.entries, selectedBucket, fefoSearch]);

  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    return suppliers.filter(s => {
      if (supplierFilter === 'NO_POLICY' && s.hasPolicy) return false;
      if (supplierFilter === 'ALERTS') {
        const hasAlert = !s.hasPolicy || (s.rut && !s.rutValid) || s.altNames.length > 0 || s.divergentCount > 0;
        if (!hasAlert) return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.formattedRut.toLowerCase().includes(q) ||
        s.altNames.some(a => a.toLowerCase().includes(q))
      );
    });
  }, [suppliers, supplierFilter, supplierSearch]);

  const handleExportFefo = async () => {
    if (filteredFefo.length === 0) return;
    const cols = [
      'RETIRO',
      'DIAS_A_RETIRO',
      'VENCIMIENTO',
      'SKU',
      'LOTE',
      'PRODUCTO',
      'PROVEEDOR',
      'RUT',
      'FAMILIA',
      'CANTIDAD',
      'TRAMO_FEFO',
      'ACCION_RECOMENDADA',
      'POLITICA_EXPLICITA'
    ];
    const rows: SheetRecord[] = filteredFefo.map(e => ({
      RETIRO: e.retiroDisplay,
      DIAS_A_RETIRO: e.daysToRetiro ?? '',
      VENCIMIENTO: e.expiryDisplay,
      SKU: e.sku,
      LOTE: e.lot,
      PRODUCTO: e.description,
      PROVEEDOR: e.providerName,
      RUT: e.providerRut,
      FAMILIA: e.family,
      CANTIDAD: e.qty,
      TRAMO_FEFO: BUCKET_META[e.bucket].label,
      ACCION_RECOMENDADA: ACTION_LABELS[e.recommendedAction] || e.recommendedAction,
      POLITICA_EXPLICITA: e.hasExplicitPolicy ? 'SI' : 'NO'
    }));
    const suffix = selectedBucket === 'ALL' ? 'completa' : selectedBucket.toLowerCase();
    await exportToExcel(`cola_fefo_${suffix}_${fefoQueue.referenceDateIso}.xlsx`, cols, rows, 'Cola_FEFO');
  };

  if (!isOpen) return null;

  const urgentCount = fefoQueue.counts.EXPIRED + fefoQueue.counts.RETIRE_7D;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-2 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Centro Operativo Relacional"
        className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
              Centro Operativo Relacional
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Cruce en vivo entre Catálogo, Políticas de Canje y Vencimientos ({snapshot.items.length} registros).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Cerrar panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 px-4 sm:px-6 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('fefo')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
              activeTab === 'fefo'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5" />
            <span>Cola FEFO</span>
            {urgentCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-rose-600 text-white">
                {urgentCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('divergences')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
              activeTab === 'divergences'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Divergencias</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
              divergences.length > 0
                ? 'bg-amber-500 text-white'
                : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
            }`}>
              {divergences.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('suppliers')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
              activeTab === 'suppliers'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Proveedores Unificados</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
              {suppliers.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('health')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
              activeTab === 'health'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Salud & Simulador</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
              healthReport.healthScore >= 90
                ? 'bg-emerald-600 text-white'
                : healthReport.healthScore >= 70
                  ? 'bg-amber-500 text-white'
                  : 'bg-rose-600 text-white'
            }`}>
              {healthReport.healthScore}%
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {activeTab === 'fefo' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedBucket('ALL')}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      selectedBucket === 'ALL'
                        ? 'bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-800 dark:border-slate-100'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Todos ({fefoQueue.entries.length})
                  </button>
                  {(['EXPIRED', 'RETIRE_7D', 'UPCOMING_30D', 'DRAINAGE_60D', 'OK'] as FefoBucket[]).map(b => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setSelectedBucket(b)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        selectedBucket === b ? `${BUCKET_META[b].tone} ring-1 ring-current` : `${BUCKET_META[b].tone} opacity-80 hover:opacity-100`
                      }`}
                    >
                      {BUCKET_META[b].label}: {fefoQueue.counts[b]} ({fefoQueue.unitsByBucket[b]} u.)
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={fefoSearch}
                      onChange={e => setFefoSearch(e.target.value)}
                      placeholder="Filtrar SKU, lote, producto..."
                      className="pl-8 pr-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 w-48"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleExportFefo()}
                    disabled={filteredFefo.length === 0}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Excel ({filteredFefo.length})</span>
                  </button>
                </div>
              </div>

              {filteredFefo.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 uppercase font-bold text-[11px]">
                      <tr>
                        <th className="px-3 py-2">Retiro</th>
                        <th className="px-3 py-2">Vto</th>
                        <th className="px-3 py-2">SKU</th>
                        <th className="px-3 py-2">Lote</th>
                        <th className="px-3 py-2">Producto</th>
                        <th className="px-3 py-2">Proveedor</th>
                        <th className="px-3 py-2 text-right">Cant.</th>
                        <th className="px-3 py-2">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredFefo.slice(0, 60).map((entry, idx) => (
                        <tr key={`${entry.sku}-${entry.lot}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-200">
                          <td className="px-3 py-2 font-mono font-bold whitespace-nowrap">
                            {entry.retiroDisplay}
                            {entry.daysToRetiro !== null && (
                              <span className={`ml-1 text-[10px] ${entry.daysToRetiro < 0 ? 'text-rose-600' : entry.daysToRetiro <= 7 ? 'text-orange-600' : 'text-slate-400'}`}>
                                ({entry.daysToRetiro < 0 ? `${entry.daysToRetiro}d` : `+${entry.daysToRetiro}d`})
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono whitespace-nowrap">{entry.expiryDisplay}</td>
                          <td className="px-3 py-2 font-mono font-bold">
                            {onJumpToMainWithSearch && entry.sku !== '-' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onJumpToMainWithSearch(entry.sku);
                                  onClose();
                                }}
                                className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                                title="Ver en Vencimientos"
                              >
                                <span>{entry.sku}</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ) : (
                              entry.sku
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-500">{entry.lot}</td>
                          <td className="px-3 py-2 truncate max-w-[200px]" title={entry.description}>{entry.description}</td>
                          <td className="px-3 py-2 truncate max-w-[150px]" title={entry.providerName}>{entry.providerName}</td>
                          <td className="px-3 py-2 font-mono text-right">{entry.qty}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold ${BUCKET_META[entry.bucket].tone}`}>
                              {!entry.hasExplicitPolicy && entry.bucket !== 'OK' ? (
                                <AlertTriangle className="w-3 h-3" />
                              ) : entry.bucket === 'OK' ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : null}
                              {ACTION_LABELS[entry.recommendedAction] || entry.recommendedAction}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {filteredFefo.length > 60 && (
                    <div className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800">
                      Mostrando los primeros 60 de {filteredFefo.length} registros. Exporta a Excel para ver la cola completa.
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                  No hay lotes que coincidan con el filtro seleccionado.
                </div>
              )}
            </div>
          )}

          {activeTab === 'divergences' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Sincronización Políticas & Catálogo → Vencimientos
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Detecta filas cuyo retiro, política o proveedor almacenados quedaron atrás respecto de las reglas maestras vigentes.
                  </p>
                </div>

                {divergences.length > 0 && onSyncDivergences && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void onSyncDivergences(divergences)}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSaving ? 'animate-spin' : ''}`} />
                    <span>Sincronizar {divergences.length} fila(s) en Vencimientos</span>
                  </button>
                )}
              </div>

              {divergences.length === 0 ? (
                <div className="p-6 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center gap-3 text-emerald-800 dark:text-emerald-300 text-xs font-bold">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>Todas las filas de Vencimientos con política configurada están 100% alineadas con Políticas de Canje y Catálogo Maestro.</span>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 uppercase font-bold text-[11px]">
                      <tr>
                        <th className="px-3 py-2">Fila</th>
                        <th className="px-3 py-2">SKU</th>
                        <th className="px-3 py-2">Producto / Lote</th>
                        <th className="px-3 py-2">Retiro Guardado → Vigente</th>
                        <th className="px-3 py-2">Política Guardada → Vigente</th>
                        <th className="px-3 py-2">Campos a Actualizar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {divergences.slice(0, 80).map((div, dIdx) => (
                        <tr key={`div-${div.rowIndex}-${dIdx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-200">
                          <td className="px-3 py-2 font-mono text-slate-400">#{div.rowIndex}</td>
                          <td className="px-3 py-2 font-mono font-bold">
                            {onJumpToMainWithSearch && div.sku !== '-' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onJumpToMainWithSearch(div.sku);
                                  onClose();
                                }}
                                className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                              >
                                <span>{div.sku}</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ) : (
                              div.sku
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-medium truncate max-w-[190px]" title={div.description}>{div.description}</div>
                            <div className="text-[11px] font-mono text-slate-400">Lote {div.lot} · Vto {div.expiryDisplay}</div>
                          </td>
                          <td className="px-3 py-2 font-mono whitespace-nowrap">
                            <span className="text-slate-400 line-through mr-1">{div.storedRetiro}</span>
                            <ArrowRight className="w-3 h-3 inline text-indigo-500 mx-0.5" />
                            <span className="font-bold text-indigo-700 dark:text-indigo-300">{div.resolvedRetiro}</span>
                          </td>
                          <td className="px-3 py-2">
                            <div className="text-[11px] text-slate-400 line-through truncate max-w-[160px]" title={div.storedPolicy}>{div.storedPolicy}</div>
                            <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 truncate max-w-[160px]" title={div.resolvedPolicy}>{div.resolvedPolicy}</div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap gap-1">
                              {div.reasons.map((r, rIdx) => (
                                <span key={`reason-${r}-${rIdx}`} className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-bold">
                                  {REASON_LABELS[r] || r}
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {divergences.length > 80 && (
                    <div className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800">
                      Mostrando 80 de {divergences.length} divergencias. El botón de sincronización actualizará todas las {divergences.length} filas.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'suppliers' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSupplierFilter('ALL')}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      supplierFilter === 'ALL'
                        ? 'bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-800 dark:border-slate-100'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Todos ({suppliers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSupplierFilter('NO_POLICY')}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      supplierFilter === 'NO_POLICY'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                    }`}
                  >
                    Sin política ({suppliers.filter(s => !s.hasPolicy).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSupplierFilter('ALERTS')}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      supplierFilter === 'ALERTS'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                    }`}
                  >
                    Con observaciones
                  </button>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={supplierSearch}
                    onChange={e => setSupplierSearch(e.target.value)}
                    placeholder="Buscar laboratorio o RUT..."
                    className="pl-8 pr-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 w-56"
                  />
                </div>
              </div>

              {filteredSuppliers.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredSuppliers.map((sup, sIdx) => (
                    <div
                      key={`sup-${sup.supplierKey || 'unknown'}-${sIdx}`}
                      className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-2.5 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                              {sup.name || 'Proveedor sin razón social'}
                            </span>
                            {sup.formattedRut && (
                              <span className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold border ${
                                sup.rutValid
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                              }`}>
                                {sup.formattedRut} {sup.rutValid ? '· M11 OK' : '· RUT inválido'}
                              </span>
                            )}
                          </div>
                          {sup.altNames.length > 0 && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
                              También aparece como: {sup.altNames.join(', ')}
                            </p>
                          )}
                        </div>

                        {!sup.hasPolicy ? (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10px] font-bold shrink-0">
                            Sin política
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold shrink-0">
                            {sup.policyCount || 1} regla(s)
                          </span>
                        )}
                      </div>

                      {sup.policySummaries.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {sup.policySummaries.slice(0, 3).map((summary, i) => (
                            <span key={`pol-summary-${summary}-${i}`} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-medium">
                              {summary}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                        <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400 font-mono">
                          <span><strong className="text-slate-800 dark:text-slate-200">{sup.productCount}</strong> cat.</span>
                          <span><strong className="text-slate-800 dark:text-slate-200">{sup.lotCount}</strong> lotes</span>
                          <span><strong className="text-slate-800 dark:text-slate-200">{sup.totalUnits}</strong> u.</span>
                          {sup.urgentUnits > 0 && (
                            <span className="text-rose-600 dark:text-rose-400 font-bold">
                              {sup.urgentUnits} u. urgentes
                            </span>
                          )}
                          {sup.divergentCount > 0 && (
                            <span className="text-amber-600 dark:text-amber-400 font-bold">
                              {sup.divergentCount} div.
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSimulatorSupplierKey(sup.supplierKey);
                              setActiveTab('health');
                            }}
                            className="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900 text-indigo-700 dark:text-indigo-300 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Sliders className="w-3 h-3" />
                            <span>Simular</span>
                          </button>
                          {onJumpToMainWithSearch && (sup.name || sup.formattedRut) && (
                            <button
                              type="button"
                              onClick={() => {
                                onJumpToMainWithSearch(sup.rut || sup.name);
                                onClose();
                              }}
                              className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <span>Ver lotes</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                  No se encontraron proveedores con ese criterio.
                </div>
              )}
            </div>
          )}

          {activeTab === 'health' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Proveedores</span>
                  <span className="font-black font-mono text-sm text-slate-800 dark:text-slate-100">{healthReport.stats.totalSuppliers}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">RUT Inválidos</span>
                  <span className={`font-black font-mono text-sm ${healthReport.stats.invalidRutCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {healthReport.stats.invalidRutCount}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Prov. sin Política</span>
                  <span className={`font-black font-mono text-sm ${healthReport.stats.suppliersWithoutPolicy > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {healthReport.stats.suppliersWithoutPolicy}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">RUT Duplicados</span>
                  <span className={`font-black font-mono text-sm ${healthReport.stats.duplicatePolicyRuts > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {healthReport.stats.duplicatePolicyRuts}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">SKUs Huérfanos</span>
                  <span className={`font-black font-mono text-sm ${healthReport.stats.orphanSkuCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {healthReport.stats.orphanSkuCount}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Ítems sin Política</span>
                  <span className={`font-black font-mono text-sm ${healthReport.stats.itemsWithoutPolicy > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {healthReport.stats.itemsWithoutPolicy}
                  </span>
                </div>
              </div>

              {healthReport.issues.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {healthReport.issues.slice(0, 12).map((issue, iIdx) => (
                    <div
                      key={`issue-${issue.id}-${iIdx}`}
                      className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex items-start gap-2"
                    >
                      <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${
                        issue.severity === 'critical' ? 'text-rose-500' : issue.severity === 'warning' ? 'text-amber-500' : 'text-blue-500'
                      }`} />
                      <div className="min-w-0">
                        <span className="text-[10px] font-black uppercase text-slate-400 block">
                          {issue.table}
                        </span>
                        <p className="text-xs font-medium text-slate-700 dark:text-slate-300 leading-snug">
                          {issue.message}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Integridad saludable: sin inconsistencias en RUTs, políticas ni catálogo maestro.</span>
                </div>
              )}

              <PolicySimulatorPanel
                products={snapshot.products}
                policies={snapshot.policies}
                sampleItems={snapshot.items as InventoryItem[]}
                customAliases={customAliases}
                initialSupplierKey={simulatorSupplierKey}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
