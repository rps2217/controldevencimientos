import React, { useEffect, useState } from 'react';
import { Settings, X, Database, FileSpreadsheet, Package, FileText, CheckCircle2, Sliders, BookOpen, Plus, Server, Sparkles, ToggleRight, Compass, RotateCcw, Link2, Truck, Printer } from 'lucide-react';
import { SheetConfig, SpreadsheetMetadata } from '../../types';
import { SEMANTIC_FIELD_OPTIONS } from '../../utils/columnAliases';
import { TableBulkActionsPanel } from '../settings/TableBulkActionsPanel';
import { TableCapabilitiesPanel } from '../settings/TableCapabilitiesPanel';
import { BackendMirrorPanel } from '../settings/BackendMirrorPanel';
import { AppModulesPanel } from '../settings/AppModulesPanel';
import { useUiSettings } from '../../context/UiSettingsContext';
import { useModalsActions } from '../../context/ModalsContext';
import {
  demoItemsKey,
  isDemoMode,
  STORAGE_KEYS,
  setDemoEntry,
  getEffectiveScriptUrl,
  isUsingBuiltInScriptUrl,
} from '../../utils/appStorage';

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
  initialTab?: 'sheets' | 'dictionary' | 'bulkActions' | 'capabilities' | 'globalModules' | 'backendMirror' | 'environment' | 'ticketPrint';
}

const SEMANTIC_FIELDS = SEMANTIC_FIELD_OPTIONS;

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
  initialTab = 'sheets'
}) => {
  const [activeTab, setActiveTab] = useState<'sheets' | 'dictionary' | 'bulkActions' | 'capabilities' | 'globalModules' | 'backendMirror' | 'environment' | 'ticketPrint'>(initialTab);
  const [selectedField, setSelectedField] = useState<string>('sku');
  const [newAliasInput, setNewAliasInput] = useState<string>('');
  const { onEditBackendUrl } = useUiSettings();
  const modalsActions = useModalsActions();

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const handleActivateDemo = () => {
    try {
      localStorage.removeItem(STORAGE_KEYS.SCRIPT_URL);
      localStorage.removeItem(STORAGE_KEYS.SECURITY_TOKEN);
      localStorage.removeItem(STORAGE_KEYS.SPREADSHEET_ID);
    } catch (err) {
      console.warn('LocalStorage error:', err);
    }
    setDemoEntry(true);
    window.location.reload();
  };

  const handleResetDemoData = () => {
    try {
      localStorage.removeItem(demoItemsKey('main'));
      localStorage.removeItem(demoItemsKey('events'));
      localStorage.removeItem(demoItemsKey('products'));
      localStorage.removeItem(demoItemsKey('policies'));
    } catch (err) {
      console.warn('LocalStorage error:', err);
    }
    window.location.reload();
  };

  const handleConnectSheets = () => {
    onClose();
    onEditBackendUrl();
  };

  const handleReconnectProduction = () => {
    try {
      localStorage.removeItem(STORAGE_KEYS.SCRIPT_URL);
    } catch (err) {
      console.warn('LocalStorage error:', err);
    }
    setDemoEntry(false);
    window.location.reload();
  };

  const handleAddAlias = () => {
    if (!newAliasInput.trim()) return;
    const currentAliases = sheetConfig.customAliases || {};
    const fieldAliases = currentAliases[selectedField] || [];
    if (fieldAliases.includes(newAliasInput.trim())) return;

    const updatedAliases = {
      ...currentAliases,
      [selectedField]: [...fieldAliases, newAliasInput.trim()]
    };
    const next = { ...sheetConfig, customAliases: updatedAliases };
    setSheetConfig(next);
    saveConfig(next);
    setNewAliasInput('');
  };

  const handleRemoveAlias = (fieldKey: string, aliasToRemove: string) => {
    const currentAliases = sheetConfig.customAliases || {};
    const fieldAliases = currentAliases[fieldKey] || [];
    const updatedFieldAliases = fieldAliases.filter(a => a !== aliasToRemove);
    const updatedAliases = {
      ...currentAliases,
      [fieldKey]: updatedFieldAliases
    };
    const next = { ...sheetConfig, customAliases: updatedAliases };
    setSheetConfig(next);
    saveConfig(next);
  };

  interface SettingItem {
    id: 'sheets' | 'dictionary' | 'bulkActions' | 'capabilities' | 'globalModules' | 'backendMirror' | 'environment' | 'ticketPrint';
    label: string;
    desc: string;
    icon: React.ComponentType<any>;
  }

  const CONFIG_GROUPS: Array<{ id: string; title: string; items: SettingItem[] }> = [
    {
      id: 'data-schema',
      title: 'Datos & Estructura',
      items: [
        { id: 'sheets', label: 'Mapeo de Pestañas', desc: 'Configurar hojas de cálculo', icon: Database },
        { id: 'dictionary', label: 'Sinónimos (Aliases)', desc: 'Alias de cabeceras dinámicas', icon: BookOpen },
        { id: 'capabilities', label: 'Capacidades de Hoja', desc: 'Alertas y fechas de retiro', icon: Sparkles }
      ]
    },
    {
      id: 'ux-behavior',
      title: 'UX & Comportamiento',
      items: [
        { id: 'bulkActions', label: 'Acciones Masivas', desc: 'Botones WhatsApp, Gmail, etc.', icon: Sliders },
        { id: 'globalModules', label: 'Módulos Activos', desc: 'Mermas, bultos y secciones', icon: ToggleRight },
        { id: 'ticketPrint', label: 'Impresión & Tickets', desc: 'Plantillas y perfiles térmicos', icon: Printer }
      ]
    },
    {
      id: 'system-sync',
      title: 'Conectividad & Sistema',
      items: [
        { id: 'backendMirror', label: 'Espejo Backend', desc: 'Replicación y base dual', icon: Server },
        { id: 'environment', label: 'Entorno & Demo', desc: 'Modo demostración offline', icon: Compass }
      ]
    }
  ];

  const activeItem = CONFIG_GROUPS.flatMap(g => g.items).find(i => i.id === activeTab) as SettingItem | undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col h-[90vh] md:h-[80vh] overflow-hidden animate-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50/50 dark:bg-slate-900/50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 rounded-xl">
              <Settings className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-lg">Ajustes & Configuración de Aplicación</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Orquesta pestañas, esquemas, comportamiento y conectividad offline</p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 p-2 rounded-xl transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Workspace: Side-by-Side Sidebar and Content */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
          
          {/* Mobile Tab Selector (Visible only on mobile) */}
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 md:hidden bg-slate-50/50 dark:bg-slate-900/10 shrink-0">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1.5">Contexto de Ajustes</label>
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value as any)}
              className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
            >
              {CONFIG_GROUPS.map(group => (
                <optgroup key={group.id} label={group.title}>
                  {group.items.map(item => (
                    <option key={item.id} value={item.id}>{item.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* Desktop Sidebar (Hidden on mobile) */}
          <div className="hidden md:flex w-72 border-r border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/10 flex-col overflow-y-auto shrink-0 p-4 space-y-5">
            {CONFIG_GROUPS.map(group => (
              <div key={group.id} className="space-y-1.5">
                <h4 className="px-3 text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                  {group.title}
                </h4>
                <div className="space-y-0.5">
                  {group.items.map(item => {
                    const IconComponent = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => setActiveTab(item.id)}
                        className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                          isActive
                            ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 font-bold border border-blue-100/60 dark:border-blue-900/30'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/60 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        <IconComponent className={`w-4 h-4 mt-0.5 shrink-0 ${isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} />
                        <div className="min-w-0">
                          <span className="text-xs block leading-tight font-extrabold">{item.label}</span>
                          <span className="text-[10px] text-slate-400 block truncate mt-0.5 leading-none">{item.desc}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Content Pane */}
          <div className="flex-1 overflow-y-auto p-6 min-h-0 bg-white dark:bg-slate-900 flex flex-col">
            
            {/* Context breadcrumb & header in right side */}
            <div className="mb-5 pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                <span>Ajustes</span>
                <span>/</span>
                <span>{CONFIG_GROUPS.find(g => g.items.some(i => i.id === activeTab))?.title}</span>
              </div>
              <h4 className="text-base font-extrabold text-slate-900 dark:text-slate-100 mt-1 flex items-center gap-2">
                {activeItem && <activeItem.icon className="w-5 h-5 text-blue-600 dark:text-blue-400" />}
                <span>{activeItem?.label}</span>
              </h4>
            </div>

            <div className="flex-1 min-h-0 space-y-5">
              {activeTab === 'sheets' ? (
                <div className="space-y-4 animate-in fade-in duration-150">
                  {/* Main / Vencimientos */}
                  <div className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 transition-all">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2 mb-1">
                      <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>1. Vencimientos & Radar Principal</span>
                    </label>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">Pestaña con las fechas de caducidad, MM/YYYY y cálculo de retiro preventivo.</p>
                    <select
                      value={sheetConfig.main || ''}
                      onChange={(e) => {
                        const next = { ...sheetConfig, main: e.target.value };
                        setSheetConfig(next);
                        saveConfig(next);
                      }}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <option value="">-- Seleccionar Pestaña --</option>
                      {metadata?.sheets
                        .filter(s => !/^_/i.test(s.properties.title || ''))
                        .map(s => (
                          <option key={s.properties.sheetId} value={s.properties.title}>{s.properties.title}</option>
                        ))}
                    </select>
                  </div>

                  {/* Events / Incidencias */}
                  <div className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 transition-all">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2 mb-1">
                      <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>2. Incidencias & FRC</span>
                    </label>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">Pestaña para registrar deterioros de transporte, averías, mermas o diferencias.</p>
                    <select
                      value={sheetConfig.events || ''}
                      onChange={(e) => {
                        const next = { ...sheetConfig, events: e.target.value };
                        setSheetConfig(next);
                        saveConfig(next);
                      }}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <option value="">-- (Opcional) Misma hoja principal o pestaña dedicada --</option>
                      {metadata?.sheets
                        .filter(s => !/^_/i.test(s.properties.title || ''))
                        .map(s => (
                          <option key={s.properties.sheetId} value={s.properties.title}>{s.properties.title}</option>
                        ))}
                    </select>
                  </div>

                  {/* Products / Maestro */}
                  <div className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 transition-all">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2 mb-1">
                      <Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>3. Catálogo Maestro de Productos</span>
                    </label>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">Pestaña maestra con SKU, descripción, marca y política de canje asociada.</p>
                    <select
                      value={sheetConfig.products || ''}
                      onChange={(e) => {
                        const next = { ...sheetConfig, products: e.target.value };
                        setSheetConfig(next);
                        saveConfig(next);
                      }}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <option value="">-- Seleccionar Pestaña --</option>
                      {metadata?.sheets
                        .filter(s => !/^_/i.test(s.properties.title || ''))
                        .map(s => (
                          <option key={s.properties.sheetId} value={s.properties.title}>{s.properties.title}</option>
                        ))}
                    </select>
                  </div>

                  {/* Policies / Canjes */}
                  <div className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 transition-all">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2 mb-1">
                      <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>4. Políticas de Canje / Retiro</span>
                    </label>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">Pestaña con los días de anticipación de retiro acordados con proveedores.</p>
                    <select
                      value={sheetConfig.policies || ''}
                      onChange={(e) => {
                        const next = { ...sheetConfig, policies: e.target.value };
                        setSheetConfig(next);
                        saveConfig(next);
                      }}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <option value="">-- Seleccionar Pestaña --</option>
                      {metadata?.sheets
                        .filter(s => !/^_/i.test(s.properties.title || ''))
                        .map(s => (
                          <option key={s.properties.sheetId} value={s.properties.title}>{s.properties.title}</option>
                        ))}
                    </select>
                  </div>

                  {/* recepBultos / Recepción de Bultos */}
                  <div className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 transition-all">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2 mb-1">
                      <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>5. Recepción de Bultos</span>
                    </label>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">Pestaña destino para el registro de arribo de bultos.</p>
                    <select
                      value={sheetConfig.recepBultos || ''}
                      onChange={(e) => {
                        const next = { ...sheetConfig, recepBultos: e.target.value };
                        setSheetConfig(next);
                        saveConfig(next);
                      }}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <option value="">-- Seleccionar Pestaña --</option>
                      {metadata?.sheets
                        .filter(s => !/^_/i.test(s.properties.title || ''))
                        .map(s => (
                          <option key={s.properties.sheetId} value={s.properties.title}>{s.properties.title}</option>
                        ))}
                    </select>
                  </div>
                </div>
              ) : activeTab === 'dictionary' ? (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60 rounded-2xl p-4 text-xs text-blue-700 dark:text-blue-300">
                    <p className="font-bold mb-1">Diccionario de Mapeo Dinámico</p>
                    <p>Agrega los nombres exactos de las cabeceras que utilizas en tus formularios externos (Google Forms, Excel, etc.). Cualquier alias registrado aquí se guardará en la nube y será reconocido automáticamente por la aplicación en cualquier dispositivo.</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 font-extrabold uppercase tracking-wider">Campo Semántico</label>
                      <select
                        value={selectedField}
                        onChange={(e) => setSelectedField(e.target.value)}
                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                      >
                        {SEMANTIC_FIELDS.map(f => (
                          <option key={f.key} value={f.key}>{f.label}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 font-extrabold uppercase tracking-wider">Nuevo Alias / Cabecera en Hoja</label>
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
                          onClick={handleAddAlias}
                          className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1 transition-all shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Agregar</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* List of custom aliases for selected field */}
                  <div className="mt-4 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-slate-50/60 dark:bg-slate-800/40">
                    <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-3">
                      Alias personalizados para: <span className="text-blue-600 dark:text-blue-400 font-extrabold">{SEMANTIC_FIELDS.find(f => f.key === selectedField)?.label}</span>
                    </h4>
                    {(!sheetConfig.customAliases || !sheetConfig.customAliases[selectedField] || sheetConfig.customAliases[selectedField].length === 0) ? (
                      <p className="text-xs text-slate-400 dark:text-slate-500 italic py-2">No hay alias personalizados configurados para este campo aún.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {sheetConfig.customAliases[selectedField].map(alias => (
                          <span key={alias} className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-mono px-3 py-1.5 rounded-xl shadow-sm">
                            <span>{alias}</span>
                            <button
                              onClick={() => handleRemoveAlias(selectedField, alias)}
                              className="text-slate-400 hover:text-red-500 transition-colors p-0.5 cursor-pointer"
                              title="Eliminar alias"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : activeTab === 'bulkActions' ? (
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
              ) : activeTab === 'capabilities' ? (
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
              ) : activeTab === 'globalModules' ? (
                <div className="animate-in fade-in duration-150">
                  <AppModulesPanel
                    sheetConfig={sheetConfig}
                    setSheetConfig={setSheetConfig}
                    saveConfig={saveConfig}
                  />
                </div>
              ) : activeTab === 'backendMirror' ? (
                <div className="animate-in fade-in duration-150">
                  <BackendMirrorPanel
                    sheetConfig={sheetConfig}
                    setSheetConfig={setSheetConfig}
                    saveConfig={saveConfig}
                    activeSheetTitle={activeSheetTitle}
                    headers={headers}
                  />
                </div>
              ) : (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <div className="p-4 rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/60 flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <Compass className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                      <span className="text-xs font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider font-extrabold">
                        Gestor de Entorno y Datos de Demostración
                      </span>
                    </div>
                    <p className="text-xs text-amber-800/80 dark:text-amber-300/80 leading-relaxed">
                      Administra la fuente de datos activa de la aplicación. Puedes alternar libremente entre tu conexión de producción en Google Sheets o el Modo Demostración local para pruebas, auditorías y formación.
                    </p>
                  </div>

                  {/* Estado Actual */}
                  <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/60 shadow-2xs space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div>
                        <h4 className="text-[10px] uppercase font-extrabold tracking-wider text-slate-400 dark:text-slate-500 mb-1">
                          Estado Actual del Sistema
                        </h4>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {isDemoMode() ? 'Modo Demostración (Local Offline)' : 'Conectado a Google Apps Script'}
                          </span>
                          {isDemoMode() ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                              Demo Activo
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                              En Línea
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {isDemoMode() && (
                          <button
                            type="button"
                            onClick={handleReconnectProduction}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Reconectar a Producción</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleConnectSheets}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>{isDemoMode() ? 'Ajustes de Conexión' : 'Configurar Conexión'}</span>
                        </button>
                      </div>
                    </div>

                    {!isDemoMode() && (
                      <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/60 rounded-xl space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            Endpoint Activo
                          </span>
                          <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full">
                            {isUsingBuiltInScriptUrl() ? 'URL Integrada' : 'URL Personalizada'}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate">
                          {getEffectiveScriptUrl() || 'URL de Apps Script'}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Opciones de Modo Demostración */}
                  <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/60 shadow-2xs space-y-4">
                    <div className="flex items-start gap-3.5">
                      <div className="p-2.5 bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 rounded-xl shrink-0">
                        <Compass className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">
                          {isDemoMode() ? 'Acciones de Demostración' : 'Cambiar a Modo Demostración'}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-normal">
                          {isDemoMode()
                            ? 'Estás operando sobre el conjunto de datos de prueba local. Puedes restablecer los datos de ejemplo iniciales en cualquier momento si realizaste modificaciones de prueba.'
                            : 'El Modo Demostración te permite explorar la aplicación con datos de logística, vencimientos e incidencias de ejemplo de forma segura, sin realizar escrituras ni depender de tu planilla de Google Sheets.'}
                        </p>

                        <div className="flex flex-wrap gap-2.5 mt-4">
                          {isDemoMode() ? (
                            <button
                              type="button"
                              onClick={handleResetDemoData}
                              className="px-4 py-2.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                              <span>Restablecer Datos de Prueba Iniciales</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleActivateDemo}
                              className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                            >
                              <Compass className="w-3.5 h-3.5" />
                              <span>Activar Modo Demostración</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'ticketPrint' && (
                <div className="space-y-6 animate-in fade-in duration-150">
                  <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/60 shadow-2xs space-y-4">
                    <div className="flex items-start gap-3.5">
                      <div className="p-2.5 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 rounded-xl shrink-0">
                        <Printer className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">
                          Plantillas de Impresión Térmica & Tickets
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-normal">
                          Configura las columnas visibles, anchos, códigos de barras (Code128), códigos QR y encabezados comerciales para impresoras térmicas de 58mm y 80mm o dispositivos Bluetooth (Marklife P15).
                        </p>

                        <div className="mt-4 flex flex-wrap gap-2.5">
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

                  <div className="p-4 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 text-xs space-y-2">
                    <h5 className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide text-[10px]">
                      Características de Impresión Soportadas
                    </h5>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-600 dark:text-slate-400">
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>Bobinas estándar 58mm (2 pulgadas) y 80mm (3 pulgadas)</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>Conexión directa Bluetooth BLE a rotuladoras Marklife P15</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>Códigos QR y Barcodes Code128 para pistoleo rápido</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>Encabezado de local, fecha de emisión y notas al pie</span>
                      </li>
                    </ul>
                  </div>
                </div>
              )}
            </div>

          </div>

        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          >
            Cerrar
          </button>
          <button
            onClick={() => {
              onClose();
              fetchData(sheetConfig, activeView);
            }}
            className="px-6 py-2.5 bg-blue-600 text-white font-bold text-sm rounded-xl hover:bg-blue-700 shadow-sm shadow-blue-200 dark:shadow-none transition-all flex items-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Aplicar y Recargar</span>
          </button>
        </div>

      </div>
    </div>
  );
};

