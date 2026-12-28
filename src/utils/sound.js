// Web Audio API Synthesizer for instant offline POS sound feedback
// Includes iOS Safari / Mobile Chrome auto-unlock so scanner beeps ALWAYS play audibly.
let audioCtx = null;
let audioUnlocked = false;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Unlock Web Audio API inside a direct user gesture (essential on iOS Safari / iPadOS).
 * Safe to call repeatedly.
 */
export function unlockAudio() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!audioUnlocked) {
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      audioUnlocked = true;
    }
    return true;
  } catch {
    return false;
  }
}

// Auto-unlock on the very first tap/click anywhere in the app (mobile Safari friendly)
if (typeof window !== 'undefined') {
  const autoUnlockOnce = () => {
    unlockAudio();
    window.removeEventListener('touchstart', autoUnlockOnce, true);
    window.removeEventListener('pointerdown', autoUnlockOnce, true);
    window.removeEventListener('click', autoUnlockOnce, true);
  };
  window.addEventListener('touchstart', autoUnlockOnce, { capture: true, passive: true });
  window.addEventListener('pointerdown', autoUnlockOnce, { capture: true, passive: true });
  window.addEventListener('click', autoUnlockOnce, { capture: true, passive: true });
}

// 1. Crisp Supermarket POS Barcode Beep (loud, unmistakable 2-tone confirmation pip)
export function playScanBeep() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1880, now);
    osc.frequency.setValueAtTime(2350, now + 0.055);

    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.14);
  } catch {
    // ignore audio block
  }
}

// 2. Alert / Error Buzz (Low two-tone buzz for unlisted barcode or duplicate warning)
export function playErrorBuzz() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.setValueAtTime(165, now + 0.14);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.32);
  } catch {
    // ignore
  }
}

// 3. Payment Success / Cash Register Chime (Cheerful ascending chime)
export function playCashRegisterChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const playTone = (freq, startTime, duration) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + startTime);
      gain.gain.setValueAtTime(0.3, now + startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startTime);
      osc.stop(now + startTime + duration);
    };

    playTone(523.25, 0.00, 0.15); // C5
    playTone(659.25, 0.09, 0.15); // E5
    playTone(783.99, 0.18, 0.18); // G5
    playTone(1046.50, 0.27, 0.35); // C6
  } catch {
    // ignore
  }
}

// 4. Subtle UI Button Click
export function playClickSound() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, now);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.04);
  } catch {
    // ignore
  }
}
