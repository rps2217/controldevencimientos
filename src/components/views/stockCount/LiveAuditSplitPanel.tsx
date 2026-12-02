import React, { useMemo, useState } from 'react';
import { CheckCircle2, ArrowUpRight, Search } from 'lucide-react';
import { StockCountReconciliationItem } from '../../../types';
import { ReconciliationMetrics } from '../../../utils/countAggregation';
import { formatLocaleNumber } from '../../../utils/pureCalculations';

interface LiveAuditSplitPanelProps {
  reconciliation: StockCountReconciliationItem[];
  metrics: ReconciliationMetrics;
  onSelectSkuToCount: (sku: string) => void;
  onOpenFullReconciliation: () => void;
}

/**
 * Panel lateral de cuadratura en vivo para escritorio (solo en modo DOCUMENT;
 * nunca se muestra en conteo a ciegas BLIND para evitar sesgos).
 */
export const LiveAuditSplitPanel: React.FC<LiveAuditSplitPanelProps> = ({
  reconciliation,
  metrics,
  onSelectSkuToCount,
  onOpenFullReconciliation,
}) => {
  const [filterMode, setFilterMode] = useState<'ALL' | 'DIF' | 'CUADRADO'>('DIF');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reconciliation
      .filter(r => {
        if (filterMode === 'DIF' && r.diferencia === 0) return false;
        if (filterMode === 'CUADRADO' && r.diferencia !== 0) return false;
        if (!q) return true;
        return r.sku.toLowerCase().includes(q) || r.descripcion.toLowerCase().includes(q);
      })
      .slice(0, 60);
  }, [reconciliation, filterMode, search]);

  return (
    <aside className="hidden xl:flex w-[380px] 2xl:w-[430px] shrink-0 flex-col bg-slate-50 dark:bg-slate-900/95 border-l border-slate-200 dark:border-slate-800 overflow-hidden">
      <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-white dark:bg-slate-900">
        <div className="min-w-0">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Cuadratura en Vivo</span>
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            Comparativa automática contra documento
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenFullReconciliation}
          className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
        >
          <span>Mesa Completa</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Live Metrics Grid */}
      <div className="grid grid-cols-3 gap-2 p-3 border-b border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60">
        <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900/60">
          <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300 block">Físico</span>
          <span className="text-sm font-mono tabular-nums font-extrabold text-blue-900 dark:text-blue-100">
            {formatLocaleNumber(metrics.totalContado)}
          </span>
        </div>
        <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Teórico</span>
          <span className="text-sm font-mono tabular-nums font-extrabold text-slate-800 dark:text-slate-100">
            {formatLocaleNumber(metrics.totalTeorico)}
          </span>
        </div>
        <div className={`p-2 rounded-xl border ${
          metrics.diferenciaNeta === 0
            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
            : metrics.diferenciaNeta > 0
            ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-300'
            : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
        }`}>
          <span className="text-[10px] font-bold block">Dif. Neta</span>
          <span className="text-sm font-mono tabular-nums font-extrabold">
            {metrics.diferenciaNeta > 0 ? '+' : ''}{formatLocaleNumber(metrics.diferenciaNeta)}
          </span>
        </div>
      </div>

      {/* Filter Strip */}
      <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center gap-1 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl">
          {[
            { id: 'DIF' as const, label: `Diferencias (${metrics.faltantes + metrics.sobrantes})` },
            { id: 'CUADRADO' as const, label: `Cuadrados (${metrics.cuadrados})` },
            { id: 'ALL' as const, label: `Todos (${reconciliation.length})` }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`flex-1 py-1 px-1.5 rounded-lg text-[10px] font-bold transition-colors cursor-pointer truncate ${
                filterMode === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar SKU o descripción..."
            className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Scrollable Items */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            {filterMode === 'DIF'
              ? '¡Sin diferencias pendientes por ahora!'
              : 'Sin coincidencias para este filtro.'}
          </div>
        ) : (
          filtered.map(row => (
            <button
              key={row.itemKey}
              type="button"
              onClick={() => onSelectSkuToCount(row.sku)}
              className="w-full text-left p-2.5 rounded-xl bg-white dark:bg-slate-800/80 hover:bg-blue-50/50 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 transition-colors cursor-pointer flex items-center justify-between gap-2"
              title="Clic para sumar +1 unidad a este SKU"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">{row.sku}</span>
                  <span className="text-[10px] font-mono tabular-nums text-slate-400">
                    {row.contado}/{row.teorico}
                  </span>
                </div>
                <p className="text-[11px] text-slate-700 dark:text-slate-200 truncate mt-0.5">{row.descripcion}</p>
              </div>

              <span className={`font-mono tabular-nums text-xs font-extrabold px-2 py-0.5 rounded-lg shrink-0 ${
                row.diferencia === 0
                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                  : row.diferencia > 0
                  ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                  : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
              }`}>
                {row.diferencia > 0 ? `+${row.diferencia}` : row.diferencia}
              </span>
            </button>
          ))
        )}
      </div>
    </aside>
  );
};
