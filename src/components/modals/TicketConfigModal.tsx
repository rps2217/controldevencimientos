import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  X, 
  Settings, 
  Printer, 
  Sparkles, 
  CheckSquare, 
  Square, 
  Search, 
  RotateCcw,
  Receipt,
  FileText,
  Sliders,
  Bluetooth,
  CheckCircle2,
  Barcode
} from 'lucide-react';
import { 
  ViewTicketConfig, 
  TicketColumnConfig, 
  TicketGeneralSettings, 
  InventoryItem,
  TableCapability
} from '../../types';
import { 
  normalizeTicketConfig, 
  getDefaultViewTicketSettings, 
  getDefaultColumnConfig,
  executeThermalPrint 
} from '../../utils/ticketUtils';
import { findColumnBySemantic } from '../../utils/columnAliases';
import {
  ROLLOS,
  findRoll,
  evaluateFit,
  fitQuality
} from '../../utils/labelMediaProfile';
import { useBluetoothPrinter } from '../../hooks/useBluetoothPrinter';
import { bluetoothPrinterService, MarklifeLabelOptions } from '../../services/bluetoothPrinterService';
import { MarklifeConfigTab } from './ticketConfig/MarklifeConfigTab';
import { TicketPreviewPanel } from './ticketConfig/TicketPreviewPanel';

interface TicketConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  headers: string[];
  activeView: string;
  config: ViewTicketConfig;
  onSave: (view: string, newConfig: ViewTicketConfig) => void;
  sampleItems?: InventoryItem[];
  capabilities?: Set<TableCapability>;
  customAliases?: Record<string, string[]>;
}

export const TicketConfigModal: React.FC<TicketConfigModalProps> = ({ 
  isOpen, 
  onClose, 
  headers, 
  activeView, 
  config, 
  onSave,
  sampleItems = [],
  capabilities,
  customAliases
}) => {
  const [localColumns, setLocalColumns] = useState<Record<string, TicketColumnConfig>>({});
  const [localGeneral, setLocalGeneral] = useState<TicketGeneralSettings>({
    title: 'REPORTE VENCIMIENTOS',
    paperWidth: '80mm',
    orientation: 'portrait',
    showDateTime: true,
    showTotalCount: true,
    footerText: '--- FIN DEL REPORTE ---'
  });
  const [columnSearch, setColumnSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'columns' | 'general' | 'marklife' | 'preview'>('general');
  const [previewMode, setPreviewMode] = useState<'ticket' | 'marklife'>('ticket');

  // Hook de Bluetooth BLE para la Marklife P15
  const {
    isSupported: isBleSupported,
    isConnected: isBleConnected,
    isConnecting: isBleConnecting,
    isPrinting: isBlePrinting,
    deviceName: bleDeviceName,
    batteryLevel: bleBatteryLevel,
    error: bleError,
    selectedRollId: bleRollId,
    setSelectedRollId: setBleRollId,
    connect: connectBle,
    disconnect: disconnectBle,
    printTest: printTestBle,
    printBatch: printBatchBle,
  } = useBluetoothPrinter();

  const [bleSuccessMsg, setBleSuccessMsg] = useState<string | null>(null);
  const [bleProgress, setBleProgress] = useState<{ current: number; total: number } | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Track opening state to avoid resetting local state when parent re-renders
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const normalized = normalizeTicketConfig(config, headers, activeView, { capabilities, customAliases });
      setLocalColumns(normalized.columns);
      setLocalGeneral(normalized.general);
      if (normalized.general.labelRollId) {
        setBleRollId(normalized.general.labelRollId);
      }
      setColumnSearch('');
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, headers, activeView, config, setBleRollId, capabilities, customAliases]);

  // Sincronizar el rollo seleccionado con los ajustes generales
  const currentRollId = localGeneral.labelRollId || bleRollId || '12x40';
  const activeRoll = useMemo(() => findRoll(currentRollId) || ROLLOS[2], [currentRollId]);

  const handleUpdateColumn = (header: string, updates: Partial<TicketColumnConfig>) => {
    setLocalColumns(prev => {
      const current = prev[header] || getDefaultColumnConfig(header);
      return {
        ...prev,
        [header]: { ...current, ...updates }
      };
    });
  };

  const handleSelectAll = (show: boolean) => {
    setLocalColumns(prev => {
      const updated: Record<string, TicketColumnConfig> = {};
      headers.forEach(h => {
        const current = prev[h] || getDefaultColumnConfig(h);
        updated[h] = { ...current, show };
      });
      return updated;
    });
  };

  const handleResetToSmartDefaults = () => {
    const defaults = getDefaultViewTicketSettings(headers, activeView);
    setLocalColumns(defaults.columns);
    setLocalGeneral(defaults.general);
  };

  const filteredHeaders = useMemo(() => {
    if (!columnSearch.trim()) return headers;
    const term = columnSearch.toLowerCase();
    return headers.filter(h => h.toLowerCase().includes(term));
  }, [headers, columnSearch]);

  const visibleCount = useMemo(() => {
    return Object.values(localColumns).filter((c: TicketColumnConfig) => c && c.show).length;
  }, [localColumns]);

  // Ítem de muestra para previsualización en vivo (ticket y etiqueta)
  const previewItem: InventoryItem = useMemo(() => {
    if (sampleItems && sampleItems.length > 0) {
      return sampleItems[0];
    }
    const mock: InventoryItem = { _rowIndex: 2 };
    headers.forEach(h => {
      if (findColumnBySemantic([h], 'sku')) mock[h] = '780123456789';
      else if (findColumnBySemantic([h], 'descripcion')) mock[h] = 'PRODUCTO DE MUESTRA 500G';
      else if (findColumnBySemantic([h], 'fecha_vc')) mock[h] = '2026-10-31';
      else if (findColumnBySemantic([h], 'lote')) mock[h] = 'L-98421';
      else if (findColumnBySemantic([h], 'cantidad')) mock[h] = '24';
      else mock[h] = 'Dato';
    });
    return mock;
  }, [sampleItems, headers]);

  // Helper para columnas clave
  const skuHeader = headers.find(h => findColumnBySemantic([h], 'sku') !== undefined);
  const descHeader = headers.find(h => findColumnBySemantic([h], 'descripcion') !== undefined);
  const dateHeader = headers.find(h => findColumnBySemantic([h], 'fecha_vc') !== undefined);
  const loteHeader = headers.find(h => findColumnBySemantic([h], 'lote') !== undefined);
  const cantHeader = headers.find(h => findColumnBySemantic([h], 'cantidad') !== undefined);

  const showSku = skuHeader ? localColumns[skuHeader]?.show : false;
  const showDesc = descHeader ? localColumns[descHeader]?.show : false;
  const showDate = dateHeader ? localColumns[dateHeader]?.show : false;
  const showLote = loteHeader ? localColumns[loteHeader]?.show : false;
  const showCant = cantHeader ? localColumns[cantHeader]?.show : false;

  const primaryHeaders = useMemo(() => new Set([skuHeader, descHeader, dateHeader, loteHeader, cantHeader].filter(Boolean)), [skuHeader, descHeader, dateHeader, loteHeader, cantHeader]);
  const otherConfiguredHeaders = useMemo(() => headers.filter(h => !primaryHeaders.has(h) && localColumns[h]?.show), [headers, primaryHeaders, localColumns]);

  // SKU de muestra para evaluar calidad de fit del rollo
  const skuDeMuestra = useMemo(() => {
    const fromSample = sampleItems
      .map(it => String(it[skuHeader || ''] || it['CU_VC'] || '').trim())
      .find(v => v.length > 0);
    return fromSample || '2000210218569';
  }, [sampleItems, skuHeader]);

  const calidadRollo = useMemo(() => {
    return activeRoll ? fitQuality(evaluateFit(skuDeMuestra, activeRoll)) : null;
  }, [skuDeMuestra, activeRoll]);

  // Configuración de la etiqueta Marklife P15 (Solo Código de Barras vs Responsivo a Columnas)
  const marklifeOptions: MarklifeLabelOptions = useMemo(() => ({
    barcodeOnly: localGeneral.marklifeBarcodeOnly !== false,
    showSkuText: localGeneral.marklifeShowSkuText !== false,
    columnsConfig: localColumns,
    headers: headers,
  }), [localGeneral.marklifeBarcodeOnly, localGeneral.marklifeShowSkuText, localColumns, headers]);

  // Renderizar la etiqueta de la Marklife P15 en canvas en tiempo real
  useEffect(() => {
    if (!isOpen) return;

    const sampleItemObj = sampleItems.length > 0 ? {
      sku: String(sampleItems[0]['sku'] || sampleItems[0]['SKU'] || sampleItems[0]['codigo'] || sampleItems[0]['CU_VC'] || skuDeMuestra || '780123456789'),
      descripcion: String(sampleItems[0]['descripcion'] || sampleItems[0]['DESCRIPCION'] || 'PRODUCTO DE MUESTRA 500G'),
      fechaVc: String(sampleItems[0]['fecha_vc'] || sampleItems[0]['FECHA_VC'] || '31/10/2026'),
      lote: String(sampleItems[0]['lote'] || sampleItems[0]['LOTE'] || 'L-98421'),
      cantidad: sampleItems[0]['cantidad'] || sampleItems[0]['CANTIDAD'] || '1 UN',
      ...sampleItems[0]
    } : {
      sku: skuDeMuestra,
      descripcion: 'PRODUCTO DE MUESTRA 500G',
      fechaVc: '31/10/2026',
      lote: 'L-98421',
      cantidad: '24 UN',
    };

    const canvas = bluetoothPrinterService.generateLabelCanvas(sampleItemObj, activeRoll, marklifeOptions);
    if (previewCanvasRef.current) {
      const container = previewCanvasRef.current;
      container.width = canvas.width;
      container.height = canvas.height;
      const ctx = container.getContext('2d');
      if (ctx) {
        ctx.drawImage(canvas, 0, 0);
      }
    }
  }, [isOpen, activeRoll, sampleItems, skuDeMuestra, marklifeOptions]);

  if (!isOpen) return null;

  const handleSaveAndClose = () => {
    const generalToSave = { ...localGeneral };
    if (!localGeneral.labelRollId) {
      delete generalToSave.labelRollId;
    }
    onSave(activeView, {
      columns: localColumns,
      general: {
        ...generalToSave,
        marklifeBarcodeOnly: localGeneral.marklifeBarcodeOnly !== false,
        marklifeShowSkuText: localGeneral.marklifeShowSkuText !== false,
      }
    });
    onClose();
  };

  // Impresión de ticket térmico continuo estándar vía navegador
  const handleTestPrintTicket = () => {
    const generalToSave = { ...localGeneral };
    if (!localGeneral.labelRollId) {
      delete generalToSave.labelRollId;
    }
    onSave(activeView, {
      columns: localColumns,
      general: {
        ...generalToSave,
        marklifeBarcodeOnly: localGeneral.marklifeBarcodeOnly !== false,
        marklifeShowSkuText: localGeneral.marklifeShowSkuText !== false,
      }
    });

    executeThermalPrint({
      elementId: 'thermal-ticket-root',
      paperWidth: localGeneral.paperWidth || '80mm',
      orientation: localGeneral.orientation || 'portrait',
      cutMarginMm: localGeneral.cutMarginMm !== undefined ? Number(localGeneral.cutMarginMm) : 2,
      rollSizeMm: activeRoll ? { widthMm: activeRoll.widthMm, heightMm: activeRoll.heightMm } : undefined
    });
  };

  // Impresión de prueba directa a Marklife P15 vía Bluetooth BLE
  const handleTestPrintMarklife = async () => {
    setBleSuccessMsg(null);
    try {
      const ok = await printTestBle(currentRollId, marklifeOptions);
      if (ok) {
        setBleSuccessMsg('¡Etiqueta de prueba enviada con éxito a la Marklife P15!');
        setTimeout(() => setBleSuccessMsg(null), 4000);
      }
    } catch (err) {
      console.error('Error al imprimir prueba Marklife:', err);
    }
  };

  // Impresión por lotes en Marklife P15
  const handleBatchPrintMarklife = async () => {
    const items = sampleItems.length > 0 ? sampleItems : [previewItem];
    setBleSuccessMsg(null);
    setBleProgress({ current: 0, total: items.length });

    try {
      const count = await printBatchBle(items, currentRollId, (curr, tot) => {
        setBleProgress({ current: curr, total: tot });
      }, marklifeOptions);
      setBleProgress(null);
      if (count > 0) {
        setBleSuccessMsg(`¡${count} etiquetas impresas exitosamente en la Marklife P15!`);
        setTimeout(() => setBleSuccessMsg(null), 4500);
      }
    } catch (err) {
      setBleProgress(null);
      console.error('Error al imprimir lote en Marklife:', err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-5xl overflow-hidden border border-slate-200 dark:border-slate-800 flex flex-col max-h-[94vh]">
        
        {/* HEADER */}
        <div className="px-5 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-800/60 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20 shrink-0">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-slate-800 dark:text-slate-100 leading-tight">
                  Centro de Impresión Térmica y Etiquetas
                </h2>
                <span className="bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-indigo-200 dark:border-indigo-800/60">
                  {activeView}
                </span>
                {sampleItems.length > 0 && (
                  <span className="bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-bold px-2 py-0.5 rounded-full border border-blue-200 dark:border-blue-800/50">
                    {sampleItems.length} {sampleItems.length === 1 ? 'registro' : 'registros'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Configura tickets continuos (80mm/58mm POS) y etiquetas portátiles adhesivas Marklife P15 (Bluetooth BLE)
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* NAVEGACIÓN POR PESTAÑAS (SUPERIOR) */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/40 p-1.5 gap-1.5 shrink-0 overflow-x-auto no-scrollbar">
          <button
            onClick={() => {
              setActiveTab('columns');
              setPreviewMode('ticket');
            }}
            className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              activeTab === 'columns' 
                ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs' 
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 text-blue-500" />
            <span>Columnas del Ticket</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300">
              {visibleCount}
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('general');
              setPreviewMode('ticket');
            }}
            className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              activeTab === 'general' 
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs' 
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Settings className="w-3.5 h-3.5 text-slate-500" />
            <span>Formato Continuo (80/58mm)</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('marklife');
              setPreviewMode('marklife');
            }}
            className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              activeTab === 'marklife' 
                ? 'bg-indigo-600 text-white shadow-xs' 
                : 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
            }`}
          >
            <Bluetooth className="w-3.5 h-3.5" />
            <span>Marklife P15 (Bluetooth BLE)</span>
            {isBleConnected ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-500 text-white px-1.5 py-0.2 rounded-full">
                <CheckCircle2 className="w-3 h-3" /> Conectada
              </span>
            ) : (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-indigo-200/60 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200">
                Portátil
              </span>
            )}
          </button>

          {/* Tab de Previsualización solo en móvil */}
          <button
            onClick={() => setActiveTab('preview')}
            className={`lg:hidden px-3 py-1.5 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 shrink-0 ml-auto cursor-pointer ${
              activeTab === 'preview' 
                ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs' 
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Previsualizar</span>
          </button>
        </div>

        {/* CUERPO PRINCIPAL (Split Grid en Desktop: Configuración Izquierda, Previsualización Derecha) */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-0">
          
          {/* PANEL IZQUIERDO: CONFIGURACIONES */}
          <div className={`lg:col-span-7 flex flex-col overflow-hidden border-r border-slate-200 dark:border-slate-800 ${
            activeTab === 'preview' ? 'hidden lg:flex' : 'flex'
          }`}>

            {/* PESTAÑA 1: COLUMNAS DEL TICKET */}
            {activeTab === 'columns' && (
              <div className="flex-1 flex flex-col overflow-hidden">
                {/* Barra de herramientas */}
                <div className="p-3.5 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-800/20 space-y-2.5 shrink-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={handleResetToSmartDefaults}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/80 border border-indigo-200 dark:border-indigo-800 rounded-lg transition-colors cursor-pointer"
                        title="Restablecer columnas recomendadas automáticamente"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                        Recomendados
                      </button>
                      <button
                        onClick={() => handleSelectAll(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors cursor-pointer"
                      >
                        <CheckSquare className="w-3.5 h-3.5 text-blue-500" />
                        Todo
                      </button>
                      <button
                        onClick={() => handleSelectAll(false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors cursor-pointer"
                      >
                        <Square className="w-3.5 h-3.5 text-slate-400" />
                        Ninguno
                      </button>
                    </div>

                    <div className="text-xs font-bold text-slate-600 dark:text-slate-400">
                      <span className="text-blue-600 dark:text-blue-400">{visibleCount}</span> de {headers.length} columnas visibles
                    </div>
                  </div>

                  {/* Buscador de columnas */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={columnSearch}
                      onChange={(e) => setColumnSearch(e.target.value)}
                      placeholder="Buscar columna en esta tabla..."
                      className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Lista de columnas scrolleable */}
                <div className="flex-1 overflow-y-auto p-3.5 space-y-2 no-scrollbar">
                  {filteredHeaders.length === 0 ? (
                    <div className="text-center py-8 text-slate-400 text-xs">
                      No se encontraron columnas que coincidan con "{columnSearch}"
                    </div>
                  ) : (
                    filteredHeaders.map(header => {
                      const colConfig = localColumns[header] || getDefaultColumnConfig(header);
                      return (
                        <div 
                          key={header}
                          className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                            colConfig.show 
                              ? 'bg-blue-50/40 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900/60 shadow-2xs' 
                              : 'bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/60 opacity-60'
                          }`}
                        >
                          <label className="flex items-center gap-2.5 cursor-pointer min-w-0 flex-1">
                            <input 
                              type="checkbox" 
                              className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                              checked={colConfig.show}
                              onChange={(e) => handleUpdateColumn(header, { show: e.target.checked })}
                            />
                            <div className="min-w-0">
                              <p className={`text-xs font-bold truncate ${colConfig.show ? 'text-slate-800 dark:text-slate-100' : 'text-slate-500'}`}>
                                {header}
                              </p>
                            </div>
                          </label>

                          <div className="flex items-center gap-3 shrink-0">
                            <div className="flex items-center gap-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-0.5">
                              <span className="text-[10px] text-slate-400 font-medium">Tamaño:</span>
                              <input 
                                type="number" 
                                className="w-10 text-xs font-bold text-center bg-transparent focus:outline-none"
                                value={colConfig.size || 10}
                                onChange={(e) => handleUpdateColumn(header, { size: Math.max(8, Math.min(24, parseInt(e.target.value, 10) || 10)) })}
                                min={8} 
                                max={24}
                              />
                              <span className="text-[10px] text-slate-400">px</span>
                            </div>
                            
                            <label className="flex items-center gap-1.5 cursor-pointer bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-0.5 shadow-2xs">
                              <input 
                                type="checkbox" 
                                className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                                checked={colConfig.bold}
                                onChange={(e) => handleUpdateColumn(header, { bold: e.target.checked })}
                              />
                              <span className={`text-xs font-semibold ${colConfig.bold ? 'text-slate-900 dark:text-white font-bold' : 'text-slate-500 dark:text-slate-400'}`}>
                                Negrita
                              </span>
                            </label>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* PESTAÑA 2: FORMATO CONTINUO POS (80mm / 58mm) */}
            {activeTab === 'general' && (
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 no-scrollbar">
                
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <FileText className="w-4 h-4 text-blue-500" />
                  <span>Ajustes Generales del Ticket Continuo POS</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                      Título Encabezado
                    </label>
                    <input
                      type="text"
                      value={localGeneral.title || ''}
                      onChange={(e) => setLocalGeneral(prev => ({ ...prev, title: e.target.value }))}
                      placeholder="REPORTE VENCIMIENTOS"
                      className="w-full px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                      Ancho de Papel POS
                    </label>
                    <select
                      value={localGeneral.labelRollId || localGeneral.paperWidth || '80mm'}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '80mm' || val === '58mm') {
                          setLocalGeneral(prev => {
                            const next = { ...prev, paperWidth: val as '80mm' | '58mm' };
                            delete next.labelRollId;
                            return next;
                          });
                        } else {
                          setLocalGeneral(prev => ({
                            ...prev,
                            labelRollId: val
                          }));
                          setBleRollId(val);
                        }
                      }}
                      className="w-full px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <optgroup label="Tickets Continuos (POS)">
                        <option value="80mm">80 mm (Estándar POS)</option>
                        <option value="58mm">58 mm (Compacto Térmico)</option>
                      </optgroup>
                      <optgroup label="Rollos Troquelados (Marklife P15 / Adhesivas)">
                        {ROLLOS.map(r => (
                          <option key={r.id} value={r.id}>{r.nombre} ({r.widthMm}x{r.heightMm} mm)</option>
                        ))}
                      </optgroup>
                    </select>
                    <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                      Impresión continua estándar a través de la ventana de impresión del navegador o USB POS.
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                        Orientación de Impresión
                      </label>
                      <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold">
                        {(localGeneral.orientation || 'portrait') === 'portrait' ? 'Vertical (Recomendado)' : 'Horizontal'}
                      </span>
                    </div>
                    <div className="flex rounded-xl bg-slate-200 dark:bg-slate-700 p-0.5">
                      <button
                        type="button"
                        onClick={() => setLocalGeneral(prev => ({ ...prev, orientation: 'portrait' }))}
                        className={`flex-1 py-1 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          (localGeneral.orientation || 'portrait') === 'portrait'
                            ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <span className="inline-block w-2.5 h-3.5 border-2 border-current rounded-xs"></span>
                        <span>Vertical</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLocalGeneral(prev => ({ ...prev, orientation: 'landscape' }))}
                        className={`flex-1 py-1 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          localGeneral.orientation === 'landscape'
                            ? 'bg-white dark:bg-slate-800 text-amber-600 dark:text-amber-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <span className="inline-block w-3.5 h-2.5 border-2 border-current rounded-xs"></span>
                        <span>Horizontal</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                        Corte Final (Ahorro de Papel)
                      </label>
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                        Sin colas en blanco
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 p-0.5 rounded-xl bg-slate-200 dark:bg-slate-700">
                      {[
                        { value: 0, label: 'Al ras (0 mm)', tip: 'Corte inmediato, máximo ahorro de papel' },
                        { value: 2, label: 'Mínimo (2 mm)', tip: 'Margen de seguridad recomendado' },
                        { value: 5, label: 'Estándar (5 mm)', tip: 'Margen holgado para guillotina separada' },
                      ].map(opt => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setLocalGeneral(prev => ({ ...prev, cutMarginMm: opt.value }))}
                          className={`py-1 px-1.5 text-center rounded-lg transition-all text-xs font-bold cursor-pointer ${
                            (localGeneral.cutMarginMm ?? 2) === opt.value
                              ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                          title={opt.tip}
                        >
                          <span className="block leading-tight">{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="flex items-center gap-1.5 cursor-pointer text-xs text-slate-600 dark:text-slate-400">
                    <input
                      type="checkbox"
                      checked={localGeneral.showDateTime ?? true}
                      onChange={(e) => setLocalGeneral(prev => ({ ...prev, showDateTime: e.target.checked }))}
                      className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <span>Mostrar Fecha y Hora</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer text-xs text-slate-600 dark:text-slate-400">
                    <input
                      type="checkbox"
                      checked={localGeneral.showTotalCount ?? true}
                      onChange={(e) => setLocalGeneral(prev => ({ ...prev, showTotalCount: e.target.checked }))}
                      className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <span>Mostrar Total de Ítems</span>
                  </label>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                    Texto Pie de Página
                  </label>
                  <input
                    type="text"
                    value={localGeneral.footerText || ''}
                    onChange={(e) => setLocalGeneral(prev => ({ ...prev, footerText: e.target.value }))}
                    placeholder="--- FIN DEL REPORTE ---"
                    className="w-full px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>

                {/* Código de barras SKU en ticket continuo */}
                <div className="p-3 bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-2xl space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div className="p-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 mt-0.5">
                        <Barcode className="w-4 h-4" />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={localGeneral.includeSkuBarcode ?? false}
                            onChange={(e) => setLocalGeneral(prev => ({ ...prev, includeSkuBarcode: e.target.checked }))}
                            className="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                          <span>Código de Barras de SKU por Registro</span>
                        </label>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          Genera el código 1D (Code 128) antes del salto de cada producto para escaneo láser en terreno (~8 mm).
                        </p>
                      </div>
                    </div>
                  </div>

                  {localGeneral.includeSkuBarcode && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                          Alto del Código:
                        </span>
                        <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
                          {[6, 8, 10, 12].map(mm => (
                            <button
                              key={mm}
                              type="button"
                              onClick={() => setLocalGeneral(prev => ({ ...prev, barcodeHeightMm: mm }))}
                              className={`px-2 py-0.5 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                                (localGeneral.barcodeHeightMm || 8) === mm
                                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {mm} mm {mm === 8 ? '(Recomendado)' : ''}
                            </button>
                          ))}
                        </div>
                      </div>

                      <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-600 dark:text-slate-400">
                        <input
                          type="checkbox"
                          checked={localGeneral.showBarcodeTextInReport ?? false}
                          onChange={(e) => setLocalGeneral(prev => ({ ...prev, showBarcodeTextInReport: e.target.checked }))}
                          className="w-3 h-3 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                        <span>Texto numérico bajo barras</span>
                      </label>
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* PESTAÑA 3: IMPRESORA PORTÁTIL MARKLIFE P15 (BLUETOOTH BLE) */}
            {activeTab === 'marklife' && (
              <MarklifeConfigTab
                isBleSupported={isBleSupported}
                isBleConnected={isBleConnected}
                isBleConnecting={isBleConnecting}
                isBlePrinting={isBlePrinting}
                bleDeviceName={bleDeviceName}
                bleBatteryLevel={bleBatteryLevel}
                bleError={bleError}
                bleSuccessMsg={bleSuccessMsg}
                bleProgress={bleProgress}
                connectBle={connectBle}
                disconnectBle={disconnectBle}
                handleTestPrintMarklife={handleTestPrintMarklife}
                handleBatchPrintMarklife={handleBatchPrintMarklife}
                currentRollId={currentRollId}
                onSelectRoll={(newRollId) => {
                  setBleRollId(newRollId);
                  setLocalGeneral(prev => ({ ...prev, labelRollId: newRollId }));
                }}
                calidadRollo={calidadRollo}
                skuDeMuestra={skuDeMuestra}
                localGeneral={localGeneral}
                setLocalGeneral={setLocalGeneral}
                visibleCount={visibleCount}
                sampleCount={sampleItems.length}
              />
            )}

          </div>

          {/* PANEL DERECHO: PREVISUALIZACIÓN EN VIVO (Ticket Continuo o Etiqueta Marklife) */}
          <TicketPreviewPanel
            activeTab={activeTab}
            previewMode={previewMode}
            setPreviewMode={setPreviewMode}
            localGeneral={localGeneral}
            setLocalGeneral={setLocalGeneral}
            localColumns={localColumns}
            previewItem={previewItem}
            sampleItems={sampleItems}
            activeRoll={activeRoll}
            previewCanvasRef={previewCanvasRef}
            skuHeader={skuHeader}
            descHeader={descHeader}
            dateHeader={dateHeader}
            loteHeader={loteHeader}
            cantHeader={cantHeader}
            showSku={showSku}
            showDesc={showDesc}
            showDate={showDate}
            showLote={showLote}
            showCant={showCant}
            otherConfiguredHeaders={otherConfiguredHeaders}
            visibleCount={visibleCount}
            skuDeMuestra={skuDeMuestra}
            isBleConnected={isBleConnected}
            isBleConnecting={isBleConnecting}
            isBlePrinting={isBlePrinting}
            isBleSupported={isBleSupported}
            connectBle={connectBle}
            handleTestPrintTicket={handleTestPrintTicket}
            handleTestPrintMarklife={handleTestPrintMarklife}
          />

        </div>

        {/* PIE DEL MODAL CON ACCIONES */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-3 shrink-0">
          <button
            onClick={handleResetToSmartDefaults}
            className="px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restablecer</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
            >
              Cerrar
            </button>
            <button
              onClick={handleSaveAndClose}
              className="px-5 py-2 text-xs sm:text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 active:scale-95 rounded-xl transition-all shadow-md shadow-blue-500/20 cursor-pointer"
            >
              Guardar Configuración
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
