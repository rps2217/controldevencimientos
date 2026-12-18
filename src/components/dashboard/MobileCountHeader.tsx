import React from 'react';
import { ArrowLeft, Scan, X } from 'lucide-react';

export interface MobileCountHeaderProps {
  onClose?: () => void;
  sheetTitle?: string;
  scanActive?: boolean;
  onToggleScan?: () => void;
}

export const MobileCountHeader: React.FC<MobileCountHeaderProps> = ({
  onClose,
  sheetTitle = 'Vencimientos',
  scanActive = false,
  onToggleScan,
}) => (
  <header className="flex-shrink-0 border-b border-slate-800 bg-slate-950 px-3 py-3">
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onClose}
        disabled={!onClose}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-slate-300 transition-colors hover:bg-slate-700 disabled:opacity-40"
        aria-label="Volver"
      >
        <ArrowLeft className="h-5 w-5" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Conteo</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> En vivo
          </span>
        </div>
        <h1 className="truncate text-lg font-black leading-tight text-slate-100">{sheetTitle}</h1>
      </div>
      {onToggleScan && (
        <button
          type="button"
          onClick={onToggleScan}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white transition-colors ${
            scanActive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'
          }`}
          aria-label={scanActive ? 'Detener cámara' : 'Activar cámara'}
        >
          {scanActive ? <X className="h-5 w-5" /> : <Scan className="h-5 w-5" />}
        </button>
      )}
    </div>
  </header>
);
