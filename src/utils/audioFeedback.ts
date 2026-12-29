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

/**
 * Desbloquea el AudioContext dentro de un gesto de usuario (ej. abrir cámara o tocar botón)
 * para que iOS Safari / Chrome móvil permitan el pitido en el primer escaneo automático.
 */
export function unlockAudioFeedback(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
}

/**
 * Emite un pitido corto y claro estilo escáner de código de barras (cámara o PDA).
 */
export function playScanBeep(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(1480, now);

    // Rampa suave para evitar chasquidos en el altavoz del móvil
    gainNode.gain.setValueAtTime(0.001, now);
    gainNode.gain.exponentialRampToValueAtTime(0.18, now + 0.008);
    gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.start(now);
    oscillator.stop(now + 0.095);
  } catch {
    // Web Audio no disponible o bloqueado por políticas del dispositivo
  }
}
