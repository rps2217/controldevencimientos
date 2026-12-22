import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  Lock,
  RotateCcw,
  Search,
  Sparkles,
  X
} from 'lucide-react';
import { ColumnSchema, TableFormConfig } from '../../../types';
import {
  isFormFieldAutoCalculated,
  isFrcEssentialField,
  orderFormHeaders
} from '../../../utils/dynamicFormRules';

interface ItemFormFieldCustomizerProps {
  sheetTitle: string;
  allHeaders: string[];
  schemaMap?: Record<string, ColumnSchema>;
  canExpire: boolean;
  canLogEvents: boolean;
  formData: Record<string, string>;
  initialConfig?: TableFormConfig;
  onSave: (config: TableFormConfig) => void;
  onCancel: () => void;
}

export const ItemFormFieldCustomizer: React.FC<ItemFormFieldCustomizerProps> = ({
  sheetTitle,
  allHeaders,
  schemaMap,
  canExpire,
  canLogEvents,
  formData,
  initialConfig,
  onSave,
  onCancel
}) => {
  const [orderedHeaders, setOrderedHeaders] = useState<string[]>(() =>
    orderFormHeaders(allHeaders, initialConfig?.fieldOrder)
  );
  const [hiddenSet, setHiddenSet] = useState<Set<string>>(
    () => new Set(initialConfig?.hiddenFields || [])
  );
  const [filterQuery, setFilterQuery] = useState('');

  const isFrcContext = canLogEvents || /frc|incidenc|evento/i.test(sheetTitle);

  const fieldMetaMap = useMemo(() => {
    const map = new Map<
      string,
      {
        label: string;
        isAutoCalc: boolean;
        isLockedRequired: boolean;
        hasValue: boolean;
      }
    >();
    allHeaders.forEach(h => {
      const colSchema = schemaMap?.[h];
      const isAutoCalc = isFormFieldAutoCalculated(h, colSchema, canExpire);
      const isLockedRequired = Boolean((colSchema?.isKey || colSchema?.required) && !isAutoCalc);
      const val = String(formData[h] || '').trim();
      map.set(h, {
        label: colSchema?.label?.trim() || h,
        isAutoCalc,
        isLockedRequired,
        hasValue: val !== ''
      });
    });
    return map;
  }, [allHeaders, schemaMap, canExpire, formData]);

  const displayedHeaders = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return orderedHeaders;
    return orderedHeaders.filter(h => {
      const meta = fieldMetaMap.get(h);
      return (
        h.toLowerCase().includes(q) ||
        (meta?.label.toLowerCase().includes(q) ?? false)
      );
    });
  }, [orderedHeaders, filterQuery, fieldMetaMap]);

  const visibleCount = useMemo(
    () =>
      orderedHeaders.filter(h => {
        const meta = fieldMetaMap.get(h);
        return meta?.isLockedRequired || !hiddenSet.has(h);
      }).length,
    [orderedHeaders, hiddenSet, fieldMetaMap]
  );

  const handleToggleField = (header: string) => {
    const meta = fieldMetaMap.get(header);
    if (meta?.isLockedRequired) return;
    setHiddenSet(prev => {
      const next = new Set(prev);
      if (next.has(header)) {
        next.delete(header);
      } else {
        next.add(header);
      }
      return next;
    });
  };

  const handleMove = (header: string, direction: -1 | 1) => {
    setOrderedHeaders(prev => {
      const idx = prev.indexOf(header);
      if (idx === -1) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
      return next;
    });
  };

  const handleShowAll = () => {
    setHiddenSet(new Set());
  };

  const handlePresetFrcEssentials = () => {
    const nextHidden = new Set<string>();
    orderedHeaders.forEach(h => {
      const meta = fieldMetaMap.get(h);
      if (meta?.isLockedRequired) return;
      if (!isFrcEssentialField(h)) {
        nextHidden.add(h);
      }
    });
    setHiddenSet(nextHidden);
  };

  const handleResetOrder = () => {
    setOrderedHeaders([...allHeaders]);
  };

  const handleApply = () => {
    const sanitizedHidden = orderedHeaders.filter(h => {
      const meta = fieldMetaMap.get(h);
      return hiddenSet.has(h) && !meta?.isLockedRequired;
    });
    const isDefaultOrder =
      orderedHeaders.length === allHeaders.length &&
      orderedHeaders.every((h, idx) => h === allHeaders[idx]);

    onSave({
      hiddenFields: sanitizedHidden,
      fieldOrder: isDefaultOrder ? undefined : orderedHeaders
    });
  };

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      {/* Body */}
      <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1">
        <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/70 flex items-start justify-between gap-3">
          <div>
            <h4 className="text-xs font-extrabold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Personalizar campos del formulario ({sheetTitle})</span>
            </h4>
            <p className="text-[11px] text-blue-700/90 dark:text-blue-300/90 mt-0.5 leading-relaxed">
              Activa o desactiva qué columnas aparecen al crear o editar registros y ajusta su orden. Los campos automáticos ocultos siguen completándose en segundo plano.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-blue-500 hover:bg-blue-100 dark:hover:bg-blue-900/60 p-1 rounded-lg transition-colors shrink-0 cursor-pointer"
            aria-label="Volver al formulario"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search + Quick Presets */}
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filtrar columnas..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleShowAll}
              className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              Mostrar todos
            </button>
            {isFrcContext && (
              <button
                type="button"
                onClick={handlePresetFrcEssentials}
                className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 transition-colors cursor-pointer"
                title="Deja visibles los campos operativos esenciales de incidencias FRC"
              >
                Solo esenciales FRC
              </button>
            )}
            <button
              type="button"
              onClick={handleResetOrder}
              className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors flex items-center gap-1 cursor-pointer"
              title="Restablecer orden original de las columnas"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Orden original</span>
            </button>
          </div>
        </div>

        {/* Column List */}
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden bg-white dark:bg-slate-900/40">
          {displayedHeaders.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No hay columnas que coincidan con "{filterQuery}".
            </div>
          ) : (
            displayedHeaders.map(header => {
              const meta = fieldMetaMap.get(header) || {
                label: header,
                isAutoCalc: false,
                isLockedRequired: false,
                hasValue: false
              };
              const isVisible = meta.isLockedRequired || !hiddenSet.has(header);
              const fullIdx = orderedHeaders.indexOf(header);
              const isFirst = fullIdx <= 0;
              const isLast = fullIdx === -1 || fullIdx >= orderedHeaders.length - 1;

              return (
                <div
                  key={header}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                    isVisible
                      ? 'bg-white dark:bg-slate-900/30'
                      : 'bg-slate-50/70 dark:bg-slate-800/30 opacity-75'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleField(header)}
                    disabled={meta.isLockedRequired}
                    className={`flex items-center gap-3 flex-1 min-w-0 text-left ${
                      meta.isLockedRequired ? 'cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                        meta.isLockedRequired
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                          : isVisible
                            ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {meta.isLockedRequired ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : isVisible ? (
                        <Eye className="w-4 h-4" />
                      ) : (
                        <EyeOff className="w-4 h-4" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-xs font-bold truncate ${
                            isVisible
                              ? 'text-slate-800 dark:text-slate-100'
                              : 'text-slate-500 dark:text-slate-400 line-through'
                          }`}
                        >
                          {meta.label}
                        </span>
                        {meta.label !== header && (
                          <span className="text-[10px] font-mono text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-md">
                            {header}
                          </span>
                        )}
                        {meta.isAutoCalc && (
                          <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-800/70 px-1.5 py-0.5 rounded-md">
                            Auto
                          </span>
                        )}
                        {meta.isLockedRequired && (
                          <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800/70 px-1.5 py-0.5 rounded-md">
                            Obligatorio
                          </span>
                        )}
                        {meta.hasValue && (
                          <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 px-1.5 py-0.5 rounded-md">
                            Con valor
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  {/* Reorder arrows (hidden while searching so order changes remain clear) */}
                  {!filterQuery.trim() && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMove(header, -1)}
                        disabled={isFirst}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                        title="Subir campo"
                        aria-label={`Subir ${meta.label}`}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(header, 1)}
                        disabled={isLast}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                        title="Bajar campo"
                        aria-label={`Bajar ${meta.label}`}
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
        <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
          <span className="font-bold text-slate-800 dark:text-slate-200">{visibleCount}</span> de{' '}
          <span className="font-bold text-slate-800 dark:text-slate-200">{orderedHeaders.length}</span> campos visibles en este formulario
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="app-button bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="app-button bg-blue-600 text-white hover:bg-blue-700 shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Guardar Diseño</span>
          </button>
        </div>
      </div>
    </div>
  );
};
