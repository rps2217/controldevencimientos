/**
 * Sintetizador ligero de pitido de escáner (Web Audio API) con AudioContext reutilizable.
 *
 * Evita alcanzar el límite de contextos en móvil (~6 en Android/iOS) y reanuda el
 * contexto automáticamente si el navegador lo dejó en estado "suspended".
 */

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    sharedAudioCtx = new AudioCtx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function needsResume(ctx: AudioContext): boolean {
  const state = ctx.state as string;
  return state === 'suspended' || state === 'interrupted';
}

/**
 * Desbloquea el AudioContext dentro de un gesto de usuario (ej. abrir cámara o tocar botón)
 * para que iOS Safari / Chrome móvil permitan el pitido en el primer escaneo automático.
 */
export function unlockAudioFeedback(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (needsResume(ctx)) {
      void ctx.resume().catch(() => {});
    }
    // Reproducir 1 frame silencioso desbloquea la salida de audio en iOS Safari
    const silentBuffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = silentBuffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Web Audio bloqueado o no soportado
  }
}

function triggerScanOscillator(ctx: AudioContext): void {
  try {
    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    // Onda triangular ~1760 Hz: pitido nítido de escáner que se escucha bien en altavoces móviles
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(1760, now);

    gainNode.gain.setValueAtTime(0.001, now);
    gainNode.gain.exponentialRampToValueAtTime(0.38, now + 0.008);
    gainNode.gain.setValueAtTime(0.38, now + 0.085);
    gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.125);

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.start(now);
    oscillator.stop(now + 0.13);
  } catch {
    // Web Audio no disponible
  }
}

/**
 * Emite un pitido corto y claro estilo escáner de código de barras (cámara o PDA).
 * Si el contexto está suspendido/interrumpido, espera a reanudarlo antes de programar el tono.
 */
export function playScanBeep(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (needsResume(ctx)) {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            triggerScanOscillator(ctx);
          }
        })
        .catch(() => {});
      return;
    }
    triggerScanOscillator(ctx);
  } catch {
    // Web Audio no disponible o bloqueado por políticas del dispositivo
  }
}

/**
 * Emite un tono de retroalimentación reutilizando el AudioContext compartido
 * (evita crear un contexto nuevo por acción y agotar el límite en móvil).
 */
export function playFeedbackTone(type: 'success' | 'error' | 'chime'): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    if (type === 'success') {
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(1200, now);
      gainNode.gain.setValueAtTime(0.12, now);
      gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
      oscillator.start(now);
      oscillator.stop(now + 0.1);
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(120);
    } else if (type === 'chime') {
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(880, now);
      oscillator.frequency.exponentialRampToValueAtTime(1320, now + 0.15);
      gainNode.gain.setValueAtTime(0.12, now);
      gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
      oscillator.start(now);
      oscillator.stop(now + 0.15);
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([60, 40, 60]);
    } else {
      oscillator.type = 'sawtooth';
      oscillator.frequency.setValueAtTime(220, now);
      gainNode.gain.setValueAtTime(0.15, now);
      gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
      oscillator.start(now);
      oscillator.stop(now + 0.25);
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([100, 50, 100]);
    }
  } catch {
    // Web Audio no disponible o bloqueado por políticas del dispositivo
  }
}
