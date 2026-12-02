import React from 'react';
import { ItemStatusResult } from '../../../utils/dateCalculations';
import { Clock, CheckCircle2, AlertCircle, Handshake, Trash2, Flame } from 'lucide-react';

interface ItemDetailStatusBannerProps {
  status: ItemStatusResult;
  detailMode: 'vencimiento' | 'incidencia' | 'catalogo' | 'politica';
  onDraftCanje?: () => void;
  onRegisterMerma?: () => void;
  onOpenDrainageReport?: () => void;
}

export const ItemDetailStatusBanner: React.FC<ItemDetailStatusBannerProps> = ({
  status,
  detailMode,
  onDraftCanje,
  onRegisterMerma,
  onOpenDrainageReport
}) => {
  if (detailMode !== 'vencimiento') return null;

  const isDanger = status.code === 'EXPIRED' || status.code === 'RETIRE_NOW';
  const isWarning = status.code === 'UPCOMING' || status.code === 'DRAINAGE_PM';

  const showCanjeAction = status.actionType === 'CANJE_PROVEEDOR' && (isDanger || isWarning) && Boolean(onDraftCanje);
  const showMermaAction = status.actionType === 'MERMA_DIRECTA' && isDanger && Boolean(onRegisterMerma);
  const showDrainageAction = status.actionType === 'VENTA_DRENAJE' && status.code === 'DRAINAGE_PM' && Boolean(onOpenDrainageReport);

  return (
    <div className={`p-4 rounded-2xl border ${status.color} shadow-xs`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isDanger ? (
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
          ) : isWarning ? (
            <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          )}
          <div>
            <h4 className="font-bold text-sm">
              {status.label}
            </h4>
            {status.daysToRetire !== null && status.daysToRetire !== undefined && (
              <p className="text-xs opacity-80 mt-0.5">
                {status.daysToRetire < 0
                  ? `Vencido hace ${Math.abs(status.daysToRetire)} días`
                  : status.daysToRetire === 0
                  ? 'Retiro inmediato hoy'
                  : `${status.daysToRetire} días restantes para retiro`}
              </p>
            )}
          </div>
        </div>
        {status.actionLabel && (
          <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-lg border ${status.actionColor}`}>
            {status.actionLabel}
          </span>
        )}
      </div>

      {(showCanjeAction || showMermaAction || showDrainageAction) && (
        <div className="mt-3 pt-2.5 border-t border-current/15 flex flex-wrap items-center gap-2">
          {showCanjeAction && (
            <button
              type="button"
              onClick={onDraftCanje}
              className="flex-1 min-w-[160px] py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Handshake className="w-3.5 h-3.5 shrink-0" />
              <span>Generar Borrador Canje</span>
            </button>
          )}
          {showMermaAction && (
            <button
              type="button"
              onClick={onRegisterMerma}
              className="flex-1 min-w-[160px] py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>Registrar Merma Directa</span>
            </button>
          )}
          {showDrainageAction && (
            <button
              type="button"
              onClick={onOpenDrainageReport}
              className="flex-1 min-w-[160px] py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Flame className="w-3.5 h-3.5 shrink-0" />
              <span>Generar Reporte Drenaje</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
