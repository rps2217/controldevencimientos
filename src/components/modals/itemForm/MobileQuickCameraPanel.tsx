import React, { useCallback } from 'react';
import {
  AlertCircle,
  Camera,
  Eye,
  EyeOff,
  Flashlight,
  FlashlightOff,
  RefreshCw,
  X,
} from 'lucide-react';
import { useBarcodeScanner } from '../../../hooks/useBarcodeScanner';

const SCANNER_ELEMENT_ID = 'mobile-vencimiento-quick-scanner';

interface MobileQuickCameraPanelProps {
  keepCameraOpen: boolean;
  onToggleKeepCameraOpen: () => void;
  onCloseCamera: () => void;
  onScanDecoded: (decodedText: string) => void;
}

export const MobileQuickCameraPanel: React.FC<MobileQuickCameraPanelProps> = React.memo(({
  keepCameraOpen,
  onToggleKeepCameraOpen,
  onCloseCamera,
  onScanDecoded,
}) => {
  const handleCameraScan = useCallback(
    (decodedText: string) => {
      onScanDecoded(decodedText);
      if (!keepCameraOpen) {
        onCloseCamera();
      }
    },
    [onScanDecoded, keepCameraOpen, onCloseCamera]
  );

  const {
    status: scannerStatus,
    error: scannerError,
    cameras,
    hasTorch,
    torchOn,
    switchCamera,
    toggleTorch,
  } = useBarcodeScanner({
    elementId: SCANNER_ELEMENT_ID,
    active: true,
    onScan: handleCameraScan,
    stopOnScan: !keepCameraOpen,
    repeatWindowMs: 1400,
    throttleMs: 350,
    torchOptimistic: true,
    qrbox: (viewfinderWidth, viewfinderHeight) => ({
      width: Math.max(180, Math.min(300, Math.floor(viewfinderWidth * 0.84))),
      height: Math.max(96, Math.min(148, Math.floor(viewfinderHeight * 0.64))),
    }),
    fps: 15,
  });

  return (
    <section
      data-testid="mobile-camera-viewfinder"
      className="rounded-2xl border border-[var(--app-border-strong)] bg-[var(--app-surface)] overflow-hidden shadow-sm"
    >
      {/* Visor limpio y despejado: solo controles flotantes mínimos en las esquinas superiores */}
      <div className="relative w-full h-52 sm:h-56 bg-[#0d1014] flex items-center justify-center overflow-hidden">
        <div
          id={SCANNER_ELEMENT_ID}
          className="w-full h-full [&_video]:!w-full [&_video]:!h-full [&_video]:!object-cover [&_#qr-shaded-region]:!hidden"
        />

        {scannerStatus !== 'RUNNING' && !scannerError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-200 bg-[#0d1014]/90 text-xs font-medium z-10">
            <Camera className="w-6 h-6 text-sky-400" />
            <span>Iniciando cámara...</span>
          </div>
        )}

        {/* Retícula despejada con esquinas en L y láser horizontal sutil */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-7 top-12 bottom-7 flex items-center justify-center"
        >
          <span className="absolute top-0 left-0 h-6 w-6 border-t-[3px] border-l-[3px] border-white/85 rounded-tl-xl" />
          <span className="absolute top-0 right-0 h-6 w-6 border-t-[3px] border-r-[3px] border-white/85 rounded-tr-xl" />
          <span className="absolute bottom-0 left-0 h-6 w-6 border-b-[3px] border-l-[3px] border-white/85 rounded-bl-xl" />
          <span className="absolute bottom-0 right-0 h-6 w-6 border-b-[3px] border-r-[3px] border-white/85 rounded-br-xl" />
          <div className="w-full h-[2px] bg-gradient-to-r from-rose-500/25 via-rose-500 to-rose-500/25 shadow-[0_0_10px_2px_rgba(244,63,94,0.65)] rounded-full" />
        </div>

        {/* Controles superiores flotantes compactos (inspirados en visor de conteo) */}
        <div className="absolute top-2.5 inset-x-2.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={onCloseCamera}
              aria-label="Cerrar cámara"
              className="touch-compact h-9 px-3 rounded-full bg-black/60 hover:bg-black/75 backdrop-blur-md border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
              <span>Cerrar</span>
            </button>

            {cameras.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  void switchCamera();
                }}
                aria-label="Cambiar cámara"
                className="touch-compact h-9 w-9 rounded-full bg-black/60 hover:bg-black/75 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer active:scale-95"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
          </div>

          {hasTorch && (
            <button
              type="button"
              onClick={() => {
                void toggleTorch();
              }}
              aria-label="Alternar linterna"
              aria-pressed={torchOn}
              className={`touch-compact pointer-events-auto h-9 w-9 rounded-full backdrop-blur-md border flex items-center justify-center transition-colors cursor-pointer active:scale-95 ${
                torchOn
                  ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-sm'
                  : 'bg-black/60 hover:bg-black/75 text-white border-white/15'
              }`}
            >
              {torchOn ? <Flashlight className="w-4 h-4" /> : <FlashlightOff className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Barra de modo fuera del visor para no tapar la cámara */}
      <div className="px-2.5 py-1.5 border-t border-[var(--app-border)] bg-[var(--app-surface)] flex items-center justify-between gap-2">
        <button
          type="button"
          aria-pressed={keepCameraOpen}
          onClick={onToggleKeepCameraOpen}
          className={`touch-compact min-h-[36px] px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
            keepCameraOpen
              ? 'bg-emerald-600/15 dark:bg-emerald-500/20 border-emerald-600/40 dark:border-emerald-400/50 text-emerald-800 dark:text-emerald-200'
              : 'bg-[var(--app-contrast-well)] border-[var(--app-border-strong)] text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
          }`}
        >
          {keepCameraOpen ? <Eye className="w-3.5 h-3.5 shrink-0" /> : <EyeOff className="w-3.5 h-3.5 shrink-0" />}
          <span>Mantener abierta</span>
        </button>

        <span className="text-[11px] font-medium text-[var(--app-ink-muted)] truncate">
          {keepCameraOpen ? 'Escaneo continuo' : '1 lectura y cierra'}
        </span>
      </div>

      {scannerError && (
        <div className="px-3 py-2 bg-amber-50 dark:bg-amber-950/70 border-t border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{scannerError}</span>
        </div>
      )}
    </section>
  );
});

MobileQuickCameraPanel.displayName = 'MobileQuickCameraPanel';
