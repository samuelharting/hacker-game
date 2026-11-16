import { el } from './dom';

const BANNER = String.raw` _   _ _   _ ____  _____ ____   ____ ___ _______   __
| | | | \ | |  _ \| ____|  _ \ / ___|_ _|_   _\ \ / /
| | | |  \| | | | |  _| | |_) | |    | |  | |  \ V / 
| |_| | |\  | |_| | |___|  _ <| |___ | |  | |   | |  
 \___/|_| \_|____/|_____|_| \_\____|___| |_|   |_|  `;

/** Shown when a save exists: Continue / New Game instead of auto-dismissing. */
export interface BootMenu {
  summary: string;
  onContinue(): void;
  onNewGame(): void;
}

export function boot(root: HTMLElement, menu?: BootMenu): void {
  let booted = false;
  try { booted = !!sessionStorage.getItem('undercity.booted'); } catch { /* Boot still works without storage. */ }
  if (booted && !menu) return;
  const overlay = el('div', 'boot-screen');
  overlay.setAttribute('role', menu ? 'dialog' : 'status');
  overlay.setAttribute('aria-label', menu ? 'Undercity: continue or start a new game' : 'Booting undercity desktop. Press any key to skip.');
  const logo = el('pre', 'boot-logo', BANNER);
  const title = el('div', 'boot-title', 'undr-linux 0.9.7 // personal system // tty1');
  const lines = el('div', 'boot-lines');
  const skip = el('div', 'boot-skip', menu ? 'enter = pick  ·  c = continue  ·  n = new game' : 'press any key or click to skip');
  overlay.append(logo, title, lines);
  let pick = 0;
  let armed = false;
  const buttons: HTMLButtonElement[] = [];
  if (menu) {
    const menuEl = el('div', 'boot-menu');
    const cont = el('button', 'boot-option') as HTMLButtonElement;
    cont.append(el('span', 'boot-option-name', 'continue'), el('span', 'boot-option-meta', menu.summary));
    const fresh = el('button', 'boot-option') as HTMLButtonElement;
    fresh.append(el('span', 'boot-option-name', 'new game'), el('span', 'boot-option-meta', 'wipes your save'));
    cont.addEventListener('click', () => choose(0));
    fresh.addEventListener('click', () => choose(1));
    buttons.push(cont, fresh);
    menuEl.append(cont, fresh);
    overlay.append(menuEl);
  }
  overlay.append(skip);
  root.append(overlay);
  const text = [
    'UNDR BIOS v2.04  (C) 1998-2026  //  640K base, 31744K ext ...... OK',
    '[  0.000000] loading kernel /boot/vmlinuz-undr ................. OK',
    '[  0.412883] mounting /dev/sda1 on / type ext4 ................. OK',
    '[  0.900141] starting story sandbox (all hosts fictional) ...... OK',
    '[  1.204410] eth0: link up, relay handshake ...................  OK',
    '[  1.588002] ghost.service: sidekick daemon started',
    'undercity login: n0body',
    menu ? 'save found in ~/.undercity. pick up where you left off?' : 'last login: never. welcome back.',
  ];
  const timers: ReturnType<typeof setTimeout>[] = [];
  let finished = false;
  function finish(): void {
    if (finished) return;
    finished = true;
    timers.forEach(clearTimeout);
    window.removeEventListener('keydown', onKey, true);
    overlay.remove();
    try { sessionStorage.setItem('undercity.booted', '1'); } catch { /* Optional storage. */ }
    root.querySelector<HTMLInputElement>('#terminal-command')?.focus({ preventScroll: true });
    window.dispatchEvent(new Event('undercity:booted'));
  }
  function render(): void {
    buttons.forEach((b, i) => b.classList.toggle('is-picked', i === pick));
    if (buttons[1]) {
      buttons[1].querySelector('.boot-option-meta')!.textContent = armed ? 'sure? this wipes your save. enter or n again to confirm' : 'wipes your save';
      buttons[1].classList.toggle('is-armed', armed);
    }
  }
  function choose(i: number): void {
    if (!menu) return finish();
    if (i === 0) { finish(); menu.onContinue(); return; }
    if (!armed) { pick = 1; armed = true; render(); return; }
    finish();
    menu.onNewGame();
  }
  function onKey(event: KeyboardEvent): void {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!menu) return finish();
    const k = event.key.toLowerCase();
    if (k === 'arrowdown' || k === 'arrowup' || k === 'tab') { pick = pick ? 0 : 1; armed = false; render(); }
    else if (k === 'enter' || k === ' ') choose(pick);
    else if (k === 'c') choose(0);
    else if (k === 'n') choose(1);
    else if (k === 'escape') { armed = false; pick = 0; render(); }
  }
  window.addEventListener('keydown', onKey, true);
  if (!menu) overlay.addEventListener('pointerdown', finish, { once: true });
  else render();
  if (booted) text.forEach((line) => lines.append(el('div', '', line)));
  else text.forEach((line, index) => timers.push(setTimeout(() => lines.append(el('div', '', line)), 150 + index * (menu ? 120 : 300))));
  if (!menu) timers.push(setTimeout(finish, 3400));
}
