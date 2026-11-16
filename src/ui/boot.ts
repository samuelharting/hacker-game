import { el } from './dom';

const BANNER = String.raw` _   _ _   _ ____  _____ ____   ____ ___ _______   __
| | | | \ | |  _ \| ____|  _ \ / ___|_ _|_   _\ \ / /
| | | |  \| | | | |  _| | |_) | |    | |  | |  \ V / 
| |_| | |\  | |_| | |___|  _ <| |___ | |  | |   | |  
 \___/|_| \_|____/|_____|_| \_\____|___| |_|   |_|  `;

export function boot(root: HTMLElement): void {
  try { if (sessionStorage.getItem('undercity.booted')) return; } catch { /* Boot still works without storage. */ }
  const overlay = el('div', 'boot-screen');
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-label', 'Booting undercity desktop. Press any key to skip.');
  const logo = el('pre', 'boot-logo', BANNER);
  const title = el('div', 'boot-title', 'undr-linux 0.9.7 // personal system // tty1');
  const lines = el('div', 'boot-lines');
  const skip = el('div', 'boot-skip', 'press any key or click to skip');
  overlay.append(logo, title, lines, skip);
  root.append(overlay);
  const text = [
    'UNDR BIOS v2.04  (C) 1998-2026  //  640K base, 31744K ext ...... OK',
    '[  0.000000] loading kernel /boot/vmlinuz-undr ................. OK',
    '[  0.412883] mounting /dev/sda1 on / type ext4 ................. OK',
    '[  0.900141] starting story sandbox (all hosts fictional) ...... OK',
    '[  1.204410] eth0: link up, relay handshake ...................  OK',
    '[  1.588002] ghost.service: sidekick daemon started',
    'undercity login: n0body',
    'last login: never. welcome back.',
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
  }
  function onKey(event: KeyboardEvent): void {
    event.preventDefault();
    event.stopImmediatePropagation();
    finish();
  }
  window.addEventListener('keydown', onKey, true);
  overlay.addEventListener('pointerdown', finish, { once: true });
  text.forEach((line, index) => timers.push(setTimeout(() => lines.append(el('div', '', line)), 150 + index * 300)));
  timers.push(setTimeout(finish, 3400));
}
