import React from 'react';
import {
  Printer,
  Sliders,
  Receipt,
  Barcode,
  Scissors,
  Bluetooth,
  Tag
} from 'lucide-react';
import {
  TicketColumnConfig,
  TicketGeneralSettings,
  InventoryItem
} from '../../../types';
import { findColumnBySemantic } from '../../../utils/columnAliases';
import { formatDisplayDate } from '../../../utils/pureCalculations';
import { generateBarcodeSvgString } from '../../../utils/barcodeGenerator';
import { LabelMedia } from '../../../utils/labelMediaProfile';

interface TicketPreviewPanelProps {
  activeTab: 'columns' | 'general' | 'marklife' | 'preview';
  previewMode: 'ticket' | 'marklife';
  setPreviewMode: (mode: 'ticket' | 'marklife') => void;
  localGeneral: TicketGeneralSettings;
  setLocalGeneral: React.Dispatch<React.SetStateAction<TicketGeneralSettings>>;
  localColumns: Record<string, TicketColumnConfig>;
  previewItem: InventoryItem;
  sampleItems: InventoryItem[];
  activeRoll: LabelMedia;
  previewCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  skuHeader?: string;
  descHeader?: string;
  dateHeader?: string;
  loteHeader?: string;
  cantHeader?: string;
  showSku: boolean;
  showDesc: boolean;
  showDate: boolean;
  showLote: boolean;
  showCant: boolean;
  otherConfiguredHeaders: string[];
  visibleCount: number;
  skuDeMuestra: string;
  isBleConnected: boolean;
  isBleConnecting: boolean;
  isBlePrinting: boolean;
  isBleSupported: boolean;
  connectBle: () => void;
  handleTestPrintTicket: () => void;
  handleTestPrintMarklife: () => void;
}

export const TicketPreviewPanel: React.FC<TicketPreviewPanelProps> = ({
  activeTab,
  previewMode,
  setPreviewMode,
  localGeneral,
  setLocalGeneral,
  localColumns,
  previewItem,
  sampleItems,
  activeRoll,
  previewCanvasRef,
  skuHeader,
  descHeader,
  dateHeader,
  loteHeader,
  cantHeader,
  showSku,
  showDesc,
  showDate,
  showLote,
  showCant,
  otherConfiguredHeaders,
  visibleCount,
  skuDeMuestra,
  isBleConnected,
  isBleConnecting,
  isBlePrinting,
  isBleSupported,
  connectBle,
  handleTestPrintTicket,
  handleTestPrintMarklife
}) => {
  return (
    <div
      className={`lg:col-span-5 flex flex-col overflow-hidden bg-slate-100 dark:bg-slate-950 p-3.5 sm:p-5 ${
        activeTab === 'columns' || activeTab === 'general' || activeTab === 'marklife' ? 'hidden lg:flex' : 'flex'
      }`}
    >
      {/* CONMUTADOR DE MODO DE PREVISUALIZACIÓN */}
      <div className="flex items-center justify-between mb-3 shrink-0">
        <div className="flex rounded-xl bg-slate-200 dark:bg-slate-800 p-0.5">
          <button
            type="button"
            onClick={() => setPreviewMode('ticket')}
            className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              previewMode === 'ticket'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Receipt className="w-3 h-3 text-slate-500" />
            <span>Ticket Continuo</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode('marklife')}
            className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              previewMode === 'marklife'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-indigo-600 dark:text-indigo-400 hover:text-indigo-700'
            }`}
          >
            <Tag className="w-3 h-3" />
            <span>Etiqueta Marklife</span>
          </button>
        </div>

        <span className="text-[10px] bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-semibold px-2 py-0.5 rounded-full">
          {previewMode === 'ticket' ? (localGeneral.paperWidth || '80mm') : `${activeRoll.widthMm}×${activeRoll.heightMm}mm`}
        </span>
      </div>

      {/* CONTENIDO DE PREVISUALIZACIÓN */}
      <div className="flex-1 overflow-y-auto flex items-center justify-center p-2 no-scrollbar">
        {/* VISTA PREVIA A: TICKET CONTINUO POS */}
        {previewMode === 'ticket' && (
          <div
            className={`bg-white text-black font-mono leading-tight shadow-xl p-4 border border-slate-300 rounded-sm transition-all duration-200 select-none ${
              localGeneral.paperWidth === '58mm' ? 'w-[56mm] max-w-[240px]' : 'w-[76mm] max-w-[320px]'
            }`}
            style={{ filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.12))' }}
          >
            {/* Encabezado */}
            <div className="text-center border-b border-dashed border-black pb-2 mb-2">
              <h3 className="text-[13px] font-bold tracking-wider uppercase m-0 leading-tight">
                {localGeneral.title || 'REPORTE VENCIMIENTOS'}
              </h3>
              {localGeneral.showDateTime !== false && (
                <p className="text-[10px] m-0 mt-1">Fecha: {new Date().toLocaleString()}</p>
              )}
              {localGeneral.showTotalCount !== false && (
                <p className="text-[10px] m-0">Total ítems: {sampleItems.length || 1}</p>
              )}
            </div>

            {/* Ítems simulados */}
            <div className="space-y-2">
              {[previewItem].map((item, idx) => {
                const skuVal = skuHeader ? String(item[skuHeader] || '780123456789').trim() : '';
                const descVal = descHeader ? String(item[descHeader] || 'PRODUCTO DE MUESTRA 500G').trim() : '';
                const rawDateVal = dateHeader ? item[dateHeader] : '2026-10-31';
                const dateVal = rawDateVal ? formatDisplayDate(rawDateVal) : '';
                const loteVal = loteHeader ? String(item[loteHeader] || 'L-98421').trim() : '';
                const cantVal = cantHeader ? String(item[cantHeader] || '24').trim() : '';

                const skuConf = skuHeader ? localColumns[skuHeader] : undefined;
                const descConf = descHeader ? localColumns[descHeader] : undefined;
                const dateConf = dateHeader ? localColumns[dateHeader] : undefined;
                const loteConf = loteHeader ? localColumns[loteHeader] : undefined;
                const cantConf = cantHeader ? localColumns[cantHeader] : undefined;

                return (
                  <div key={idx} className="border-b border-dotted border-black pb-2">
                    {/* SKU + Descripción */}
                    {((showSku && skuVal) || (showDesc && descVal)) && (
                      <div className="leading-snug">
                        {showSku && skuVal && (
                          <span
                            style={{ fontSize: `${skuConf?.size || 12}px` }}
                            className={`font-mono ${skuConf?.bold ? 'font-bold' : 'font-normal'}`}
                          >
                            [{skuVal}]{descVal && descVal !== skuVal ? ' ' : ''}
                          </span>
                        )}
                        {showDesc && descVal && descVal !== skuVal && (
                          <span
                            style={{ fontSize: `${descConf?.size || 12}px` }}
                            className={descConf?.bold ? 'font-bold' : 'font-normal'}
                          >
                            {descVal}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Lote & Cantidad */}
                    {((showLote && loteVal) || (showCant && cantVal)) && (
                      <div className="text-[10px] flex gap-3 text-black mt-1">
                        {showLote && loteVal && (
                          <span
                            style={{ fontSize: `${loteConf?.size || 10}px` }}
                            className={loteConf?.bold ? 'font-bold' : 'font-normal'}
                          >
                            Lote: {loteVal}
                          </span>
                        )}
                        {showCant && cantVal && (
                          <span
                            style={{ fontSize: `${cantConf?.size || 10}px` }}
                            className={cantConf?.bold ? 'font-bold' : 'font-normal'}
                          >
                            Cant: {cantVal}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Otras columnas */}
                    {otherConfiguredHeaders.map(h => {
                      const rawVal = item[h] || 'Valor';
                      const isDateColumn = findColumnBySemantic([h], 'fecha_vc') !== undefined
                        || findColumnBySemantic([h], 'fecha_retiro') !== undefined
                        || (/fecha/i.test(h) && !/evento|incidencia|tipo/i.test(h));
                      const displayVal = isDateColumn && rawVal !== 'Valor' ? formatDisplayDate(rawVal) : String(rawVal);
                      const hConf = localColumns[h];
                      return (
                        <div
                          key={h}
                          style={{ fontSize: `${hConf?.size || 10}px` }}
                          className={`mt-0.5 text-black ${hConf?.bold ? 'font-bold' : 'font-normal'}`}
                        >
                          <span className="opacity-80">{h}: </span>
                          <span>{displayVal}</span>
                        </div>
                      );
                    })}

                    {/* Fecha Vencimiento */}
                    {showDate && dateVal && (
                      <div
                        style={{ fontSize: `${dateConf?.size || 11}px` }}
                        className={`mt-1 ${dateConf?.bold ? 'font-bold' : 'font-medium'}`}
                      >
                        <span>F.Venc: </span>
                        <span>{dateVal}</span>
                      </div>
                    )}

                    {/* Código de barras 1D */}
                    {localGeneral.includeSkuBarcode && skuVal && (
                      <div className="mt-1.5 mb-0.5 w-full flex flex-col items-center justify-center overflow-hidden">
                        <div
                          className="w-full flex justify-center items-center"
                          style={{
                            height: `${localGeneral.barcodeHeightMm || 8}mm`,
                            maxHeight: `${localGeneral.barcodeHeightMm || 8}mm`
                          }}
                          dangerouslySetInnerHTML={{
                            __html: generateBarcodeSvgString(skuVal, {
                              width: localGeneral.paperWidth === '58mm' ? 1.4 : 1.7,
                              height: Math.round((localGeneral.barcodeHeightMm || 8) * 3.78),
                              showText: localGeneral.showBarcodeTextInReport ?? false,
                              fontSize: 9,
                              quietZone: 4,
                              color: '#000000',
                              background: 'transparent'
                            })
                          }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Pie de página */}
            <div
              className="text-center border-t border-dashed border-black mt-2 pt-1 text-[10px] font-bold"
              style={{ paddingBottom: `${localGeneral.cutMarginMm ?? 2}mm` }}
            >
              {localGeneral.footerText || '--- FIN DEL REPORTE ---'}
            </div>

            {/* Indicador de corte */}
            <div className="mt-2 pt-1 border-t-2 border-dotted border-rose-500/60 flex items-center justify-center gap-1.5 text-[9px] font-bold text-rose-600">
              <Scissors className="w-3 h-3 rotate-90" />
              <span>CORTE TÉRMICO {(localGeneral.cutMarginMm ?? 2) > 0 ? `(+${localGeneral.cutMarginMm ?? 2}mm)` : '(AL RAS)'}</span>
            </div>
          </div>
        )}

        {/* VISTA PREVIA B: ETIQUETA ADHESIVA MARKLIFE P15 */}
        {previewMode === 'marklife' && (
          <div className="flex flex-col items-center justify-center space-y-3 w-full max-w-xs">
            {/* Selector rápido de modo directo en la previsualización */}
            <div className="flex items-center gap-1 p-1 bg-slate-200 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => setLocalGeneral(prev => ({ ...prev, marklifeBarcodeOnly: true }))}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
                  localGeneral.marklifeBarcodeOnly !== false
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                <Barcode className="w-3 h-3" />
                <span>Solo Barras</span>
              </button>
              <button
                type="button"
                onClick={() => setLocalGeneral(prev => ({ ...prev, marklifeBarcodeOnly: false }))}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
                  localGeneral.marklifeBarcodeOnly === false
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                <Sliders className="w-3 h-3" />
                <span>Con Columnas ({visibleCount})</span>
              </button>
            </div>

            {/* Etiqueta adhesiva troquelada simulada */}
            <div className="p-3 bg-white dark:bg-slate-900 rounded-3xl shadow-xl border-2 border-dashed border-indigo-200 dark:border-indigo-900/80 flex flex-col items-center justify-center space-y-2 relative">
              <div className="flex items-center justify-between w-full px-1">
                <span className="text-[10px] uppercase font-bold tracking-wider text-indigo-600 dark:text-indigo-400">
                  Troquel {activeRoll.widthMm} × {activeRoll.heightMm} mm
                </span>
                <span className="text-[9px] font-semibold text-slate-500">
                  {localGeneral.marklifeBarcodeOnly !== false
                    ? (localGeneral.marklifeShowSkuText !== false ? 'Barras + SKU' : 'Puras Barras')
                    : `${visibleCount} cols`}
                </span>
              </div>

              <div className="p-2.5 bg-white rounded-xl shadow-xs border border-slate-300 inline-block overflow-hidden max-w-full">
                <canvas
                  ref={previewCanvasRef}
                  className="max-h-44 object-contain"
                  style={{ imageRendering: 'pixelated' }}
                />
              </div>

              <div className="flex items-center justify-between w-full text-[10px] text-slate-500 dark:text-slate-400 px-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                <span>203 DPI Monocromo</span>
                <span>Rotación Code128 90°</span>
              </div>
            </div>

            {/* Resumen del ítem mostrado */}
            <div className="text-center text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-bold text-slate-700 dark:text-slate-200">SKU: {skuDeMuestra}</span>
              {sampleItems.length > 1 && (
                <span className="block text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold mt-0.5">
                  +{sampleItems.length - 1} etiquetas adicionales en este lote
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* BOTONES DE DISPARO RÁPIDO DENTRO DE PREVISUALIZACIÓN */}
      <div className="mt-3 shrink-0">
        {previewMode === 'ticket' ? (
          <button
            type="button"
            onClick={handleTestPrintTicket}
            className="w-full py-2.5 px-3 text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-xl transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-indigo-500" />
            <span>Imprimir Ticket Continuo (POS)</span>
          </button>
        ) : (
          <div className="space-y-1.5">
            {isBleConnected ? (
              <button
                type="button"
                disabled={isBlePrinting}
                onClick={handleTestPrintMarklife}
                className="w-full py-2.5 px-3 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 rounded-xl transition-all shadow-md shadow-indigo-600/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isBlePrinting ? 'Imprimiendo en Marklife...' : 'Imprimir en Marklife P15'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!isBleSupported || isBleConnecting}
                onClick={connectBle}
                className="w-full py-2.5 px-3 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 rounded-xl transition-all shadow-md shadow-indigo-600/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Bluetooth className="w-3.5 h-3.5" />
                <span>Conectar Marklife P15 para Imprimir</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
