import { useEffect, useRef } from 'react';

export interface UsePdaWedgeListenerOptions {
  enabled: boolean;
  onScan: (code: string) => void;
  /** Máximo intervalo (ms) entre teclas consecutivas para considerarlas de una misma ráfaga PDA. */
  burstTimeoutMs?: number;
  /** Longitud mínima aceptada al confirmar con Enter/Tab. */
  minLength?: number;
}

/**
 * Receptor global keyboard-wedge para lectores de código de barras hardware PDA.
 * Mantiene un único listener estable y evita interferir cuando el foco está en un input editable.
 */
export function usePdaWedgeListener({
  enabled,
  onScan,
  burstTimeoutMs = 120,
  minLength = 4,
}: UsePdaWedgeListenerOptions): void {
  const bufferRef = useRef('');
  const lastKeyAtRef = useRef(0);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        return;
      }

      const now = Date.now();
      if (now - lastKeyAtRef.current > burstTimeoutMs) {
        bufferRef.current = '';
      }

      if (e.key === 'Enter' || e.key === 'Tab') {
        const buffered = bufferRef.current.trim();
        bufferRef.current = '';
        if (buffered.length >= minLength) {
          e.preventDefault();
          onScanRef.current(buffered);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        bufferRef.current += e.key;
        lastKeyAtRef.current = now;
      }
    };

    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, [enabled, burstTimeoutMs, minLength]);
}
