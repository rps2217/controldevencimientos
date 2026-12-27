import React, { useMemo, useState } from 'react';
import { Database, FileSpreadsheet, Package, FileText, Truck, ChevronDown, ChevronRight, CheckCircle2, AlertTriangle } from 'lucide-react';
import { SheetConfig, SpreadsheetMetadata } from '../../types';
import { isModuleEnabled } from '../../utils/modulesRegistry';

export interface SheetMappingPanelProps {
  sheetConfig: SheetConfig;
  setSheetConfig: React.Dispatch<React.SetStateAction<SheetConfig>>;
  saveConfig: (newConfig: SheetConfig) => void;
  metadata: SpreadsheetMetadata | null;
}

interface CoreSheetField {
  key: 'main' | 'events' | 'products' | 'policies';
  order: number;
  label: string;
  desc: string;
  optionalPlaceholder: string;
  icon: React.ComponentType<{ className?: string }>;
}

const CORE_SHEET_FIELDS: CoreSheetField[] = [
  {
    key: 'main',
    order: 1,
    label: 'Vencimientos & Radar Principal',
    desc: 'Pestaña con fechas de vencimiento, MM/YYYY y cálculo de retiro preventivo.',
    optionalPlaceholder: '-- Seleccionar Pestaña --',
    icon: Database,
  },
  {
    key: 'products',
    order: 2,
    label: 'Catálogo Maestro de Productos',
    desc: 'Pestaña maestra con SKU, descripción, proveedor y política de canje asociada.',
    optionalPlaceholder: '-- Seleccionar Pestaña --',
    icon: Package,
  },
  {
    key: 'policies',
    order: 3,
    label: 'Políticas de Canje / Retiro',
    desc: 'Pestaña con días de anticipación de retiro y condiciones acordadas por proveedor.',
    optionalPlaceholder: '-- Seleccionar Pestaña --',
    icon: FileText,
  },
  {
    key: 'events',
    order: 4,
    label: 'Incidencias & FRC',
    desc: 'Pestaña para deterioros de transporte, averías, mermas o diferencias de stock.',
    optionalPlaceholder: '-- (Opcional) Hoja principal o pestaña dedicada --',
    icon: FileSpreadsheet,
  },
];

export const SheetMappingPanel: React.FC<SheetMappingPanelProps> = ({
  sheetConfig,
  setSheetConfig,
  saveConfig,
  metadata,
}) => {
  const isBultosActive = isModuleEnabled('recepBultos', sheetConfig.enabledModules);
  const [showSecondary, setShowSecondary] = useState<boolean>(
    Boolean(sheetConfig.recepBultos && isBultosActive)
  );

  const visibleSheetTitles = useMemo(() => {
    return (metadata?.sheets ?? [])
      .map((s) => s.properties?.title || '')
      .filter((title) => title && !/^_/i.test(title));
  }, [metadata]);

  const sheetTitleSet = useMemo(() => new Set(visibleSheetTitles), [visibleSheetTitles]);

  const handleUpdateField = (field: 'main' | 'events' | 'products' | 'policies' | 'recepBultos', value: string) => {
    const next = { ...sheetConfig, [field]: value };
    setSheetConfig(next);
    saveConfig(next);
  };

  const renderStatusBadge = (value?: string) => {
    if (!value) {
      return (
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
          Sin asignar
        </span>
      );
    }
    if (visibleSheetTitles.length > 0 && !sheetTitleSet.has(value)) {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-3 h-3" /> No hallada en libro
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="w-3 h-3" /> Mapeada
      </span>
    );
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      <div className="space-y-3">
        {CORE_SHEET_FIELDS.map((field) => {
          const Icon = field.icon;
          const currentValue = sheetConfig[field.key] || '';
          return (
            <div
              key={field.key}
              className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 transition-all"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                  <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>{field.order}. {field.label}</span>
                </label>
                {renderStatusBadge(currentValue)}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">{field.desc}</p>
              <select
                value={currentValue}
                onChange={(e) => handleUpdateField(field.key, e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
              >
                <option value="">{field.optionalPlaceholder}</option>
                {visibleSheetTitles.map((title) => (
                  <option key={title} value={title}>{title}</option>
                ))}
              </select>
            </div>
          );
        })}
      </div>

      {/* Hojas secundarias opcionales */}
      <div className="border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden bg-slate-50/40 dark:bg-slate-900/30">
        <button
          type="button"
          onClick={() => setShowSecondary((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2">
            {showSecondary ? (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-400" />
            )}
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Pestañas Secundarias (Opcional)
            </span>
          </div>
          {renderStatusBadge(sheetConfig.recepBultos)}
        </button>

        {showSecondary && (
          <div className="p-4 pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
            <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Recepción de Bultos</span>
            </label>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Pestaña destino para el registro de arribo de bultos cerrados.
            </p>
            <select
              value={sheetConfig.recepBultos || ''}
              onChange={(e) => handleUpdateField('recepBultos', e.target.value)}
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
            >
              <option value="">-- Seleccionar Pestaña --</option>
              {visibleSheetTitles.map((title) => (
                <option key={title} value={title}>{title}</option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );
};
