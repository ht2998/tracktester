// =====================================================================
// SCENERY: buildings, walls, barriers and fences around the test area.
// For now they're for looks and for sound: buildings and walls reflect
// the car's sound back as echoes. You can drive through them; crashes
// (with crush physics for both the car and the barriers) come later.
// Everything repeated (tyres, posts, wall blocks, rails) is drawn with
// instancing, so each kind of piece is a single draw call.
//
// buildScenery(scene) returns the echo surfaces: [{ min, max, reflect }]
//   reflect: how much sound bounces back (1 = solid building, 0.1 = mesh fence)
// and, on that same list:
//   .colliders: what the car can hit, as boxes seen from above
//     { minX, maxX, minZ, maxZ, kind, hit(point, normal, speed) }
//     kind: 'building' (solid), 'concrete' (cracks), 'armco' (dents),
//           'tyres' (squash back), 'fence' (bulges back)
//   .roofs: where rain can't fall: { minX, maxX, minZ, maxZ, height }
// =====================================================================

import * as THREE from 'three';
import { LodInstances } from './lod.js';
// (a hit redraws a barrier where it is, so it has to sit on the hills too)
import { groundAt } from './ground.js';

// Version stamp: goes up by one every time this file changes, so the game
// can tell if your browser loaded an old saved copy (see updates.js)
export const BUILD = 45;

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const pos = new THREE.Vector3();
const scl = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// A repeating pattern painted on a canvas, used as a texture
// THE BUBBLE FOR STATIC THINGS: meshes that needn't be drawn when far off (far, in metres past their edge), and only
// cast shadows when near (shadow). cullScenery(at) is called by the renderer a few times a second
const CULL = [];
export function cullable(mesh, far = 600, shadow = 120) {
  const g = mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
  mesh.updateMatrixWorld(true);
  const c = g.boundingSphere.center.clone().applyMatrix4(mesh.matrixWorld);
  CULL.push({ mesh, x: c.x, y: c.y, z: c.z, r: g.boundingSphere.radius * mesh.matrixWorld.getMaxScaleOnAxis(), far, shadow, cast: mesh.castShadow });
  return mesh;
}
export function cullScenery(at) {
  for (const e of CULL) {
    const d = Math.hypot(e.x - at.x, e.y - at.y, e.z - at.z) - e.r;
    e.mesh.visible = d < e.far;
    if (e.cast) e.mesh.castShadow = d < e.shadow;      // (only things that cast shadows at all)
  }
}

// MERGED: many small static pieces (window frames, stripes...) as ONE mesh, so they cost one draw instead of hundreds.
// parts: [geometry, matrix, colour?] (with colours, the material should have vertexColors)
const _mm = new THREE.Matrix4(), _mn = new THREE.Matrix3();
function merged(parts, mat) {
  let n = 0; const gs = parts.map(([g]) => { const ng = g.index ? g.toNonIndexed() : g; n += ng.attributes.position.count; return ng; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  const v = new THREE.Vector3(); let o = 0;
  parts.forEach(([, m, c], i) => {
    const g = gs[i], P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    _mn.getNormalMatrix(m);
    for (let k = 0; k < P.count; k++, o++) {
      v.fromBufferAttribute(P, k).applyMatrix4(m); pos.set([v.x, v.y, v.z], o * 3);
      if (N) { v.fromBufferAttribute(N, k).applyMatrix3(_mn).normalize(); nor.set([v.x, v.y, v.z], o * 3); }
      if (U) uv.set([U.getX(k), U.getY(k)], o * 2);
      const cc = c ?? { r: 1, g: 1, b: 1 }; col.set([cc.r, cc.g, cc.b], o * 3);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return new THREE.Mesh(geo, mat);
}
const at = (x, y, z, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);

// SURFACE LIFE: a slight mottling (and, if asked, rain streaks and grime along the bottom), so a big flat wall reads
// as a real painted or concrete surface rather than a grey clay model. Paints onto a canvas already filled with its colour
function weather(g, w, h, { streaks = 1, grime = 1, mottle = 1 } = {}) {
  let t = 99; const R = () => { t = (t * 16807) % 2147483647; return t / 2147483647; };
  for (let i = 0; i < 900 * mottle; i++) {
    g.fillStyle = R() < 0.5 ? `rgba(0,0,0,${0.02 + R() * 0.035})` : `rgba(255,255,255,${0.02 + R() * 0.03})`;
    const r = 2 + R() * 10; g.fillRect(R() * w, R() * h, r, r * (0.5 + R()));
  }
  for (let i = 0; i < 40 * streaks; i++) {
    const x = R() * w, len = h * (0.15 + R() * 0.6), gr = g.createLinearGradient(0, 0, 0, len);
    gr.addColorStop(0, `rgba(40,36,30,${0.1 + R() * 0.12})`); gr.addColorStop(1, 'rgba(40,36,30,0)');
    g.fillStyle = gr; g.fillRect(x, 0, 1 + R() * 3, len);
  }
  const gb = g.createLinearGradient(0, h, 0, h * (1 - 0.22 * grime));
  gb.addColorStop(0, 'rgba(60,52,40,0.35)'); gb.addColorStop(1, 'rgba(60,52,40,0)');
  g.fillStyle = gb; g.fillRect(0, h * (1 - 0.22 * grime), w, h * 0.22 * grime);
}
function canvasTexture(w, h, paint, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

// Lay pieces along a straight line from (ax, az) to (bx, bz), every `step` metres
function along(ax, az, bx, bz, step) {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.round(len / step));
  const angle = Math.atan2(bx - ax, bz - az);
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, angle, len: len / n });
  }
  return out;
}

// Everything the car can hit, and everything with a roof (filled in as the
// scenery is built)
let COLLIDERS = [];
let ROOFS = [];
function addCollider(minX, maxX, minZ, maxZ, kind, extra = {}) {
  const c = { minX, maxX, minZ, maxZ, kind, ...extra };
  COLLIDERS.push(c);
  return c;
}
// The box (seen from above) around a straight piece centred at (x, z),
// running along `angle`, `len` long and `thick` across
function pieceBox(c, x, z, angle, len, thick) {
  const ax = Math.sin(angle) * len / 2, az = Math.cos(angle) * len / 2;      // along
  const bx = Math.cos(angle) * thick / 2, bz = -Math.sin(angle) * thick / 2; // across
  const ex = Math.abs(ax) + Math.abs(bx), ez = Math.abs(az) + Math.abs(bz);
  c.minX = x - ex; c.maxX = x + ex; c.minZ = z - ez; c.maxZ = z + ez;
  // (and the box itself, turned with the piece: what the car actually hits,
  // so a wall at an angle stops the car where you see it, not at the
  // square around it)
  c.ob = { x, z, ux: Math.sin(angle), uz: Math.cos(angle), hl: len / 2, hw: thick / 2 };
  return c;
}
const across = (angle) => ({ x: Math.cos(angle), z: -Math.sin(angle) });   // sideways to a run
// How far along a run a point is, and from the piece at (x, z)
const alongDist = (p, x, z, angle) => Math.abs((p.x - x) * Math.sin(angle) + (p.z - z) * Math.cos(angle));

const box = (minX, minY, minZ, maxX, maxY, maxZ, reflect) => ({
  min: new THREE.Vector3(minX, minY, minZ),
  max: new THREE.Vector3(maxX, maxY, maxZ),
  reflect,
});

// ---------------------------------------------------------------------
// BUILDINGS
// ---------------------------------------------------------------------

// A row of pit garages, built along the z axis with the open fronts facing
// -x (towards the start straight). Each bay has its roller door rolled up
// and is fitted out like a working garage: racking along the back wall
// with parts boxes and spare tyres, a red tool chest and a tool board on
// the wall, stacks of wheels, a trolley jack and axle stands, a parts
// trolley, an oil drum, and strip lights in the ceiling.
// Everything repeated is instanced, so the whole row is a few dozen draws.

// Draw one shape many times: list of [x, y, z, turnY, sx, sy, sz] (and an
// optional colour per copy)
function many(scene, geo, mat, list, colours) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  list.forEach(([x, y, z, ry = 0, sx = 1, sy = 1, sz = 1], i) => {
    q.setFromAxisAngle(UP, ry);
    mesh.setMatrixAt(i, m4.compose(pos.set(x, y, z), q, scl.set(sx, sy, sz)));
    if (colours) mesh.setColorAt(i, new THREE.Color(colours[i % colours.length]));
  });
  mesh.count = list.length;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function buildGarages(scene, x, z0, z1, depth = 10, height = 5) {
  const len = z1 - z0;
  const bays = Math.floor(len / 6);
  const bayLen = len / bays;
  const OPEN_W = 4.4, OPEN_H = 3.6;            // each doorway
  const back = x + depth;                      // the back wall
  const wallMat = new THREE.MeshStandardMaterial({
    map: canvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = '#eeece6';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.08)';          // panel joints
      for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 2);
      for (let x = 0; x < w; x += 128) g.fillRect(x, 0, 2, h);
      weather(g, w, h, { streaks: 0, grime: 0.25, mottle: 0.5 });     // (clean and kept up: just a faint mottling, not stained)
    }, 2, 1),
    roughness: 0.85,
  });
  const innerMat = new THREE.MeshStandardMaterial({ color: 0xe9e8e4, roughness: 0.9 });   // white painted inside
  const solid = (w, h, d, cx, cy, cz, mat = wallMat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    // anything standing on the ground is solid to the car
    if (cy - h / 2 < 0.5) addCollider(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, 'building');
    return m;
  };

  // --- The shell: back wall, end walls, walls between the bays, the
  // fascia above the doorways and the pillars between them ---
  solid(0.3, height, len, back - 0.15, height / 2, (z0 + z1) / 2);
  solid(depth, height, 0.3, x + depth / 2, height / 2, z0 + 0.15);
  solid(depth, height, 0.3, x + depth / 2, height / 2, z1 - 0.15);
  for (let i = 1; i < bays; i++) solid(depth - 0.3, height, 0.2, x + depth / 2, height / 2, z0 + i * bayLen, innerMat);
  solid(0.35, height - OPEN_H, len, x + 0.175, OPEN_H + (height - OPEN_H) / 2, (z0 + z1) / 2);
  const pillar = (bayLen - OPEN_W) / 2;
  for (let i = 0; i <= bays; i++) {
    const zc = z0 + i * bayLen;
    const w = i === 0 || i === bays ? pillar : pillar * 2;
    solid(0.35, OPEN_H, w, x + 0.175, OPEN_H / 2, i === 0 ? zc + w / 2 : i === bays ? zc - w / 2 : zc);
  }
  // THE FRONT, ABOVE THE DOORS: a band of dark glass along it (the offices and hospitality behind) and under it a
  // stripe in each bay's team colours, a light under each doorway's head; a clean metal edge to the roof
  {
    const band = height - OPEN_H;
    if (band > 0.9) {
      const glass = new THREE.MeshStandardMaterial({ color: 0x22313d, roughness: 0.1, metalness: 0.5 });
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(len - 0.6, band - 0.55), glass);
      gl.rotation.y = -Math.PI / 2; gl.position.set(x - 0.012, OPEN_H + 0.35 + (band - 0.55) / 2, (z0 + z1) / 2); scene.add(gl);
      const mg = new THREE.BoxGeometry(0.04, band - 0.55, 0.06), parts = [];
      for (let k = 0; k <= Math.round(len / 2); k++) parts.push([mg, at(x - 0.02, OPEN_H + 0.35 + (band - 0.55) / 2, z0 + 0.3 + (len - 0.6) * k / Math.round(len / 2))]);
      scene.add(merged(parts, new THREE.MeshStandardMaterial({ color: 0xb9bec2, roughness: 0.4, metalness: 0.6 })));
    }
    const TEAM = [[0xc8102e, 0xf2f2f2], [0x0b2a5b, 0xe0b322], [0x1f7a4a, 0xf2f2f2], [0xf47b20, 0x1a1a1a], [0x6a2c91, 0xd8d8d8], [0x00857c, 0xffffff], [0x1a1a1a, 0xd52b1e], [0x2a6fdb, 0xffffff]];
    const sp = [], g1 = new THREE.PlaneGeometry(bayLen - 0.3, 0.2), g2 = new THREE.PlaneGeometry(bayLen - 0.3, 0.06);
    for (let i = 0; i < bays; i++) {
      const [c1, c2] = TEAM[i % TEAM.length], zc = z0 + (i + 0.5) * bayLen;
      sp.push([g1, at(x - 0.014, OPEN_H + 0.17, zc, -Math.PI / 2), new THREE.Color(c1)], [g2, at(x - 0.014, OPEN_H + 0.04, zc, -Math.PI / 2), new THREE.Color(c2)]);
    }
    scene.add(merged(sp, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })));
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, len + 0.6), new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.35, metalness: 0.7 }));
    edge.position.set(x - 2.0, height + 0.15, (z0 + z1) / 2); scene.add(edge);
  }
  // THE UPPER FLOOR: hospitality and team offices over the garages, set back behind a balcony along the front, glass
  // all along it, and a light roof that overhangs it (how pit buildings are: two floors and more, not a bare shed)
  const UP = 3.4;
  {
    const sb = 1.6, ux = x + sb, ud = depth - sb, base = height + 0.3;
    const glass = new THREE.MeshStandardMaterial({ color: 0x31506a, roughness: 0.06, metalness: 0.6, envMapIntensity: 1.2 });
    const g = new THREE.Mesh(new THREE.BoxGeometry(0.1, UP - 0.3, len - 0.4), glass);
    g.position.set(ux + 0.05, base + (UP - 0.3) / 2, (z0 + z1) / 2); g.castShadow = true; scene.add(g);
    const back = new THREE.Mesh(new THREE.BoxGeometry(ud - 0.1, UP - 0.3, len - 0.2), wallMat);
    back.position.set(ux + 0.1 + (ud - 0.1) / 2, base + (UP - 0.3) / 2, (z0 + z1) / 2); back.castShadow = true; scene.add(back);
    const mull = new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.35, metalness: 0.7 });
    const nM = Math.round(len / 1.8), mg = new THREE.BoxGeometry(0.06, UP - 0.3, 0.07), mp = [];
    for (let k = 0; k <= nM; k++) mp.push([mg, at(ux, base + (UP - 0.3) / 2, z0 + 0.2 + (len - 0.4) * k / nM)]);
    mp.push([new THREE.BoxGeometry(0.08, 0.06, len), at(x - 0.9, base + 1.02, (z0 + z1) / 2)]);   // (the balcony's top rail)
    scene.add(merged(mp, mull));
    // the balcony: a glass balustrade on a steel rail along the front edge of the garages' roof
    const bal = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.0, len), new THREE.MeshStandardMaterial({ color: 0xbfd6e2, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.35 }));
    bal.position.set(x - 0.9, base + 0.5, (z0 + z1) / 2); scene.add(bal);
    // its roof: a thin white blade reaching out over the balcony
    const lid = new THREE.Mesh(new THREE.BoxGeometry(ud + 3.2, 0.25, len + 1), new THREE.MeshStandardMaterial({ color: 0xf4f4f1, roughness: 0.5 }));
    lid.position.set(ux + ud / 2 - 1.6, base + UP - 0.15, (z0 + z1) / 2); lid.castShadow = true; scene.add(lid);
    const fasc = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.4, len + 1), new THREE.MeshStandardMaterial({ color: 0x1d2a36, roughness: 0.4 }));
    fasc.position.set(ux - 3.2 + 0.05, base + UP - 0.2, (z0 + z1) / 2); scene.add(fasc);
  }
  // Ceiling and roof slab (with an overhang over the doors)
  solid(depth, 0.1, len, x + depth / 2, height - 0.05, (z0 + z1) / 2, innerMat);
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(depth + 2, 0.3, len + 0.6),
    new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.7 })
  );
  roof.position.set(x + depth / 2 - 1, height + 0.15, (z0 + z1) / 2);
  roof.castShadow = true;
  scene.add(roof);
  ROOFS.push({ minX: x - 2, maxX: x + depth, minZ: z0 - 0.3, maxZ: z1 + 0.3, height });
  // Floor: smooth grey epoxy with a yellow line across each doorway
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(depth - 0.3, len - 0.3, Math.ceil(depth / 2), Math.ceil(len / 2)),   // (2 m squares: it bends over the ground with the rest)
    new THREE.MeshStandardMaterial({ color: 0x8d9196, roughness: 0.35, metalness: 0.05 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(x + depth / 2, 0.012, (z0 + z1) / 2);
  floor.receiveShadow = true;
  scene.add(floor);

  // Per-bay pieces, gathered into lists and drawn instanced
  const L = {
    drum: [], upright: [], shelf: [], bin: [], binColour: [], shelfTyre: [], chest: [], chestTop: [],
    board: [], stackTyre: [], jackBody: [], jackHandle: [], stand: [], standTop: [], trolley: [],
    trolleyWheel: [], drum2: [], strip: [], line: [], lamp: [], lampPole: [],
  };
  const binColours = [0x2c64c8, 0xd23a2a, 0xe8b72c, 0x3f8f4a, 0x555a60];
  for (let i = 0; i < bays; i++) {
    const zc = z0 + (i + 0.5) * bayLen;
    // the inside faces of the bay's side walls (the end walls are thicker than the ones between bays)
    const zl = zc - bayLen / 2 + (i === 0 ? 0.3 : 0.1) + 0.03;
    const zr = zc + bayLen / 2 - (i === bays - 1 ? 0.3 : 0.1) - 0.03;
    // the rolled-up door at the top of the doorway
    L.drum.push([x + 0.45, OPEN_H - 0.2, zc, 0, 1, OPEN_W, 1]);
    // a yellow line across the doorway
    L.line.push([x + 0.6, 0.015, zc, 0, 0.08, 1, OPEN_W]);
    // Racking: two shelving units against the back wall
    for (const zs of [zc - 1.3, zc + 1.3]) {
      const rx = back - 0.6;
      addCollider(rx - 0.32, rx + 0.32, zs - 1.0, zs + 1.0, 'building');   // the racking
      for (const dz of [-0.95, 0.95]) for (const dx of [-0.28, 0.28]) L.upright.push([rx + dx, 1.25, zs + dz]);
      for (const h of [0.15, 0.85, 1.55, 2.25]) {
        L.shelf.push([rx, h, zs]);
        if (h < 0.5) {
          // spare tyres on the bottom shelf
          for (const t of [-0.6, 0, 0.6]) L.shelfTyre.push([rx, h + 0.32, zs + t]);
        } else {
          // parts boxes on the rest, in assorted colours and sizes
          for (let b = 0; b < 4; b++) {
            if (Math.random() < 0.2) continue;
            const s = 0.7 + Math.random() * 0.5;
            L.bin.push([rx + (Math.random() - 0.5) * 0.1, h + 0.13 * s, zs - 0.7 + b * 0.47, (Math.random() - 0.5) * 0.2, s, s, s]);
            L.binColour.push(binColours[(Math.random() * binColours.length) | 0]);
          }
        }
      }
    }
    // A red tool chest against one side wall, with a tool board above it
    const side = i % 2 ? 1 : -1;
    const wallZ = side > 0 ? zr : zl;
    // (turned so its back is against the wall: 0.55 m deep, 1 m wide)
    L.chest.push([x + 5.5, 0.55, wallZ - side * 0.3, side > 0 ? Math.PI / 2 : -Math.PI / 2]);
    L.chestTop.push([x + 5.5, 1.22, wallZ - side * 0.3, side > 0 ? Math.PI / 2 : -Math.PI / 2]);
    L.board.push([x + 5.5, 1.95, wallZ - side * 0.02, side > 0 ? Math.PI : 0]);
    addCollider(x + 5.0, x + 6.0, Math.min(wallZ, wallZ - side * 0.58), Math.max(wallZ, wallZ - side * 0.58), 'building');   // the tool chest
    // Stacks of wheels by the doorway on the other side
    const tyreZ = side > 0 ? zl + 0.45 : zr - 0.45;
    for (const sx of [x + 1.3, x + 2.1]) {
      const n = 2 + ((Math.random() * 3) | 0);
      for (let k = 0; k < n; k++) L.stackTyre.push([sx, 0.11 + k * 0.205, tyreZ, 0, 1, 1, 1]);
    }
    // A trolley jack and four axle stands in the middle, ready for a car
    L.jackBody.push([x + 3.4, 0.08, zc + 0.3, Math.PI / 2]);
    L.jackHandle.push([x + 4.15, 0.45, zc + 0.3, 0]);
    for (const [dx, dz] of [[-1.1, -0.75], [-1.1, 0.75], [1.1, -0.75], [1.1, 0.75]]) {
      L.stand.push([x + 5 + dx, 0.18, zc + dz]);
      L.standTop.push([x + 5 + dx, 0.4, zc + dz]);
    }
    // A parts trolley and an oil drum
    L.trolley.push([x + 7.4, 0.45, wallZ - side * 0.5, 0]);
    L.trolley.push([x + 7.4, 0.12, wallZ - side * 0.5, 0, 1, 0.4, 1]);
    for (const [dx, dz] of [[-0.3, -0.2], [-0.3, 0.2], [0.3, -0.2], [0.3, 0.2]]) L.trolleyWheel.push([x + 7.4 + dx, 0.04, wallZ - side * 0.5 + dz]);
    L.drum2.push([back - 1.6, 0.44, side > 0 ? zl + 0.5 : zr - 0.5]);
    { const dz = side > 0 ? zl + 0.5 : zr - 0.5; addCollider(back - 1.9, back - 1.3, dz - 0.3, dz + 0.3, 'building'); }   // the oil drum
    // Strip lights in the ceiling, and a work lamp on a stand
    for (const dx of [2.5, 6.5]) L.strip.push([x + dx, height - 0.14, zc]);
    L.lamp.push([x + 2.6, 1.55, zc - 1.6, -0.5]);
    L.lampPole.push([x + 2.6, 0.75, zc - 1.6]);
  }

  // Shapes and materials
  const steelBlue = new THREE.MeshStandardMaterial({ color: 0x2e5aa8, metalness: 0.5, roughness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.8, roughness: 0.4 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.85 });
  const chestRed = new THREE.MeshStandardMaterial({
    map: canvasTexture(64, 128, (g, w, h) => {                      // drawers with handles
      g.fillStyle = '#c3221c';
      g.fillRect(0, 0, w, h);
      for (let y = 6; y < h; y += 15) {
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect(0, y + 12, w, 2);
        g.fillStyle = '#d8dadc';
        g.fillRect(8, y + 4, w - 16, 3);
      }
    }),
    metalness: 0.4, roughness: 0.4,
  });
  const boardMat = new THREE.MeshStandardMaterial({
    map: canvasTexture(256, 128, (g, w, h) => {                     // pegboard with tool outlines
      g.fillStyle = '#5b6168';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      for (let y = 4; y < h; y += 8) for (let xx = 4; xx < w; xx += 8) g.fillRect(xx, y, 2, 2);
      g.fillStyle = '#c9ccd0';
      for (let k = 0; k < 9; k++) {                                // spanners, longest to shortest
        const sx = 12 + k * 12, len = 70 - k * 5;
        g.fillRect(sx, 20, 4, len);
        g.beginPath(); g.arc(sx + 2, 18, 5, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#d23a2a';                                      // screwdrivers
      for (let k = 0; k < 6; k++) g.fillRect(130 + k * 10, 24, 6, 22);
      g.fillStyle = '#c9ccd0';
      for (let k = 0; k < 6; k++) g.fillRect(132 + k * 10, 46, 2, 26);
      g.fillStyle = '#2b2b2b';                                      // a hammer and pliers
      g.fillRect(210, 20, 6, 60);
      g.fillStyle = '#9aa0a6';
      g.fillRect(200, 16, 26, 10);
      g.fillRect(232, 30, 4, 50);
      g.fillRect(240, 30, 4, 50);
    }),
    roughness: 0.8,
  });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 2.2 });
  const tyreGeo = new THREE.TorusGeometry(0.24, 0.1, 10, 24);
  tyreGeo.rotateX(Math.PI / 2);                                     // lying flat
  const sideTyreGeo = new THREE.TorusGeometry(0.24, 0.09, 10, 24);  // standing on the shelf
  const yellow = new THREE.MeshStandardMaterial({ color: 0xe8c22a, roughness: 0.6 });
  const doorTex = canvasTexture(64, 64, (g, w, h) => {
    g.fillStyle = '#8f979f';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y, w, 1); }
  }, 1, 6);
  const drumGeo = new THREE.CylinderGeometry(0.28, 0.28, 1, 16);
  drumGeo.rotateX(Math.PI / 2);                                     // along z, across the doorway

  many(scene, drumGeo, new THREE.MeshStandardMaterial({ map: doorTex, metalness: 0.4, roughness: 0.5 }), L.drum);
  many(scene, new THREE.BoxGeometry(1, 0.01, 1), yellow, L.line).castShadow = false;
  many(scene, new THREE.BoxGeometry(0.05, 2.5, 0.05), steelBlue, L.upright);
  many(scene, new THREE.BoxGeometry(0.6, 0.04, 1.95), steel, L.shelf);
  const bins = many(scene, new THREE.BoxGeometry(0.4, 0.26, 0.38), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), L.bin, L.binColour);
  bins.instanceColor.needsUpdate = true;
  many(scene, sideTyreGeo, black, L.shelfTyre);
  many(scene, new THREE.BoxGeometry(0.55, 1.0, 1.0), chestRed, L.chest);
  many(scene, new THREE.BoxGeometry(0.5, 0.34, 0.95), chestRed, L.chestTop);
  many(scene, new THREE.PlaneGeometry(2.2, 1.1), boardMat, L.board).castShadow = false;
  many(scene, tyreGeo, black, L.stackTyre);
  many(scene, new THREE.BoxGeometry(0.3, 0.12, 0.7), new THREE.MeshStandardMaterial({ color: 0xc3221c, metalness: 0.4, roughness: 0.45 }), L.jackBody);
  const handle = new THREE.CylinderGeometry(0.018, 0.018, 1.0, 8);
  handle.rotateZ(1.0);
  many(scene, handle, steel, L.jackHandle);
  many(scene, new THREE.ConeGeometry(0.16, 0.36, 4), new THREE.MeshStandardMaterial({ color: 0xd23a2a, metalness: 0.4, roughness: 0.5 }), L.stand);
  many(scene, new THREE.CylinderGeometry(0.03, 0.03, 0.12, 8), steel, L.standTop);
  many(scene, new THREE.BoxGeometry(0.9, 0.05, 0.55), steel, L.trolley);
  many(scene, new THREE.SphereGeometry(0.04, 8, 6), black, L.trolleyWheel);
  many(scene, new THREE.CylinderGeometry(0.29, 0.29, 0.88, 18), new THREE.MeshStandardMaterial({ color: 0x1d5fa8, metalness: 0.5, roughness: 0.45 }), L.drum2);
  many(scene, new THREE.BoxGeometry(1.4, 0.06, 0.18), lightMat, L.strip).castShadow = false;
  many(scene, new THREE.BoxGeometry(0.08, 0.22, 0.3), lightMat, L.lamp).castShadow = false;
  many(scene, new THREE.CylinderGeometry(0.02, 0.03, 1.5, 8), black, L.lampPole);

  return [box(x, 0, z0, x + depth, height, z1, 1)];
}

// An office block / race control tower: windows in bands
function buildOffice(scene, x0, z0, x1, z1, height) {
  const w = x1 - x0, d = z1 - z0;
  const floors = Math.round(height / 3.2);
  const facade = canvasTexture(256, 256, (g, cw, ch) => {
    g.fillStyle = '#c9c4b8';
    g.fillRect(0, 0, cw, ch);
    // One floor per texture repeat: a band of windows with frames
    g.fillStyle = '#2b3a48';
    g.fillRect(0, ch * 0.3, cw, ch * 0.45);
    g.fillStyle = 'rgba(150,190,220,0.35)';      // sky reflected in the glass
    g.fillRect(0, ch * 0.3, cw, ch * 0.12);
    g.fillStyle = '#c9c4b8';
    for (let x = 0; x < cw; x += 64) g.fillRect(x, ch * 0.3, 5, ch * 0.45);
  }, 1, floors);
  const mat = new THREE.MeshStandardMaterial({ map: facade, roughness: 0.75 });
  const block = new THREE.Mesh(new THREE.BoxGeometry(w, height, d), mat);
  // Stretch the window pattern to the building's width on each side
  facade.repeat.set(Math.max(1, Math.round(Math.max(w, d) / 4)), floors);
  block.position.set((x0 + x1) / 2, height / 2, (z0 + z1) / 2);
  block.castShadow = block.receiveShadow = true;
  scene.add(block);
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.4, 0.4, d + 0.4),
    new THREE.MeshStandardMaterial({ color: 0x55595e, roughness: 0.8 })
  );
  roof.position.set((x0 + x1) / 2, height + 0.2, (z0 + z1) / 2);
  scene.add(roof);
  addCollider(x0, x1, z0, z1, 'building');
  ROOFS.push({ minX: x0 - 0.2, maxX: x1 + 0.2, minZ: z0 - 0.2, maxZ: z1 + 0.2, height });
  return [box(x0, 0, z0, x1, height, z1, 1)];
}

// ---------------------------------------------------------------------
// BARRIERS
// ---------------------------------------------------------------------

// Concrete wall: 2 m blocks (1.375 m tall) with joints, red and white kerb-style paint
// along the bottom. Each run is [ax, az, bx, bz].
function buildConcreteWalls(scene, runs) {
  const H = 1.375, T = 0.5, STEP = 2;
  const pieces = runs.flatMap(([ax, az, bx, bz]) => along(ax, az, bx, bz, STEP).slice(0, -1).map((p, i, arr) => {
    // centre each block between this point and the next
    const t = (i + 0.5) / arr.length;
    return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, angle: p.angle, len: p.len, i };
  }));
  // (photographed cast concrete, Poly Haven's CC0 Concrete Wall 009, with all four of its maps: see CREDITS.md)
  const concrete = typeof document !== 'undefined' ? new THREE.TextureLoader().load('concwall.jpg', (t) => { t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; }) : canvasTexture(128, 64, (g, w, h) => {
    g.fillStyle = '#b8b5ae';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 600; i++) {               // speckle
      g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.fillStyle = 'rgba(0,0,0,0.25)';             // the joint at each block's end
    g.fillRect(0, 0, 2, h);
  });
  // (each block cast to the real shape: a broad foot that slopes in, the
  // straight face above it, the top edge taken off)
  const block = (pts, out = 0) => {
    const sh = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? sh.lineTo(x + Math.sign(x) * out, y) : sh.moveTo(x + Math.sign(x) * out, y)));
    return new THREE.ExtrudeGeometry(sh, { depth: STEP - 0.02, bevelEnabled: false }).translate(0, -H / 2, -(STEP - 0.02) / 2);
  };
  const half = T / 2, prof = [[-0.33, 0], [0.33, 0], [0.33, 0.07], [half, 0.42], [half, H - 0.05], [half - 0.04, H], [-half + 0.04, H], [-half, H - 0.05], [-half, 0.42], [-0.33, 0.07]];
  concrete.wrapS = concrete.wrapT = THREE.RepeatWrapping; concrete.repeat?.set(1 / STEP, 1 / H);
  const cMaps = typeof document !== 'undefined' ? ['concwallnrm.jpg', 'concwallrough.jpg', 'concwallao.jpg'].map((f) => { const t = new THREE.TextureLoader().load(f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / STEP, 1 / H); return t; }) : [null, null, null];
  // (in the detail bubble: the cast shape close by, a plain box far off, none out of sight; each block
  // leaning with the slope along it, so the wall follows the hills: see liftOntoGround)
  const walls = new LodInstances(new THREE.MeshStandardMaterial({ map: concrete, normalMap: cMaps[0], normalScale: new THREE.Vector2(0.7, 0.7), roughness: cMaps[1] ? 1 : 0.9, roughnessMap: cMaps[1], aoMap: cMaps[2], aoMapIntensity: 1 }), pieces.length, [
    { geo: block(prof), far: 90, shadow: true },
    { geo: new THREE.BoxGeometry(T, H, STEP - 0.02), far: 400 },
  ]);
  // A painted stripe along the bottom, alternating red and white per block (round its sloping foot)
  const stripe = new LodInstances(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), pieces.length, [
    { geo: block([[-0.335, 0], [0.335, 0], [0.335, 0.07], [0.318, 0.25], [-0.318, 0.25], [-0.335, 0.07]]).translate(0, H / 2 - 0.125, 0), far: 70 },
    { geo: new THREE.BoxGeometry(T + 0.01, 0.25, STEP - 0.02), far: 250 },
  ]);
  walls.userData.followGround = stripe.userData.followGround = { len: STEP };
  const red = new THREE.Color(0xc8282a), white = new THREE.Color(0xf2f2ee);
  pieces.forEach((p, i) => {
    q.setFromAxisAngle(UP, p.angle);
    walls.setMatrixAt(i, m4.compose(pos.set(p.x, H / 2, p.z), q, scl.set(1, 1, p.len / STEP)));
    stripe.setMatrixAt(i, m4.compose(pos.set(p.x, 0.125, p.z), q, scl.set(1, 1, p.len / STEP)));
    stripe.setColorAt(i, i % 2 ? red : white);
  });
  walls.castShadow = walls.receiveShadow = true;
  scene.add(walls, stripe);

  // Cracks: a hit leaves a crack pattern on the wall (bigger the harder the
  // hit) and knocks off a few chips of concrete. The wall itself doesn't move.
  const crackTex = [0, 1, 2].map(() => canvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const branch = (x, y, a, len, width) => {
      if (len < 6 || width < 0.4) return;
      let cx = x, cy = y;
      g.strokeStyle = 'rgba(25,24,22,0.85)';
      g.lineWidth = width;
      g.beginPath(); g.moveTo(cx, cy);
      for (let k = 0; k < 5; k++) {
        a += (Math.random() - 0.5) * 0.7;
        cx += Math.cos(a) * len / 5; cy += Math.sin(a) * len / 5;
        g.lineTo(cx, cy);
        if (Math.random() < 0.35) branch(cx, cy, a + (Math.random() < 0.5 ? 0.8 : -0.8), len * 0.5, width * 0.6);
      }
      g.stroke();
    };
    for (let k = 0; k < 7; k++) branch(w / 2, h / 2, (k / 7) * Math.PI * 2 + Math.random() * 0.5, 70 + Math.random() * 50, 3);
    g.fillStyle = 'rgba(40,38,35,0.55)';           // the crushed spot in the middle
    g.beginPath(); g.arc(w / 2, h / 2, 10, 0, Math.PI * 2); g.fill();
  }));
  const crackGeo = new THREE.PlaneGeometry(1, 1);
  const crackMats = crackTex.map((t) => new THREE.MeshStandardMaterial({
    map: t, transparent: true, depthWrite: false, roughness: 0.95,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  const cracks = [];
  const crackAt = (point, normal, speed) => {
    if (speed < 2) return null;
    const size = Math.min(1.5, 0.35 + speed * 0.05);
    const m = new THREE.Mesh(crackGeo, crackMats[(Math.random() * 3) | 0]);
    m.position.set(point.x + normal.x * 0.012, groundAt(point.x, point.z) + Math.min(H - size / 2, Math.max(size / 2, 0.45 + Math.random() * 0.2)), point.z + normal.z * 0.012);
    m.rotation.set(0, Math.atan2(normal.x, normal.z), Math.random() * Math.PI * 2);
    m.scale.setScalar(size);
    scene.add(m);
    cracks.push(m);
    if (cracks.length > 40) scene.remove(cracks.shift());
    return { chips: Math.min(14, Math.round(speed * 0.8)) };
  };
  // one hit box per block, so walls at any angle fit snugly
  for (const p of pieces) pieceBox(addCollider(0, 0, 0, 0, 'concrete', { hit: crackAt }), p.x, p.z, p.angle, p.len, 0.62);    // (as wide as its foot)
  return runs.map(([ax, az, bx, bz]) => box(Math.min(ax, bx) - T / 2, 0, Math.min(az, bz) - T / 2,
    Math.max(ax, bx) + T / 2, H, Math.max(az, bz) + T / 2, 0.55));
}

// A straight barrier run, cut into short stations so it can bend anywhere
// along its length: s = distance along, u = direction along, a = across
// (+a = to the left of someone walking from start to end)
function makeRun(ax, az, bx, bz, spacing) {
  const len = Math.hypot(bx - ax, bz - az);
  const angle = Math.atan2(bx - ax, bz - az);
  const n = Math.max(2, Math.round(len / spacing) + 1);
  const u = { x: Math.sin(angle), z: Math.cos(angle) };
  const a = across(angle);
  const s = Array.from({ length: n }, (_, i) => (i / (n - 1)) * len);
  return { ax, az, len, angle, n, u, a, s, ds: len / (n - 1) };
}
// Where a point is along a run (0..len), and whether it's on the run's left
const runPos = (r, p) => Math.max(0, Math.min(r.len, (p.x - r.ax) * r.u.x + (p.z - r.az) * r.u.z));
const gauss = (d, sigma) => Math.exp(-(d * d) / (2 * sigma * sigma));

// Armco: two W-profile steel rails on posts every 2 m. Each rail is one
// continuous strip with a bend point every 25 cm, so a hit bends it in a
// smooth curve exactly where (and as wide as) the car struck, deepest at
// the bottom rail (the height a car hits). Posts lean over only as far as
// the rail is pushed at that post.
function buildArmco(scene, runs, { back = 0 } = {}) {   // (back: which side, across the runs, is away from the track: the posts stand there, behind the rails)
  const SP = 0.25, POST_EVERY = 8;                     // posts every 2 m
  // (three rails stacked, as the circuits run it: painted white)
  const RAILS = [{ y: 0.5, give: 1 }, { y: 0.8, give: 0.75 }, { y: 1.1, give: 0.5 }];
  // The W profile (across, up) of each rail, relative to its centre
  const PROFILE = [[0, 0.155], [0.012, 0.135], [0.03, 0.1], [0.036, 0.075], [0.028, 0.045], [0.008, 0.012], [0.004, 0], [0.008, -0.012], [0.028, -0.045], [0.036, -0.075], [0.03, -0.1], [0.012, -0.135], [0, -0.155]];
  const list = runs.map(([ax, az, bx, bz]) => makeRun(ax, az, bx, bz, SP));
  let verts = 0, posts = 0;
  for (const r of list) {
    r.v0 = verts;
    verts += r.n * RAILS.length * PROFILE.length;
    r.dent = RAILS.map(() => new Float32Array(r.n));
    r.posts = [];
    for (let i = 0; i < r.n; i += POST_EVERY) r.posts.push({ i, k: posts++ });
    if ((r.n - 1) % POST_EVERY) r.posts.push({ i: r.n - 1, k: posts++ });
  }
  const position = new Float32Array(verts * 3);
  const index = [];
  for (const r of list) {
    RAILS.forEach((_, k) => {
      const base = r.v0 + k * r.n * PROFILE.length;
      for (let i = 0; i < r.n - 1; i++) {
        for (let j = 0; j < PROFILE.length - 1; j++) {
          const p = base + i * PROFILE.length + j, q2 = p + PROFILE.length;
          index.push(p, q2, p + 1, p + 1, q2, q2 + 1);
        }
      }
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
  // (the galvanised look: a photographed steel, a tile every 2 m along, once round the W)
  { const uv = new Float32Array(verts * 2);
    for (const r of list) RAILS.forEach((_, k) => { const base = r.v0 + k * r.n * PROFILE.length;
      for (let i = 0; i < r.n; i++) for (let j = 0; j < PROFILE.length; j++) { const v = base + i * PROFILE.length + j; uv[v * 2] = i * SP / 2; uv[v * 2 + 1] = j / (PROFILE.length - 1); } });
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
  geo.setIndex(index);
  const galv = typeof document !== 'undefined';   // (the photographed galvanised picture's no longer used: the rails are painted)
  // (and the zinc's own sheen: little crystals each catching the light a bit differently, broad weathered patches and
  // streaks where the rain runs down it, made here as a roughness map (no galvanised texture to be had))
  const galvR = galv ? new THREE.TextureLoader().load('galvrough.jpg') : null;
  if (galvR) galvR.wrapS = galvR.wrapT = THREE.RepeatWrapping;
  // (PAINTED WHITE, as the circuits' Armco is: a slightly glossy white paint over the steel, the zinc's weathering
  // showing through only as a little unevenness in its sheen)
  const steel = new THREE.MeshStandardMaterial({ color: 0xeeede6, roughness: galvR ? 0.55 : 0.45, roughnessMap: galvR, metalness: 0.1, side: THREE.DoubleSide });
  const railMesh = new THREE.Mesh(geo, steel);
  railMesh.castShadow = railMesh.receiveShadow = true;
  railMesh.frustumCulled = false;
  // (each post a steel channel)
  const postGeo = (() => {
    // (a channel: its web across the run, its two flanges along it; the rails bolt through its middle, a cap on top)
    const parts = [new THREE.BoxGeometry(0.1, 1.2, 0.012), new THREE.BoxGeometry(0.012, 1.2, 0.11).translate(0.05, 0, 0), new THREE.BoxGeometry(0.012, 1.2, 0.11).translate(-0.05, 0, 0),
      new THREE.BoxGeometry(0.11, 0.012, 0.12).translate(0, 0.6, 0)];
    const pos = [], nor = [];
    for (const g of parts) { const n = g.index ? g.toNonIndexed() : g; const P = n.attributes?.position, N = n.attributes?.normal; if (P?.array) pos.push(...P.array); if (N?.array) nor.push(...N.array); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return g;
  })();
  const postMesh = new THREE.InstancedMesh(postGeo,
    new THREE.MeshStandardMaterial({ color: 0x6b7178, roughness: 0.6, metalness: 0.5 }), posts);
  postMesh.castShadow = true;
  scene.add(postMesh);

  const tilt = new THREE.Quaternion(), turn = new THREE.Quaternion(), axis = new THREE.Vector3();
  // (lo..hi: only the stations that moved; the rest of the rail's left as it is)
  const draw = (r, lo = 0, hi = r.n - 1) => {
    RAILS.forEach((rail, k) => {
      const base = r.v0 + k * r.n * PROFILE.length;
      for (let i = lo; i <= hi; i++) {
        const d = r.dent[k][i];
        const cx = r.ax + r.u.x * r.s[i] + r.a.x * d, cz = r.az + r.u.z * r.s[i] + r.a.z * d;
        const sag = Math.abs(d) * 0.12;                 // a crushed rail sags a little
        const gy = groundAt(cx, cz);
        PROFILE.forEach(([px, py], j) => {
          const o = (base + i * PROFILE.length + j) * 3;
          position[o] = cx + r.a.x * px;
          position[o + 1] = gy + rail.y + py - sag;
          position[o + 2] = cz + r.a.z * px;
        });
      }
    });
    for (const p of r.posts) {
      if (p.i < lo - 1 || p.i > hi + 1) continue;
      const d = r.dent[0][p.i];
      // the post leans with the bottom rail (tilting about the run's own
      // direction moves its top across the run)
      axis.set(r.u.x, 0, r.u.z);
      const lean = Math.min(0.9, Math.abs(d) * 1.1) * Math.sign(d);
      tilt.setFromAxisAngle(axis, -lean);
      turn.setFromAxisAngle(UP, r.angle).premultiply(tilt);
      const px = r.ax + r.u.x * r.s[p.i] + r.a.x * (d * 0.5 + back * 0.1), pz = r.az + r.u.z * r.s[p.i] + r.a.z * (d * 0.5 + back * 0.1);   // (behind the rails, bolted to their backs)
      postMesh.setMatrixAt(p.k, m4.compose(pos.set(px, groundAt(px, pz) + 0.6 - Math.abs(d) * 0.05, pz), turn, scl.set(1, 1, 1)));
    }
    // Hit boxes: a 1 m piece every 4 stations, where the bottom rail now is
    for (const c of r.boxes) {
      let d = 0;
      for (let i = c.i0; i <= c.i1; i++) if (Math.abs(r.dent[0][i]) > Math.abs(d)) d = r.dent[0][i];
      const sm = (r.s[c.i0] + r.s[c.i1]) / 2;
      pieceBox(c.collider, r.ax + r.u.x * sm + r.a.x * d, r.az + r.u.z * sm + r.a.z * d, r.angle, r.s[c.i1] - r.s[c.i0], 0.16);
    }
  };
  for (const r of list) {
    r.boxes = [];
    for (let i0 = 0; i0 < r.n - 1; i0 += 4) {
      const c = { i0, i1: Math.min(r.n - 1, i0 + 4) };
      c.collider = addCollider(0, 0, 0, 0, 'armco', { hit: (pt, nrm, v) => dentAt(r, pt, nrm, v), repair: (pt, k) => straightenAt(r, pt, k), part: r });
      r.boxes.push(c);
    }
    draw(r);
  }
  // (the whole track's rails are one mesh: its shading's worked out again at most a few times a
  // second, not on every frame of a hit or of the marshals' straightening: that stalled phones)
  // A dent changes a few metres of one run: only those stations are sent to the graphics card and
  // re-shaded. (Sending and re-shading the whole track's rails, about a million triangles, on every
  // hit froze slower computers.)
  const P = PROFILE.length, _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  const range = (attr, start, count) => { if (attr.addUpdateRange) attr.addUpdateRange(start, count); else attr.updateRange = { offset: start, count }; attr.needsUpdate = true; };
  const finish = (r, lo, hi) => {
    if (!r) { geo.computeVertexNormals(); geo.attributes.normal.setUsage(THREE.DynamicDrawUsage); geo.computeBoundingSphere(); postMesh.instanceMatrix.needsUpdate = true; return; }
    const pos = geo.attributes.position, nor = geo.attributes.normal, N = nor.array;
    RAILS.forEach((_, k) => {
      const base = r.v0 + k * r.n * P;
      // (the normals of the stations that moved, from the faces either side of them)
      for (let v = (base + lo * P) * 3; v < (base + (hi + 1) * P) * 3; v++) N[v] = 0;
      for (let i = Math.max(0, lo - 1); i <= Math.min(r.n - 2, hi); i++) for (let j = 0; j < P - 1; j++) {
        const p = base + i * P + j, q = p + P;
        for (const [x, y, z] of [[p, q, p + 1], [p + 1, q, q + 1]]) {
          _a.fromArray(position, x * 3); _b.fromArray(position, y * 3).sub(_a); _c.fromArray(position, z * 3).sub(_a); _b.cross(_c);
          for (const w of [x, y, z]) { const st = Math.floor((w - base) / P); if (st < lo || st > hi) continue; N[w * 3] += _b.x; N[w * 3 + 1] += _b.y; N[w * 3 + 2] += _b.z; }
        }
      }
      for (let v = base + lo * P; v < base + (hi + 1) * P; v++) { const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1; N[v * 3] /= l; N[v * 3 + 1] /= l; N[v * 3 + 2] /= l; }
      range(pos, (base + lo * P) * 3, (hi - lo + 1) * P * 3); range(nor, (base + lo * P) * 3, (hi - lo + 1) * P * 3);
    });
    postMesh.instanceMatrix.needsUpdate = true;
  };
  finish();
  // THE RAILS IN PIECES: the whole track's Armco is about a million triangles, and as one mesh it was always drawn,
  // twice over (again for the shadows), wherever you were. Now it's drawn in 120 m pieces that share the one set of
  // points (so dents still work the same): only the pieces in view and near enough are drawn, and only the
  // nearest cast shadows
  {
    // (and pieces are gathered by area, every run of rail in a 250 m square drawn together: one draw per square
    // instead of one per run per 120 m, about 120 draws at a busy corner down to a few dozen)
    const CH = 120, CELL = 250, cells = new Map();
    for (const r of list) for (let a = 0; a < r.n - 1; a += CH) {
      const b = Math.min(r.n - 1, a + CH);
      const sm = r.s[Math.floor((a + b) / 2)], cx = r.ax + r.u.x * sm, cz = r.az + r.u.z * sm;
      const key = Math.floor(cx / CELL) + ',' + Math.floor(cz / CELL);
      let c = cells.get(key); if (!c) cells.set(key, c = { idx: [], x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, y: 0, n: 0 });
      RAILS.forEach((_, k) => { const base = r.v0 + k * r.n * P;
        for (let i = a; i < b; i++) for (let j = 0; j < P - 1; j++) { const p = base + i * P + j, q2 = p + P; c.idx.push(p, q2, p + 1, p + 1, q2, q2 + 1); } });
      for (const sv of [r.s[a], r.s[b]]) { const x = r.ax + r.u.x * sv, z = r.az + r.u.z * sv; c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.z0 = Math.min(c.z0, z); c.z1 = Math.max(c.z1, z); }
      c.y += groundAt(cx, cz) + 0.7; c.n++;
    }
    for (const c of cells.values()) {
      const g = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, geo.attributes[k]);
      g.setIndex(c.idx);
      const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, c.y / c.n, cz), Math.hypot(c.x1 - c.x0, c.z1 - c.z0) / 2 + 8);
      const m = new THREE.Mesh(g, steel); m.receiveShadow = true; m.castShadow = true;
      scene.add(m); cullable(m, 320, 70);
    }
  }
  // A hit: the dent is deepest where the car struck and fades out either
  // side; harder hits push further and spread wider
  const dentAt = (r, point, normal, speed) => {
    if (speed < 1.5) return null;
    const s0 = runPos(r, point);
    const away = -Math.sign(normal.x * r.a.x + normal.z * r.a.z) || 1;
    const push = 0.045 * speed;
    const sigma = 0.7 + 0.015 * speed;
    const reach = sigma * 3.1, lo = Math.max(0, Math.floor((s0 - reach) / r.ds)), hi = Math.min(r.n - 1, Math.ceil((s0 + reach) / r.ds));
    RAILS.forEach((rail, k) => {
      const dent = r.dent[k];
      for (let i = lo; i <= hi; i++) {
        const f = gauss(r.s[i] - s0, sigma);
        if (f < 0.01) continue;
        const room = Math.max(0, 0.9 - Math.abs(dent[i]));
        dent[i] += away * Math.min(room, push * f * rail.give);
      }
    });
    draw(r, lo, hi);
    finish(r, lo, hi);
    return { absorb: 0.5 };
  };
  // Repaired (by the marshals): the rail pulled straight bit by bit, k of
  // the way each time, within a few metres of the point
  const straightenAt = (r, point, k) => {
    const s0 = runPos(r, point);
    let left = 0;
    const lo = Math.max(0, Math.floor((s0 - 4) / r.ds)), hi = Math.min(r.n - 1, Math.ceil((s0 + 4) / r.ds));
    RAILS.forEach((rail, j) => {
      const dent = r.dent[j];
      for (let i = lo; i <= hi; i++) { if (Math.abs(r.s[i] - s0) > 4) continue; dent[i] *= 1 - k; if (Math.abs(dent[i]) < 0.004) dent[i] = 0; left = Math.max(left, Math.abs(dent[i])); }
    });
    draw(r, lo, hi);
    finish(r, lo, hi);
    return left;
  };
  return list.map((r) => {
    const bx = r.ax + r.u.x * r.len, bz = r.az + r.u.z * r.len;
    return box(Math.min(r.ax, bx) - 0.1, 0, Math.min(r.az, bz) - 0.1, Math.max(r.ax, bx) + 0.1, 1, Math.max(r.az, bz) + 0.1, 0.35);
  });
}

// Tyre barrier: stacks of old tyres, bolted together, with a belt of
// conveyor rubber across the front (here: the stacks, 4 high, 2 deep)
// belt: red-and-white panels across the front (the kind put on the walls at the big stops):
// each panel rides with its stack, shoved back and knocked askew with it when hit
function buildTyreWalls(scene, runs, { belt = false } = {}) {
  const R = 0.32, STEP = 0.62, HIGH = 4, ROWS = 2;
  const columns = [];
  const spots = runs.flatMap(([ax, az, bx, bz]) => {
    const pts = along(ax, az, bx, bz, STEP);
    const out = [];
    for (const p of pts) {
      const lx = Math.cos(p.angle), lz = -Math.sin(p.angle);   // across the run
      const col = { x: p.x, z: p.z, angle: p.angle, push: 0, tyres: [] };
      columns.push(col);
      for (let row = 0; row < ROWS; row++) {
        for (let level = 0; level < HIGH; level++) {
          const t = { x: p.x + lx * row * STEP, z: p.z + lz * row * STEP, y: 0.11 + level * 0.22, level, jx: 0, jz: 0, tilt: 0, spin: Math.random() * Math.PI, col };
          out.push(t);
          col.tyres.push(t);
        }
      }
    }
    return out;
  });
  // (in the detail bubble: the full tyre close by, simpler ones further out, chunky low-poly
  // rings far off, none once they're only dots; shadows out to the middle distance)
  const tyreGeo = (a, b) => new THREE.TorusGeometry(R - 0.09, 0.1, a, b).rotateX(Math.PI / 2);
  const tyres = new LodInstances(new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.92 }), spots.length, [
    { geo: tyreGeo(8, 18), far: 25, shadow: true },
    { geo: tyreGeo(5, 10), far: 90, shadow: true },
    { geo: tyreGeo(3, 6), far: 350 },
  ]);
  const shade = new THREE.Color();
  spots.forEach((s, i) => {
    q.setFromAxisAngle(UP, s.spin);
    tyres.setMatrixAt(i, m4.compose(pos.set(s.x, s.y, s.z), q, scl.set(1, 1.15, 1)));
    // painted: red, white, red, white up each stack, both rows alike
    tyres.setColorAt(i, shade.set(s.level % 2 ? 0xe9e6df : 0xb42a24));
  });
  tyres.castShadow = tyres.receiveShadow = true;
  scene.add(tyres);
  // the panels: one per stack, red and white in turn, standing just in front of the front row
  // THE BOARDS: a continuous board along the front of every wall and another along the back,
  // holding the stacks together (as real ones nearly always have); each stack's piece of it
  // rides with that stack, so a hit bends the board where it struck. The front one at the big
  // stops (belt) in long red and white lengths, elsewhere in plain dark rubber
  void belt;
  const panels = null;   // (no boards any more: the tyres themselves painted instead)
  const drawPanels = () => {
    if (!panels) return;
    columns.forEach((c, i) => {
      const a = across(c.angle), top = c.tyres.reduce((t, ty) => Math.max(t, ty.tilt), 0);
      q.setFromAxisAngle(UP, c.angle).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.sin(c.angle), 0, Math.cos(c.angle)), top * 0.6 * Math.sign(c.push || 1)));
      const g = groundAt(c.x, c.z) + 0.47;
      for (const [k, o] of [[0, -R - 0.03 + c.push], [1, (ROWS - 1) * STEP + R + 0.03 + c.push * 0.6]]) panels.setMatrixAt(i * 2 + k, m4.compose(pos.set(c.x + a.x * o, g, c.z + a.z * o), q, scl.set(1, 1, 1)));
    });
    panels.instanceMatrix.needsUpdate = true;
  };

  // Squashing back: a hit shoves the stacks near the impact back (the
  // front row squashes into the back row), and knocks the tyres askew,
  // the top ones most. Each column of stacks is its own hit box.
  const colBox = (c) => {
    const a = across(c.angle);
    const near = -R + c.push, far = STEP + R + c.push * 0.6;     // the back row moves less
    const xs = [c.x + a.x * near, c.x + a.x * far], zs = [c.z + a.z * near, c.z + a.z * far];
    const ax = Math.abs(Math.sin(c.angle)) * R, az = Math.abs(Math.cos(c.angle)) * R;
    c.collider.minX = Math.min(...xs) - ax; c.collider.maxX = Math.max(...xs) + ax;
    c.collider.minZ = Math.min(...zs) - az; c.collider.maxZ = Math.max(...zs) + az;
    const mid = (near + far) / 2;
    c.collider.ob = { x: c.x + a.x * mid, z: c.z + a.z * mid, ux: Math.sin(c.angle), uz: Math.cos(c.angle), hl: R, hw: (far - near) / 2 };
  };
  for (const c of columns) { c.collider = addCollider(0, 0, 0, 0, 'tyres', { hit: (pt, n, v, vel) => squashAt(pt, n, v, vel), repair: (pt, k) => restackAt(pt, k), part: columns }); colBox(c); }
  const squashAt = (point, normal, speed, vel = null) => {
    if (speed < 1.5) return null;
    const hit = [];
    // (the way the car was going, flat: the tyres are shoved and thrown that way, not just straight back)
    const vl = vel ? Math.hypot(vel.x, vel.z) : 0, dx = vl > 0.5 ? vel.x / vl : -normal.x, dz = vl > 0.5 ? vel.z / vl : -normal.z;
    for (const c of columns) {
      const d = alongDist(point, c.x, c.z, c.angle);
      if (d > 1.6) continue;
      hit.push(c);
      const fall = Math.pow(Math.cos((Math.PI / 2) * d / 1.6), 2);
      const a = across(c.angle);
      const away = -Math.sign(normal.x * a.x + normal.z * a.z);
      const room = 0.55 - Math.abs(c.push);
      const amount = Math.max(0, Math.min(room, 0.05 * speed * fall));
      c.push += away * amount;
      // (a hard hit flings the top tyres off the stacks it struck, as real walls throw them: tumbling out over the
      // car and the run-off, bouncing, rolling, lying where they stop till the marshals restack them)
      if (speed > 9 && fall > 0.35) for (const t of c.tyres) {
        if (t.fly || t.down || t.level < HIGH - 1 - Math.floor((speed - 9) / 8)) continue;
        if (Math.random() > 0.35 + 0.04 * (speed - 9)) continue;
        const k = speed * (0.25 + 0.35 * Math.random()) * fall, up = 2 + Math.random() * 3 + speed * 0.08;
        t.fly = { x: t.x, y: (t.gy ??= groundAt(t.x, t.z)) + t.y, z: t.z, vx: dx * k * 0.6 + (Math.random() - 0.5) * 3, vy: up, vz: dz * k * 0.6 + (Math.random() - 0.5) * 3,
          rx: Math.random() * 6, rz: Math.random() * 6, wx: (Math.random() - 0.5) * 14, wz: (Math.random() - 0.5) * 14 };
        flying.add(t);
      }
      if (flying.size && !flyLoop) { flyLast = performance.now(); flyLoop = requestAnimationFrame(flyStep); }
      for (const t of c.tyres) {
        const loose = 0.5 + t.level * 0.35;                          // higher tyres get knocked about more
        const shove = Math.min(0.6, 0.012 * speed * fall) * loose;   // (carried along the way the car was going)
        t.jx += dx * shove + (Math.random() - 0.5) * 0.1 * amount * loose;
        t.jz += dz * shove + (Math.random() - 0.5) * 0.1 * amount * loose;
        t.jx = Math.max(-0.9, Math.min(0.9, t.jx)); t.jz = Math.max(-0.9, Math.min(0.9, t.jz));
        t.tilt = Math.min(0.5, t.tilt + Math.random() * 0.3 * amount * loose);
      }
      colBox(c);
    }
    redrawTyres(hit);
    return { absorb: 0.88 };   // (they soak up most of it: far less bounce back)
  };
  // (the flung tyres' flight: gravity, bounces that soak up most of it, rolling and sliding to a stop on their side)
  const flying = new Set(); let flyLoop = 0, flyLast = 0; const fq = new THREE.Quaternion(), fe = new THREE.Euler();
  function flyStep() {
    const now = performance.now(), dt = Math.min(0.05, (now - flyLast) / 1000); flyLast = now;
    for (const t of flying) {
      const f = t.fly; f.vy -= 9.8 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.rx += f.wx * dt; f.rz += f.wz * dt;
      const g = groundAt(f.x, f.z) + 0.11;
      if (f.y < g) { f.y = g; if (f.vy < -1.5) { f.vy *= -0.32; f.wx *= 0.6; f.wz *= 0.6; } else f.vy = 0;
        const drag = Math.max(0, 1 - 2.2 * dt); f.vx *= drag; f.vz *= drag;
        // settling flat on its side as it slows
        f.rx += (Math.round(f.rx / Math.PI) * Math.PI - f.rx) * Math.min(1, 4 * dt); f.rz += (Math.round(f.rz / Math.PI) * Math.PI - f.rz) * Math.min(1, 4 * dt); f.wx *= drag; f.wz *= drag;
        if (Math.hypot(f.vx, f.vz) < 0.15 && Math.abs(f.vy) < 0.1) { flying.delete(t); t.down = true; } }
      fe.set(f.rx, t.spin, f.rz); fq.setFromEuler(fe);
      tyres.setMatrixAt(t.i, m4.compose(pos.set(f.x, f.y, f.z), fq, scl.set(1, 1.15, 1)));
    }
    tyres.instanceMatrix.needsUpdate = true;
    flyLoop = flying.size ? requestAnimationFrame(flyStep) : 0;
  }
  let tyresBuilt = false;
  spots.forEach((t, i) => { t.i = i; });   // (each one's ground height looked up when it's first moved: at build the hills aren't in yet)
  function redrawTyres(cols = null) {
    (cols ? cols.flatMap((c) => c.tyres) : spots).forEach((t) => { const i = t.i; if (t.fly) return;   // (flung: where it's lying or flying)
      const a = across(t.col.angle);
      const row = Math.hypot(t.x - t.col.x, t.z - t.col.z) > 0.1 ? 0.6 : 1;
      const shift = t.col.push * row;
      q.setFromAxisAngle(UP, t.spin).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.sin(t.col.angle), 0, Math.cos(t.col.angle)), t.tilt * Math.sign(t.col.push || 1)));
      tyres.setMatrixAt(i, m4.compose(pos.set(t.x + a.x * shift + t.jx, (tyresBuilt ? (t.gy ??= groundAt(t.x, t.z)) : 0) + t.y, t.z + a.z * shift + t.jz), q, scl.set(1, 1.15 * (1 - Math.abs(shift) * 0.25 * row), 1)));
    });
    tyres.instanceMatrix.needsUpdate = true;
    drawPanels();
  }
  redrawTyres(); tyresBuilt = true;   // (drawn at 0: the track's lifted onto the hills afterwards, these with it)
  // Repaired: the stacks pushed back into line and the tyres straightened
  const restackAt = (point, k) => {
    let left = 0; const near = [];
    for (const c of columns) {
      if (Math.hypot(point.x - c.x, point.z - c.z) > 4) continue;
      near.push(c);
      c.push *= 1 - k;
      for (const t of c.tyres) { t.jx *= 1 - k; t.jz *= 1 - k; t.tilt *= 1 - k; if (t.down && k > 0.5) { t.fly = null; t.down = false; } }   // (flung tyres put back on the stack)
      left = Math.max(left, Math.abs(c.push));
      colBox(c);
    }
    redrawTyres(near);
    return left;
  };
  return runs.map(([ax, az, bx, bz]) => box(Math.min(ax, bx) - R, 0, Math.min(az, bz) - R,
    Math.max(ax, bx) + R + STEP, HIGH * 0.22, Math.max(az, bz) + R + STEP, 0.2));
}


// TECPRO: the modern barrier at the fast corners: a row of linked blocks of tough plastic,
// each a long round-ended box filled with foam (1.5 m long, 0.6 deep, 1.2 high, in four
// stacked layers), red and white in turn. A hit shoves the blocks near it back and squashes
// them (each block's its own hit box); the marshals push them back into line
function buildTecPro(scene, runs) {
  const L = 1.5, D = 0.6, H = 1.2, STEP = 1.27;   // (the blocks overlap where they're linked)
  const blocks = runs.flatMap(([ax, az, bx, bz]) => along(ax, az, bx, bz, STEP).map((p, i) => ({ x: p.x, z: p.z, angle: p.angle, i, push: 0, tilt: 0 })));
  // a block: round-ended in plan, stood up; the layers' seams as shallow grooves
  const sh = new THREE.Shape(); const r = D / 2, hl = L / 2 - r;
  sh.moveTo(-hl, -r); sh.lineTo(hl, -r); sh.absarc(hl, 0, r, -Math.PI / 2, Math.PI / 2, false); sh.lineTo(-hl, r); sh.absarc(-hl, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: H, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 10 });
  geo.rotateX(-Math.PI / 2); geo.rotateY(Math.PI / 2);      // (stood up, its length along the run)
  geo.translate(0, 0.02, 0);
  const seamGeo = (a, b) => new THREE.TorusGeometry(1, 0.012, a, b).rotateX(Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
  // (in the detail bubble: the full block close by, a plainer one further out, a box far off;
  // the seams only close enough to see)
  const plain = new THREE.ExtrudeGeometry(sh, { depth: H, bevelEnabled: false, curveSegments: 3 });
  plain.rotateX(-Math.PI / 2); plain.rotateY(Math.PI / 2); plain.translate(0, 0.02, 0);
  const mesh = new LodInstances(mat, blocks.length, [
    { geo, far: 25, shadow: true },
    { geo: plain, far: 90, shadow: true },
    { geo: new THREE.BoxGeometry(D, H, L).translate(0, H / 2 + 0.02, 0), far: 350 },
  ]);
  const seams = new LodInstances(new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.8 }), blocks.length * 3, [
    { geo: seamGeo(4, 24), far: 25 },
    { geo: seamGeo(3, 10), far: 70 },
  ]);
  const RED = new THREE.Color(0xc4161c), WHITE = new THREE.Color(0xf1f1ee);
  blocks.forEach((b, i) => { mesh.setColorAt(i, b.i % 2 ? WHITE : RED); });
  let built = false;   // (the first drawing's at height 0, the track's then lifted onto the hills with it; later ones look the ground up)
  const draw = (list) => {
    for (const b of list) {
      const a = across(b.angle), i = blocks.indexOf(b);
      q.setFromAxisAngle(UP, b.angle).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.sin(b.angle), 0, Math.cos(b.angle)), b.tilt));
      const x = b.x + a.x * b.push, z = b.z + a.z * b.push, sq = 1 - Math.min(0.35, Math.abs(b.push) * 0.5);   // (squashed across as it's shoved)
      const gy = built ? (b.gy ??= groundAt(b.x, b.z)) : 0;
      mesh.setMatrixAt(i, m4.compose(pos.set(x, gy, z), q, scl.set(sq, 1, 1)));
      for (let k = 0; k < 3; k++) seams.setMatrixAt(i * 3 + k, m4.compose(pos.set(x, gy + 0.3 * (k + 1), z), q, scl.set(D / 2 * sq + 0.012, 1, L / 2 + 0.012)));
    }
    mesh.instanceMatrix.needsUpdate = true; seams.instanceMatrix.needsUpdate = true;
  };
  draw(blocks); built = true;
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh, seams);
  const place = (b) => { const a = across(b.angle); pieceBox(b.collider, b.x + a.x * b.push, b.z + a.z * b.push, b.angle, L, D); };
  for (const b of blocks) {
    b.collider = addCollider(0, 0, 0, 0, 'tyres', {
      hit: (pt, n, v) => {
        if (v < 1.5) return null;
        const hit = [];
        for (const c of blocks) {
          const d = Math.hypot(pt.x - c.x, pt.z - c.z); if (d > 3) continue;
          const a = across(c.angle), away = -Math.sign(n.x * a.x + n.z * a.z) || 1, f = Math.pow(Math.cos(Math.PI / 2 * d / 3), 2);
          c.push = Math.max(-0.7, Math.min(0.7, c.push + away * Math.min(0.7 - Math.abs(c.push), 0.06 * v * f)));
          c.tilt = Math.min(0.25, c.tilt + Math.random() * 0.02 * v * f);
          place(c); hit.push(c);
        }
        draw(hit);
        return { absorb: 0.78 };          // (the foam soaks up more than tyres)
      },
      repair: (pt, k) => { let left = 0; const near = blocks.filter((c) => Math.hypot(pt.x - c.x, pt.z - c.z) < 4);
        for (const c of near) { c.push *= 1 - k; c.tilt *= 1 - k; left = Math.max(left, Math.abs(c.push)); place(c); } draw(near); return left; },
      part: blocks,
    });
    place(b);
  }
  return runs.map(([ax, az, bx, bz]) => box(Math.min(ax, bx) - 0.6, 0, Math.min(az, bz) - 0.6, Math.max(ax, bx) + 0.6, H, Math.max(az, bz) + 0.6, 0.3));
}

// Catch fence: tall posts every 3 m with chain-link mesh between them, and
// a top section that leans in over the track. The mesh is one continuous
// sheet per run with points every 25 cm along and 30 cm up, so a hit caves
// it in just where the car struck: deepest at car height, fading out above
// and to the sides, and wider and deeper for harder hits. The mesh stays
// tied to the posts; a post leans over only as much as the mesh pulls on
// it, and the leaning top section and its arms move with the posts and the
// top of the mesh. Each run is [ax, az, bx, bz, lean]: lean = which side
// the track is on (+1 = left of someone walking from a to b).
function buildFences(scene, runs) {
  const H = 3.6, POST = 3, SP = 0.25, ROW = 0.3;
  const TOP = 1.1, TILT = 0.75, TOP_ROWS = 4;        // the top section: 1.1 m long, ~43 degrees in
  const ROWS = Math.round(H / ROW) + 1;              // points up the main mesh
  const tex = canvasTexture(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(120,126,132,1)';   // (galvanised grey, darker: it shows against the sky and the trees alike)
    g.lineWidth = 5;
    g.beginPath();                                  // diamond chain-link
    g.moveTo(0, h / 2); g.lineTo(w / 2, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.closePath();
    g.stroke();
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const list = runs.map(([ax, az, bx, bz, lean = 1]) => Object.assign(makeRun(ax, az, bx, bz, SP), { lean }));
  let verts = 0, topVerts = 0, posts = 0;
  for (const r of list) {
    r.v0 = verts; verts += r.n * ROWS;
    r.t0 = topVerts; topVerts += r.n * TOP_ROWS;
    r.raw = new Float32Array(r.n * ROWS);           // how far each point has been pushed (before the posts hold it)
    const every = Math.max(1, Math.round(POST / r.ds));
    r.posts = [];
    for (let i = 0; i < r.n; i += every) r.posts.push({ i, k: posts++, lean: 0 });
    if (r.posts[r.posts.length - 1].i !== r.n - 1) r.posts.push({ i: r.n - 1, k: posts++, lean: 0 });
  }
  // Main mesh and the leaning top: grids of points
  const grid = (count, rowsOf, startOf) => {
    const position = new Float32Array(count * 3), uv = new Float32Array(count * 2), index = [];
    for (const r of list) {
      const base = startOf(r), rows = rowsOf;
      for (let i = 0; i < r.n; i++) {
        for (let j = 0; j < rows; j++) {
          const v = base + i * rows + j;
          uv[v * 2] = r.s[i] / 0.12;                   // 12 cm diamonds
          uv[v * 2 + 1] = (rows === ROWS ? j * ROW : j * TOP / (TOP_ROWS - 1)) / 0.12;
          if (i < r.n - 1 && j < rows - 1) index.push(v, v + rows, v + 1, v + 1, v + rows, v + rows + 1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    return geo;
  };
  const meshGeo = grid(verts, ROWS, (r) => r.v0);
  // (where each run's squares start in the mesh's list, so a tear can take some out; the
  // whole list kept, to mend it)
  { let q0 = 0; for (const r of list) { r.q0 = q0; q0 += (r.n - 1) * (ROWS - 1); r.torn = new Set(); } }
  const index0 = meshGeo.index.array.slice();
  const topGeo = grid(topVerts, TOP_ROWS, (r) => r.t0);
  // (SEEN FROM AFAR TOO: the wires used to be thrown away past a few metres, thinner than a pixel and under the cut-off,
  // so the fence all but vanished; now far off it reads as the faint grey veil a real chain-link fence makes)
  const meshMat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.02, depthWrite: false, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.5 });
  const sheet = new THREE.Mesh(meshGeo, meshMat);
  const topSheet = new THREE.Mesh(topGeo, meshMat);
  sheet.frustumCulled = topSheet.frustumCulled = false;
  // (the posts and the arms over the top: painted white, weathered, rust in the joints, as the
  // race-fence model's: CC-BY, see CREDITS.md)
  const postTex = typeof document !== 'undefined' ? new THREE.TextureLoader().load('fencepost.jpg', (t) => { t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; }) : null;
  const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: postTex, roughness: 0.6, metalness: 0.25 });
  const postGeo = new THREE.CylinderGeometry(0.05, 0.05, H + 0.3, 8);
  postGeo.translate(0, (H + 0.3) / 2, 0);            // pivot at the foot, so it leans from the ground
  const postMesh = new THREE.InstancedMesh(postGeo, postMat, posts);
  const armGeo = new THREE.CylinderGeometry(0.04, 0.04, TOP + 0.1, 8);
  armGeo.translate(0, (TOP + 0.1) / 2, 0);           // pivot at the post top
  const arms = new THREE.InstancedMesh(armGeo, postMat, posts);
  postMesh.castShadow = arms.castShadow = true;
  scene.add(sheet, topSheet, postMesh, arms);

  // How far the finished mesh is pushed at station i, row j: tied to the
  // posts (which lean as straight lines from the ground), free to bulge
  // most halfway between them
  const shape = (r, i, y, raw) => {
    let a = r.posts[0], b = r.posts[r.posts.length - 1];
    for (let k = 0; k < r.posts.length - 1; k++) if (i >= r.posts[k].i && i <= r.posts[k + 1].i) { a = r.posts[k]; b = r.posts[k + 1]; break; }
    const t = b.i > a.i ? (i - a.i) / (b.i - a.i) : 0;
    const held = (a.lean + (b.lean - a.lean) * t) * y;    // the line between the two posts
    return held + (raw - held) * Math.sin(Math.PI * t);
  };
  const v3 = new THREE.Vector3(), dir = new THREE.Vector3(), quat = new THREE.Quaternion();
  const draw = (r) => {
    // Posts lean with the mesh pulling on them at about car height
    const at = Math.round(1.0 / ROW);
    for (const p of r.posts) {
      p.lean = Math.max(-0.28, Math.min(0.28, 0.3 * r.raw[p.i * ROWS + at] / 1.0));   // (posts are stiff: they lean a little, the mesh between them bulges)
    }
    const P = meshGeo.attributes.position.array;
    for (let i = 0; i < r.n; i++) {
      const bx = r.ax + r.u.x * r.s[i], bz = r.az + r.u.z * r.s[i];
      const gy = groundAt(bx, bz);
      for (let j = 0; j < ROWS; j++) {
        const y = j * ROW;
        const d = shape(r, i, y, r.raw[i * ROWS + j]);
        const o = (r.v0 + i * ROWS + j) * 3;
        P[o] = bx + r.a.x * d; P[o + 1] = gy + y; P[o + 2] = bz + r.a.z * d;
      }
      // The leaning top carries on from the top of the mesh, tilted in over the track
      const topD = shape(r, i, H, r.raw[i * ROWS + ROWS - 1]);
      const T = topGeo.attributes.position.array;
      for (let j = 0; j < TOP_ROWS; j++) {
        const t = (j / (TOP_ROWS - 1)) * TOP;
        const out = Math.sin(TILT) * t * r.lean, up = Math.cos(TILT) * t;
        const o = (r.t0 + i * TOP_ROWS + j) * 3;
        T[o] = bx + r.a.x * (topD + out); T[o + 1] = gy + H + up; T[o + 2] = bz + r.a.z * (topD + out);
      }
    }
    for (const p of r.posts) {
      const bx = r.ax + r.u.x * r.s[p.i], bz = r.az + r.u.z * r.s[p.i];
      // the post: from its foot towards (lean across, 1 up)
      dir.set(r.a.x * p.lean, 1, r.a.z * p.lean).normalize();
      quat.setFromUnitVectors(UP, dir);
      const gy = groundAt(bx, bz);
      postMesh.setMatrixAt(p.k, m4.compose(pos.set(bx, gy, bz), quat, scl.set(1, 1, 1)));
      // the arm: from the post's top, the same tilt as the top mesh
      const topX = bx + r.a.x * p.lean * H, topZ = bz + r.a.z * p.lean * H;
      dir.set(r.a.x * Math.sin(TILT) * r.lean, Math.cos(TILT), r.a.z * Math.sin(TILT) * r.lean).normalize();
      quat.setFromUnitVectors(UP, dir);
      arms.setMatrixAt(p.k, m4.compose(pos.set(topX, gy + H, topZ), quat, scl.set(1, 1, 1)));
    }
    // Hit boxes: half-metre pieces where the mesh now is at car height
    const row = Math.round(0.6 / ROW);
    for (const c of r.boxes) {
      let d = 0;
      for (let i = c.i0; i <= c.i1; i++) {
        const v = shape(r, i, row * ROW, r.raw[i * ROWS + row]);
        if (Math.abs(v) > Math.abs(d)) d = v;
      }
      const sm = (r.s[c.i0] + r.s[c.i1]) / 2;
      if (r.torn?.has(c.i0) && r.torn.has(Math.max(c.i0, c.i1 - 1))) { c.collider.minX = c.collider.maxX = c.collider.minZ = c.collider.maxZ = 1e6; continue; }   // (torn open: nothing to hit)
      pieceBox(c.collider, r.ax + r.u.x * sm + r.a.x * d, r.az + r.u.z * sm + r.a.z * d, r.angle, r.s[c.i1] - r.s[c.i0], 0.12);
    }
  };
  let shadeDue = null;
  const reshade = () => { shadeDue = null; for (const g of [meshGeo, topGeo]) g.computeVertexNormals(); };
  const finish = (now = false) => {
    for (const g of [meshGeo, topGeo]) g.attributes.position.needsUpdate = true;
    postMesh.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    if (now) { reshade(); for (const g of [meshGeo, topGeo]) g.computeBoundingSphere(); }
    else if (!shadeDue) shadeDue = setTimeout(reshade, 400);
  };
  for (const r of list) {
    r.boxes = [];
    for (let i0 = 0; i0 < r.n - 1; i0 += 2) {
      const c = { i0, i1: Math.min(r.n - 1, i0 + 2) };
      c.collider = addCollider(0, 0, 0, 0, 'fence', { hit: (pt, nrm, v) => caveAt(r, pt, nrm, v), repair: (pt, k) => mendAt(r, pt, k), part: r });
      r.boxes.push(c);
    }
    draw(r);
  }
  finish();
  // A hit caves the mesh in around the impact
  const caveAt = (r, point, normal, speed) => {
    if (speed < 1.5) return null;
    const s0 = runPos(r, point);
    const away = -Math.sign(normal.x * r.a.x + normal.z * r.a.z) || 1;
    const push = 0.06 * speed;
    const sigma = 0.7 + 0.02 * speed;
    for (let i = 0; i < r.n; i++) {
      const f = gauss(r.s[i] - s0, sigma);
      if (f < 0.01) continue;
      for (let j = 0; j < ROWS; j++) {
        const y = j * ROW;
        const h = y <= 1.0 ? 1 : gauss(y - 1.0, 0.8);    // car height, fading above
        const k = i * ROWS + j;
        const room = Math.max(0, 1.3 - Math.abs(r.raw[k]));
        r.raw[k] += away * Math.min(room, push * f * h);
      }
    }
    // TORN: hit hard enough, the mesh rips open where the car went into it, a hole about the
    // car's size (bigger the harder the hit), its edges left hanging; through the hole the car
    // can go on into what's behind
    if (speed > 16) {
      const w = Math.min(2.2, 0.5 + 0.06 * (speed - 16)), hTop = Math.min(2.4, 1.0 + 0.05 * (speed - 16));
      const idx = meshGeo.index.array; let tore = false;
      for (let i = 0; i < r.n - 1; i++) {
        if (Math.abs(r.s[i] - s0) > w) continue;
        for (let j = 0; j < ROWS - 1; j++) {
          if (j * ROW > hTop * (1 - 0.3 * Math.abs(r.s[i] - s0) / w)) break;       // (a ragged top to the hole)
          if (Math.random() < 0.12) continue;                                        // (a few strands left across it)
          const q0 = (r.q0 + i * (ROWS - 1) + j) * 6; for (let k = 1; k < 6; k++) idx[q0 + k] = idx[q0];
          tore = true;
        }
        r.torn.add(i);
        for (let j = 0; j < ROWS; j++) { const k = i * ROWS + j; r.raw[k] += away * 0.35 * Math.random(); }   // (its torn edges flap back)
      }
      if (tore) meshGeo.index.needsUpdate = true;
    }
    draw(r);
    finish();
    return { absorb: speed > 16 ? 0.35 : 0.6 };   // (a tearing fence stops the car less)
  };
  // Repaired: the mesh pulled back flat round the point
  const mendAt = (r, point, k) => {
    const s0 = runPos(r, point);
    let left = 0;
    for (let i = 0; i < r.n; i++) {
      if (Math.abs(r.s[i] - s0) > 4) continue;
      for (let j = 0; j < ROWS; j++) { const q2 = i * ROWS + j; r.raw[q2] *= 1 - k; left = Math.max(left, Math.abs(r.raw[q2])); }
      if (r.torn.has(i) && k > 0.3) {   // (new mesh wired in where it was torn)
        r.torn.delete(i); const idx = meshGeo.index.array, a0 = (r.q0 + i * (ROWS - 1)) * 6, a1 = a0 + (ROWS - 1) * 6;
        for (let q = a0; q < a1; q++) idx[q] = index0[q]; meshGeo.index.needsUpdate = true;
      }
    }
    draw(r);
    finish();
    return left;
  };
  // Mesh lets most sound through: only a faint, rattly reflection
  return list.map((r) => {
    const bx = r.ax + r.u.x * r.len, bz = r.az + r.u.z * r.len;
    return box(Math.min(r.ax, bx) - 0.05, 0, Math.min(r.az, bz) - 0.05, Math.max(r.ax, bx) + 0.05, H + 0.8, Math.max(r.az, bz) + 0.05, 0.12);
  });
}

// ---------------------------------------------------------------------
// THE LAYOUT around the test area (the car starts at 0,0 facing +z;
// +x is to its left). Keeps clear of the slalom cones (x = +-1.5,
// z = 25-151), the cone ring (around -40, 40) and the gravel trap.
// ---------------------------------------------------------------------
// For other tracks (sepang.js): start a fresh list of hit boxes and roofs,
// build with the pieces above, then attach the lists to the echo surfaces
export function startScenery() {
  COLLIDERS = [];
  ROOFS = [];
}
export function finishScenery(echoes) {
  echoes.colliders = COLLIDERS;
  echoes.roofs = ROOFS;
  return echoes;
}
export function addRoof(minX, maxX, minZ, maxZ, height) { ROOFS.push({ minX, maxX, minZ, maxZ, height }); }
export { weather, buildGarages, buildOffice, buildConcreteWalls, buildArmco, buildTyreWalls, buildTecPro, buildFences, addCollider, canvasTexture, along, box as echoBox };

// ---------------------------------------------------------------------
// JUMP RAMPS (test area): concrete humps to fly off. Each runs along +z from z0: `prof` is its
// shape, [metres along, height] points joined by straight slopes, every one starting and ending
// at 0 (no cliffs to hit from the wrong way), and its sides taper down over the last 1.2 m
// ---------------------------------------------------------------------
const RAMPS = [];
function rampProfile(r, s) {
  const P = r.prof;
  if (s <= P[0][0] || s >= P[P.length - 1][0]) return 0;
  for (let i = 1; i < P.length; i++) if (s <= P[i][0]) {
    const [a, ha] = P[i - 1], [b, hb] = P[i];
    return ha + (hb - ha) * (s - a) / (b - a);
  }
  return 0;
}
// How high the ramps make the ground at (x, z) (0 off them)
export function rampHeight(x, z) {
  for (const r of RAMPS) {
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
    const side = Math.min(1, (r.w / 2 - Math.abs(x - r.cx)) / 1.2);
    if (side <= 0) continue;
    const k = side * side * (3 - 2 * side);
    return rampProfile(r, z - r.z0) * k;
  }
  return 0;
}
// WORN CONCRETE (Poly Haven's CC0 Concrete Layers 02, all four maps): for the older, rougher concrete (the test area's
// ramps and steps), tiled rx by ry times across a surface. The pictures are loaded once and shared
const _worn = {};
function wornConcrete(rx, ry, extra = {}) {
  if (typeof document === 'undefined') return new THREE.MeshStandardMaterial({ color: 0x9a968e, roughness: 0.9, ...extra });
  const L = new THREE.TextureLoader();
  for (const [k, f] of [['map', 'concworn.jpg'], ['normalMap', 'concwornnrm.jpg'], ['roughnessMap', 'concwornrough.jpg'], ['aoMap', 'concwornao.jpg']]) {
    if (!_worn[k]) { _worn[k] = L.load(f); _worn[k].wrapS = _worn[k].wrapT = THREE.RepeatWrapping; if (k === 'map') _worn[k].colorSpace = THREE.SRGBColorSpace; }
  }
  const t = (k) => { const c = _worn[k].clone(); c.repeat.set(rx, ry); c.needsUpdate = true; return c; };
  return new THREE.MeshStandardMaterial({ map: t('map'), normalMap: t('normalMap'), normalScale: new THREE.Vector2(0.7, 0.7), roughness: 1, roughnessMap: t('roughnessMap'), aoMap: t('aoMap'), aoMapIntensity: 1, ...extra });
}
function buildRamps(scene, list) {
  const speck = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#9a968e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.07)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  });
  void speck;
  for (const def of list) {
    const r = { ...def, minX: def.cx - def.w / 2, maxX: def.cx + def.w / 2, minZ: def.z0, maxZ: def.z0 + def.prof[def.prof.length - 1][0] };
    RAMPS.push(r);
    const L = r.maxZ - r.minZ, nx = 14, nz = Math.ceil(L / 0.25);
    const mat = wornConcrete(r.w / 3, L / 3, { vertexColors: true, color: 0xb8b4ac });
    const geo = new THREE.PlaneGeometry(r.w, L, nx, nz);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, uv = geo.attributes.uv, col = [];
    // (the crests painted yellow, so you can see where you'll take off)
    const peaks = r.prof.filter((p, i, P) => i > 0 && i < P.length - 1 && p[1] >= P[i - 1][1] && p[1] >= P[i + 1][1]).map((p) => p[0]);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + r.cx, z = pos.getZ(i) + r.minZ + L / 2;
      pos.setXYZ(i, x, rampHeight(x, z) + 0.006, z);
      uv.setXY(i, x / 3, z / 3);
      const lip = peaks.some((s) => Math.abs(z - r.z0 - s) < 0.35) && Math.abs(x - r.cx) < r.w / 2 - 0.9;
      col.push(...(lip ? [1.25, 1.0, 0.25] : [1, 1, 1]));
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }
}

// ---------------------------------------------------------------------
// A FEW CITY BUILDINGS (test area): a little block of the kind of mid-rise streets the city
// stages will have. Made up, no names or signs: tiled flats with balconies, glass offices,
// plain concrete, shops with awnings along the bottom, clutter on the roofs
// ---------------------------------------------------------------------
function buildCity(scene, lots, seed = 4242) {
  // (each piece in the bubble: not drawn past 650 m, its shadow only within 150 m)
  const addC = (m) => { scene.add(m); cullable(m, 650, 150); return m; };
  let t = seed;
  const rnd = () => { t = (t * 16807) % 2147483647; return t / 2147483647; };
  const echoes = [];
  const STYLES = [
    (g, w, h) => {   // tiled flats: a window and a balcony rail each floor
      g.fillStyle = '#d8cfbf'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(0,0,0,0.06)'; for (let y = 0; y < h; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = '#34404a'; g.fillRect(w * 0.1, h * 0.18, w * 0.8, h * 0.5);
      g.fillStyle = 'rgba(170,200,225,0.35)'; g.fillRect(w * 0.1, h * 0.18, w * 0.8, h * 0.12);
      g.fillStyle = '#efeae0'; g.fillRect(0, h * 0.68, w, h * 0.06);
      g.fillStyle = '#8d9296'; for (let x = 4; x < w; x += 10) g.fillRect(x, h * 0.74, 2, h * 0.2);
      g.fillRect(0, h * 0.74, w, 3);
    },
    (g, w, h) => {   // glass office: curtain wall
      g.fillStyle = '#4a6274'; g.fillRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, 'rgba(200,225,240,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0.1)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#9aa4ab'; g.fillRect(0, h * 0.9, w, h * 0.1); for (let x = 0; x < w; x += w / 4) g.fillRect(x, 0, 4, h);
    },
    (g, w, h) => {   // plain concrete, small windows
      g.fillStyle = '#b3b1aa'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(0,0,0,0.04)'; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
      g.fillStyle = '#2c3238'; g.fillRect(w * 0.15, h * 0.3, w * 0.3, h * 0.4); g.fillRect(w * 0.58, h * 0.3, w * 0.3, h * 0.4);
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(w * 0.15, h * 0.7, w * 0.3, 4); g.fillRect(w * 0.58, h * 0.7, w * 0.3, 4);
    },
    (g, w, h) => {   // brown tile, vertical strip windows
      g.fillStyle = '#8a6a55'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(0,0,0,0.08)'; for (let y = 0; y < h; y += 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = '#263039'; g.fillRect(w * 0.2, h * 0.12, w * 0.18, h * 0.76); g.fillRect(w * 0.62, h * 0.12, w * 0.18, h * 0.76);
    },
  ];
  const shopTex = canvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#d9d6cf'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1e262c'; g.fillRect(w * 0.06, h * 0.25, w * 0.6, h * 0.75);
    g.fillStyle = 'rgba(255,240,200,0.25)'; g.fillRect(w * 0.06, h * 0.25, w * 0.6, h * 0.3);
    g.fillStyle = '#5a5f63'; g.fillRect(w * 0.74, h * 0.3, w * 0.18, h * 0.7);
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x6d6f70, roughness: 0.9 });
  const kitMat = new THREE.MeshStandardMaterial({ color: 0xc9cbc8, roughness: 0.6, metalness: 0.2 });
  const pave = new THREE.MeshStandardMaterial({ color: 0xa9a59c, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const AWN = [0x2f6b4f, 0x9c3b30, 0x2d4f7c, 0xc28a2a];
  for (const [x0, z0, x1, z1] of lots) {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const floors = 3 + Math.floor(rnd() * 10), H = 4.2 + floors * 3.1;
    const style = Math.floor(rnd() * STYLES.length);
    const tex = canvasTexture(128, 128, STYLES[style], Math.max(1, Math.round(Math.max(w, d) / 4)), floors);
    const block = new THREE.Mesh(new THREE.BoxGeometry(w, H - 4.2, d), new THREE.MeshStandardMaterial({ map: tex, roughness: style === 1 ? 0.25 : 0.85, metalness: style === 1 ? 0.4 : 0 }));
    block.position.set(cx, 4.2 + (H - 4.2) / 2, cz);
    block.castShadow = block.receiveShadow = true;
    addC(block);
    // the ground floor: shops, set back a little, with an awning
    const st = shopTex.clone(); st.needsUpdate = true; st.repeat.set(Math.max(1, Math.round(Math.max(w, d) / 6)), 1);
    const shop = new THREE.Mesh(new THREE.BoxGeometry(w - 0.6, 4.2, d - 0.6), new THREE.MeshStandardMaterial({ map: st, roughness: 0.6 }));
    shop.position.set(cx, 2.1, cz); shop.castShadow = shop.receiveShadow = true; addC(shop);
    const awn = new THREE.MeshStandardMaterial({ color: AWN[Math.floor(rnd() * AWN.length)], roughness: 0.8, side: THREE.DoubleSide });
    for (const [ax, az, len, rot] of [[cx, z0 - 0.3, w * 0.7, 0], [cx, z1 + 0.3, w * 0.7, Math.PI], [x0 - 0.3, cz, d * 0.7, -Math.PI / 2], [x1 + 0.3, cz, d * 0.7, Math.PI / 2]]) {
      const a = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.4), awn);
      a.position.set(ax, 3.4, az); a.rotation.set(0, rot, 0); a.rotateX(-0.9);
      a.translateY(-0.5);
      addC(a);
    }
    // the roof: a parapet, and units, a water drum, a stair hut
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.8, d + 0.3), roofMat);
    roof.position.set(cx, H + 0.1, cz); roof.castShadow = true; addC(roof);
    for (let i = 0, n = 2 + Math.floor(rnd() * 4); i < n; i++) {
      const u = new THREE.Mesh(new THREE.BoxGeometry(1.2 + rnd(), 1 + rnd() * 0.6, 1 + rnd()), kitMat);
      u.position.set(x0 + 1.5 + rnd() * (w - 3), H + 0.9, z0 + 1.5 + rnd() * (d - 3)); u.castShadow = true; addC(u);
    }
    if (rnd() < 0.6) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 16), kitMat);
      drum.position.set(x0 + 2 + rnd() * (w - 4), H + 2.2, z0 + 2 + rnd() * (d - 4)); drum.castShadow = true; addC(drum);
    }
    const hut = new THREE.Mesh(new THREE.BoxGeometry(3, 2.6, 3.4), roofMat);
    hut.position.set(x1 - 2.2, H + 1.8, z1 - 2.4); hut.castShadow = true; addC(hut);
    // the pavement round it
    const pv = new THREE.Mesh(new THREE.PlaneGeometry(w + 5, d + 5), pave);
    pv.rotation.x = -Math.PI / 2; pv.position.set(cx, 0.025, cz); pv.receiveShadow = true; addC(pv);
    addCollider(x0, x1, z0, z1, 'building');
    ROOFS.push({ minX: x0 - 0.3, maxX: x1 + 0.3, minZ: z0 - 0.3, maxZ: z1 + 0.3, height: H });
    echoes.push(box(x0, 0, z0, x1, H, z1, 1));
  }
  return echoes;
}

// ---------------------------------------------------------------------
// STAIRS (test area): a flight of concrete steps up to a platform to stand on (and jump off). Each step and the
// platform is something solid with a top you can stand on (people step up onto each in turn; see the stairs in
// sandbox.js), and a wall to a car. Runs along +z from (x0, z0)
// ---------------------------------------------------------------------
export const STAIRS = [];
// the flight of stairs (if any) at (x, z), or just before or after it: for walking up and down it (sandbox.js)
export function stairsAt(x, z) {
  for (const s of STAIRS) if (x > s.x0 - 0.2 && x < s.x0 + s.width + 0.2 && z > s.z0 - 0.9 && z < s.z0 + s.n * s.tread + 0.6) return s;
  return null;
}
function buildStairs(scene, x0, z0, { width = 2.4, n = 12, riser = 0.17, tread = 0.3, deck = 4 } = {}) {
  STAIRS.push({ x0, z0, width, n, riser, tread, H: n * riser, y0: groundAt(x0, z0) });
  const H = n * riser, mat = wornConcrete(0.5, 0.5);
  const nose = new THREE.MeshStandardMaterial({ color: 0xd8b13a, roughness: 0.7 });
  const rail = new THREE.MeshStandardMaterial({ color: 0x8b9196, roughness: 0.4, metalness: 0.6 });
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  const cx = x0 + width / 2;
  for (let i = 1; i <= n; i++) {
    const za = z0 + (i - 1) * tread, top = i * riser;
    // (each step a solid block down to the ground, so there's no gap under it)
    add(new THREE.BoxGeometry(width, top, tread), mat, cx, top / 2, za + tread / 2);
    add(new THREE.BoxGeometry(width, 0.012, 0.05), nose, cx, top + 0.006, za + 0.025);     // (a painted edge on each)
    addCollider(x0, x0 + width, za, za + tread, 'step', { top, y0: 0 });
  }
  // the platform at the top
  const zd = z0 + n * tread, dw = width + 3;
  add(new THREE.BoxGeometry(dw, H, deck), mat, x0 + dw / 2, H / 2, zd + deck / 2);
  addCollider(x0, x0 + dw, zd, zd + deck, 'step', { top: H, y0: 0 });
  // handrails up both sides of the flight, on posts
  const L = Math.hypot(n * tread, H), ang = Math.atan2(H, n * tread);
  for (const sx of [x0 - 0.06, x0 + width + 0.06]) {
    const r = add(new THREE.CylinderGeometry(0.025, 0.025, L, 8), rail, sx, H / 2 + 0.9, z0 + n * tread / 2);
    r.rotation.x = Math.PI / 2 - ang;
    for (let k = 0; k <= n; k += 4) add(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6), rail, sx, k * riser + 0.45, z0 + k * tread);
  }
  return [box(x0, 0, z0, x0 + dw, H, zd + deck, 1)];
}

export function buildScenery(scene) {
  COLLIDERS = [];
  ROOFS = [];
  const echoes = [];
  // Pit garages along the left of the slalom straight, and race control
  // further up on the right
  echoes.push(...buildGarages(scene, 22, 40, 82));
  echoes.push(...buildOffice(scene, -30, 72, -16, 86, 9.5));
  // A concrete wall along the left further up the straight, and Armco on the right
  echoes.push(...buildConcreteWalls(scene, [[10, 95, 10, 141]]));
  echoes.push(...buildArmco(scene, [[-9, 95, -9, 145]]));
  // Behind the gravel trap: a tyre wall, then a catch fence
  echoes.push(...buildTyreWalls(scene, [[-17.2, 5, -17.2, 17]]));
  // (both lean towards +x, over the track side)
  echoes.push(...buildFences(scene, [[-20, 2, -20, 20, 1], [-11, 95, -11, 145, 1]]));
  // Jump ramps out to the right of the garages: a little kicker, a bigger one, a gap to clear,
  // and a table-top
  RAMPS.length = 0;
  buildRamps(scene, [
    { cx: 52, z0: 10, w: 5, prof: [[0, 0], [6, 0.7], [10, 0]] },
    { cx: 63, z0: 10, w: 6, prof: [[0, 0], [8, 1.4], [13, 0]] },
    { cx: 76, z0: 10, w: 7, prof: [[0, 0], [9, 1.8], [12, 0], [24, 0], [27, 1.8], [43, 0]] },
    { cx: 90, z0: 10, w: 8, prof: [[0, 0], [8, 1.2], [18, 1.2], [28, 0]] },
  ]);
  // A few city buildings off to the left, with streets between them
  echoes.push(...buildCity(scene, [
    [-112, 96, -96, 112], [-84, 96, -66, 110], [-56, 98, -46, 114],
    [-112, 126, -98, 146], [-86, 124, -68, 144], [-56, 128, -44, 140],
    [-110, 160, -94, 172], [-82, 158, -70, 176],
  ]));
  // Stairs up to a platform, beyond the garages
  echoes.push(...buildStairs(scene, 38, 96));
  echoes.colliders = COLLIDERS;
  echoes.roofs = ROOFS;
  echoes.ramps = RAMPS;
  return echoes;
}
