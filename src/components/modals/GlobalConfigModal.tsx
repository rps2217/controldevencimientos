import React, { useEffect, useState } from 'react';
import {
  Settings,
  X,
  Database,
  CheckCircle2,
  Sliders,
  BookOpen,
  Server,
  Sparkles,
  ToggleRight,
  Compass,
  Printer,
} from 'lucide-react';
import { SheetConfig, SpreadsheetMetadata } from '../../types';
import { TableBulkActionsPanel } from '../settings/TableBulkActionsPanel';
import { TableCapabilitiesPanel } from '../settings/TableCapabilitiesPanel';
import { BackendMirrorPanel } from '../settings/BackendMirrorPanel';
import { AppModulesPanel } from '../settings/AppModulesPanel';
import { SheetMappingPanel } from '../settings/SheetMappingPanel';
import { AliasesDictionaryPanel } from '../settings/AliasesDictionaryPanel';
import { EnvironmentSettingsPanel } from '../settings/EnvironmentSettingsPanel';
import { useUiSettings } from '../../context/UiSettingsContext';
import { GlobalConfigTab, useModalsActions } from '../../context/ModalsContext';

interface GlobalConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  sheetConfig: SheetConfig;
  setSheetConfig: React.Dispatch<React.SetStateAction<SheetConfig>>;
  saveConfig: (newConfig: SheetConfig) => void;
  metadata: SpreadsheetMetadata | null;
  fetchData: (config?: SheetConfig, view?: string) => Promise<void>;
  activeView: string;
  activeSheetTitle?: string;
  headers?: string[];
  initialTab?: GlobalConfigTab;
}

interface SettingItem {
  id: GlobalConfigTab;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}

const CONFIG_GROUPS: Array<{ id: string; title: string; items: SettingItem[] }> = [
  {
    id: 'essential',
    title: 'Esencial',
    items: [
      { id: 'sheets', label: 'Pestañas Google Sheets', desc: 'Hojas de vencimientos, catálogo y canje', icon: Database },
      { id: 'globalModules', label: 'Módulos Activos', desc: 'Vistas visibles y herramientas', icon: ToggleRight },
      { id: 'ticketPrint', label: 'Impresión & Tickets', desc: 'Plantillas y perfiles térmicos', icon: Printer },
      { id: 'environment', label: 'Entorno & Conexión', desc: 'Producción Google Sheets o Demo', icon: Compass },
    ],
  },
  {
    id: 'advanced',
    title: 'Avanzado & Reglas',
    items: [
      { id: 'dictionary', label: 'Sinónimos (Aliases)', desc: 'Alias de cabeceras dinámicas', icon: BookOpen },
      { id: 'capabilities', label: 'Capacidades de Hoja', desc: 'Alertas y fechas de retiro', icon: Sparkles },
      { id: 'bulkActions', label: 'Acciones Masivas', desc: 'Botones WhatsApp, Gmail, Excel', icon: Sliders },
      { id: 'backendMirror', label: 'Espejo Backend', desc: 'Replicación REST opcional', icon: Server },
    ],
  },
];

export const GlobalConfigModal: React.FC<GlobalConfigModalProps> = ({
  isOpen,
  onClose,
  sheetConfig,
  setSheetConfig,
  saveConfig,
  metadata,
  fetchData,
  activeView,
  activeSheetTitle = '',
  headers = [],
  initialTab = 'sheets',
}) => {
  const [activeTab, setActiveTab] = useState<GlobalConfigTab>(initialTab);
  const { onEditBackendUrl } = useUiSettings();
  const modalsActions = useModalsActions();

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const activeItem = CONFIG_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeTab);
  const activeGroupTitle = CONFIG_GROUPS.find((g) => g.items.some((i) => i.id === activeTab))?.title;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-0 md:p-4">
      <div className="w-full max-w-5xl bg-[var(--app-surface)] text-[var(--app-ink)] rounded-none md:rounded-3xl shadow-2xl border-0 md:border border-[var(--app-border-strong)] flex flex-col h-dvh md:h-[82vh] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--app-border)] flex items-center justify-between shrink-0 bg-[var(--app-chrome)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-blue-500/15 text-blue-600 dark:text-blue-400 rounded-xl shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-[var(--app-ink)] text-base sm:text-lg truncate">
                Configuración de la Aplicación
              </h3>
              <p className="text-xs text-[var(--app-ink-muted)] truncate">
                Pestañas conectadas, módulos visibles, aliases semánticos y entorno de datos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center text-[var(--app-ink-muted)] hover:bg-[var(--app-chrome-hover)] hover:text-[var(--app-ink)] rounded-xl transition-colors cursor-pointer shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Workspace: Sidebar and Content */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
          {/* Mobile Tab Selector */}
          <div className="px-4 py-3 border-b border-[var(--app-border)] md:hidden bg-[var(--app-chrome)]/70 shrink-0">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[var(--app-ink-muted)] mb-1.5">
              Sección de Ajustes
            </label>
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value as GlobalConfigTab)}
              className="w-full min-h-11 bg-[var(--app-surface-elevated)] border border-[var(--app-border-strong)] rounded-xl px-3 py-2.5 text-sm font-bold text-[var(--app-ink)] outline-none focus:border-blue-500"
            >
              {CONFIG_GROUPS.map((group) => (
                <optgroup key={group.id} label={group.title}>
                  {group.items.map((item) => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* Desktop Sidebar */}
          <div className="hidden md:flex w-72 border-r border-[var(--app-border)] bg-[var(--app-chrome)]/60 flex-col overflow-y-auto shrink-0 p-4 space-y-5">
            {CONFIG_GROUPS.map((group) => (
              <div key={group.id} className="space-y-1.5">
                <h4 className="px-3 text-[10px] font-extrabold text-[var(--app-ink-muted)] uppercase tracking-widest">
                  {group.title}
                </h4>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const IconComponent = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        type="button"
                        key={item.id}
                        onClick={() => setActiveTab(item.id)}
                        className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                          isActive
                            ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold border border-blue-500/30'
                            : 'text-[var(--app-ink-muted)] hover:bg-[var(--app-chrome-hover)] hover:text-[var(--app-ink)] border border-transparent'
                        }`}
                      >
                        <IconComponent className={`w-4 h-4 mt-0.5 shrink-0 ${isActive ? 'text-blue-600 dark:text-blue-400' : 'text-[var(--app-ink-muted)]'}`} />
                        <div className="min-w-0">
                          <span className="text-xs block leading-tight font-extrabold">{item.label}</span>
                          <span className="text-[10px] text-[var(--app-ink-muted)] block truncate mt-0.5 leading-none">{item.desc}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Content Pane */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 min-h-0 bg-[var(--app-surface)] flex flex-col">
            <div className="mb-5 pb-4 border-b border-[var(--app-border)] shrink-0">
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold text-[var(--app-ink-muted)] uppercase tracking-wider">
                <span>Ajustes</span>
                <span>/</span>
                <span>{activeGroupTitle}</span>
              </div>
              <h4 className="text-base font-extrabold text-[var(--app-ink)] mt-1 flex items-center gap-2">
                {activeItem && <activeItem.icon className="w-5 h-5 text-blue-600 dark:text-blue-400" />}
                <span>{activeItem?.label}</span>
              </h4>
            </div>

            <div className="flex-1 min-h-0 space-y-5">
              {activeTab === 'sheets' && (
                <SheetMappingPanel
                  sheetConfig={sheetConfig}
                  setSheetConfig={setSheetConfig}
                  saveConfig={saveConfig}
                  metadata={metadata}
                />
              )}

              {activeTab === 'dictionary' && (
                <AliasesDictionaryPanel
                  sheetConfig={sheetConfig}
                  setSheetConfig={setSheetConfig}
                  saveConfig={saveConfig}
                />
              )}

              {activeTab === 'bulkActions' && (
                <div className="animate-in fade-in duration-150">
                  <TableBulkActionsPanel
                    sheetConfig={sheetConfig}
                    setSheetConfig={setSheetConfig}
                    saveConfig={saveConfig}
                    activeSheetTitle={activeSheetTitle}
                    activeView={activeView}
                    headers={headers}
                    metadata={metadata}
                  />
                </div>
              )}

              {activeTab === 'capabilities' && (
                <div className="animate-in fade-in duration-150">
                  <TableCapabilitiesPanel
                    sheetConfig={sheetConfig}
                    setSheetConfig={setSheetConfig}
                    saveConfig={saveConfig}
                    tableKey={activeView}
                    activeSheetTitle={activeSheetTitle}
                    headers={headers}
                    metadata={metadata}
                  />
                </div>
              )}

              {activeTab === 'globalModules' && (
                <div className="animate-in fade-in duration-150">
                  <AppModulesPanel
                    sheetConfig={sheetConfig}
                    setSheetConfig={setSheetConfig}
                    saveConfig={saveConfig}
                  />
                </div>
              )}

              {activeTab === 'backendMirror' && (
                <div className="animate-in fade-in duration-150">
                  <BackendMirrorPanel
                    sheetConfig={sheetConfig}
                    setSheetConfig={setSheetConfig}
                    saveConfig={saveConfig}
                    activeSheetTitle={activeSheetTitle}
                    headers={headers}
                  />
                </div>
              )}

              {activeTab === 'environment' && (
                <EnvironmentSettingsPanel
                  onCloseModal={onClose}
                  onEditBackendUrl={onEditBackendUrl}
                />
              )}

              {activeTab === 'ticketPrint' && (
                <div className="space-y-5 animate-in fade-in duration-150">
                  <div className="p-5 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface-elevated)] shadow-2xs space-y-4">
                    <div className="flex items-start gap-3.5">
                      <div className="p-2.5 bg-blue-500/15 text-blue-600 dark:text-blue-400 rounded-xl shrink-0">
                        <Printer className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-extrabold text-sm text-[var(--app-ink)]">
                          Plantillas de Impresión Térmica & Tickets
                        </h4>
                        <p className="text-xs text-[var(--app-ink-muted)] mt-1 leading-normal">
                          Configura columnas visibles, anchos, códigos de barras Code128, QR y encabezados para impresoras térmicas de 58mm/80mm o Bluetooth BLE (Marklife P15).
                        </p>
                        <div className="mt-4">
                          <button
                            type="button"
                            onClick={() => modalsActions.setIsTicketConfigOpen(true)}
                            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-2 transition-all shadow-sm cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                            <span>Abrir Editor de Plantilla ({activeSheetTitle || activeView})</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-3.5 border-t border-[var(--app-border)] bg-[var(--app-chrome)] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-4 py-2.5 text-xs font-semibold text-[var(--app-ink-muted)] hover:text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)] rounded-xl transition-colors cursor-pointer"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              fetchData(sheetConfig, activeView);
            }}
            className="min-h-11 px-6 py-2.5 bg-blue-600 text-white font-bold text-sm rounded-xl hover:bg-blue-700 shadow-sm transition-all flex items-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Aplicar y Recargar</span>
          </button>
        </div>
      </div>
    </div>
  );
};
