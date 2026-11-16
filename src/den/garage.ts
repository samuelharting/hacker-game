// On-site segment: Halfmoon Parking, level 3, 1:40 AM (fictional).
// Find the three notes about the staff cage code, punch it into the keypad,
// and stay out of the night guard's flashlight. Same shape as the gym walk.
import * as THREE from 'three';
import type { GameState } from '../contract';
import { Baker, canvasTexture } from '../three/build';
import { GARAGE_NOTES, type GarageNote } from '../engine/missions/garage';
import type { Gym } from './gym';

export interface GarageCallbacks {
  note(id: string): void;
  spotted(): void;
  code(code: string): void;
  leave(): void;
}

interface Box { minX: number; maxX: number; minZ: number; maxZ: number }

const EYE = 1.62;
const SPEED = 2.6;
const CROUCH_SPEED = 1.3;
const RADIUS = 0.3;
const H = 2.7;
const START = new THREE.Vector3(-13, 0, 9.6);
const SIGHT = 7.5; // flashlight reach
const CONE = THREE.MathUtils.degToRad(24); // half angle
const CATCH_TIME = 0.55; // seconds in the beam before he's sure

export function createGarage(layer: HTMLElement, cb: GarageCallbacks, initial: GameState): Gym {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#07080a');
  scene.fog = new THREE.Fog('#0b0b0c', 9, 30);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 60);
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  // ---------- world ----------
  const colliders: Box[] = [];
  const blockers: Box[] = []; // things that block the flashlight (pillars, cars, booth)
  const solid = (b: Baker, size: [number, number, number], pos: [number, number, number], color: THREE.ColorRepresentation, blocksSight = true, rot?: [number, number, number]) => {
    b.box(size, pos, color, rot);
    const box = { minX: pos[0] - size[0] / 2, maxX: pos[0] + size[0] / 2, minZ: pos[2] - size[2] / 2, maxZ: pos[2] + size[2] / 2 };
    colliders.push(box);
    if (blocksSight) blockers.push(box);
  };
  const B = new Baker();
  const CONCRETE = '#3a3a37';
  B.box([32, 0.1, 26], [0, -0.05, 0], '#2a2a28'); // floor
  B.box([32, 0.3, 26], [0, H + 0.15, 0], '#262624'); // ceiling slab
  for (let x = -15; x <= 15; x += 3) B.box([0.35, 0.4, 26], [x, H - 0.2, 0], '#2f2f2c'); // beams
  // outer walls (open-air gaps along the left side: low parapet + night outside)
  solid(B, [32, H, 0.4], [0, H / 2, -13], CONCRETE);
  solid(B, [32, H, 0.4], [0, H / 2, 13], CONCRETE);
  solid(B, [0.4, 1.0, 26], [-16, 0.5, 0], CONCRETE, false);
  B.box([0.4, 0.5, 26], [-16, H - 0.25, 0], CONCRETE);
  solid(B, [0.4, H, 26], [16, H / 2, 0], CONCRETE);
  // stairwell box (start/exit) in the front-left corner
  solid(B, [0.3, H, 3.2], [-11.2, H / 2, 11.4], '#454540');
  B.box([3.2, 2.1, 0.1], [-13.4, 1.05, 12.75], '#5a4a32'); // stair door
  // parking lines + pillars
  for (let x = -14; x <= 14; x += 2.6) {
    B.box([0.08, 0.02, 4.4], [x, 0.01, -8.6], '#8d8668');
    B.box([0.08, 0.02, 4.4], [x, 0.01, 8.0], '#8d8668');
  }
  B.box([28, 0.02, 0.12], [0, 0.011, 0], '#7d7556'); // aisle center line
  const PILLAR = '#4a4944';
  const pillars: [number, number][] = [];
  for (const x of [-9, -3, 3, 9]) for (const z of [-5, 5]) pillars.push([x, z]);
  for (const [x, z] of pillars) {
    solid(B, [0.7, H, 0.7], [x, H / 2, z], PILLAR);
    B.box([0.72, 0.4, 0.72], [x, 0.2, z], '#6b5f2d'); // yellow-ish base stripe
  }
  // parked cars (low poly): body + cabin + wheels
  const car = (x: number, z: number, color: string, facing = 0) => {
    solid(B, [1.8, 0.7, 4.0], [x, 0.5, z], color, true, [0, facing, 0]);
    B.box([1.6, 0.5, 2.0], [x, 1.1, z + (facing ? -0.2 : 0.2)], color, [0, facing, 0]);
    B.box([1.62, 0.36, 0.05], [x, 1.12, z + (facing ? 0.85 : -0.85)], '#28323c', [0, facing, 0]);
    for (const dx of [-0.85, 0.85]) for (const dz of [-1.3, 1.3]) B.cyl(0.32, 0.32, 0.22, [x + dx, 0.32, z + dz], '#101010', 8, [0, 0, Math.PI / 2]);
  };
  car(-12.7, -8.6, '#4a3d3a');
  car(-7.5, -8.6, '#3a4250');
  car(-2.3, -8.6, '#5e5a4c'); // attendant's hatchback (note under the wiper)
  car(5.5, -8.6, '#2f3a33');
  car(-7.5, 8.0, '#45403a', Math.PI);
  car(0.3, 8.0, '#33383f', Math.PI);
  car(5.5, 8.0, '#5a4038', Math.PI);
  // pay booth (front-right of the aisle)
  solid(B, [2.0, 1.1, 1.6], [12.5, 0.55, 7.6], '#5a564a');
  B.box([2.0, 0.08, 1.6], [12.5, 2.3, 7.6], '#4a463c');
  for (const [dx, dz] of [[-0.95, -0.75], [0.95, -0.75], [-0.95, 0.75], [0.95, 0.75]]) B.box([0.08, 1.2, 0.08], [12.5 + dx, 1.7, 7.6 + dz], '#4a463c');
  // staff cage (back-right corner): chain-link walls, keypad by the door
  const CAGE = '#55564f';
  solid(B, [0.1, 2.4, 5], [10, 1.2, -10.5], CAGE, false); // left side (see-through)
  B.box([2.2, 2.4, 0.1], [11.1, 1.2, -8], CAGE); // front wall left of the door (not solid: door gap logic below)
  colliders.push({ minX: 10, maxX: 12.2, minZ: -8.05, maxZ: -7.95 });
  B.box([1.8, 2.4, 0.1], [15.1, 1.2, -8], CAGE);
  colliders.push({ minX: 14.2, maxX: 16, minZ: -8.05, maxZ: -7.95 });
  // cage contents
  B.box([1.2, 1.6, 0.6], [14.5, 0.8, -12], '#3b3f46');
  B.box([0.8, 0.5, 0.8], [11.5, 0.25, -11.8], '#6b5636');
  B.box([0.8, 0.5, 0.8], [11.5, 0.75, -11.8], '#6b5636');
  // outside: dim city through the open left side
  for (let i = 0; i < 8; i++) B.box([2.5, 3 + (i * 5) % 7, 3], [-24, 1 + (i % 3), -12 + i * 3.4], '#0d0f14');
  const world = B.mesh();
  scene.add(world);

  // chain-link texture over the cage front + side (reads as mesh, not a wall)
  const fenceTex = canvasTexture(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(160,160,150,0.9)';
    ctx.lineWidth = 2;
    for (let i = -64; i < 128; i += 16) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 64, 64); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i + 64, 0); ctx.lineTo(i, 64); ctx.stroke();
    }
  });
  fenceTex.wrapS = fenceTex.wrapT = THREE.RepeatWrapping;
  const fenceMat = new THREE.MeshLambertMaterial({ map: fenceTex, transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 });
  // the door: a fence panel that swings open once the code is right
  const doorPivot = new THREE.Group();
  doorPivot.position.set(12.2, 0, -8);
  const doorTex = fenceTex.clone();
  doorTex.repeat.set(2, 2.4);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.4), new THREE.MeshLambertMaterial({ map: doorTex, transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 }));
  door.position.set(1, 1.2, 0);
  doorPivot.add(door);
  scene.add(doorPivot);
  const doorBox: Box = { minX: 12.2, maxX: 14.2, minZ: -8.05, maxZ: -7.95 };
  colliders.push(doorBox);
  const sideFence = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.4), fenceMat);
  sideFence.position.set(9.94, 1.2, -10.5);
  sideFence.rotation.y = Math.PI / 2;
  (sideFence.material as THREE.MeshLambertMaterial).map!.repeat.set(5, 2.4);
  scene.add(sideFence);

  // keypad
  const keypadTex = canvasTexture(64, 96, (ctx, w, h) => {
    ctx.fillStyle = '#1c1d1f';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2f4a2f';
    ctx.fillRect(8, 8, w - 16, 16);
    ctx.fillStyle = '#9a978a';
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) ctx.fillRect(10 + c * 16, 32 + r * 15, 11, 10);
  });
  const keypad = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.24), new THREE.MeshBasicMaterial({ map: keypadTex }));
  keypad.position.set(11.9, 1.35, -7.93);
  scene.add(keypad);
  const keyLed = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 4), new THREE.MeshBasicMaterial({ color: '#b03a2e' }));
  keyLed.position.set(11.9, 1.5, -7.92);
  scene.add(keyLed);

  // signs: level marker + exit
  const levelTex = canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c9a227';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#16140f';
    ctx.font = 'bold 92px "VT323", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LEVEL 3', w / 2, h / 2 + 4);
  });
  for (const [x, z, ry] of [[-3, 5.36, 0], [9, -5.36, Math.PI]] as const) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.33), new THREE.MeshBasicMaterial({ map: levelTex }));
    m.position.set(x, 1.9, z);
    m.rotation.y = ry;
    scene.add(m);
  }
  const exitTex = canvasTexture(128, 48, (ctx, w, h) => {
    ctx.fillStyle = '#1f4d2e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#cfe8c0';
    ctx.font = 'bold 34px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('STAIRS', w / 2, h / 2 + 2);
  });
  const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.22), new THREE.MeshBasicMaterial({ map: exitTex }));
  exitSign.position.set(-13.4, 2.35, 12.68);
  exitSign.rotation.y = Math.PI;
  scene.add(exitSign);
  const cageTex = canvasTexture(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#7a2e26';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e8e2d0';
    ctx.font = 'bold 30px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('STAFF CAGE', w / 2, h / 2 + 2);
  });
  const cageSign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.25), new THREE.MeshBasicMaterial({ map: cageTex }));
  cageSign.position.set(11.1, 2.15, -7.93);
  scene.add(cageSign);

  // ---------- notes ----------
  const noteSpots: Record<GarageNote['id'], { pos: [number, number, number]; ry: number; rx?: number; color: string }> = {
    pillar: { pos: [3, 1.45, 5.36], ry: 0, color: '#e3cf5a' }, // south face of pillar (3,5)... faces +z
    windshield: { pos: [-2.3, 1.12, -7.37], ry: 0, rx: -0.15, color: '#e8e2d0' }, // on the hatchback's rear window, facing the aisle
    booth: { pos: [12.5, 1.6, 8.42], ry: 0, color: '#b6d4e3' }, // booth window, facing the aisle... placed on the +z face
  };
  noteSpots.pillar.pos = [3, 1.45, -5.36]; // face toward the cage side so you find it on the way
  noteSpots.pillar.ry = Math.PI;
  noteSpots.booth.pos = [12.5, 1.55, 6.78];
  noteSpots.booth.ry = Math.PI;
  const noteMeshes = new Map<string, THREE.Mesh>();
  const noteTextures: THREE.Texture[] = [];
  for (const n of GARAGE_NOTES) {
    const spot = noteSpots[n.id];
    const tex = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.fillStyle = spot.color;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#2a2a2a';
      for (let i = 0; i < 6; i++) ctx.fillRect(12, 18 + i * 17, 60 + ((i * 37) % 44), 3);
    });
    noteTextures.push(tex);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
    m.position.set(...spot.pos);
    m.rotation.set(spot.rx ?? 0, spot.ry, 0, 'YXZ');
    m.userData.note = n.id;
    scene.add(m);
    noteMeshes.set(n.id, m);
  }
  const notesRead = new Set<string>(GARAGE_NOTES.filter((n) => initial.terminal.some((l) => l.text.includes(n.where))).map((n) => n.id));

  // ---------- guard + flashlight ----------
  const personMat = (c: string) => new THREE.MeshLambertMaterial({ color: c });
  const guard = new THREE.Group();
  const gBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.8, 3, 8), personMat('#2c3442'));
  gBody.position.y = 0.98;
  const gHead = new THREE.Group();
  gHead.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), personMat('#b38f72')));
  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.36), personMat('#1a1f29'));
  capBrim.position.set(0, 0.1, 0.05);
  gHead.add(capBrim);
  gHead.position.y = 1.64;
  const gLegs = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.62, 0.22), personMat('#1d2129'));
  gLegs.position.y = 0.31;
  const torch = new THREE.Group(); // aims where he looks
  torch.position.set(0.22, 1.3, 0.2);
  const spot = new THREE.SpotLight('#fff1c8', 28, SIGHT + 1.5, CONE, 0.35, 1.2);
  spot.position.set(0, 0, 0);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, -0.35, 4);
  torch.add(spot, spotTarget);
  spot.target = spotTarget;
  const beamGeo = new THREE.ConeGeometry(Math.tan(CONE) * SIGHT, SIGHT, 20, 1, true);
  beamGeo.translate(0, -SIGHT / 2, 0);
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({ color: '#fff1c8', transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.rotation.x = -0.05;
  torch.add(beam);
  guard.add(gBody, gHead, gLegs, torch);
  scene.add(guard);
  // patrol loop around the central aisle, with pauses where he sweeps the light
  const route: { x: number; z: number; wait: number }[] = [
    { x: -10, z: 2.4, wait: 1.6 },
    { x: 7, z: 2.4, wait: 1.2 },
    { x: 7, z: -2.6, wait: 2.2 }, // looks toward the cage
    { x: -10, z: -2.6, wait: 1.4 },
  ];
  let leg = 0;
  let waitLeft = 0;
  let gYaw = 0;
  let sweep = 0;
  guard.position.set(route[0].x, 0, route[0].z);
  const GUARD_SPEED = 1.35;

  // ---------- lights ----------
  scene.add(new THREE.HemisphereLight('#6a6c78', '#1c1810', 1.3));
  const sodium: [number, number][] = [[-12, 8], [-4, 8], [4, 8], [12, 8], [-12, -0.5], [-3, -0.5], [6, -0.5], [-8, -9], [0, -9], [12, -9]];
  for (const [x, z] of sodium) {
    const l = new THREE.PointLight('#e09a4a', 16, 11, 1.2);
    l.position.set(x, H - 0.4, z);
    scene.add(l);
  }
  const fixtures = new Baker();
  for (const [x, z] of sodium) fixtures.box([0.9, 0.08, 0.25], [x, H - 0.1, z], '#e0b070');
  scene.add(fixtures.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })));
  const cageLight = new THREE.PointLight('#8aa6c8', 2.2, 5, 1.6);
  cageLight.position.set(12.5, 2.2, -10);
  scene.add(cageLight);

  // ---------- HUD ----------
  const hud = document.createElement('div');
  hud.className = 'gym-hud garage-hud';
  hud.innerHTML = `
    <div class="gym-objective"><span class="gym-label">ON SITE // HALFMOON PARKING L3</span><span class="gym-goal"></span><span class="garage-notes"></span></div>
    <div class="gym-sus"><span class="gym-label">SUSPICION</span><div class="gym-sus-bar"><div class="gym-sus-fill"></div></div><span class="gym-staff"></span></div>
    <div class="garage-alert" hidden></div>
    <div class="gym-cross"></div>
    <div class="gym-prompt" hidden></div>
    <div class="garage-note-card" hidden><span class="gym-label"></span><p></p><small>[E] or click to put it back</small></div>
    <div class="garage-keypad" hidden>
      <div class="kp-head">STAFF CAGE</div>
      <div class="kp-display">____</div>
      <div class="kp-keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-k="${n}">${n}</button>`).join('')}<button data-k="C">C</button><button data-k="0">0</button><button data-k="OK">OK</button></div>
      <small>type digits · enter · esc to step away</small>
    </div>
    <div class="gym-help">WASD move · shift sneak · mouse look (click to lock) · E interact</div>
    <div class="gym-fade"></div>`;
  layer.append(hud);
  const goalEl = hud.querySelector<HTMLElement>('.gym-goal')!;
  const notesEl = hud.querySelector<HTMLElement>('.garage-notes')!;
  const susFill = hud.querySelector<HTMLElement>('.gym-sus-fill')!;
  const guardEl = hud.querySelector<HTMLElement>('.gym-staff')!;
  const promptEl = hud.querySelector<HTMLElement>('.gym-prompt')!;
  const alertEl = hud.querySelector<HTMLElement>('.garage-alert')!;
  const cardEl = hud.querySelector<HTMLElement>('.garage-note-card')!;
  const kpEl = hud.querySelector<HTMLElement>('.garage-keypad')!;
  const kpDisplay = hud.querySelector<HTMLElement>('.kp-display')!;
  const fadeEl = hud.querySelector<HTMLElement>('.gym-fade')!;
  requestAnimationFrame(() => fadeEl.classList.add('out'));

  // ---------- player ----------
  const player = START.clone();
  let yaw = Math.PI * 0.75; // facing into the garage
  let pitch = 0.0;
  const keys = new Set<string>();
  let ending = false;
  let t = 0;
  let suspicion = initial.trace;
  let opened = !!initial.flags.garageOpen;
  let doorAngle = opened ? -1.7 : 0;
  let inBeam = 0;
  let caughtCooldown = 0;
  let card: string | null = null;
  let entry = '';
  let kpOpen = false;
  const ray = new THREE.Raycaster();

  const canvasEl = () => layer.querySelector('canvas');
  const lockPointer = () => {
    const c = canvasEl();
    if (c && !document.pointerLockElement) c.requestPointerLock?.()?.catch?.(() => {});
  };
  function kpPress(k: string) {
    if (!kpOpen || opened) return;
    kpEl.classList.remove("kp-err");
    if (k === 'C') entry = '';
    else if (k === 'OK') {
      const code = entry;
      entry = '';
      kpDisplay.textContent = '____';
      if (code.length === 4) cb.code(code); // a wrong code flashes ERR via state()
      return;
    } else if (/^\d$/.test(k) && entry.length < 4) entry += k;
    kpDisplay.textContent = entry.padEnd(4, '_');
  }
  function closeKeypad() {
    kpOpen = false;
    kpEl.hidden = true;
  }
  kpEl.addEventListener('click', (e) => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k;
    if (k) kpPress(k);
  });
  const onKey = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (kpOpen && e.type === 'keydown') {
      if (/^\d$/.test(e.key)) kpPress(e.key);
      else if (k === 'backspace') { entry = entry.slice(0, -1); kpDisplay.textContent = entry.padEnd(4, '_'); }
      else if (k === 'enter') kpPress('OK');
      else if (k === 'escape' || k === 'e') closeKeypad();
      e.preventDefault();
      return;
    }
    if (e.type === 'keydown') {
      keys.add(k);
      if (k === 'e' && !e.repeat) interact();
    } else keys.delete(k);
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  };
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const onMove = (e: MouseEvent) => {
    let dx = 0;
    let dy = 0;
    if (document.pointerLockElement) { dx = e.movementX; dy = e.movementY; }
    else if (dragging) { dx = e.clientX - lastX; dy = e.clientY - lastY; }
    lastX = e.clientX;
    lastY = e.clientY;
    if (kpOpen) return;
    yaw -= dx * 0.0025;
    pitch = Math.max(-1.2, Math.min(1.2, pitch - dy * 0.0025));
  };
  const onDown = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('.garage-keypad')) return;
    if (card) { card = null; cardEl.hidden = true; return; }
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    if (!kpOpen) lockPointer();
  };
  const onUp = () => { dragging = false; };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('mousemove', onMove);
  layer.addEventListener('mousedown', onDown);
  window.addEventListener('mouseup', onUp);

  function lookingAt(obj: THREE.Object3D, maxDist: number): boolean {
    ray.setFromCamera(new THREE.Vector2(0, 0), camera);
    ray.far = maxDist;
    return ray.intersectObject(obj, false).length > 0;
  }
  const dist2 = (x: number, z: number) => Math.hypot(player.x - x, player.z - z);
  const nearExit = () => dist2(-13.4, 12.2) < 2.0;
  const nearKeypad = () => dist2(11.9, -7.6) < 1.6;
  const noteInView = (): string | null => {
    for (const [id, m] of noteMeshes) if (!notesRead.has(id) && dist2(m.position.x, m.position.z) < 2.2 && lookingAt(m, 2.6)) return id;
    for (const [id, m] of noteMeshes) if (notesRead.has(id) && dist2(m.position.x, m.position.z) < 2.2 && lookingAt(m, 2.6)) return id;
    return null;
  };

  function showCard(id: string) {
    const n = GARAGE_NOTES.find((x) => x.id === id)!;
    card = id;
    cardEl.hidden = false;
    cardEl.querySelector('.gym-label')!.textContent = n.where.toUpperCase();
    cardEl.querySelector('p')!.textContent = n.text;
  }
  function interact() {
    if (ending) return;
    if (card) { card = null; cardEl.hidden = true; return; }
    const id = noteInView();
    if (id) {
      if (!notesRead.has(id)) { notesRead.add(id); cb.note(id); }
      showCard(id);
      return;
    }
    if (!opened && nearKeypad()) {
      kpOpen = true;
      entry = '';
      kpDisplay.textContent = '____';
      kpEl.hidden = false;
      if (document.pointerLockElement) document.exitPointerLock();
      return;
    }
    if (nearExit()) end();
  }
  let flashTimer = 0;
  function flash(text: string) {
    promptEl.hidden = false;
    promptEl.textContent = text;
    promptEl.classList.add('flash');
    flashTimer = 2.2;
  }
  function end() {
    if (ending) return;
    ending = true;
    closeKeypad();
    if (document.pointerLockElement) document.exitPointerLock();
    fadeEl.classList.remove('out');
    setTimeout(() => cb.leave(), 900);
  }

  function collide(nx: number, nz: number): boolean {
    for (const b of colliders) {
      if (b === doorBox && opened) continue;
      if (nx > b.minX - RADIUS && nx < b.maxX + RADIUS && nz > b.minZ - RADIUS && nz < b.maxZ + RADIUS) return true;
    }
    return nx < -15.6 || nx > 15.6 || nz < -12.6 || nz > 12.5;
  }
  /** 2D segment vs box (slab test): does a pillar/car hide the player from the guard? */
  function blocked(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax;
    const dz = bz - az;
    for (const b of blockers) {
      let t0 = 0;
      let t1 = 1;
      let hit = true;
      for (const [p, d, lo, hi] of [[ax, dx, b.minX, b.maxX], [az, dz, b.minZ, b.maxZ]] as const) {
        if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) { hit = false; break; } continue; }
        let ta = (lo - p) / d;
        let tb = (hi - p) / d;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1) { hit = false; break; }
      }
      if (hit && t1 > 0 && t0 < 1) return true;
    }
    return false;
  }

  function updateGuard(dt: number) {
    const target = route[(leg + 1) % route.length];
    let lookYaw = gYaw;
    if (waitLeft > 0) {
      waitLeft -= dt;
      sweep += dt;
      lookYaw = gYaw + Math.sin(sweep * 1.6) * 0.9; // sweeps the light around
    } else {
      const dx = target.x - guard.position.x;
      const dz = target.z - guard.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) {
        leg = (leg + 1) % route.length;
        waitLeft = target.wait;
        sweep = 0;
      } else {
        const want = Math.atan2(dx, dz);
        let diff = want - gYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        gYaw += diff * Math.min(1, dt * 5);
        const step = Math.min(d, GUARD_SPEED * dt);
        guard.position.x += (dx / d) * step;
        guard.position.z += (dz / d) * step;
        lookYaw = gYaw + (reduced ? 0 : Math.sin(t * 1.3) * 0.25);
      }
    }
    guard.rotation.y = gYaw;
    torch.rotation.y = lookYaw - gYaw;
    gHead.rotation.y = lookYaw - gYaw;
    return lookYaw;
  }

  function update(dt: number) {
    t += dt;
    if (!ending && !kpOpen && !card) {
      const f = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
      const s = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      if (f || s) {
        const len = Math.hypot(f, s);
        const sp = keys.has('shift') ? CROUCH_SPEED : SPEED;
        const sx = Math.sin(yaw);
        const cz = Math.cos(yaw);
        const dx = ((-sx * f + cz * s) / len) * sp * dt;
        const dz = ((-cz * f - sx * s) / len) * sp * dt;
        if (!collide(player.x + dx, player.z)) player.x += dx;
        if (!collide(player.x, player.z + dz)) player.z += dz;
      }
    }
    const sneaking = keys.has('shift');
    const moving = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].some((k) => keys.has(k));
    const bob = reduced ? 0 : Math.sin(t * (sneaking ? 5 : 9)) * 0.015 * (moving ? 1 : 0);
    camera.position.set(player.x, (sneaking ? EYE - 0.45 : EYE) + bob, player.z);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');

    const lookYaw = updateGuard(dt);
    // flashlight detection: in range, inside the cone, nothing in between
    const gx = guard.position.x;
    const gz = guard.position.z;
    const d = Math.hypot(player.x - gx, player.z - gz);
    let ang = Math.atan2(player.x - gx, player.z - gz) - lookYaw;
    while (ang > Math.PI) ang -= Math.PI * 2;
    while (ang < -Math.PI) ang += Math.PI * 2;
    const reach = sneaking ? SIGHT * 0.75 : SIGHT; // crouched behind the cars you're harder to light up
    const lit = !ending && d < reach && Math.abs(ang) < CONE && !blocked(gx, gz, player.x, player.z);
    const heard = !ending && !sneaking && moving && d < 2.2; // footsteps right behind him
    caughtCooldown = Math.max(0, caughtCooldown - dt);
    if ((lit || heard) && caughtCooldown <= 0) inBeam += dt;
    else inBeam = Math.max(0, inBeam - dt * 0.8);
    if (inBeam >= CATCH_TIME) {
      inBeam = 0;
      caughtCooldown = 3;
      cb.spotted();
      alertEl.hidden = false;
      alertEl.textContent = '"HEY! WHO\'S THERE?"';
      fadeEl.classList.remove('out');
      // you bolt back to the stairwell; he shrugs and goes back to his loop
      setTimeout(() => {
        if (ending) return;
        player.copy(START);
        yaw = Math.PI * 0.75;
        closeKeypad();
        fadeEl.classList.add('out');
        alertEl.hidden = true;
      }, 650);
    }
    beamMat.opacity = 0.06 + (inBeam > 0 ? 0.08 : 0);

    // HUD
    susFill.style.width = `${suspicion}%`;
    susFill.classList.toggle('hot', suspicion > 65);
    guardEl.textContent = inBeam > 0 ? 'IN THE LIGHT' : waitLeft > 0 ? 'GUARD: SWEEPING' : 'GUARD: PATROLLING';
    guardEl.classList.toggle('hot', inBeam > 0);
    goalEl.textContent = opened ? 'cage open. get back to the stairwell (E at the door).' : notesRead.size < 3 ? 'find the notes about the cage code. stay out of the flashlight.' : 'you have all three notes. work out the code, then the keypad by the cage.';
    notesEl.textContent = `notes ${notesRead.size}/3 · terminal: \`notes\``;
    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0) promptEl.classList.remove('flash');
    } else if (!ending) {
      let p = '';
      const nid = card ? null : noteInView();
      if (kpOpen || card) p = '';
      else if (nid) p = notesRead.has(nid) ? '[E] read the note again' : '[E] read the note';
      else if (!opened && nearKeypad()) p = '[E] use the keypad';
      else if (nearExit()) p = opened ? '[E] take the stairs out' : '[E] leave (come back later)';
      promptEl.hidden = !p;
      promptEl.textContent = p;
    }
    // door swing + keypad LED
    if (opened && doorAngle > -1.7) doorAngle = Math.max(-1.7, doorAngle - dt * 1.4);
    doorPivot.rotation.y = -doorAngle;
    (keyLed.material as THREE.MeshBasicMaterial).color.set(opened ? '#4fb35a' : Math.floor(t * 2) % 2 ? '#b03a2e' : '#5a1d17');
  }

  let savedRatio = 0;
  let rendererRef: THREE.WebGLRenderer | null = null;
  return {
    debugPose(x, z, y, p) {
      player.set(x, 0, z);
      yaw = y;
      pitch = p;
    },
    debugGuard: () => ({ x: guard.position.x, z: guard.position.z, yaw: torch.rotation.y + gYaw }),
    update,
    render(renderer) {
      // chunky retro pixels while on site
      if (!rendererRef) {
        rendererRef = renderer;
        savedRatio = renderer.getPixelRatio();
        renderer.setPixelRatio(0.55);
        renderer.setSize(window.innerWidth, window.innerHeight, false);
      }
      renderer.render(scene, camera);
    },
    resize(w, h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    state(s) {
      suspicion = s.trace;
      if (s.flags.garageOpen && !opened) {
        opened = true;
        closeKeypad();
        flash('GREEN LIGHT // cage open');
      } else if (kpOpen && !opened) {
        const last = s.terminal.at(-1)?.text ?? '';
        if (last.includes('BEEP BEEP')) { kpDisplay.textContent = 'ERR '; kpEl.classList.remove('kp-err'); void kpEl.offsetWidth; kpEl.classList.add('kp-err'); }
      }
      if ((s.jobPhase === 'burned' || s.jobPhase === 'paid') && !ending) end();
    },
    dispose() {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('mousemove', onMove);
      layer.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      if (document.pointerLockElement) document.exitPointerLock();
      if (rendererRef) {
        rendererRef.setPixelRatio(savedRatio);
        rendererRef.setSize(window.innerWidth, window.innerHeight, false);
      }
      hud.remove();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      for (const tx of [fenceTex, doorTex, keypadTex, levelTex, exitTex, cageTex, ...noteTextures]) tx.dispose();
    },
  };
}
