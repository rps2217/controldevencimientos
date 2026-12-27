import React, { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { SheetConfig } from '../../types';
import { SEMANTIC_FIELD_OPTIONS } from '../../utils/columnAliases';

export interface AliasesDictionaryPanelProps {
  sheetConfig: SheetConfig;
  setSheetConfig: React.Dispatch<React.SetStateAction<SheetConfig>>;
  saveConfig: (newConfig: SheetConfig) => void;
}

export const AliasesDictionaryPanel: React.FC<AliasesDictionaryPanelProps> = ({
  sheetConfig,
  setSheetConfig,
  saveConfig,
}) => {
  const [selectedField, setSelectedField] = useState<string>('sku');
  const [newAliasInput, setNewAliasInput] = useState<string>('');

  const configuredSummary = useMemo(() => {
    const map = sheetConfig.customAliases || {};
    return SEMANTIC_FIELD_OPTIONS.map((f) => ({
      ...f,
      count: (map[f.key] || []).length,
    })).filter((entry) => entry.count > 0);
  }, [sheetConfig.customAliases]);

  const handleAddAlias = () => {
    const trimmed = newAliasInput.trim();
    if (!trimmed) return;
    const currentAliases = sheetConfig.customAliases || {};
    const fieldAliases = currentAliases[selectedField] || [];
    if (fieldAliases.includes(trimmed)) return;

    const updatedAliases = {
      ...currentAliases,
      [selectedField]: [...fieldAliases, trimmed],
    };
    const next = { ...sheetConfig, customAliases: updatedAliases };
    setSheetConfig(next);
    saveConfig(next);
    setNewAliasInput('');
  };

  const handleRemoveAlias = (fieldKey: string, aliasToRemove: string) => {
    const currentAliases = sheetConfig.customAliases || {};
    const fieldAliases = currentAliases[fieldKey] || [];
    const updatedAliases = {
      ...currentAliases,
      [fieldKey]: fieldAliases.filter((a) => a !== aliasToRemove),
    };
    const next = { ...sheetConfig, customAliases: updatedAliases };
    setSheetConfig(next);
    saveConfig(next);
  };

  const selectedLabel = SEMANTIC_FIELD_OPTIONS.find((f) => f.key === selectedField)?.label || selectedField;
  const activeFieldAliases = sheetConfig.customAliases?.[selectedField] || [];

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60 rounded-2xl p-4 text-xs text-blue-700 dark:text-blue-300">
        <p className="font-bold mb-1">Diccionario de Mapeo Dinámico</p>
        <p>
          Registra los nombres exactos de columnas que usas en tus planillas externas. El motor de vencimientos, catálogo, políticas e importación los reconocerá de forma unificada en cualquier dispositivo.
        </p>
      </div>

      {configuredSummary.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            Campos con alias:
          </span>
          {configuredSummary.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={() => setSelectedField(entry.key)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                selectedField === entry.key
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
              }`}
            >
              {entry.label} ({entry.count})
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
            Campo Semántico
          </label>
          <select
            value={selectedField}
            onChange={(e) => setSelectedField(e.target.value)}
            className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500 cursor-pointer"
          >
            {SEMANTIC_FIELD_OPTIONS.map((f) => (
              <option key={f.key} value={f.key}>{f.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider">
            Nuevo Alias / Cabecera en Hoja
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={newAliasInput}
              onChange={(e) => setNewAliasInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddAlias()}
              placeholder="Ej. FOLIO_EXTERNO_FRC"
              className="flex-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500 font-mono"
            />
            <button
              type="button"
              onClick={handleAddAlias}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1 transition-all shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mt-4 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-slate-50/60 dark:bg-slate-800/40">
        <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-3">
          Alias personalizados para: <span className="text-blue-600 dark:text-blue-400 font-extrabold">{selectedLabel}</span>
        </h4>
        {activeFieldAliases.length === 0 ? (
          <p className="text-xs text-slate-400 dark:text-slate-500 italic py-2">
            No hay alias personalizados configurados para este campo aún.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {activeFieldAliases.map((alias) => (
              <span
                key={alias}
                className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-mono px-3 py-1.5 rounded-xl shadow-sm"
              >
                <span>{alias}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveAlias(selectedField, alias)}
                  className="text-slate-400 hover:text-red-500 transition-colors p-0.5 cursor-pointer"
                  title="Eliminar alias"
                  aria-label={`Eliminar alias ${alias}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
