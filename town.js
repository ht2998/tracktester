// THE TOWN (test area, for now): a low-rise Japanese-style neighbourhood at the west edge of the driving ground,
// where the woods thin out into it. Mostly two-storey houses with tiled gable or hipped roofs, some single-storey,
// a few small three-storey apartment blocks with open walkways, a corner shop, block walls and hedges along the
// lots, little car parks, vegetable plots, pockets of woodland, and the utility poles and sagging wires that run
// along every street. Narrow streets with white edge lines and no pavements, as they really are.
// Everything in a few merged pieces per area, so the whole town is a couple of dozen draws.
import * as THREE from 'three';
import { addCollider, addRoof, canvasTexture, cullable } from './scenery.js';

export const BUILD = 4;

const FLOOR = 2.9, BASE = 0.35;   // (a storey's height; the concrete footing the walls stand on)

// plain arrays of triangles, turned to face `out` whichever way they were given
class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  tri(a, b, c, ua, ub, uc, col, out) {
    let n = cross(sub(b, a), sub(c, a));
    if (out && dot(n, out) < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; n = n.map((v) => -v); }
    const l = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map((v) => v / l);
    for (const [v, uv] of [[a, ua], [b, ub], [c, uc]]) { this.p.push(...v); this.n.push(...n); this.u.push(...uv); this.c.push(col.r, col.g, col.b); }
  }
  quad(a, b, c, d, ua, ub, uc, ud, col, out) { this.tri(a, b, c, ua, ub, uc, col, out); this.tri(a, c, d, ua, uc, ud, col, out); }
  // a box's four sides and top; `uv` {off, base} gives the sides the wall picture (windows every 4 m, a storey high)
  box(x0, x1, y0, y1, z0, z1, col, uv, top = true) {
    const U = uv ? (s, y) => [s / (uv.sp || 4) + uv.off, (y - uv.base) / FLOOR] : () => [0.02, 0.02];
    const side = (pts, s0, s1, out) => this.quad(pts[0], pts[1], pts[2], pts[3], U(s0, y0), U(s1, y0), U(s1, y1), U(s0, y1), col, out);
    side([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], z0, z1, [-1, 0, 0]);
    side([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], -z1, -z0, [1, 0, 0]);
    side([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], -x1, -x0, [0, 0, -1]);
    side([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], x0, x1, [0, 0, 1]);
    if (top) this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0.02, 0.02], [0.02, 0.02], [0.02, 0.02], [0.02, 0.02], col, [0, 1, 0]);
  }
  mesh(mat) {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return new THREE.Mesh(g, mat);
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const C = (hex) => new THREE.Color(hex);

// small smooth noise, for the ragged edge where the woods give way
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

const WALLS = [0xece6d8, 0xf2f0ea, 0xdccdb2, 0xcfccc5, 0xb9a487, 0xe3d9c6, 0xd6d9d6];
const ROOFS = [0x3c4044, 0x475563, 0x5a4535, 0x2c2d30, 0x53585c, 0x6a3f33];

// a roof along local axis a (ridge), across b; `map` turns local (a, y, b) to world [x, y, z]
function roof(R, W, map, a0, a1, b0, b1, ye, rise, hip, col, wallCol) {
  const o = 0.55, hw = (b1 - b0) / 2, bc = (b0 + b1) / 2, yr = ye + rise, yl = ye - o * rise / hw;
  const M = (a, y, b) => map(a, y, b);
  const uvS = (a, b) => [a / 2, b / 2], uvE = (a, b) => [b / 2, a / 2];
  let ra0 = a0 - o, ra1 = a1 + o;
  if (hip) { ra0 = Math.min(a0 + hw, (a0 + a1) / 2); ra1 = Math.max(a1 - hw, (a0 + a1) / 2); }
  const upOut = (db) => { const v = M(0, 1, db); const z = M(0, 0, 0); return [v[0] - z[0], v[1] - z[1], v[2] - z[2]]; };
  const dark = col.clone().multiplyScalar(0.72), z0 = [0, 0], F = 0.2;   // (fascia boards and ridge tiles, a shade darker)
  const horiz = (da, db) => { const v = M(da, 0, db), z = M(0, 0, 0); return [v[0] - z[0], 0, v[2] - z[2]]; };
  // the two long slopes, each with a fascia board along its eave
  for (const [be, s] of [[b0 - o, -1], [b1 + o, 1]]) {
    R.quad(M(a0 - o, yl, be), M(a1 + o, yl, be), M(ra1, yr, bc), M(ra0, yr, bc), uvS(a0 - o, be), uvS(a1 + o, be), uvS(ra1, bc), uvS(ra0, bc), col, upOut(s));
    R.quad(M(a0 - o, yl, be), M(a1 + o, yl, be), M(a1 + o, yl - F, be), M(a0 - o, yl - F, be), z0, z0, z0, z0, dark, horiz(0, s));
  }
  // the ridge: a row of capping tiles standing a little proud
  { const ww = 0.2, hh = 0.1;
    for (const s of [-1, 1]) R.quad(M(ra0 - (hip ? 0 : o), yr + hh, bc), M(ra1 + (hip ? 0 : o), yr + hh, bc), M(ra1 + (hip ? 0 : o), yr - 0.02, bc + s * ww), M(ra0 - (hip ? 0 : o), yr - 0.02, bc + s * ww), z0, z0, z0, z0, dark, upOut(s)); }
  if (hip) {   // the sloping ends
    for (const [ae, re, s] of [[a0 - o, ra0, -1], [a1 + o, ra1, 1]]) {
      const v = M(s, 1, 0), z = M(0, 0, 0);
      R.tri(M(ae, yl, b0 - o), M(ae, yl, b1 + o), M(re, yr, bc), uvE(ae, b0 - o), uvE(ae, b1 + o), uvE(re, bc), col, [v[0] - z[0], v[1] - z[1], v[2] - z[2]]);
      R.quad(M(ae, yl, b0 - o), M(ae, yl, b1 + o), M(ae, yl - F, b1 + o), M(ae, yl - F, b0 - o), z0, z0, z0, z0, dark, horiz(s, 0));
      // (hip ridges running down to the corners)
      for (const be of [b0 - o, b1 + o]) { const d = M(0, 0, 0.12), q = M(0, 0, 0); const dx = d[0] - q[0], dz = d[2] - q[2];
        const p0 = M(re, yr + 0.08, bc), p1 = M(ae, yl + 0.06, be);
        R.quad([p0[0] - dx, p0[1], p0[2] - dz], [p0[0] + dx, p0[1], p0[2] + dz], [p1[0] + dx, p1[1], p1[2] + dz], [p1[0] - dx, p1[1], p1[2] - dz], z0, z0, z0, z0, dark, [0, 1, 0]); }
    }
  } else {   // gable ends: wall triangles, and the roof's overhang beyond them
    for (const [ae, s] of [[a0, -1], [a1, 1]]) {
      const v = M(s, 0, 0), z = M(0, 0, 0);
      W.tri(M(ae, ye, b0), M(ae, ye, b1), M(ae, yr, bc), [0.02, 0.02], [0.02, 0.02], [0.02, 0.02], wallCol, [v[0] - z[0], v[1] - z[1], v[2] - z[2]]);
      // (the verge boards up the gable's two edges)
      const ve = ae + s * o, out = [v[0] - z[0], 0, v[2] - z[2]];
      for (const be of [b0 - o, b1 + o]) R.quad(M(ve, yl, be), M(ve, yr, bc), M(ve, yr - F, bc), M(ve, yl - F, be), z0, z0, z0, z0, dark, out);
    }
  }
}

export function buildTown(scene, area = { minX: -460, maxX: -250, minZ: -170, maxZ: 170 }, seed = 8191) {
  let t = seed;
  const rnd = () => { t = (t * 16807) % 2147483647; return t / 2147483647; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];

  // the wall picture: white siding (tinted by each house's colour) with an aluminium sliding window and its
  // shutter box, once every 4 m and every storey
  const wallTex = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.05)'; g.lineWidth = 1; for (let y = 0; y < h; y += 14) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    const x0 = 77, x1 = 179, y0 = 70, y1 = 176;
    g.fillStyle = '#c4c6c4'; g.fillRect(x0 - 6, y0 - 22, x1 - x0 + 12, 18);        // (shutter box)
    g.fillStyle = '#a9adaf'; g.fillRect(x0 - 5, y0 - 5, x1 - x0 + 10, y1 - y0 + 10); // (frame)
    const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, '#5d6f7c'); gr.addColorStop(0.45, '#2f3b45'); gr.addColorStop(1, '#263039');
    g.fillStyle = gr; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.fillStyle = 'rgba(235,228,210,0.55)'; g.fillRect(x0 + 4, y0 + 4, (x1 - x0) / 2 - 8, y1 - y0 - 8);  // (a net curtain behind one pane)
    g.fillStyle = '#a9adaf'; g.fillRect((x0 + x1) / 2 - 2, y0, 4, y1 - y0);
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x0 - 5, y1 + 5, x1 - x0 + 10, 3);    // (drip stain under the sill)
    g.fillStyle = '#ffffff'; g.fillRect(0, h - 12, 12, 12);                          // (a plain corner for ends and panels)
  }, 1, 1);
  wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
  const roofTex = canvasTexture(64, 64, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(0, y + 2, w, 1); }
    for (let y = 0; y < h; y += 8) for (let x = (y / 8 % 2) * 8; x < w; x += 16) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x, y, 1, 8); }
  }, 1, 1);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, vertexColors: true, roughness: 0.85 });
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, vertexColors: true, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide });
  const miscMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const flatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

  // pieces in cells of about 110 m, so what's behind you or far off isn't drawn
  const CELL = 110, cells = new Map();
  const cellOf = (x, z) => { const k = Math.floor((x - area.minX) / CELL) + ',' + Math.floor((z - area.minZ) / CELL); let c = cells.get(k); if (!c) cells.set(k, c = { w: new Geo(), r: new Geo(), m: new Geo() }); return c; };
  const flat = new Geo();
  const patch = (x0, x1, z0, z1, hex, y = 0.004) => { const col = C(hex); flat.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, 0], [0, 0], [0, 0], [0, 0], col, [0, 1, 0]); };

  const lots = [], woodLots = [], houses = [];
  const solid = (x0, x1, z0, z1, h) => { addCollider(x0, x1, z0, z1, 'building'); if (h) addRoof(x0, x1, z0, z1, h); };

  // ---- streets: north-south every 70 m, east-west every 60 m, 6 m wide
  const SW = 6, lanesX = [], lanesZ = [];
  for (let x = area.maxX - 3; x > area.minX; x -= 70) lanesX.push(x);
  for (let z = area.minZ + 3; z < area.maxZ; z += 60) lanesZ.push(z);
  const WHITE = 0xe9e7df;
  for (const x of lanesX) { patch(x - SW / 2 + 0.45, x - SW / 2 + 0.6, area.minZ, area.maxZ, WHITE, 0.006); patch(x + SW / 2 - 0.6, x + SW / 2 - 0.45, area.minZ, area.maxZ, WHITE, 0.006); }
  for (const z of lanesZ) { patch(area.minX, area.maxX, z - SW / 2 + 0.45, z - SW / 2 + 0.6, WHITE, 0.006); patch(area.minX, area.maxX, z + SW / 2 - 0.6, z + SW / 2 - 0.45, WHITE, 0.006); }

  // ---- utility poles along one side of every street, wires sagging between them
  const poleCol = C(0x9d9b95), wireCol = C(0x1e1f20);
  const wire = (G, a, b, y, sag) => {
    const N = 6, th = 0.035;
    for (let i = 0; i < N; i++) {
      const f0 = i / N, f1 = (i + 1) / N, s0 = 4 * sag * f0 * (1 - f0), s1 = 4 * sag * f1 * (1 - f1);
      const p0 = [a[0] + (b[0] - a[0]) * f0, y - s0, a[1] + (b[1] - a[1]) * f0], p1 = [a[0] + (b[0] - a[0]) * f1, y - s1, a[1] + (b[1] - a[1]) * f1];
      const dx = p1[0] - p0[0], dz = p1[2] - p0[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l * th, nz = dx / l * th;
      G.quad([p0[0] - nx, p0[1], p0[2] - nz], [p1[0] - nx, p1[1], p1[2] - nz], [p1[0] + nx, p1[1], p1[2] + nz], [p0[0] + nx, p0[1], p0[2] + nz], [0, 0], [0, 0], [0, 0], [0, 0], wireCol, [0, 1, 0]);
      G.quad([p0[0], p0[1] - th, p0[2]], [p1[0], p1[1] - th, p1[2]], [p1[0], p1[1] + th, p1[2]], [p0[0], p0[1] + th, p0[2]], [0, 0], [0, 0], [0, 0], [0, 0], wireCol, [nz, 0, -nx]);
    }
  };
  const poleLine = (pts) => {
    let prev = null;
    for (const [x, z] of pts) {
      const G = cellOf(x, z).m;
      G.box(x - 0.15, x + 0.15, 0, 10.5, z - 0.15, z + 0.15, poleCol);
      G.box(x - 0.9, x + 0.9, 9.6, 9.75, z - 0.08, z + 0.08, poleCol);          // (cross-arm)
      if (rnd() < 0.35) G.box(x + 0.15, x + 0.75, 7.6, 8.5, z - 0.3, z + 0.3, C(0x8a8e90));   // (a transformer can)
      addCollider(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 'building');
      if (prev) for (const [dy, dx] of [[9.7, -0.75], [9.7, 0.75], [8.9, 0], [7.2, 0]]) wire(G, [prev[0] + dx, prev[1]], [x + dx, z], dy, 0.35 + rnd() * 0.15);
      prev = [x, z];
    }
  };
  for (const x of lanesX) { const pts = []; for (let z = area.minZ + 8; z < area.maxZ - 4; z += 30 + rnd() * 6) pts.push([x - SW / 2 - 0.3, z]); poleLine(pts); }
  for (const z of lanesZ) { const pts = []; for (let x = area.maxX - 10; x > area.minX + 4; x -= 30 + rnd() * 6) pts.push([x, z + SW / 2 + 0.3]); poleLine(pts); }

  // ---- blocks between the streets, each two rows of lots back to back, facing the north-south streets
  let shopDone = false;
  const xs = [...lanesX, area.minX - 3].sort((a, b) => a - b), zs = [...lanesZ, area.maxZ + 3].sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) {
    const bx0 = xs[i] + SW / 2, bx1 = xs[i + 1] - SW / 2, bz0 = zs[j] + SW / 2, bz1 = zs[j + 1] - SW / 2;
    if (bx1 - bx0 < 20 || bz1 - bz0 < 12) continue;
    const mid = (bx0 + bx1) / 2;
    for (const [rx0, rx1, face] of [[bx0, mid, -1], [mid, bx1, 1]]) {   // (face: which side the street is on, -x or +x)
      let z = bz0;
      while (z < bz1 - 8) {
        const w = Math.min(bz1 - z, 11 + rnd() * 5);
        if (bz1 - z - w < 8) { lots.push({ x0: rx0, x1: rx1, z0: z, z1: bz1, face }); break; }
        lots.push({ x0: rx0, x1: rx1, z0: z, z1: z + w, face }); z += w;
      }
    }
  }

  for (let k = 0; k < lots.length; k++) {
    const L = lots[k], G = cellOf((L.x0 + L.x1) / 2, (L.z0 + L.z1) / 2);
    const depth = L.x1 - L.x0, width = L.z1 - L.z0, front = L.face > 0 ? L.x1 : L.x0, f = L.face;
    const r = rnd();
    // the corner shop: one, on a lot by a crossing
    if (!shopDone && width > 13 && L.face > 0 && k > 4 && rnd() < 0.5) {
      shopDone = true; L.kind = 'shop';
      const x1 = front - f * 9, x0 = x1 - f * 11, z0 = L.z0 + 1, z1 = L.z1 - 1, ax = Math.min(x0, x1), bx = Math.max(x0, x1);
      G.w.box(ax, bx, 0, 3.6, z0, z1, C(0xf3f2ee), null);
      G.m.box(f > 0 ? bx : ax - 0.03, f > 0 ? bx + 0.03 : ax, 0.3, 2.5, z0 + 0.8, z1 - 0.8, C(0x27323b));   // (the glass front)
      G.m.box(ax - 0.04, bx + 0.04, 2.7, 3.25, z0 - 0.04, z1 + 0.04, C(0x2f8a4e));                         // (stripes round the top: invented colours)
      G.m.box(ax - 0.05, bx + 0.05, 2.9, 3.0, z0 - 0.05, z1 + 0.05, C(0xe07a1e));
      G.m.box(f > 0 ? bx + 0.5 : ax - 1.5, f > 0 ? bx + 1.5 : ax - 0.5, 0, 0.9, z0 + 0.5, z0 + 1.4, C(0xd9dcde));    // (drink machines)
      G.m.box(f > 0 ? bx + 0.5 : ax - 1.5, f > 0 ? bx + 1.5 : ax - 0.5, 0, 1.8, z0 + 1.5, z0 + 2.4, C(0xc23a2f));
      solid(ax, bx, z0, z1, 3.6);
      for (let p = z0 + 1.5; p < z1 - 1; p += 2.6) patch(f > 0 ? front - 7 : front + 2, f > 0 ? front - 2 : front + 7, p, p + 0.12, WHITE, 0.006);   // (parking bays)
      continue;
    }
    if (r < 0.07) { L.kind = 'park'; patch(L.x0 + 1, L.x1 - 1, L.z0 + 0.5, L.z1 - 0.5, 0x8d897f); continue; }       // (gravel car park)
    if (r < 0.13) {   // (a vegetable plot: dark soil in rows)
      L.kind = 'plot'; patch(L.x0 + 1, L.x1 - 1, L.z0 + 1, L.z1 - 1, 0x4d3c2b);
      for (let p = L.z0 + 2; p < L.z1 - 2; p += 1.2) patch(L.x0 + 2, L.x1 - 2, p, p + 0.5, 0x5f7a3a, 0.005);
      continue;
    }
    if (r < 0.2) { L.kind = 'woods'; woodLots.push(L); patch(L.x0, L.x1, L.z0, L.z1, 0x4e6633); continue; }        // (a pocket of woodland)
    // an apartment block: three storeys, an open walkway along its street side on each floor
    if (r < 0.27 && width > 12 && depth > 24) {
      L.kind = 'flats';
      const hz0 = L.z0 + 1.2, hz1 = L.z1 - 1.2, bx = front - f * 4, bb = bx - f * 9, ax = Math.min(bx, bb), axx = Math.max(bx, bb);
      const col = C(pick([0xe9e4da, 0xd8d2c6, 0xc9b9a0, 0xe2e3e1])), floors = 3, H = BASE + floors * FLOOR;
      G.m.box(ax - 0.1, axx + 0.1, 0, BASE, hz0 - 0.1, hz1 + 0.1, C(0x8c8b86));
      G.w.box(ax, axx, BASE, H, hz0, hz1, col, { off: rnd(), base: BASE, sp: 3.2 + rnd() * 1.8 });
      G.m.box(ax - 0.2, axx + 0.2, H, H + 0.5, hz0 - 0.2, hz1 + 0.2, col);        // (parapet)
      for (let fl = 1; fl < floors; fl++) {
        const y = BASE + fl * FLOOR, wx0 = f > 0 ? axx : ax - 1.4, wx1 = f > 0 ? axx + 1.4 : ax;
        G.m.box(wx0, wx1, y - 0.18, y, hz0, hz1, C(0xb7b5ae));
        G.w.box(f > 0 ? wx1 - 0.08 : wx0, f > 0 ? wx1 : wx0 + 0.08, y, y + 1.1, hz0, hz1, col, null);
      }
      G.m.box(f > 0 ? axx : ax - 1.4, f > 0 ? axx + 1.4 : ax, 0, BASE + 2 * FLOOR, hz1 - 1.2, hz1, C(0x9a9890));   // (the stair)
      solid(Math.min(ax, axx) - 1.4 * (f < 0), Math.max(ax, axx) + 1.4 * (f > 0), hz0, hz1, H);
      patch(Math.min(front, bx), Math.max(front, bx), L.z0 + 0.5, L.z1 - 0.5, 0x8d897f);
      houses.push({ x0: ax, x1: axx, z0: hz0, z1: hz1 });
      continue;
    }
    // a house
    L.kind = 'house'; L.garden = rnd() < 0.55;
    const hd = Math.min(depth - 6, 7.5 + rnd() * 3), hw = Math.min(width - 2.6, 7 + rnd() * 3), set = 2.2 + rnd() * 2.5;
    const sideGap = 1 + rnd() * (width - hw - 2), hz0 = L.z0 + sideGap, hz1 = hz0 + hw;
    const xa = front - f * set, xb = xa - f * hd, x0 = Math.min(xa, xb), x1 = Math.max(xa, xb);
    const floors = rnd() < 0.18 ? 1 : 2, H = BASE + floors * FLOOR - (floors === 2 ? 0.3 : 0);
    const col = C(pick(WALLS)), rc = C(pick(ROOFS));
    G.m.box(x0 - 0.05, x1 + 0.05, 0, BASE, hz0 - 0.05, hz1 + 0.05, C(0x8e8c86));
    G.w.box(x0, x1, BASE, H, hz0, hz1, col, { off: rnd(), base: BASE, sp: 3.2 + rnd() * 1.8 });
    const hip = rnd() < 0.4, alongZ = hw >= hd ? rnd() < 0.8 : rnd() < 0.2, rise = (alongZ ? hd : hw) * (0.22 + rnd() * 0.1);
    if (alongZ) roof(G.r, G.w, (a, y, b) => [b, y, a], hz0, hz1, x0, x1, H, rise, hip, rc, col);
    else roof(G.r, G.w, (a, y, b) => [a, y, b], x0, x1, hz0, hz1, H, rise, hip, rc, col);
    // a balcony on the street side upstairs, with a solid panel rail
    if (floors === 2 && rnd() < 0.6) {
      const y = BASE + FLOOR, bz0 = hz0 + hw * 0.15, bz1 = hz1 - hw * 0.25, fx = f > 0 ? x1 : x0;
      G.m.box(Math.min(fx, fx + f * 1.0), Math.max(fx, fx + f * 1.0), y - 0.15, y, bz0, bz1, C(0xc9c7c0));
      G.w.box(Math.min(fx + f * 0.92, fx + f), Math.max(fx + f * 0.92, fx + f), y, y + 1.05, bz0, bz1, col, null);
    }
    // a lean-to porch roof over the door, an air-conditioner box, sometimes a single-storey side room
    { const fx = f > 0 ? x1 : x0, dz = hz0 + hw * 0.7;
      G.m.box(Math.min(fx, fx + f * 0.95), Math.max(fx, fx + f * 0.95), 2.3, 2.42, dz - 1.1, dz + 1.1, rc);   // (a solid little canopy, not a paper-thin one)
      G.m.box(Math.min(fx, fx + f * 0.35), Math.max(fx, fx + f * 0.35), 0.1, 0.7, hz1 - 1.6, hz1 - 0.8, C(0xd7d8d4)); }
    if (width - (hz1 - L.z0) > 4 && rnd() < 0.3) {
      const az0 = hz1, az1 = Math.min(L.z1 - 1, hz1 + 3), ax0 = x0 + hd * 0.3, ax1 = x1 - hd * 0.1;
      G.w.box(ax0, ax1, BASE, BASE + 2.6, az0, az1, col, { off: rnd(), base: BASE, sp: 3.2 + rnd() * 1.8 });
      G.r.quad([ax0 - 0.3, BASE + 2.9, az0], [ax1 + 0.3, BASE + 2.9, az0], [ax1 + 0.3, BASE + 2.5, az1 + 0.4], [ax0 - 0.3, BASE + 2.5, az1 + 0.4], [0, 0], [1, 0], [1, 1], [0, 1], rc, [0, 1, 0]);
      solid(ax0, ax1, az0, az1, BASE + 2.9);
    }
    solid(x0, x1, hz0, hz1, H + rise);
    houses.push({ x0, x1, z0: hz0, z1: hz1 });
    // the yard: grass behind and beside, a concrete drive to the street
    patch(L.x0 + 0.3, L.x1 - 0.3, L.z0 + 0.3, L.z1 - 0.3, L.garden ? 0x56703a : 0x7d7a70);
    const drZ0 = hz1 + 0.4 < L.z1 - 3 ? hz1 + 0.4 : L.z0 + 0.4, drZ1 = Math.min(L.z1 - 0.4, drZ0 + 3);
    patch(Math.min(front, xa), Math.max(front, xa), drZ0, drZ1, 0xb3b0a7, 0.005);
    L.drive = [drZ0, drZ1]; L.house = { x0, x1, z0: hz0, z1: hz1 };
    // along the street: a grey block wall, or a hedge, with the drive left open
    const hedge = rnd() < 0.35, wcol = C(hedge ? 0x34502a : 0xa7a59e), wh = hedge ? 1.2 : 1.1 + rnd() * 0.3, wt = hedge ? 0.6 : 0.15;
    const wx0 = f > 0 ? front - wt : front, wx1 = f > 0 ? front : front + wt;
    for (const [a, b] of [[L.z0 + 0.2, drZ0], [drZ1, L.z1 - 0.2]]) if (b - a > 0.6) {
      G.m.box(wx0, wx1, 0, wh, a, b, wcol); addCollider(wx0, wx1, a, b, 'building');
    }
  }

  // ---- into the scene: each area's pieces as one mesh apiece
  for (const c of cells.values()) for (const [geo, mat] of [[c.w, wallMat], [c.r, roofMat], [c.m, miscMat]]) {
    const m = geo.mesh(mat); if (!m) continue;
    m.castShadow = true; m.receiveShadow = true; scene.add(m); cullable(m, 700, 160);
  }
  const fm = flat.mesh(flatMat); if (fm) { fm.receiveShadow = true; fm.userData.noLift = true; scene.add(fm); }

  // ---- where the woods may grow: not in the town, and at its edge thinning out raggedly over 50 m
  const outside = (x, z) => Math.hypot(Math.max(area.minX - x, 0, x - area.maxX), Math.max(area.minZ - z, 0, z - area.maxZ));
  const inLot = (L, x, z, m = 0) => x > L.x0 + m && x < L.x1 - m && z > L.z0 + m && z < L.z1 - m;
  return {
    area, count: houses.length,
    contains: (x, z, m = 0) => x > area.minX - m && x < area.maxX + m && z > area.minZ - m && z < area.maxZ + m,
    woodsOK(x, z) {
      const d = outside(x, z); if (d <= 0) return false;
      const edge = d + 30 * (noise(x / 38, z / 38) - 0.5);
      const keep = Math.min(1, Math.max(0, (edge - 6) / 44)); return hash(x * 0.71, z * 0.93) < keep * keep * (3 - 2 * keep);
    },
    // town trees and bushes: woodland lots, and garden trees in some yards (never on a house, the drive or the street wall)
    plantOK(x, z, isTree) {
      for (const L of woodLots) if (inLot(L, x, z, 1.5)) return true;
      for (const L of lots) {
        if (L.kind !== 'house' || !inLot(L, x, z, 1.2)) continue;
        const h = L.house; if (x > h.x0 - 1.8 && x < h.x1 + 1.8 && z > h.z0 - 1.8 && z < h.z1 + 1.8) return false;
        if (z > L.drive[0] - 1 && z < L.drive[1] + 1) return false;
        if (Math.abs(x - (L.face > 0 ? L.x1 : L.x0)) < 2) return false;
        return L.garden && (!isTree || hash(x, z) < 0.5);
      }
      return false;
    },
  };
}
