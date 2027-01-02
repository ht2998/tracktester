// Trees, shrubs and tall grass, swaying in the wind.
//
// Each kind of plant is built once as a little 3D model (a trunk and a
// leafy crown made of lumpy blobs, a palm with drooping fronds, a bush, a
// clump of long grass), then drawn hundreds or thousands of times at once
// with "instancing" (one draw for all of them, each with its own position,
// turn, size and shade of green), so a whole forest stays quick.
//
// The wind bends them on the graphics card: the higher up a part is, the
// further it leans downwind, in gusts that roll across the ground, with a
// faster flutter on top (leaves and grass tips). Trees barely move, bushes
// a little, long grass a lot.
//
// Sepang gets a tropical mix: oil palms, broadleaf rainforest trees,
// bushes (some flowering pink, like bougainvillea) and tall grass. The test
// area gets broadleaf trees and conifers round its edges.
import * as THREE from 'three';
import { LodInstances } from './lod.js';

export const BUILD = 40;

// The same random numbers every time (so the forest is always the same)
function seeded(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Building the models: pieces are added into one list of triangles ---
class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; }
  // add a (non-indexed) geometry, moved by matrix m, coloured by colour(x, y, z)
  add(geo, m, colour) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const P = g.attributes?.position, N = g.attributes?.normal, U = g.attributes?.uv;
    if (!P || !P.array) return this;          // (nothing to add)
    const v = new THREE.Vector3(), n = new THREE.Vector3();
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) {
      v.set(P.array[i * 3], P.array[i * 3 + 1], P.array[i * 3 + 2]).applyMatrix4(m);
      if (N && N.array) n.set(N.array[i * 3], N.array[i * 3 + 1], N.array[i * 3 + 2]).applyMatrix3(nm).normalize();
      else n.set(0, 1, 0);
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(n.x, n.y, n.z);
      const c = colour(v.x, v.y, v.z);
      this.col.push(c.r, c.g, c.b);
      if (U && U.array) this.uv.push(U.array[i * 2], U.array[i * 2 + 1]); else this.uv.push(0.5, 0.5);
    }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere?.();
    return g;
  }
}
const M = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

// A lumpy leaf blob: a ball with its surface pushed in and out a little
function lumpyBall(rand, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const P = g.attributes?.position;
  if (P && P.array) {
    const seed = rand() * 10;
    for (let i = 0; i < P.count; i++) {
      const x = P.array[i * 3], y = P.array[i * 3 + 1], z = P.array[i * 3 + 2];
      const k = 1 + 0.16 * Math.sin(x * 4.1 + seed) * Math.sin(y * 3.7 + seed * 1.3) * Math.sin(z * 4.4 + seed * 0.7);
      P.array[i * 3] = x * k; P.array[i * 3 + 1] = y * k; P.array[i * 3 + 2] = z * k;
    }
  }
  return g;
}

const col = (hex) => new THREE.Color(hex);
const shade = (base, y, lo, hi, dark = 0.55) => base.clone().multiplyScalar(dark + (1 - dark) * Math.min(1, Math.max(0, (y - lo) / (hi - lo))));

// Broadleaf tree: a trunk flaring at its roots, kinking as it climbs, its
// boughs reaching out and up into a domed crown of leafy clumps (each its
// own shade of green, darker underneath and inside, lit on top)
function broadleaf(rand, { height = 9, leaf = 0x3f6b2a, simple = false } = {}) {
  const trunkB = new Builder(), leafB = new Builder();
  const bark = col(0x5a4632);
  const trunkH = height * 0.42;
  const lean = (rand() - 0.5) * 0.12, lean2 = (rand() - 0.5) * 0.12;
  // the root flare, then the trunk in two pieces with a slight kink
  trunkB.add(new THREE.CylinderGeometry(0.3, 0.52, 0.5, 9, 1), M(0, 0.25, 0), () => shade(bark, 0, 0, 1, 0.7));
  trunkB.add(new THREE.CylinderGeometry(0.25, 0.32, trunkH * 0.55, 9, 1), M(0, trunkH * 0.27 + 0.2, 0, 1, 1, 1, lean, 0, lean2), (x, y) => shade(bark, y, 0, trunkH, 0.75));
  const kx = Math.sin(lean2) * -trunkH * 0.5, kz = Math.sin(lean) * trunkH * 0.5;
  trunkB.add(new THREE.CylinderGeometry(0.18, 0.25, trunkH * 0.55, 8, 1), M(kx * 0.7, trunkH * 0.75 + 0.1, kz * 0.7, 1, 1, 1, -lean * 0.6, 0, -lean2 * 0.6), (x, y) => shade(bark, y, 0, trunkH, 0.75));
  const green = col(leaf);
  const crownY = trunkH + height * 0.24, crownR = height * 0.33;
  const blobs = simple ? 4 : 7 + Math.floor(rand() * 3);
  const tones = [green, green.clone().lerp(col(0x9ab04a), 0.14), green.clone().multiplyScalar(0.82), green.clone().lerp(col(0x6f9a2a), 0.2)];
  for (let k = 0; k < blobs; k++) {
    const a = (k / blobs) * Math.PI * 2 + rand() * 0.8;
    const up = k === 0 ? 1 : rand();                                  // (some clumps high in the dome, some round its rim)
    const off = k === 0 ? 0 : crownR * (0.5 + 0.35 * (1 - up));
    const r = crownR * (k === 0 ? 0.7 : 0.42 + rand() * 0.22);
    const bx = Math.sin(a) * off, by = crownY + (k === 0 ? crownR * 0.25 : (up - 0.35) * crownR * 0.8), bz = Math.cos(a) * off;
    const tone = tones[k % tones.length];
    leafB.add(lumpyBall(rand, simple ? 0 : 1), M(bx, by, bz, r, r * 0.78, r, 0, rand() * 6, 0),
      (x, y, z) => { const inner = Math.min(1, Math.hypot(x, z) / (crownR * 1.1)); return shade(tone, y, crownY - crownR * 0.9, crownY + crownR, 0.42 + 0.18 * inner); });
    // a bough from the trunk's top out to this clump (inside the leaves, so none stick out)
    if (!simple && k > 0 && k <= 4) {
      const sx = kx * 1.2, sy = trunkH, sz = kz * 1.2, dx = bx * 0.75 - sx, dy = by - r * 0.4 - sy, dz = bz * 0.75 - sz, L = Math.hypot(dx, dy, dz);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
      trunkB.add(new THREE.CylinderGeometry(0.05, 0.13, L, 6, 1).translate(0, L / 2, 0), new THREE.Matrix4().compose(new THREE.Vector3(sx, sy, sz), q, new THREE.Vector3(1, 1, 1)), () => bark);
    }
  }
  return { trunk: trunkB.build(), leaves: leafB.build() };
}


// =====================================================================
// GROWN TREES: each one grown from a seed, so no two are alike (studied off
// real tree models: a trunk that tapers and wanders, boughs spiralling out
// of it round the trunk, twigs off the boughs, and the leaves as clusters
// of leafy cards at the twigs' ends, filling an envelope the shape of the
// kind of tree). Kinds: oak (wide, low boughs), plane (tall, round), beech
// (dense dome), birch (slender, pale bark, hanging twigs), poplar (a tall
// column), pine (bare trunk, flat tiers at the top), rain (the tropical
// rainforest tree: tall, its crown a broad flat umbrella)
// =====================================================================
const SPECIES = {
  oak:    { h: [11, 16], crown: [0.32, 0.95], wide: 0.5, flat: 0.75, r0: 0.032, boughs: [7, 10], rise: 0.35, twigs: 4, cards: 7, card: 1.5, bark: 0x5a4a3a, leaf: [0x4b7a32, 0x557f36, 0x426f2c] },
  plane:  { h: [13, 18], crown: [0.36, 0.98], wide: 0.36, flat: 0.95, r0: 0.026, boughs: [7, 9], rise: 0.6, twigs: 4, cards: 6, card: 1.5, bark: 0x8b8670, leaf: [0x5a8a3a, 0x4f7f32] },
  beech:  { h: [11, 15], crown: [0.3, 0.98], wide: 0.4, flat: 0.85, r0: 0.026, boughs: [8, 11], rise: 0.5, twigs: 4, cards: 7, card: 1.4, bark: 0x7d7b72, leaf: [0x4f8034, 0x5b8b3a] },
  birch:  { h: [10, 14], crown: [0.3, 0.98], wide: 0.26, flat: 1.1, r0: 0.019, boughs: [8, 11], rise: 0.55, droop: 0.5, twigs: 3, cards: 5, card: 1.1, bark: 0xd8d4c8, leaf: [0x6a9a3e, 0x5e8f38] },
  poplar: { h: [15, 19], crown: [0.15, 0.99], wide: 0.13, flat: 1.0, r0: 0.022, boughs: [10, 13], rise: 0.85, twigs: 3, cards: 5, card: 1.2, bark: 0x6e6a5c, leaf: [0x4e7d30, 0x5a8836] },
  pine:   { h: [12, 18], crown: [0.55, 1.0], wide: 0.24, flat: 0.8, r0: 0.024, boughs: [9, 12], rise: 0.12, twigs: 3, cards: 4, card: 1.3, needles: true, bark: 0x6b4a34, leaf: [0x2f5230, 0x355a34] },
  rain:   { h: [18, 26], crown: [0.6, 1.0], wide: 0.42, flat: 0.45, r0: 0.024, boughs: [6, 8], rise: 0.4, twigs: 4, cards: 7, card: 1.8, bark: 0x7a6a56, leaf: [0x2f5a22, 0x3a6527, 0x2b5320] },
};
// the leaves' cards: a cluster of leaves drawn once (pale, so each tree's own green tints it)
let LEAF_TEX = null, NEEDLE_TEX = null;
function leafTexture(needles) {
  if (typeof document === 'undefined') return null;
  if (needles ? NEEDLE_TEX : LEAF_TEX) return needles ? NEEDLE_TEX : LEAF_TEX;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const rand = seeded(needles ? 77 : 33);
  g.clearRect(0, 0, 256, 256);
  if (needles) {
    for (let k = 0; k < 9; k++) {                                  // (twigs of needles, fanned)
      const a = -1.2 + k * 0.3, x0 = 128, y0 = 236, L = 150 + rand() * 60;
      for (let n = 0; n < 60; n++) {
        const t = n / 60, x = x0 + Math.sin(a) * L * t, y = y0 - Math.cos(a) * L * t, side = n % 2 ? 1 : -1, l = 18 * (1 - t * 0.5);
        const v = 170 + rand() * 70; g.strokeStyle = `rgb(${v * 0.85 | 0},${v | 0},${v * 0.8 | 0})`; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l * side + Math.sin(a) * l * 0.5, y + Math.sin(a) * l * side - Math.cos(a) * l * 0.5); g.stroke();
      }
    }
  } else {
    for (let n = 0; n < 70; n++) {                                  // (leaves, overlapping, every one turned its own way)
      const x = 30 + rand() * 196, y = 30 + rand() * 196, a = rand() * Math.PI * 2, L = 22 + rand() * 18, W = L * (0.42 + rand() * 0.18);
      const v = 150 + rand() * 105;
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = `rgb(${v * 0.86 | 0},${v | 0},${v * 0.78 | 0})`;
      g.beginPath(); g.moveTo(0, -L / 2); g.quadraticCurveTo(W, 0, 0, L / 2); g.quadraticCurveTo(-W, 0, 0, -L / 2); g.fill();
      g.strokeStyle = `rgba(0,0,0,0.18)`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -L / 2); g.lineTo(0, L / 2); g.stroke();
      g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (needles) NEEDLE_TEX = t; else LEAF_TEX = t;
  return t;
}
// a conifer's branch ring, as one picture wrapped round its shell: a solid mass of needles from the trunk outwards,
// breaking up into ragged sprays of needle tips along its outer edge (v = 1), so the shell's rim isn't a clean line
let CONE_TEX = null;
function coneTexture() {
  if (typeof document === 'undefined') return null;
  if (CONE_TEX) return CONE_TEX;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); const rand = seeded(91);
  g.fillStyle = 'rgb(190,200,180)'; g.fillRect(0, 0, 256, 84);
  for (let n = 0; n < 900; n++) { const x = rand() * 256, y = rand() * 128 * (0.55 + rand() * 0.45), l = 6 + rand() * 12, a = Math.PI / 2 + (rand() - 0.5) * 0.9, v = 150 + rand() * 100;
    g.strokeStyle = `rgb(${v * 0.85 | 0},${v | 0},${v * 0.8 | 0})`; g.lineWidth = 1.6;
    for (const ox of [-256, 0, 256]) { g.beginPath(); g.moveTo(x + ox, y); g.lineTo(x + ox + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; t.flipY = false;
  return (CONE_TEX = t);
}
// a tapered tube along a list of points (each with its radius)
function tube(B, pts, sides, colour) {
  const g = new THREE.BufferGeometry(), pos = [], idx = [], up = new THREE.Vector3(0, 1, 0);
  const t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  // (with its picture wrapped round it: a bark tile about every half metre round and 70 cm up, the seam's
  // column doubled so the picture doesn't smear across the last face)
  const uv = [], U = Math.max(1, Math.round(Math.PI * 2 * (pts[0]?.r || 0.2) / 0.5));
  let along = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)];
    if (i > 0) along += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y, p.z - pts[i - 1].z);
    t.set(q.x - o.x, q.y - o.y, q.z - o.z).normalize();
    a.copy(Math.abs(t.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).cross(t).normalize(); b.copy(t).cross(a);
    for (let k = 0; k <= sides; k++) { const ang = k / sides * Math.PI * 2, c = Math.cos(ang) * p.r, s = Math.sin(ang) * p.r; pos.push(p.x + a.x * c + b.x * s, p.y + a.y * c + b.y * s, p.z + a.z * c + b.z * s); uv.push(k / sides * U, along / 0.7); }
  }
  const C = sides + 1;
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < sides; k++) { const p0 = i * C + k, p1 = i * C + k + 1, q0 = p0 + C, q1 = p1 + C; idx.push(p0, p1, q0, p1, q1, q0); }   // (faces wound outward: they'd been inside out, so the far inside of each trunk was what showed, lit wrong)
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  B.add(g, new THREE.Matrix4(), colour);
}
const TREE_BARK = { oak: 'barkoak', beech: 'barkoak', poplar: 'barkoak', plane: 'barkeuc', birch: 'barkeuc', rain: 'barkeuc', pine: 'barkpine', cedar: 'barkcedar' };
function growTree(rand, kind, { lite = false } = {}) {
  const sp = SPECIES[kind], trunkB = new Builder(), leafB = new Builder();
  const H = sp.h[0] + rand() * (sp.h[1] - sp.h[0]) - 0.5, R = H * sp.wide * (0.85 + rand() * 0.3);
  const base = H * sp.crown[0], cy = (base + H) / 2, ry = (H - base) / 2 * sp.flat + (H - base) / 2 * (1 - sp.flat) * 0.5;
  const bark = col(sp.bark), leafCols = sp.leaf.map(col);
  const barkCol = (x, y) => shade(bark, y, 0, H, 0.6);
  // the trunk: tapering, wandering a little as it climbs, up into the crown
  const lean = [(rand() - 0.5) * 0.06, (rand() - 0.5) * 0.06], r0 = H * sp.r0 * (0.85 + rand() * 0.3);
  const trunk = [];
  const TN = lite ? 4 : 9, topY = kind === 'poplar' || kind === 'pine' ? H * 0.97 : H * 0.8;
  for (let i = 0; i <= TN; i++) {
    const t = i / TN, y = topY * t, w = Math.sin(t * 5 + rand()) * 0.08 * H * 0.02;
    trunk.push({ x: lean[0] * y + w, y, z: lean[1] * y + w * 0.6, r: r0 * (i === 0 ? 1.45 : 1 - t * 0.8) });
  }
  tube(trunkB, trunk, lite ? 5 : 8, barkCol);
  const trunkAt = (y) => { const t = Math.min(1, y / topY); const i = Math.min(TN - 1, Math.floor(t * TN)), f = t * TN - i; const a = trunk[i], b = trunk[i + 1]; return { x: a.x + (b.x - a.x) * f, y, z: a.z + (b.z - a.z) * f, r: a.r + (b.r - a.r) * f }; };
  // where the envelope's edge is, from its middle, in a direction
  const reach = (dx, dy, dz) => { const L = Math.hypot(dx / R, dy / ry, dz / R); return 1 / (L || 1); };
  const cards = [], boughs = [];
  const nB = Math.round((sp.boughs[0] + rand() * (sp.boughs[1] - sp.boughs[0])) * (lite ? 0.6 : 1));
  for (let k = 0; k < nB; k++) {
    const t = (k + 0.5) / nB, y0 = base + (topY - base) * (0.05 + 0.9 * t) * (kind === 'pine' ? 1 : 0.92);
    const ang = k * 2.39996 + rand() * 0.5, out = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
    const rise = sp.rise + (rand() - 0.5) * 0.25 + (kind === 'pine' ? -t * 0.1 : 0);
    const dir = out.clone().multiplyScalar(1).add(new THREE.Vector3(0, rise, 0)).normalize();
    const s = trunkAt(y0);
    // how far to the envelope's edge from here, along this way
    const ox = s.x, oy = s.y - cy, oz = s.z;
    let L = 0.3; while (L < H && Math.hypot((ox + dir.x * L) / R, (oy + dir.y * L) / ry, (oz + dir.z * L) / R) < 0.92) L += 0.25;
    L *= 0.8 + rand() * 0.2;
    const pts = [], BN = lite ? 3 : 6, br = Math.max(0.03, s.r * 0.55), bough = [];   // (bough: where its leaves are, for the far shape)
    // (a bough winds: arcing up then levelling out, wandering from side to side, a little kink at each joint)
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize(), arc = (0.6 + rand() * 0.8) * (kind === 'pine' ? 0.3 : 1);
    const wob = (rand() - 0.5) * 2, phase = rand() * 6.28;
    for (let i = 0; i <= BN; i++) {
      const u = i / BN, droop = (sp.droop || 0) * u * u * L * 0.25 + (kind === 'pine' ? u * u * L * 0.08 : 0);
      const up = Math.sin(u * Math.PI * 0.8) * L * 0.12 * arc, sway = Math.sin(u * Math.PI * 1.6 + phase) * L * 0.09 * wob * u;
      const kink = i > 0 && i < BN ? (rand() - 0.5) * L * 0.05 : 0;
      pts.push({ x: s.x + dir.x * L * u + side.x * (sway + kink), y: s.y + dir.y * L * u - droop + up + kink * 0.5, z: s.z + dir.z * L * u + side.z * (sway + kink), r: br * (1 - u * 0.8) });
    }
    tube(trunkB, pts, lite ? 3 : 5, barkCol);
    // twigs off the bough's outer part, each ending in a cluster of leaves
    const nT = lite ? 1 : sp.twigs;
    for (let j = 0; j < nT; j++) {
      const u = 0.45 + 0.55 * (j + rand() * 0.6) / nT, i = Math.min(BN - 1, Math.floor(u * BN)), f = u * BN - i;
      const p = { x: pts[i].x + (pts[i + 1].x - pts[i].x) * f, y: pts[i].y + (pts[i + 1].y - pts[i].y) * f, z: pts[i].z + (pts[i + 1].z - pts[i].z) * f };
      const tw = new THREE.Vector3(rand() - 0.5, (rand() - 0.3) * 0.8 - (sp.droop || 0) * 0.6, rand() - 0.5).normalize().add(dir).normalize(), tl = L * (0.25 + rand() * 0.2);
      const end = { x: p.x + tw.x * tl, y: p.y + tw.y * tl, z: p.z + tw.z * tl };
      // (a twig kinks halfway; leaves along it, not a fan at its end)
      const mid = { x: (p.x + end.x) / 2 + (rand() - 0.5) * tl * 0.3, y: (p.y + end.y) / 2 + (rand() - 0.3) * tl * 0.2, z: (p.z + end.z) / 2 + (rand() - 0.5) * tl * 0.3 };
      if (!lite && j === 0) tube(trunkB, [{ ...p, r: br * 0.35 }, { ...mid, r: br * 0.22 }, { ...end, r: br * 0.12 }], 3, barkCol);   // (one twig per bough drawn; the rest hidden in the leaves anyway)
      const along = [0.4, 0.75, 1].map((t) => {
        const a = t < 0.5 ? t * 2 : (t - 0.5) * 2, A = t < 0.5 ? p : mid, B = t < 0.5 ? mid : end;
        return { x: A.x + (B.x - A.x) * a, y: A.y + (B.y - A.y) * a, z: A.z + (B.z - A.z) * a, d: tw };
      });
      cards.push(...along);
      bough.push(...along);
    }
    // (and along the bough's outer part)
    for (const i of [Math.round(BN * 0.6), Math.round(BN * 0.8), BN]) { cards.push({ ...pts[i], d: dir }); bough.push(pts[i]); }
    boughs.push(bough);
  }
  if (kind === 'poplar' || kind === 'pine') cards.push(trunk[TN]);
  // the leaves: at each cluster point a few cards, turned every way, each its own green; darker
  // low and inside the crown, lit on top and at its rim
  const quad = new THREE.PlaneGeometry(1, 1);
  // (and for the middle distance: a third as many leaves, each a bigger 2-triangle diamond)
  const midB = new Builder(), diamond = new THREE.PlaneGeometry(1, 1).rotateZ(Math.PI / 4);
  let cardNo = 0;
  for (const c of cards) {
    const n = Math.max(1, Math.round(sp.cards * (lite ? 0.5 : 1) * (0.6 + rand() * 0.6) / 3.5));     // (spots all along the branches, a few leaves at each)
    for (let m = 0; m < n; m++) {
      const sz = sp.card * 1.4 * (0.75 + rand() * 0.5) * (lite ? 1.4 : 1);
      const px = c.x + (rand() - 0.5) * sz * 0.6, py = c.y + (rand() - 0.5) * sz * 0.5, pz = c.z + (rand() - 0.5) * sz * 0.6;
      const tone = leafCols[Math.floor(rand() * leafCols.length)];
      // (lying along its branch, tilted a little, rather than spun every way into a star)
      const yaw = c.d ? Math.atan2(c.d.x, c.d.z) + (rand() - 0.5) * 1.0 : rand() * Math.PI * 2;
      const mtx = M(px, py, pz, sz, sz, sz, (rand() - 0.5) * 1.3, yaw, (rand() - 0.5) * 0.8);
      leafB.add(quad, mtx, (x, y, z) => { const rim = Math.min(1, Math.hypot(x / R, (y - cy) / ry, z / R)); return shade(tone, y, base - 1, H, 0.45 + 0.35 * rim); });
      if (cardNo++ % 3 === 0) midB.add(diamond, mtx.clone().multiply(new THREE.Matrix4().makeScale(1.75, 1.75, 1.75)), (x, y, z) => { const rim = Math.min(1, Math.hypot(x / R, (y - cy) / ry, z / R)); return shade(tone, y, base - 1, H, 0.45 + 0.35 * rim); });
    }
  }
  // the simple shape, for far off: the trunk and the crown as one blob, in the tree's own colours
  // (far off: still a rough tree, not a ball on a post. The trunk runs up into the crown, and each
  // bough's leaves become one low blob, sitting where they are and as big as they spread, so the
  // far tree keeps the near one's shape; ~100 triangles. Turned by the tree's own size, not a new
  // random number, so every tree after it grows just as before)
  const far = new Builder(), lg = leafCols[0], spin = (H * 7.31 + R * 3.7) % (Math.PI * 2);
  const fT = base + (cy - base) * 0.6;            // (the trunk up into the crown, hidden above that)
  far.add(new THREE.CylinderGeometry(r0 * 0.45, r0 * 1.2, fT, 5, 1), M(0, fT / 2, 0), () => bark);
  // (each a 20-sided ball shaded smooth, so it reads as a soft clump of leaves, not a faceted crystal)
  const blob = new THREE.IcosahedronGeometry(1, 0), crown = (x, y) => shade(lg, y, base, H, 0.5);
  { const P = blob.attributes.position, N = blob.attributes.normal; for (let k = 0; k < P.count; k++) { const v = new THREE.Vector3().fromBufferAttribute(P, k).normalize(); N.setXYZ(k, v.x, v.y, v.z); } }
  boughs.forEach((b, k) => {
    const c = b.reduce((a, p) => ({ x: a.x + p.x / b.length, y: a.y + p.y / b.length, z: a.z + p.z / b.length }), { x: 0, y: 0, z: 0 });
    const spread = (Math.max(...b.map((p) => Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z))) + sp.card * 0.9) * 1.4;   // (as far as its leaves reach, cards and all)
    far.add(blob, M(c.x, c.y, c.z, spread, spread * 0.75, spread, 0.3, spin + k * 2.4, 0.2), crown);
  });
  return { trunk: trunkB.build(), leaves: leafB.build(), mid: midB.build(), needles: !!sp.needles, height: H, simple: far.build(), bark: TREE_BARK[kind] || 'barkoak' };
}

// CONIFERS, as they grow on the hills round Suzuka: Japanese cedar (sugi: tall and narrow, a spire) and hinoki
// cypress (a broader, denser cone). One straight trunk all the way up, and the foliage as a stack of shells, each a
// ring of branches: a wide, shallow, drooping cone like a lampshade, its edge ragged with needles (the needle picture
// cuts it out), each turned and tilted a little its own way, smaller towards the top; darker in by the trunk, lighter
// at the tips. A few hundred triangles a tree
function growConifer(rand, kind, { lite = false } = {}) {
  const cedar = kind === 'cedar';
  const H = (cedar ? 16 : 12) + rand() * (cedar ? 8 : 6), R = H * (cedar ? 0.15 : 0.22) * (0.85 + rand() * 0.3);
  const base = H * (cedar ? 0.3 : 0.2), r0 = H * (cedar ? 0.02 : 0.022);
  const trunkB = new Builder(), leafB = new Builder(), midB = new Builder(), far = new Builder();
  const bark = col(cedar ? 0x7a4c34 : 0x6b4c38), tone = col(cedar ? 0x2d4a29 : 0x34552f), deep = col(cedar ? 0x142212 : 0x182915);
  const lean = [(rand() - 0.5) * 0.03, (rand() - 0.5) * 0.03], trunk = [];
  for (let i = 0; i <= (lite ? 3 : 6); i++) { const t = i / (lite ? 3 : 6), y = H * 0.98 * t; trunk.push({ x: lean[0] * y, y, z: lean[1] * y, r: r0 * (i === 0 ? 1.45 : 1 - t * 0.85) }); }
  tube(trunkB, trunk, lite ? 5 : 7, (x, y) => shade(bark, y, 0, H, 0.7));
  const N = lite ? 6 : cedar ? 12 : 9, S = lite ? 7 : 10;
  // (one shell: rings from the trunk out to the drooping tips, needles round its edge)
  const shellGeo = (Rk, h, segs) => {
    const rings = [[0.1, h * 0.85], [0.62, h * 0.32], [1, -h * 0.12]], pos = [], uv = [], idx = [];
    rings.forEach(([f, y], ri) => { for (let j = 0; j <= segs; j++) { const a = j / segs * Math.PI * 2, wob = 1 + 0.12 * Math.sin(a * 3 + Rk * 7); pos.push(Math.cos(a) * Rk * f * (ri === 2 ? wob : 1), y, Math.sin(a) * Rk * f * (ri === 2 ? wob : 1)); uv.push(j / segs * Math.max(2, Math.round(Rk)), ri / 2); } });
    for (let ri = 0; ri < 2; ri++) for (let j = 0; j < segs; j++) { const a = ri * (segs + 1) + j, b = a + segs + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  // (near: each tier is 5-7 separate boughs radiating from the trunk, not one closed ring: each droops 12-20
  // degrees, its tip turning up a little, each at its own angle and height, so light and sky show between them)
  const boughsGeo = (Rk, h) => {
    const n = 5 + Math.floor(rand() * 3), pos = [], uv = [], idx = [], ST = 4;
    for (let j = 0; j < n; j++) {
      const ang = (j + 0.5) / n * Math.PI * 2 + (rand() - 0.5) * 0.63, dy = (rand() - 0.5) * 0.5;
      const droop = -(0.21 + rand() * 0.14), up = 0.1, L = Rk * (0.85 + rand() * 0.3), W = Math.min(L * 0.9, 2 * Math.PI * Rk / n * 0.8);
      const cx = Math.cos(ang), cz = Math.sin(ang), sx = -cz, sz = cx;
      let px = 0, py = h * 0.35 + dy, pz = 0;
      for (let st = 0; st <= ST; st++) {
        const f = st / ST, slope = droop + (f > 0.7 ? up * (f - 0.7) / 0.3 * 3 : 0);
        if (st > 0) { const seg = L / ST; px += cx * seg * Math.cos(slope); pz += cz * seg * Math.cos(slope); py += seg * Math.sin(slope); }
        const w = W * (0.18 + 0.82 * Math.sin(Math.PI * Math.min(1, 0.12 + f * 0.95))) / 2, rise = w * 0.22;
        pos.push(px - sx * w, py, pz - sz * w, px, py + rise, pz, px + sx * w, py, pz + sz * w);
        const U = Math.max(1, Math.round(W));
        uv.push(0, f, U * 0.5, f, U, f);
      }
      const b0 = j * (ST + 1) * 3;
      for (let st = 0; st < ST; st++) for (let c = 0; c < 2; c++) { const a = b0 + st * 3 + c, b = a + 3; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  // (some keep a ragged low skirt of boughs, 0.6-1.1 m off the ground, darker inside)
  if (!lite && rand() < 0.4) {
    const y = 0.6 + rand() * 0.5, Rk = R * (1.05 + rand() * 0.25), mtx = M(lean[0] * y, y, lean[1] * y, 1, 1, 1, 0, rand() * Math.PI * 2, 0);
    leafB.add(boughsGeo(Rk, 0.6), mtx, (x, yy, z) => { const r = Math.min(1, Math.hypot(x, z) / Rk); return deep.clone().lerp(tone, 0.15 + 0.85 * r).multiplyScalar(0.7); });
  }
  for (let k = 0; k < N; k++) {
    const t = k / (N - 1), y = base + (H * 0.95 - base) * t;
    const Rk = R * Math.pow(1 - t * 0.92, cedar ? 1.05 : 0.8) * (0.85 + rand() * 0.3) + 0.3, h = (H - base) / N * 1.7;
    const mtx = M(lean[0] * y, y, lean[1] * y, 1, 1, 1, (rand() - 0.5) * 0.18, rand() * Math.PI * 2, (rand() - 0.5) * 0.18);
    const colour = (x, yy, z) => { const r = Math.min(1, Math.hypot(x - lean[0] * y, z - lean[1] * y) / Rk); return deep.clone().lerp(tone, 0.25 + 0.75 * r).multiplyScalar(0.8 + 0.25 * t); };
    leafB.add(lite ? shellGeo(Rk, h, S) : boughsGeo(Rk, h), mtx, colour);
    if (k % 2 === 0) midB.add(shellGeo(Rk * 1.08, h * 1.6, 6), mtx, colour);
  }
  // (far off: the trunk and one cone over it, in its colours)
  far.add(new THREE.CylinderGeometry(r0 * 0.6, r0 * 1.2, base + 1, 5, 1), M(0, (base + 1) / 2, 0), () => bark);
  far.add(new THREE.ConeGeometry(R * 1.05, H - base + 0.6, 7, 1), M(0, base + (H - base) / 2, 0), (x, y) => shade(tone, y, base, H, 0.6));
  return { trunk: trunkB.build(), leaves: leafB.build(), mid: midB.build(), needles: true, cone: true, height: H, simple: far.build(), bark: cedar ? 'barkcedar' : 'barkpine' };
}

// Conifer: a straight trunk under stacked cones
function conifer(rand, { height = 11 } = {}) {
  const trunkB = new Builder(), leafB = new Builder();
  const bark = col(0x4e3b2b), green = col(0x2c4f2e);
  trunkB.add(new THREE.CylinderGeometry(0.12, 0.28, height * 0.35, 7, 1), M(0, height * 0.175, 0), () => bark);
  for (let k = 0; k < 4; k++) {
    const y = height * (0.25 + k * 0.18), r = height * (0.24 - k * 0.045);
    leafB.add(new THREE.ConeGeometry(r, height * 0.32, 9, 1), M(0, y + height * 0.16, 0, 1, 1, 1, 0, rand() * 6, 0),
      (x, yy) => shade(green, yy, height * 0.2, height, 0.55));
  }
  return { trunk: trunkB.build(), leaves: leafB.build() };
}

// Oil palm: a rough, slightly leaning trunk and a crown of long drooping fronds
// Palm (studied off a real palm model): a trunk flaring at its foot and tapering up,
// wrapped in the stubs of old fronds; at the top a crown of long arching fronds, each a
// curved stalk with its leaflets hanging either side (a drawn, see-through texture),
// the young ones standing up, the old ones drooping. Limits: trunk 5-8.5 m, fronds 3.2-5 m
let FROND_TEX = null;
function frondTexture() {
  if (typeof document === 'undefined') return null;
  if (FROND_TEX) return FROND_TEX;
  const c = document.createElement('canvas'); c.width = 128; c.height = 512; const g = c.getContext('2d');
  const rand = seeded(91);
  g.clearRect(0, 0, 128, 512);
  for (let y = 6; y < 506; y += 5) {                                // (leaflets both sides of the stalk, longest mid-frond)
    const t = y / 512, L = 58 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05)) * (0.8 + rand() * 0.3);
    for (const side of [-1, 1]) {
      const v = 150 + rand() * 90; g.strokeStyle = `rgb(${v * 0.85 | 0},${v | 0},${v * 0.7 | 0})`; g.lineWidth = 3.2;
      g.beginPath(); g.moveTo(64, y); g.quadraticCurveTo(64 + side * L * 0.6, y + 6, 64 + side * L, y + 22 + rand() * 8); g.stroke();
    }
  }
  g.strokeStyle = 'rgb(150,140,95)'; g.lineWidth = 4; g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 512); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (FROND_TEX = t);
}
function palm(rand, { height = 8, simple = false } = {}) {
  const trunkB = new Builder(), leafB = new Builder();
  const bark = col(0x6b5a44), boot = col(0x7a6a46), greens = [col(0x4f7a2c), col(0x5a8432), col(0x46702a)];
  const H = Math.min(8.5, Math.max(5, height * (0.85 + rand() * 0.25))) - 0.5;   // (half a metre shorter)
  const lean = [(rand() - 0.5) * 0.08, (rand() - 0.5) * 0.08];
  // the trunk: flared foot, tapering, leaning a touch and curving back up
  const pts = [], TN = simple ? 4 : 10;
  for (let i = 0; i <= TN; i++) { const t = i / TN, y = H * t; pts.push({ x: lean[0] * y - lean[0] * y * t * 0.5, y, z: lean[1] * y - lean[1] * y * t * 0.5, r: 0.36 * (i === 0 ? 1.9 : 1 - t * 0.55) + (t < 0.15 ? 0.25 * (1 - t / 0.15) : 0) }); }
  tube(trunkB, pts, simple ? 6 : 9, (x, y) => shade(bark, y, 0, H, 0.7));
  const top = pts[TN];
  // the stubs of old fronds, spiralling up the trunk (its rough coat)
  if (!simple) for (let k = 0; k < 26; k++) {
    const t = 0.25 + 0.72 * k / 26, p = pts[Math.round(t * TN)], a = k * 2.39996;
    trunkB.add(new THREE.ConeGeometry(0.09, 0.45, 4, 1), M(p.x + Math.cos(a) * p.r, p.y, p.z + Math.sin(a) * p.r, 1, 1, 1, Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7), () => boot);
  }
  // the crown: fronds round the top, the young ones up, the old ones drooping
  const nF = simple ? 9 : 16 + Math.floor(rand() * 6);
  const midB = new Builder();          // (the middle distance: every other frond, in fewer pieces)
  for (let f = 0; f < nF; f++) {
    const a = f * 2.39996 + rand() * 0.3, age = f / nF;                    // (0: youngest, at the top; 1: oldest, lowest)
    const len = 3.2 + rand() * 1.8, rise = 0.9 - age * 1.5 + (rand() - 0.5) * 0.3;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    const frond = (N) => {
    const pos = [], uv = [], idx = [];
    let p = new THREE.Vector3(top.x, top.y - age * 0.4, top.z), pitch = rise;
    for (let i = 0; i <= N; i++) {
      const t = i / N, w = 0.55 * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.08)), fold = 0.25;
      for (const sd of [-1, 1]) { pos.push(p.x + side.x * w * sd, p.y - w * fold, p.z + side.z * w * sd); uv.push(sd < 0 ? 0 : 1, t); }
      pos.push(p.x, p.y, p.z); uv.push(0.5, t);
      const step = len / N; pitch -= (0.35 + age * 0.25) / N * 2;             // (arching over, the old ones more)
      p = p.clone().add(out.clone().multiplyScalar(Math.cos(pitch) * step)).add(new THREE.Vector3(0, Math.sin(pitch) * step, 0));
    }
    for (let i = 0; i < N; i++) { const a0 = i * 3, b0 = a0 + 3; idx.push(a0, b0, a0 + 2, a0 + 2, b0, b0 + 2, a0 + 2, b0 + 2, a0 + 1, a0 + 1, b0 + 2, b0 + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return g; };
    const g = frond(simple ? 3 : 7);
    const tone = greens[f % greens.length].clone().multiplyScalar(1 - age * 0.25);
    leafB.add(g, new THREE.Matrix4(), (x, y) => shade(tone, y, H - 3, H + 1, 0.6));
    if (f % 2 === 0) midB.add(frond(2), new THREE.Matrix4(), (x, y) => shade(tone, y, H - 3, H + 1, 0.6));
  }
  const far = new Builder(), g0 = greens[0];
  far.add(new THREE.CylinderGeometry(0.22, 0.42, H, 5, 1), M(0, H / 2, 0), () => bark);
  for (let f = 0; f < 6; f++) { const a = f / 6 * Math.PI * 2; far.add(new THREE.ConeGeometry(0.5, 4, 3, 1), M(Math.cos(a) * 1.8, H - 0.3, Math.sin(a) * 1.8, 1, 1, 0.3, 0, -a, Math.PI / 2 + 0.25), () => g0); }
  return { trunk: trunkB.build(), leaves: leafB.build(), mid: midB.build(), frond: true, height: H, simple: far.build() };
}

// A bush: a few lumpy blobs close to the ground
function shrub(rand, { size = 1.2, leaf = 0x3d6a2c, flowers = null } = {}) {
  const b = new Builder(), cardsB = new Builder(), quad = new THREE.PlaneGeometry(1, 1);
  const green = col(leaf), pink = flowers ? col(flowers) : null;
  const n = 5 + Math.floor(rand() * 3);
  const tones = [green, green.clone().lerp(col(0x9ab04a), 0.16), green.clone().multiplyScalar(0.8)];
  for (let k = 0; k < n; k++) {
    const a = rand() * Math.PI * 2, d = rand() * size * 0.55;
    const r = size * (0.3 + rand() * 0.24);
    const tone = tones[k % 3];
    // (a dark core, shrunk inside, so you don't see through the leaves to the ground...)
    const bx = Math.sin(a) * d, by = r * 0.7, bz = Math.cos(a) * d;
    b.add(lumpyBall(rand, 0), M(bx, by * 0.9, bz, r * 0.5, r * 0.42, r * 0.5), (x, y) => shade(tone.clone().multiplyScalar(0.25), y, 0, size * 1.1, 0.45));
    // (...and leaves all over it: cards of the trees' leaf picture, lying round its upper side, so it reads as
    // a leafy bush, not a lump of green plasticine)
    const nc = 15 + Math.floor(rand() * 5);
    for (let c = 0; c < nc; c++) {
      const th = rand() * Math.PI * 2, ph = rand() * 1.95;      // (from the top down to a little below the middle)
      const ux = Math.sin(ph) * Math.cos(th), uy = Math.cos(ph), uz = Math.sin(ph) * Math.sin(th);
      const sz = r * (0.8 + rand() * 0.5);
      const mtx = M(bx + ux * r * 0.7, Math.max(sz * 0.3, by + uy * r * 0.55), bz + uz * r * 0.7, sz, sz, sz, (rand() - 0.5) * 1.6, rand() * Math.PI * 2, (rand() - 0.5) * 1.2);
      cardsB.add(quad, mtx, (x, y, z) => {
        if (pink && Math.sin(x * 9.1) * Math.sin(z * 8.3) * Math.sin(y * 7.7) > 0.25) return pink;   // patches of flowers
        return shade(tone, y, 0, size * 1.1, 0.5);
      });
    }
  }
  return { core: b.build(), cards: cardsB.build(), bush: true };
}

// A clump of long grass: thin blades fanning out from the middle
function tallGrass(rand) {
  const b = new Builder();
  const base = col(0x4f6e2c), tip = col(0x93a85a);     // (green, a touch paler at the tips: was straw-coloured)
  const blades = 30;
  for (let k = 0; k < blades; k++) {
    const a = rand() * Math.PI * 2, lean = 0.15 + rand() * 0.4;
    const h = 0.45 + rand() * 0.6, w = 0.022 + rand() * 0.01;
    const r0 = rand() * 0.14;
    const x0 = Math.sin(a) * r0, z0 = Math.cos(a) * r0;
    // (up, then curving over toward its tip)
    const xm = x0 + Math.sin(a) * lean * h * 0.35, zm = z0 + Math.cos(a) * lean * h * 0.35, hm = h * 0.6;
    const x1 = x0 + Math.sin(a) * lean * h * 1.3, z1 = z0 + Math.cos(a) * lean * h * 1.3, h1 = h * 0.92;
    const sx = Math.cos(a) * w, sz = -Math.sin(a) * w;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      x0 - sx, 0, z0 - sz, x0 + sx, 0, z0 + sz, xm + sx * 0.7, hm, zm + sz * 0.7,
      x0 - sx, 0, z0 - sz, xm + sx * 0.7, hm, zm + sz * 0.7, xm - sx * 0.7, hm, zm - sz * 0.7,
      xm - sx * 0.7, hm, zm - sz * 0.7, xm + sx * 0.7, hm, zm + sz * 0.7, x1, h1, z1], 3));
    g.computeVertexNormals?.();
    b.add(g, new THREE.Matrix4(), (x, y) => base.clone().lerp(tip, Math.min(1, y / 0.9)));
  }
  return b.build();
}

// The swaying, on the graphics card. sway: how far a part leans per metre
// of height squared, per m/s of wind; flutter: the quick shiver on top.
// THE DETAIL BY DISTANCE: where the camera is (set every frame), and how far off a tree
// is still drawn in full; beyond that it's a simple shape (a trunk and a blob of crown in
// its colours), there but not in detail, until you come close enough to see the detail
export const FLORA_CAM = { value: new THREE.Vector3() };
// (how far: set by the game to most of the way into the fog, where the view fades out, so the
// simple shapes are only out where you can't make out a tree anyway)
export const FLORA_LOD = { value: 380 };
// A CROWN'S NORMALS: each leaf turned to face out from the middle of the crown (a little of its own angle kept), so
// the light falls on a tree as on a rounded crown, not leaf by leaf at random. Done once per shape
// (drawn into the shadow only: nothing in the picture itself)
const SHADOW_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

// FLAT TREES FOR THE DISTANCE: each kind of tree photographed once, while the track loads, from eight sides
// round it (a strip of eight pictures), and far off drawn as one upright card that always faces the camera,
// showing the picture taken from the side you're looking at it from, blended into the next as you move round
// it (no snapping from one to the other). Two triangles a tree instead of hundreds
const IMPOSTOR_VIEWS = 8;
const _impCache = new Map();
function impostorFor(renderer, model, leafMat, trunkMat, low) {
  if (_impCache.has(model)) return _impCache.get(model);
  const geos = [[model.trunk, trunkMat], [model.leaves, leafMat]].filter(([g]) => g);
  const box = new THREE.Box3();
  for (const [g] of geos) { if (!g.boundingBox) g.computeBoundingBox(); box.union(g.boundingBox); }
  const R = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) * 1.04, H = box.max.y * 1.02;
  const N = IMPOSTOR_VIEWS, S = low ? 128 : 384, SH = Math.max(32, Math.min(1024, Math.round(S * H / (2 * R))));
  const sc = new THREE.Scene();
  for (const [g, m] of geos) sc.add(new THREE.Mesh(g, m));
  sc.add(new THREE.AmbientLight(0xffffff, Math.PI * 0.8));
  const dl = new THREE.DirectionalLight(0xffffff, Math.PI * 0.55); dl.position.set(0.3, 1, 0.2); sc.add(dl);
  const rt = new THREE.WebGLRenderTarget(S * N, SH, { depthBuffer: true });
  rt.texture.colorSpace = THREE.SRGBColorSpace; rt.texture.generateMipmaps = true;
  rt.texture.minFilter = THREE.LinearMipmapLinearFilter; rt.texture.magFilter = THREE.LinearFilter;
  const cam = new THREE.OrthographicCamera(-R, R, H, 0, 0.1, R * 4 + 10);
  const keepRT = renderer.getRenderTarget(), keepCol = renderer.getClearColor(new THREE.Color()), keepA = renderer.getClearAlpha();
  const keepShadow = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
  // (cleared to a leaf green, see-through: the soft edges of the pictures fade to green, not to a dark rim)
  renderer.setClearColor(0x3d5a2c, 0); rt.scissorTest = false; renderer.setRenderTarget(rt); renderer.clear();
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2;
    cam.position.set(Math.sin(a) * (R * 2 + 5), 0, Math.cos(a) * (R * 2 + 5)); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    rt.viewport.set(i * S, 0, S, SH); rt.scissor.set(i * S, 0, S, SH); rt.scissorTest = true;
    renderer.setRenderTarget(rt); renderer.render(sc, cam);
  }
  rt.scissorTest = false;
  renderer.setRenderTarget(keepRT); renderer.setClearColor(keepCol, keepA); renderer.shadowMap.autoUpdate = keepShadow;
  // the card: a metre wide and high, its foot in the middle of its bottom edge (sized and turned in the shader),
  // TRIMMED to the tree's outline: the see-through corners round a crown are cut away, so the phone doesn't
  // work through thousands of empty pixels per tree (looks identical, draws much less)
  const geo = trimmedCard(renderer, rt, S, SH, N);
  const mat = new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.5, roughness: 0.9, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uImpR = { value: R }; shader.uniforms.uImpH = { value: H };
    shader.vertexShader = 'uniform float uImpR; uniform float uImpH;\nvarying float vFrame; varying vec2 vImpUv;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec3 iO = vec3(0.0), iX = vec3(1.0, 0.0, 0.0), iY = vec3(0.0, 1.0, 0.0);
      #ifdef USE_INSTANCING
        iO = instanceMatrix[3].xyz; iX = instanceMatrix[0].xyz; iY = instanceMatrix[1].xyz;
      #endif
      vec3 oW = (modelMatrix * vec4(iO, 1.0)).xyz;
      vec2 toC = cameraPosition.xz - oW.xz; toC = toC / max(length(toC), 1e-4);
      #ifdef IMP_FIXED
        // (a fixed board facing the way it was set, not turning after you: the treeline's rows)
        #ifdef USE_INSTANCING
          toC = normalize(instanceMatrix[2].xz + vec2(1e-5));
        #endif
      #endif
      float sX = length(iX), sY = length(iY), yaw = atan(-iX.z, iX.x);
      vec3 pW = oW + vec3(toC.y, 0.0, -toC.x) * position.x * 2.0 * uImpR * sX + vec3(0.0, position.y * uImpH * sY, 0.0);
      vFrame = fract((atan(toC.x, toC.y) - yaw) / 6.2831853) * ${N}.0;
      #ifdef IMP_FIXED
        vFrame = floor(fract(sin(dot(oW.xz, vec2(12.9898, 78.233))) * 43758.5453) * ${N}.0);   // (each board one of the eight views, picked by where it stands)
      #endif
      vImpUv = uv;
      vec4 mvPosition = viewMatrix * vec4(pW, 1.0);
      gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = 'varying float vFrame; varying vec2 vImpUv;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      { float f0 = floor(vFrame), t = vFrame - f0, f1 = mod(f0 + 1.0, ${N}.0);
        vec4 c0 = texture2D(map, vec2((mod(f0, ${N}.0) + vImpUv.x) / ${N}.0, vImpUv.y));
        vec4 c1 = texture2D(map, vec2((f1 + vImpUv.x) / ${N}.0, vImpUv.y));
        diffuseColor *= mix(c0, c1, t); }`).replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);   // (lit as the ground round it is: from above)`)
      // (the far trees glow against the sun too, like the near ones, so the woods match)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
      #if NUM_DIR_LIGHTS > 0
      { float back = pow(clamp(dot(geometryViewDir, -directLight.direction), 0.0, 1.0), 4.0);
        float low = 1.0 - 0.6 * clamp(dot(directLight.direction, normal), 0.0, 1.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.25, 1.0, 0.42) * directLight.color * back * low * 0.5; }
      #endif`);
  };
  mat.customProgramCacheKey = () => 'tt-impostor-g-' + N;
  // (the same, as fixed boards)
  const matFixed = mat.clone(); matFixed.onBeforeCompile = mat.onBeforeCompile; matFixed.defines = { IMP_FIXED: '' }; matFixed.customProgramCacheKey = () => 'tt-impostor-fixed-g-' + N;
  const out = { geo, mat, matFixed };
  _impCache.set(model, out);
  return out;
}
// The outline of every view of the tree, read back once at load, as a stack of bands from the foot up; each band
// as wide as the widest leaf in it (and the ones next to it, with a margin for the blur of far, small pictures)
function trimmedCard(renderer, rt, S, SH, N) {
  const quad = () => { const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  let px;
  try { px = new Uint8Array(S * N * SH * 4); renderer.readRenderTargetPixels(rt, 0, 0, S * N, SH, px); } catch (e) { return quad(); }
  const lo = new Float32Array(SH).fill(2), hi = new Float32Array(SH).fill(-1);
  let top = -1;
  for (let y = 0; y < SH; y++) {
    const row = y * S * N * 4;
    for (let x = 0; x < S * N; x++) if (px[row + x * 4 + 3] > 20) {
      const u = (x % S) / S; if (u < lo[y]) lo[y] = u; if (u + 1 / S > hi[y]) hi[y] = u + 1 / S; top = y;
    }
  }
  if (top < 0) return quad();
  const B = 10, Ytop = Math.min(1, (top + 1) / SH + 0.02), pad = 0.035, eL = [], eR = [];
  for (let k = 0; k < B; k++) {   // (each band's left and right reach)
    const y0 = Math.floor(k / B * Ytop * SH), y1 = Math.min(SH - 1, Math.ceil((k + 1) / B * Ytop * SH));
    let l = 2, r = -1;
    for (let y = y0; y <= y1; y++) { if (lo[y] < l) l = lo[y]; if (hi[y] > r) r = hi[y]; }
    if (r < l) { l = 0.5; r = 0.5; }
    eL.push(l); eR.push(r);
  }
  const P = [], U = [], Nn = [], I = [];
  for (let k = 0; k <= B; k++) {   // (a level covers the bands either side of it, so the straight edge between never cuts a leaf)
    const a = Math.max(0, k - 1), c = Math.min(B - 1, k);
    const l = Math.max(0, Math.min(eL[a], eL[c]) - pad), r = Math.min(1, Math.max(eR[a], eR[c]) + pad), v = k / B * Ytop;
    P.push(l - 0.5, v, 0, r - 0.5, v, 0); U.push(l, v, r, v); Nn.push(0, 0, 1, 0, 0, 1);
    if (k) { const i = 2 * k; I.push(i - 2, i - 1, i + 1, i - 2, i + 1, i); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  g.setIndex(I);
  let area = 0; for (let k = 0; k < B; k++) area += ((P[k * 6 + 3] - P[k * 6]) + (P[k * 6 + 9] - P[k * 6 + 6])) / 2 * (Ytop / B);
  g.userData.cardArea = area;   // (the share of the old square card still drawn)
  return g;
}
function crownNormals(g) {
  if (!g || g.userData.crown) return g; g.userData.crown = true;
  const P = g.attributes.position, N = g.attributes.normal; if (!P || !N) return g;
  g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3());
  const half = g.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.set((P.getX(i) - c.x) / (half.x || 1), (P.getY(i) - c.y) / (half.y || 1), (P.getZ(i) - c.z) / (half.z || 1));
    if (v.lengthSq() < 1e-6) v.set(0, 1, 0);
    v.normalize(); n.set(N.getX(i), N.getY(i), N.getZ(i)).normalize();
    n.multiplyScalar(0.25).addScaledVector(v, 0.75).normalize();
    N.setXYZ(i, n.x, n.y, n.z);
  }
  N.needsUpdate = true; return g;
}
// BARK (Poly Haven's CC0 bark photos: oak, pine, Japanese cedar, eucalyptus): each a grey picture of its grain over
// the trunk's own colour, and its bumps. Loaded once, shared
const BARK = {};
function barkMaps(name) {
  if (!name || typeof document === 'undefined') return null;
  if (BARK[name]) return BARK[name];
  const L = new THREE.TextureLoader(), mk = (f, srgb) => { const t = L.load(f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return (BARK[name] = { map: mk(name + '.jpg', true), normalMap: mk(name + 'nrm.jpg', false) });
}
function swayMaterial(uniforms, { sway, flutter, side = THREE.FrontSide, roughness = 0.85, map = null, lod = 0, bark = null }) {
  const bm = barkMaps(bark);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, side, ...(map ? { map, alphaTest: 0.5 } : {}), ...(bm ? { map: bm.map, normalMap: bm.normalMap, normalScale: new THREE.Vector2(0.9, 0.9) } : {}) });
  const leafy = roughness < 0.9;      // (everything but the bark)
  mat.customProgramCacheKey = () => `sway${sway}-${flutter}-${lod}-${!!map}-${side}-${!!bm}-m4`;
  mat.onBeforeCompile = (shader) => {
    // LEAVES: real foliage greens (deep and a little olive, not bright), and lit as a crown: every leaf facing out
    // from the middle of the tree whichever way its card happens to lie, both sides alike (no black leaves among
    // green ones); with the sun behind them, light coming through, yellow-green
    if (leafy) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, 0.8) * vec3(0.78, 0.92, 0.62); }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      ${side === THREE.DoubleSide ? 'normal = normalize(vNormal);   // (both sides of a leaf lit as the crown faces, not flipped dark)' : ''}`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
      #if NUM_DIR_LIGHTS > 0
      // (the warm glow: looking towards the sun through a crown, the light comes through the leaves golden, most at
      // the crown's edges where the leaves are thinnest, and more the lower the sun)
      { float back = pow(clamp(dot(geometryViewDir, -directLight.direction), 0.0, 1.0), 4.0);
        float rim = 0.45 + 0.55 * pow(1.0 - abs(dot(normal, geometryViewDir)), 2.0);
        float low = 1.0 - 0.6 * clamp(dot(directLight.direction, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), 0.0, 1.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.25, 1.0, 0.42) * directLight.color * back * rim * low * 0.7; }
      #endif`);
    Object.assign(shader.uniforms, uniforms, { uCam: FLORA_CAM, uLodD: FLORA_LOD });
    shader.vertexShader = 'uniform vec2 uWind;\nuniform float uTime;\nuniform vec3 uCam;\nuniform float uLodD;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
        vec3 root = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        ${lod ? `{ float camD = distance(root.xz, uCam.xz); if (${lod === 1 ? 'camD > ' : 'camD <= '}uLodD) mvPosition = vec4(root, 1.0); }` : ''}
        float hgt = max(mvPosition.y - root.y, 0.0);
        vec2 dir = normalize(uWind + vec2(1e-4));
        float wave = sin(uTime * 1.3 - dot(root.xz, dir) * 0.21) * 0.5 + 0.5;
        float shiver = sin(uTime * 5.3 + mvPosition.x * 1.7 + mvPosition.z * 1.3);
        mvPosition.xz += uWind * (${sway.toFixed(5)} * hgt * hgt) * (0.5 + 0.5 * wave)
          + dir * shiver * ${flutter.toFixed(5)} * hgt * length(uWind);
      #endif
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  return mat;
}

// Plant everything. canPlace(x, z, clearance): may a plant this wide go
// here? area: { minX, maxX, minZ, maxZ } to scatter over; skip(x, z):
// leave this spot empty (e.g. the test area's driving ground). colliders: a
// list to add solid tree trunks to.
// seed: which random forest (different for each call); density: share of
// the usual number of plants.
// forest: just trees, lots of them, in simpler shapes (for the thick woods
// further out, where you only see them from a distance)
// size: how big the trees grow (1 full-grown; less for saplings)
export function buildFlora(scene, { renderer = null, flatAt = 150, isMobile = false, style = 'tropical', area, canPlace, colliders = null, shadows = true, seed = null, density = 1, groves = true, forest = false, size = 1 }) {
  const uniforms = { uWind: { value: new THREE.Vector2() }, uTime: { value: 0 } };
  const rand = seeded(seed ?? (style === 'tropical' ? 1234 : 4321));
  const L1 = forest ? 0 : 1;          // (by the track: full trees near, simple shapes far; the far forest is simple already)
  const treeMats = {
    trunk: swayMaterial(uniforms, { sway: 0.0002, flutter: 0.0005, roughness: 0.95 }),
    trunkNear: swayMaterial(uniforms, { sway: 0.0002, flutter: 0.0005, roughness: 0.95, lod: L1 }),
    leaves: swayMaterial(uniforms, { sway: 0.0004, flutter: 0.004, side: THREE.DoubleSide }),
    cards: swayMaterial(uniforms, { sway: 0.0004, flutter: 0.006, side: THREE.DoubleSide, map: leafTexture(false), lod: L1 }),
    needles: swayMaterial(uniforms, { sway: 0.0004, flutter: 0.004, side: THREE.DoubleSide, map: leafTexture(true), lod: L1 }),
    cone: swayMaterial(uniforms, { sway: 0.0003, flutter: 0.003, side: THREE.DoubleSide, map: coneTexture(), lod: L1 }),
    fronds: swayMaterial(uniforms, { sway: 0.0005, flutter: 0.008, side: THREE.DoubleSide, map: frondTexture(), lod: L1 }),
    far: swayMaterial(uniforms, { sway: 0.0003, flutter: 0.001, lod: 2 }),
  };
  // (the leaf cards' shadows: only where there are leaves on them, not their whole squares)
  const cardDepth = (map) => (map ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 }) : undefined);
  // (the same, for the trees in the detail bubble: it picks their detail itself)
  const bubbleMats = {
    trunk: swayMaterial(uniforms, { sway: 0.0002, flutter: 0.0005, roughness: 0.95 }),
    cards: swayMaterial(uniforms, { sway: 0.0004, flutter: 0.006, side: THREE.DoubleSide, map: leafTexture(false) }),
    needles: swayMaterial(uniforms, { sway: 0.0004, flutter: 0.004, side: THREE.DoubleSide, map: leafTexture(true) }),
    cone: swayMaterial(uniforms, { sway: 0.0003, flutter: 0.003, side: THREE.DoubleSide, map: coneTexture() }),
    fronds: swayMaterial(uniforms, { sway: 0.0005, flutter: 0.008, side: THREE.DoubleSide, map: frondTexture() }),
    far: swayMaterial(uniforms, { sway: 0.0003, flutter: 0.001 }),
  };
  // (a trunk material for each bark, made as needed: far, near (with the near/far swap), and in the detail bubble)
  const trunkMats = {};
  const trunkOf = (bark, which) => (trunkMats[which + bark] ??= swayMaterial(uniforms, { sway: 0.0002, flutter: 0.0005, roughness: 0.95, bark, lod: which === 'near' ? L1 : 0 }));
  const shrubMat = swayMaterial(uniforms, { sway: 0.02, flutter: 0.01 });
  const shrubCards = swayMaterial(uniforms, { sway: 0.02, flutter: 0.012, side: THREE.DoubleSide, map: leafTexture(false) });
  const grassMat = swayMaterial(uniforms, { sway: 0.08, flutter: 0.03, side: THREE.DoubleSide, roughness: 0.9 });

  // The kinds of plant (a few shapes of each, so they don't all look alike)
  const kinds = [];
  const addKind = (name, model, count, opts) => kinds.push({ name, model, count: Math.round(count * density * (isMobile ? 0.3 : 1)), ...opts });
  // (each tree grown from its own seed: several of each kind, so no two stands look alike)
  // (by the track half again as many trees as there were: TREES_NEAR; 3 was too slow)
  const TREES_NEAR = 1.5;
  // (one model per kind now, every tree of it an instance of that one: far fewer draw calls)
  const growCone = (kind, count, opts) => { try { addKind('tree', growConifer(rand, kind, { lite: forest }), count * (forest ? 1 : TREES_NEAR), opts); } catch (e) { console.warn('conifer', e); } };   // (never worth not loading over)
  const grow = (kind, n, count, opts) => { n = 1; for (let k = 0; k < n; k++) addKind('tree', growTree(rand, kind, { lite: forest }), count / n * (forest ? 1 : TREES_NEAR), opts); };
  if (forest) {
    const tropical = style === 'tropical';
    if (tropical) addKind('palm', palm(rand, { height: 9.5, simple: true }), 2700, { gap: 6, clear: 0, trunkR: 0.3 });
    if (tropical) grow('rain', 4, 3300, { gap: 8, clear: 0, trunkR: 0.45 });
    else { grow('oak', 2, 900, { gap: 8, clear: 0, trunkR: 0.45 }); grow('beech', 2, 700, { gap: 8, clear: 0, trunkR: 0.4 }); grow('pine', 2, 400, { gap: 7, clear: 0, trunkR: 0.35 });
      growCone('cedar', 1200, { gap: 6, clear: 0, trunkR: 0.35 }); growCone('cypress', 500, { gap: 6, clear: 0, trunkR: 0.3 }); }
  } else if (style === 'tropical') {
    addKind('palm', palm(rand, { height: 8.5 }), 3 * 380 * TREES_NEAR, { gap: 7, clear: 16, trunkR: 0.3 });
    grow('rain', 4, 640, { gap: 10, clear: 18, trunkR: 0.45 });
    grow('plane', 2, 260, { gap: 9, clear: 18, trunkR: 0.4 });
    addKind('shrub', shrub(rand, { size: 1.3 }), 900, { gap: 4, clear: 9 });
    addKind('shrub', shrub(rand, { size: 1.6, leaf: 0x35612a }), 700, { gap: 4, clear: 9 });
    addKind('shrub', shrub(rand, { size: 1.2, leaf: 0x3a6a2c, flowers: 0xd6337f }), 500, { gap: 4, clear: 9 });
    addKind('grass', tallGrass(rand), 4000, { gap: 2, clear: 6 });
  } else {
    grow('oak', 3, 330, { gap: 9, clear: 0, trunkR: 0.45 });
    grow('beech', 2, 200, { gap: 9, clear: 0, trunkR: 0.4 });
    grow('birch', 2, 160, { gap: 6, clear: 0, trunkR: 0.25 });
    grow('poplar', 1, 90, { gap: 6, clear: 0, trunkR: 0.3 });
    grow('pine', 2, 120, { gap: 8, clear: 0, trunkR: 0.35 });
    growCone('cedar', 220, { gap: 6, clear: 0, trunkR: 0.35 });
    growCone('cypress', 120, { gap: 6, clear: 0, trunkR: 0.3 });
    // (kept back from the track like the tropical ones: they were growing right up the verges)
    addKind('shrub', shrub(rand, { size: 1.3 }), 700, { gap: 4, clear: 9 });
    addKind('grass', tallGrass(rand), 2500, { gap: 2, clear: 8 });
  }

  // Groves: plants bunch up into woods and leave open spaces between
  const grove = (x, z) => Math.sin(x * 0.011 + 1.3) * Math.sin(z * 0.013 + 0.4) + 0.6 * Math.sin(x * 0.031) * Math.sin(z * 0.027 + 2.1);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const tint = new THREE.Color();
  let total = 0;
  const spots = [], imps = [];
  for (const kind of kinds) {
    const isTree = kind.name === 'palm' || kind.name === 'tree';
    if (isTree) { crownNormals(kind.model.leaves); crownNormals(kind.model.mid); }
    if (kind.model.bush && !kind.model.normalsDone) { crownNormals(kind.model.cards); kind.model.normalsDone = true; }
    const leafMat = kind.model.cone ? treeMats.cone : kind.model.frond ? treeMats.fronds : kind.model.needles ? treeMats.needles : kind.model.height ? treeMats.cards : treeMats.leaves;
    const grown = !!kind.model.height && !forest;
    const bk = kind.model.bark;
    const parts = isTree ? [[kind.model.trunk, bk ? trunkOf(bk, grown ? 'near' : 'far') : grown ? treeMats.trunkNear : treeMats.trunk], [kind.model.leaves, leafMat], ...(grown && kind.model.simple ? [[kind.model.simple, treeMats.far]] : [])]
      : kind.model.bush ? [[kind.model.core, shrubMat], [kind.model.cards, shrubCards]]
      : [[kind.model, kind.name === 'grass' ? grassMat : shrubMat]];
    // (trees by the track: in the detail bubble. Full leaves close by, a third as many bigger
    // diamond cards (palms: every other frond) in the middle distance, the blob far off, blending
    // between them; none drawn out of view)
    const bubble = grown && kind.model.mid && kind.model.simple;
    if (bubble) {
      const leafMatB = kind.model.cone ? bubbleMats.cone : kind.model.frond ? bubbleMats.fronds : kind.model.needles ? bubbleMats.needles : bubbleMats.cards;
      const n = Math.max(1, kind.count), NEAR = 45, FAR = 150;
      parts.length = 0;
      parts.push(
        [new LodInstances(bk ? trunkOf(bk, 'bubble') : bubbleMats.trunk, n, [{ geo: kind.model.trunk, far: FAR, shadow: true }], { cell: 40 }), 'trunk'],
        [new LodInstances(leafMatB, n, [{ geo: kind.model.leaves, far: NEAR }, { geo: kind.model.mid, far: FAR }], { cell: 40 })],
        // (far off: a picture of the tree itself, from the side you see it from, instead of the blob)
        renderer ? (() => { const imp = impostorFor(renderer, kind.model, leafMatB, bk ? trunkOf(bk, 'bubble') : bubbleMats.trunk, isMobile);
          return [new LodInstances(imp.mat, n, [{ geo: null, far: FAR }, { geo: imp.geo, far: 5000 }], { cell: 40 })]; })()
          : [new LodInstances(bubbleMats.far, n, [{ geo: null, far: FAR }, { geo: kind.model.simple, far: 5000 }], { cell: 40 })]);
      // THE TREES' SHADOWS: each crown's simple solid shape, drawn only into the shadow (never seen), within 150 m.
      // A fraction of what the leaves themselves would cost there
      if (shadows && !isMobile) parts.push([new LodInstances(SHADOW_ONLY, n, [{ geo: kind.model.simple, far: 150, shadow: true }], { cell: 40 }), 'shadow']);
    } else {
      // EVERYTHING ELSE, ONLY WHERE IT CAN BE SEEN: bushes, clumps of long grass and the far forest were each drawn
      // in full all round the circuit every frame, kilometres off and behind the camera too. Now only those in
      // view, and the small ones only as far as they'd still show (the bush's leafy cards nearer than its solid
      // middle; long grass out to 90 m), fading out rather than popping
      const n = Math.max(1, kind.count);
      if (isTree && forest) {
        const leafMatF = parts[1][1], imp = renderer ? impostorFor(renderer, kind.model, leafMatF, bk ? trunkOf(bk, 'far') : treeMats.trunk, isMobile) : null;
        const FLAT = imp ? flatAt : 6000;       // (3D out to here, flat beyond, blending between the two)
        parts.length = 0;
        parts.push([new LodInstances(bk ? trunkOf(bk, 'far') : treeMats.trunk, n, [{ geo: kind.model.trunk, far: Math.min(350, FLAT), shadow: true }], { cell: 60, behind: 90 }), 'trunk'],
          [new LodInstances(leafMatF, n, [{ geo: kind.model.leaves, far: FLAT }], { cell: 60, behind: 90 })]);
        if (imp) { parts.push([new LodInstances(imp.mat, n, [{ geo: null, far: FLAT }, { geo: imp.geo, far: 6000 }], { cell: 60, behind: 90 })]); imps.push(imp); }
      } else if (!isTree && kind.model.bush) {
        parts.length = 0;
        parts.push([new LodInstances(shrubMat, n, [{ geo: kind.model.core, far: 260 }], { cell: 40, behind: 50 })],
          [new LodInstances(shrubCards, n, [{ geo: kind.model.cards, far: 140 }], { cell: 40, behind: 50 })]);
      } else if (!isTree && kind.name === 'grass') {
        parts.length = 0;
        parts.push([new LodInstances(grassMat, n, [{ geo: kind.model, far: 90 }], { cell: 30, behind: 35 })]);
      }
    }
    const meshes = parts.map(([geo, mat]) => {
      if (geo instanceof LodInstances) {
        geo.castShadow = shadows && !isMobile && (mat === 'trunk' ? !forest : mat === 'shadow');
        geo.receiveShadow = true;
        geo.count = 0;
        scene.add(geo);
        return geo;
      }
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, kind.count));
      // (only the trunks cast shadows: thousands of see-through leaf cards in the shadow pass were the slowness)
      mesh.castShadow = shadows && isTree && !isMobile && !forest && geo === kind.model.trunk;
      mesh.receiveShadow = true;
      mesh.count = 0;
      scene.add(mesh);
      return mesh;
    });
    let placed = 0, tries = 0;
    while (placed < kind.count && tries < kind.count * 30) {
      tries++;
      const x = area.minX + rand() * (area.maxX - area.minX), z = area.minZ + rand() * (area.maxZ - area.minZ);
      const g = grove(x, z);
      // trees want the woods, grass and bushes the edges and clearings
      const want = !groves || (isTree ? g > -0.1 : kind.name === 'grass' ? g < 0.6 : g > -0.6);
      const r1 = rand(), r2 = rand(), r3 = rand();
      if (!want || !canPlace(x, z, kind.clear, isTree)) continue;
      const s = (isTree ? 0.8 + r1 * 0.45 : 0.7 + r1 * 0.6) * (isTree ? size : 1);
      q.setFromAxisAngle(up, r2 * Math.PI * 2);
      m4.compose(p.set(x, 0, z), q, sc.set(s, s * (0.9 + r3 * 0.2), s));
      tint.setHSL(0, 0, 0.85 + r3 * 0.3);
      for (const mesh of meshes) {
        mesh.setMatrixAt(placed, m4);
        mesh.setColorAt?.(placed, tint);
      }
      if (isTree) spots.push([x, z, s]);
      if (isTree && colliders) {
        const r = kind.trunkR * s;
        // (and which tree it is, so it can be knocked over)
        colliders.push({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, kind: 'tree', tree: { meshes, i: placed, x, z, s, sy: s * (0.9 + r3 * 0.2), q: q.clone() } });
      }
      placed++;
    }
    for (const mesh of meshes) {
      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    total += placed;
  }

  return {
    count: total,
    impostors: imps,   // (each kind's picture card, for anything else that wants pictures of these trees)
    placed: spots,   // (where each tree went: [x, z, size], for the dark ground under the woods)
    // every frame: the wind at ground level (m/s) and the time
    setWind(x, z, time) {
      uniforms.uWind.value.set(x, z);
      uniforms.uTime.value = time;
    },
  };
}

// ONE TREE ON ITS OWN (the test area's panel plants them): a whole tree of the given kind, its own random shape,
// barked and leafed like the rest, standing at the origin of the group it comes back in. Its trunk's radius too,
// for something solid to hit
const _soloU = { uWind: { value: new THREE.Vector2() }, uTime: { value: 0 } }, _soloMats = {};
export function makeTree(kind = 'oak', seed = Math.random() * 1e9) {
  const rand = seeded(seed >>> 0), cone = kind === 'cedar' || kind === 'cypress', model = cone ? growConifer(rand, kind) : growTree(rand, kind);
  crownNormals(model.leaves);
  const sp = cone ? { needles: true, r0: 0.021 } : SPECIES[kind] || SPECIES.oak;
  const leaf = _soloMats['l' + (cone ? 'c' : !!sp.needles)] ??= swayMaterial(_soloU, { sway: 0.0004, flutter: 0.004, side: THREE.DoubleSide, map: cone ? coneTexture() : leafTexture(!!sp.needles) });
  const trunk = _soloMats['t' + model.bark] ??= swayMaterial(_soloU, { sway: 0.0002, flutter: 0.0005, roughness: 0.95, bark: model.bark });
  const g = new THREE.Group();
  const t = new THREE.Mesh(model.trunk, trunk), l = new THREE.Mesh(model.leaves, leaf);
  t.castShadow = true; t.receiveShadow = l.receiveShadow = true; l.castShadow = true;
  g.add(t, l);
  const s = 0.8 + rand() * 0.4; g.scale.setScalar(s); g.rotation.y = rand() * Math.PI * 2;
  return { group: g, trunkR: (sp.r0 || 0.03) * (model.height || 12) * s * 1.2 };
}

