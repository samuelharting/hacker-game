// First-person hacker den: the main view. You sit at a desk with CRT monitors
// that mirror the game windows; click one to zoom in and use it for real.
import * as THREE from 'three';
import type { Action, GameState, WindowId } from '../contract';
import { titleFor } from '../contract';
import { Baker, canvasTexture, makeRenderer } from '../three/build';
import { Screen, setScreenLook, type ScreenId } from './screens';
import { CANVAS_TEXT, appSettings } from '../ui/settings';
import { createGym, type Gym } from './gym';
import { createGarage } from './garage';
import { hintClearance } from './hintClear';
import { DM_GLOW_T, dmGlow } from './phoneGlow';

export interface DenHost {
  /** Show one real window full-size over the room. Returns false if it's popped out. */
  focus(id: WindowId): boolean;
  /** Back to the room view (desktop hidden). */
  room(): void;
  /** Full 2D desktop (multi-window, pop-outs). */
  desktop(): void;
  dispatch(a: Action): void;
  /** Where the focused CRT's glass is on screen (px), so the real window sits on it. null = not focused. */
  screenRect(r: { x: number; y: number; w: number; h: number } | null): void;
}

export interface Den {
  state(s: GameState): void;
  /** New Game cold open: rain, the city, a drift into the room and onto the monitors, the first DM. Any key or click skips. */
  intro(): void;
  destroy(): void;
}

type Mode = 'room' | 'zoom-in' | 'focus' | 'zoom-out' | 'desktop' | 'gym' | 'intro';

const SEAT = new THREE.Vector3(0, 1.22, 0.86);
const BASE_PITCH = -0.2;

export function createDen(root: HTMLElement, host: DenHost): Den | null {
  const renderer = makeRenderer();
  if (!renderer) return null;
  const layer = document.createElement('div');
  layer.className = 'den-layer';
  layer.append(renderer.domElement);
  renderer.domElement.className = 'den-canvas';
  const hud = document.createElement('div');
  hud.className = 'den-hud';
  hud.innerHTML = `
    <div class="den-hint"><span><kbd>←</kbd><kbd>→</kbd> look  <kbd>enter</kbd> use  <kbd>←</kbd><kbd>→</kbd> switch screens (when the input is empty)</span><span><kbd>tab</kbd> desktop</span><span class="den-onsite" hidden><kbd>g</kbd> go on site</span></div>
    <div class="den-tip" hidden></div>
    <div class="den-fade"></div>
    <div class="den-title" hidden></div>
    <div class="den-caption" hidden></div>
    <div class="den-skip" hidden>any key or click to skip</div>`;
  layer.append(hud);
  root.append(layer);
  const tipEl = hud.querySelector<HTMLElement>('.den-tip')!;
  const onsiteEl = hud.querySelector<HTMLElement>('.den-onsite')!;
  const fadeEl = hud.querySelector<HTMLElement>('.den-fade')!;
  const titleEl = hud.querySelector<HTMLElement>('.den-title')!;
  const captionEl = hud.querySelector<HTMLElement>('.den-caption')!;
  const skipEl = hud.querySelector<HTMLElement>('.den-skip')!;
  // The hint bar wraps (text size, narrow windows), so its height varies. Publish how much of the
  // bottom edge it covers (0 when hidden) as --den-hint-clear; the tutorial banner sits above it.
  const hintEl = hud.querySelector<HTMLElement>('.den-hint')!;
  let hintClear = -1;
  let hintLeft = -1;
  function publishHintClear() {
    const r = hintEl.getBoundingClientRect();
    // the 2D desktop hides the den layer by visibility, not display, so the bar keeps its box there
    const clear = layer.classList.contains('is-hidden') ? 0 : hintClearance(r, window.innerHeight);
    // lifted that high, the banner would slide under the left look arrow (vertically centred): keep it right of it
    const arrow = clear ? document.querySelector<HTMLElement>('.den-nav .den-arrow.left') : null;
    const ar = arrow?.getBoundingClientRect();
    const left = ar && ar.width > 0 ? Math.ceil(ar.right + 8) : 0;
    if (clear === hintClear && left === hintLeft) return;
    hintClear = clear;
    hintLeft = left;
    document.body.style.setProperty('--den-hint-clear', `${clear}px`);
    document.body.style.setProperty('--den-nav-clear', `${left}px`);
  }
  const hintSize = typeof ResizeObserver === 'function' ? new ResizeObserver(publishHintClear) : null;
  hintSize?.observe(hintEl);
  // the text-size setting changes --ui-zoom on <html>, which rescales the bar without always resizing its box
  const zoomWatch = typeof MutationObserver === 'function' ? new MutationObserver(publishHintClear) : null;
  zoomWatch?.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
  window.addEventListener('resize', publishHintClear);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#06080c');
  scene.fog = new THREE.Fog('#06080c', 3.5, 9);
  const camera = new THREE.PerspectiveCamera(58, 1, 0.02, 40);
  camera.position.copy(SEAT);
  // settings: reduced motion, mouse sensitivity, CRT text size + scanlines (applied live)
  const prefs = appSettings();
  let reduced = prefs.get().reducedMotion;
  let sens = prefs.get().sensitivity;
  const applyPrefs = () => {
    const p = prefs.get();
    reduced = p.reducedMotion;
    sens = p.sensitivity;
    setScreenLook(CANVAS_TEXT[p.text], p.crt);
    layer.dataset.crt = p.crt;
    dirty = true;
  };

  // ---------------- room (one baked mesh) ----------------
  const B = new Baker();
  const W = 3.2;
  const D = 2.8; // z from -1.0 to 1.8
  const Hh = 2.6;
  const zc = 0.4;
  B.box([W, 0.05, D], [0, -0.025, zc], '#1b1d22'); // floor
  B.box([W, 0.05, D], [0, Hh, zc], '#16181d'); // ceiling
  B.box([W, Hh, 0.05], [0, Hh / 2, -1.0], '#262a33'); // back wall
  B.box([W, Hh, 0.05], [0, Hh / 2, 1.8], '#22252d'); // wall behind you
  // left wall with a window opening (x=-1.6, window z -0.55..0.75, y 0.95..2.05)
  const LW = '#232730';
  B.box([0.05, 0.95, D], [-1.6, 0.475, zc], LW);
  B.box([0.05, Hh - 2.05, D], [-1.6, (Hh + 2.05) / 2, zc], LW);
  B.box([0.05, 1.1, 0.45], [-1.6, 1.5, -0.775], LW);
  B.box([0.05, 1.1, 1.05], [-1.6, 1.5, 1.275], LW);
  // window frame + sill
  B.box([0.08, 0.05, 1.36], [-1.58, 0.95, 0.1], '#3a3e47');
  B.box([0.2, 0.04, 1.4], [-1.52, 0.93, 0.1], '#3a3e47');
  B.box([0.08, 0.05, 1.36], [-1.58, 2.05, 0.1], '#3a3e47');
  B.box([0.08, 1.1, 0.04], [-1.58, 1.5, -0.56], '#3a3e47');
  B.box([0.08, 1.1, 0.04], [-1.58, 1.5, 0.76], '#3a3e47');
  B.box([0.08, 1.1, 0.03], [-1.58, 1.5, 0.1], '#3a3e47');
  // blinds: slats with gaps, slightly tilted
  for (let i = 0; i < 13; i++) B.box([0.012, 0.035, 1.3], [-1.54, 1.0 + i * 0.08, 0.1], '#8d8778', [0, 0, 0.5]);
  B.box([0.06, 0.05, 1.36], [-1.54, 2.03, 0.1], '#6d685c');
  // right wall
  B.box([0.05, Hh, D], [1.6, Hh / 2, zc], '#20232b');
  // shelf + junk on right wall
  B.box([0.25, 0.03, 1.0], [1.47, 1.6, -0.4], '#4a3f35');
  for (let i = 0; i < 6; i++) B.box([0.16, 0.22 + (i % 3) * 0.03, 0.04], [1.47, 1.73, -0.8 + i * 0.07], ['#3d4656', '#5a3a32', '#46503a'][i % 3]);
  B.box([0.12, 0.12, 0.12], [1.47, 1.68, -0.1], '#2c2f36');
  // desk
  const DESK = '#3b3229';
  B.box([2.3, 0.05, 0.85], [0, 0.735, -0.55], DESK);
  for (const x of [-1.08, 1.08]) for (const z of [-0.92, -0.18]) B.box([0.05, 0.71, 0.05], [x, 0.355, z], '#2a241e');
  B.box([0.5, 0.55, 0.7], [0.82, 0.38, -0.55], '#2f2822'); // drawer unit
  const G = new Baker(); // desk gear: hidden when you go dark
  // CRT bodies: center big, left + right smaller, angled toward the seat.
  // Aged beige plastic (one textured mesh for all shells), raised bezel lips, top + side vents,
  // chin buttons and a brand badge (one more mesh for all three badges).
  const P = new Baker(true);
  const BADGES = new Baker(true);
  const crt = (x: number, y: number, z: number, ry: number, s: number) => {
    const c = Math.cos(ry);
    const sn = Math.sin(ry);
    /** monitor-local (x right, y up, z out of the glass) -> world */
    const at = (lx: number, ly: number, lz: number): [number, number, number] => [x + lx * c + lz * sn, y + ly, z - lx * sn + lz * c];
    const r: [number, number, number] = [0, ry, 0];
    // shell + stepped rear tube
    P.box([0.62 * s, 0.5 * s, 0.46 * s], at(0, 0, -0.24 * s), '#5c5444', r);
    P.box([0.5 * s, 0.4 * s, 0.22 * s], at(0, 0.01, -0.56 * s), '#544c3e', r);
    P.box([0.34 * s, 0.27 * s, 0.07 * s], at(0, 0.01, -0.7 * s), '#4c4539', r);
    // raised bezel lip around the glass
    const gw = 0.46 * s;
    const gh = 0.345 * s;
    const lip = 0.028 * s;
    const BZ = '#4f483b';
    P.box([gw + 2 * lip, lip, 0.022], at(0, gh / 2 + lip / 2, 0), BZ, r);
    P.box([gw + 2 * lip, lip, 0.022], at(0, -gh / 2 - lip / 2, 0), BZ, r);
    P.box([lip, gh, 0.022], at(-gw / 2 - lip / 2, 0, 0), BZ, r);
    P.box([lip, gh, 0.022], at(gw / 2 + lip / 2, 0, 0), BZ, r);
    // stand: foot + neck
    P.box([0.3 * s, 0.05 * s, 0.3 * s], [x - sn * 0.25 * s, 0.785, z - c * 0.25 * s], '#4f483c', r);
    P.box([0.14 * s, (y - 0.25 * s - 0.8), 0.14 * s], [x - sn * 0.25 * s, (y - 0.25 * s + 0.8) / 2, z - c * 0.25 * s], '#4a4337', r);
    // vents: dark slots across the top and down both sides
    const VENT = '#1f1c17';
    for (let i = 0; i < 7; i++) G.box([0.34 * s, 0.003, 0.012 * s], at(0, 0.25 * s + 0.001, -0.14 * s - i * 0.034 * s), VENT, r);
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) G.box([0.003, 0.011 * s, 0.2 * s], at(side * (0.31 * s + 0.001), 0.13 * s - i * 0.032 * s, -0.3 * s), VENT, r);
    // chin: power LED, four buttons, badge
    const chinY = -(gh / 2 + lip) - 0.024 * s;
    const front = -0.01 * s;
    G.box([0.02, 0.02, 0.01], at(0.25 * s, chinY, front + 0.004), '#5d7a4c', r);
    for (let i = 0; i < 4; i++) G.box([0.02 * s, 0.011 * s, 0.008], at(0.1 * s + i * 0.03 * s, chinY, front + 0.003), '#2f2b24', r);
    BADGES.add(new THREE.PlaneGeometry(0.12 * s, 0.024 * s), '#ffffff', at(-0.16 * s, chinY, front + 0.0015), r);
  };
  const monitors: { id: ScreenId; pos: THREE.Vector3; ry: number; s: number }[] = [
    { id: 'terminal', pos: new THREE.Vector3(0, 1.1, -0.42), ry: 0, s: 1.15 },
    { id: 'ai', pos: new THREE.Vector3(-0.74, 1.04, -0.4), ry: 0.42, s: 0.95 },
    { id: 'forum', pos: new THREE.Vector3(0.74, 1.04, -0.4), ry: -0.42, s: 0.95 },
  ];
  for (const m of monitors) crt(m.pos.x, m.pos.y, m.pos.z, m.ry, m.s);
  // webcam on top of the center CRT
  G.box([0.09, 0.05, 0.05], [0, 1.42, -0.46], '#1a1b1f');
  // keyboard: beige case, rows of keys, a spacebar; mouse with a curly cord
  {
    const tilt: [number, number, number] = [-0.05, 0, 0];
    P.box([0.47, 0.022, 0.17], [0, 0.769, -0.16], '#6b6250', tilt);
    const KEY = '#857b67';
    const pitch = 0.42 / 15;
    for (let r = 0; r < 4; r++) {
      const n = r === 3 ? 14 : 15;
      for (let k = 0; k < n; k++) G.box([pitch - 0.005, 0.012, 0.024], [-0.21 + pitch / 2 + k * pitch + (r % 2) * 0.006 - 0.003, 0.786 + (3 - r) * 0.0015, -0.222 + r * 0.03], r === 0 && k === 0 ? '#6b6352' : KEY, tilt);
    }
    G.box([0.17, 0.012, 0.024], [-0.02, 0.784, -0.102], KEY, tilt); // spacebar
    for (const x of [-0.17, -0.12, 0.08, 0.14]) G.box([0.04, 0.012, 0.024], [x, 0.784, -0.102], '#7a705d', tilt);
    // mouse: a squashed sphere + the button seam
    G.add(new THREE.SphereGeometry(1, 10, 6), '#7a705d', [0.34, 0.768, -0.15], [0, 0, 0], [0.032, 0.018, 0.052]);
    G.box([0.002, 0.004, 0.03], [0.34, 0.785, -0.175], '#3a352c');
    const cord = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.34, 0.764, -0.2), new THREE.Vector3(0.36, 0.764, -0.3), new THREE.Vector3(0.3, 0.764, -0.38),
      new THREE.Vector3(0.36, 0.764, -0.46), new THREE.Vector3(0.3, 0.764, -0.58), new THREE.Vector3(0.24, 0.77, -0.82),
    ]);
    G.add(new THREE.TubeGeometry(cord, 28, 0.004, 4), '#1c1b19');
    const kbCord = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.1, 0.766, -0.25), new THREE.Vector3(-0.14, 0.764, -0.36), new THREE.Vector3(-0.06, 0.764, -0.47),
      new THREE.Vector3(-0.18, 0.766, -0.62), new THREE.Vector3(-0.3, 0.77, -0.86),
    ]);
    G.add(new THREE.TubeGeometry(kbCord, 24, 0.005, 4), '#1c1b19');
  }
  // laptop (right front), lid open; screen is a separate mesh
  const LAP = new THREE.Vector3(-0.92, 0.76, -0.24);
  const lapRy = 0.95;
  G.box([0.36, 0.02, 0.25], [LAP.x, LAP.y, LAP.z], '#2b2e35', [0, lapRy, 0]);
  // pizza box (left front) + slice of grease
  G.box([0.4, 0.05, 0.4], [0.86, 0.785, -0.3], '#8f7c5a', [0, -0.3, 0]);
  G.box([0.3, 0.005, 0.12], [0.84, 0.812, -0.32], '#6f5838', [0, -0.3, 0]);
  // energy cans + mug
  G.cyl(0.033, 0.033, 0.12, [0.45, 0.82, -0.14], '#2f4f63', 10);
  G.cyl(0.033, 0.033, 0.12, [0.52, 0.79, -0.05], '#5a2f2a', 10, [Math.PI / 2, 0, 0.9]);
  // mug: off-white with a red band, coffee inside, a handle
  G.cyl(0.042, 0.038, 0.1, [-0.42, 0.81, -0.16], '#a29a86', 14);
  G.cyl(0.0425, 0.0425, 0.014, [-0.42, 0.835, -0.16], '#7a3a30', 14);
  G.cyl(0.036, 0.036, 0.002, [-0.42, 0.8605, -0.16], '#2a1a12', 14);
  G.add(new THREE.TorusGeometry(0.026, 0.0075, 6, 12, Math.PI), '#a29a86', [-0.42 + 0.04, 0.81, -0.16], [0, 0.5, -Math.PI / 2]);
  // tower PC under the desk
  G.box([0.22, 0.45, 0.48], [-0.8, 0.225, -0.6], '#2a2c31');
  G.box([0.01, 0.01, 0.01], [-0.69, 0.4, -0.36], '#5d7a4c');
  // cables hanging behind the desk
  const cableMat = '#111216';
  for (const [x0, x1] of [[-0.74, -0.8], [0, -0.3], [0.74, 0.5], [0.78, 1.0]] as const) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x0, 0.76, -0.85),
      new THREE.Vector3((x0 + x1) / 2, 0.35, -0.93),
      new THREE.Vector3(x1, 0.05, -0.9),
    ]);
    G.add(new THREE.TubeGeometry(curve, 10, 0.008, 4), cableMat);
  }
  // office chair: padded arms at the bottom edge of view, seat, curved high back, gas lift, star base
  {
    const FAB = '#1c1d21';
    const PLA = '#121316';
    for (const sx of [-1, 1]) {
      B.box([0.07, 0.035, 0.34], [sx * 0.32, 0.685, 0.68], FAB);
      B.cyl(0.0175, 0.0175, 0.07, [sx * 0.32, 0.685, 0.51], FAB, 8, [0, 0, Math.PI / 2]);
      B.box([0.03, 0.16, 0.04], [sx * 0.32, 0.6, 0.78], PLA);
    }
    B.add(new THREE.CylinderGeometry(0.29, 0.27, 0.09, 18), FAB, [0, 0.5, 0.92], [0, 0, 0], [1, 1, 0.95]);
    // back: a curved slice of a cylinder (fabric front, plastic shell behind) + a rounded top roll
    B.add(new THREE.CylinderGeometry(0.42, 0.42, 0.62, 16, 1, true, Math.PI - 0.6, 1.2), FAB, [0, 0.93, 1.6]);
    B.add(new THREE.CylinderGeometry(0.43, 0.43, 0.62, 16, 1, true, -0.6, 1.2), PLA, [0, 0.93, 0.79]);
    B.cyl(0.035, 0.035, 0.46, [0, 1.25, 1.2], FAB, 10, [0, 0, Math.PI / 2]);
    B.cyl(0.03, 0.03, 0.3, [0, 0.32, 0.92], '#2a2c31', 10);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      B.box([0.04, 0.03, 0.3], [Math.sin(ang) * 0.15, 0.09, 0.92 + Math.cos(ang) * 0.15], PLA, [0, ang, 0]);
      B.add(new THREE.SphereGeometry(0.03, 8, 6), PLA, [Math.sin(ang) * 0.29, 0.035, 0.92 + Math.cos(ang) * 0.29]);
    }
  }
  // poster frame on back wall right
  B.box([0.62, 0.86, 0.02], [1.15, 1.7, -0.97], '#1a1c20');
  const room = B.mesh();
  scene.add(room);
  // desk lamp: clamp-style arm reaching in from the right, shade over the pizza corner
  {
    const LAMP = '#23252a';
    G.cyl(0.07, 0.08, 0.025, [1.06, 0.772, -0.02], LAMP, 14);
    const arm1 = new THREE.CatmullRomCurve3([new THREE.Vector3(1.06, 0.78, -0.02), new THREE.Vector3(1.09, 1.05, -0.06), new THREE.Vector3(1.04, 1.3, -0.12)]);
    G.add(new THREE.TubeGeometry(arm1, 10, 0.009, 5), LAMP);
    G.add(new THREE.SphereGeometry(0.016, 8, 6), LAMP, [1.04, 1.3, -0.12]);
    // shade: a cone tipped toward the desk and you, a warm bulb face inside
    const tip = new THREE.Euler(-0.45, 0, -0.55);
    const shadeAt = new THREE.Vector3(0.95, 1.2, -0.2);
    const off = (y: number) => new THREE.Vector3(0, y, 0).applyEuler(tip).add(shadeAt).toArray() as [number, number, number];
    const rot: [number, number, number] = [tip.x, tip.y, tip.z];
    G.add(new THREE.CylinderGeometry(0.03, 0.085, 0.1, 16, 1, true), '#3a3d44', shadeAt.toArray() as [number, number, number], rot);
    G.add(new THREE.CylinderGeometry(0.031, 0.031, 0.012, 12), '#2b2e33', off(0.05), rot);
    G.add(new THREE.CylinderGeometry(0.06, 0.06, 0.004, 14), '#e0b47a', off(-0.04), rot);
    const top = new THREE.Vector3(...off(0.06));
    const arm2 = new THREE.CatmullRomCurve3([new THREE.Vector3(1.04, 1.3, -0.12), new THREE.Vector3(1.0, 1.31, -0.16), top]);
    G.add(new THREE.TubeGeometry(arm2, 8, 0.008, 5), LAMP);
  }
  const gear = G.mesh();
  scene.add(gear);
  // aged plastic: speckle, grime toward the bottom, a few scuffs (multiplies the vertex beige)
  const plasticTex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d4d4d4';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,250,235,0.18)');
    g.addColorStop(0.7, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(60,45,20,0.22)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,250,${0.05 + Math.random() * 0.08})` : `rgba(40,30,15,${0.05 + Math.random() * 0.1})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5);
    }
    ctx.strokeStyle = 'rgba(50,40,25,0.18)';
    for (let i = 0; i < 9; i++) {
      const x0 = Math.random() * w;
      const y0 = Math.random() * h;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + (Math.random() - 0.5) * 50, y0 + (Math.random() - 0.5) * 12);
      ctx.stroke();
    }
  });
  const plastic = P.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, map: plasticTex }));
  scene.add(plastic);
  // brand badge: a brushed strip with a made-up maker
  const crtBadgeTex = canvasTexture(256, 52, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#9a9a96');
    g.addColorStop(0.5, '#d6d4cc');
    g.addColorStop(1, '#7c7b76');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ['#c4513f', '#d4ad4a', '#7fa36b', '#5d7fb3'].forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(10 + i * 9, 12, 7, 28); });
    ctx.fillStyle = '#26241f';
    ctx.font = 'bold 30px Verdana, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('KAYTEK 14', 58, h / 2 + 1);
  });
  const crtBadges = BADGES.mesh(new THREE.MeshLambertMaterial({ map: crtBadgeTex }));
  scene.add(crtBadges);

  // poster (canvas)
  const posterTex = canvasTexture(256, 352, (ctx, w, h) => {
    ctx.fillStyle = '#1b1f29';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#5d7fb3';
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.moveTo(0, h * 0.62 + i * 10);
      ctx.lineTo(w, h * 0.62 + i * 10 - 30);
      ctx.stroke();
    }
    ctx.fillStyle = '#d8d4c4';
    ctx.font = '64px "VT323", monospace';
    ctx.fillText('HACK', 20, 90);
    ctx.fillText('THE', 20, 150);
    ctx.fillText('PLANET', 20, 210);
    ctx.font = '16px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#9a978a';
    ctx.fillText('undercity // est. 1995', 20, h - 20);
  });
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.8), new THREE.MeshLambertMaterial({ map: posterTex }));
  poster.position.set(1.15, 1.7, -0.955);
  scene.add(poster);

  // ---------------- screens ----------------
  const screens = new Map<ScreenId, { screen: Screen; mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; normal: THREE.Vector3; center: THREE.Vector3; width: number; height: number }>();
  const curvedPlane = (w: number, h: number) => {
    const g = new THREE.PlaneGeometry(w, h, 12, 9);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (w / 2);
      const y = p.getY(i) / (h / 2);
      p.setZ(i, 0.025 * (1 - (x * x + y * y) / 2));
    }
    g.computeVertexNormals();
    return g;
  };
  for (const m of monitors) {
    const screen = new Screen(m.id, 640, 480);
    const mat = new THREE.MeshBasicMaterial({ map: screen.texture, color: '#ffffff' });
    const sw = 0.46 * m.s;
    const mesh = new THREE.Mesh(curvedPlane(sw, sw * 0.75), mat);
    const normal = new THREE.Vector3(Math.sin(m.ry), 0, Math.cos(m.ry));
    mesh.position.copy(m.pos).addScaledVector(normal, 0.0);
    mesh.rotation.y = m.ry;
    mesh.userData.screen = m.id;
    scene.add(mesh);
    screens.set(m.id, { screen, mesh, mat, normal, center: m.pos.clone(), width: sw, height: sw * 0.75 });
  }
  // laptop lid + screen
  let lapLid: THREE.Group | null = null;
  {
    const screen = new Screen('map', 640, 400);
    const lid = new THREE.Group();
    lapLid = lid;
    lid.position.set(LAP.x, LAP.y + 0.01, LAP.z);
    lid.rotation.y = lapRy;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.012), new THREE.MeshLambertMaterial({ color: '#2b2e35' }));
    back.position.set(0, 0.12, -0.125);
    back.rotation.x = -0.28;
    const mat = new THREE.MeshBasicMaterial({ map: screen.texture });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.2), mat);
    face.position.set(0, 0.12, -0.118);
    face.rotation.x = -0.28;
    face.userData.screen = 'map';
    lid.add(back, face);
    scene.add(lid);
    lid.updateMatrixWorld(true);
    const center = new THREE.Vector3();
    face.getWorldPosition(center);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(face.getWorldQuaternion(new THREE.Quaternion()));
    screens.set('map', { screen, mesh: face, mat, normal, center, width: 0.32, height: 0.2 });
  }
  // webcam LEDs (center CRT cam + laptop)
  const ledMat = new THREE.MeshBasicMaterial({ color: '#2a1512' });
  const led1 = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), ledMat);
  led1.position.set(0.03, 1.42, -0.432);
  const led2 = new THREE.Mesh(new THREE.SphereGeometry(0.005, 6, 4), ledMat);
  {
    const p = new THREE.Vector3(0.0, 0.235, -0.11);
    p.applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.28);
    p.applyAxisAngle(new THREE.Vector3(0, 1, 0), lapRy);
    led2.position.copy(p.add(LAP));
  }
  scene.add(led1, led2);

  // ---------------- outside: city + rain ----------------
  const cityTex = canvasTexture(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0b0f1a');
    g.addColorStop(1, '#1d1a22');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    let x = 0;
    let seed = 7;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    while (x < w) {
      const bw = 24 + rnd() * 50;
      const bh = 60 + rnd() * 160;
      ctx.fillStyle = `rgb(${12 + rnd() * 8},${14 + rnd() * 8},${22 + rnd() * 10})`;
      ctx.fillRect(x, h - bh, bw, bh);
      for (let wy = h - bh + 8; wy < h - 6; wy += 9)
        for (let wx = x + 4; wx < x + bw - 4; wx += 7)
          if (rnd() > 0.72) {
            ctx.fillStyle = rnd() > 0.85 ? '#7d97a8' : '#c9a85a';
            ctx.globalAlpha = 0.35 + rnd() * 0.4;
            ctx.fillRect(wx, wy, 3, 4);
            ctx.globalAlpha = 1;
          }
      x += bw + 2;
    }
  });
  const city = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 2.2), new THREE.MeshBasicMaterial({ map: cityTex, fog: false }));
  city.position.set(-3.6, 1.6, 0.1);
  city.rotation.y = Math.PI / 2;
  scene.add(city);
  const rainTex = canvasTexture(256, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const l = 8 + Math.random() * 26;
      ctx.strokeStyle = `rgba(190,200,215,${0.08 + Math.random() * 0.22})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 2, y + l);
      ctx.stroke();
    }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = 'rgba(200,210,225,0.18)';
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  rainTex.wrapS = rainTex.wrapT = THREE.RepeatWrapping;
  rainTex.repeat.set(1.5, 1.2);
  const rain = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.1), new THREE.MeshBasicMaterial({ map: rainTex, transparent: true, depthWrite: false }));
  rain.position.set(-1.565, 1.5, 0.1);
  rain.rotation.y = Math.PI / 2;
  scene.add(rain);

  // police light: stripes cast through the blinds onto the ceiling/right wall
  const stripeTex = canvasTexture(64, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let y = 0; y < h; y += 40) {
      const g = ctx.createLinearGradient(0, y, 0, y + 22);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y, w, 22);
    }
  });
  const stripeMat = new THREE.MeshBasicMaterial({ map: stripeTex, color: '#ff3030', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const stripesWall = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.4), stripeMat);
  stripesWall.position.set(1.57, 1.6, 0.3);
  stripesWall.rotation.set(0, -Math.PI / 2, 0.25);
  const stripesCeil = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), stripeMat);
  stripesCeil.position.set(0, 2.57, 0.2);
  stripesCeil.rotation.set(Math.PI / 2, 0, Math.PI / 2 + 0.2);
  scene.add(stripesWall, stripesCeil);

  // ---------------- lights ----------------
  const ambient = new THREE.HemisphereLight('#3d4a66', '#0d0b0a', 0.5);
  scene.add(ambient);
  const screenGlow = new THREE.PointLight('#93abd8', 1.5, 3.2, 1.5);
  screenGlow.position.set(0, 1.15, -0.1);
  scene.add(screenGlow);
  const windowLight = new THREE.PointLight('#5c6f94', 1.8, 4, 1.5);
  windowLight.position.set(-1.3, 1.6, 0.1);
  scene.add(windowLight);
  const police = new THREE.PointLight('#ff2a2a', 0, 4.5, 1.4);
  police.position.set(-1.25, 1.7, 0.2);
  scene.add(police);
  const lamp = new THREE.PointLight('#ffb466', 1.5, 1.9, 1.7);
  lamp.position.set(0.88, 1.08, -0.16);
  scene.add(lamp);
  // fake light pools (one additive mesh): warm under the lamp, cool spill below each monitor + on the wall
  const poolTex = canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  const PL = new Baker(true);
  const flat: [number, number, number] = [-Math.PI / 2, 0, 0];
  PL.add(new THREE.PlaneGeometry(0.75, 0.6), '#7a4a16', [0.76, 0.7615, -0.12], flat);
  PL.add(new THREE.PlaneGeometry(0.7, 0.32), '#1c2c4a', [0, 0.7612, -0.2], flat);
  PL.add(new THREE.PlaneGeometry(0.45, 0.3), '#18263f', [-0.62, 0.7612, -0.24], flat, [1, 1, 1]);
  PL.add(new THREE.PlaneGeometry(1.9, 0.9), '#141f33', [0, 1.35, -0.97]);
  const pools = PL.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  pools.renderOrder = 1;
  scene.add(pools);
  // dust motes drifting through the lamp + monitor light (one Points draw)
  const DUST = 140;
  const dustPos = new Float32Array(DUST * 3);
  const dustSeed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = -1.1 + Math.random() * 2.2;
    dustPos[i * 3 + 1] = 0.8 + Math.random() * 1.2;
    dustPos[i * 3 + 2] = -0.75 + Math.random() * 1.2;
    dustSeed[i] = Math.random() * 100;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustTex = canvasTexture(32, 32, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: '#d9cdb4', size: 0.007, map: dustTex, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
  dust.frustumCulled = false;
  scene.add(dust);
  const driftDust = (t: number, dt: number) => {
    for (let i = 0; i < DUST; i++) {
      const k = dustSeed[i];
      dustPos[i * 3] += Math.sin(t * 0.21 + k) * 0.004 * dt;
      dustPos[i * 3 + 1] -= (0.006 + (k % 1) * 0.006) * dt;
      dustPos[i * 3 + 2] += Math.cos(t * 0.17 + k * 1.3) * 0.004 * dt;
      if (dustPos[i * 3 + 1] < 0.78) dustPos[i * 3 + 1] = 2.0;
    }
    dustGeo.attributes.position.needsUpdate = true;
  };

  // ---------------- upgrades: the room levels up with you ----------------
  // desk LED strip (first black-market buy), back-wall LED strip (3 buys or "operator"),
  // a blinking server rack (0.3+ XMR or 2 buys), a framed title plaque (rep 3+).
  const ledStripMat = new THREE.MeshBasicMaterial({ color: '#4f7cc4' });
  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.006, 0.006), ledStripMat);
  ledStrip.position.set(0, 0.705, -0.02);
  const wallStrip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.016, 0.016), ledStripMat);
  wallStrip.position.set(0, 2.25, -0.95);
  const ledGlow = new THREE.PointLight('#4f7cc4', 0, 1.8, 2);
  ledGlow.position.set(0, 0.55, 0.15);
  const rack = new THREE.Group();
  const rackBody = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.92, 0.4), new THREE.MeshLambertMaterial({ color: '#1d1f24' }));
  rackBody.position.y = 0.46;
  const rackLedTex = canvasTexture(64, 160, (ctx, w, h) => {
    ctx.fillStyle = '#0b0c0f';
    ctx.fillRect(0, 0, w, h);
    for (let y = 8; y < h; y += 14) {
      ctx.fillStyle = '#23262c';
      ctx.fillRect(4, y - 4, w - 8, 10);
      for (let x = 10; x < w - 8; x += 9) {
        ctx.fillStyle = Math.random() > 0.5 ? '#6cc0b4' : Math.random() > 0.5 ? '#d4ad4a' : '#1a1d22';
        ctx.fillRect(x, y, 4, 3);
      }
    }
  });
  const rackFrontMat = new THREE.MeshBasicMaterial({ map: rackLedTex });
  const rackFront = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.86), rackFrontMat);
  rackFront.position.set(0, 0.46, 0.201);
  rack.add(rackBody, rackFront);
  rack.position.set(1.12, 0, -0.62);
  rack.rotation.y = -0.5;
  let plaqueTitle = '';
  const plaqueCanvas = document.createElement('canvas');
  plaqueCanvas.width = 256;
  plaqueCanvas.height = 128;
  const plaqueTex = new THREE.CanvasTexture(plaqueCanvas);
  plaqueTex.colorSpace = THREE.SRGBColorSpace;
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.21), new THREE.MeshLambertMaterial({ map: plaqueTex }));
  plaque.position.set(-0.55, 1.75, -0.955);
  const drawPlaque = (title: string, rep: number) => {
    const c = plaqueCanvas.getContext('2d')!;
    c.fillStyle = '#2b2416';
    c.fillRect(0, 0, 256, 128);
    c.strokeStyle = '#b39446';
    c.lineWidth = 6;
    c.strokeRect(6, 6, 244, 116);
    c.fillStyle = '#b9a46a';
    c.font = '16px "IBM Plex Mono", monospace';
    c.fillText('UNDERCITY BBS CERTIFIED', 24, 36);
    c.fillStyle = '#f0c64a';
    c.font = '40px "VT323", monospace';
    c.fillText(title.toUpperCase(), 24, 80);
    c.fillStyle = '#8d8462';
    c.font = '14px "IBM Plex Mono", monospace';
    c.fillText(`rep ${rep}`, 24, 106);
    plaqueTex.needsUpdate = true;
  };
  for (const o of [ledStrip, wallStrip, rack, plaque]) o.visible = false;
  scene.add(ledStrip, wallStrip, ledGlow, rack, plaque);
  let rackBlink = 0;
  function updateUpgrades(s: GameState | null, dt: number) {
    if (!s) return;
    const buys = s.upgrades.length;
    ledStrip.visible = buys >= 1;
    wallStrip.visible = buys >= 3 || s.rep >= 6;
    rack.visible = buys >= 2 || s.xmr >= 0.3;
    plaque.visible = s.rep >= 3;
    if (plaque.visible) {
      const title = titleFor(s.rep);
      if (title !== plaqueTitle) { plaqueTitle = title; drawPlaque(title, s.rep); }
    }
    if (ledStrip.visible || wallStrip.visible) {
      const hot = s.trace > 70;
      const hue = hot ? 0.01 : (0.55 + 0.08 * Math.sin(t * 0.4));
      ledStripMat.color.setHSL(hue, hot ? 0.75 : 0.45, hot && Math.floor(t * 4) % 2 ? 0.2 : 0.42);
      ledGlow.color.copy(ledStripMat.color);
      ledGlow.intensity = ledStrip.visible ? 0.9 : 0;
    } else ledGlow.intensity = 0;
    if (rack.visible) {
      rackBlink -= dt;
      if (rackBlink <= 0) {
        rackBlink = 0.18;
        rackLedTex.offset.y = Math.random() > 0.5 ? 0 : 0.0625;
        rackFrontMat.color.setScalar(0.75 + Math.random() * 0.25);
      }
    }
  }

  // ---------------- finale endings: the room shows what you chose ----------------
  // expose: a framed newspaper clipping. flip: a task force badge on a lanyard. dark: everything gone but a box.
  const clipTex = canvasTexture(256, 320, (ctx, w, h) => {
    ctx.fillStyle = '#d9d2bc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1d1b17';
    ctx.font = 'bold 22px Georgia, serif';
    ctx.fillText('THE UNDERCITY', 18, 34);
    ctx.fillRect(18, 44, w - 36, 2);
    ctx.font = 'bold 30px Georgia, serif';
    ['BUS STOP', 'PRANK: HACKER', 'WAS FRAMED'].forEach((l, i) => ctx.fillText(l, 18, 86 + i * 34));
    ctx.fillStyle = '#6b665a';
    for (let i = 0; i < 9; i++) ctx.fillRect(18, 200 + i * 12, w - 36 - (i % 3) * 30, 5);
  });
  const clipping = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.45), new THREE.MeshLambertMaterial({ map: clipTex }));
  clipping.position.set(0.55, 1.78, -0.955);
  clipping.rotation.z = 0.04;
  const badge = new THREE.Group();
  const badgeTex = canvasTexture(128, 180, (ctx, w, h) => {
    ctx.fillStyle = '#e8e6de';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2a4a7a';
    ctx.fillRect(0, 0, w, 44);
    ctx.fillStyle = '#e8e6de';
    ctx.font = 'bold 20px "IBM Plex Mono", monospace';
    ctx.fillText('TASK FORCE', 8, 29);
    ctx.fillStyle = '#9aa3ad';
    ctx.fillRect(28, 56, 72, 72);
    ctx.fillStyle = '#1d1f24';
    ctx.font = 'bold 18px "IBM Plex Mono", monospace';
    ctx.fillText('n0body', 30, 152);
    ctx.font = '13px "IBM Plex Mono", monospace';
    ctx.fillText('BLUE TEAM', 30, 170);
  });
  const badgeCard = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.1), new THREE.MeshLambertMaterial({ map: badgeTex }));
  badgeCard.rotation.set(-Math.PI / 2, 0, 0.35);
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.006, 4, 24, Math.PI * 1.6), new THREE.MeshLambertMaterial({ color: '#2f5fa8' }));
  strap.rotation.set(-Math.PI / 2, 0, 0.6);
  strap.position.set(0.02, 0, -0.08);
  badge.add(badgeCard, strap);
  badge.position.set(-0.26, 0.762, -0.36); // clear of the keyboard and mouse cords
  const movingBox = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.4), new THREE.MeshLambertMaterial({ color: '#8f7350' }));
  movingBox.position.set(0.1, 0.94, -0.6);
  movingBox.rotation.y = 0.2;
  for (const o of [clipping, badge, movingBox]) o.visible = false;
  scene.add(clipping, badge, movingBox);
  function updateEnding(s: GameState | null) {
    const e = s?.ending ?? null;
    const dark = e === 'dark';
    clipping.visible = e === 'expose';
    badge.visible = e === 'flip';
    movingBox.visible = dark;
    gear.visible = plastic.visible = crtBadges.visible = pools.visible = !dark;
    if (lapLid) lapLid.visible = !dark;
    for (const sc of screens.values()) sc.mesh.visible = !dark;
    led1.visible = led2.visible = !dark;
    if (dark) {
      for (const o of [ledStrip, wallStrip, rack, plaque]) o.visible = false;
      ledGlow.intensity = 0;
      screenGlow.intensity = 0;
      lamp.intensity = 0;
      // empty room, lit only by the city through the blinds
      ambient.intensity = 0.75;
      windowLight.intensity = 3.2;
      poster.visible = false;
    } else {
      poster.visible = true;
      windowLight.intensity = 1.8;
    }
    if (e === 'flip') screenGlow.color.set('#8fb0e8');
    else screenGlow.color.set('#93abd8');
  }

  // ---------------- den life: small touches that follow your progress ----------------
  // a phone on the desk buzzes with forum DMs (new contracts waiting), the city outside goes
  // from night to dawn as contracts get done, and a plant on the sill grows with them.
  // 5 small meshes (phone body + screen, dawn glow, pot, baked leaves), no new lights, the phone screen only redraws when its count changes.
  const phone = new THREE.Group();
  const phoneBody = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.012, 0.15), new THREE.MeshLambertMaterial({ color: '#15171c' }));
  const phoneCanvas = document.createElement('canvas');
  phoneCanvas.width = 64;
  phoneCanvas.height = 128;
  const phoneTex = new THREE.CanvasTexture(phoneCanvas);
  phoneTex.colorSpace = THREE.SRGBColorSpace;
  const phoneScreenMat = new THREE.MeshBasicMaterial({ map: phoneTex });
  const phoneScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.135), phoneScreenMat);
  phoneScreen.rotation.x = -Math.PI / 2;
  phoneScreen.position.y = 0.0065;
  // short screen glow when a DM lands: one additive halo, drawn only while it glows
  const phoneGlowMat = new THREE.MeshBasicMaterial({
    map: canvasTexture(64, 64, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(160,196,255,1)');
      g.addColorStop(0.45, 'rgba(127,163,220,0.55)');
      g.addColorStop(1, 'rgba(127,163,220,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }),
    transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const phoneGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.3), phoneGlowMat);
  phoneGlow.rotation.x = -Math.PI / 2;
  phoneGlow.position.y = 0.008;
  phoneGlow.visible = false;
  phone.add(phoneBody, phoneScreen, phoneGlow);
  // a bit bigger than life so it reads from the chair (it was easy to miss)
  const PHONE_SCALE = 1.35;
  phone.scale.setScalar(PHONE_SCALE);
  const PHONE_AT = new THREE.Vector3(-0.62, 0.762 + 0.006 * PHONE_SCALE, -0.1);
  phone.position.copy(PHONE_AT);
  phone.rotation.y = 0.35;
  let phoneCount = -1;
  const drawPhone = (n: number) => {
    const c = phoneCanvas.getContext('2d')!;
    c.fillStyle = n ? '#0d1420' : '#050608';
    c.fillRect(0, 0, 64, 128);
    if (n) {
      c.fillStyle = '#7fa3dc';
      c.font = 'bold 13px "IBM Plex Mono", monospace';
      c.fillText('forum', 8, 24);
      c.fillStyle = '#f0c64a';
      c.font = '44px "VT323", monospace';
      c.fillText(String(Math.min(9, n)), 22, 74);
      c.fillStyle = '#b2ae9f';
      c.font = '11px "IBM Plex Mono", monospace';
      c.fillText(n === 1 ? 'new DM' : 'new DMs', 8, 100);
    }
    phoneTex.needsUpdate = true;
  };
  // dawn: an additive sky glow in front of the night skyline, fading in with progress
  const dawnTex = canvasTexture(8, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2a3f73');
    g.addColorStop(0.55, '#c0627a');
    g.addColorStop(0.85, '#f2a35e');
    g.addColorStop(1, '#ffd08a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  const dawnMat = new THREE.MeshBasicMaterial({ map: dawnTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const dawn = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 2.2), dawnMat);
  dawn.position.set(-3.55, 1.6, 0.1);
  dawn.rotation.y = Math.PI / 2;
  const rainMat = rain.material as THREE.MeshBasicMaterial;
  const nightWindow = new THREE.Color('#5c6f94');
  const dawnWindow = new THREE.Color('#d9a27a');
  // plant on the window sill: pot + three leaves, grows a little with every finished contract
  const plant = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.07, 8), new THREE.MeshLambertMaterial({ color: '#8a4f35' }));
  pot.position.y = 0.035;
  const LB = new Baker(); // three leaves baked into one mesh
  for (let i = 0; i < 3; i++) LB.add(new THREE.ConeGeometry(0.025, 0.16, 5), '#4f7a3a', [Math.cos(i * 2.1) * 0.015, 0.08, Math.sin(i * 2.1) * 0.015], [Math.sin(i * 2.1) * 0.35, 0, -Math.cos(i * 2.1) * 0.35]);
  const leaves = LB.mesh();
  leaves.position.y = 0.06;
  plant.add(pot, leaves);
  plant.position.set(-1.5, 0.95, 0.55);
  scene.add(phone, dawn, plant);
  let dawnK = 0;
  let buzzT = 0;
  let glowT = 0;
  let lastDmKey: string | null = null;
  let lifeDone = 0;
  let lifeTotal = 1;
  let lifeOpen = 0;
  /** progress numbers for the den props, computed once per state change (not per frame) */
  function lifeState(s: GameState) {
    lifeTotal = s.forum.length || 1;
    lifeDone = 0;
    lifeOpen = 0;
    let key = '';
    for (const p of s.forum) {
      if (p.status === 'done') lifeDone++;
      else if (p.status === 'open') { lifeOpen++; key += p.id + ','; }
    }
    const idle = !s.activeJobId || s.jobPhase === 'paid';
    if (lastDmKey !== null && key !== lastDmKey && idle && lifeOpen && key.length > lastDmKey.length) { buzzT = 1.6; glowT = DM_GLOW_T; }
    lastDmKey = key;
  }
  function updateLife(s: GameState | null, dt: number) {
    if (!s) return;
    const dark = s.ending === 'dark';
    phone.visible = plant.visible = !dark;
    // progress: share of the board you have finished
    const done = lifeDone;
    const target = Math.min(1, done / Math.max(1, lifeTotal - 1));
    dawnK += (target - dawnK) * Math.min(1, dt * 0.8);
    dawnMat.opacity = dawnK * 0.85;
    dawn.visible = dawnK > 0.01;
    rainMat.opacity = 1 - dawnK * 0.75;
    if (!dark) windowLight.color.copy(nightWindow).lerp(dawnWindow, dawnK * 0.8);
    const grow = 0.35 + 0.65 * Math.min(1, done / 4);
    leaves.scale.set(grow, grow, grow);
    // DMs: contracts waiting for you while you're between jobs
    const idle = !s.activeJobId || s.jobPhase === 'paid';
    const dms = idle ? lifeOpen : 0;
    if (dms !== phoneCount) { phoneCount = dms; drawPhone(dms); }
    // buzz: a burst when a new DM lands, then a small nudge every few seconds while unread
    if (dms && !reduced) {
      if (buzzT <= 0 && t % 6 < dt) buzzT = 0.5;
    } else buzzT = 0;
    if (buzzT > 0) {
      buzzT -= dt;
      phone.position.set(PHONE_AT.x + Math.sin(t * 90) * 0.002, PHONE_AT.y, PHONE_AT.z + Math.cos(t * 70) * 0.002);
      phoneScreenMat.color.setScalar(1);
    } else {
      phone.position.copy(PHONE_AT);
      phoneScreenMat.color.setScalar(dms ? 0.75 : 1);
    }
    // the glow is light, not motion, so it plays under reduced motion too
    // it waits while the phone is off-screen (zoomed into a CRT, desktop), so a DM that lands mid-debrief still glows when you look back
    if (glowT > 0 && (mode === 'room' || mode === 'intro')) glowT = Math.max(0, glowT - dt);
    phoneGlowMat.opacity = dmGlow(glowT);
    phoneGlow.visible = phoneGlowMat.opacity > 0.005;
    if (phoneGlow.visible) phoneScreenMat.color.setScalar(1);
  }

  // ---------------- state + interaction ----------------
  let mode: Mode = 'room';
  let focusScreen: ScreenId = 'terminal';
  let lastRect = '';
  /** Project the focused screen's glass to pixels and hand it to the desktop. */
  function syncRect() {
    const sc = screens.get(focusScreen);
    if (!sc) return;
    sc.mesh.updateMatrixWorld();
    const xs: number[] = [];
    const ys: number[] = [];
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const v = new THREE.Vector3((cx * sc.width) / 2, (cy * sc.height) / 2, 0).applyMatrix4(sc.mesh.matrixWorld).project(camera);
      xs.push((v.x * 0.5 + 0.5) * window.innerWidth);
      ys.push((-v.y * 0.5 + 0.5) * window.innerHeight);
    }
    const r = { x: Math.round(Math.min(...xs)), y: Math.round(Math.min(...ys)), w: Math.round(Math.max(...xs) - Math.min(...xs)), h: Math.round(Math.max(...ys) - Math.min(...ys)) };
    const key = JSON.stringify(r);
    if (key !== lastRect) { lastRect = key; host.screenRect(r); }
  }
  let syncNavFn: () => void = () => {};
  let state: GameState | null = null;
  let dirty = true;
  applyPrefs();
  const offPrefs = prefs.subscribe(applyPrefs);
  let redrawClock = 0;
  let t = 0;
  let yaw = 0;
  let pitch = BASE_PITCH;
  let targetYaw = 0;
  let targetPitch = BASE_PITCH;
  let hovered: ScreenId | null = null;
  let zoom: { from: THREE.Vector3; to: THREE.Vector3; fromLook: THREE.Vector3; toLook: THREE.Vector3; k: number; id: WindowId } | null = null;
  let gym: Gym | null = null;
  let lastDebrief: string | null = null;
  let lastPcap: string | null | undefined;
  const look = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const screenMeshes = [...screens.values()].map((s) => s.mesh);
  const baseWindow: Record<ScreenId, WindowId> = { terminal: 'terminal', ai: 'ai', forum: 'forum', map: 'map' };
  // the laptop turns into the packet viewer while a capture is open; the board keeps the right CRT
  // (the laptop can flip back to the network map with `m` or the map/capture button)
  let laptopMap = false;
  const windowFor = new Proxy(baseWindow, { get: (t, k: ScreenId) => (k === 'map' && state?.pcap && !laptopMap ? 'pcap' : t[k]) }) as Record<ScreenId, WindowId>;
  const labelFor = (id: ScreenId) => (windowFor[id] === 'pcap' ? 'SHARKFIN // packet capture (laptop)' : labels[id]);
  const labels: Record<ScreenId, string> = { terminal: 'TERMINAL', ai: 'GHOST // sidekick', forum: 'CONTRACTS + TRACE', map: 'NETWORK MAP' };

  function lookTarget(out: THREE.Vector3, y: number, p: number) {
    const dir = new THREE.Vector3(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
    return out.copy(SEAT).add(dir);
  }

  function setMode(next: Mode) {
    mode = next;
    layer.dataset.mode = next;
    window.dispatchEvent(new CustomEvent('undercity:view', { detail: next })); // ambience follows where you are
    layer.classList.toggle('is-hidden', next === 'desktop');
    layer.classList.toggle('is-focus', next === 'focus');
    if (next !== 'focus') { lastRect = ''; host.screenRect(null); }
    renderer!.domElement.style.cursor = '';
    tipEl.hidden = true;
    syncNavFn();
    publishHintClear();
  }

  function zoomInto(id: ScreenId | 'center', win: WindowId) {
    if (mode !== 'room') return;
    if (state?.ending === 'dark') return; // nothing left on the desk
    const s = screens.get(id === 'center' ? 'terminal' : id)!;
    // stay in the room: the glass fills most of the view, bezel + desk + glow still around it
    const tanH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max(s.height / 0.8 / tanH, s.width / 0.86 / (tanH * camera.aspect));
    const to = s.center.clone().addScaledVector(s.normal, Math.max(0.12, dist));
    focusScreen = id === 'center' ? 'terminal' : id;
    if (win === 'forum' && state && !state.flags.tutLooked) host.dispatch({ type: 'tutorial', op: 'look' });
    zoom = { from: camera.position.clone(), to, fromLook: lookTarget(new THREE.Vector3(), yaw, pitch), toLook: s.center.clone(), k: 0, id: win };
    setMode('zoom-in');
  }

  function backToRoom() {
    if (mode === 'focus' || mode === 'desktop') {
      host.room();
      if (mode === 'focus' && zoom) {
        zoom = { from: zoom.to, to: SEAT.clone(), fromLook: zoom.toLook, toLook: lookTarget(new THREE.Vector3(), yaw, pitch), k: 0, id: zoom.id };
        setMode('zoom-out');
        layer.classList.remove('is-hidden');
      } else {
        camera.position.copy(SEAT);
        setMode('room');
      }
    }
  }

  function startGym() {
    if (!state || gym) return;
    if (!canGoOnsite(state)) return;
    if (state.activeJobId === 'parking-garage') return startGarage();
    if (mode === 'focus' || mode === 'desktop') host.room();
    zoom = null;
    camera.position.copy(SEAT);
    setMode('room');
    titleEl.hidden = false;
    titleEl.innerHTML = '<span>NEON GYM</span><small>6:02 PM // the 6pm crowd is arriving</small>';
    fadeEl.classList.add('on');
    host.dispatch({ type: 'onsite', event: 'start' });
    setTimeout(() => {
      gym = createGym(layer, {
        foundNote: () => host.dispatch({ type: 'onsite', event: 'foundNote' }),
        busted: () => host.dispatch({ type: 'onsite', event: 'busted' }),
        leave: () => endGym(),
      }, state!);
      gym.resize(window.innerWidth, window.innerHeight);
      setMode('gym');
      layer.classList.add('in-gym');
      fadeEl.classList.remove('on');
      setTimeout(() => (titleEl.hidden = true), 1800);
    }, 900);
  }

  function startGarage() {
    if (mode === 'focus' || mode === 'desktop') host.room();
    zoom = null;
    camera.position.copy(SEAT);
    setMode('room');
    titleEl.hidden = false;
    titleEl.innerHTML = '<span>HALFMOON PARKING</span><small>1:40 AM // level 3 // one guard, one flashlight</small>';
    fadeEl.classList.add('on');
    host.dispatch({ type: 'garage', event: 'start' });
    setTimeout(() => {
      gym = createGarage(layer, {
        note: (id) => host.dispatch({ type: 'garage', event: 'note', value: id }),
        spotted: () => host.dispatch({ type: 'garage', event: 'spotted' }),
        code: (code) => host.dispatch({ type: 'garage', event: 'code', value: code }),
        leave: () => endGym('garage'),
      }, state!);
      gym.resize(window.innerWidth, window.innerHeight);
      setMode('gym');
      layer.classList.add('in-gym');
      fadeEl.classList.remove('on');
      setTimeout(() => (titleEl.hidden = true), 1800);
    }, 900);
  }

  function endGym(kind: 'gym' | 'garage' = 'gym') {
    fadeEl.classList.add('on');
    setTimeout(() => {
      host.dispatch(kind === 'garage' ? { type: 'garage', event: 'leave' } : { type: 'onsite', event: 'leave' });
      gym?.dispose();
      gym = null;
      layer.classList.remove('in-gym');
      camera.position.copy(SEAT);
      setMode('room');
      fadeEl.classList.remove('on');
    }, 500);
  }

  const canGoOnsite = (s: GameState) =>
    s.jobPhase !== 'paid' && s.jobPhase !== 'burned' &&
    ((s.activeJobId === 'neon-gym' && !s.flags.foundCreds && !s.flags.onsiteBusted) || (s.activeJobId === 'parking-garage' && !s.flags.onsite));

  const onMouseMove = (e: MouseEvent) => {
    const r = renderer!.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    if (mode !== 'room') return;
    targetYaw = -mouse.x * 0.75 * sens;
    targetPitch = BASE_PITCH + mouse.y * 0.3 * sens;
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(screenMeshes, false)[0];
    hovered = state?.ending === 'dark' ? null : (hit?.object.userData.screen as ScreenId) ?? null;
    renderer!.domElement.style.cursor = hovered ? 'pointer' : '';
    tipEl.hidden = !hovered;
    if (hovered) {
      tipEl.textContent = `${labelFor(hovered)}  ·  click to use${hovered === 'map' && state?.pcap ? '  ·  m = map/capture' : ''}`;
      placeTip(e.clientX + 16, e.clientY + 14);
    }
  };
  /** hover tip, kept on screen (it grows with the text-size setting) */
  function placeTip(x: number, y: number) {
    const w = tipEl.offsetWidth || 240;
    const h = tipEl.offsetHeight || 40;
    tipEl.style.left = `${Math.max(8, Math.min(x, window.innerWidth - w - 8))}px`;
    tipEl.style.top = `${Math.max(8, Math.min(y, window.innerHeight - h - 8))}px`;
  }
  const onClick = () => {
    if (mode === 'room' && hovered) zoomInto(hovered, windowFor[hovered]);
  };
  const onKey = (e: KeyboardEvent) => {
    if (mode === 'intro') return endIntro(e);
    if (mode === 'gym' || mode === 'zoom-in' || mode === 'zoom-out') {
      if (e.key === 'Tab') e.preventDefault();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (mode === 'desktop') backToRoom();
      else if (mode === 'room') {
        if (state && !state.flags.tutLooked) host.dispatch({ type: 'tutorial', op: 'look' }); // the board is on the desktop too
        setMode('desktop');
        host.desktop();
      } else if (mode === 'focus') {
        zoom = null;
        camera.position.copy(SEAT);
        setMode('desktop');
        host.desktop();
      }
      return;
    }
    if (e.key === 'Escape' && mode === 'focus') {
      e.preventDefault();
      backToRoom();
      return;
    }
    if (e.key === 'Escape' && mode === 'room') {
      e.preventDefault();
      window.dispatchEvent(new Event('undercity:settings')); // Esc in the room = settings menu
      return;
    }
    const typing = (e.target as HTMLElement)?.closest?.('input, textarea');
    if (!typing && mode === 'room' && e.key.toLowerCase() === 'g' && state && canGoOnsite(state)) startGym();
    if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'm' && (mode === 'room' || (mode === 'focus' && focusScreen === 'map'))) toggleLaptop();
  };
  /** The laptop flips between the packet viewer and the network map while a capture is open. */
  function toggleLaptop(force?: boolean) {
    if (!state?.pcap) return;
    const next = force ?? !laptopMap;
    if (next === laptopMap) return;
    laptopMap = next;
    screens.get('map')!.screen.showMap = laptopMap;
    dirty = true;
    if (mode === 'focus' && zoom && (zoom.id === 'pcap' || zoom.id === 'map')) {
      const id = windowFor.map;
      if (host.focus(id)) zoom.id = id;
    }
    syncNavFn();
  }
  // ---- arrow-key navigation between monitors ----
  const order: ScreenId[] = ['map', 'ai', 'terminal', 'forum']; // left to right
  function aimAt(id: ScreenId) {
    const s = screens.get(id)!;
    const d = s.center.clone().sub(SEAT).normalize();
    targetYaw = Math.atan2(-d.x, -d.z);
    targetPitch = Math.asin(d.y);
    hovered = id;
    if (id === 'forum' && state && !state.flags.tutLooked) host.dispatch({ type: 'tutorial', op: 'look' });
    const p = s.center.clone().project(camera);
    tipEl.hidden = false;
    tipEl.textContent = `${labelFor(id)}  ·  enter to use  ·  ← → to look${id === 'map' && state?.pcap ? '  ·  m = map/capture' : ''}`;
    placeTip(Math.round((p.x * 0.5 + 0.5) * window.innerWidth) - 80, Math.round((-p.y * 0.5 + 0.5) * window.innerHeight) + 120);
  }
  function step(dir: number) {
    const cur = order.indexOf(hovered ?? 'terminal');
    return order[Math.max(0, Math.min(order.length - 1, cur + dir))];
  }
  function switchFocus(dir: number) {
    if (!zoom) return;
    const cur = (Object.keys(windowFor) as ScreenId[]).find((k) => windowFor[k] === zoom!.id) ?? 'terminal';
    hovered = cur;
    const next = step(dir);
    if (next === cur) return;
    host.room();
    const from = camera.position.clone();
    const fromLook = zoom.toLook.clone();
    hovered = next;
    setMode('room');
    layer.classList.remove('is-hidden');
    zoomInto(next, windowFor[next]);
    if (zoom) {
      zoom.from = from;
      zoom.fromLook = fromLook;
    }
  }
  const onArrows = (e: KeyboardEvent) => {
    const typing = (e.target as HTMLElement)?.closest?.('input, textarea');
    if (mode === 'room' && !typing) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        aimAt(hovered ? step(e.key === 'ArrowLeft' ? -1 : 1) : 'terminal');
      } else if ((e.key === 'Enter' || e.key === 'ArrowUp' || e.key === ' ') && hovered) {
        e.preventDefault();
        zoomInto(hovered, windowFor[hovered]);
      }
    } else if (mode === 'focus' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.shiftKey && !e.ctrlKey) {
      // Plain arrows switch screens unless you're mid-way through typing something.
      const field = typing as HTMLInputElement | HTMLTextAreaElement | null;
      if (!e.altKey && field && field.value.length > 0) return;
      e.preventDefault();
      switchFocus(e.key === 'ArrowLeft' ? -1 : 1);
    }
  };
  window.addEventListener('keydown', onArrows, true);

  // on-screen arrow buttons (room: look between monitors, focus: jump screens)
  const navEl = document.createElement('div');
  navEl.className = 'den-nav';
  navEl.innerHTML = '<button class="den-arrow left" aria-label="Previous screen">◀</button><button class="den-use" aria-label="Use this screen">use</button><button class="den-lap" aria-label="Switch the laptop between network map and packet capture" hidden>map</button><button class="den-arrow right" aria-label="Next screen">▶</button>';
  document.body.append(navEl);
  const navGo = (dir: number) => {
    if (mode === 'room') aimAt(hovered ? step(dir) : 'terminal');
    else if (mode === 'focus') switchFocus(dir);
  };
  navEl.querySelector('.left')!.addEventListener('click', () => navGo(-1));
  navEl.querySelector('.right')!.addEventListener('click', () => navGo(1));
  navEl.querySelector('.den-use')!.addEventListener('click', () => {
    if (mode === 'room') zoomInto(hovered ?? 'terminal', windowFor[hovered ?? 'terminal']);
    else if (mode === 'focus') backToRoom();
  });
  const lapBtn = navEl.querySelector<HTMLButtonElement>('.den-lap')!;
  lapBtn.addEventListener('click', () => toggleLaptop());
  const syncNav = () => {
    navEl.hidden = !(mode === 'room' || mode === 'focus');
    navEl.dataset.mode = mode;
    navEl.querySelector('.den-use')!.textContent = mode === 'focus' ? 'back to room' : 'use';
    lapBtn.hidden = !state?.pcap || !(mode === 'room' || (mode === 'focus' && focusScreen === 'map'));
    lapBtn.textContent = laptopMap ? 'laptop: show capture [m]' : 'laptop: show map [m]';
  };
  syncNavFn = syncNav;
  syncNav();

  const onOnsite = () => startGym();
  const onRoom = () => backToRoom();
  renderer.domElement.addEventListener('mousemove', onMouseMove);
  renderer.domElement.addEventListener('click', onClick);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('undercity:onsite', onOnsite);
  window.addEventListener('undercity:room', onRoom);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer!.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    gym?.resize(w, h);
  }
  resize();
  window.addEventListener('resize', resize);

  // ---------------- intro (New Game cold open, ~15 s) ----------------
  // at the window (rain, the city through the blinds) -> back across the room -> behind the chair
  // -> close on the monitors -> settle in the seat. The phone buzzes with the first DM near the end.
  const INTRO_T = 15;
  const introPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.12, 1.52, 0.12), new THREE.Vector3(-0.75, 1.62, 0.95), new THREE.Vector3(0.35, 1.58, 1.6),
    new THREE.Vector3(0.05, 1.32, 0.6), SEAT.clone(),
  ]);
  const introLook = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-3.6, 1.68, 0.05), new THREE.Vector3(-2.2, 1.45, -0.3), new THREE.Vector3(0, 0.82, 0.1),
    new THREE.Vector3(0, 1.1, -0.42), lookTarget(new THREE.Vector3(), 0, BASE_PITCH),
  ]);
  let introT = -1;
  let introDm = false;
  let captionTimer: ReturnType<typeof setTimeout> | undefined;
  const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  function showDm() {
    if (introDm) return;
    introDm = true;
    buzzT = 1.6; // the phone's own arrival buzz
    glowT = DM_GLOW_T;
    const post = state?.forum.find((p) => p.status === 'open');
    if (!post) return;
    captionEl.textContent = '';
    const who = document.createElement('b');
    who.textContent = `1 new DM  ·  ${post.handle}`;
    const what = document.createElement('span');
    what.textContent = post.title;
    captionEl.append(who, what);
    captionEl.hidden = false;
    clearTimeout(captionTimer);
    captionTimer = setTimeout(() => (captionEl.hidden = true), 6000);
  }
  function startIntro() {
    if (gym || state?.ending === 'dark') return;
    zoom = null;
    host.room();
    setMode('intro');
    introT = 0;
    introDm = false;
    document.body.classList.add('intro-playing');
    skipEl.hidden = false;
    titleEl.hidden = false;
    titleEl.innerHTML = '<span>UNDERCITY</span>';
    window.addEventListener('pointerdown', endIntro, true);
  }
  function endIntro(e?: Event) {
    if (mode !== 'intro') return;
    if (e) { e.preventDefault(); e.stopImmediatePropagation(); }
    window.removeEventListener('pointerdown', endIntro, true);
    introT = -1;
    showDm();
    clearTimeout(captionTimer);
    captionTimer = setTimeout(() => (captionEl.hidden = true), 2500); // out of the tutorial's way
    titleEl.hidden = true;
    skipEl.hidden = true;
    document.body.classList.remove('intro-playing');
    yaw = targetYaw = 0;
    pitch = targetPitch = BASE_PITCH;
    camera.position.copy(SEAT);
    setMode('room');
  }
  function updateIntro(dt: number) {
    introT += dt;
    const dur = reduced ? 4 : INTRO_T;
    if (introT >= dur) return endIntro();
    if (introT > 3.4) titleEl.hidden = true;
    if (introT > dur - 3.5) showDm();
    if (reduced) {
      // no camera flight: just the seat view, the title, the DM
      camera.position.copy(SEAT);
      camera.lookAt(lookTarget(look, 0, BASE_PITCH));
      return;
    }
    const u = ease(Math.min(1, introT / INTRO_T));
    introPath.getPoint(u, camera.position);
    introLook.getPoint(u, look);
    camera.lookAt(look);
  }

  // ---------------- loop ----------------
  let raf = 0;
  let last = performance.now();
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) {
      last = now;
      return;
    }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    t += dt;
    if (mode === 'desktop') return; // room is covered: don't spend GPU on it
    if (mode === 'gym' && gym) {
      gym.update(dt);
      gym.render(renderer!);
      return;
    }
    const s = state;
    const trace = s?.trace ?? 0;
    const inside = s?.jobPhase === 'inside';

    // camera
    if (mode === 'intro') updateIntro(dt);
    else if (mode === 'room') {
      const k = Math.min(1, dt * 4);
      yaw += (targetYaw - yaw) * k;
      pitch += (targetPitch - pitch) * k;
      const sway = reduced ? 0 : Math.sin(t * 0.7) * 0.004;
      camera.position.set(SEAT.x, SEAT.y + sway, SEAT.z);
      camera.lookAt(lookTarget(look, yaw, pitch));
    } else if (zoom) {
      zoom.k = Math.min(1, zoom.k + dt / (reduced ? 0.15 : 0.6));
      const e = zoom.k < 0.5 ? 2 * zoom.k * zoom.k : 1 - Math.pow(-2 * zoom.k + 2, 2) / 2;
      camera.position.lerpVectors(zoom.from, zoom.to, e);
      look.lerpVectors(zoom.fromLook, zoom.toLook, e);
      camera.lookAt(look);
      if (mode === 'focus') syncRect();
      else if (zoom.k >= 1) {
        if (mode === 'zoom-in') {
          if (host.focus(zoom.id)) { setMode('focus'); syncRect(); }
          else {
            zoom = { from: zoom.to, to: SEAT.clone(), fromLook: zoom.toLook, toLook: lookTarget(new THREE.Vector3(), yaw, pitch), k: 0, id: zoom.id };
            setMode('zoom-out');
          }
        } else {
          zoom = null;
          setMode('room');
        }
      }
    }

    // lights react to the job
    const k = Math.min(1, dt * 2);
    ambient.intensity += ((inside ? 0.25 : 0.5) - ambient.intensity) * k;
    lamp.intensity += ((inside ? 0.5 : 1.5) - lamp.intensity) * k;
    screenGlow.intensity = (inside ? 2.0 : 1.5) * (trace > 70 && !reduced ? 0.8 + Math.random() * 0.3 : 1);
    const policeOn = trace > 70 && s?.jobPhase !== 'paid';
    const flip = Math.floor(t * 3) % 2 === 0;
    const pulse = reduced ? 0.6 : 0.5 + 0.5 * Math.abs(Math.sin(t * 6));
    police.color.set(flip ? '#ff2a2a' : '#2a5cff');
    police.intensity = policeOn ? 4 * pulse : 0;
    stripeMat.color.set(flip ? '#ff3030' : '#3060ff');
    stripeMat.opacity = policeOn ? 0.22 * pulse : 0;
    if (!reduced) stripesWall.position.z = 0.3 + Math.sin(t * 1.3) * 0.25;
    updateUpgrades(s, dt);
    updateEnding(s);
    updateLife(s, dt);
    // webcam LED
    const camOn = !!s?.flags.webcam && Math.floor(t * 4) % 2 === 0;
    ledMat.color.set(camOn ? '#ff3b2e' : '#2a1512');
    // rain
    if (!reduced) rainTex.offset.y += dt * 0.35;
    if (!reduced) driftDust(t, dt);
    // screen flicker at high trace
    const flick = trace > 70 && !reduced ? 0.85 + Math.random() * 0.15 : 1;
    for (const sc of screens.values()) sc.mat.color.setScalar(flick);

    // redraw screen textures ~8 fps (plus on state change)
    redrawClock -= dt;
    if (s && (dirty || redrawClock <= 0)) {
      const glitch = trace > 70 ? (trace - 70) / 30 : 0;
      for (const sc of screens.values()) sc.screen.draw(s, t, glitch);
      dirty = false;
      redrawClock = 0.125;
    }
    onsiteEl.hidden = !(s && canGoOnsite(s));
    renderer!.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);
  setMode('room');
  if (import.meta.env.DEV) (window as unknown as { __den: unknown }).__den = { camera, scene, get mode() { return mode; }, get yaw() { return yaw; }, get pitch() { return pitch; }, get gym() { return gym; }, get laptopMap() { return laptopMap; }, renderer, get life() { return { dawn: dawnK, phone: phoneCount, buzzing: buzzT > 0, glow: phoneGlowMat.opacity, plant: leaves.scale.y }; }, lifeProps: [phone, dawn, plant], toggleLaptop: () => toggleLaptop() };

  return {
    intro: () => startIntro(),
    state(s) {
      state = s;
      lifeState(s);
      dirty = true;
      gym?.state(s);
      // debrief: pull it up over the center monitor
      // a capture was opened (terminal, ghost): slide over to the laptop, which now runs the viewer
      const opened = s.pcap ? `${s.pcap.file}#${s.pcap.opened ?? 0}` : null;
      if (opened !== lastPcap && (laptopMap || !s.pcap)) {
        // a new capture (or none) always brings the laptop back to the viewer
        laptopMap = false;
        screens.get('map')!.screen.showMap = false;
      }
      if (opened && lastPcap !== undefined && opened !== lastPcap) {
        if (mode === 'room') zoomInto('map', 'pcap');
        else if (mode === 'focus' && zoom?.id !== 'pcap') {
          const from = camera.position.clone();
          const fromLook = zoom ? zoom.toLook.clone() : lookTarget(new THREE.Vector3(), yaw, pitch);
          host.room();
          setMode('room');
          zoomInto('map', 'pcap');
          if (zoom) { zoom.from = from; zoom.fromLook = fromLook; }
        }
      } else if (!s.pcap && lastPcap && mode === 'focus' && zoom?.id === 'pcap') {
        host.focus('map');
        zoom.id = 'map';
      }
      lastPcap = opened;
      syncNavFn();
      const key = s.debrief ? JSON.stringify(s.debrief) : null;
      if (key && key !== lastDebrief && mode === 'room') zoomInto('center', 'debrief');
      lastDebrief = key;
    },
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointerdown', endIntro, true);
      clearTimeout(captionTimer);
      document.body.classList.remove('intro-playing');
      offPrefs();
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keydown', onArrows, true);
      navEl.remove();
      window.removeEventListener('undercity:onsite', onOnsite);
      window.removeEventListener('undercity:room', onRoom);
      window.removeEventListener('resize', resize);
      window.removeEventListener('resize', publishHintClear);
      hintSize?.disconnect();
      zoomWatch?.disconnect();
      document.body.style.removeProperty('--den-hint-clear');
      document.body.style.removeProperty('--den-nav-clear');
      gym?.dispose();
      renderer!.dispose();
      layer.remove();
    },
  };
}
