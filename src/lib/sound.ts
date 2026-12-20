let ctx: AudioContext | null = null;
let muted = false;

export function setSoundMuted(value: boolean) {
  muted = value;
}

export function isSoundMuted(): boolean {
  return muted;
}

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  if (!ctx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function tone(freq: number, durationMs: number, type: OscillatorType = 'sine', gain = 0.08, delayMs = 0) {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime + delayMs / 1000;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(gain, now + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(now);
  osc.stop(now + durationMs / 1000 + 0.02);
}

export const soundFX = {
  click: () => tone(520, 65, 'triangle', 0.045),
  flip: () => tone(340, 80, 'triangle', 0.05),
  correct: () => {
    tone(523.25, 110, 'triangle', 0.075, 0);
    tone(659.25, 160, 'triangle', 0.08, 70);
  },
  wrong: () => {
    tone(277, 130, 'sawtooth', 0.045, 0);
    tone(220, 200, 'sawtooth', 0.04, 90);
  },
  shieldGain: () => {
    tone(587.33, 120, 'sine', 0.07, 0);
    tone(783.99, 140, 'sine', 0.07, 80);
    tone(1046.5, 220, 'sine', 0.075, 160);
  },
  shieldUse: () => {
    tone(880, 110, 'triangle', 0.07, 0);
    tone(440, 200, 'sine', 0.07, 70);
  },
  reflector: () => {
    tone(440, 110, 'sine', 0.06, 0);
    tone(660, 110, 'sine', 0.06, 80);
    tone(440, 180, 'sine', 0.06, 160);
  },
  bomb: () => {
    tone(140, 280, 'sawtooth', 0.09, 0);
    tone(92, 380, 'square', 0.055, 70);
  },
  win: () => {
    tone(523.25, 140, 'triangle', 0.08, 0);
    tone(659.25, 140, 'triangle', 0.08, 120);
    tone(783.99, 140, 'triangle', 0.08, 240);
    tone(1046.5, 320, 'triangle', 0.09, 360);
  },
};
