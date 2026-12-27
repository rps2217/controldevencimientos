import React from 'react';
import { ShieldCheck, AlertTriangle, Plus, Info } from 'lucide-react';
import { ResolvedItemPolicyInfo } from '../../../utils/referenceResolver';

interface ItemFormPolicyCardProps {
  resolvedPolicyInfo: ResolvedItemPolicyInfo;
  onApplyResolvedPolicy: () => void;
}

const MATCH_LEVEL_LABELS: Record<string, string> = {
  sku_override: 'Regla por SKU',
  provider_family: 'RUT/Prov + Familia',
  provider_rut: 'RUT proveedor',
  provider_name: 'Nombre proveedor',
  family: 'Familia / Categoría',
  policy_text: 'Texto de política',
  product_catalog: 'Catálogo maestro',
  item_form: 'Valor del formulario',
  none: 'Sin coincidencia'
};

const CALC_MODE_LABELS: Record<string, string> = {
  exact_days: 'Días exactos',
  end_of_month: 'Fin de mes',
  calendar_months: 'Meses calendario'
};

const ACTION_TYPE_LABELS: Record<string, string> = {
  CANJE: 'Canje proveedor',
  MERMA: 'Merma / Sin canje',
  SIN_POLITICA: 'Sin política'
};

export const ItemFormPolicyCard: React.FC<ItemFormPolicyCardProps> = ({
  resolvedPolicyInfo,
  onApplyResolvedPolicy
}) => {
  const isMissingPolicy = !resolvedPolicyInfo.hasExplicitPolicy || resolvedPolicyInfo.actionType === 'SIN_POLITICA';
  const isMerma = resolvedPolicyInfo.actionType === 'MERMA';

  const containerTone = isMissingPolicy
    ? 'from-amber-50/95 via-orange-50/75 to-yellow-50/80 dark:from-amber-950/40 dark:via-orange-950/30 dark:to-yellow-950/30 border-amber-300/90 dark:border-amber-800/80'
    : isMerma
      ? 'from-rose-50/95 via-red-50/75 to-orange-50/70 dark:from-rose-950/40 dark:via-red-950/30 dark:to-orange-950/25 border-rose-200/90 dark:border-rose-800/80'
      : 'from-teal-50/90 via-emerald-50/70 to-blue-50/80 dark:from-teal-950/40 dark:via-emerald-950/30 dark:to-blue-950/30 border-teal-200/90 dark:border-teal-800/80';

  const iconTone = isMissingPolicy
    ? 'bg-amber-500 text-white'
    : isMerma
      ? 'bg-rose-600 text-white'
      : 'bg-teal-600 text-white';

  const badgeTone = isMissingPolicy
    ? 'text-amber-900 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/60 border-amber-200 dark:border-amber-800'
    : isMerma
      ? 'text-rose-900 dark:text-rose-200 bg-rose-100 dark:bg-rose-900/60 border-rose-200 dark:border-rose-800'
      : 'text-teal-800 dark:text-teal-300 bg-teal-100 dark:bg-teal-900/60 border-teal-200 dark:border-teal-800';

  const cellBorder = isMissingPolicy
    ? 'border-amber-200/80 dark:border-amber-900/50'
    : isMerma
      ? 'border-rose-100 dark:border-rose-900/50'
      : 'border-teal-100 dark:border-teal-900/50';

  const daysTextTone = isMissingPolicy
    ? 'text-amber-700 dark:text-amber-300'
    : isMerma
      ? 'text-rose-700 dark:text-rose-300'
      : 'text-teal-700 dark:text-teal-300';

  const matchLabel = MATCH_LEVEL_LABELS[resolvedPolicyInfo.matchLevel] || resolvedPolicyInfo.sourceDescription;
  const calcModeLabel = CALC_MODE_LABELS[resolvedPolicyInfo.calculationMode] || 'Días exactos';
  const actionLabel = ACTION_TYPE_LABELS[resolvedPolicyInfo.actionType] || resolvedPolicyInfo.actionType;
  const warnings = resolvedPolicyInfo.warnings || [];

  return (
    <div className={`p-3.5 bg-gradient-to-r border rounded-2xl shadow-xs ${containerTone}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-xs mt-0.5 ${iconTone}`}>
            {isMissingPolicy ? <AlertTriangle className="w-4.5 h-4.5" /> : <ShieldCheck className="w-4.5 h-4.5" />}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded font-mono border ${badgeTone}`}>
                {actionLabel}
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700">
                Cruce: {matchLabel}
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 border border-slate-200/80 dark:border-slate-700">
                {calcModeLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className={`bg-white/90 dark:bg-slate-800/90 p-2 rounded-xl border ${cellBorder}`}>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Política Comercial</span>
                <span className="font-bold text-slate-800 dark:text-slate-100 truncate block mt-0.5" title={resolvedPolicyInfo.policy}>
                  {resolvedPolicyInfo.policy}
                </span>
              </div>

              <div className={`bg-white/90 dark:bg-slate-800/90 p-2 rounded-xl border ${cellBorder}`}>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Días de Anticipación</span>
                <span className={`font-bold block mt-0.5 font-mono ${daysTextTone}`}>
                  {isMissingPolicy
                    ? `${resolvedPolicyInfo.diasRetiro} d (referencia)`
                    : `${resolvedPolicyInfo.diasRetiro} días de retiro`}
                </span>
              </div>

              <div className={`bg-white/90 dark:bg-slate-800/90 p-2 rounded-xl border ${cellBorder}`}>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Fecha Retiro Calc.</span>
                <span className="font-bold text-blue-700 dark:text-blue-300 block mt-0.5 font-mono">
                  {resolvedPolicyInfo.fechaRetiroDisplay}
                </span>
              </div>
            </div>

            {warnings.length > 0 && (
              <div className="space-y-1 pt-0.5">
                {warnings.map((warning, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-1.5 text-[11px] font-medium text-amber-900 dark:text-amber-200 bg-amber-100/75 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 px-2.5 py-1.5 rounded-lg"
                  >
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <span>{warning}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onApplyResolvedPolicy}
          disabled={isMissingPolicy && resolvedPolicyInfo.fechaRetiroDisplay === '-'}
          className={`shrink-0 text-xs font-bold px-3 py-1.5 rounded-xl border transition-all flex items-center gap-1 mt-0.5 ${
            isMissingPolicy && resolvedPolicyInfo.fechaRetiroDisplay === '-'
              ? 'text-slate-400 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 cursor-not-allowed'
              : 'text-teal-700 dark:text-teal-300 hover:text-teal-900 dark:hover:text-teal-100 bg-white dark:bg-slate-800 border-teal-200 dark:border-teal-800 hover:shadow-xs cursor-pointer'
          }`}
          title={
            isMissingPolicy
              ? 'Sin política explícita configurada; solo se copiará la fecha referencial si existe vencimiento.'
              : 'Rellena la política y calcula la fecha de retiro de acuerdo al maestro de políticas'
          }
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Aplicar a Formulario</span>
          <span className="sm:hidden">Aplicar</span>
        </button>
      </div>
    </div>
  );
};

