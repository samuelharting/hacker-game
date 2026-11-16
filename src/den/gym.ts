// On-site segment: a short first-person walk through the fictional Neon Gym.
// Find the sticky note on the front desk monitor without getting noticed,
// then walk back to the car.
import * as THREE from 'three';
import type { GameState } from '../contract';
import { Baker, canvasTexture } from '../three/build';
import { appSettings } from '../ui/settings';

export interface GymCallbacks {
  foundNote(): void;
  busted(): void;
  leave(): void;
}

export interface Gym {
  update(dt: number): void;
  render(renderer: THREE.WebGLRenderer): void;
  resize(w: number, h: number): void;
  state(s: GameState): void;
  dispose(): void;
  /** dev/test only */
  debugPose(x: number, z: number, yaw: number, pitch: number): void;
  debugGuard?(): { x: number; z: number; yaw: number };
}

interface Box { minX: number; maxX: number; minZ: number; maxZ: number }

const EYE = 1.62;
const SPEED = 2.7;
const RADIUS = 0.3;

export function createGym(layer: HTMLElement, cb: GymCallbacks, initial: GameState): Gym {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#090c13');
  scene.fog = new THREE.Fog('#090c13', 12, 34);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 80);
  const reduced = appSettings().get().reducedMotion; // settings (defaults to the OS preference)

  // ---------- world ----------
  const colliders: Box[] = [];
  const solid = (b: Baker, size: [number, number, number], pos: [number, number, number], color: THREE.ColorRepresentation, collide = true) => {
    b.box(size, pos, color);
    if (collide) colliders.push({ minX: pos[0] - size[0] / 2, maxX: pos[0] + size[0] / 2, minZ: pos[2] - size[2] / 2, maxZ: pos[2] + size[2] / 2 });
  };
  const B = new Baker();
  // ground: asphalt outside, floor inside
  B.box([40, 0.1, 22], [0, -0.05, 15], '#15171b');
  B.box([14, 0.1, 16], [0, -0.04, -2], '#2a2c30');
  // rubber floor area for cardio
  B.box([12, 0.02, 6], [0, 0.02, -5], '#1d1f24');
  // parking lines
  for (let i = -3; i <= 4; i++) B.box([0.08, 0.02, 4], [i * 2.6 - 1.3, 0.01, 11], '#8f8a74');
  // building walls (h 3.4), entrance gap x -1..1 at z=6
  const WALL = '#4b4f58';
  const H = 3.4;
  solid(B, [6, H, 0.3], [-4, H / 2, 6], WALL);
  solid(B, [6, H, 0.3], [4, H / 2, 6], WALL);
  B.box([2, 0.8, 0.3], [0, H - 0.4, 6], WALL);
  solid(B, [14.3, H, 0.3], [0, H / 2, -10], WALL);
  solid(B, [0.3, H, 16], [-7, H / 2, -2], WALL);
  solid(B, [0.3, H, 16], [7, H / 2, -2], WALL);
  // facade trim + ceiling
  B.box([14.3, 0.2, 16.3], [0, H, -2], '#22252b');
  B.box([14.6, 0.5, 0.5], [0, H + 0.1, 6.1], '#2c2f36');
  // door frames (glass doors stand open)
  B.box([0.08, 2.6, 0.12], [-1, 1.3, 6], '#7e8590');
  B.box([0.08, 2.6, 0.12], [1, 1.3, 6], '#7e8590');
  // front desk: counter along x -4.5..-1 at z 2.5, return at x -1
  const DESK = '#5b4e43';
  solid(B, [3.5, 1.1, 0.6], [-2.75, 0.55, 2.6], DESK);
  B.box([3.7, 0.06, 0.8], [-2.75, 1.13, 2.6], '#8a7f70');
  solid(B, [0.6, 1.1, 1.6], [-0.7, 0.55, 1.6], DESK);
  B.box([0.8, 0.06, 1.8], [-0.7, 1.13, 1.6], '#8a7f70');
  // staff side back counter
  solid(B, [5.5, 0.9, 0.6], [-4, 0.45, -0.2], '#3e3832');
  // front desk monitor (faces staff, -z), keyboard
  B.box([0.55, 0.36, 0.05], [-2.2, 1.45, 2.42], '#1e2024', [0, 0.35, 0]);
  B.box([0.1, 0.2, 0.1], [-2.2, 1.24, 2.46], '#1e2024');
  B.box([0.45, 0.03, 0.16], [-2.2, 1.17, 2.2], '#2b2d33');
  // smoothie fridge + plants in lobby
  solid(B, [0.9, 1.9, 0.7], [-6.3, 0.95, 4.2], '#c9c5b5');
  B.box([0.8, 1.2, 0.02], [-6.3, 1.2, 4.56], '#3d5a70');
  solid(B, [0.6, 0.6, 0.6], [5.8, 0.3, 5.0], '#4a3a2c');
  B.cyl(0.05, 0.4, 1.1, [5.8, 1.15, 5.0], '#3f5a3a', 6);
  // bench in lobby
  solid(B, [2.2, 0.45, 0.5], [3.5, 0.22, 3.6], '#3a4256');
  // cardio: treadmills in two rows
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 4; i++) {
      const x = -4.5 + i * 2.6;
      const z = -3.6 - r * 2.8;
      solid(B, [0.85, 0.22, 1.9], [x, 0.11, z], '#202227');
      B.box([0.75, 0.04, 1.6], [x, 0.23, z + 0.05], '#111215');
      B.box([0.06, 1.2, 0.06], [x - 0.36, 0.7, z - 0.85], '#5c6068');
      B.box([0.06, 1.2, 0.06], [x + 0.36, 0.7, z - 0.85], '#5c6068');
      B.box([0.8, 0.28, 0.12], [x, 1.32, z - 0.88], '#2e3138');
    }
  // weights rack right side
  for (let i = 0; i < 3; i++) {
    solid(B, [0.5, 1.4, 1.6], [6.3, 0.7, -1.5 - i * 2.2], '#24262c');
    for (let k = 0; k < 4; k++) B.cyl(0.18, 0.18, 0.08, [6.0, 0.35 + k * 0.32, -1.5 - i * 2.2], '#55585f', 10, [0, 0, Math.PI / 2]);
  }
  // back office: wall segment with doorway at x -6.9..-5.4 , z -7.6
  solid(B, [5.0, H, 0.2], [-1.0, H / 2, -7.6], '#34373e');
  B.box([1.5, 0.8, 0.2], [-6.15, H - 0.4, -7.6], '#34373e');
  solid(B, [0.2, H, 2.4], [1.5, H / 2, -8.8], '#34373e');
  // office desk + filing cabinet inside the back office
  solid(B, [1.6, 0.75, 0.7], [-3.5, 0.37, -9.4], '#4c4035');
  solid(B, [0.5, 1.3, 0.6], [-1.2, 0.65, -9.5], '#59606a');
  // ceiling light fixtures
  for (const [x, z] of [[-3, 3], [3, 3], [-3, -4], [3, -4], [0, -1]]) B.box([1.4, 0.06, 0.3], [x, H - 0.05, z], '#d8d4c4');
  // parking lot: car + lamp post
  const CAR = '#30353f';
  solid(B, [1.9, 0.7, 4.2], [3.6, 0.55, 10.5], CAR);
  B.box([1.7, 0.55, 2.2], [3.6, 1.15, 10.7], '#262a32');
  B.box([1.72, 0.45, 0.05], [3.6, 1.18, 9.58], '#4d6178', [0.5, 0, 0]);
  for (const [dx, dz] of [[-0.9, -1.4], [0.9, -1.4], [-0.9, 1.4], [0.9, 1.4]]) B.cyl(0.33, 0.33, 0.25, [3.6 + dx, 0.33, 10.5 + dz], '#0d0e10', 10, [0, 0, Math.PI / 2]);
  B.box([0.4, 0.12, 0.05], [3.1, 0.65, 8.38], '#c9a227');
  B.box([0.4, 0.12, 0.05], [4.1, 0.65, 8.38], '#c9a227');
  solid(B, [0.15, 5, 0.15], [-5, 2.5, 9], '#3c3f45');
  B.box([1.0, 0.12, 0.3], [-4.6, 5, 9], '#3c3f45');
  // far buildings silhouette
  for (let i = 0; i < 9; i++) B.box([4, 4 + (i * 7) % 6, 3], [-18 + i * 4.5, 2.5, 26], '#0e1119');
  const world = B.mesh();
  scene.add(world);

  // sign over the entrance (muted, it's a gym sign not a rave)
  const signTex = canvasTexture(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#16131a';
    ctx.fillRect(0, 0, w, h);
    ctx.font = 'bold 82px "VT323", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#c47a8a';
    ctx.fillText('NEON GYM', w / 2, h / 2 + 4);
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, H + 0.75, 6.38);
  scene.add(sign);

  // lobby TVs (show the hacked message if the player already did it)
  let tvMsg: string | null = null;
  const tvCanvas = document.createElement('canvas');
  tvCanvas.width = 512;
  tvCanvas.height = 288;
  const tvTex = new THREE.CanvasTexture(tvCanvas);
  tvTex.colorSpace = THREE.SRGBColorSpace;
  const drawTv = (t: number) => {
    const ctx = tvCanvas.getContext('2d')!;
    const w = tvCanvas.width;
    const h = tvCanvas.height;
    if (tvMsg) {
      ctx.fillStyle = '#0a0d12';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#d8d4c4';
      ctx.font = 'bold 44px "VT323", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const words = tvMsg.split(' ');
      const lines: string[] = [];
      let line = '';
      for (const word of words) {
        if (ctx.measureText(`${line} ${word}`).width > w - 40 && line) {
          lines.push(line);
          line = word;
        } else line = line ? `${line} ${word}` : word;
      }
      lines.push(line);
      lines.forEach((l, i) => ctx.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * 46));
    } else {
      const g = ctx.createLinearGradient(0, 0, w, h);
      const hue = (t * 12) % 360;
      g.addColorStop(0, `hsl(${hue},35%,30%)`);
      g.addColorStop(1, `hsl(${(hue + 60) % 360},35%,18%)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#e8e2d0';
      ctx.font = 'bold 40px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('NEW YEAR NEW YOU', w / 2, h / 2 - 10);
      ctx.font = '24px "IBM Plex Mono", monospace';
      ctx.fillText('20% OFF PERSONAL TRAINING', w / 2, h / 2 + 32);
    }
    tvTex.needsUpdate = true;
  };
  const tvMat = new THREE.MeshBasicMaterial({ map: tvTex });
  const tvFrames = new Baker();
  for (const z of [0.2, 3.0]) tvFrames.box([0.08, 0.95, 1.6], [6.82, 2.2, z], '#101114');
  scene.add(tvFrames.mesh());
  for (const z of [0.2, 3.0]) {
    const tv = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.85), tvMat);
    tv.position.set(6.77, 2.2, z);
    tv.rotation.y = -Math.PI / 2;
    scene.add(tv);
  }

  // staff only sign
  const staffTex = canvasTexture(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#7a2e26';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e8e2d0';
    ctx.font = 'bold 40px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('STAFF ONLY', w / 2, h / 2);
  });
  const staffSign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.34), new THREE.MeshBasicMaterial({ map: staffTex }));
  staffSign.position.set(-6.15, 2.4, -7.48);
  scene.add(staffSign);

  // the sticky note on the side of the front desk monitor (faces the counter end)
  const noteTex = canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#e3cf5a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2a2a2a';
    ctx.font = '18px "Comic Sans MS", cursive';
    ctx.fillText('signage', 10, 34);
    ctx.fillText('Pump1tUp!', 10, 64);
    ctx.font = '13px sans-serif';
    ctx.fillText('(tv box)', 10, 96);
  });
  const note = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ map: noteTex }));
  // the monitor is turned 0.35 rad toward the staff; the note sticks off its right edge, facing the counter end
  note.position.set(-1.925, 1.52, 2.33);
  note.rotation.y = Math.atan2(Math.cos(0.35), -Math.sin(0.35));
  scene.add(note);
  let noteFound = !!initial.flags.foundCreds;
  if (noteFound) note.visible = false;

  // ---------- people ----------
  const personMat = (c: string) => new THREE.MeshLambertMaterial({ color: c });
  const makePerson = (shirt: string, skin: string) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.75, 3, 8), personMat(shirt));
    body.position.y = 0.95;
    const head = new THREE.Group();
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), personMat(skin));
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.12), personMat('#111'));
    cap.position.set(0, 0, 0.14); // "eyes" bar shows which way the head faces
    head.add(skull, cap);
    head.position.y = 1.6;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.6, 0.2), personMat('#25272d'));
    legs.position.y = 0.3;
    g.add(body, head, legs);
    return { group: g, head };
  };
  const staff = makePerson('#7a2e26', '#c19a7b');
  staff.group.position.set(-2.4, 0, 1.4);
  scene.add(staff.group);
  colliders.push({ minX: -2.7, maxX: -2.1, minZ: 1.1, maxZ: 1.7 });
  const runners = [makePerson('#3d5a70', '#8d6a52'), makePerson('#59606a', '#d4b494')];
  const runnerSpots: [number, number][] = [[-1.9, -3.6], [3.3, -6.4]];
  runners.forEach((r, i) => {
    r.group.position.set(runnerSpots[i][0], 0.23, runnerSpots[i][1]);
    r.group.rotation.y = Math.PI; // facing the treadmill console (-z)
    scene.add(r.group);
  });

  // ---------- lights ----------
  scene.add(new THREE.HemisphereLight('#5b6c8c', '#141016', 0.55));
  for (const [x, z] of [[-3, 3], [3, -4], [0, -1]]) {
    const l = new THREE.PointLight('#e8e6dc', 9, 11, 1.6);
    l.position.set(x, H - 0.3, z);
    scene.add(l);
  }
  const lamp = new THREE.PointLight('#d69a4a', 14, 14, 1.4);
  lamp.position.set(-4.4, 4.8, 9);
  scene.add(lamp);
  const doorLight = new THREE.PointLight('#e0c48a', 8, 9, 1.5);
  doorLight.position.set(0, 3.2, 7.2);
  scene.add(doorLight);
  const office = new THREE.PointLight('#c9a227', 3, 5, 1.6);
  office.position.set(-3.5, 2.4, -9);
  scene.add(office);

  // ---------- HUD ----------
  const hud = document.createElement('div');
  hud.className = 'gym-hud';
  hud.innerHTML = `
    <div class="gym-objective"><span class="gym-label">ON SITE // NEON GYM</span><span class="gym-goal"></span></div>
    <div class="gym-sus"><span class="gym-label">SUSPICION</span><div class="gym-sus-bar"><div class="gym-sus-fill"></div></div><span class="gym-staff"></span></div>
    <div class="gym-cross"></div>
    <div class="gym-prompt" hidden></div>
    <div class="gym-help">WASD move · mouse look (click to lock) · E interact</div>
    <div class="gym-fade"></div>`;
  layer.append(hud);
  const goalEl = hud.querySelector<HTMLElement>('.gym-goal')!;
  const susFill = hud.querySelector<HTMLElement>('.gym-sus-fill')!;
  const staffEl = hud.querySelector<HTMLElement>('.gym-staff')!;
  const promptEl = hud.querySelector<HTMLElement>('.gym-prompt')!;
  const fadeEl = hud.querySelector<HTMLElement>('.gym-fade')!;
  requestAnimationFrame(() => fadeEl.classList.add('out'));

  // ---------- player ----------
  const player = new THREE.Vector3(0.6, 0, 9.4);
  let yaw = 0; // facing -z (the building)
  let pitch = 0.08;
  const keys = new Set<string>();
  let sus = 0;
  let staffTimer = 4;
  let staffWatching = false;
  let ending = false;
  let lingerNearDesk = 0;
  let t = 0;
  let tvClock = 0;
  const ray = new THREE.Raycaster();

  const canvasEl = () => layer.querySelector('canvas');
  const onKey = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (e.type === 'keydown') {
      keys.add(k);
      if (k === 'e') interact();
    } else keys.delete(k);
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  };
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const onMove = (e: MouseEvent) => {
    let dx = 0;
    let dy = 0;
    if (document.pointerLockElement) {
      dx = e.movementX;
      dy = e.movementY;
    } else if (dragging) {
      dx = e.clientX - lastX;
      dy = e.clientY - lastY;
    }
    lastX = e.clientX;
    lastY = e.clientY;
    const sens = 0.0025 * appSettings().get().sensitivity;
    yaw -= dx * sens;
    pitch = Math.max(-1.2, Math.min(1.2, pitch - dy * sens));
  };
  const onDown = (e: MouseEvent) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    const c = canvasEl();
    if (c && !document.pointerLockElement) c.requestPointerLock?.()?.catch?.(() => {});
  };
  const onUp = () => {
    dragging = false;
  };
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
  const nearCar = () => Math.hypot(player.x - 3.6, player.z - 10.5) < 3.0;
  const nearNote = () => Math.hypot(player.x - note.position.x, player.z - note.position.z) < 2.4;

  function interact() {
    if (ending) return;
    if (!noteFound && nearNote() && lookingAt(note, 3)) {
      noteFound = true;
      note.visible = false;
      if (staffWatching) sus = Math.min(100, sus + 45);
      cb.foundNote();
      flash('PHOTO TAKEN // signage : Pump1tUp!');
      return;
    }
    if (nearCar()) end(false);
  }
  let flashTimer = 0;
  function flash(text: string) {
    promptEl.hidden = false;
    promptEl.textContent = text;
    promptEl.classList.add('flash');
    flashTimer = 2.2;
  }
  function end(busted: boolean) {
    if (ending) return;
    ending = true;
    if (document.pointerLockElement) document.exitPointerLock();
    fadeEl.classList.remove('out');
    if (busted) {
      promptEl.hidden = false;
      promptEl.textContent = '"hey man, you a member?" ... time to go.';
    }
    setTimeout(() => {
      if (busted) cb.busted();
      cb.leave();
    }, 1100);
  }

  function collide(nx: number, nz: number): boolean {
    for (const b of colliders) if (nx > b.minX - RADIUS && nx < b.maxX + RADIUS && nz > b.minZ - RADIUS && nz < b.maxZ + RADIUS) return true;
    return nx < -20 || nx > 20 || nz < -12 || nz > 22;
  }

  function update(dt: number) {
    t += dt;
    // movement
    if (!ending) {
      const f = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
      const s = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      if (keys.has('arrowleft') && !document.pointerLockElement) yaw += dt * 0; // arrows strafe; mouse turns
      if (f || s) {
        const len = Math.hypot(f, s);
        const sx = Math.sin(yaw);
        const cz = Math.cos(yaw);
        const dx = ((-sx * f + cz * s) / len) * SPEED * dt;
        const dz = ((-cz * f - sx * s) / len) * SPEED * dt;
        if (!collide(player.x + dx, player.z)) player.x += dx;
        if (!collide(player.x, player.z + dz)) player.z += dz;
      }
    }
    const bob = reduced ? 0 : Math.sin(t * 9) * 0.015 * (keys.size ? 1 : 0);
    camera.position.set(player.x, EYE + bob, player.z);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');

    // staff behaviour: busy at the screen, then looks up at the room
    staffTimer -= dt;
    if (staffTimer <= 0) {
      staffWatching = !staffWatching;
      staffTimer = staffWatching ? 2.5 + Math.random() * 1.5 : 4.5 + Math.random() * 3.5;
    }
    const toPlayer = Math.atan2(player.x - staff.group.position.x, player.z - staff.group.position.z);
    const targetHead = staffWatching ? toPlayer : Math.PI * 0.85; // toward his monitor
    staff.head.rotation.y += (targetHead - staff.head.rotation.y) * Math.min(1, dt * 6);
    runners.forEach((r, i) => {
      r.group.position.y = 0.23 + Math.abs(Math.sin(t * 7 + i)) * 0.06;
    });

    // suspicion
    const dStaff = Math.hypot(player.x - staff.group.position.x, player.z - staff.group.position.z);
    const inOffice = player.z < -7.6 && player.x < 1.5;
    const insideGym = player.z < 6;
    let rate = -7;
    if (inOffice) rate = 32;
    else if (dStaff < 3.2) {
      lingerNearDesk += dt;
      rate = staffWatching ? 12 : lingerNearDesk > 4 ? 3 : 0;
    } else {
      lingerNearDesk = Math.max(0, lingerNearDesk - dt);
      if (staffWatching && insideGym && dStaff < 6) rate = 1.5;
    }
    if (!ending) sus = Math.max(0, Math.min(100, sus + rate * dt));
    susFill.style.width = `${sus}%`;
    susFill.classList.toggle('hot', sus > 65);
    staffEl.textContent = inOffice ? 'YOU ARE IN THE STAFF AREA' : staffWatching ? 'FRONT DESK: LOOKING UP' : 'FRONT DESK: BUSY';
    staffEl.classList.toggle('hot', staffWatching || inOffice);
    if (sus >= 100) end(true);

    // goal + prompt
    goalEl.textContent = noteFound ? 'got it. walk back to your car (E at the car).' : 'find something useful near the front desk. don\'t get noticed.';
    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0) promptEl.classList.remove('flash');
    } else if (!ending) {
      let p = '';
      if (!noteFound && nearNote() && lookingAt(note, 3)) p = '[E] photograph the sticky note';
      else if (nearCar()) p = '[E] get back in the car';
      promptEl.hidden = !p;
      promptEl.textContent = p;
    }
    tvClock -= dt;
    if (tvClock <= 0) {
      drawTv(t);
      tvClock = 0.25;
    }
  }

  drawTv(0);
  return {
    debugPose(x, z, y, p) {
      player.set(x, 0, z);
      yaw = y;
      pitch = p;
    },
    update,
    render(renderer) {
      renderer.render(scene, camera);
    },
    resize(w, h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    state(s) {
      const m = s.flags.tvsHacked ? (s.terminal.find((l) => l.text.startsWith('both displays now showing'))?.text.match(/"(.+)"/)?.[1] ?? 'HACKED') : null;
      if (m !== tvMsg) {
        tvMsg = m;
        drawTv(t);
      }
    },
    dispose() {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('mousemove', onMove);
      layer.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      if (document.pointerLockElement) document.exitPointerLock();
      hud.remove();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      signTex.dispose();
      tvTex.dispose();
      staffTex.dispose();
      noteTex.dispose();
    },
  };
}
