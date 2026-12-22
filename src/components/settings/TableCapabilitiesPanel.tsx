import React, { useState, useMemo, useEffect } from 'react';
import { Check, Ban, Sparkles, RotateCcw, AlertTriangle, TableProperties, Info } from 'lucide-react';
import { SheetConfig, SpreadsheetMetadata, TableCapability, VIEW_KEYS } from '../../types';
import {
  ALL_TABLE_CAPABILITIES,
  getCapabilityDetectionDetails,
  getTableCapabilitySetting,
  resolveTableCapabilities,
  getCapabilityOverrideStatus,
  setTableCapabilityOverride,
  resetTableCapabilitiesToAuto
} from '../../utils/sliceRegistry';

export interface TableCapabilitiesPanelProps {
  sheetConfig: SheetConfig;
  setSheetConfig: React.Dispatch<React.SetStateAction<SheetConfig>>;
  saveConfig: (newConfig: SheetConfig) => void;
  /** Clave de la tabla activa: `activeView`, la misma que usan los slices. */
  tableKey: string;
  activeSheetTitle?: string;
  headers?: string[];
  metadata?: SpreadsheetMetadata | null;
}

/**
 * Corrección manual de las capacidades que la app deduce de las columnas. El modo por
 * defecto es automático; aquí solo se corrige el caso ambiguo que la detección no puede
 * resolver (una columna `Fecha` genérica, o una hoja de vencimientos con datos sucios).
 */
const EMPTY_HEADERS: string[] = [];

export const TableCapabilitiesPanel: React.FC<TableCapabilitiesPanelProps> = ({
  sheetConfig,
  setSheetConfig,
  saveConfig,
  tableKey,
  activeSheetTitle,
  headers = EMPTY_HEADERS,
  metadata = null
}) => {
  const [selectedTableKey, setSelectedTableKey] = useState<string>(tableKey);

  useEffect(() => {
    setSelectedTableKey(tableKey);
  }, [tableKey]);

  // Opciones de tabla mapeando títulos canónicos (`sheetConfig[k]`) a su clave de vista (`main`/`events`/...)
  // y conservando el título literal para pestañas personalizadas (p. ej. "Clientes").
  const availableTables = useMemo(() => {
    const entries: Array<{ key: string; label: string }> = [];
    const seenKeys = new Set<string>();
    const titleToCanonical = new Map<string, string>();

    VIEW_KEYS.forEach(k => {
      const configuredTitle = sheetConfig[k];
      if (configuredTitle) {
        titleToCanonical.set(configuredTitle, k);
        if (!seenKeys.has(k)) {
          seenKeys.add(k);
          entries.push({ key: k, label: configuredTitle });
        }
      }
    });

    if (metadata?.sheets) {
      metadata.sheets.forEach(s => {
        const title = s.properties?.title;
        if (!title) return;
        const canonical = titleToCanonical.get(title);
        const key = canonical ?? title;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          entries.push({ key, label: title });
        }
      });
    }

    if (tableKey && !seenKeys.has(tableKey)) {
      seenKeys.add(tableKey);
      entries.unshift({ key: tableKey, label: activeSheetTitle || tableKey });
    }

    return entries;
  }, [metadata, sheetConfig, tableKey, activeSheetTitle]);

  const isSelectedCurrent = selectedTableKey === tableKey;
  const targetHeaders = isSelectedCurrent ? headers : EMPTY_HEADERS;
  const selectedLabel = availableTables.find(t => t.key === selectedTableKey)?.label ?? selectedTableKey;
  const override = getTableCapabilitySetting(
    sheetConfig,
    selectedTableKey,
    isSelectedCurrent ? activeSheetTitle : selectedLabel
  );

  const { detected, reasons } = useMemo(
    () => getCapabilityDetectionDetails(targetHeaders, sheetConfig.customAliases),
    [targetHeaders, sheetConfig.customAliases]
  );

  const effectiveCaps = useMemo(
    () => resolveTableCapabilities(targetHeaders, sheetConfig.customAliases, override, selectedTableKey),
    [targetHeaders, sheetConfig.customAliases, override, selectedTableKey]
  );

  const bothExpiryAndIncidence = effectiveCaps.has('vencimiento') && effectiveCaps.has('incidencia');

  const handleSetOverride = (capability: TableCapability, status: 'auto' | 'enabled' | 'disabled') => {
    const updated = setTableCapabilityOverride(sheetConfig, selectedTableKey, capability, status);
    setSheetConfig(updated);
    saveConfig(updated);
  };

  const handleResetToAuto = () => {
    const updated = resetTableCapabilitiesToAuto(sheetConfig, selectedTableKey);
    setSheetConfig(updated);
    saveConfig(updated);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-500" />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              Detección automática y diagnóstico por tabla
            </span>
          </div>
          {availableTables.length > 1 && (
            <div className="flex items-center gap-2">
              <TableProperties className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={selectedTableKey}
                onChange={(e) => setSelectedTableKey(e.target.value)}
                aria-label="Seleccionar tabla a configurar"
                className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-indigo-500 transition-all cursor-pointer shadow-xs"
              >
                {availableTables.map(t => (
                  <option key={t.key} value={t.key}>
                    {t.label} {t.key === tableKey ? '★ (Activa)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          La app mira qué columnas tiene la hoja y habilita los módulos que puede sostener. No
          hace falta configurar nada: una hoja de Clientes no recibe vencimientos ni conteo.
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
          <span className="text-[11px] text-slate-400 font-medium mr-1">Tabla:</span>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg border bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700">
            {selectedLabel}{selectedLabel !== selectedTableKey ? ` (${selectedTableKey})` : ''}
          </span>
          <span className="text-[11px] text-slate-400 font-medium ml-2 mr-1">Detectado:</span>
          {!isSelectedCurrent ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border bg-slate-100 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700">
              <Info className="w-3 h-3" />
              <span>Abre esta pestaña para inspeccionar columnas</span>
            </span>
          ) : effectiveCaps.size === 0 && detected.size === 0 ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border bg-slate-100 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700">
              <AlertTriangle className="w-3 h-3" />
              <span>Sin semántica de dominio</span>
            </span>
          ) : effectiveCaps.size === 0 ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800">
              <Ban className="w-3 h-3" />
              <span>Todos los módulos excluidos</span>
            </span>
          ) : (
            Array.from(effectiveCaps).map(cap => (
              <span
                key={cap}
                className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
              >
                <Check className="w-3 h-3" />
                <span>{ALL_TABLE_CAPABILITIES.find(c => c.id === cap)?.label ?? cap}</span>
              </span>
            ))
          )}
        </div>

        {bothExpiryAndIncidence && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              Vencimientos e Incidencias están activos a la vez en esta tabla. La tabla mostrará
              ambas columnas de estado y permitirá combinar los filtros de ambos dominios.
            </span>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">
          Módulos de dominio ({ALL_TABLE_CAPABILITIES.length})
        </span>
        <button
          onClick={handleResetToAuto}
          disabled={!override}
          className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 disabled:text-slate-300 dark:disabled:text-slate-600 disabled:cursor-not-allowed flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors"
          title="Devolver esta tabla a la detección automática por columnas"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Restablecer a Auto
        </button>
      </div>

      <div className="space-y-3">
        {ALL_TABLE_CAPABILITIES.map(cap => {
          const status = getCapabilityOverrideStatus(
            cap.id,
            selectedTableKey,
            sheetConfig,
            isSelectedCurrent ? activeSheetTitle : selectedLabel
          );
          const isActive = isSelectedCurrent
            ? effectiveCaps.has(cap.id)
            : status === 'enabled';
          const isAutoDetected = detected.has(cap.id);
          const isCanonicalRule =
            isSelectedCurrent &&
            ((selectedTableKey === 'main' && cap.id === 'vencimiento' && !isAutoDetected) ||
              (selectedTableKey === 'events' && cap.id === 'incidencia' && !isAutoDetected) ||
              (selectedTableKey === 'events' && cap.id === 'vencimiento' && isAutoDetected));
          const triggerCols = reasons[cap.id] || [];

          return (
            <div
              key={cap.id}
              className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                isActive
                  ? 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 shadow-xs'
                  : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200/60 dark:border-slate-800/80 opacity-80'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    {cap.label}
                  </span>
                  {isSelectedCurrent ? (
                    isActive ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                        <Check className="w-3 h-3" /> Activo
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                        <Ban className="w-3 h-3" /> Inactivo
                      </span>
                    )
                  ) : null}
                  {status === 'enabled' && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                      Forzado
                    </span>
                  )}
                  {status === 'disabled' && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                      Excluido
                    </span>
                  )}
                  {status === 'auto' && isCanonicalRule && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                      Regla de vista ({selectedTableKey})
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{cap.description}</p>
                {isSelectedCurrent && triggerCols.length > 0 && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      {isAutoDetected ? 'Detectado por:' : 'Columnas relacionadas:'}
                    </span>
                    {triggerCols.map(col => (
                      <code
                        key={col}
                        className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[10px] border border-slate-200 dark:border-slate-700"
                      >
                        {col}
                      </code>
                    ))}
                  </p>
                )}
              </div>

              <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl shrink-0 self-end sm:self-center border border-slate-200 dark:border-slate-700">
                <button
                  onClick={() => handleSetOverride(cap.id, 'auto')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    status === 'auto'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                  title="Seguir la detección automática por columnas"
                >
                  Auto
                </button>
                <button
                  onClick={() => handleSetOverride(cap.id, 'enabled')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    status === 'enabled'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400'
                  }`}
                  title="Habilitar el módulo aunque las columnas no lo sugieran"
                >
                  Incluir
                </button>
                <button
                  onClick={() => handleSetOverride(cap.id, 'disabled')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    status === 'disabled'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400'
                  }`}
                  title="Ocultar el módulo en esta tabla"
                >
                  Excluir
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
