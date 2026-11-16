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

export class Screen {
  readonly canvas = document.createElement('canvas');
  readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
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
    else drawLaptop(ctx, w, h, s, t);
    // scanlines + slight vignette
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#000';
    for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);
    ctx.globalAlpha = 1;
    const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.85);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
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

const HEADER_COLORS: Record<string, string> = { TERMINAL: '#9fc27f', GHOST: '#7fa3dc', CONTRACTS: '#d4ad4a', 'NET MAP': '#6cc0b4', MAP: '#6cc0b4', TRACE: '#d46a58', DEBRIEF: '#b294d6' };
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
  ctx.font = `26px ${FONT}`;
  ctx.textBaseline = 'alphabetic';
  const lineH = 32;
  const rows: { text: string; color: string }[] = [];
  const colors: Record<string, string> = { in: BONE, out: '#b9b5a6', err: RED, sys: DIM, ok: SAGE, warn: AMBER };
  for (const l of s.terminal.slice(-40)) for (const r of wrap(ctx, l.text, w - 36)) rows.push({ text: r, color: colors[l.kind] ?? BONE });
  const max = Math.floor((h - 90) / lineH);
  const view = rows.slice(-max);
  view.forEach((r, i) => {
    ctx.fillStyle = r.color;
    ctx.fillText(r.text, 18, 62 + i * lineH);
  });
  // prompt
  ctx.fillStyle = BLUE;
  ctx.fillText('❯', 18, h - 18);
  if (Math.floor(t * 2) % 2 === 0) {
    ctx.fillStyle = BONE;
    ctx.fillRect(40, h - 34, 10, 20);
  }
}

function drawChat(ctx: CanvasRenderingContext2D, w: number, h: number, s: GameState) {
  header(ctx, w, 'GHOST', 'sidekick');
  ctx.font = `25px ${FONT}`;
  const msgs = s.chat.slice(-6);
  const blocks: { who: string; lines: string[]; color: string }[] = [];
  for (const m of msgs) {
    const who = m.from === 'you' ? 'YOU' : m.from === 'model' ? 'GHOST' : 'SYS';
    const color = m.from === 'you' ? '#a9a596' : m.from === 'model' ? BONE : AMBER;
    blocks.push({ who, color, lines: wrap(ctx, m.text, w - 60) });
  }
  // lay out bottom-up
  let y = h - 20;
  for (let i = blocks.length - 1; i >= 0 && y > 60; i--) {
    const b = blocks[i];
    const bh = b.lines.length * 31 + 36;
    y -= bh;
    ctx.fillStyle = b.who === 'YOU' ? '#141a24' : '#111722';
    ctx.fillRect(18, y, w - 36, bh - 8);
    ctx.fillStyle = b.who === 'GHOST' ? BLUE : DIM;
    ctx.fillRect(18, y, 3, bh - 8);
    ctx.font = `29px ${PIXEL}`;
    ctx.fillStyle = b.who === 'GHOST' ? BLUE : DIM;
    ctx.fillText(b.who, 30, y + 22);
    ctx.font = `25px ${FONT}`;
    ctx.fillStyle = b.color;
    b.lines.forEach((l, j) => ctx.fillText(l, 30, y + 52 + j * 31));
  }
}

function drawBoard(ctx: CanvasRenderingContext2D, w: number, h: number, s: GameState, t: number) {
  header(ctx, w, 'CONTRACTS', `${s.xmr.toFixed(3)} XMR`);
  let y = 72;
  for (const p of s.forum) {
    ctx.font = `25px ${FONT}`;
    ctx.fillStyle = p.status === 'locked' ? DIM : p.status === 'done' ? SAGE : p.status === 'taken' ? AMBER : BONE;
    const title = p.title.length > 34 ? `${p.title.slice(0, 33)}…` : p.title;
    ctx.fillText(title, 18, y);
    ctx.font = `20px ${FONT}`;
    ctx.fillStyle = DIM;
    ctx.fillText(`@${p.handle}  ${'●'.repeat(p.difficulty)}  ${p.payoutXmr.toFixed(2)} XMR  ${p.status.toUpperCase()}`, 18, y + 30);
    y += 72;
  }
  // trace block
  const ty = h - 120;
  ctx.fillStyle = '#1a2130';
  ctx.fillRect(18, ty, w - 36, 1);
  ctx.font = `41px ${PIXEL}`;
  ctx.fillStyle = s.trace > 70 ? RED : s.trace > 40 ? AMBER : BONE;
  ctx.fillText(`TRACE ${String(Math.floor(s.trace)).padStart(2, '0')}%`, 18, ty + 36);
  ctx.textAlign = 'right';
  ctx.fillStyle = DIM;
  ctx.fillText(s.jobPhase.toUpperCase(), w - 18, ty + 36);
  ctx.textAlign = 'left';
  const segs = 30;
  const filled = Math.round((s.trace / 100) * segs);
  for (let i = 0; i < segs; i++) {
    const on = i < filled;
    const pulse = s.trace > 70 && on ? 0.6 + 0.4 * Math.sin(t * 8) : 1;
    ctx.globalAlpha = on ? pulse : 1;
    ctx.fillStyle = on ? (s.trace > 70 ? RED : s.trace > 40 ? AMBER : SAGE) : '#1a2130';
    ctx.fillRect(18 + i * ((w - 36) / segs), ty + 54, (w - 36) / segs - 4, 26);
  }
  ctx.globalAlpha = 1;
}

function drawLaptop(ctx: CanvasRenderingContext2D, w: number, h: number, s: GameState, t: number) {
  header(ctx, w, 'NET MAP', `${s.map.length} nodes`);
  const cx = w / 2;
  const cy = h / 2 + 16;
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
  ctx.font = `18px ${FONT}`;
  for (const n of nodes) {
    const p = pos.get(n.id)!;
    ctx.fillStyle = n.owned ? SAGE : n.kind === 'camera' ? RED : BLUE;
    ctx.beginPath();
    ctx.arc(p[0], p[1], n.kind === 'you' ? 9 : 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a9a596';
    ctx.fillText(n.label.split(' ')[0], p[0] + 12, p[1] + 5);
  }
}
