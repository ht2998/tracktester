// THE CAR IN FEWER PIECES
// A car is ~300 separate parts, each its own draw for the graphics card (more than the whole of the rest of a
// corner's scenery). Here the parts that sit still on the car are drawn together, one piece per material, while
// every part stays exactly as it was underneath: still its own object, still dented, snapped off, burnt or hidden
// by the rest of the game as before. Anything that changes (a wheel turning, a wing snapping off, a dent, a new
// material, a part hidden) is noticed the same frame: a part that keeps changing is simply drawn on its own again,
// one that changed once is put back into the pieces with its new look
import * as THREE from 'three';

// Version stamp: goes up by one every time this file changes, so the game
// can tell if your browser loaded an old saved copy (see updates.js)
export const BUILD = 2;

export const HIDDEN_LAYER = 31;          // (the parts drawn in a piece: on a layer no camera looks at)
const HID = 1 << HIDDEN_LAYER;

export class CarBatch {
  constructor() { this.car = null; this.parts = []; this.proxies = []; this.nodes = new Map(); this.solo = new Set(); this.rescan = 0; this.dirty = false; this.changes = new Map(); }

  // the parts that could go in a piece: plain meshes, one material, not see-through, on the normal layer only
  _ok(o) {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.batchProxy || this.solo.has(o)) return false;
    const m = o.material, g = o.geometry;
    if (!m || Array.isArray(m) || m.transparent || !g || g.groups?.length || g.morphAttributes?.position || !g.attributes.position) return false;
    if (o.layers.mask !== 1 || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
    // (a material with its own shading that reads the part's own shape coordinates, like a painted scheme or the
    // people's suits: those would come out wrong drawn in one piece, so they're left alone)
    if (m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return false;
    return true;
  }
  _chain(o) { const c = []; for (let p = o; p && p !== this.car; p = p.parent) c.push(p); return c; }
  _snap(n) { const p = n.position, q = n.quaternion, s = n.scale; return [p.x, p.y, p.z, q._x, q._y, q._z, q._w, s.x, s.y, s.z]; }
  _same(a, n) { const p = n.position, q = n.quaternion, s = n.scale; return a[0] === p.x && a[1] === p.y && a[2] === p.z && a[3] === q._x && a[4] === q._y && a[5] === q._z && a[6] === q._w && a[7] === s.x && a[8] === s.y && a[9] === s.z; }

  // let a part go back to being drawn on its own (for good, until the car's rebuilt)
  _free(rec) { const o = rec.o; if (o.layers.mask === HID) o.layers.mask = rec.mask; this.solo.add(o); rec.gone = true; this.dirty = true; }

  reset() { for (const r of this.parts) if (!r.gone && r.o.layers.mask === HID) r.o.layers.mask = r.mask; for (const p of this.proxies) { p.parent?.remove(p); p.geometry.dispose(); } this.parts = []; this.proxies = []; this.nodes.clear(); this.solo.clear(); this.changes.clear(); this.car = null; }

  _scan() {
    const known = new Set(this.parts.map((r) => r.o));
    this.car.traverse((o) => {
      if (known.has(o) || !this._ok(o)) return;
      const chain = this._chain(o);
      for (const n of chain) if (!this.nodes.has(n)) this.nodes.set(n, { snap: this._snap(n), moving: false });
      if (chain.some((n) => this.nodes.get(n).moving)) return;
      const rec = { o, chain, mask: o.layers.mask, mat: o.material, geo: o.geometry, ver: o.geometry.attributes.position.version, cast: o.castShadow, recv: o.receiveShadow, vis: true, gone: false };
      o.layers.mask = HID;
      this.parts.push(rec); this.dirty = true;
    });
  }

  // a part changed: twice within 3 s and it's left on its own (it's a moving or changing part); once, it's redrawn
  _changed(rec, now) {
    const t = this.changes.get(rec.o) || []; t.push(now); while (t.length && now - t[0] > 3000) t.shift(); this.changes.set(rec.o, t);
    if (t.length >= 3) this._free(rec); else this.dirty = true;
  }

  // every frame, before drawing
  update(car) {
    if (car !== this.car) { this.reset(); this.car = car; this.rescan = 0; }
    if (!car) return;
    const now = performance.now();
    if (--this.rescan <= 0) { this.rescan = 60; this._scan(); }   // (new parts: about once a second)
    // which joints moved (a wheel, the steering wheel, a door): every part on them drawn on its own from now on
    for (const [n, s] of this.nodes) if (!s.moving && !this._same(s.snap, n)) { s.moving = true; }
    for (const r of this.parts) {
      if (r.gone) continue;
      const o = r.o;
      // taken off the car (a wing snapped, a panel blown off), moved, or given another layer by the game
      let on = false; for (let p = o; p; p = p.parent) if (p === car) { on = true; break; }
      if (!on || o.layers.mask !== HID || r.chain.some((n) => this.nodes.get(n)?.moving)) { this._free(r); continue; }
      if (r.chain.length && r.chain[r.chain.length - 1].parent !== car) { this._free(r); continue; }
      let vis = true; for (const n of r.chain) if (!n.visible) { vis = false; break; }
      const ver = o.geometry.attributes.position?.version;
      if (vis !== r.vis || o.material !== r.mat || o.geometry !== r.geo || ver !== r.ver || o.castShadow !== r.cast || o.receiveShadow !== r.recv) {
        r.vis = vis; r.mat = o.material; r.geo = o.geometry; r.ver = ver; r.cast = o.castShadow; r.recv = o.receiveShadow;
        if (Array.isArray(o.material) || o.material.transparent || o.material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) { this._free(r); continue; }
        this._changed(r, now);
      }
    }
    if (this.dirty) this._build();
  }

  _build() {
    this.dirty = false;
    for (const p of this.proxies) { p.parent?.remove(p); p.geometry.dispose(); }
    this.proxies = [];
    const groups = new Map(), m4 = new THREE.Matrix4(), tmp = new THREE.Matrix4();
    for (const r of this.parts) {
      if (r.gone || !r.vis) continue;
      const g = r.o.geometry, names = Object.keys(g.attributes).sort(), sig = names.map((n) => n + g.attributes[n].itemSize).join(',');
      const key = r.o.material.uuid + '|' + r.o.castShadow + r.o.receiveShadow + '|' + sig;
      let G = groups.get(key); if (!G) groups.set(key, G = { mat: r.o.material, cast: r.o.castShadow, recv: r.o.receiveShadow, names, list: [] });
      G.list.push(r);
    }
    for (const G of groups.values()) {
      // (a part alone in its group: nothing gained, it's drawn as itself)
      if (G.list.length < 2) { for (const r of G.list) { r.o.layers.mask = r.mask; this.solo.add(r.o); r.gone = true; } continue; }
      let nV = 0, nI = 0;
      for (const r of G.list) { const g = r.o.geometry; nV += g.attributes.position.count; nI += g.index ? g.index.count : g.attributes.position.count; }
      const out = new THREE.BufferGeometry(), arrs = {};
      for (const n of G.names) { const a = G.list[0].o.geometry.attributes[n]; arrs[n] = new Float32Array(nV * a.itemSize); }
      const idx = nV > 65535 ? new Uint32Array(nI) : new Uint16Array(nI);
      let vo = 0, io = 0;
      const nm = new THREE.Matrix3(), v = new THREE.Vector3();
      for (const r of G.list) {
        const g = r.o.geometry, cnt = g.attributes.position.count;
        m4.identity(); for (let k = r.chain.length - 1; k >= 0; k--) { const n = r.chain[k]; n.updateMatrix(); m4.multiply(tmp.copy(n.matrix)); }
        nm.getNormalMatrix(m4);
        for (const n of G.names) {
          const a = g.attributes[n], s = a.itemSize, dst = arrs[n];
          for (let i = 0; i < cnt; i++) {
            if (n === 'position') { v.fromBufferAttribute(a, i).applyMatrix4(m4); dst[(vo + i) * 3] = v.x; dst[(vo + i) * 3 + 1] = v.y; dst[(vo + i) * 3 + 2] = v.z; }
            else if (n === 'normal') { v.fromBufferAttribute(a, i).applyMatrix3(nm).normalize(); dst[(vo + i) * 3] = v.x; dst[(vo + i) * 3 + 1] = v.y; dst[(vo + i) * 3 + 2] = v.z; }
            else if (n === 'tangent') { v.set(a.getX(i), a.getY(i), a.getZ(i)).transformDirection(m4); dst[(vo + i) * 4] = v.x; dst[(vo + i) * 4 + 1] = v.y; dst[(vo + i) * 4 + 2] = v.z; dst[(vo + i) * 4 + 3] = a.getW(i); }
            else for (let c = 0; c < s; c++) dst[(vo + i) * s + c] = a.getComponent(i, c);
          }
        }
        if (g.index) { const ia = g.index.array; for (let i = 0; i < ia.length; i++) idx[io + i] = ia[i] + vo; io += ia.length; }
        else { for (let i = 0; i < cnt; i++) idx[io + i] = vo + i; io += cnt; }
        vo += cnt;
      }
      for (const n of G.names) out.setAttribute(n, new THREE.BufferAttribute(arrs[n], G.list[0].o.geometry.attributes[n].itemSize));
      out.setIndex(new THREE.BufferAttribute(idx, 1));
      out.computeBoundingSphere(); out.computeBoundingBox();
      const p = new THREE.Mesh(out, G.mat); p.castShadow = G.cast; p.receiveShadow = G.recv; p.userData.batchProxy = true; p.matrixAutoUpdate = false;
      p.raycast = () => {};          // (rays find the real parts underneath instead)
      this.car.add(p); this.proxies.push(p);
      // (placed on the car this very frame: a new piece that's never moved is otherwise left at the world's centre
      // until the car itself next moves, so after a knock with the car stopped, parts went missing and it flashed)
      p.matrixWorld.multiplyMatrices(this.car.matrixWorld, p.matrix); p.matrixWorldNeedsUpdate = true;
    }
  }
}

// For a copy of the car (cloned): its parts back to being drawn as themselves, and no pieces
export function unbatchCopy(root) {
  const drop = [];
  root.traverse((o) => { if (o.userData.batchProxy) drop.push(o); else if (o.layers.mask === HID) o.layers.mask = 1; });
  for (const o of drop) o.parent.remove(o);
}
