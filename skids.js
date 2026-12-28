// =====================================================================
// SKIDS: rubber marks left on the tarmac by skidding tyres.
// A tyre leaves a mark when it slides sideways, spins up, or locks under
// braking. Harder skids leave darker marks. Rubber laid down on the track
// gives a tiny bit of extra grip, like a rubbered-in racing line.
// All marks are one instanced object with a recycled pool, and a grid
// makes "is this tyre on rubber?" quick to answer.
// Also: crumbs of rubber dropped by a blown tyre (same marks, same grip
// bonus), and the strips of tread a blown tyre flings off (TyreShreds).
// =====================================================================

import * as THREE from 'three';
import { groundAt } from './ground.js';

// Version stamp: goes up by one every time this file changes, so the game
// can tell if your browser loaded an old saved copy (see updates.js)
export const BUILD = 7;

const CELL = 2;   // metres: size of each square in the lookup grid
const cellKey = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;

const MARK_THRESHOLD = 0.45;   // how hard a tyre must be skidding to leave a mark (0-1)
const TARMAC = new THREE.Color(0x4a4d50);   // matches the ground, so faint marks blend in
const RUBBER = new THREE.Color(0x151517);   // a heavy, fresh black mark

export class SkidMarks {
  // The same class also draws other trails (like tyre tracks in gravel):
  // base/mark: the colours a mark fades between, threshold: how much
  // "intensity" leaves a mark, height: how far above the ground it's drawn
  constructor(scene, {
    maxSegments = 4000, tyreWidth = 0.19, rubberBonus = 0.05,
    threshold = MARK_THRESHOLD, height = 0.003, base = TARMAC, mark = RUBBER,
    step = 0, pattern = null, tread = false,
  } = {}) {
    // step: lay the mark in pieces exactly this long (so a pattern like a
    // tracked vehicle's cleats repeats evenly); pattern: a picture laid along each piece
    this.step = step;
    this.max = maxSegments;
    this.threshold = threshold;
    this.height = height;
    this.base = new THREE.Color(base);
    this.mark = new THREE.Color(mark);
    this.tyreWidth = tyreWidth;
    this.rubberBonus = rubberBonus;   // extra grip on the darkest rubber (5%)
    this.segments = [];               // { ax, az, bx, bz, dark, cells }
    this.next = 0;
    this.grid = new Map();
    this.last = new Map();            // where each tyre's mark last ended

    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,                // each mark's own shade comes from its instance colour
      map: pattern,
      transparent: !!pattern || tread,
      depthWrite: !tread,
      roughness: 0.95,
      polygonOffset: true,            // on the tarmac without flickering (oil draws on top)
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    // TREAD: the mark carries the tyre's pattern, worked out on the graphics card. Rolling: a
    // slick lays a solid band, a grooved tyre stripes along it (its grooves leave no rubber), a
    // road tyre its grooves and the blocks between them. Slid sideways, any of them smears into
    // fine streaks the way it slid. Where there's no rubber the ground shows through.
    this.tread = tread;
    this._slide = 0; this._tread = 0;
    if (tread) {
      this.markAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3);   // how sideways, which tread, how long (m)
      this.markAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aMark', this.markAttr);
      const uBase = { value: this.base }, uMark = { value: this.mark };
      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { uBase, uMark });
        shader.vertexShader = 'attribute vec3 aMark;\nvarying vec3 vMark;\nvarying vec2 vTreadUv;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMark = aMark; vTreadUv = uv;');
        shader.fragmentShader = 'uniform vec3 uBase;\nuniform vec3 uMark;\nvarying vec3 vMark;\nvarying vec2 vTreadUv;\n'
          + 'float tH(float x) { return fract(sin(x * 127.1) * 43758.5453); }\n'
          + 'float tN(float x) { float i = floor(x), f = fract(x); return mix(tH(i), tH(i + 1.0), f * f * (3.0 - 2.0 * f)); }\n'
          + shader.fragmentShader.replace('#include <color_fragment>', `
            float u = vTreadUv.x, v = vTreadUv.y * vMark.z;
            float roll = 1.0;
            if (vMark.y > 1.5) {            // road tyre: three grooves round it, blocks between, sipes across
              float g = min(min(abs(u - 0.3), abs(u - 0.5)), abs(u - 0.7));
              roll = smoothstep(0.02, 0.035, g);
              float sip = fract(v / 0.035 + (u > 0.5 ? 0.5 : 0.0) + u * 0.8);
              roll *= 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.3, sip)) * step(0.12, abs(u - 0.5));
            } else if (vMark.y > 0.5) {     // grooved racing tyre: four grooves round it
              float g = min(min(abs(u - 0.2), abs(u - 0.4)), min(abs(u - 0.6), abs(u - 0.8)));
              roll = smoothstep(0.012, 0.03, g);
            }
            roll *= 0.85 + 0.15 * tN(u * 60.0);
            float streak = (0.55 + 0.45 * tN(u * 45.0 + 3.0)) * (0.8 + 0.2 * tN(v * 3.0 + u * 7.0));
            float pat = mix(roll, streak, smoothstep(0.15, 0.6, vMark.x));
            pat *= smoothstep(0.0, 0.07 + 0.05 * tN(v * 9.0), u) * smoothstep(1.0, 0.93 - 0.05 * tN(v * 7.0 + 5.0), u);   // (soft, ragged edges)
            vec3 bm = uMark - uBase;
            float dk = clamp(dot(vColor - uBase, bm) / max(dot(bm, bm), 1e-5), 0.0, 1.0);
            diffuseColor = vec4(uMark, dk * pat);`);
      };
      mat.customProgramCacheKey = () => 'tt-skid-tread';
    }
    this.mesh = new THREE.InstancedMesh(geo, mat, this.max);
    this.mesh.count = 0;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (tread) this.mesh.setColorAt(0, new THREE.Color(this.base));   // (the colour list made up front: the tread's shader reads it)
    scene.add(this.mesh);

    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._c = new THREE.Color();
    this._up = new THREE.Vector3(0, 1, 0);
    this._eu = new THREE.Euler();
  }

  // Call every frame for each tyre. id: which tyre, x/z: its contact patch,
  // intensity: 0 = gripping, 1 = skidding hard
  // width (optional): this tyre's own tread width; hx, hz: the way the tyre points. A tyre
  // rolling straight leaves a mark its own width; slid sideways it smears the length of its
  // contact patch instead, and the mark lies along the way it actually moved
  // tread: 0 slick, 1 grooved racing tyre, 2 road tyre (see TREAD above)
  update(id, x, z, intensity, width = 0, hx = 0, hz = 0, tread = 0) {
    this._w = width; this._hx = hx; this._hz = hz; this._tread = tread;
    // Only a real skid leaves rubber: the small slips of brisk cornering don't
    if (intensity < this.threshold) {
      this.last.delete(id);   // the mark ends here
      return;
    }
    const prev = this.last.get(id);
    if (!prev) {
      this.last.set(id, { x, z });
      return;
    }
    const len = Math.hypot(x - prev.x, z - prev.z);
    if (len < (this.step || 0.2)) return;
    if (len > 3) {            // teleported (reset): don't draw a streak across the map
      this.last.set(id, { x, z });
      return;
    }
    // Faint just past the threshold, black on a full slide
    const dark = Math.min(1, 0.3 + 0.7 * (intensity - this.threshold) / (1 - this.threshold));
    if (this.step) {
      // in even pieces along the way, carrying on from the last one
      const n = Math.floor(len / this.step);
      const ux = (x - prev.x) / len, uz = (z - prev.z) / len;
      let ax = prev.x, az = prev.z;
      for (let k = 0; k < n; k++) {
        const bx = ax + ux * this.step, bz = az + uz * this.step;
        this.addSegment(ax, az, bx, bz, dark, true);
        ax = bx; az = bz;
      }
      this.last.set(id, { x: ax, z: az });
      return;
    }
    this.addSegment(prev.x, prev.z, x, z, dark);
    this.last.set(id, { x, z });
  }

  addSegment(ax, az, bx, bz, dark, exact = false) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    if (this.segments[i]) this.unregister(i, this.segments[i].cells);

    const cells = [...new Set([cellKey(ax, az), cellKey(bx, bz), cellKey((ax + bx) / 2, (az + bz) / 2)])];
    this.segments[i] = { ax, az, bx, bz, dark, cells };
    this.register(i, cells);

    const len = Math.hypot(bx - ax, bz - az);
    // Each mark varies a touch in width and shade, like real rubber
    let tw = this.tyreWidth;
    if (this._w && len > 1e-4 && (this._hx || this._hz)) {
      const ux = (bx - ax) / len, uz = (bz - az) / len, hl = Math.hypot(this._hx, this._hz) || 1;
      const c = Math.abs((ux * this._hx + uz * this._hz) / hl), s = Math.abs((ux * this._hz - uz * this._hx) / hl);
      tw = this._w * c + Math.min(this._w, 0.18) * s;   // (sideways: the contact patch's length, about 0.18 m at most)
      this._slide = s;
    } else this._slide = 0;
    const w = tw * (exact ? 1 : 0.92 + Math.random() * 0.1);
    // (lying on the ground: on a hill it tilts with the slope)
    const ya = groundAt(ax, az), yb = groundAt(bx, bz);
    this._p.set((ax + bx) / 2, this.height + (ya + yb) / 2, (az + bz) / 2);
    this._eu.set(-Math.atan2(yb - ya, Math.max(len, 1e-3)), Math.atan2(bx - ax, bz - az), 0, 'YXZ');
    this._q.setFromEuler(this._eu);
    this._s.set(w, 1, exact ? len : len + 0.04);
    this._m.compose(this._p, this._q, this._s);
    this.mesh.setMatrixAt(i, this._m);
    this._c.copy(this.base).lerp(this.mark, dark * (0.88 + Math.random() * 0.12));
    this.mesh.setColorAt(i, this._c);
    if (this.markAttr) { this.markAttr.setXYZ(i, this._crumb ? 1 : this._slide, this._tread, exact ? len : len + 0.04); this.markAttr.needsUpdate = true; }
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  // A crumb of rubber from a shredding tyre: a short, jagged scrap lying at a
  // random angle. dark 0.2-1 gives 1-5% extra grip, like the skid marks.
  addCrumb(x, z, size, dark) {
    const a = Math.random() * Math.PI;
    const len = size * (0.6 + Math.random() * 0.8);
    const dx = Math.sin(a) * len / 2, dz = Math.cos(a) * len / 2;
    const keepWidth = this.tyreWidth, keepW = this._w;
    this.tyreWidth = size * (0.35 + Math.random() * 0.3);   // (addSegment sizes from this)
    this._w = 0; this._crumb = true;                         // (a scrap: streaky, no tread)
    this.addSegment(x - dx, z - dz, x + dx, z + dz, dark);
    this.tyreWidth = keepWidth; this._w = keepW; this._crumb = false;
  }

  // The rain washing rubber away: marks and crumbs fade (and lose their
  // extra grip) until they're gone. rain 0-1; heavy rain takes about two minutes.
  weather(dt, rain) {
    if (rain < 0.02) return;
    this.washClock = (this.washClock || 0) + dt;
    if (this.washClock < 0.5) return;
    const step = this.washClock * rain / 100;
    this.washClock = 0;
    let changed = false;
    this.segments.forEach((sg, i) => {
      if (!sg) return;
      sg.dark -= step;
      changed = true;
      if (sg.dark <= 0.02) {
        this.unregister(i, sg.cells);
        this.segments[i] = null;
        this.mesh.setMatrixAt(i, this._m.makeScale(0, 0, 0));
        return;
      }
      this.mesh.setColorAt(i, this._c.copy(this.base).lerp(this.mark, sg.dark));
    });
    if (changed) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  register(i, cells) {
    for (const k of cells) {
      if (!this.grid.has(k)) this.grid.set(k, new Set());
      this.grid.get(k).add(i);
    }
  }

  unregister(i, cells) {
    for (const k of cells) this.grid.get(k)?.delete(i);
  }

  // Grip at a point: slightly more on laid-down rubber, normal elsewhere
  gripAt(x, z) {
    const here = this.grid.get(cellKey(x, z));
    if (!here || here.size === 0) return 1;
    const reach = this.tyreWidth / 2 + 0.08;
    let best = 0;
    for (const i of here) {
      const s = this.segments[i];
      if (!s) continue;
      const vx = s.bx - s.ax, vz = s.bz - s.az;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * vx + (z - s.az) * vz) / (vx * vx + vz * vz || 1)));
      const px = s.ax + vx * t - x, pz = s.az + vz * t - z;
      if (px * px + pz * pz < reach * reach && s.dark > best) best = s.dark;
    }
    return 1 + this.rubberBonus * best;
  }

  clear() {
    this.segments.length = 0;
    this.grid.clear();
    this.last.clear();
    this.next = 0;
    this.mesh.count = 0;
  }
}

// =====================================================================
// SHREDS: strips of tread flung off a blown tyre. They tumble through the
// air, bounce, and lie where they land as crumbs of rubber (see addCrumb).
// =====================================================================
export class TyreShreds {
  constructor(scene, skids, { max = 60 } = {}) {
    this.skids = skids;
    this.max = max;
    this.items = [];
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.9 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;   // they fly all over the place
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
  }

  // Fling a strip from a wheel. pos: the wheel's contact patch (world),
  // vel: the car's velocity, size: 0-1 (big chunk at the bang, small after)
  fling(pos, vel, size = 0.5) {
    if (this.items.length >= this.max) this.items.shift();
    const r = (a, b) => a + Math.random() * (b - a);
    this.items.push({
      x: pos.x, y: groundAt(pos.x, pos.z) + 0.25, z: pos.z,
      vx: vel.x * r(0.4, 0.9) + r(-2.5, 2.5), vy: r(1, 3.5) * (0.6 + size), vz: vel.z * r(0.4, 0.9) + r(-2.5, 2.5),
      rx: r(0, 6), ry: r(0, 6), rz: r(0, 6), spin: r(-14, 14),
      len: r(0.08, 0.22) * (0.6 + size), wid: r(0.03, 0.07) * (0.7 + size * 0.6), life: 0,
    });
  }

  update(dt) {
    let n = 0;
    for (let k = this.items.length - 1; k >= 0; k--) {
      const p = this.items[k];
      p.life += dt;
      p.vy -= 9.81 * dt;
      p.vx *= 1 - 0.6 * dt; p.vz *= 1 - 0.6 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rx += p.spin * dt; p.rz += p.spin * 0.7 * dt;
      const floor = groundAt(p.x, p.z) + 0.01;
      if (p.y < floor) {
        if (Math.abs(p.vy) < 1.2 || p.life > 4) {
          // Settled: it becomes a crumb on the road (and adds a little grip)
          this.skids.addCrumb(p.x, p.z, p.len, 0.5 + Math.random() * 0.5);
          this.items.splice(k, 1);
          continue;
        }
        p.y = floor; p.vy = -p.vy * 0.3; p.vx *= 0.6; p.vz *= 0.6; p.spin *= 0.5;
      }
    }
    for (const p of this.items) {
      this._e.set(p.rx, p.ry, p.rz);
      this._q.setFromEuler(this._e);
      this._s.set(p.wid, 0.012, p.len);
      this._m.compose(this._p.set(p.x, p.y, p.z), this._q, this._s);
      this.mesh.setMatrixAt(n++, this._m);
    }
    this.mesh.count = n;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.items.length = 0;
    this.mesh.count = 0;
  }
}
