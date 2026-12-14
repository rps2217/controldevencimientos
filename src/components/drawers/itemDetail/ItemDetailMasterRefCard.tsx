import React from 'react';
import { Link2 } from 'lucide-react';
import { MasterProductSummary } from '../../../utils/referenceResolver';

interface ItemDetailMasterRefCardProps {
  masterSummary: MasterProductSummary;
}

/**
 * Referencia al catálogo maestro en una sola línea compacta.
 * La descripción no se repite aquí: ya es el título de la ficha.
 * Solo se muestran proveedor/categoría cuando tienen valor.
 */
export const ItemDetailMasterRefCard: React.FC<ItemDetailMasterRefCardProps> = ({ masterSummary }) => {
  const provider = masterSummary.provider?.trim();
  const category = masterSummary.category?.trim();
  const hasCategory = Boolean(category) && category !== '-';

  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-blue-200/70 bg-blue-50/50 px-3 py-2.5 dark:border-blue-800/60 dark:bg-blue-950/30">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
        <Link2 className="h-3.5 w-3.5" />
      </span>
      <p className="min-w-0 text-sm leading-snug text-slate-600 dark:text-slate-300">
        <span className="font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">Catálogo maestro</span>
        {provider && (
          <span> · Proveedor <span className="font-semibold text-slate-800 dark:text-slate-100">{provider}</span></span>
        )}
        {hasCategory && (
          <span className="block text-xs text-slate-500 dark:text-slate-400">
            Familia / Categoría: {category}
          </span>
        )}
      </p>
    </div>
  );
};
