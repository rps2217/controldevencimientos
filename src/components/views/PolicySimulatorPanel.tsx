import React, { useEffect, useMemo, useState } from 'react';
import { Sliders, ListOrdered, ArrowDown, ArrowUp, AlertTriangle, CheckCircle2, Layers, Download } from 'lucide-react';
import type { InventoryItem, SheetRecord } from '../../types';
import {
  buildLocalRelationalSnapshot,
  simulatePolicyChange,
  buildFefoWithdrawalQueue,
  type FefoBucket
} from '../../utils/localRelationalStore';
import type { WithdrawalCalculationMode } from '../../utils/pureCalculations';
import { normalizeCleanText } from '../../utils/textNormalization';
import { exportToExcel } from '../../utils/exportUtils';

interface PolicySimulatorPanelProps {
  products: SheetRecord[];
  policies: SheetRecord[];
  sampleItems: InventoryItem[];
  customAliases?: Record<string, string[]>;
  initialTab?: 'simulator' | 'fefo';
  initialSupplierKey?: string;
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

export const PolicySimulatorPanel: React.FC<PolicySimulatorPanelProps> = ({
  products,
  policies,
  sampleItems,
  customAliases,
  initialTab = 'simulator',
  initialSupplierKey = ''
}) => {
  const [activeTab, setActiveTab] = useState<'simulator' | 'fefo'>(initialTab);
  const [selectedSupplierKey, setSelectedSupplierKey] = useState<string>(initialSupplierKey);
  const [selectedFamily, setSelectedFamily] = useState<string>('');
  const [newDays, setNewDays] = useState<number>(60);
  const [newMode, setNewMode] = useState<WithdrawalCalculationMode>('exact_days');
  const [selectedBucket, setSelectedBucket] = useState<FefoBucket | 'ALL'>('ALL');

  useEffect(() => {
    if (initialSupplierKey) {
      setSelectedSupplierKey(initialSupplierKey);
      setActiveTab('simulator');
    }
  }, [initialSupplierKey]);

  const snapshot = useMemo(() => {
    return buildLocalRelationalSnapshot({
      products,
      policies,
      items: sampleItems,
      customAliases
    });
  }, [products, policies, sampleItems, customAliases]);

  const families = useMemo(() => {
    const set = new Set<string>();
    snapshot.resolvedItems.forEach(entry => {
      if (entry.family) set.add(entry.family);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [snapshot]);

  const selectedSupplier = useMemo(() => {
    if (!selectedSupplierKey) return null;
    return snapshot.suppliers.find(
      s => (s.rut || `NAME::${normalizeCleanText(s.name)}`) === selectedSupplierKey || (s.rut || `NAME::${s.name}`) === selectedSupplierKey
    ) || null;
  }, [snapshot, selectedSupplierKey]);

  const simulation = useMemo(() => {
    if (!selectedSupplier && !selectedFamily) return null;
    return simulatePolicyChange(snapshot, {
      targetRut: selectedSupplier?.rut || undefined,
      targetProvider: selectedSupplier && !selectedSupplier.rut ? selectedSupplier.name : undefined,
      targetFamily: selectedFamily || undefined,
      newDiasRetiro: Math.max(0, newDays),
      newCalculationMode: newMode
    });
  }, [snapshot, selectedSupplier, selectedFamily, newDays, newMode]);

  const fefoQueue = useMemo(() => {
    return buildFefoWithdrawalQueue(snapshot);
  }, [snapshot]);

  const filteredFefoEntries = useMemo(() => {
    return selectedBucket === 'ALL'
      ? fefoQueue.entries
      : fefoQueue.entries.filter(e => e.bucket === selectedBucket);
  }, [fefoQueue, selectedBucket]);

  const visibleFefoEntries = useMemo(() => {
    return filteredFefoEntries.slice(0, 20);
  }, [filteredFefoEntries]);

  const handleExportFefoExcel = async () => {
    if (filteredFefoEntries.length === 0) return;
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
    const rows: SheetRecord[] = filteredFefoEntries.map(e => ({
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

  if (sampleItems.length === 0) return null;

  return (
    <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Motor Relacional Local — Simulador & Cola FEFO
            </h5>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Cruce instantáneo en memoria sobre Google Sheets (sin base externa).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setActiveTab('simulator')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'simulator'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Sliders className="w-3 h-3" />
            <span>Simulador</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('fefo')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'fefo'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ListOrdered className="w-3 h-3" />
            <span>Cola FEFO</span>
          </button>
        </div>
      </div>

      {activeTab === 'simulator' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
                Proveedor / Laboratorio
              </label>
              <select
                value={selectedSupplierKey}
                onChange={e => setSelectedSupplierKey(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
              >
                <option value="">Todos los proveedores</option>
                {snapshot.suppliers.map((s, sIdx) => {
                  const key = s.rut || `NAME::${normalizeCleanText(s.name)}`;
                  return (
                    <option key={`${key}-${sIdx}`} value={key}>
                      {s.name || s.formattedRut}{s.formattedRut ? ` (${s.formattedRut})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
                Familia / Categoría
              </label>
              <select
                value={selectedFamily}
                onChange={e => setSelectedFamily(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
              >
                <option value="">Todas las familias</option>
                {families.map((f, fIdx) => (
                  <option key={`${f}-${fIdx}`} value={f}>{f}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
                Nuevos Días de Retiro
              </label>
              <input
                type="number"
                min={0}
                max={365}
                value={newDays}
                onChange={e => setNewDays(Math.max(0, parseInt(e.target.value, 10) || 0))}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
                Modo de Cálculo
              </label>
              <select
                value={newMode}
                onChange={e => setNewMode(e.target.value as WithdrawalCalculationMode)}
                className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
              >
                <option value="exact_days">Días exactos</option>
                <option value="end_of_month">Fin de mes</option>
                <option value="calendar_months">Meses calendario</option>
              </select>
            </div>
          </div>

          {!simulation ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 rounded-xl px-3 py-2.5">
              Selecciona un proveedor o una familia para simular en seco cuántos SKUs, lotes y unidades cambiarían su fecha de retiro antes de editar Google Sheets.
            </p>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Registros</span>
                  <span className="font-black text-sm font-mono text-slate-800 dark:text-slate-100">{simulation.affectedRows}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Unidades</span>
                  <span className="font-black text-sm font-mono text-slate-800 dark:text-slate-100">{simulation.affectedUnits}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">SKUs Únicos</span>
                  <span className="font-black text-sm font-mono text-indigo-700 dark:text-indigo-300">{simulation.affectedSkus}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Pasan a Urgente</span>
                  <span className={`font-black text-sm font-mono ${simulation.newlyUrgentCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {simulation.newlyUrgentCount}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Δ Promedio</span>
                  <span className="font-black text-sm font-mono text-slate-800 dark:text-slate-100 flex items-center gap-1">
                    {simulation.averageDeltaDays < 0 && <ArrowDown className="w-3.5 h-3.5 text-rose-500" />}
                    {simulation.averageDeltaDays > 0 && <ArrowUp className="w-3.5 h-3.5 text-emerald-500" />}
                    {simulation.averageDeltaDays > 0 ? `+${simulation.averageDeltaDays}d` : `${simulation.averageDeltaDays}d`}
                  </span>
                </div>
              </div>

              {simulation.samples.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 uppercase font-bold">
                      <tr>
                        <th className="px-2.5 py-1.5">SKU</th>
                        <th className="px-2.5 py-1.5">Lote</th>
                        <th className="px-2.5 py-1.5">Producto</th>
                        <th className="px-2.5 py-1.5">Vto</th>
                        <th className="px-2.5 py-1.5">Retiro Actual</th>
                        <th className="px-2.5 py-1.5">Retiro Simulado</th>
                        <th className="px-2.5 py-1.5 text-right">Δ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {simulation.samples.map((row, idx) => (
                        <tr key={`${row.sku}-${row.lot}-${idx}`} className="text-slate-700 dark:text-slate-200">
                          <td className="px-2.5 py-1.5 font-mono font-bold">{row.sku}</td>
                          <td className="px-2.5 py-1.5 font-mono text-slate-500">{row.lot}</td>
                          <td className="px-2.5 py-1.5 truncate max-w-[180px]">{row.description}</td>
                          <td className="px-2.5 py-1.5 font-mono">{row.expiryDisplay}</td>
                          <td className="px-2.5 py-1.5 font-mono">{row.previousRetiroDisplay}</td>
                          <td className="px-2.5 py-1.5 font-mono font-bold text-indigo-700 dark:text-indigo-300">{row.nextRetiroDisplay}</td>
                          <td className={`px-2.5 py-1.5 font-mono font-bold text-right ${
                            row.deltaDays < 0 ? 'text-rose-600 dark:text-rose-400' : row.deltaDays > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                          }`}>
                            {row.deltaDays > 0 ? `+${row.deltaDays}d` : `${row.deltaDays}d`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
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

            <button
              type="button"
              onClick={() => void handleExportFefoExcel()}
              disabled={filteredFefoEntries.length === 0}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              title="Exporta a Excel la Cola FEFO filtrada"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar Excel ({filteredFefoEntries.length})</span>
            </button>
          </div>

          {visibleFefoEntries.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 uppercase font-bold">
                  <tr>
                    <th className="px-2.5 py-1.5">Retiro</th>
                    <th className="px-2.5 py-1.5">Vto</th>
                    <th className="px-2.5 py-1.5">SKU</th>
                    <th className="px-2.5 py-1.5">Lote</th>
                    <th className="px-2.5 py-1.5">Producto</th>
                    <th className="px-2.5 py-1.5 text-right">Cant.</th>
                    <th className="px-2.5 py-1.5">Acción Recomendada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleFefoEntries.map((entry, idx) => (
                    <tr key={`${entry.sku}-${entry.lot}-${idx}`} className="text-slate-700 dark:text-slate-200">
                      <td className="px-2.5 py-1.5 font-mono font-bold whitespace-nowrap">
                        {entry.retiroDisplay}
                        {entry.daysToRetiro !== null && (
                          <span className={`ml-1 text-[10px] ${entry.daysToRetiro < 0 ? 'text-rose-600' : entry.daysToRetiro <= 7 ? 'text-orange-600' : 'text-slate-400'}`}>
                            ({entry.daysToRetiro < 0 ? `${entry.daysToRetiro}d` : `+${entry.daysToRetiro}d`})
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 py-1.5 font-mono whitespace-nowrap">{entry.expiryDisplay}</td>
                      <td className="px-2.5 py-1.5 font-mono font-bold">{entry.sku}</td>
                      <td className="px-2.5 py-1.5 font-mono text-slate-500">{entry.lot}</td>
                      <td className="px-2.5 py-1.5 truncate max-w-[180px]">{entry.description}</td>
                      <td className="px-2.5 py-1.5 font-mono text-right">{entry.qty}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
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
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No hay registros en el tramo FEFO seleccionado.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
