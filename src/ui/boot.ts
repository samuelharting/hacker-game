import { el } from './dom';

export function boot(root: HTMLElement): void {
  try { if (sessionStorage.getItem('undercity.booted')) return; } catch { /* Boot still works without storage. */ }
  const overlay = el('div', 'boot-screen');
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-label', 'Booting undercity desktop. Press any key to skip.');
  const logo = el('div', 'boot-logo', 'u_');
  const title = el('div', 'micro-label', 'UNDERCITY / PERSONAL SYSTEM');
  const lines = el('div', 'boot-lines');
  const skip = el('div', 'boot-skip', 'press any key or click to skip');
  overlay.append(logo, title, lines, skip);
  root.append(overlay);
  const text = [
    'UNDR BIOS v0.9.7  //  memory check ........ OK',
    'loading kernel /boot/undr-linux .......... OK',
    'mounting /dev/sda1 ...................... OK',
    'starting isolated story environment ..... OK',
    'connecting to undercity relay...',
    'ghost daemon online. welcome back.',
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
  text.forEach((line, index) => timers.push(setTimeout(() => lines.append(el('div', '', line)), 150 + index * 430)));
  timers.push(setTimeout(finish, 3000));
}
