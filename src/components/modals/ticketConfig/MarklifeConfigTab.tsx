import React from 'react';
import {
  Printer,
  Sliders,
  Barcode,
  Bluetooth,
  CheckCircle2,
  AlertCircle,
  Battery,
  RefreshCw,
  Play,
  Check,
  Tag,
  Info
} from 'lucide-react';
import { TicketGeneralSettings } from '../../../types';
import {
  ROLLOS,
  evaluateFit,
  fitQuality,
  FIT_QUALITY_LABEL,
  FitQuality
} from '../../../utils/labelMediaProfile';

interface MarklifeConfigTabProps {
  isBleSupported: boolean;
  isBleConnected: boolean;
  isBleConnecting: boolean;
  isBlePrinting: boolean;
  bleDeviceName: string | null;
  bleBatteryLevel: number | null;
  bleError: string | null;
  bleSuccessMsg: string | null;
  bleProgress: { current: number; total: number } | null;
  connectBle: () => void;
  disconnectBle: () => void;
  handleTestPrintMarklife: () => void;
  handleBatchPrintMarklife: () => void;
  currentRollId: string;
  onSelectRoll: (rollId: string) => void;
  calidadRollo: FitQuality | null;
  skuDeMuestra: string;
  localGeneral: TicketGeneralSettings;
  setLocalGeneral: React.Dispatch<React.SetStateAction<TicketGeneralSettings>>;
  visibleCount: number;
  sampleCount: number;
}

export const MarklifeConfigTab: React.FC<MarklifeConfigTabProps> = ({
  isBleSupported,
  isBleConnected,
  isBleConnecting,
  isBlePrinting,
  bleDeviceName,
  bleBatteryLevel,
  bleError,
  bleSuccessMsg,
  bleProgress,
  connectBle,
  disconnectBle,
  handleTestPrintMarklife,
  handleBatchPrintMarklife,
  currentRollId,
  onSelectRoll,
  calidadRollo,
  skuDeMuestra,
  localGeneral,
  setLocalGeneral,
  visibleCount,
  sampleCount
}) => {
  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 no-scrollbar">
      {/* AVISO DE SOPORTE WEB BLUETOOTH */}
      {!isBleSupported && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
            <p className="font-bold">Web Bluetooth no detectado en este navegador</p>
            <p className="leading-relaxed">
              Para conectar directamente con la Marklife P15 por Bluetooth sin instalar controladores, abra esta aplicación en <strong>Google Chrome</strong> (o Microsoft Edge) en su celular Android o PC. En iPhone (iOS) se requiere el navegador gratuito <strong>Bluefy</strong>.
            </p>
          </div>
        </div>
      )}

      {/* TARJETA DE ESTADO Y CONEXIÓN BLUETOOTH */}
      <div className="p-4 rounded-2xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/30 space-y-3 shadow-2xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-xl bg-indigo-600 text-white shadow-xs">
              <Bluetooth className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Impresora Térmica Marklife P15
              </span>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Protocolo L11/Quin 203 DPI · BLE GATT 0xFF00
              </p>
            </div>
          </div>

          {isBleConnected ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Conectada
            </span>
          ) : isBleConnecting ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-blue-300 bg-blue-100 dark:bg-blue-950/70 px-3 py-1 rounded-full animate-pulse border border-blue-200 dark:border-blue-800">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600" /> Buscando...
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-400 bg-slate-200 dark:bg-slate-700 px-2.5 py-1 rounded-full">
              No vinculada
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between pt-2 border-t border-indigo-100 dark:border-indigo-900/40 gap-3">
          <div className="flex items-center gap-3">
            <div>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {bleDeviceName || 'Dispositivo no seleccionado'}
              </p>
              <p className="text-[10px] text-slate-400">
                {isBleConnected ? 'Listo para recibir comandos de impresión' : 'Encienda el botón físico de la impresora antes de vincular'}
              </p>
            </div>
            {bleBatteryLevel !== null && (
              <div className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
                <Battery className="w-3.5 h-3.5 text-emerald-500" />
                <span>{bleBatteryLevel}%</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isBleConnected ? (
              <button
                type="button"
                onClick={disconnectBle}
                className="px-3.5 py-1.5 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-900/50 transition-colors cursor-pointer"
              >
                Desconectar
              </button>
            ) : (
              <button
                type="button"
                disabled={!isBleSupported || isBleConnecting}
                onClick={connectBle}
                className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-md shadow-indigo-600/25 flex items-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
              >
                <Bluetooth className="w-3.5 h-3.5" />
                <span>{isBleConnecting ? 'Buscando...' : 'Conectar Marklife P15'}</span>
              </button>
            )}
          </div>
        </div>

        {bleError && (
          <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 p-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60">
            {bleError}
          </p>
        )}
      </div>

      {/* SELECTOR DE ROLLO TROQUELADO DE ETIQUETAS */}
      <div className="space-y-1.5 p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-700">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-indigo-500" />
            Rollo de Etiquetas Instalado
          </label>
          {calidadRollo && (
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              calidadRollo === 'optimo' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                : calidadRollo === 'ok' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300'
                  : calidadRollo === 'justo' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
            }`}>
              Ajuste: {FIT_QUALITY_LABEL[calidadRollo]}
            </span>
          )}
        </div>

        <select
          value={currentRollId}
          onChange={(e) => onSelectRoll(e.target.value)}
          className="w-full px-3 py-2 text-xs font-bold border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
        >
          {ROLLOS.map((r) => {
            const calidad = fitQuality(evaluateFit(skuDeMuestra, r));
            return (
              <option key={r.id} value={r.id}>
                {r.nombre} ({r.widthMm} × {r.heightMm} mm) · {FIT_QUALITY_LABEL[calidad]}
              </option>
            );
          })}
        </select>
        <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-relaxed">
          La Marklife P15 cuenta con cabezal de 203 DPI (8 puntos/mm). El código de barras <strong>Code128 se gira 90° automáticamente</strong> para maximizar la longitud de las barras y garantizar lectura instantánea con pistola láser.
        </p>
      </div>

      {/* MODO DE CONTENIDO DE LA ETIQUETA MARKLIFE (SOLO CÓDIGO DE BARRAS VS RESPONSIVO) */}
      <div className="space-y-2.5 p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-700">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Barcode className="w-3.5 h-3.5 text-indigo-500" />
            Contenido de la Etiqueta Marklife
          </label>
          <span className="text-[10px] text-slate-500 font-medium">
            {localGeneral.marklifeBarcodeOnly !== false ? 'Modo Puro Barras' : 'Modo Responsivo'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setLocalGeneral(prev => ({ ...prev, marklifeBarcodeOnly: true }))}
            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
              localGeneral.marklifeBarcodeOnly !== false
                ? 'bg-indigo-50/80 dark:bg-indigo-950/50 border-indigo-500 ring-2 ring-indigo-500/20 text-indigo-900 dark:text-indigo-200'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between w-full mb-1">
              <div className="flex items-center gap-1.5 font-bold text-xs">
                <Barcode className="w-3.5 h-3.5 text-indigo-600" />
                <span>Solo Código de Barras</span>
              </div>
              {localGeneral.marklifeBarcodeOnly !== false && (
                <span className="text-[9px] bg-indigo-600 text-white font-bold px-1.5 py-0.5 rounded-full">
                  Activo
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
              Maximiza altura de barras (Code128). Sin textos extra para lectura instantánea con pistola láser.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setLocalGeneral(prev => ({ ...prev, marklifeBarcodeOnly: false }))}
            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
              localGeneral.marklifeBarcodeOnly === false
                ? 'bg-indigo-50/80 dark:bg-indigo-950/50 border-indigo-500 ring-2 ring-indigo-500/20 text-indigo-900 dark:text-indigo-200'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between w-full mb-1">
              <div className="flex items-center gap-1.5 font-bold text-xs">
                <Sliders className="w-3.5 h-3.5 text-indigo-600" />
                <span>Responsivo a Columnas</span>
              </div>
              {localGeneral.marklifeBarcodeOnly === false && (
                <span className="text-[9px] bg-indigo-600 text-white font-bold px-1.5 py-0.5 rounded-full">
                  Activo
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
              Respeta las {visibleCount} columnas activadas en "Columnas del Ticket" (descripción, lote, etc.).
            </p>
          </button>
        </div>

        {localGeneral.marklifeBarcodeOnly !== false && (
          <label className="flex items-center gap-2 pt-1 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={localGeneral.marklifeShowSkuText !== false}
              onChange={(e) => setLocalGeneral(prev => ({ ...prev, marklifeShowSkuText: e.target.checked }))}
              className="rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
            />
            <span>Incluir número legible del SKU al pie de las barras</span>
          </label>
        )}
      </div>

      {/* MENSAJES DE ÉXITO O PROGRESO DE IMPRESIÓN */}
      {bleSuccessMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{bleSuccessMsg}</span>
        </div>
      )}

      {bleProgress && (
        <div className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-900/60 text-indigo-900 dark:text-indigo-200 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-600" />
              Imprimiendo en Marklife P15...
            </span>
            <span>{bleProgress.current} de {bleProgress.total}</span>
          </div>
          <div className="w-full bg-indigo-200 dark:bg-indigo-900 rounded-full h-2 overflow-hidden">
            <div
              className="bg-indigo-600 h-full transition-all duration-300"
              style={{ width: `${Math.round((bleProgress.current / bleProgress.total) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* ACCIONES DIRECTAS DE IMPRESIÓN MARKLIFE */}
      <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Acciones de Impresión Física
          </span>
          <span className="text-[11px] text-slate-500">
            {sampleCount > 0 ? `${sampleCount} ítems en lote` : '1 ítem de muestra'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={isBlePrinting || !isBleConnected}
            onClick={handleTestPrintMarklife}
            className="py-2.5 px-3 text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
          >
            <Printer className="w-3.5 h-3.5 text-indigo-500" />
            <span>{isBlePrinting ? 'Imprimiendo...' : 'Imprimir Etiqueta de Prueba'}</span>
          </button>

          <button
            type="button"
            disabled={isBlePrinting || !isBleConnected}
            onClick={handleBatchPrintMarklife}
            className="py-2.5 px-3 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-md shadow-indigo-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-40"
          >
            <Play className="w-3.5 h-3.5" />
            <span>
              {isBlePrinting
                ? 'Imprimiendo lote...'
                : `Imprimir Lote (${sampleCount > 0 ? sampleCount : 1})`}
            </span>
          </button>
        </div>

        {!isBleConnected && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
            Conecte la impresora Marklife P15 para habilitar los botones de impresión física.
          </p>
        )}
      </div>

      {/* GUÍA RÁPIDA DE USO */}
      <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 space-y-2 text-xs">
        <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
          <Info className="w-4 h-4 text-indigo-500" />
          <span>Instrucciones de Uso Rápido en Bodega</span>
        </div>
        <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-500 dark:text-slate-400 pl-1 leading-relaxed">
          <li>Encienda su impresora <strong>Marklife P15</strong> manteniendo presionado el botón 2 segundos.</li>
          <li>Verifique que el Bluetooth de su dispositivo esté encendido.</li>
          <li>Presione <strong>"Conectar Marklife P15"</strong> y elija el dispositivo en la ventana emergente de Chrome.</li>
          <li>Presione <strong>"Imprimir Etiqueta de Prueba"</strong> para verificar que el troquel corte al ras.</li>
        </ol>
      </div>
    </div>
  );
};
