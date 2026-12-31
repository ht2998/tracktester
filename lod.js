// =====================================================================
// DETAIL BUBBLE: many copies of one thing spread round a circuit (tyres in
// the tyre walls, TecPro blocks), drawn with less detail the further they
// are from the camera, and not at all where the camera can't see them.
//
// The copies are sorted into squares of ground (cells). Each frame, every
// cell picks how detailed to be from how far it is from the camera:
// the full shape close by, simpler ones further out, then nothing once a
// copy would be only a dot. Cells off to the side or behind are drawn only
// in their simplest shape and only fairly close (for the mirrors), and
// cells far out of view aren't drawn at all. When a cell changes detail,
// the two shapes blend into each other over half a second through a fine
// dot pattern (each pixel shows one or the other), so nothing pops.
//
// It behaves like one InstancedMesh to the code that builds and moves the
// copies (setMatrixAt, getMatrixAt, setColorAt, instanceMatrix.needsUpdate),
// so hits, repairs and the hills work on it unchanged.
// =====================================================================

import * as THREE from 'three';

// Version stamp: goes up by one every time this file changes, so the game
// can tell if your browser loaded an old saved copy (see updates.js)
export const BUILD = 5;

const ALL = new Set();
let detail = 1;                 // 1 normal; lower brings the simpler shapes in sooner

// How much detail to keep everywhere (1 normal)
export function setLodDetail(k) { detail = k; }

// Every frame: the camera's position, the way it looks, half the width of its view (radians)
export function updateLods(camPos, camDir, halfView, dt) {
  const fl = Math.hypot(camDir.x, camDir.z) || 1;
  const scale = detail / Math.tan(Math.max(0.1, Math.min(halfView, 1.45)));   // (zoomed in: detail reaches further)
  // (half of them one frame, the other half the next: on the move it was 2 ms a frame going through every square
  // of every plant kind; a frame late at most, and anything just changed is done at once)
  let k = frameNo++;
  for (const l of ALL) {
    l._dt = (l._dt || 0) + dt;
    if ((k++ & 1) && !l.dirty) continue;
    l.update(camPos, camDir.x / fl, camDir.z / fl, halfView, scale, Math.min(0.1, l._dt)); l._dt = 0;
  }
}
let frameNo = 0;

// The same material, plus the dot-pattern blend (aFade: +a = show a share a of the
// pixels, -a = show the other pixels, the ones +a would leave out)
function blendMaterial(src) {
  const m = src.clone();
  const before = src.onBeforeCompile, key = src.customProgramCacheKey();   // (keeping anything the material already does, like swaying in the wind)
  m.onBeforeCompile = (shader, r) => {
    before.call(m, shader, r);
    shader.vertexShader = 'attribute float aFade;\nvarying float vFade;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFade = aFade;');
    shader.fragmentShader = 'varying float vFade;\n' + shader.fragmentShader.replace('void main() {', `void main() {
      if (vFade < 0.999 && vFade > -0.999) {
        float dz = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (vFade >= 0.0 ? dz >= vFade : dz < 1.0 + vFade) discard;
      }`);
  };
  m.customProgramCacheKey = () => key + '|lod-blend';
  return m;
}

export class LodInstances extends THREE.Object3D {
  // material: what they're made of. count: how many copies. levels: nearest first,
  // { geo, far, shadow }: the shape used out to `far` metres (geo null: nothing drawn
  // there), and whether it casts shadows. cell: the squares' size (m). behind: how far
  // out cells off to the side and behind are still drawn (in the simplest shape).
  constructor(material, count, levels, { cell = 30, fade = 0.5, behind = 120 } = {}) {
    super();
    this.isInstancedMesh = true;           // (so the hills lift it like one: see liftOntoGround)
    this.count = count;                    // (how many are in use: the builder may lower it)
    this.cap = count;                      // (how many there's room for)
    this.cellSize = cell;
    this.fadeTime = fade;
    this.behind = behind;
    this.mats = new Float32Array(count * 16);
    for (let i = 0; i < count; i++) { this.mats[i * 16] = this.mats[i * 16 + 5] = this.mats[i * 16 + 10] = this.mats[i * 16 + 15] = 1; }
    this.cols = null;
    this.dirty = true;
    this.cells = null;
    const self = this;
    this.instanceMatrix = { array: this.mats, count, set needsUpdate(v) { if (v) self.dirty = true; }, setUsage() { return this; } };
    this.instanceColor = null;
    const mat = blendMaterial(material);
    this.levels = levels.map((l) => {
      if (!l.geo) return { ...l, mesh: null };
      const fade = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
      fade.setUsage(THREE.DynamicDrawUsage);
      l.geo.setAttribute('aFade', fade);
      const mesh = new THREE.InstancedMesh(l.geo, mat, count);
      mesh.count = 0;
      mesh.frustumCulled = false;             // (the cells are culled here instead)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.add(mesh);
      return { ...l, mesh, fade };
    });
    let cast = false, receive = false;
    Object.defineProperty(this, 'castShadow', { configurable: true, get: () => cast,
      set: (v) => { cast = v; for (const l of this.levels) if (l.mesh) l.mesh.castShadow = v && !!l.shadow; } });
    Object.defineProperty(this, 'receiveShadow', { configurable: true, get: () => receive,
      set: (v) => { receive = v; for (const l of this.levels) if (l.mesh) l.mesh.receiveShadow = v; } });
    ALL.add(this);
  }

  setMatrixAt(i, m) { m.toArray(this.mats, i * 16); }
  getMatrixAt(i, m) { return m.fromArray(this.mats, i * 16); }
  setColorAt(i, c) {
    if (!this.cols) {
      this.cols = new Float32Array(this.cap * 3).fill(1);
      const self = this;
      this.instanceColor = { array: this.cols, set needsUpdate(v) { if (v) self.dirty = true; } };
      for (const l of this.levels) if (l.mesh) l.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    }
    c.toArray(this.cols, i * 3);
    this.dirty = true;
  }
  getColorAt(i, c) { return this.cols ? c.fromArray(this.cols, i * 3) : c.setRGB(1, 1, 1); }
  computeBoundingSphere() {}
  dispose() { ALL.delete(this); for (const l of this.levels) l.mesh?.dispose(); }

  // Sort the copies into their squares (once, where they stand when first drawn: after the hills)
  _makeCells() {
    const S = this.cellSize, map = new Map(), m = this.mats;
    for (let i = 0; i < this.count; i++) {
      const x = m[i * 16 + 12], z = m[i * 16 + 14];
      const key = `${Math.floor(x / S)},${Math.floor(z / S)}`;
      let c = map.get(key);
      if (!c) { c = { list: [], x: 0, y: 0, z: 0, r: 0, level: -2, prev: -1, t: 1, inView: true }; map.set(key, c); }
      c.list.push(i);
    }
    this.cells = [...map.values()];
    for (const c of this.cells) {
      for (const i of c.list) { c.x += m[i * 16 + 12]; c.y += m[i * 16 + 13]; c.z += m[i * 16 + 14]; }
      c.x /= c.list.length; c.y /= c.list.length; c.z /= c.list.length;
      for (const i of c.list) c.r = Math.max(c.r, Math.hypot(m[i * 16 + 12] - c.x, m[i * 16 + 14] - c.z));
      c.r += 2;                                   // (the copies' own size)
      c.idx = Int32Array.from(c.list); delete c.list;
    }
  }

  update(cam, fx, fz, halfView, scale, dt) {
    if (!this.visible) return;
    if (!this.cells) this._makeCells();
    // (the camera hardly moved or turned since the last look, nothing fading, nothing changed: the same answer as
    // last time, so no need to go through every square again; it was 3 ms a frame standing still)
    const lk = this._look ??= { x: 1e9, y: 0, z: 0, fx: 0, fz: 0, h: 0, s: 0, blends: 0 };
    if (!this.dirty && !lk.blends && Math.abs(cam.x - lk.x) < 0.5 && Math.abs(cam.z - lk.z) < 0.5 && Math.abs(cam.y - lk.y) < 0.5
      && fx * lk.fx + fz * lk.fz > 0.9998 && halfView === lk.h && scale === lk.s) return;
    lk.x = cam.x; lk.y = cam.y; lk.z = cam.z; lk.fx = fx; lk.fz = fz; lk.h = halfView; lk.s = scale; lk.blends = 0;
    let changed = this.dirty, levelChanged = this.dirty;
    this.dirty = false;
    const L = this.levels;
    for (const c of this.cells) {
      const dx = c.x - cam.x, dz = c.z - cam.z, flat = Math.hypot(dx, dz);
      const dist = Math.max(0, Math.hypot(flat, c.y - cam.y) - c.r);
      // in view? (with room for the cell's own size); off to the side or behind: drawn as if
      // three times as far (simpler), and only fairly close (for the mirrors)
      let inView = true;
      if (flat > c.r + 8) {
        const off = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / flat)));
        if (off > halfView + 0.3 + Math.atan2(c.r, flat)) inView = false;
      }
      const seen = inView ? dist : dist < this.behind ? dist * 3 + 30 : Infinity;
      let target = -1;
      for (let k = 0; k < L.length; k++) if (seen < L[k].far * scale) { target = k; break; }
      if (target !== c.level) {
        levelChanged = true;
        if (c.level === -2 || !inView || !c.inView) { c.prev = -1; c.t = 1; }      // (coming into view: no blend)
        else { c.prev = c.level; c.t = 0; }
        c.level = target;
        changed = true;
      }
      c.inView = inView;
      if (c.t < 1) { c.t = Math.min(1, c.t + dt / this.fadeTime); changed = true; if (c.t >= 1) levelChanged = true; else lk.blends++; }   // (a blend ending: always written)
    }
    if (!changed) return;
    // (only blends going on: rewritten every third frame, not every frame; every copy's numbers were being copied
    // out and sent to the graphics card each frame while any cell anywhere was fading)
    if (!levelChanged && (this._skip = ((this._skip || 0) + 1) % 3) !== 0) return;
    // Write out the copies each shape draws this frame
    const n = L.map(() => 0), m = this.mats, cols = this.cols;
    const put = (k, c, f) => {
      const l = L[k]; if (!l || !l.mesh) return;
      const dst = l.mesh.instanceMatrix.array, fa = l.fade.array, dc = l.mesh.instanceColor?.array;
      let o = n[k];
      for (const i of c.idx) {
        dst.set(m.subarray(i * 16, i * 16 + 16), o * 16);
        if (cols && dc) { dc[o * 3] = cols[i * 3]; dc[o * 3 + 1] = cols[i * 3 + 1]; dc[o * 3 + 2] = cols[i * 3 + 2]; }
        fa[o] = f;
        o++;
      }
      n[k] = o;
    };
    for (const c of this.cells) {
      if (c.level >= 0) put(c.level, c, c.t < 1 && c.prev !== c.level ? c.t : 1);
      if (c.t < 1 && c.prev >= 0) put(c.prev, c, -(1 - c.t));
    }
    L.forEach((l, k) => {
      if (!l.mesh) return;
      l.mesh.count = n[k];
      l.mesh.instanceMatrix.needsUpdate = true;
      if (l.mesh.instanceColor) l.mesh.instanceColor.needsUpdate = true;
      l.fade.needsUpdate = true;
    });
  }
}
