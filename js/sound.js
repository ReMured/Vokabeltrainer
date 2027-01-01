let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, startOffset, duration, type = 'sine', peakGain = 0.16) {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/** Short crisp shutter sound when taking photo 1 or 2 */
export function playShutterSound(enabled = true) {
  if (!enabled) return;
  playTone(980, 0, 0.055, 'triangle', 0.14);
  playTone(620, 0.04, 0.06, 'sine', 0.1);
}

/** Pleasant 2-tone ascending chime when 2-photo scan finishes */
export function playScanSuccessSound(enabled = true) {
  if (!enabled) return;
  playTone(587.33, 0, 0.15, 'sine', 0.16); // D5
  playTone(880.0, 0.11, 0.26, 'sine', 0.18); // A5
}

/** Warm 3-note confirmation triad when vocab is saved */
export function playSaveSuccessSound(enabled = true) {
  if (!enabled) return;
  playTone(523.25, 0, 0.14, 'sine', 0.15); // C5
  playTone(659.25, 0.09, 0.16, 'sine', 0.15); // E5
  playTone(783.99, 0.18, 0.3, 'sine', 0.18); // G5
}

/** Subtle error tone */
export function playErrorSound(enabled = true) {
  if (!enabled) return;
  playTone(300, 0, 0.14, 'sawtooth', 0.08);
  playTone(230, 0.13, 0.2, 'sawtooth', 0.08);
}

/** Gentle feedback tones for practice */
export function playCorrectSound(enabled = true) {
  if (!enabled) return;
  playTone(660, 0, 0.1, 'sine', 0.12);
  playTone(880, 0.08, 0.16, 'sine', 0.13);
}

export function playWrongSound(enabled = true) {
  if (!enabled) return;
  playTone(280, 0, 0.18, 'triangle', 0.11);
}
