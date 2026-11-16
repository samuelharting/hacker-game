import type { WindowId } from '../contract';
import { button, el, icon, iconButton } from './dom';

export const windowIds: WindowId[] = ['terminal', 'ai', 'forum', 'map', 'trace', 'debrief', 'pcap'];
export const windowMeta: Record<WindowId, { title: string; short: string; subtitle: string }> = {
  terminal: { title: 'terminal', short: 'terminal', subtitle: 'guest@undercity: ~' },
  ai: { title: 'ghost', short: 'ghost', subtitle: 'sidekick / private channel' },
  forum: { title: 'contracts', short: 'contracts', subtitle: 'undercity relay' },
  trace: { title: 'signal monitor', short: 'trace', subtitle: 'passive telemetry' },
  map: { title: 'network map', short: 'network', subtitle: 'discovered nodes' },
  debrief: { title: 'debrief', short: 'debrief', subtitle: 'after-action report' },
  pcap: { title: 'sharkfin', short: 'sharkfin', subtitle: 'packet capture viewer' },
};

interface Geometry { x: number; y: number; width: number; height: number }
interface ManagedWindow {
  node: HTMLElement;
  dock: HTMLButtonElement;
  dockState: HTMLElement;
  geometry: Geometry;
  minimized: boolean;
  popped: boolean;
  maximized: boolean;
  onShow?: () => void;
}

export class WindowManager {
  private windows = new Map<WindowId, ManagedWindow>();
  private z = 10;
  private active: WindowId | null = null;
  private soloId: WindowId | null = null;
  private stored: Partial<Record<WindowId, Geometry>> = {};
  private resizeTimer: ReturnType<typeof setTimeout> | undefined;
  private observer: ResizeObserver;
  private areaObserver: ResizeObserver;
  private areaSize: { width: number; height: number };

  constructor(private area: HTMLElement, private dock: HTMLElement, private popout: (id: WindowId) => void, private standalone: WindowId | null) {
    try { this.stored = JSON.parse(localStorage.getItem('undercity.windows.v3') ?? '{}'); } catch { /* Storage is optional. */ }
    this.areaSize = { width: area.clientWidth, height: area.clientHeight };
    this.observer = new ResizeObserver(entries => {
      if (this.standalone) return;
      for (const entry of entries) {
        const win = [...this.windows.values()].find(item => item.node === entry.target);
        // Sizes now come only from drag/resize grips/arrange. Reading offsetWidth here
        // recorded full-screen (solo/maximized) sizes into the saved layout.
        if (!win) continue;
      }
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => this.save(), 180);
    });
    this.areaObserver = new ResizeObserver(() => {
      const width = area.clientWidth;
      const height = area.clientHeight;
      // Hidden desktop (3D room showing) reports 0x0: don't squash windows to their minimum.
      if (!width || !height) return;
      const previous = this.areaSize;
      for (const win of this.windows.values()) {
        if (previous.width > 0 && previous.height > 0 && (width !== previous.width || height !== previous.height)) {
          win.geometry.x *= width / previous.width;
          win.geometry.y *= height / previous.height;
          win.geometry.width *= width / previous.width;
          win.geometry.height *= height / previous.height;
        }
        this.place(win);
      }
      this.areaSize = { width, height };
    });
    this.areaObserver.observe(area);
  }

  private initial(id: WindowId): Geometry {
    const w = this.area.clientWidth;
    const h = this.area.clientHeight;
    const gap = 14;
    if (w < 850) return { x: 0, y: 0, width: w, height: h };
    const top = Math.round((h - gap) * 0.56);
    const left = Math.round((w - gap) * 0.59);
    const forum = Math.round((w - gap * 2) * 0.44);
    const map = Math.round((w - gap * 2) * 0.28);
    const defaults: Record<WindowId, Geometry> = {
      terminal: { x: 0, y: 0, width: left, height: top },
      ai: { x: left + gap, y: 0, width: w - left - gap, height: top },
      forum: { x: 0, y: top + gap, width: forum, height: h - top - gap },
      map: { x: forum + gap, y: top + gap, width: map, height: h - top - gap },
      trace: { x: forum + map + gap * 2, y: top + gap, width: w - forum - map - gap * 2, height: h - top - gap },
      debrief: { x: Math.max(0, (w - 760) / 2), y: Math.max(0, (h - 720) / 2), width: Math.min(w, 760), height: Math.min(h, 720) },
      pcap: { x: Math.round(w * 0.08), y: Math.round(h * 0.04), width: Math.round(w * 0.84), height: Math.round(h * 0.9) },
    };
    return defaults[id];
  }

  add(id: WindowId, content: HTMLElement, onShow?: () => void): void {
    const meta = windowMeta[id];
    const node = el('section', `app-window window-${id}`);
    node.dataset.window = id;
    node.setAttribute('aria-label', `${meta.title} window`);
    const titlebar = el('header', 'window-titlebar');
    const title = el('div', 'window-title');
    title.append(icon(id), el('span', '', meta.title), el('span', 'window-subtitle', meta.subtitle));
    const controls = el('div', 'window-controls');
    if (!this.standalone) {
      controls.append(iconButton('popout', `Pop out ${meta.title}`, () => this.popout(id)));
      controls.append(iconButton('minus', `Minimize ${meta.title}`, () => this.minimize(id)));
      const maxBtn = button('□', 'icon-button max-button', () => this.toggleMax(id));
      maxBtn.title = `Maximize ${meta.title}`;
      maxBtn.setAttribute('aria-label', maxBtn.title);
      controls.append(maxBtn);
    } else {
      controls.append(el('span', 'standalone-tag', 'DETACHED'));
      controls.append(iconButton('close', 'Return window to desktop', () => window.close()));
    }
    titlebar.append(title, controls);
    const body = el('div', 'window-body');
    body.append(content);
    node.append(titlebar, body);
    if (!this.standalone) {
      for (const edge of ['e', 's', 'se'] as const) {
        const grip = el('div', `resize-grip grip-${edge}`);
        node.append(grip);
        this.resizer(id, grip, edge);
      }
    }
    const dock = button('', 'dock-app', () => {
      const win = this.windows.get(id)!;
      if (win.popped) this.popout(id);
      else if (this.active === id && !win.minimized) this.minimize(id);
      else this.open(id);
    });
    const dockState = el('span', 'dock-state');
    const dockText = el('span', 'dock-text');
    dockText.append(el('span', '', meta.short), dockState);
    dock.append(icon(id), dockText, el('span', 'dock-indicator'));
    dock.title = `Open ${meta.title}`;
    dock.setAttribute('aria-label', `Open ${meta.title}`);
    this.dock.append(dock);
    const saved = this.stored?.[id];
    const valid = saved && ['x', 'y', 'width', 'height'].every(key => typeof saved[key as keyof Geometry] === 'number' && Number.isFinite(saved[key as keyof Geometry]));
    const geometry = valid ? { x: saved.x * this.area.clientWidth, y: saved.y * this.area.clientHeight, width: saved.width * this.area.clientWidth, height: saved.height * this.area.clientHeight } : this.initial(id);
    const win: ManagedWindow = { node, dock, dockState, geometry, minimized: (id === 'debrief' || id === 'pcap') && !this.standalone, popped: false, maximized: false, onShow };
    this.windows.set(id, win);
    this.area.append(node);
    this.place(win);
    this.visibility(id);
    node.addEventListener('pointerdown', () => this.focus(id));
    node.addEventListener('focusin', () => this.focus(id));
    this.drag(id, titlebar);
    this.observer.observe(node);
  }

  private place(win: ManagedWindow): void {
    if (this.standalone) { win.node.classList.add('standalone-window'); return; }
    const maxW = this.area.clientWidth;
    const maxH = this.area.clientHeight;
    if (!maxW || !maxH) return; // desktop hidden behind the 3D room
    const minW = Math.min(340, maxW);
    const minH = Math.min(200, maxH);
    const g = win.geometry;
    g.width = Math.max(minW, Math.min(maxW, g.width));
    g.height = Math.max(minH, Math.min(maxH, g.height));
    g.x = Math.max(0, Math.min(maxW - g.width, g.x));
    g.y = Math.max(0, Math.min(maxH - g.height, g.y));
    const box = win.maximized ? { x: 0, y: 0, width: maxW, height: maxH } : g;
    Object.assign(win.node.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px`, minWidth: `${minW}px`, minHeight: `${minH}px`, maxWidth: `${maxW - box.x}px`, maxHeight: `${maxH - box.y}px` });
  }

  private resizer(id: WindowId, grip: HTMLElement, edge: 'e' | 's' | 'se'): void {
    let start: { pointer: number; x: number; y: number; w: number; h: number } | null = null;
    grip.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      const win = this.windows.get(id)!;
      if (win.maximized) return;
      start = { pointer: event.pointerId, x: event.clientX, y: event.clientY, w: win.geometry.width, h: win.geometry.height };
      grip.setPointerCapture(event.pointerId);
      win.node.classList.add('dragging');
      this.focus(id);
      event.preventDefault();
      event.stopPropagation();
    });
    grip.addEventListener('pointermove', event => {
      if (!start || event.pointerId !== start.pointer) return;
      const win = this.windows.get(id)!;
      if (edge !== 's') win.geometry.width = start.w + event.clientX - start.x;
      if (edge !== 'e') win.geometry.height = start.h + event.clientY - start.y;
      this.place(win);
    });
    const end = () => {
      if (!start) return;
      start = null;
      this.windows.get(id)!.node.classList.remove('dragging');
      this.save();
    };
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
    grip.addEventListener('lostpointercapture', end);
  }

  toggleMax(id: WindowId): void {
    const win = this.windows.get(id)!;
    win.maximized = !win.maximized;
    win.node.classList.toggle('maximized', win.maximized);
    this.focus(id);
    this.place(win);
  }

  /** Tile every open window into the default grid. */
  arrange(): void {
    for (const [id, win] of this.windows) {
      if (id === 'debrief' || id === 'pcap') continue;
      win.maximized = false;
      win.node.classList.remove('maximized');
      if (!win.popped) win.minimized = false;
      win.geometry = this.initial(id);
      this.place(win);
      this.visibility(id);
    }
    this.save();
  }

  /** Cycle focus to the next/previous open window (arrow buttons). */
  cycle(dir: number): WindowId | null {
    const open = windowIds.filter(id => { const w = this.windows.get(id); return w && !w.minimized && !w.popped; });
    if (!open.length) return null;
    const cur = this.active ? open.indexOf(this.active) : -1;
    const next = open[(cur + dir + open.length) % open.length];
    this.focus(next);
    this.windows.get(next)!.node.querySelector<HTMLElement>('input, textarea')?.focus();
    return next;
  }

  private drag(id: WindowId, titlebar: HTMLElement): void {
    if (this.standalone) return;
    let start: { pointer: number; x: number; y: number; left: number; top: number } | null = null;
    titlebar.addEventListener('pointerdown', event => {
      if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
      const win = this.windows.get(id)!;
      if (win.maximized) return;
      start = { pointer: event.pointerId, x: event.clientX, y: event.clientY, left: win.geometry.x, top: win.geometry.y };
      titlebar.setPointerCapture(event.pointerId);
      win.node.classList.add('dragging');
      event.preventDefault();
    });
    titlebar.addEventListener('pointermove', event => {
      if (!start || event.pointerId !== start.pointer) return;
      const win = this.windows.get(id)!;
      win.geometry.x = start.left + event.clientX - start.x;
      win.geometry.y = start.top + event.clientY - start.y;
      this.place(win);
    });
    const end = () => {
      if (!start) return;
      start = null;
      this.windows.get(id)!.node.classList.remove('dragging');
      this.save();
    };
    titlebar.addEventListener('pointerup', end);
    titlebar.addEventListener('pointercancel', end);
    titlebar.addEventListener('lostpointercapture', end);
    titlebar.addEventListener('dblclick', event => {
      if ((event.target as HTMLElement).closest('button')) return;
      const win = this.windows.get(id)!;
      win.maximized = !win.maximized;
      win.node.classList.toggle('maximized', win.maximized);
      this.place(win);
    });
  }

  private visibility(id: WindowId): void {
    const win = this.windows.get(id)!;
    const wasHidden = win.node.hidden;
    win.node.hidden = win.minimized || win.popped;
    if (wasHidden && !win.node.hidden) win.onShow?.();
    win.dock.classList.toggle('is-open', !win.minimized && !win.popped);
    win.dock.classList.toggle('is-popped', win.popped);
    win.dockState.textContent = win.popped ? '(popped out)' : '';
    win.dock.title = win.popped ? `${windowMeta[id].title} (popped out) — focus or reopen` : `Open ${windowMeta[id].title}`;
    win.dock.setAttribute('aria-label', win.dock.title);
    win.dock.setAttribute('aria-pressed', String(!win.minimized && !win.popped));
  }

  focus(id: WindowId): void {
    const win = this.windows.get(id)!;
    if (win.node.hidden) return;
    if (this.active === id) return;
    for (const item of this.windows.values()) {
      item.node.classList.remove('is-focused');
      item.dock.classList.remove('is-focused');
    }
    this.active = id;
    win.node.style.zIndex = String(++this.z);
    win.node.classList.add('is-focused');
    win.dock.classList.add('is-focused');
  }

  open(id: WindowId): void {
    const win = this.windows.get(id);
    if (!win || win.popped) return;
    win.minimized = false;
    this.visibility(id);
    this.focus(id);
  }

  minimize(id: WindowId): void {
    if (this.standalone) { window.close(); return; }
    const win = this.windows.get(id)!;
    win.minimized = true;
    win.node.classList.remove('is-focused');
    win.dock.classList.remove('is-focused');
    if (this.active === id) this.active = null;
    this.visibility(id);
  }

  setPopped(ids: WindowId[]): void {
    for (const [id, win] of this.windows) {
      const popped = ids.includes(id);
      if (win.popped && !popped) win.minimized = false;
      win.popped = popped;
      this.visibility(id);
    }
  }

  private save(): void {
    if (this.standalone) return;
    const width = this.area.clientWidth || 1;
    const height = this.area.clientHeight || 1;
    const data = Object.fromEntries([...this.windows].map(([id, win]) => [id, { x: win.geometry.x / width, y: win.geometry.y / height, width: win.geometry.width / width, height: win.geometry.height / height }]));
    try { localStorage.setItem('undercity.windows.v3', JSON.stringify(data)); } catch { /* Private mode or full storage. */ }
  }

  /** Show only one window, full-size (den focus view). null = normal desktop. */
  solo(id: WindowId | null): boolean {
    this.soloId = id;
    this.area.classList.toggle('solo', id !== null);
    for (const [wid, win] of this.windows) win.node.classList.toggle('solo-target', wid === id);
    if (id === null) return true;
    const win = this.windows.get(id);
    if (!win || win.popped) return false;
    win.minimized = false;
    this.visibility(id);
    this.active = null;
    this.focus(id);
    win.onShow?.();
    setTimeout(() => win.node.querySelector<HTMLElement>('input, textarea')?.focus(), 30);
    return true;
  }

  get soloWindow(): WindowId | null {
    return this.soloId;
  }

  destroy(): void {
    clearTimeout(this.resizeTimer);
    this.observer.disconnect();
    this.areaObserver.disconnect();
  }
}
