// Small helpers for building low-poly scenes with very few draw calls.
// Static props are baked into ONE vertex-colored mesh per material type.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export class Baker {
  private parts: THREE.BufferGeometry[] = [];
  /** keepUv: keep texture coords so the baked mesh can take a map (every part must have uv) */
  constructor(private readonly keepUv = false) {}

  /** Add any geometry with a flat color and a transform. */
  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    for (const key of Object.keys(g.attributes)) if (key !== 'position' && key !== 'normal' && !(this.keepUv && key === 'uv')) g.deleteAttribute(key);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(...scale),
    );
    g.applyMatrix4(m);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    this.parts.push(g);
  }

  /** Axis-aligned box given center and size. */
  box(size: [number, number, number], pos: [number, number, number], color: THREE.ColorRepresentation, rot: [number, number, number] = [0, 0, 0]): void {
    this.add(new THREE.BoxGeometry(...size), color, pos, rot);
  }

  cyl(rTop: number, rBot: number, h: number, pos: [number, number, number], color: THREE.ColorRepresentation, seg = 10, rot: [number, number, number] = [0, 0, 0]): void {
    this.add(new THREE.CylinderGeometry(rTop, rBot, h, seg), color, pos, rot);
  }

  /** Bake into one mesh. */
  mesh(material?: THREE.Material): THREE.Mesh {
    const geo = mergeGeometries(this.parts, false)!;
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    geo.computeBoundingSphere();
    return new THREE.Mesh(geo, material ?? new THREE.MeshLambertMaterial({ vertexColors: true }));
  }
}

export function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeRenderer(): THREE.WebGLRenderer | null {
  try {
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    r.setPixelRatio(Math.min(1.25, window.devicePixelRatio || 1));
    r.outputColorSpace = THREE.SRGBColorSpace;
    return r;
  } catch {
    return null;
  }
}
