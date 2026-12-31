import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  X,
  Scan,
  AlertCircle,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  RefreshCw,
} from 'lucide-react';
import { useBarcodeScanner } from '../../hooks/useBarcodeScanner';
import { parseGs1Barcode, formatGs1Summary, type Gs1ParseResult } from '../../utils/gs1Parser';
import { playScanBeep, unlockAudioFeedback } from '../../utils/audioFeedback';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (decodedText: string) => void;
  onGs1Scan?: (parsed: Gs1ParseResult) => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onScanSuccess,
  onGs1Scan,
}) => {
  const [manualCode, setManualCode] = useState('');
  const elementId = 'reader-container';

  const manualGs1 = useMemo(() => parseGs1Barcode(manualCode), [manualCode]);

  useEffect(() => {
    if (isOpen) {
      unlockAudioFeedback();
    }
  }, [isOpen]);

  const emitScan = (rawText: string) => {
    playScanBeep();
    const parsed = parseGs1Barcode(rawText);
    if (onGs1Scan) {
      onGs1Scan(parsed);
    }
    const primaryCode = parsed.isGs1
      ? (parsed.ean13Candidate || parsed.gtin14 || rawText)
      : rawText;
    onScanSuccess(primaryCode);
    onClose();
  };

  // Un solo disparo: al leer, el hook detiene la cámara y aquí se cierra el modal.
  const {
    status,
    error,
    cameras,
    hasTorch,
    torchOn,
    switchCamera,
    toggleTorch,
  } = useBarcodeScanner({
    elementId,
    active: isOpen,
    stopOnScan: true,
    qrbox: { width: 280, height: 180 },
    onScan: (code) => {
      emitScan(code);
    },
  });

  const handleManualSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = manualCode.trim();
    if (clean) {
      emitScan(clean);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center z-[150] p-0 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-[var(--app-surface)] text-[var(--app-ink)] rounded-t-3xl sm:rounded-3xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col animate-in slide-in-from-bottom sm:zoom-in-95 duration-200 border border-[var(--app-border-strong)] max-h-[95dvh]">
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-[var(--app-border-strong)] sm:hidden shrink-0" aria-hidden="true" />

        <div className="px-4 py-3.5 sm:p-5 border-b border-[var(--app-border)] flex items-center justify-between bg-[var(--app-chrome)] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-blue-500/15 text-blue-600 dark:text-blue-400 rounded-xl shrink-0">
              <Scan className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-[var(--app-ink)] truncate">
                Escáner EAN / GS1 DataMatrix
              </h3>
              <p className="text-[11px] sm:text-xs text-[var(--app-ink-muted)] truncate">
                Apunta al código de barras o caja farmacéutica 2D
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center text-[var(--app-ink-muted)] hover:text-[var(--app-ink)] rounded-xl hover:bg-[var(--app-chrome-hover)] transition-colors cursor-pointer shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 flex flex-col items-center overflow-y-auto">
          <div className="w-full aspect-[4/3] bg-black rounded-2xl overflow-hidden relative shadow-inner flex items-center justify-center border border-[var(--app-border-strong)]">
            <div id={elementId} className="w-full h-full" />
            {status !== 'RUNNING' && !error && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 gap-2 bg-[#16191f]">
                <Camera className="w-8 h-8 text-blue-400" />
                <span className="text-xs font-medium">Iniciando cámara...</span>
              </div>
            )}
            {/* Viewfinder Overlay Box */}
            <div className="absolute inset-x-10 inset-y-12 border-2 border-blue-400/75 rounded-xl pointer-events-none flex items-center justify-center">
              <div className="w-full h-0.5 bg-red-500/80" />
            </div>

            {/* Frosted camera controls overlay */}
            {(hasTorch || cameras.length > 1) && status === 'RUNNING' && (
              <div className="absolute bottom-2.5 inset-x-2.5 flex items-center justify-center gap-2 pointer-events-auto">
                {hasTorch && (
                  <button
                    type="button"
                    onClick={() => { void toggleTorch(); }}
                    aria-label={torchOn ? 'Apagar linterna' : 'Encender linterna'}
                    aria-pressed={torchOn}
                    className={`flex h-10 items-center gap-1.5 px-3 rounded-xl text-xs font-semibold backdrop-blur-md border transition-colors cursor-pointer ${
                      torchOn
                        ? 'bg-amber-500/90 text-slate-950 border-amber-300'
                        : 'bg-black/60 text-white border-white/25 hover:bg-black/75'
                    }`}
                  >
                    {torchOn ? <Flashlight className="w-4 h-4" /> : <FlashlightOff className="w-4 h-4" />}
                    <span>{torchOn ? 'Linterna ON' : 'Linterna'}</span>
                  </button>
                )}
                {cameras.length > 1 && (
                  <button
                    type="button"
                    onClick={() => { void switchCamera(); }}
                    aria-label="Cambiar cámara"
                    className="flex h-10 items-center gap-1.5 px-3 rounded-xl text-xs font-semibold bg-black/60 text-white border border-white/25 backdrop-blur-md hover:bg-black/75 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Girar cámara</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {error && (
            <div className="mt-4 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 w-full">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Manual Input Form fallback */}
          <form onSubmit={handleManualSubmit} className="mt-4 w-full flex gap-2">
            <input
              type="text"
              inputMode="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="SKU, EAN o GS1 (01)...(17)...(10)..."
              className="flex-1 min-h-11 px-3.5 py-2.5 bg-[var(--app-contrast-well)] border border-[var(--app-border-strong)] rounded-xl text-sm font-mono text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:outline-none focus:bg-[var(--app-surface-elevated)] focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="min-h-11 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white font-bold text-xs rounded-xl shadow-xs transition-all shrink-0 cursor-pointer"
            >
              Buscar
            </button>
          </form>

          {manualGs1.isGs1 && (
            <div className="mt-2.5 w-full p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center gap-2 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate">GS1 detectado: {formatGs1Summary(manualGs1)}</span>
            </div>
          )}

          <p className="text-xs text-[var(--app-ink-muted)] text-center mt-3">
            Soporta códigos EAN/UPC, CODE 128, QR y GS1 DataMatrix de medicamentos.
          </p>
        </div>

        <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 border-t border-[var(--app-border)] bg-[var(--app-chrome)] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-4 py-2.5 bg-[var(--app-surface-elevated)] border border-[var(--app-border-strong)] hover:bg-[var(--app-chrome-hover)] text-[var(--app-ink)] text-xs font-bold rounded-xl transition-colors shadow-xs cursor-pointer"
          >
            Cerrar Escáner
          </button>
        </div>
      </div>
    </div>
  );
};
