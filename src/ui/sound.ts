// Procedural WebAudio sound design. No audio files.
// Keyboard clacks while typing, a short modem screech on connect, alarm pulses at high trace,
// a cash chime on payouts, a buzz on errors, a sparkle on achievements.
// Ambience (all synthesized, starts only after the first click/key): lo-fi rain + room tone in the den,
// a CRT hum that rises when you zoom into a screen, a gym hum / garage drips on site, and a tension
// drone that fades in above 60% trace. Everything runs through `master`, so volume + mute apply.
import type { GameState } from '../contract';
import { appSettings } from './settings';
import { ambienceMix, type Layer, type Mix, type View } from './ambience';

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
      // the bed starts the moment the context first runs after a gesture (some starts never pass through unlock's promise)
      const c = ctx;
      c.onstatechange = () => { if (c.state === 'running' && !amb && navigator.userActivation?.hasBeenActive !== false) buildAmbience(c); };
    } catch { ctx = null; }
    return ctx;
  };
  // ---- ambience -------------------------------------------------------
  let view: View = 'room';
  let lastState: GameState | null = null;
  let amb: { gains: Record<Layer, GainNode>; base: Record<Layer, number> } | null = null;
  let mixKey = '';
  let dripTimer = 0;
  const loopBuf = (c: AudioContext, sec: number, fill: (d: Float32Array, sr: number) => void) => {
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * sec), c.sampleRate);
    fill(buf.getChannelData(0), c.sampleRate);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start();
    return src;
  };
  const white = (d: Float32Array) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; };
  const brown = (d: Float32Array) => { let v = 0; for (let i = 0; i < d.length; i++) { v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = v * 3.5; } };
  const filt = (c: AudioContext, type: BiquadFilterType, f: number, q = 0.7) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const chain = (...n: (AudioNode | AudioParam)[]) => { for (let i = 0; i < n.length - 1; i++) (n[i] as AudioNode).connect(n[i + 1] as AudioNode); };
  const osc = (c: AudioContext, type: OscillatorType, f: number) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
  const gainOf = (c: AudioContext, v: number) => { const g = c.createGain(); g.gain.value = v; return g; };

  function buildAmbience(c: AudioContext) {
    if (amb || !master) return;
    const layer = {} as Record<Layer, GainNode>;
    for (const k of ['rain', 'room', 'hum', 'gym', 'garage', 'tension'] as Layer[]) { layer[k] = gainOf(c, 0); layer[k].connect(master); }
    // rain: band-limited noise with a slow swell, plus lo-fi vinyl crackle
    const rainSwell = gainOf(c, 0.8);
    chain(loopBuf(c, 4, white), filt(c, 'highpass', 500), filt(c, 'lowpass', 2600), rainSwell, layer.rain);
    chain(osc(c, 'sine', 0.07), gainOf(c, 0.2), rainSwell.gain);
    chain(loopBuf(c, 3, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() < 0.0004 ? Math.random() * 2 - 1 : 0; }), filt(c, 'lowpass', 3500), gainOf(c, 0.9), layer.rain);
    // room tone: deep brown noise
    chain(loopBuf(c, 5, brown), filt(c, 'lowpass', 160), layer.room);
    // CRT hum: mains hum + harmonics
    chain(osc(c, 'sine', 60), gainOf(c, 0.6), layer.hum);
    chain(osc(c, 'sine', 120), gainOf(c, 0.35), layer.hum);
    chain(osc(c, 'triangle', 180), gainOf(c, 0.08), layer.hum);
    // gym: fluorescent buzz, HVAC, muffled music through the wall (120 bpm thump)
    chain(osc(c, 'sawtooth', 120), filt(c, 'lowpass', 380), gainOf(c, 0.12), layer.gym);
    chain(loopBuf(c, 4, white), filt(c, 'lowpass', 300), gainOf(c, 0.25), layer.gym);
    chain(loopBuf(c, 0.5, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = Math.sin(2 * Math.PI * (45 + 50 * Math.exp(-t * 30)) * t) * Math.exp(-t * 9); } }), filt(c, 'lowpass', 140), gainOf(c, 0.7), layer.gym);
    // garage: low ventilation drone (drips are scheduled while it plays)
    chain(loopBuf(c, 4, brown), filt(c, 'bandpass', 110, 1.2), gainOf(c, 0.9), layer.garage);
    // tension: two detuned low saws, a breathing filter, a slow pulse
    const tf = filt(c, 'lowpass', 260, 3);
    const pulse = gainOf(c, 0.7);
    chain(osc(c, 'sawtooth', 55), tf);
    chain(osc(c, 'sawtooth', 55.6), tf);
    chain(osc(c, 'sine', 0.2), gainOf(c, 120), tf.frequency);
    chain(tf, pulse, layer.tension);
    chain(osc(c, 'sine', 1.1), gainOf(c, 0.3), pulse.gain);
    amb = { gains: layer, base: { rain: 0.16, room: 0.5, hum: 0.05, gym: 0.35, garage: 0.3, tension: 0.12 } };
    mixKey = '';
    applyMix();
  }
  /** one drip: a short falling blip with a small echo */
  function drip(c: AudioContext) {
    if (!amb) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    const f = 900 + Math.random() * 900;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.07);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.5, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    const echo = c.createDelay(1);
    echo.delayTime.value = 0.23;
    const fb = gainOf(c, 0.35);
    chain(o, g, amb.gains.garage);
    chain(g, echo, fb, echo);
    fb.connect(amb.gains.garage);
    o.start(t);
    o.stop(t + 0.15);
    setTimeout(() => { try { fb.disconnect(); echo.disconnect(); } catch { /* gone */ } }, 2500);
  }
  function scheduleDrips(on: boolean) {
    if (!on) { clearTimeout(dripTimer); dripTimer = 0; return; }
    if (dripTimer) return;
    const next = () => {
      dripTimer = window.setTimeout(() => { if (ctx && ctx.state === 'running') drip(ctx); next(); }, 500 + Math.random() * 2200);
    };
    next();
  }
  function applyMix() {
    if (!amb || !ctx || !lastState) return;
    const mix: Mix = ambienceMix(view, lastState);
    const key = Object.values(mix).map((v) => v.toFixed(2)).join(',');
    if (key === mixKey) return;
    mixKey = key;
    const t = ctx.currentTime;
    for (const k of Object.keys(mix) as Layer[]) amb.gains[k].gain.setTargetAtTime(mix[k] * amb.base[k], t, k === 'tension' ? 1.2 : 0.5);
    scheduleDrips(mix.garage > 0);
  }
  window.addEventListener('undercity:view', (e) => {
    const v = (e as CustomEvent<View>).detail;
    if (v) { view = v; applyMix(); }
  });
  // nothing plays while the tab is in the background
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !amb) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else ctx.resume().catch(() => {});
  });

  // browsers need a gesture before audio can start; the ambience bed starts once the context runs
  const unlock = () => {
    const c = ensure();
    if (!c) return;
    if (c.state === 'running' && amb) return;
    c.resume().then(() => { if (c.state === 'running') buildAmbience(c); }).catch(() => {});
  };
  // the boot menu's click/key (Continue / New Game) lands before this module exists: count it as the gesture
  if (navigator.userActivation?.hasBeenActive) unlock();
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

  if (import.meta.env.DEV) (window as unknown as { __sound: unknown }).__sound = {
    get state() { return ctx?.state ?? 'none'; },
    get view() { return view; },
    get master() { return master?.gain.value ?? null; },
    get layers() { return amb ? Object.fromEntries(Object.entries(amb.gains).map(([k, g]) => [k, +g.gain.value.toFixed(4)])) : null; },
    get drips() { return !!dripTimer; },
  };

  return {
    get muted() { return muted; },
    /** a short click so the volume slider has something to hear */
    preview() { if (ensure()) sfx.key(); },
    toggle() {
      muted = !muted;
      try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* optional */ }
      if (master) master.gain.value = level();
      window.dispatchEvent(new CustomEvent('undercity:mute', { detail: muted })); // tray button + settings row stay in sync
      return muted;
    },
    update(s: GameState) {
      lastState = s;
      // backstop: the context got running from an earlier gesture but the bed isn't built yet
      if (!amb && ctx?.state === 'running' && navigator.userActivation?.hasBeenActive !== false) buildAmbience(ctx);
      applyMix();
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
