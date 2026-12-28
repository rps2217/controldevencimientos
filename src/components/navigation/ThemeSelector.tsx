import React, { useEffect, useRef, useState } from 'react';
import { Sun, Contrast, Check } from 'lucide-react';
import { useUiSettings } from '../../context/UiSettingsContext';
import type { ThemeMode } from '../../types';

// Solo dos temas: Claro (marfil / piedra cálida) y Gris (grises medios + alto contraste oscuro).
const OPCIONES: { mode: ThemeMode; label: string; desc: string; icon: React.ReactNode }[] = [
  { mode: 'light', label: 'Modo Claro', desc: 'Marfil y piedra cálida', icon: <Sun className="w-4 h-4 text-amber-600" /> },
  { mode: 'dark-gray', label: 'Modo Gris', desc: 'Grises medios y alto contraste', icon: <Contrast className="w-4 h-4 text-slate-300" /> },
];

/**
 * Selector de tema en la barra superior.
 *
 * Antes vivía en `App.tsx` (una barra aparte, encima del dashboard). Subió aquí junto
 * al buscador para que la configuración del entorno quede en una sola franja y la
 * búsqueda gane protagonismo, al estilo de las vistas de AppSheet.
 */
export const ThemeSelector: React.FC = () => {
  const { themeMode, setThemeMode } = useUiSettings();
  const [abierto, setAbierto] = useState(false);
  const contenedorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const alClicFuera = (e: MouseEvent) => {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('mousedown', alClicFuera);
    return () => document.removeEventListener('mousedown', alClicFuera);
  }, [abierto]);

  const actual = OPCIONES.find(o => o.mode === themeMode) ?? OPCIONES[0];

  return (
    <div className="relative" ref={contenedorRef}>
      <button
        type="button"
        onClick={() => setAbierto(!abierto)}
        className="h-9 w-9 sm:h-10 sm:w-10 rounded-lg bg-[var(--app-surface-elevated)] border border-[var(--app-border-strong)] text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)] transition-colors flex items-center justify-center cursor-pointer active:scale-95 shrink-0"
        title={`Tema visual actual: ${actual.label}`}
        aria-label={`Tema visual actual: ${actual.label}. Cambiar tema`}
        aria-haspopup="true"
        aria-expanded={abierto}
      >
        {actual.icon}
      </button>

      {abierto && (
        <div className="absolute right-0 mt-2 w-64 bg-[var(--app-surface-elevated)] rounded-2xl shadow-2xl border border-[var(--app-border-strong)] p-2 z-50 text-xs animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="px-3 py-1.5 text-[10px] uppercase font-bold text-[var(--app-ink-muted)] tracking-wider">
            Tema Visual & Ergonomía
          </div>
          {OPCIONES.map(({ mode, label, desc, icon }) => (
            <button
              key={mode}
              onClick={() => { setThemeMode(mode); setAbierto(false); }}
              className={`w-full flex items-start justify-between p-2.5 rounded-xl transition-colors cursor-pointer text-left ${
                themeMode === mode
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold'
                  : 'text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 shrink-0">{icon}</div>
                <div>
                  <div className="text-xs font-bold leading-tight">{label}</div>
                  <div className="text-[10px] font-normal text-[var(--app-ink-muted)] leading-tight mt-0.5">{desc}</div>
                </div>
              </div>
              {themeMode === mode && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
