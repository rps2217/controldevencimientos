import React from 'react';
import {
  Key,
  Tag,
  Edit3,
  Search,
  Eye,
  AlertTriangle,
  Zap,
  ScanLine,
  X
} from 'lucide-react';
import { ColumnSchema, ColumnType } from '../../../types';
import { EnumValuesEditor } from './EnumValuesEditor';

interface ColumnInspectorModalProps {
  columnHeader: string;
  schema: ColumnSchema;
  tableTitle: string;
  availableSheets: Array<{ properties: { sheetId?: number; title: string } }>;
  onClose: () => void;
  onUpdateProperty: <K extends keyof ColumnSchema>(
    colName: string,
    key: K,
    value: ColumnSchema[K]
  ) => void;
}

export const ColumnInspectorModal: React.FC<ColumnInspectorModalProps> = ({
  columnHeader,
  schema,
  tableTitle,
  availableSheets,
  onClose,
  onUpdateProperty
}) => {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full p-6 flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center">
              <Edit3 className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                Configuración de Columna: <span className="font-mono text-blue-600">{columnHeader}</span>
              </h4>
              <span className="text-[11px] text-slate-400">
                Tabla: {tableTitle}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="space-y-4 overflow-y-auto flex-1 py-4 pr-1">
          {/* Display Name / Label */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
              Etiqueta Visible (Display Name)
            </label>
            <input
              type="text"
              value={schema.label || ''}
              onChange={(e) => onUpdateProperty(columnHeader, 'label', e.target.value)}
              placeholder={`Ej: ${columnHeader}`}
              className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
            />
          </div>

          {/* Type Details */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
            <span className="text-xs font-black uppercase text-slate-400 tracking-wider">
              Detalles del Tipo de Dato
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Tipo Base</label>
                <select
                  value={schema.type || 'text'}
                  onChange={(e) => onUpdateProperty(columnHeader, 'type', e.target.value as ColumnType)}
                  className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                >
                  <option value="text">Text (Texto simple)</option>
                  <option value="number">Number (Número entero o decimal)</option>
                  <option value="date">Date (Fecha YYYY-MM-DD)</option>
                  <option value="datetime">DateTime (Fecha y hora)</option>
                  <option value="enum">Enum (Lista de valores desplegable)</option>
                  <option value="enumlist">EnumList (Selección múltiple)</option>
                  <option value="ref">Ref (Relación con otra tabla)</option>
                  <option value="longtext">LongText (Texto multilínea)</option>
                  <option value="calculated">Calculated (Solo cálculo)</option>
                </select>
              </div>

              {/* Ref Options */}
              {schema.type === 'ref' && (
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Tabla Relacionada (Ref)</label>
                  <select
                    value={schema.refTable || ''}
                    onChange={(e) => {
                      onUpdateProperty(columnHeader, 'refTable', e.target.value);
                      onUpdateProperty(columnHeader, 'refTargetTable', e.target.value);
                    }}
                    className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                  >
                    <option value="">-- Seleccionar Tabla --</option>
                    {availableSheets.map(s => (
                      <option key={s.properties.sheetId || s.properties.title} value={s.properties.title}>
                        {s.properties.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Enum & EnumList Options Editor */}
              {(schema.type === 'enum' || schema.type === 'enumlist') && (
                <div className="sm:col-span-2 pt-1">
                  <EnumValuesEditor
                    options={schema.options || ''}
                    onChange={(newVal) => onUpdateProperty(columnHeader, 'options', newVal)}
                    isEnumList={schema.type === 'enumlist'}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Formula & Calculation */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
            <span className="text-xs font-black uppercase text-slate-400 tracking-wider">
              Fórmula y Valor Inicial (App Formula)
            </span>

            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                App Formula (Cálculo Automático)
              </label>
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-bold text-slate-400">=</span>
                <input
                  type="text"
                  value={schema.formula || ''}
                  onChange={(e) => onUpdateProperty(columnHeader, 'formula', e.target.value)}
                  placeholder="Ej: [RUT_PROVEEDOR].[POLITICA] o [SKU] & [YYYY] & [MM]"
                  className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-blue-700 dark:text-blue-300 outline-none focus:border-blue-500"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Si defines una fórmula, el valor se calcula automáticamente y se deshabilita la edición manual en formularios.
              </p>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Initial Value (Valor Inicial al Crear Registro)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={schema.initialValue || ''}
                  onChange={(e) => onUpdateProperty(columnHeader, 'initialValue', e.target.value)}
                  placeholder="Ej: TODAY() o PENDIENTE"
                  className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-700 dark:text-slate-300 outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Behavior & Validity */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
            <span className="text-xs font-black uppercase text-slate-400 tracking-wider">
              Comportamiento y Reglas Lógicas
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {/* Key? */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer hover:border-blue-400 transition-colors">
                <input
                  type="checkbox"
                  checked={schema.isKey || false}
                  onChange={(e) => onUpdateProperty(columnHeader, 'isKey', e.target.checked)}
                  className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-amber-500" />
                    <span>Key? (Clave Primaria)</span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">Identificador unívoco del registro en la tabla</p>
                </div>
              </label>

              {/* Label? */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer hover:border-blue-400 transition-colors">
                <input
                  type="checkbox"
                  checked={schema.isLabel || false}
                  onChange={(e) => onUpdateProperty(columnHeader, 'isLabel', e.target.checked)}
                  className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Label? (Etiqueta Display)</span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">Texto representativo en búsquedas y referencias</p>
                </div>
              </label>

              {/* Required? */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer hover:border-blue-400 transition-colors">
                <input
                  type="checkbox"
                  checked={schema.required || false}
                  onChange={(e) => onUpdateProperty(columnHeader, 'required', e.target.checked)}
                  className="mt-0.5 rounded text-rose-600 focus:ring-rose-500"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                    <span>Require? (Obligatorio)</span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">No se puede guardar el registro si el campo está vacío</p>
                </div>
              </label>

              {/* Editable? */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer hover:border-blue-400 transition-colors">
                <input
                  type="checkbox"
                  checked={schema.editable !== false}
                  onChange={(e) => onUpdateProperty(columnHeader, 'editable', e.target.checked)}
                  className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Edit3 className="w-3.5 h-3.5 text-blue-500" />
                    <span>Editable?</span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">Permite modificación manual (desactivar para sólo lectura)</p>
                </div>
              </label>

              {/* Show? */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer hover:border-blue-400 transition-colors">
                <input
                  type="checkbox"
                  checked={schema.visible !== false}
                  onChange={(e) => onUpdateProperty(columnHeader, 'visible', e.target.checked)}
                  className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Show? (Visible)</span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">Muestra la columna en formularios y vistas</p>
                </div>
              </label>

              {/* Searchable */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer hover:border-blue-400 transition-colors">
                <input
                  type="checkbox"
                  checked={schema.searchable !== false}
                  onChange={(e) => onUpdateProperty(columnHeader, 'searchable', e.target.checked)}
                  className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Searchable (Buscador)</span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">Indexa y busca coincidencias en la barra de búsqueda general</p>
                </div>
              </label>

              {/* Virtual Column? */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/40 dark:bg-purple-950/20 cursor-pointer hover:border-purple-400 transition-colors">
                <input
                  type="checkbox"
                  checked={schema.isVirtual || false}
                  onChange={(e) => onUpdateProperty(columnHeader, 'isVirtual', e.target.checked)}
                  className="mt-0.5 rounded text-purple-600 focus:ring-purple-500"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-purple-600" />
                    <span>Virtual? (Columna Virtual)</span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">Calculada en memoria mediante App Formula, no requiere columna en Sheets</p>
                </div>
              </label>

              {/* Scannable */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer hover:border-blue-400 transition-colors">
                <input
                  type="checkbox"
                  checked={schema.scannable || false}
                  onChange={(e) => onUpdateProperty(columnHeader, 'scannable', e.target.checked)}
                  className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <ScanLine className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Scan? (Código de Barras)</span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">Habilita lectura rápida por cámara o lector óptico</p>
                </div>
              </label>
            </div>

            {/* Show_If Rule */}
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Regla de Visibilidad (Show_If)
              </label>
              <input
                type="text"
                value={schema.showIfRule || ''}
                onChange={(e) => onUpdateProperty(columnHeader, 'showIfRule', e.target.value)}
                placeholder="Ej: [TIPO_EVENTO] = 'TRANSPORTE'"
                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
              />
            </div>

            {/* Valid_If Rule */}
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Regla de Validación (Valid_If)
              </label>
              <input
                type="text"
                value={schema.validIfRule || ''}
                onChange={(e) => onUpdateProperty(columnHeader, 'validIfRule', e.target.value)}
                placeholder="Ej: [CANTIDAD] > 0"
                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
              />
            </div>

            {/* Valid_If Message */}
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Mensaje de Error si Falla la Validación
              </label>
              <input
                type="text"
                value={schema.validIfMessage || ''}
                onChange={(e) => onUpdateProperty(columnHeader, 'validIfMessage', e.target.value)}
                placeholder="Ej: La cantidad debe ser estrictamente mayor a 0."
                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-xl cursor-pointer shadow-xs transition-colors"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
};
