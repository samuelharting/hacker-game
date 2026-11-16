// Settings menu: gear in the top bar (and in the room's corner), Esc in the room.
// Changes apply live: 2D window text (CSS zoom), CRT canvases + scanlines, den mouse/motion, sound.
import type { Action, GameState } from '../contract';
import { button, el } from './dom';
import { CRT_LEVELS, SENS_MAX, SENS_MIN, TEXT_SIZES, TEXT_ZOOM, appSettings, type Settings } from './settings';

/** The DOM half of the settings: CSS variables and classes on <html>. Pop-outs call this too. */
export function applySettingsToDom(s: Settings): void {
  const r = document.documentElement;
  r.style.setProperty('--ui-zoom', String(TEXT_ZOOM[s.text]));
  r.dataset.text = s.text;
  r.dataset.crt = s.crt;
  r.classList.toggle('reduce-motion', s.reducedMotion);
}

function segmented<T extends string>(label: string, options: readonly T[], pick: (v: T) => void) {
  const row = el('div', 'set-row');
  const name = el('span', 'set-label', label);
  const group = el('div', 'set-seg');
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', label);
  const btns = options.map((o) => {
    const b = button(o, 'set-opt', () => pick(o));
    b.setAttribute('role', 'radio');
    group.append(b);
    return b;
  });
  row.append(name, group);
  return {
    row,
    sync(v: T) {
      btns.forEach((b, i) => {
        const on = options[i] === v;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', String(on));
      });
    },
  };
}

function slider(label: string, min: number, max: number, step: number, fmt: (v: number) => string, change: (v: number) => void) {
  const row = el('label', 'set-row');
  const name = el('span', 'set-label', label);
  const wrap = el('div', 'set-slide');
  const input = el('input', 'set-range');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  const out = el('output', 'set-value');
  input.addEventListener('input', () => { out.textContent = fmt(+input.value); change(+input.value); });
  wrap.append(input, out);
  row.append(name, wrap);
  return { row, sync(v: number) { if (document.activeElement !== input) input.value = String(v); out.textContent = fmt(v); } };
}

export function createSettingsPanel(root: HTMLElement, opts: { dispatch: (a: Action) => void; preview?: () => void; topbarSlot: HTMLElement; sound?: { readonly muted: boolean; toggle(): boolean } }) {
  const prefs = appSettings();
  const overlay = el('div', 'settings-panel');
  overlay.hidden = true;
  const card = el('section', 'settings-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-label', 'Settings');
  const head = el('header', 'settings-head');
  const close = button('esc  close', 'settings-close', () => setOpen(false));
  head.append(el('span', 'settings-title', 'SETTINGS'), close);

  const text = segmented('Text size', TEXT_SIZES, (v) => prefs.set({ text: v }));
  let previewT = 0;
  const vol = slider('Sound volume', 0, 100, 5, (v) => `${v}%`, (v) => {
    prefs.set({ volume: v });
    const now = performance.now();
    if (now - previewT > 120) { previewT = now; opts.preview?.(); }
  });
  const soundRow = segmented('Sound', ['off', 'on'] as const, (v) => { if (opts.sound && (v === 'off') !== opts.sound.muted) opts.sound.toggle(); });
  const syncSound = () => soundRow.sync(opts.sound?.muted ? 'off' : 'on');
  syncSound();
  window.addEventListener('undercity:mute', syncSound);
  const crt = segmented('CRT effect', CRT_LEVELS, (v) => prefs.set({ crt: v }));
  const sens = slider('Mouse sensitivity', SENS_MIN, SENS_MAX, 0.1, (v) => `x${v.toFixed(1)}`, (v) => prefs.set({ sensitivity: v }));
  const motion = segmented('Reduced motion', ['off', 'on'] as const, (v) => prefs.set({ reducedMotion: v === 'on' }));
  let tutOn = true;
  const tut = segmented('Tutorial', ['off', 'on'] as const, (v) => opts.dispatch({ type: 'tutorial', op: v === 'on' ? 'on' : 'skip' }));
  const foot = el('p', 'settings-foot', 'saved on this computer. the tutorial setting is part of your save.');
  card.append(head, text.row, ...(opts.sound ? [soundRow.row] : []), vol.row, crt.row, sens.row, motion.row, tut.row, foot);
  overlay.append(card);
  root.append(overlay);

  const sync = (s: Settings) => {
    text.sync(s.text);
    vol.sync(s.volume);
    crt.sync(s.crt);
    sens.sync(s.sensitivity);
    motion.sync(s.reducedMotion ? 'on' : 'off');
    tut.sync(tutOn ? 'on' : 'off');
    applySettingsToDom(s);
  };
  sync(prefs.get());
  const off = prefs.subscribe(sync);

  let lastFocus: Element | null = null;
  function setOpen(open: boolean) {
    if (open === !overlay.hidden) return;
    overlay.hidden = !open;
    gear.setAttribute('aria-expanded', String(open));
    roomGear.setAttribute('aria-expanded', String(open));
    if (open) {
      lastFocus = document.activeElement;
      card.querySelector<HTMLElement>('.set-opt.is-on')?.focus();
    } else {
      // give typing back to an input; never leave focus on the gear (Enter in the room would reopen it)
      if (lastFocus instanceof HTMLElement && lastFocus.matches('input, textarea')) lastFocus.focus({ preventScroll: true });
      else (document.activeElement as HTMLElement | null)?.blur?.();
    }
  }
  const gear = button('⚙', 'settings-gear', () => setOpen(overlay.hidden));
  gear.title = 'Settings (Esc in the room)';
  gear.setAttribute('aria-label', 'Settings');
  opts.topbarSlot.prepend(gear);
  // the room view hides the top bar, so the room gets its own corner gear
  const roomGear = button('⚙', 'settings-gear room-gear', () => setOpen(overlay.hidden));
  roomGear.title = 'Settings (Esc)';
  roomGear.setAttribute('aria-label', 'Settings');
  root.append(roomGear);

  overlay.addEventListener('click', (e) => { if (e.target === overlay) setOpen(false); });
  const onToggle = () => setOpen(overlay.hidden);
  // capture phase, registered before the den's: while open, the menu owns the keyboard
  const onKey = (e: KeyboardEvent) => {
    if (overlay.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
    if (e.key === 'Tab') {
      // keep focus inside the card
      const items = [...card.querySelectorAll<HTMLElement>('button, input')];
      const i = items.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
    }
    e.stopImmediatePropagation();
  };
  window.addEventListener('undercity:settings', onToggle);
  window.addEventListener('keydown', onKey, true);

  return {
    get open() { return !overlay.hidden; },
    setOpen,
    update(s: GameState) {
      const on = !s.flags.tutSkipped;
      if (on !== tutOn) { tutOn = on; tut.sync(on ? 'on' : 'off'); }
      // the corner gear only shows in the room (the desktop has the top-bar one)
    },
    destroy() {
      off();
      window.removeEventListener('undercity:settings', onToggle);
      window.removeEventListener('keydown', onKey, true);
      overlay.remove();
      roomGear.remove();
    },
  };
}
