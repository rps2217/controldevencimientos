import React, { useCallback } from 'react';
import { AlertCircle, Camera, Eye, EyeOff, Flashlight, RefreshCw, X } from 'lucide-react';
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
    qrbox: { width: 240, height: 105 },
    fps: 15,
  });

  return (
    <section
      data-testid="mobile-camera-viewfinder"
      className="rounded-xl border border-[var(--app-border-strong)] bg-slate-950 overflow-hidden shadow-sm"
    >
      <div className="relative w-full h-36 bg-slate-950 flex items-center justify-center overflow-hidden">
        <div id={SCANNER_ELEMENT_ID} className="w-full h-full" />

        {scannerStatus !== 'RUNNING' && !scannerError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-slate-200 bg-slate-950/90 text-xs font-medium">
            <Camera className="w-5 h-5 text-sky-400" />
            <span>Iniciando cámara...</span>
          </div>
        )}

        {/* Retícula de encuadre centrada sin interferir con la barra inferior */}
        <div className="pointer-events-none absolute inset-x-10 top-5 bottom-12 border-2 border-sky-400/80 rounded-lg" />

        {/* Barra de controles compacta en scrim oscuro para conservar altura vertical */}
        <div className="absolute inset-x-0 bottom-0 px-2 py-1.5 bg-gradient-to-t from-slate-950/95 via-slate-950/85 to-slate-950/60 backdrop-blur-sm border-t border-white/10 flex items-center justify-between gap-1.5">
          <button
            type="button"
            aria-pressed={keepCameraOpen}
            onClick={onToggleKeepCameraOpen}
            className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              keepCameraOpen
                ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-100'
                : 'bg-white/10 border-white/20 text-slate-200 hover:bg-white/15'
            }`}
          >
            {keepCameraOpen ? <Eye className="w-3.5 h-3.5 shrink-0" /> : <EyeOff className="w-3.5 h-3.5 shrink-0" />}
            <span>Mantener abierta</span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {hasTorch && (
              <button
                type="button"
                onClick={() => {
                  void toggleTorch();
                }}
                aria-label="Alternar linterna"
                className={`min-w-[38px] min-h-[38px] px-2 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                  torchOn
                    ? 'bg-amber-500/30 border-amber-400 text-amber-200'
                    : 'bg-white/10 border-white/20 text-slate-200 hover:bg-white/15'
                }`}
              >
                <Flashlight className="w-4 h-4" />
              </button>
            )}

            {cameras.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  void switchCamera();
                }}
                aria-label="Cambiar cámara"
                className="min-w-[38px] min-h-[38px] px-2 rounded-lg border border-white/20 bg-white/10 text-slate-200 hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onCloseCamera}
              aria-label="Cerrar cámara"
              className="min-h-[38px] px-2.5 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-semibold text-white flex items-center gap-1 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cerrar</span>
            </button>
          </div>
        </div>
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
