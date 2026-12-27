import React from 'react';
import { Eye, EyeOff, SlidersHorizontal, Copy, Check, Mail, ExternalLink } from 'lucide-react';
import { InventoryItem } from '../../../types';
import { findColumnBySemantic, getFieldLabel } from '../../../utils/columnAliases';
import { formatDisplayDate } from '../../../utils/dateCalculations';
import { EvaluatedFormatResult, getColumnFormatStyle, renderFormatRuleIcon } from '../../../utils/formatRulesEngine';
import {
  buildGuiaInternaGmailSearchUrl,
  buildGuiaInternaSearchQuery,
  isGuiaInternaHeader
} from '../../../utils/gmailSearch';

interface ItemDetailFieldsGridProps {
  product: InventoryItem;
  productKeys: string[];
  orderedKeys: string[];
  hiddenFields: Record<string, boolean>;
  showAllFields: boolean;
  isConfiguringFields: boolean;
  setShowAllFields: (show: boolean) => void;
  setIsConfiguringFields: (configuring: boolean) => void;
  toggleFieldVisibility: (key: string) => void;
  handleShowAllFields: () => void;
  customAliases?: Record<string, string[]>;
  formatResult?: EvaluatedFormatResult | null;
  isIncidencia?: boolean;
}

/**
 * Campos del registro en filas compactas (etiqueta a la izquierda, valor a la
 * derecha) en vez de tarjetas. Orden de lectura:
 * 1. Vencimiento: fecha de vencimiento, fecha de retiro, política y días.
 * 2. Resto de campos en el orden de la hoja, con identificadores al final.
 * SKU y Descripción no se repiten: ya están en la cabecera y el título.
 * Mes/Año no se repiten si hay fecha de vencimiento (redundantes).
 */
export const ItemDetailFieldsGrid: React.FC<ItemDetailFieldsGridProps> = ({
  product,
  productKeys,
  orderedKeys,
  hiddenFields,
  showAllFields,
  isConfiguringFields,
  setShowAllFields,
  setIsConfiguringFields,
  toggleFieldVisibility,
  handleShowAllFields,
  customAliases,
  formatResult,
  isIncidencia = false
}) => {
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);

  const handleCopyValue = (key: string, val: any) => {
    if (val === undefined || val === null) return;
    navigator.clipboard.writeText(String(val));
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const visibleKeys = orderedKeys.filter(k => !hiddenFields[k]);
  const shownKeys = showAllFields ? visibleKeys : visibleKeys.filter(k => {
    const v = product[k];
    return v !== undefined && v !== null && String(v).trim() !== '' && String(v).trim() !== '-';
  });

  const hiddenCount = productKeys.filter(k => hiddenFields[k]).length;
  const emptyCount = visibleKeys.length - shownKeys.length;

  const skuCol = findColumnBySemantic(orderedKeys, 'sku', customAliases);
  const descCol = findColumnBySemantic(orderedKeys, 'descripcion', customAliases);
  const fechaVcCol = findColumnBySemantic(orderedKeys, 'fecha_vc', customAliases);
  const mesCol = findColumnBySemantic(orderedKeys, 'mes', customAliases);
  const anioCol = findColumnBySemantic(orderedKeys, 'anio', customAliases);

  const vencimientoPriority = [
    fechaVcCol,
    findColumnBySemantic(orderedKeys, 'fecha_retiro', customAliases),
    findColumnBySemantic(orderedKeys, 'politica', customAliases),
    findColumnBySemantic(orderedKeys, 'dias_retiro', customAliases)
      || findColumnBySemantic(orderedKeys, 'dias_anticipacion', customAliases),
  ].filter((value): value is string => Boolean(value));

  const isIdentifierKey = (key: string) =>
    key === findColumnBySemantic(orderedKeys, 'id', customAliases) || /^cu_vc$/i.test(key);

  const deduped = new Set<string>([skuCol, descCol].filter((v): v is string => Boolean(v)));
  if (fechaVcCol) {
    if (mesCol) deduped.add(mesCol);
    if (anioCol) deduped.add(anioCol);
  }

  const vencimientoKeys = vencimientoPriority.filter(k => shownKeys.includes(k));
  const restKeys = shownKeys.filter(k => !vencimientoKeys.includes(k) && !deduped.has(k));
  const regularKeys = restKeys.filter(k => !isIdentifierKey(k));
  const identifierKeys = restKeys.filter(k => isIdentifierKey(k));

  const renderFieldRow = (key: string) => {
    const rawVal = product[key];
    const isDate = /fecha|vencimiento|retiro/i.test(key) && !/dias|d[ií]as|cant/i.test(key);
    const displayVal = (rawVal === undefined || rawVal === null || String(rawVal).trim() === '')
      ? '-'
      : isDate
        ? formatDisplayDate(rawVal)
        : String(rawVal);
    const isCopied = copiedKey === key;
    const fieldStyle = getColumnFormatStyle(formatResult, key, productKeys, customAliases);
    const isGuiaField = isIncidencia && isGuiaInternaHeader(key);
    const skuValue = isGuiaField && skuCol ? product[skuCol] : undefined;
    const gmailSearchUrl = isGuiaField ? buildGuiaInternaGmailSearchUrl(rawVal, skuValue) : null;
    const gmailSearchQuery = isGuiaField && gmailSearchUrl ? buildGuiaInternaSearchQuery(rawVal, skuValue) : null;

    return (
      <div
        key={key}
        className="group flex items-baseline justify-between gap-3 border-b border-slate-100 py-2.5 last:border-0 dark:border-slate-800"
      >
        <span className="flex shrink-0 items-center gap-1 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400" title={getFieldLabel(key, customAliases)}>
          {fieldStyle?.icon && (
            <span style={{ color: fieldStyle.textColor || 'currentColor' }} className="shrink-0">
              {renderFormatRuleIcon(fieldStyle.icon, 'w-3 h-3')}
            </span>
          )}
          <span className="truncate">{getFieldLabel(key, customAliases)}</span>
        </span>
        {gmailSearchUrl && gmailSearchQuery ? (
          <div className="min-w-0 flex-1 flex justify-end">
            <a
              href={gmailSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-sm font-mono font-bold border border-rose-200 dark:border-rose-800/80 bg-rose-50/80 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors max-w-full"
              title={`Buscar "${gmailSearchQuery}" en Gmail`}
            >
              <Mail className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
              <span className="truncate underline decoration-rose-300 dark:decoration-rose-700 underline-offset-2">{String(rawVal).trim()}</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-70 shrink-0" />
            </a>
          </div>
        ) : (
          <span
            style={fieldStyle ? {
              color: fieldStyle.textColor,
              fontWeight: fieldStyle.bold ? 700 : undefined,
              fontStyle: fieldStyle.italic ? 'italic' : undefined
            } : undefined}
            className={
              'min-w-0 flex-1 break-words text-right text-base font-semibold select-text ' +
              (!fieldStyle?.textColor ? 'text-slate-800 dark:text-slate-100 ' : '') +
              (fieldStyle?.backgroundColor ? 'rounded-md px-1.5 py-0.5 ' : '')
            }
          >
            {fieldStyle?.backgroundColor && (
              <span
                aria-hidden="true"
                className="mr-1 inline-block h-2 w-2 rounded-full align-middle"
                style={{ backgroundColor: fieldStyle.backgroundColor }}
              />
            )}
            {displayVal}
          </span>
        )}
        {rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== '' && (
          <button
            type="button"
            onClick={() => handleCopyValue(key, rawVal)}
            className="shrink-0 rounded-md p-1.5 text-slate-400 opacity-0 transition-opacity hover:bg-blue-50 hover:text-blue-600 group-hover:opacity-100 dark:hover:bg-blue-900/40"
            title="Copiar valor"
            aria-label={'Copiar ' + getFieldLabel(key, customAliases)}
          >
            {isCopied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
          </button>
        )}
      </div>
    );
  };

  const renderSection = (title: string | null, keys: string[]) => {
    if (keys.length === 0) return null;
    return (
      <div>
        {title && (
          <h4 className="pb-1.5 text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
            {title}
          </h4>
        )}
        {keys.map(renderFieldRow)}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Control Bar */}
      <div className="flex items-center justify-between gap-2 px-1 py-1">
        <span className="whitespace-nowrap text-sm font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          Campos del registro ({shownKeys.length})
        </span>

        <div className="flex shrink-0 items-center gap-1.5">
          {emptyCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllFields(!showAllFields)}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-300"
              title={showAllFields ? 'Ocultar campos vacíos' : 'Mostrar campos sin información'}
            >
              {showAllFields ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              <span>{showAllFields ? 'Solo con datos' : '+' + emptyCount + ' vacíos'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsConfiguringFields(!isConfiguringFields)}
            className={
              'flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ' +
              (isConfiguringFields
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-300')
            }
            title="Configurar visibilidad de campos"
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>Configurar</span>
          </button>
        </div>
      </div>

      {/* Field Configuration Mode Panel */}
      {isConfiguringFields && (
        <div className="animate-in fade-in-50 space-y-2 rounded-2xl border border-blue-200 bg-blue-50/60 p-3 duration-150 dark:border-blue-800/60 dark:bg-blue-950/40">
          <div className="flex items-center justify-between text-xs font-bold text-blue-900 dark:text-blue-200">
            <span>Visibilidad de campos ({productKeys.length - hiddenCount}/{productKeys.length})</span>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={handleShowAllFields}
                className="text-[11px] text-blue-600 hover:underline dark:text-blue-400"
              >
                Restablecer todos
              </button>
            )}
          </div>
          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto p-1">
            {orderedKeys.map(key => {
              const isHidden = !!hiddenFields[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleFieldVisibility(key)}
                  className={
                    'flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all ' +
                    (isHidden
                      ? 'border-slate-200 bg-slate-100 text-slate-400 line-through dark:border-slate-700 dark:bg-slate-800'
                      : 'border-blue-200 bg-white text-slate-800 shadow-2xs dark:border-blue-800 dark:bg-slate-700 dark:text-slate-100')
                  }
                >
                  {isHidden ? <EyeOff className="h-2.5 w-2.5 text-slate-400" /> : <Eye className="h-2.5 w-2.5 text-blue-500" />}
                  <span>{getFieldLabel(key, customAliases)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Fields, ordered for reading */}
      {renderSection('Vencimiento', vencimientoKeys)}
      {renderSection(null, regularKeys)}
      {renderSection('Identificadores', identifierKeys)}
      {showAllFields && (skuCol || descCol) && (
        <p className="px-1 text-[11px] text-slate-400 dark:text-slate-500">
          SKU y descripción se muestran en la cabecera de la ficha.
        </p>
      )}
    </div>
  );
};
