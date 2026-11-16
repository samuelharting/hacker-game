import type { Action, GameState, WindowId } from '../contract';
import { button, el, type View } from './dom';
import { createTerminal } from './terminal';
import { createChat } from './chat';
import { createForum } from './forum';
import { createTrace } from './trace';
import { createMap } from './map';
import { createDebrief } from './debrief';
import { createPcap } from './pcap';
import { WindowManager, windowIds, windowMeta } from './windows';
import { boot, type BootMenu } from './boot';
import { titleFor } from '../contract';
import { createSound } from './sound';
import { createBackdrop } from './backdrop';
import { createEnding } from './ending';
import { createTutorial } from './tutorial';
import { applySettingsToDom, createSettingsPanel } from './settingsPanel';
import { appSettings } from './settings';

export function createDesktop(root: HTMLElement, standalone: WindowId | null, dispatch: (action: Action) => void, popout: (id: WindowId) => void, bootMenu?: BootMenu) {
  const desktop = el('main', `desktop${standalone ? ' popout-desktop' : ''}`);
  const topbar = el('header', 'topbar');
  const brand = el('div', 'system-brand');
  brand.append(el('span', 'brand-mark', '◣'), el('span', 'brand-name', 'UNDERCITY'), el('span', 'system-version', 'undr-linux 0.9.7'));
  const user = el('span', 'topbar-user');
  const balance = el('span', 'wallet');
  balance.setAttribute('aria-label', 'Wallet balance');
  const clock = el('time', 'clock');
  const tray = el('div', 'system-tray');
  const camera = el('span', 'camera-led');
  camera.title = 'Webcam inactive';
  const relay = el('span', 'relay-status', '● RELAY ONLINE');
  tray.append(relay, el('span', 'tray-divider'), camera, el('span', 'camera-label', 'CAM'), clock);
  queueMicrotask(() => {
    if (!sound) return;
    const mute = button(sound.muted ? 'sound off' : 'sound on', 'mute-button', () => { mute.textContent = sound.toggle() ? 'sound off' : 'sound on'; });
    mute.title = 'Toggle sound';
    window.addEventListener('undercity:mute', (e) => { mute.textContent = (e as CustomEvent<boolean>).detail ? 'sound off' : 'sound on'; });
    tray.prepend(mute);
  });
  const account = el('div', 'account-info');
  account.append(user, el('span', 'tray-divider'), balance);
  const roomButton = button('◱ room', 'room-button', () => window.dispatchEvent(new Event('undercity:room')));
  roomButton.title = 'Back to the room (Tab)';
  const focusBack = button('‹ esc  back to the room', 'focus-back', () => window.dispatchEvent(new Event('undercity:room')));
  topbar.append(brand, account, roomButton, tray);

  const heading = el('div', 'desktop-heading');
  const headingLeft = el('div');
  headingLeft.append(el('span', 'micro-label', 'PRIVATE WORKSPACE / ENCRYPTED SESSION'), el('h1', '', 'Welcome to the undercity.'));
  const headingRight = el('div', 'session-info');
  headingRight.append(el('span', 'session-symbol', '⌁'), el('span', '', 'STAY SMALL. STAY QUIET.'), el('span', 'dim', '127.0.0.1 / local simulation'));
  heading.append(headingLeft, headingRight);
  const workspace = el('div', 'workspace');
  const taskbar = el('footer', 'taskbar');
  const launcher = button('◣', 'dock-launcher', () => manager.open('terminal'));
  launcher.title = 'Open terminal';
  launcher.setAttribute('aria-label', 'Open terminal');
  const dock = el('nav', 'dock');
  dock.setAttribute('aria-label', 'Desktop windows');
  const taskbarRight = el('div', 'taskbar-right');
  taskbarRight.append(el('span', 'connection-dot'), el('span', '', 'LOCAL SESSION'), el('span', 'dim', '01'));
  const layoutTools = el('div', 'layout-tools');
  const prevBtn = button('◀', 'layout-btn', () => manager.cycle(-1));
  prevBtn.title = 'Previous window';
  const nextBtn = button('▶', 'layout-btn', () => manager.cycle(1));
  nextBtn.title = 'Next window';
  const tileBtn = button('▦ tile', 'layout-btn', () => manager.arrange());
  tileBtn.title = 'Arrange all windows';
  layoutTools.append(prevBtn, nextBtn, tileBtn);
  taskbar.append(launcher, dock, layoutTools, taskbarRight);
  const statusbar = el('div', 'desktop-status');
  statusbar.append(el('span', '', 'ALL CONNECTIONS ARE FICTIONAL'), el('span', '', 'YOUR MACHINE. YOUR CONSEQUENCES.'));
  const eventBanner = el('div', 'event-banner');
  eventBanner.hidden = true;
  const sound = standalone ? null : createSound();
  let lastTrace = 0;
  const toast = el('div', 'toast');
  toast.setAttribute('role', 'status');
  toast.hidden = true;
  const disconnected = el('div', 'disconnected-banner');
  disconnected.hidden = true;
  disconnected.append(el('span', '', 'Waiting for the main desktop. This window reconnects automatically.'), button('open desktop ↗', 'text-button', () => {
    const url = new URL(location.href);
    url.search = '';
    window.open(url, '_blank');
  }));
  desktop.append(topbar, eventBanner, heading, workspace, statusbar, taskbar, focusBack, disconnected, toast, el('div', 'crt-overlay'), el('div', 'danger-vignette'));
  root.append(desktop);
  const backdrop = standalone ? null : createBackdrop(desktop);
  const ending = standalone ? null : createEnding(root, dispatch);
  const tutorial = standalone ? null : createTutorial(root, dispatch);
  const settingsPanel = standalone ? null : createSettingsPanel(root, { dispatch, preview: () => sound?.preview(), topbarSlot: tray, sound: sound ?? undefined });
  if (standalone) applySettingsToDom(appSettings().get());
  const manager = new WindowManager(workspace, dock, popout, standalone);
  const factories: Record<WindowId, () => View<GameState>> = {
    terminal: () => createTerminal(dispatch),
    ai: () => createChat(dispatch),
    forum: () => createForum(dispatch),
    trace: createTrace,
    map: createMap,
    pcap: () => createPcap(dispatch),
    debrief: () => createDebrief(() => {
      if (manager.soloWindow) window.dispatchEvent(new Event('undercity:room'));
      else manager.minimize('debrief');
    }),
  };
  const views = new Map<WindowId, View<GameState>>();
  for (const id of standalone ? [standalone] : windowIds) {
    const view = factories[id]();
    views.set(id, view);
    manager.add(id, view.element, () => view.show?.());
  }
  manager.focus(standalone ?? 'terminal');
  if (standalone) document.title = `${windowMeta[standalone].title} // undercity`;
  else boot(root, bootMenu);

  let state: GameState | null = null;
  let frame = 0;
  let debriefKey: string | null = null;
  let pcapKey: string | null | undefined;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const keys = new Map<WindowId, string>();
  const selectors: Record<WindowId, (s: GameState) => unknown> = {
    terminal: s => s.terminal,
    ai: s => [s.chat, s.flags.aiOffline, s.flags.ghostOffline, s.ai],
    forum: s => [s.forum, s.xmr, s.upgrades, s.rep, s.achievements, s.gigsSolved, s.gig],
    trace: s => [Math.floor(s.trace * 10), s.traceRate, s.jobPhase, s.objectives],
    map: s => [s.map, s.terminal.length],
    debrief: s => [s.debrief, s.jobPhase],
    pcap: s => s.pcap && [s.pcap.file, s.pcap.filter, s.pcap.selected, s.pcap.follow, s.pcap.opened],
  };
  function render(): void {
    frame = 0;
    if (!state) return;
    const s = state;
    const handle = s.handle.startsWith('@') ? s.handle : `@${s.handle}`;
    const withTitle = `${handle} · ${titleFor(s.rep)}`;
    if (user.textContent !== withTitle) user.textContent = withTitle;
    eventBanner.hidden = !s.event;
    if (s.event && eventBanner.textContent !== s.event) eventBanner.textContent = s.event;
    if (s.trace - lastTrace >= 6) {
      desktop.classList.remove('shake');
      void desktop.offsetWidth;
      desktop.classList.add('shake');
      document.body.classList.remove('shake-den');
      void document.body.offsetWidth;
      document.body.classList.add('shake-den');
    }
    lastTrace = s.trace;
    sound?.update(s);
    const amount = `${s.xmr.toFixed(3)} XMR`;
    if (balance.textContent !== amount) balance.textContent = amount;
    camera.classList.toggle('is-recording', s.flags.webcam === true);
    camera.title = s.flags.webcam ? 'Webcam activity detected' : 'Webcam inactive';
    camera.setAttribute('aria-label', camera.title);
    desktop.classList.toggle('desktop-critical', s.trace > 85);
    backdrop?.setTrace(s.trace);
    ending?.update(s);
    tutorial?.update(s);
    settingsPanel?.update(s);
    for (const [id, view] of views) {
      const key = JSON.stringify(selectors[id](s));
      if (keys.get(id) === key) continue;
      keys.set(id, key);
      view.update(s);
    }
    const nextDebrief = s.debrief === null ? null : JSON.stringify(s.debrief);
    if (nextDebrief !== null && nextDebrief !== debriefKey) {
      if (manager.soloWindow) manager.solo('debrief');
      else manager.open('debrief');
    }
    debriefKey = nextDebrief;
    // a capture was (re)opened: bring the viewer up. In the den the room handles it (slides to the CRT).
    const opened = s.pcap ? `${s.pcap.file}#${s.pcap.opened ?? 0}` : null;
    if (opened && opened !== pcapKey && pcapKey !== undefined && !manager.soloWindow && !desktop.classList.contains('view-den')) manager.open('pcap');
    if (!s.pcap && pcapKey && !standalone) manager.minimize('pcap');
    pcapKey = opened;
  }
  function updateClock(): void {
    const now = new Date();
    clock.textContent = now.toLocaleTimeString('en-GB', { hour12: false });
    clock.dateTime = now.toISOString();
  }
  updateClock();
  const clockTimer = setInterval(updateClock, 1000);
  return {
    state(next: GameState) {
      state = next;
      if (!frame) frame = requestAnimationFrame(render);
    },
    popped(ids: WindowId[]) { manager.setPopped(ids); },
    /** den = 3D room covers everything; focus = one window over the room; desktop = classic 2D desktop */
    setView(view: 'den' | 'focus' | 'desktop', id?: WindowId): boolean {
      desktop.classList.toggle('view-den', view === 'den');
      desktop.classList.toggle('view-focus', view === 'focus');
      desktop.classList.toggle('view-desktop', view === 'desktop');
      backdrop?.setActive(view === 'desktop');
      if (view === 'focus' && id) {
        const ok = manager.solo(id);
        if (!ok) {
          manager.solo(null);
          desktop.classList.remove('view-focus');
          desktop.classList.add('view-den');
          toast.textContent = 'that screen is popped out to another monitor.';
          toast.hidden = false;
          clearTimeout(toastTimer);
          toastTimer = setTimeout(() => { toast.hidden = true; }, 3000);
        }
        return ok;
      }
      manager.solo(null);
      if (view === 'desktop') manager.focus('terminal');
      return true;
    },
    /** Pin the solo window onto the 3D CRT glass (px rect), or release it. */
    setScreenRect(r: { x: number; y: number; w: number; h: number } | null) {
      desktop.classList.toggle('has-rect', !!r);
      if (!r) return;
      desktop.style.setProperty('--crt-x', `${r.x}px`);
      desktop.style.setProperty('--crt-y', `${r.y}px`);
      desktop.style.setProperty('--crt-w', `${r.w}px`);
      desktop.style.setProperty('--crt-h', `${r.h}px`);
      // text scales with the glass so a small screen (the laptop) still reads like the same machine
      desktop.style.setProperty('--crt-scale', String(Math.max(0.62, Math.min(1, r.h / 820))));
    },
    connection(connected: boolean) {
      disconnected.hidden = connected || !standalone;
      relay.textContent = connected ? '● RELAY ONLINE' : '○ RELAY OFFLINE';
      desktop.classList.toggle('is-disconnected', !connected);
    },
    notify(message: string) {
      toast.textContent = message;
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toast.hidden = true; }, 6000);
    },
    destroy() {
      cancelAnimationFrame(frame);
      clearInterval(clockTimer);
      clearTimeout(toastTimer);
      views.forEach(view => view.destroy?.());
      backdrop?.destroy();
      settingsPanel?.destroy();
      manager.destroy();
    },
  };
}
