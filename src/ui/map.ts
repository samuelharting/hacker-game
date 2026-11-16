// 3D network map: retro vector-graphics constellation of the discovered
// (fictional) hosts. Wireframe nodes, scan sweeps, packets along links.
import * as THREE from 'three';
import type { GameState, MapNode } from '../contract';
import { el, type View } from './dom';
import { appSettings } from './settings';

const C = {
  idle: new THREE.Color('#5d7fb3'),
  owned: new THREE.Color('#7fa36b'),
  you: new THREE.Color('#d8d4c4'),
  link: new THREE.Color('#3b5378'),
  packet: new THREE.Color('#c9a227'),
  sweep: new THREE.Color('#5d7fb3'),
};

const reduced = () => appSettings().get().reducedMotion;

function geomFor(kind: MapNode['kind']): THREE.BufferGeometry {
  switch (kind) {
    case 'you': return new THREE.IcosahedronGeometry(0.55, 0);
    case 'router': return new THREE.OctahedronGeometry(0.5, 0);
    case 'server': return new THREE.BoxGeometry(0.6, 0.8, 0.6);
    case 'camera': return new THREE.ConeGeometry(0.35, 0.7, 6);
    case 'tv': return new THREE.BoxGeometry(0.9, 0.55, 0.08);
    default: return new THREE.TetrahedronGeometry(0.45, 0);
  }
}

interface NodeObj {
  id: string;
  group: THREE.Group;
  mat: THREE.LineBasicMaterial;
  label: HTMLDivElement;
  born: number;
  target: THREE.Vector3;
}
interface Packet { from: THREE.Vector3; to: THREE.Vector3; t: number; mesh: THREE.Mesh }
interface Sweep { mesh: THREE.Mesh; t: number }

export function createMap(): View<GameState> {
  const element = el('div', 'map-view map3d');
  const top = el('div', 'map-heading');
  const count = el('span', 'micro-label');
  top.append(el('span', '', 'NETWORK TOPOLOGY // 3D'), count);
  const stage = el('div', 'map-stage');
  const labels = el('div', 'map-labels');
  const empty = el('div', 'map-empty', 'run `scan` to light up the network.');
  const footer = el('div', 'map-legend');
  footer.append(el('span', 'owned-key', '■ owned'), el('span', '', '□ discovered'), el('span', 'packet-key', '• traffic'));
  stage.append(labels, empty);
  element.append(top, stage, footer);

  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setClearColor(0x000000, 0);
    stage.prepend(renderer.domElement);
  } catch {
    empty.textContent = '3D unavailable on this machine.';
  }

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0b0e14, 9, 22);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 5.2, 9.6);
  camera.lookAt(0, 0, 0);
  const world = new THREE.Group();
  world.scale.setScalar(0.8);
  scene.add(world);

  // floor grid + rings for depth
  const grid = new THREE.GridHelper(16, 16, 0x1d2a3d, 0x141d2b);
  grid.position.y = -1.6;
  world.add(grid);
  const ringMat = new THREE.LineBasicMaterial({ color: 0x22324a, transparent: true, opacity: 0.6 });
  for (const r of [2.8, 4.6]) {
    const pts = Array.from({ length: 65 }, (_, i) => {
      const a = (i / 64) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * r, -1.6, Math.sin(a) * r);
    });
    world.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat));
  }

  const nodes = new Map<string, NodeObj>();
  const slots = new Map<string, number>();
  const linkMat = new THREE.LineBasicMaterial({ color: C.link, transparent: true, opacity: 0.85 });
  let linkLines: THREE.LineSegments | null = null;
  const packets: Packet[] = [];
  const sweeps: Sweep[] = [];
  const packetGeo = new THREE.SphereGeometry(0.07, 6, 4);
  const packetMat = new THREE.MeshBasicMaterial({ color: C.packet });
  const sweepGeo = new THREE.RingGeometry(0.98, 1, 64);
  let lastIn = 0;
  let lastState: GameState | null = null;
  let focusId: string | null = null;

  function slotPosOf(id: string): THREE.Vector3 {
    return nodes.get(id)?.target ?? new THREE.Vector3(3, 0, 3);
  }

  function slotPos(id: string, kind: MapNode['kind']): THREE.Vector3 {
    if (kind === 'you') return new THREE.Vector3(0, 0, 0);
    if (!slots.has(id)) slots.set(id, slots.size);
    const s = slots.get(id)!;
    if (kind === 'tv') {
      const tvIdx = s % 2;
      const sp = slotPosOf('sign');
      return new THREE.Vector3(sp.x * 1.05 + (tvIdx ? 0.7 : -0.7), 0.5 + tvIdx * 0.3, sp.z * 1.05 + (tvIdx ? -0.7 : 0.7));
    }
    const a = -Math.PI / 2 + s * ((Math.PI * 2) / 5);
    const r = kind === 'router' ? 2.4 : 4.2;
    const y = kind === 'router' ? 0.3 : ((s % 3) - 1) * 0.6;
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  }

  function addSweep(at: THREE.Vector3) {
    const mesh = new THREE.Mesh(sweepGeo, new THREE.MeshBasicMaterial({ color: C.sweep, transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(at);
    world.add(mesh);
    sweeps.push({ mesh, t: 0 });
  }

  function addPacket(from: THREE.Vector3, to: THREE.Vector3) {
    const mesh = new THREE.Mesh(packetGeo, packetMat);
    world.add(mesh);
    packets.push({ from: from.clone(), to: to.clone(), t: 0, mesh });
  }

  function rebuildLinks(list: MapNode[]) {
    if (linkLines) {
      world.remove(linkLines);
      linkLines.geometry.dispose();
    }
    const pts: THREE.Vector3[] = [];
    for (const n of list) for (const l of n.links) {
      const a = nodes.get(n.id);
      const b = nodes.get(l);
      if (a && b) pts.push(a.target, b.target);
    }
    linkLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), linkMat);
    world.add(linkLines);
  }

  function pathTo(id: string): THREE.Vector3[] {
    // you -> gw -> (sign ->) target
    const chain = ['you'];
    if (id !== 'you' && id !== 'gw') chain.push('gw');
    if (id.startsWith('tv')) chain.push('sign');
    if (id !== 'you') chain.push(id);
    return chain.map((c) => nodes.get(c)?.target).filter((v): v is THREE.Vector3 => !!v);
  }

  function sendTraffic(toId: string | null) {
    const target = toId && nodes.has(toId) ? toId : 'gw';
    const path = pathTo(target);
    for (let i = 0; i < path.length - 1; i++) {
      const from = path[i];
      const to = path[i + 1];
      setTimeout(() => addPacket(from, to), i * 260);
    }
  }

  function update(state: GameState) {
    lastState = state;
    const list = state.map.filter((n) => n.discovered);
    count.textContent = `${String(list.length).padStart(2, '0')} NODES`;
    empty.hidden = list.length > 1;
    let changed = false;
    for (const n of list) {
      let o = nodes.get(n.id);
      if (!o) {
        changed = true;
        const geo = geomFor(n.kind);
        const mat = new THREE.LineBasicMaterial({ color: C.idle, transparent: true, opacity: 0 });
        const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geo), mat);
        geo.dispose();
        const group = new THREE.Group();
        group.add(lines);
        const target = slotPos(n.id, n.kind);
        group.position.copy(target).setY(target.y - 1.2);
        world.add(group);
        const label = el('div', 'map-label');
        labels.append(label);
        o = { id: n.id, group, mat, label, born: performance.now(), target };
        nodes.set(n.id, o);
        if (n.kind !== 'you') addSweep(new THREE.Vector3(target.x, -1.58, target.z));
        else addSweep(new THREE.Vector3(0, -1.58, 0));
      }
      const color = n.kind === 'you' ? C.you : n.owned ? C.owned : C.idle;
      o.mat.color.copy(color);
      const ip = n.label.match(/(\d+\.\d+\.\d+\.\d+)$/)?.[1];
      const name = n.kind === 'you' ? 'YOU' : ip ? n.label.slice(0, -ip.length).trim() : n.label;
      o.label.innerHTML = '';
      o.label.append(el('b', '', name), el('span', '', n.kind === 'you' ? 'parking lot' : ip ?? n.kind));
      o.label.classList.toggle('owned', n.owned && n.kind !== 'you');
    }
    for (const [id, o] of nodes) {
      if (!list.some((n) => n.id === id)) {
        world.remove(o.group);
        o.label.remove();
        nodes.delete(id);
        changed = true;
      }
    }
    if (changed) rebuildLinks(list);

    // traffic on new commands
    const ins = state.terminal.filter((l) => l.kind === 'in').length;
    if (ins < lastIn) lastIn = 0;
    if (ins > lastIn) {
      const lastCmd = [...state.terminal].reverse().find((l) => l.kind === 'in')?.text ?? '';
      const m = lastCmd.match(/(?:connect|ssh|crack)\s+(\S+)/);
      if (m) {
        const hit = list.find((n) => n.label.includes(m[1]) || n.id === m[1]);
        if (hit) focusId = hit.id;
      }
      if (/tv set/.test(lastCmd)) focusId = 'tv1';
      if (/disconnect|exit/.test(lastCmd)) focusId = null;
      sendTraffic(focusId);
      if (/tv set/.test(lastCmd)) setTimeout(() => sendTraffic('tv2'), 120);
      lastIn = ins;
    }
  }

  // ---- render loop ----------------------------------------------------
  let raf = 0;
  let last = performance.now();
  let angle = 0.4;
  const v = new THREE.Vector3();
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (!renderer || document.hidden) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const still = reduced();
    if (!still) angle += dt * 0.12;
    world.rotation.y = angle;

    for (const o of nodes.values()) {
      const age = (now - o.born) / 1000;
      const k = Math.min(1, age / 0.9);
      const ease = 1 - Math.pow(1 - k, 3);
      o.group.position.set(o.target.x, o.target.y - 1.2 * (1 - ease), o.target.z);
      o.mat.opacity = ease * (focusId && o.id === focusId ? 1 : 0.9);
      if (!still) o.group.rotation.y += dt * (o.id === focusId ? 1.6 : 0.4);
      const pulse = o.id === focusId ? 1 + Math.sin(now / 160) * 0.08 : 1;
      o.group.scale.setScalar(pulse);
    }
    for (let i = sweeps.length - 1; i >= 0; i--) {
      const s = sweeps[i];
      s.t += dt / 1.4;
      s.mesh.scale.setScalar(0.2 + s.t * 2.6);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - s.t);
      if (s.t >= 1) {
        world.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        sweeps.splice(i, 1);
      }
    }
    for (let i = packets.length - 1; i >= 0; i--) {
      const p = packets[i];
      p.t += dt / 0.45;
      p.mesh.position.lerpVectors(p.from, p.to, Math.min(1, p.t));
      if (p.t >= 1) {
        world.remove(p.mesh);
        packets.splice(i, 1);
      }
    }

    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (w > 0 && h > 0) {
      const canvas = renderer.domElement;
      if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        // keep the whole constellation in frame on tall/narrow windows
        const fit = Math.max(1, 1.6 / camera.aspect);
        camera.position.set(0, 3.9 * fit, 7.6 * fit);
        camera.lookAt(0, -0.7, 0);
        camera.updateProjectionMatrix();
      }
      renderer.render(scene, camera);
      for (const o of nodes.values()) {
        o.group.getWorldPosition(v);
        v.y -= 0.75;
        v.project(camera);
        o.label.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, 0)`;
        o.label.style.opacity = v.z < 1 ? String(Math.min(1, (now - o.born) / 700)) : '0';
      }
    }
  }
  raf = requestAnimationFrame(frame);

  return {
    element,
    update,
    show() {
      if (lastState) update(lastState);
    },
    destroy() {
      cancelAnimationFrame(raf);
      renderer?.dispose();
    },
  };
}
