// =====================================================================
// GRASS: a patch of real 3D grass made of thousands of little tufts in
// three lengths (short, medium, long), drawn with instancing: one draw
// call per length. Driving over it flattens the grass under the tyres
// (those tufts disappear) and leaves a dark brown trail (drawn in
// rendering.js). The grip and drag are in physics.js (SURFACES.grass).
// =====================================================================

import * as THREE from 'three';
import { WAKE_GLSL, wakeUniforms } from './wake.js';
import { groundAt } from './ground.js';

// Version stamp: goes up by one every time this file changes, so the game
// can tell if your browser loaded an old saved copy (see updates.js)
export const BUILD = 36;

const CELL = 0.5;   // metres: lookup grid for "which tufts are under this tyre?"
const LENGTHS = [0.09, 0.17, 0.28];   // metres: short, medium, long (taller: a proper verge)

// One tuft: real grass blades (photographed ones, on thin cards) fanning out, darker at the
// root; every tuft on the field is a copy of this one, drawn all together (instanced), so it
// costs the phone next to nothing more than the old flat blades did
const BLADE_TEX = new THREE.TextureLoader().load('grassblades2.png');   // (four photographed clumps of thin blades, CC-BY grass pack)
BLADE_TEX.colorSpace = THREE.SRGBColorSpace;
// Ferns: four clumps across (like the grass picture), each a spray of arching fronds from the root at
// the bottom, leaflets down both sides getting smaller to the tip. Drawn here, no file needed.
export function fernTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const greens = ['#3d6a2c', '#4b7a33', '#5a8a3a', '#355d27', '#6a9a42'];
  for (let k = 0; k < 4; k++) {
    const cx = k * 128 + 64, n = 6 + Math.floor(rnd() * 3);
    for (let f = 0; f < n; f++) {
      const a = (f / (n - 1) - 0.5) * 2.4 + (rnd() - 0.5) * 0.3, L = 70 + rnd() * 45;
      const ex = cx + Math.sin(a) * L * 0.75, ey = 128 - Math.cos(a) * L * 0.55 + Math.abs(Math.sin(a)) * L * 0.35;   // (arching up, then over)
      const mx = cx + Math.sin(a) * L * 0.35, my = 128 - L * 0.85;
      const col = greens[Math.floor(rnd() * greens.length)];
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(cx, 127); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
      for (let t = 0.12; t < 0.98; t += 0.06) {
        const u = 1 - t, x = u * u * cx + 2 * u * t * mx + t * t * ex, y = u * u * 127 + 2 * u * t * my + t * t * ey;
        const dx = 2 * u * (mx - cx) + 2 * t * (ex - mx), dy = 2 * u * (my - 127) + 2 * t * (ey - my), d = Math.hypot(dx, dy) || 1;
        const nx = -dy / d, ny = dx / d, len = 11 * (1 - t * 0.8) * (0.8 + rnd() * 0.3);
        for (const sd of [1, -1]) {
          g.beginPath();
          g.ellipse(x + nx * sd * len * 0.5 + dx / d * 1.5, y + ny * sd * len * 0.5 + dy / d * 1.5, len * 0.55, 1.8, Math.atan2(ny * sd, nx * sd) + 0.35 * sd, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;   // (the cards take the picture's root from its top row, as the grass photo has it: drawn root at the bottom, the ferns stood on their heads)
  return t;
}

function makeTuftGeometry() {
  const positions = [], colours = [], uvs = [], idx = [];
  const root = new THREE.Color(0x87977a), tip = new THREE.Color(0xe6e9dc);   // (softer: less neon)   // (bright, as before: the new clumps' photo is darker than the old blades')
  const blades = 7;
  for (let b = 0; b < blades; b++) {
    const angle = (b / blades) * Math.PI * 2 + Math.random() * 0.8;
    const lean = 0.15 + Math.random() * 0.35;
    const width = 0.07 + Math.random() * 0.05;       // (a card with a whole clump of thin blades on it: many strands, each thin)
    const height = 0.6 + Math.random() * 0.7;    // scaled by the tuft's length later
    const ox = Math.cos(angle) * 0.03, oz = Math.sin(angle) * 0.03;
    const px = Math.cos(angle + Math.PI / 2) * width / 2, pz = Math.sin(angle + Math.PI / 2) * width / 2;
    const tx = ox + Math.cos(angle) * lean * 0.12, tz = oz + Math.sin(angle) * lean * 0.12;
    const k = Math.floor(Math.random() * 4), u0 = k / 4 + 0.004, u1 = (k + 1) / 4 - 0.004;   // (one of the four clumps in the picture)
    const n = positions.length / 3;
    // a card: two at the root, two at the tip (the picture's wide end at the root, its point at the tip)
    positions.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, tx + px, height, tz + pz, tx - px, height, tz - pz);
    uvs.push(u0, 1, u1, 1, u1, 0, u0, 0);
    colours.push(root.r, root.g, root.b, root.r, root.g, root.b, tip.r, tip.g, tip.b, tip.r, tip.g, tip.b);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  // (lit like the ground they grow from: every blade's normal points up, so a card seen edge-on
  // or from its back isn't shaded dark against the light, a silhouette)
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return geo;
}


// The grass material, shared by the patch and the field: vertex colours,
// and swaying in the wind on the graphics card
function grassUniforms(base = 0.004) {
  return {
    uWind: { value: new THREE.Vector2() }, uTime: { value: 0 },
    uBase: { value: base },              // ground height (where the roots are)
    uFade: { value: new THREE.Vector3() },   // x, z of the middle, and the radius they fade out at (0 = no fade)
  };
}
function grassMaterial(uniforms) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: BLADE_TEX, alphaTest: 0.45, roughness: 0.9, side: THREE.DoubleSide });
  // Swaying in the wind: the tips bend downwind, more for long grass, in
  // gusts that roll across the patch (done on the graphics card)
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'uniform vec2 uWind;\nuniform float uTime;\nuniform float uBase;\nuniform vec3 uFade;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      // (where this tuft's roots are: each tuft sits on the ground at its own height, on the hills)
      float baseY = uBase;
      #ifdef USE_INSTANCING
      baseY = instanceMatrix[3][1];
      #endif
      // far edge of a field that follows the car: tufts shrink into the ground
      #ifdef USE_INSTANCING
      if (uFade.z > 0.0) {
        vec3 root = vec3(instanceMatrix[3][0], baseY, instanceMatrix[3][2]);
        float fade = smoothstep(uFade.z, uFade.z * 0.7, distance(root.xz, uFade.xy));
        mvPosition.xyz = root + (mvPosition.xyz - root) * fade;
      }
      #endif
      float hgt = max(mvPosition.y - baseY, 0.0);
      float wave = sin(uTime * 1.9 - dot(mvPosition.xz, normalize(uWind + vec2(1e-4))) * 0.45);
      float flutter = sin(uTime * 7.0 + mvPosition.x * 3.1 + mvPosition.z * 2.3);
      // (short tufts too: a visible lean downwind, gusting in waves across the field, and a flutter)
      float bendAmt = min(hgt * (0.3 + 0.45 * wave) * 0.24, 0.16);
      mvPosition.xz += uWind * bendAmt + normalize(uWind + vec2(1e-4)) * flutter * hgt * min(length(uWind), 6.0) * 0.05;
      mvPosition.y -= bendAmt * min(length(uWind), 6.0) * 0.3;
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  return mat;
}

export class GrassPatch {
  // bounds: { minX, maxX, minZ, maxZ }, tufts: how many in total
  constructor(scene, bounds, { tufts = 7000 } = {}) {
    this.bounds = bounds;
    const w = bounds.maxX - bounds.minX, d = bounds.maxZ - bounds.minZ;

    // The ground under the grass: dark, earthy green
    const base = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color: 0x3d5427, roughness: 1 })
    );
    base.rotation.x = -Math.PI / 2;
    base.position.set((bounds.minX + bounds.maxX) / 2, 0.004, (bounds.minZ + bounds.maxZ) / 2);
    base.receiveShadow = true;
    scene.add(base);

    // Three lengths of grass, mixed in patches (longer in some spots)
    const geo = makeTuftGeometry();
    this.windUniforms = grassUniforms();
    const mat = grassMaterial(this.windUniforms);
    this.meshes = LENGTHS.map(() => {
      const mesh = new THREE.InstancedMesh(geo, mat, tufts);
      mesh.count = 0;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
      return mesh;
    });

    this.tufts = [];          // { kind, index, x, z }
    this.grid = new Map();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const tint = new THREE.Color();
    for (let i = 0; i < tufts; i++) {
      const x = bounds.minX + Math.random() * w;
      const z = bounds.minZ + Math.random() * d;
      // A slow wave across the patch decides which length grows where
      const patchiness = Math.sin(x * 0.9) * Math.cos(z * 0.7) + Math.random() * 1.2 - 0.6;
      const kind = patchiness > 0.45 ? 2 : patchiness > -0.35 ? 1 : 0;
      const mesh = this.meshes[kind];
      const index = mesh.count++;
      const len = LENGTHS[kind] * (0.8 + Math.random() * 0.4);
      q.setFromAxisAngle(up, Math.random() * Math.PI * 2);
      mesh.setMatrixAt(index, m.compose(p.set(x, 0.004, z), q, s.set(1 + Math.random() * 0.4, len, 1 + Math.random() * 0.4)));
      mesh.setColorAt(index, tint.setHSL(0.22 + Math.random() * 0.05, 0.24, 0.66 + Math.random() * 0.16));   // a slight shade per tuft
      const tuft = { kind, index, x, z, flat: false };
      this.tufts.push(tuft);
      const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      if (!this.grid.has(key)) this.grid.set(key, []);
      this.grid.get(key).push(tuft);
    }
    this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
  }

  // The wind at ground level (m/s, x and z) and the time, every frame
  setWind(x, z, time) {
    this.windUniforms.uWind.value.set(x, z);
    this.windUniforms.uTime.value = time;
  }

  contains(x, z) {
    const b = this.bounds;
    return x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ;
  }

  // A tyre rolled over (x, z): the grass under it is pressed flat and gone
  flatten(x, z, radius) {
    const c0 = Math.floor((x - radius) / CELL), c1 = Math.floor((x + radius) / CELL);
    const r0 = Math.floor((z - radius) / CELL), r1 = Math.floor((z + radius) / CELL);
    for (let cx = c0; cx <= c1; cx++) {
      for (let cz = r0; cz <= r1; cz++) {
        const list = this.grid.get(`${cx},${cz}`);
        if (!list) continue;
        for (const t of list) {
          if (t.flat || Math.hypot(t.x - x, t.z - z) > radius) continue;
          t.flat = true;
          const mesh = this.meshes[t.kind];
          mesh.setMatrixAt(t.index, this._zero);
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
    }
  }
}

// ---------------------------------------------------------------------
// FIELDS THAT FOLLOW THE CAR: for a whole circuit of grass and gravel,
// there's far too much ground to cover all of it in 3D tufts and stones.
// Instead the ground is split into 4 m squares, and only the squares near
// the car get them. Each square always grows the same tufts (they're made
// from its own seeded random numbers), so driving away and back looks the
// same, and the ones you've driven over stay flattened.
// ---------------------------------------------------------------------
const CHUNK = 4;

// The same random numbers every time for a given square
function seeded(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

class ChunkScatter {
  // meshes: one InstancedMesh per kind. make(rand, x, z) -> { kind, matrix,
  // colour } for one item at (x, z), or null to skip. perChunk: how many
  // to try in each square at full density. near: everything this close
  // (all round, for the mirrors and looking back). far: how far ahead in
  // view. Further away they thin out (half beyond far/3, a quarter beyond
  // far*0.6), where single tufts are too small to see one by one anyway.
  constructor(meshes, { make, perChunk, near, far }) {
    this.meshes = meshes;
    this.make = make;
    this.perChunk = perChunk;
    this.near = near;
    this.far = far;
    this.cache = new Map();       // square -> its items, while near
    this.flat = new Map();        // square -> which items are flattened (kept for good)
    this.viewKey = null;
    this.pending = false;         // squares still to grow (spread over a few frames)
    this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
  }

  chunk(cx, cz) {
    const key = cx * 100003 + cz;
    let c = this.cache.get(key);
    if (c) return c;
    c = {
      key, cx, cz, items: [], tried: 0,
      rand: seeded(key * 2654435761 + 12345),
      // (each item's matrix and colour are kept as plain numbers in one
      // block per square, and copied straight into the meshes)
      mats: new Float32Array(this.perChunk * 16), cols: new Float32Array(this.perChunk * 3),
    };
    this.cache.set(key, c);
    return c;
  }

  // Grow a square's items up to the first `upTo` tries (always the same ones)
  grow(c, upTo) {
    while (c.tried < upTo) {
      const i = c.tried++;
      const x = (c.cx + c.rand()) * CHUNK, z = (c.cz + c.rand()) * CHUNK;
      const it = this.make(c.rand, x, z, i);
      if (!it) continue;
      const n = c.items.length;
      c.mats.set(it.matrix.elements, n * 16);
      if (it.colour) { c.cols[n * 3] = it.colour.r; c.cols[n * 3 + 1] = it.colour.g; c.cols[n * 3 + 2] = it.colour.b; }
      c.items.push({ kind: it.kind, x, z, i, n, slot: -1 });
    }
  }

  // Call every frame with the camera's position, the way it's looking
  // (dx, dz) and half the width of its view (radians). Rebuilds the set
  // when the camera has moved 4 m or turned 12 degrees.
  update(x, z, dx = 0, dz = 1, halfView = Math.PI) {
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const heading = Math.atan2(dx, dz);
    const key = `${cx},${cz},${Math.round(heading / 0.21)},${Math.round(halfView * 10)}`;
    if (key === this.viewKey && !this.pending) return;
    this.viewKey = key;
    this.pending = false;
    let budget = 60;              // new squares grown per frame (the rest next frame)
    const counts = this.meshes.map(() => 0);
    const caps = this.meshes.map((m) => m.instanceMatrix.count);
    const matArr = this.meshes.map((m) => m.instanceMatrix.array);
    const colArr = this.meshes.map((m) => m.instanceColor?.array);
    const zero = this._zero.elements;
    const reach = Math.ceil(this.far / CHUNK) + 1;
    const keep = new Set();
    const list = [];
    for (let ix = -reach; ix <= reach; ix++) {
      for (let iz = -reach; iz <= reach; iz++) {
        const mx = (cx + ix + 0.5) * CHUNK - x, mz = (cz + iz + 0.5) * CHUNK - z;
        const d = Math.hypot(mx, mz);
        if (d > this.far + CHUNK) continue;
        if (d > this.near + CHUNK) {
          // in view? (with a margin for the square's own size)
          let off = Math.atan2(mx, mz) - heading;
          off = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
          if (off > halfView + 0.25 + Math.atan2(CHUNK, d)) continue;
        }
        list.push([cx + ix, cz + iz, d]);
      }
    }
    list.sort((p, q) => p[2] - q[2]);          // nearest first (they matter most)
    for (const [ux, uz, d] of list) {
      const share = Math.max(0.06, Math.min(1, Math.pow((this.near + CHUNK) / Math.max(d, 1), 1.3)));   // (full only close by, thinning smoothly with distance: far off a sprinkle reads as grass)
      const want = Math.round(this.perChunk * share);
      const c = this.chunk(ux, uz);
      keep.add(c.key);
      if (c.tried < want) {
        if (budget <= 0) { this.pending = true; continue; }
        budget--;
        this.grow(c, want);
      }
      const flat = this.flat.get(c.key);
      const mats = c.mats, cols = c.cols;
      for (const it of c.items) {
        if (it.i >= want) { it.slot = -1; continue; }
        const k = it.kind, n = counts[k];
        if (n >= caps[k]) { it.slot = -1; continue; }
        it.slot = n;
        const dst = matArr[k], o = n * 16;
        if (flat && flat.has(it.i)) { for (let j = 0; j < 16; j++) dst[o + j] = zero[j]; }
        else { const src = it.n * 16; for (let j = 0; j < 16; j++) dst[o + j] = mats[src + j]; }
        const dc = colArr[k];
        if (dc) { const o3 = n * 3, s3 = it.n * 3; dc[o3] = cols[s3]; dc[o3 + 1] = cols[s3 + 1]; dc[o3 + 2] = cols[s3 + 2]; }
        counts[k] = n + 1;
      }
    }
    this.meshes.forEach((mesh, k) => {
      mesh.count = counts[k];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
    // forget squares that are well out of view (they'll grow back the same)
    if (this.cache.size > keep.size * 2 + 200) {
      for (const k of this.cache.keys()) if (!keep.has(k)) this.cache.delete(k);
    }
  }

  // Flatten the items within r of (x, z): they disappear, for good
  flatten(x, z, r) {
    const c = this.cache.get(Math.floor(x / CHUNK) * 100003 + Math.floor(z / CHUNK));
    if (!c) return;
    for (const it of c.items) {
      if (Math.abs(it.x - x) > r || Math.abs(it.z - z) > r || Math.hypot(it.x - x, it.z - z) > r) continue;
      let flat = this.flat.get(c.key);
      if (!flat) { flat = new Set(); this.flat.set(c.key, flat); }
      if (flat.has(it.i)) continue;
      flat.add(it.i);
      if (it.slot >= 0) {
        const mesh = this.meshes[it.kind];
        mesh.setMatrixAt(it.slot, this._zero);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
}

// ---------------------------------------------------------------------
// A WHOLE CIRCUIT'S GRASS, placed by the graphics card. The tufts sit in
// rings round the camera (the "detail bubble"): close by, dense tufts of
// one bent card each (4 triangles); further out, sparser plain cards (2
// triangles), thinning out with distance and with how small they look on
// screen, into the painted grass ground. Nothing is rebuilt as you drive:
// each ring is a fixed grid that slides with the camera, and the graphics
// card works out every tuft's spot, size and turn from its square of
// ground (always the same tuft for the same square). What the card can't
// work out itself comes from two small pictures that follow the camera:
//  - where grass grows, and how high the ground is (one dot per metre,
//    filled in a few rows at a time as the camera moves);
//  - where tyres have run over it (one dot per 25 cm): half of those
//    tufts are torn out, the other half stay, pressed down and crumpled.
// ---------------------------------------------------------------------
const MASK_RES = 1;          // metres per dot: where grass grows, the ground's height (far)
const FINE_RES = 0.5;        // ...and close to the camera, where you can see the edge
const FINE_REACH = 40;       // (m each way from the camera)
const CRUSH_RES = 0.25;      // metres per dot: where tyres have run
const CRUSH_REACH = 1e9;     // metres round the camera where run-over grass shows as run over (all of it, out to the furthest grass: it was
                             // 45 m, so run-over patches further off grew back until you came near again)

// The card a tuft is drawn on: x across (-0.5 to 0.5), y up (0 to 1). With
// two segments it has a joint halfway up (so it can bend), with one it's flat.
function cardGeometry(segs) {
  const pos = [], uv = [], col = [], idx = [];
  const root = new THREE.Color(0x87977a), tip = new THREE.Color(0xe6e9dc);   // (as the old tufts: darker at the root)
  for (let r = 0; r <= segs; r++) {
    const y = r / segs, c = root.clone().lerp(tip, y);
    for (const x of [-0.5, 0.5]) { pos.push(x, y, 0); uv.push(x + 0.5, 1 - y); col.push(c.r, c.g, c.b); }
  }
  for (let r = 0; r < segs; r++) { const a = r * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));   // (lit like the ground: every card faces up)
  geo.setIndex(idx);
  return geo;
}

const GRASS_VERT_HEAD = /* glsl */`
uniform vec2 uWind; uniform float uTime;
uniform highp sampler2D uMaskF; uniform float uMaskFN; uniform highp sampler2D uMaskC; uniform float uMaskCN; uniform float uFineR;
uniform highp sampler2D uCrush; uniform float uCrushN; uniform float uCrushHalf;
uniform vec3 uCam; uniform vec2 uCentre; uniform float uPx; uniform float uDetail;
uniform vec2 uCullDir; uniform float uCullCos; uniform float uCullNear;
uniform float uS; uniform float uN; uniform vec2 uOrigin;
uniform float uRin; uniform float uRout; uniform float uThin; uniform float uWide; uniform float uHK; uniform float uWK; uniform vec3 uTint;
varying float vTip; varying float vShow;
${WAKE_GLSL}
uvec2 gPcg(uvec2 v) { v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v; }
vec4 gRand(ivec2 c, uint salt) { uvec2 h = gPcg(uvec2(c + ivec2(1 << 20)) + uvec2(salt, salt * 7u));
  uvec2 k = gPcg(h ^ uvec2(0x9e3779b9u, 0x85ebca6bu));
  return vec4(float(h.x >> 8u), float(h.y >> 8u), float(k.x >> 8u), float(k.y >> 8u)) / 16777215.0; }
// (where grass grows there (0-1), and the ground's height: blended between the four nearest dots;
// the height only from dots that are grass, since a dot not filled in yet holds an old height)
vec2 gBlend(vec2 a, vec2 b, vec2 c, vec2 d, vec2 f) {
  vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  vec4 wg = w * vec4(a.x, b.x, c.x, d.x);
  return vec2(dot(w, vec4(a.x, b.x, c.x, d.x)), dot(wg, vec4(a.y, b.y, c.y, d.y)) / max(dot(wg, vec4(1.0)), 1e-4));
}
#define G_MAP(TEX, N, RES) { vec2 q = p / RES; ivec2 i = ivec2(floor(q)); vec2 f = q - floor(q); \
  return gBlend(texelFetch(TEX, ivec2(mod(vec2(i), N)), 0).rg, texelFetch(TEX, ivec2(mod(vec2(i + ivec2(1, 0)), N)), 0).rg, \
    texelFetch(TEX, ivec2(mod(vec2(i + ivec2(0, 1)), N)), 0).rg, texelFetch(TEX, ivec2(mod(vec2(i + ivec2(1, 1)), N)), 0).rg, f); }
// (the fine map, 50 cm a dot, close to the camera; the coarse one, a metre a dot, beyond)
vec2 gMask(vec2 p) {
  if (max(abs(p.x - uCam.x), abs(p.y - uCam.z)) < uFineR) G_MAP(uMaskF, uMaskFN, ${FINE_RES.toFixed(2)})
  G_MAP(uMaskC, uMaskCN, ${MASK_RES.toFixed(2)})
  return vec2(0.0);
}
`;
const GRASS_VERT_BODY = /* glsl */`
  // which square of ground this tuft grows from (the ring's grid slides with the camera)
  int gId = gl_InstanceID, gn = int(uN);
  ivec2 gCell = ivec2(uOrigin) + ivec2(gId % gn, gId / gn);
  vec4 r1 = gRand(gCell, 1u), r2 = gRand(gCell, 2u), r3 = gRand(gCell, 3u);
  vec2 gRoot = (vec2(gCell) + r1.xy) * uS;
  // (out of the camera's view, past a few metres round it: nothing worked out, nothing drawn. Every tuft behind the
  // camera was being worked out in full, only to fade to nothing; the mirrors turn this off while they draw)
  { vec2 gv = gRoot - uCam.xz; float gvl = length(gv);
    if (gvl > uCullNear && dot(gv, uCullDir) < uCullCos * gvl) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; } }
  vec2 gm = gMask(gRoot);
  float gGround = gm.y;
  vec3 gRoot3 = vec3(gRoot.x, gGround, gRoot.y);
  float gD = distance(gRoot, uCentre), gD3 = distance(gRoot3, uCam);   // (the rings round the bubble's centre: a little ahead of the camera)
  // how much of the grass this ring grows here: fading in where the ring inside it fades out,
  // fading out at its own edge, thinning with distance, and with how small a tuft looks on screen
  float keep = smoothstep(uRout, uRout * 0.5, gD);
  if (uRin > 0.0) keep *= smoothstep(uRin * 0.5, uRin, gD);   // (wide handovers between the rings: no band to see)
  keep *= clamp(pow(uThin / max(gD, 1.0), 1.1), 0.12, 1.0);
  keep *= smoothstep(0.6, 1.6, 0.18 * uPx * uDetail / max(gD3, 0.5));
  // only where grass grows (thinning out at its edge, never past halfway to the next dot)
  if (gm.x < 0.5 + 0.5 * r1.z) keep = 0.0;
  // each tuft fades in (through a fine dot pattern, at nearly its full height) as its share comes up,
  // rather than growing up out of the ground
  float sz = clamp((keep - r1.w) * 3.0, 0.0, 1.0);
  vShow = sz;
  // run over by a tyre? half torn out, half pressed down and crumpled
  // (or trodden on: pressed down, never torn out, and standing back up over a minute; 255 a tyre, 1-200 a foot)
  float crushed = 0.0, trod = 0.0;
  if (uCrushN > 0.0 && gD < uCrushHalf) {
    ivec2 ci = ivec2(floor(gRoot / ${CRUSH_RES.toFixed(2)}));
    float cv = texelFetch(uCrush, ivec2(mod(vec2(ci), uCrushN)), 0).r * 255.0;
    crushed = step(254.5, cv);
    trod = cv > 0.5 && cv < 254.5 ? cv / 200.0 : 0.0;
    if (crushed > 0.5 && r3.x < 0.5) { sz = 0.0; vShow = 0.0; }
  }
  float flatK = max(crushed, trod * (0.75 + 0.25 * r3.x));
  // the tuft: short, medium or long in patches, as before; one of the picture's four clumps
  float patchy = sin(gRoot.x * 0.9) * cos(gRoot.y * 0.7) + r2.x * 1.2 - 0.6;
  float len = (patchy > 0.45 ? ${LENGTHS[2]} : patchy > -0.35 ? ${LENGTHS[1]} : ${LENGTHS[0]}) * (0.75 + r2.y * 0.5);
  float H = len * (0.85 + r2.z * 0.45) * (sz > 0.0 ? mix(0.8, 1.0, sz) : 0.0) * uHK;
  float W = (0.17 + r2.w * 0.08) * uWide * uWK;
  float clump = floor(r3.y * 3.999);
  vMapUv = vec2(mix(clump / 4.0 + 0.004, (clump + 1.0) / 4.0 - 0.004, uv.x), uv.y);
  // its turn: random, but leaning round to face the camera as it comes edge-on (never a sliver)
  float yaw = r3.z * 6.2831853;
  vec2 ax = vec2(cos(yaw), sin(yaw));
  vec2 toCam = normalize(uCam.xz - gRoot + vec2(1e-4));
  vec2 face = vec2(-toCam.y, toCam.x); if (dot(face, ax) < 0.0) face = -face;
  float edgeOn = 1.0 - abs(dot(vec2(-ax.y, ax.x), toCam));
  ax = normalize(mix(ax, face, edgeOn * edgeOn * 0.65));
  vec2 nrm = vec2(-ax.y, ax.x);
  float hy = position.y;
  vec3 gp = gRoot3;
  gp.xz += ax * position.x * W;
  {
    // pressed down: lying almost flat in a random direction, crumpled, a little darker and drier;
    // trodden grass part way there, rising again as it recovers
    vec2 fall = vec2(cos(r3.w * 6.2831853), sin(r3.w * 6.2831853));
    vec3 flatP = gp, upP = gp;
    flatP.xz += fall * hy * H * 0.9 + nrm * sin(hy * 9.0 + r2.x * 6.0) * 0.02;
    flatP.y += hy * H * 0.16 + 0.01;
    upP.xz += nrm * (0.12 + r3.w * 0.3) * hy * hy * H;      // (bending over at the joint)
    upP.y += hy * H;
    gp = mix(upP, flatP, flatK);
  }
  // swaying in the wind, as before: tips bend downwind in gusts that roll across the field, and flutter
  float hgt = max(gp.y - gGround, 0.0);
  float wave = sin(uTime * 1.9 - dot(gp.xz, normalize(uWind + vec2(1e-4))) * 0.45);
  float flutter = sin(uTime * 7.0 + gp.x * 3.1 + gp.z * 2.3);
  float bendAmt = min(hgt * (0.3 + 0.45 * wave) * 0.24, 0.16) * (1.0 - flatK * 0.8);
  gp.xz += uWind * bendAmt + normalize(uWind + vec2(1e-4)) * flutter * hgt * min(length(uWind), 6.0) * 0.05;
  gp.y -= bendAmt * min(length(uWind), 6.0) * 0.3;
  // the passing cars' own wind: pushed aside beside them, dragged along in the slipstream behind
  { vec2 wk = wakeBend(gp, hgt); float wl = length(wk); if (wl > 0.6 * hgt) wk *= 0.6 * hgt / wl;
    gp.xz += wk; gp.y -= min(length(wk), hgt) * 0.45; }
  vec3 transformed = gp;
  vTip = hy;
  #ifdef USE_COLOR
    // a slight shade per tuft (as before), and run-over grass a touch darker and drier
    vec3 tint = mix(vec3(0.70, 0.80, 0.62), vec3(0.92, 0.98, 0.86), r2.z) * mix(vec3(1.0), vec3(0.82, 0.78, 0.62), max(crushed, trod * 0.5));
    vColor.rgb *= tint * uTint;
  #endif
`;

// One material per ring (same program, its own numbers)
// WHAT THE CAMERA CAN SEE, shared by every field: the way it looks, and how wide (as a cosine, with a margin)
const CULL = { uCullDir: { value: new THREE.Vector2(0, 1) }, uCullCos: { value: -2 }, uCullNear: { value: 6 } };
let cullOn = true, cullCos = -2;
// (the mirrors and other cameras looking another way: grass all round while they draw, then back)
export function grassCull(on) { cullOn = on; CULL.uCullCos.value = on ? cullCos : -2; }
function setCullView(dx, dz, halfView) {
  const l = Math.hypot(dx, dz) || 1; CULL.uCullDir.value.set(dx / l, dz / l);
  cullCos = halfView + 0.4 >= Math.PI ? -2 : Math.cos(halfView + 0.4);
  if (cullOn) CULL.uCullCos.value = cullCos;
}
function fieldMaterial(shared, ring, tex = BLADE_TEX) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, alphaTest: 0.45, roughness: 0.9, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, ring, wakeUniforms, CULL);
    shader.vertexShader = GRASS_VERT_HEAD + shader.vertexShader.replace('#include <begin_vertex>', GRASS_VERT_BODY);
    // Leaf translucency: with the sun behind the grass, light comes through the blades
    // (more at the tips), glowing yellow-green; in shadow it doesn't (it's the sun's light, shaded)
    shader.fragmentShader = 'uniform float uTrans;\nvarying float vTip; varying float vShow;\n' + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      if (vShow < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= vShow) discard;   // (fading in or out)
      // (a muted, natural green rather than a bright one: some of the colour taken out, a touch darker)
      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.6) * vec3(0.93, 0.95, 0.88);`).replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      normal = normalize(vNormal);   // (both sides of a card lit as its front: they all face up, like the ground)`).replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
      #if NUM_DIR_LIGHTS > 0
      {
        float back = pow(clamp(dot(geometryViewDir, -directLight.direction), 0.0, 1.0), 3.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.05, 1.15, 0.55) * directLight.color * back * uTrans * (0.35 + 0.65 * vTip);
      }
      #endif`);
  };
  mat.customProgramCacheKey = () => 'tt-grassfield-3';
  return mat;
}

// (always the ground's own height, never a bridge's deck: asked without a height, it gave the deck whenever the car
// was up on the bridge, and the grass under the bridge grew up there on top of it)
// A picture of where grass grows and how high the ground is, following the camera: res metres
// per dot, reaching `reach` m each way. Dots it newly covers are cleared, then filled in a few at
// a time, nearest first, within a time limit each frame.
class GrassMap {
  constructor(res, reach, isGrass, groundY, quick = null) {
    this.res = res; this.isGrass = isGrass; this.groundY = groundY; this.quick = quick;
    this.n = 2 * Math.ceil(reach / res) + 8;          // (always even: the window is centred on half of it)
    const n = this.n;
    this.data = new Float32Array(n * n * 2);
    this.tex = new THREE.DataTexture(this.data, n, n, THREE.RGFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    this.tex.needsUpdate = true;
    this.at = null; this.queue = []; this.qHead = 0;
    const order = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) order.push([i, j, Math.hypot(i - n / 2, j - n / 2)]);
    order.sort((a, b) => a[2] - b[2]);
    this.fillOrder = new Int16Array(order.length * 2);
    order.forEach((o, k) => { this.fillOrder[k * 2] = o[0]; this.fillOrder[k * 2 + 1] = o[1]; });
  }
  wrap(i) { const n = this.n; return ((i % n) + n) % n; }
  move(x, z) {
    const n = this.n, nx = Math.floor(x / this.res) - n / 2, nz = Math.floor(z / this.res) - n / 2, old = this.at;
    if (old && old[0] === nx && old[1] === nz) return;
    const d = this.data;
    if (!old || Math.abs(nx - old[0]) >= n || Math.abs(nz - old[1]) >= n) {
      this.queue = []; this.qHead = 0; d.fill(0);
      const f = this.fillOrder;
      for (let k = 0; k < f.length; k += 2) {
        const i = nx + f[k], j = nz + f[k + 1]; this.queue.push(i, j);
        if (this.quick) { const wx = i * this.res, wz = j * this.res; if (this.quick(wx, wz)) { const o = (this.wrap(j) * n + this.wrap(i)) * 2; d[o] = 1; d[o + 1] = this.groundY + groundAt(wx, wz, -1e9); } }
      }
    } else {
      const q = this.queue;
      for (let i = nx; i < nx + n; i++) {
        const newCol = i < old[0] || i >= old[0] + n;
        for (let j = nz; j < nz + n; j++) if (newCol || j < old[1] || j >= old[1] + n) {
          // (ground just come into view grows grass at once where it's plainly grass (well away from anything laid on
          // it), on its ground; the careful look, right up to the edges, follows a moment later. It used to wait
          // bare for that, and at speed the grass ahead was bare ground)
          const o = (this.wrap(j) * n + this.wrap(i)) * 2, wx = i * this.res, wz = j * this.res;
          if (this.quick && this.quick(wx, wz)) { d[o] = 1; d[o + 1] = this.groundY + groundAt(wx, wz, -1e9); } else d[o] = 0;
          q.push(i, j); }
      }
    }
    this.at = [nx, nz];
    this.tex.needsUpdate = true;
  }
  // fill in what's waiting, until `until` (a performance.now() time); true if anything's left
  fill(until) {
    const q = this.queue;
    if (this.qHead >= q.length) return false;
    const d = this.data, n = this.n, [ax, az] = this.at;
    let k = this.qHead;
    while (k < q.length) {
      const i = q[k], j = q[k + 1]; k += 2;
      if (i < ax || i >= ax + n || j < az || j >= az + n) continue;    // (slid out of the window again)
      const wx = i * this.res, wz = j * this.res, o = (this.wrap(j) * n + this.wrap(i)) * 2;
      d[o] = this.isGrass(wx, wz) ? 1 : 0;
      d[o + 1] = this.groundY + groundAt(wx, wz, -1e9);
      if ((k & 127) === 0 && performance.now() > until) break;
    }
    this.qHead = k;
    if (k >= q.length) { this.queue = []; this.qHead = 0; }
    else if (k > 200000) { this.queue = q.slice(k); this.qHead = 0; }
    this.tex.needsUpdate = true;
    return this.qHead < this.queue.length;
  }
}

export class GrassField {
  // isGrass(x, z): does grass grow there? near: the dense ring's reach; far: the furthest
  // tuft; density: tufts per square metre in the old 7-card tufts (the new cards are placed
  // ~2.2 times as thick to look as full)
  // tex: the picture on the cards (four clumps across, roots at the bottom); heightK, widthK: how much
  // taller and wider than lawn grass; tint: a colour it's multiplied by; budget: ms a frame for
  // filling in where it grows
  constructor(scene, isGrass, { groundY = 0, near = 10, far = 70, density = 20, outer = 1, tex = BLADE_TEX, heightK = 1, widthK = 1, tint = [1, 1, 1], budget = 1.5, quick = null } = {}) {
    this.isGrass = isGrass;
    this.groundY = groundY;
    this.far = far;
    // The rings: dense bent cards close by, then one or two rings of plain cards
    const s0 = 1 / Math.sqrt(density * 2.2);
    // (the lush ring: about 28 m across, fully thick for the middle 14 m, three car lengths, then
    // handing over gently to the plain cards)
    const rings = [{ s: s0, R: near * 1.75, segs: 2, wide: 1 }];
    if (far <= 60) rings.push({ s: s0 * 2, R: far, segs: 1, wide: 1.3 });
    else rings.push({ s: s0 * 2, R: Math.min(40, far * 0.4), segs: 1, wide: 1.3 }, { s: s0 * 5, R: far, segs: 1, wide: 1.8 });
    // (outer: only the light grass's outer edge pushed out, the rings otherwise as they were)
    rings[rings.length - 1].R = far * outer;
    far *= outer;
    this.far = far;
    // Where grass grows, and the ground's height: two pictures that follow the camera (a fine
    // one close by, where you can see the grass's edge, and a coarse one out to the furthest grass)
    this.fine = new GrassMap(FINE_RES, FINE_REACH, isGrass, groundY, quick);
    this.coarse = new GrassMap(MASK_RES, far, isGrass, groundY, quick);
    // Where tyres have run: another, finer one (and every spot run over, kept for good)
    const reach = Math.min(far, CRUSH_REACH);
    this.crushN = 2 * Math.ceil(reach / CRUSH_RES) + 8;
    this.crushData = new Uint8Array(this.crushN * this.crushN);
    this.crushTex = new THREE.DataTexture(this.crushData, this.crushN, this.crushN, THREE.RedFormat, THREE.UnsignedByteType);
    this.crushTex.minFilter = this.crushTex.magFilter = THREE.NearestFilter;
    this.crushTex.unpackAlignment = 1;
    this.crushTex.needsUpdate = true;
    this.crushAt = null;
    this.crushed = new Set();
    this.shared = {
      uWind: { value: new THREE.Vector2() }, uTime: { value: 0 },
      uMaskF: { value: this.fine.tex }, uMaskFN: { value: this.fine.n }, uMaskC: { value: this.coarse.tex }, uMaskCN: { value: this.coarse.n },
      uFineR: { value: FINE_REACH - 1 },
      uCrush: { value: this.crushTex },
      uCam: { value: new THREE.Vector3() }, uCentre: { value: new THREE.Vector2() }, uPx: { value: 400 }, uDetail: { value: 1 },
      uTrans: { value: 0.55 },
      uHK: { value: heightK }, uWK: { value: widthK }, uTint: { value: new THREE.Vector3(...tint) },
    };
    this.budget = budget;
    this.rings = rings.map((r, k) => {
      const n = Math.ceil((2 * r.R) / r.s / 2) * 2;
      const u = {
        uS: { value: r.s }, uN: { value: n }, uOrigin: { value: new THREE.Vector2() },
        uRin: { value: k ? rings[k - 1].R : 0 }, uRout: { value: r.R },
        uThin: { value: k ? rings[k - 1].R : 1e6 }, uWide: { value: r.wide },
        uCrushN: { value: this.crushN }, uCrushHalf: { value: reach },
      };
      const geo = cardGeometry(r.segs);
      geo.instanceCount = n * n;
      const mesh = new THREE.Mesh(geo, fieldMaterial(this.shared, u, tex));
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.layers.set(1);                 // (drawn by the cameras, left out of the sun-ray pass)
      scene.add(mesh);
      return { ...r, n, u, mesh };
    });
  }

  contains(x, z) { return this.isGrass(x, z); }

  // A tyre rolled over (x, z): the grass within r is run over (kept for good)
  flatten(x, z, r) {
    const R = CRUSH_RES;
    const x0 = Math.floor((x - r) / R), x1 = Math.floor((x + r) / R);
    const z0 = Math.floor((z - r) / R), z1 = Math.floor((z + r) / R);
    for (let i = x0; i <= x1; i++) {
      for (let j = z0; j <= z1; j++) {
        const cx = (i + 0.5) * R - x, cz = (j + 0.5) * R - z;
        if (cx * cx + cz * cz > r * r + R * R * 0.25) continue;
        const key = (i + 32768) * 65536 + (j + 32768);
        if (this.crushed.has(key)) continue;
        if (this.crushed.size < 600000) this.crushed.add(key);
        if (this.crushAt && i >= this.crushAt[0] && i < this.crushAt[0] + this.crushN && j >= this.crushAt[1] && j < this.crushAt[1] + this.crushN) {
          this.crushData[this._wrap(j, this.crushN) * this.crushN + this._wrap(i, this.crushN)] = 255;
          this.crushTex.needsUpdate = true;
        }
      }
    }
  }

  // Trodden on at (x, z): the grass within r pressed flat, rising back up over a real minute (not torn out)
  trample(x, z, r) {
    const R = CRUSH_RES, now = performance.now();
    if (!this.trod) this.trod = new Map();
    const x0 = Math.floor((x - r) / R), x1 = Math.floor((x + r) / R), z0 = Math.floor((z - r) / R), z1 = Math.floor((z + r) / R);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const cx = (i + 0.5) * R - x, cz = (j + 0.5) * R - z;
      if (cx * cx + cz * cz > r * r + R * R * 0.25) continue;
      const key = (i + 32768) * 65536 + (j + 32768);
      if (this.crushed.has(key)) continue;
      this.trod.set(key, now);
      this._put(i, j, 200);
    }
  }
  _put(i, j, v) {
    if (this.crushAt && i >= this.crushAt[0] && i < this.crushAt[0] + this.crushN && j >= this.crushAt[1] && j < this.crushAt[1] + this.crushN) {
      this.crushData[this._wrap(j, this.crushN) * this.crushN + this._wrap(i, this.crushN)] = v; this.crushTex.needsUpdate = true;
    }
  }
  // (a few times a second: trodden grass a little further back up; after a minute, standing again)
  _recover() {
    const now = performance.now();
    if (!this.trod?.size || now - (this._rt || 0) < 400) return;
    this._rt = now;
    for (const [key, t] of this.trod) {
      const i = Math.floor(key / 65536) - 32768, j = (key % 65536) - 32768, age = (now - t) / 60000;
      if (age >= 1) { this.trod.delete(key); this._put(i, j, 0); continue; }
      this._put(i, j, Math.max(1, Math.round(200 * (1 - age) * (1 - age * 0.3))));
    }
  }
  _trodAt(i, j) {
    const t = this.trod?.get((i + 32768) * 65536 + (j + 32768)); if (t == null) return 0;
    const age = (performance.now() - t) / 60000; return age >= 1 ? 0 : Math.max(1, Math.round(200 * (1 - age)));
  }

  _wrap(i, n) { return ((i % n) + n) % n; }

  // Slide the "where tyres have run" picture with the camera (cheap: just looking up the spots)
  _moveCrush(x, z) {
    const n = this.crushN, nx = Math.floor(x / CRUSH_RES) - n / 2, nz = Math.floor(z / CRUSH_RES) - n / 2;
    const old = this.crushAt;
    if (old && old[0] === nx && old[1] === nz) return;
    const fill = (i, j) => {
      this.crushData[this._wrap(j, n) * n + this._wrap(i, n)] = this.crushed.size && this.crushed.has((i + 32768) * 65536 + (j + 32768)) ? 255 : this._trodAt(i, j);
    };
    if (!old || Math.abs(nx - old[0]) >= n || Math.abs(nz - old[1]) >= n) {
      for (let i = nx; i < nx + n; i++) for (let j = nz; j < nz + n; j++) fill(i, j);
    } else {
      for (let i = nx; i < nx + n; i++) {
        const newCol = i < old[0] || i >= old[0] + n;
        for (let j = nz; j < nz + n; j++) if (newCol || j < old[1] || j >= old[1] + n) fill(i, j);
      }
    }
    this.crushAt = [nx, nz];
    this.crushTex.needsUpdate = true;
  }

  // Every frame: where the camera is, which way it looks (dx, dz), half the width of its
  // view (radians) and how high it is (y)
  update(x, z, dx, dz, halfView, y) {
    const S = this.shared;
    S.uCam.value.set(x, y ?? this.groundY + groundAt(x, z) + 1.5, z);
    S.uPx.value = 500 / Math.tan(Math.max(0.05, Math.min(halfView, 1.45)));
    setCullView(dx, dz, halfView ?? Math.PI);
    CULL.uCullNear.value = 6 + 1.5 * Math.max(0, S.uCam.value.y - this.groundY - groundAt(x, z));   // (from up high, looking down, more of it's in view)   // (a tuft's size on screen per metre, ~ at 1000 dots across)
    // The bubble's centre: ahead of the camera the way it looks (in the chase view the car sits in
    // the middle of the thickest grass, not at its front edge with the lushest patch trailing behind)
    // (it glides there, so turning the camera doesn't sweep grass in and out; a jump, like a reset, snaps)
    const fl = Math.hypot(dx, dz) || 1, ahead = this.rings[0].R * 0.5;
    const ox = (dx / fl) * ahead, oz = (dz / fl) * ahead;           // (only the lead ahead glides, never the position: no lag at speed)
    const now = performance.now(), k = this._ct ? 1 - Math.exp(-(now - this._ct) / 600) : 1;
    this._ct = now;
    if (!this._o) this._o = new THREE.Vector2(ox, oz);
    else this._o.x += (ox - this._o.x) * k, this._o.y += (oz - this._o.y) * k;
    const cx = x + this._o.x, cz = z + this._o.y;
    S.uCentre.value.set(cx, cz);
    for (const r of this.rings) r.u.uOrigin.value.set(Math.floor(cx / r.s) - r.n / 2, Math.floor(cz / r.s) - r.n / 2);
    // (the pictures slide with the camera, and fill in within ~1.5 ms a frame, 6 while a lot's
    // waiting: the fine one first)
    this.fine.move(x, z); this.coarse.move(x, z);
    const busy = this.fine.queue.length - this.fine.qHead + this.coarse.queue.length - this.coarse.qHead > 6000;
    const until = performance.now() + (busy ? 4 * this.budget : this.budget);
    if (!this.fine.fill(until)) this.coarse.fill(until);
    this._moveCrush(x, z);
    this._recover();
  }

  // How much detail to keep (1 normal; lower thins the grass sooner when the game runs slow)
  setDetail(k) { this.shared.uDetail.value = k; }

  setWind(x, z, time) {
    this.shared.uWind.value.set(x, z);
    this.shared.uTime.value = time;
  }
}

// Loose stones on gravel traps, everywhere the camera can see (like the
// test area's gravel trap). isGravel(x, z): is that spot gravel?
export class StoneField {
  constructor(scene, isGravel, { groundY = 0, near = 10, far = 45, density = 6, maxStones = 8000, shades = ['#a88c5f'] } = {}) {
    const mesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }),
      maxStones);
    mesh.count = 0;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color());
    scene.add(mesh);
    const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    const tm = new THREE.Matrix4(), tc = new THREE.Color();
    this.scatter = new ChunkScatter([mesh], {
      perChunk: Math.round(density * CHUNK * CHUNK),
      near, far,
      make: (rand, x, z) => {
        const a = rand(), b = rand(), c = rand(), d = rand(), f = rand(), g = rand(), h = rand(), k = rand();
        if (!isGravel(x, z)) return null;
        const r = 0.012 + a * b * 0.035;
        q.setFromEuler(e.set(c * 6, d * 6, f * 6));
        tm.compose(p.set(x, groundY + groundAt(x, z, -1e9) + r * 0.25, z), q,
          sc.set(r * (0.8 + g * 0.5), r * (0.5 + h * 0.3), r * (0.8 + k * 0.5)));
        return { kind: 0, matrix: tm, colour: tc.set(shades[Math.floor(a * 997) % shades.length]) };
      },
    });
  }

  update(x, z, dx, dz, halfView) { this.scatter.update(x, z, dx, dz, halfView); }
}
