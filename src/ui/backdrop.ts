// Dim 3D backdrop behind the desktop: a slow wireframe terrain rolling toward
// a faint horizon. Tints toward brick red and runs a sweep beam as trace rises.
import * as THREE from 'three';
import { appSettings } from './settings';

const BLUE = new THREE.Color('#2a3b57');
const RED = new THREE.Color('#6e2a22');

export interface Backdrop {
  setTrace(trace: number): void;
  setActive(active: boolean): void;
  destroy(): void;
}

export function createBackdrop(host: HTMLElement): Backdrop {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'low-power' });
  } catch {
    return { setTrace() {}, setActive() {}, destroy() {} };
  }
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'backdrop-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0b0e14, 6, 34);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 80);
  camera.position.set(0, 2.4, 6);
  camera.lookAt(0, 1.2, -10);

  // terrain: plane displaced into low hills, valley in the middle
  const SEG = 48;
  const SIZE = 48;
  const plane = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  plane.rotateX(-Math.PI / 2);
  const pos = plane.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const valley = Math.min(1, Math.abs(x) / 9);
    const h = (Math.sin(x * 0.45) * Math.cos(z * 0.38) + Math.sin(x * 0.17 + z * 0.23) * 1.4) * valley * valley * 1.6;
    pos.setY(i, Math.max(0, h) + valley * 0.4);
  }
  const wire = new THREE.WireframeGeometry(plane);
  plane.dispose();
  const terrainMat = new THREE.LineBasicMaterial({ color: BLUE.clone(), transparent: true, opacity: 0.55 });
  const terrainA = new THREE.LineSegments(wire, terrainMat);
  const terrainB = new THREE.LineSegments(wire, terrainMat);
  terrainB.position.z = -SIZE;
  scene.add(terrainA, terrainB);

  // horizon line + sun disk outline (retro vector)
  const sunMat = new THREE.LineBasicMaterial({ color: 0x3a4f70, transparent: true, opacity: 0.5 });
  const sunPts = Array.from({ length: 49 }, (_, i) => {
    const a = (i / 48) * Math.PI;
    return new THREE.Vector3(Math.cos(a) * 7, Math.sin(a) * 7, 0);
  });
  const sun = new THREE.Line(new THREE.BufferGeometry().setFromPoints(sunPts), sunMat);
  sun.position.set(0, -0.5, -40);
  scene.add(sun);
  for (let i = 1; i <= 5; i++) {
    const y = i * 1.1;
    const half = Math.sqrt(Math.max(0, 49 - y * y));
    const bar = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-half, y, 0), new THREE.Vector3(half, y, 0)]), sunMat);
    bar.position.copy(sun.position);
    scene.add(bar);
  }

  // sweep beam: thin vertical plane gliding across the terrain
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xb8483a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const beamWide = new THREE.Mesh(new THREE.PlaneGeometry(60, 3), beamMat);
  beamWide.rotation.x = -Math.PI / 2;
  beamWide.position.set(0, 0.3, -14);
  scene.add(beamWide);

  let trace = 0;
  let active = true;
  let shown = 0;
  const reduced = () => appSettings().get().reducedMotion;
  let raf = 0;
  let last = performance.now();
  let acc = 0;
  let z = 0;
  let sweepZ = 0;

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (document.hidden || !active) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    if (acc < 1 / 30) return; // ~30 fps is plenty for a backdrop
    const step = acc;
    acc = 0;
    shown += (trace - shown) * Math.min(1, step * 2);
    const k = shown / 100;
    terrainMat.color.copy(BLUE).lerp(RED, Math.pow(k, 1.3));
    terrainMat.opacity = 0.5 + k * 0.2;
    sunMat.color.copy(BLUE).lerp(RED, k);
    if (!reduced()) {
      z = (z + step * (0.8 + k * 2.2)) % SIZE;
      terrainA.position.z = z;
      terrainB.position.z = z - SIZE;
    }
    // sweep beam appears from 30% trace up
    const beamOn = Math.max(0, (k - 0.3) / 0.7);
    if (!reduced()) sweepZ = (sweepZ + step * (6 + k * 10)) % 40;
    beamWide.position.z = -30 + sweepZ;
    beamMat.opacity = beamOn * 0.18;
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  return {
    setTrace(t: number) {
      trace = t;
    },
    setActive(a: boolean) {
      active = a;
    },
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      renderer.dispose();
      canvas.remove();
    },
  };
}
