// Procedural WebAudio sound design. No audio files.
// Keyboard clacks while typing, a short modem screech on connect, alarm pulses at high trace,
// a cash chime on payouts, a buzz on errors, a sparkle on achievements.
import type { GameState } from '../contract';
import { appSettings } from './settings';

const MUTE_KEY = 'undercity.muted';

export function createSound() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* optional */ }
  // settings volume 0-100; 70 is the old fixed level
  const level = () => (muted ? 0 : 0.5 * appSettings().get().volume / 100);
  appSettings().subscribe(() => { if (master) master.gain.value = level(); });
  let lastLines = -1;
  let lastAch = -1;
  let lastXmr = -1;
  let alarmT = 0;
  let lastTrace = 0;

  const ensure = () => {
    if (ctx) return ctx;
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = level();
      master.connect(ctx.destination);
    } catch { ctx = null; }
    return ctx;
  };
  // browsers need a gesture before audio can start
  const unlock = () => { ensure()?.resume().catch(() => {}); };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);

  const noise = (c: AudioContext, dur: number) => {
    const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    return src;
  };
  const env = (c: AudioContext, peak: number, a: number, r: number, at = c.currentTime) => {
    const g = c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + a);
    g.gain.exponentialRampToValueAtTime(0.0001, at + a + r);
    g.connect(master!);
    return g;
  };
  const tone = (freq: number, dur: number, type: OscillatorType = 'square', peak = 0.15, at?: number) => {
    const c = ensure();
    if (!c || !master || c.state !== 'running') return;
    const t0 = at ?? c.currentTime;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    o.connect(env(c, peak, 0.005, dur, t0));
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  };

  const sfx = {
    key() {
      const c = ensure();
      if (!c || !master || c.state !== 'running') return;
      const n = noise(c, 0.03);
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1800 + Math.random() * 1600;
      f.Q.value = 3;
      n.connect(f);
      f.connect(env(c, 0.25, 0.001, 0.035));
      n.start();
    },
    modem() {
      const c = ensure();
      if (!c || !master || c.state !== 'running') return;
      const t = c.currentTime;
      [[1200, 0], [2100, 0.12], [980, 0.24], [1650, 0.33], [2400, 0.42]].forEach(([f, d]) => tone(f, 0.1, 'sawtooth', 0.05, t + d));
      const n = noise(c, 0.35);
      const hp = c.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2500;
      n.connect(hp);
      hp.connect(env(c, 0.06, 0.02, 0.3, t + 0.5));
      n.start(t + 0.5);
    },
    alarm() { tone(880, 0.12, 'square', 0.08); tone(660, 0.12, 'square', 0.08, (ctx?.currentTime ?? 0) + 0.14); },
    cash() { const t = ctx?.currentTime ?? 0; [1046, 1318, 1568, 2093].forEach((f, i) => tone(f, 0.18, 'triangle', 0.12, t + i * 0.07)); },
    error() { tone(110, 0.18, 'sawtooth', 0.12); },
    achievement() { const t = ctx?.currentTime ?? 0; [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.12, 'sine', 0.12, t + i * 0.05)); },
  };

  // typing clacks (any input on the page)
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.key.length > 1 && e.key !== 'Enter' && e.key !== 'Backspace') return;
    sfx.key();
  });

  return {
    get muted() { return muted; },
    /** a short click so the volume slider has something to hear */
    preview() { if (ensure()) sfx.key(); },
    toggle() {
      muted = !muted;
      try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* optional */ }
      if (master) master.gain.value = level();
      return muted;
    },
    update(s: GameState) {
      const lines = s.terminal.length;
      if (lastLines >= 0 && lines > lastLines) {
        const fresh = s.terminal.slice(lastLines);
        if (fresh.some((l) => l.kind === 'ok' && l.text.startsWith('connected to'))) sfx.modem();
        else if (fresh.some((l) => l.kind === 'err')) sfx.error();
      }
      lastLines = lines;
      if (lastXmr >= 0 && s.xmr > lastXmr + 0.001) sfx.cash();
      lastXmr = s.xmr;
      if (lastAch >= 0 && s.achievements.length > lastAch) sfx.achievement();
      lastAch = s.achievements.length;
      const now = performance.now();
      if (s.trace > 85 && s.jobPhase === 'inside' && now - alarmT > 1400) { alarmT = now; sfx.alarm(); }
      if (s.trace - lastTrace >= 6) sfx.error();
      lastTrace = s.trace;
    },
  };
}
