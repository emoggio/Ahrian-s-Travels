// Synthesised sounds: a short foil scrape while scratching and a soft two-note chime on reveal.
let ctx: AudioContext | null = null;
let enabled = true;
let lastScrape = 0;

export const setSoundEnabled = (on: boolean) => {
  enabled = on;
};

function audio(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) {
      const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Call from a user gesture once so iOS lets later sounds play. */
export const unlockAudio = () => void audio();

export function scrape() {
  const now = performance.now();
  if (now - lastScrape < 70) return;
  lastScrape = now;
  const c = audio();
  if (!c) return;
  try {
    const len = Math.floor(c.sampleRate * 0.07);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2200 + Math.random() * 1400;
    bp.Q.value = 1.2;
    const g = c.createGain();
    g.gain.value = 0.07;
    src.connect(bp).connect(g).connect(c.destination);
    src.start();
  } catch {
    /* ignore */
  }
}

export function chime() {
  const c = audio();
  if (!c) return;
  try {
    [659.25, 987.77].forEach((f, i) => {
      const t = c.currentTime + i * 0.09;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + 0.65);
    });
  } catch {
    /* ignore */
  }
}
