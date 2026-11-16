// Draws live game state onto the den's CRT screens (canvas textures).
// The real interactive windows open when you zoom into a monitor.
import * as THREE from 'three';
import type { GameState } from '../contract';

export type ScreenId = 'terminal' | 'ai' | 'forum' | 'map';

const BG = '#0a0d12';
const BONE = '#d8d4c4';
const DIM = '#6f7376';
const BLUE = '#6f8fc0';
const AMBER = '#c9a227';
const RED = '#c4513f';
const SAGE = '#86ab72';
const FONT = '"IBM Plex Mono", Consolas, monospace';
const PIXEL = '"VT323", "IBM Plex Mono", monospace';

// player settings: text scale on the CRT canvases, scanline / vignette strength
let TS = 1;
let CRT: 'off' | 'low' | 'high' = 'low';
const px = (n: number) => Math.round(n * TS);
export function setScreenLook(textScale: number, crt: 'off' | 'low' | 'high'): void {
  TS = textScale;
  CRT = crt;
}

export class Screen {
  readonly canvas = document.createElement('canvas');
  readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
  /** laptop only: show the network map even while a capture is open */
  showMap = false;
  constructor(readonly id: ScreenId, w = 640, h = 480) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  draw(s: GameState, t: number, glitch: number): void {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    ctx.save();
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, w, h);
    if (this.id === 'terminal') drawTerminal(ctx, w, h, s, t);
    else if (this.id === 'ai') drawChat(ctx, w, h, s);
    else if (this.id === 'forum') drawBoard(ctx, w, h, s, t);
    else if (s.pcap && !this.showMap) drawShark(ctx, w, h, s, t); // the laptop runs the packet viewer while a capture is open
    else drawLaptop(ctx, w, h, s, t);
    // scanlines + slight vignette (settings: off / low / high)
    if (CRT !== 'off') {
      ctx.globalAlpha = CRT === 'high' ? 0.3 : 0.16;
      ctx.fillStyle = '#000';
      for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);
      ctx.globalAlpha = 1;
      const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.85);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, CRT === 'high' ? 'rgba(0,0,0,0.7)' : 'rgba(0,0,0,0.55)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    // high-trace glitch: horizontal tear bands
    if (glitch > 0) {
      const bands = Math.floor(glitch * 4);
      for (let i = 0; i < bands; i++) {
        const y = Math.random() * h;
        const bh = 4 + Math.random() * 18;
        const dx = (Math.random() - 0.5) * 40 * glitch;
        ctx.drawImage(canvas, 0, y, w, bh, dx, y, w, bh);
      }
      ctx.fillStyle = `rgba(196,81,63,${0.05 * glitch})`;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
    this.texture.needsUpdate = true;
  }
}

const HEADER_COLORS: Record<string, string> = { TERMINAL: '#9fc27f', GHOST: '#7fa3dc', CONTRACTS: '#d4ad4a', 'NET MAP': '#6cc0b4', MAP: '#6cc0b4', TRACE: '#d46a58', DEBRIEF: '#b294d6', SHARKFIN: '#f08aa8' };
function header(ctx: CanvasRenderingContext2D, w: number, label: string, right = '') {
  ctx.fillStyle = HEADER_COLORS[label] ?? BONE;
  ctx.fillRect(0, 0, w, 34);
  ctx.fillStyle = BG;
  ctx.font = `34px ${PIXEL}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(`[■] ${label}`, 14, 18);
  if (right) {
    ctx.textAlign = 'right';
    ctx.fillText(right, w - 14, 18);
    ctx.textAlign = 'left';
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > maxW && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

function drawTerminal(ctx: CanvasRenderingContext2D, w: number, h: number, s: GameState, t: number) {
  header(ctx, w, 'TERMINAL', s.handle);
  ctx.font = `${px(26)}px ${FONT}`;
  ctx.textBaseline = 'alphabetic';
  const lineH = px(32);
  const rows: { text: string; color: string }[] = [];
  const colors: Record<string, string> = { in: BONE, out: '#b9b5a6', err: RED, sys: DIM, ok: SAGE, warn: AMBER };
  for (const l of s.terminal.slice(-40)) for (const r of wrap(ctx, l.text, w - 36)) rows.push({ text: r, color: colors[l.kind] ?? BONE });
  const max = Math.floor((h - 90 - (lineH - 32)) / lineH);
  const view = rows.slice(-max);
  view.forEach((r, i) => {
    ctx.fillStyle = r.color;
    ctx.fillText(r.text, 18, 62 + (lineH - 32) + i * lineH);
  });
  // prompt
  ctx.fillStyle = BLUE;
  ctx.fillText('❯', 18, h - 18);
  if (Math.floor(t * 2) % 2 === 0) {
    ctx.fillStyle = BONE;
    ctx.fillRect(40, h - 34, 10, 20);
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawChat(ctx: CanvasRenderingContext2D, w: number, h: number, s: GameState) {
  // encrypted-messenger look: navy, rounded bubbles, you on the right
  ctx.fillStyle = '#0e131c';
  ctx.fillRect(0, 0, w, h);
  header(ctx, w, 'GHOST', 'encrypted');
  const SANS = '"Inter", "Segoe UI", system-ui, sans-serif';
  ctx.font = `${px(24)}px ${SANS}`;
  const lh = px(29);
  const maxW = w * 0.72;
  const msgs = s.chat.slice(-6);
  let y = h - 16;
  for (let i = msgs.length - 1; i >= 0 && y > 50; i--) {
    const m = msgs[i];
    const lines = wrap(ctx, m.text, maxW - 28);
    const bw = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 28);
    const bh = lines.length * lh + 16;
    y -= bh + 10;
    const mine = m.from === 'you';
    const x = mine ? w - 18 - bw : m.from === 'model' ? 54 : (w - bw) / 2;
    ctx.fillStyle = mine ? '#3e5f96' : m.from === 'model' ? '#1c2638' : '#2a1715';
    roundRect(ctx, x, y, bw, bh, 16);
    ctx.fill();
    if (m.from === 'model') {
      ctx.fillStyle = '#6f8fc0';
      ctx.beginPath();
      ctx.arc(32, y + bh - 14, 13, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = mine ? '#f2f5fb' : m.from === 'model' ? '#e3e6ee' : '#e7b3a8';
    lines.forEach((l, j) => ctx.fillText(l, x + 14, y + lh + 1 + j * lh));
  }
}

function drawBoard(ctx: CanvasRenderingContext2D, w: number, h: number, s: GameState, t: number) {
  // early-2000s BBS: striped banner, table rows, underlined amber links
  ctx.fillStyle = '#10100c';
  ctx.fillRect(0, 0, w, h);
  header(ctx, w, 'CONTRACTS', `${s.xmr.toFixed(3)} XMR`);
  for (let x = -40; x < w; x += 20) {
    ctx.fillStyle = (x / 20) % 2 === 0 ? '#1a1606' : '#15120a';
    ctx.beginPath();
    ctx.moveTo(x, 34); ctx.lineTo(x + 20, 34); ctx.lineTo(x + 60, 86); ctx.lineTo(x + 40, 86);
    ctx.fill();
  }
  ctx.font = `40px ${PIXEL}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5a2a00';
  ctx.fillText('≡ THE UNDERCITY BBS ≡', w / 2 + 2, 74);
  ctx.fillStyle = '#f0c64a';
  ctx.fillText('≡ THE UNDERCITY BBS ≡', w / 2, 72);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#3a2f10';
  ctx.fillRect(12, 92, w - 24, 26);
  ctx.font = `bold 17px Verdana, sans-serif`;
  ctx.fillStyle = '#f3dc9a';
  ctx.fillText('THREAD', 20, 111);
  ctx.fillText('REWARD', w - 150, 111);
  let y = 124;
  // rows shrink to fit every contract above the trace strip
  const avail = h - 70 - y;
  const rowH = Math.max(px(40), Math.min(px(64), Math.floor(avail / Math.max(1, s.forum.length))));
  const k = rowH / 64; // >1 when the text setting is large
  const fit = Math.floor(avail / rowH);
  const posts = s.forum.length > fit ? [...s.forum].sort((a, b) => order(a.status) - order(b.status)).slice(0, fit) : s.forum;
  posts.forEach((p, i) => {
    ctx.fillStyle = i % 2 ? '#16140d' : '#1b180f';
    ctx.fillRect(12, y, w - 24, rowH - 2);
    ctx.font = `${Math.round(20 * Math.max(0.85 * TS, k))}px Verdana, sans-serif`;
    ctx.fillStyle = p.status === 'locked' ? '#6d6650' : p.status === 'done' ? '#86ab72' : '#f0c64a';
    const cap = Math.floor(30 / TS);
    const title = p.title.length > cap ? `${p.title.slice(0, cap - 1)}…` : p.title;
    ctx.fillText(title, 20, y + 26 * k);
    const tw = ctx.measureText(title).width;
    ctx.fillRect(20, y + 26 * k + 4, tw, 2);
    ctx.font = `${Math.round(16 * Math.max(0.85 * TS, k))}px Verdana, sans-serif`;
    ctx.fillStyle = '#7fb0e0';
    ctx.fillText(p.handle, 20, y + 52 * k);
    ctx.fillStyle = '#c9a227';
    ctx.font = `${Math.round(20 * Math.max(0.85 * TS, k))}px ${FONT}`;
    ctx.fillText(`${p.payoutXmr.toFixed(2)}`, w - 150, y + 26 * k);
    ctx.font = `${Math.round(15 * Math.max(0.85 * TS, k))}px Verdana, sans-serif`;
    ctx.fillStyle = '#8d8462';
    ctx.fillText(p.status.toUpperCase(), w - 150, y + 50 * k);
    y += rowH;
  });
  // trace strip at the bottom (kept so the room still shows heat)
  const ty = h - 64;
  ctx.font = `34px ${PIXEL}`;
  ctx.fillStyle = s.trace > 70 ? RED : s.trace > 40 ? AMBER : BONE;
  ctx.fillText(`TRACE ${String(Math.floor(s.trace)).padStart(2, '0')}%`, 18, ty + 26);
  const segs = 24;
  const filled = Math.round((s.trace / 100) * segs);
  for (let i = 0; i < segs; i++) {
    const on = i < filled;
    ctx.globalAlpha = on && s.trace > 70 ? 0.6 + 0.4 * Math.sin(t * 8) : 1;
    ctx.fillStyle = on ? (s.trace > 70 ? RED : s.trace > 40 ? AMBER : SAGE) : '#1a2130';
    ctx.fillRect(18 + i * ((w - 36) / segs), ty + 36, (w - 36) / segs - 4, 18);
  }
  ctx.globalAlpha = 1;
}

const order = (st: string) => ({ taken: 0, open: 1, done: 2, locked: 3 } as Record<string, number>)[st] ?? 4;

function drawLaptop(ctx: CanvasRenderingContext2D, w: number, h: number, s: GameState, t: number) {
  // radar / tactical display
  ctx.fillStyle = '#050c0b';
  ctx.fillRect(0, 0, w, h);
  header(ctx, w, 'NET MAP', `${s.map.length} nodes`);
  const cx = w / 2;
  const cy = h / 2 + 16;
  ctx.strokeStyle = 'rgba(108,192,180,0.22)';
  ctx.lineWidth = 1.5;
  for (const r of [70, 140, 210]) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(cx - 230, cy); ctx.lineTo(cx + 230, cy); ctx.moveTo(cx, cy - 210); ctx.lineTo(cx, cy + 210); ctx.stroke();
  const sweep = (t * 1.6) % (Math.PI * 2);
  const sg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 230);
  sg.addColorStop(0, 'rgba(108,192,180,0.35)');
  sg.addColorStop(1, 'rgba(108,192,180,0)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, 230, sweep - 0.7, sweep); ctx.closePath(); ctx.fill();
  const nodes = s.map.filter((n) => n.discovered);
  const pos = new Map<string, [number, number]>();
  nodes.forEach((n, i) => {
    if (n.kind === 'you') pos.set(n.id, [cx, cy + 120]);
    else {
      const a = (i / Math.max(1, nodes.length - 1)) * Math.PI * 1.6 - Math.PI * 1.3 + Math.sin(t * 0.3) * 0.05;
      pos.set(n.id, [cx + Math.cos(a) * 190, cy + Math.sin(a) * 120]);
    }
  });
  ctx.strokeStyle = '#2f3b52';
  ctx.lineWidth = 2;
  for (const n of nodes)
    for (const l of n.links) {
      const a = pos.get(n.id);
      const b = pos.get(l);
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.stroke();
    }
  ctx.font = `${px(18)}px ${FONT}`;
  for (const n of nodes) {
    const p = pos.get(n.id)!;
    ctx.fillStyle = n.owned ? SAGE : n.kind === 'camera' ? RED : '#6cc0b4';
    ctx.beginPath();
    ctx.arc(p[0], p[1], n.kind === 'you' ? 9 : 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a9a596';
    ctx.fillText(n.label.split(' ')[0], p[0] + 12, p[1] + 5);
  }
}

// packet viewer on the right CRT: dense colored rows like the real tool, plus the trace strip
function drawShark(ctx: CanvasRenderingContext2D, w: number, h: number, s: GameState, t: number) {
  const v = s.pcap!;
  ctx.fillStyle = '#0d0b10';
  ctx.fillRect(0, 0, w, h);
  header(ctx, w, 'SHARKFIN', `${v.packets.length} pkts`);
  ctx.fillStyle = v.filter ? '#163a22' : '#1a1820';
  ctx.fillRect(10, 42, w - 20, 26);
  ctx.font = `17px ${FONT}`;
  ctx.fillStyle = v.filter ? '#9be3a9' : '#6f6a78';
  ctx.fillText(v.filter ? v.filter : 'Apply a display filter ...', 18, 61);
  const colors: Record<string, [string, string]> = { HTTP: ['#1d3526', '#b7f0c0'], TLS: ['#24233a', '#c9c3f0'], DNS: ['#1b2c42', '#a9d4ff'], ARP: ['#37321c', '#f0e2a2'], TCP: ['#2a2238', '#d8c9ff'], UDP: ['#1b2c42', '#a9d4ff'] };
  const rh = px(22);
  const rows = v.packets.slice(0, Math.max(4, Math.floor((h - 76 - 112) / rh)));
  ctx.font = `${px(15)}px ${FONT}`;
  rows.forEach((p, i) => {
    const y = 76 + i * rh;
    const [bg, fg] = colors[p.proto.toUpperCase()] ?? colors.TCP;
    ctx.fillStyle = p.n === v.selected ? '#f08aa8' : bg;
    ctx.fillRect(10, y, w - 20, rh - 1);
    ctx.fillStyle = p.n === v.selected ? '#140d12' : fg;
    const line = `${String(p.n).padStart(3)} ${p.src.padEnd(13).slice(0, 13)} ${p.dst.padEnd(13).slice(0, 13)} ${p.proto.padEnd(5)} ${p.info}`;
    ctx.fillText(line.slice(0, Math.floor(62 / TS)), 16, y + rh - 6);
  });
  // fake hex block
  ctx.fillStyle = '#6f6a78';
  ctx.font = `14px ${FONT}`;
  for (let r = 0; r < 3; r++) {
    let hx = '';
    for (let c = 0; c < 16; c++) hx += ((r * 16 + c + Math.floor(t * 2)) * 37 % 256).toString(16).padStart(2, '0') + ' ';
    ctx.fillText(`${(r * 16).toString(16).padStart(4, '0')}  ${hx}`, 16, h - 104 + r * 16);
  }
  const ty = h - 52;
  ctx.font = `30px ${PIXEL}`;
  ctx.fillStyle = s.trace > 70 ? RED : s.trace > 40 ? AMBER : BONE;
  ctx.fillText(`TRACE ${String(Math.floor(s.trace)).padStart(2, '0')}%`, 16, ty + 20);
  const segs = 24;
  const filled = Math.round((s.trace / 100) * segs);
  for (let i = 0; i < segs; i++) {
    ctx.fillStyle = i < filled ? (s.trace > 70 ? RED : s.trace > 40 ? AMBER : SAGE) : '#1a2130';
    ctx.fillRect(16 + i * ((w - 32) / segs), ty + 28, (w - 32) / segs - 4, 14);
  }
}
