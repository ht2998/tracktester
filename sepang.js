// =====================================================================
// SEPANG: a flat mock-up of Sepang International Circuit (Malaysia),
// 5.5 km, 15 turns, driven clockwise. No hills: everything is at ground
// level. Built around the real track outline:
//   - the track: tarmac, white edge lines, start/finish line and grid boxes
//   - kerbs on every corner (red and white), yellow sausage kerbs and
//     orange bollards at the tightest apexes, green grass-protection mesh
//   - run-off outside the corners: gravel traps at some, painted tarmac at
//     others, then tyre walls and Armco behind them
//   - the pit lane, pit wall and catch fence, the pit garages, and the big
//     main grandstand across the start straight
// Everything you can hit is in the same hit-box list as the test area
// (scenery.js), and surfaceAt(x, z) says what's underfoot.
//
// The track outline (the OUTLINE points below) comes from the f1-circuits
// project by Tomislav Bacinger, used under its MIT licence:
//   Copyright (c) 2019-2025 Tomislav Bacinger
//   Permission is hereby granted, free of charge, to any person obtaining a
//   copy of this software and associated documentation files (the
//   "Software"), to deal in the Software without restriction, including
//   without limitation the rights to use, copy, modify, merge, publish,
//   distribute, sublicense, and/or sell copies of the Software, and to
//   permit persons to whom the Software is furnished to do so, subject to
//   the following conditions: The above copyright notice and this
//   permission notice shall be included in all copies or substantial
//   portions of the Software.
//   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
//   OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//   MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
//   IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
//   CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
//   TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
//   SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
// (Converted from map coordinates to metres, turned so the start straight
// runs along -z, with the start/finish line at (0, 0).)
// =====================================================================

import * as THREE from 'three';
import {
  startScenery, finishScenery, buildGarages, buildConcreteWalls, buildArmco, buildTyreWalls, buildTecPro, buildFences,
  addCollider, addRoof, canvasTexture, echoBox,
} from './scenery.js';
import { groundAt, setGround } from './ground.js';

// Many fixed pieces of one material made into one (each with its place baked in): one draw instead of one each
export function mergeMeshes(meshes) {
  const parts = meshes.map((mm) => { mm.updateMatrix(); const g = mm.geometry.clone(); g.applyMatrix4(mm.matrix); return g.index ? g.toNonIndexed() : g; });
  const names = Object.keys(parts[0].attributes).filter((n) => parts.every((g) => g.attributes[n] && g.attributes[n].itemSize === parts[0].attributes[n].itemSize));
  const out = new THREE.BufferGeometry();
  for (const n of names) {
    const size = parts[0].attributes[n].itemSize, arr = new Float32Array(parts.reduce((a, g) => a + g.attributes[n].count * size, 0));
    let off = 0; for (const g of parts) { arr.set(g.attributes[n].array, off); off += g.attributes[n].array.length; }
    out.setAttribute(n, new THREE.BufferAttribute(arr, size));
  }
  for (const g of parts) g.dispose();
  out.computeBoundingSphere(); out.computeBoundingBox(); return out;
}
import { buildTrackside } from './trackside.js';

// Version stamp: goes up by one every time this file changes, so the game
// can tell if your browser loaded an old saved copy (see updates.js)
export const BUILD = 65;

// [x, z] in metres, in driving order (clockwise from the start/finish line)
const SEPANG_OUTLINE = [[0.0,0.0],[-1.1,-301.1],[1.1,-314.8],[8.2,-326.7],[17.8,-334.5],[30.3,-338.2],[44.0,-337.7],[57.9,-331.6],[67.8,-319.1],[71.6,-303.0],[66.5,-284.9],[51.7,-251.7],[52.7,-240.1],[61.4,-229.8],[72.7,-225.7],[88.2,-227.7],[104.4,-236.7],[134.6,-257.7],[152.7,-266.2],[173.7,-271.1],[194.5,-272.6],[217.9,-270.7],[275.0,-260.6],[301.3,-249.4],[327.7,-232.9],[344.4,-217.1],[362.6,-193.4],[376.0,-169.0],[383.0,-143.9],[416.7,-3.4],[448.9,102.3],[473.0,173.2],[489.5,219.0],[494.5,234.8],[493.2,246.2],[486.2,255.5],[473.6,258.1],[366.4,268.9],[311.1,276.3],[243.7,287.6],[217.3,297.6],[198.1,309.6],[178.0,331.2],[164.1,353.1],[156.7,375.4],[154.0,397.6],[155.8,423.3],[163.8,450.0],[175.5,469.4],[211.0,508.3],[220.2,526.8],[227.5,555.2],[226.4,578.9],[221.5,601.9],[212.3,620.2],[197.7,636.0],[-46.0,819.4],[-57.2,819.6],[-69.5,814.0],[-143.2,773.8],[-149.6,762.9],[-151.5,750.5],[-147.8,566.0],[-154.4,391.9],[-162.4,296.1],[-169.0,286.6],[-180.8,282.8],[-194.9,289.7],[-237.2,354.2],[-253.1,367.8],[-275.7,376.4],[-298.8,379.9],[-331.2,376.5],[-358.1,370.0],[-384.2,361.8],[-416.9,343.1],[-449.7,316.3],[-456.9,302.5],[-458.0,289.7],[-454.3,275.6],[-446.0,264.8],[-257.0,67.5],[-250.5,53.2],[-247.9,34.3],[-251.5,13.2],[-284.6,-66.7],[-289.4,-87.7],[-290.8,-112.4],[-288.9,-133.7],[-278.6,-173.1],[-265.4,-199.4],[-250.1,-215.9],[-217.4,-237.1],[-193.6,-243.6],[-179.4,-243.8],[-164.3,-232.6],[-157.2,-210.8],[-69.8,636.8],[-60.2,649.6],[-40.9,660.0],[-23.8,656.8],[-6.9,642.9],[-1.1,618.2]];

// THE CIRCUIT BEING BUILT (Sepang's, or another's: see buildCircuit): its outline, heights,
// widths and where its pits and grandstand are. Set at the start of a build
let D = null;
let WIDTH = 16;            // track width (m); the start straight is wider
let STRAIGHT_WIDTH = 22;
const KERB = 1.3;            // kerb width
const STEP = 2;              // metres between points along the smoothed centre line

// ---------------------------------------------------------------------
// The centre line: the outline smoothed into a point every 2 m, each with
// its direction, its left side, and how sharply the track turns there
// ---------------------------------------------------------------------
function centreLine() {
  const OUTLINE = D.outline, n = OUTLINE.length;
  const P = (i) => OUTLINE[((i % n) + n) % n];
  const raw = [];
  for (let i = 0; i < n; i++) {
    // A smooth curve through each pair of outline points ("centripetal"
    // Catmull-Rom: it doesn't overshoot or loop where long straights meet
    // tight corners)
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(1, Math.round(len / STEP));
    const knot = (a, b) => Math.sqrt(Math.max(1e-6, Math.hypot(b[0] - a[0], b[1] - a[1])));
    const t0 = 0, t1 = t0 + knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3);
    for (let k = 0; k < steps; k++) {
      const t = t1 + (t2 - t1) * (k / steps);
      const pt = [0, 1].map((c) => {
        const A1 = ((t1 - t) * p0[c] + (t - t0) * p1[c]) / (t1 - t0);
        const A2 = ((t2 - t) * p1[c] + (t - t1) * p2[c]) / (t2 - t1);
        const A3 = ((t3 - t) * p2[c] + (t - t2) * p3[c]) / (t3 - t2);
        const B1 = ((t2 - t) * A1 + (t - t0) * A2) / (t2 - t0);
        const B2 = ((t3 - t) * A2 + (t - t1) * A3) / (t3 - t1);
        return ((t2 - t) * B1 + (t - t1) * B2) / (t2 - t1);
      });
      raw.push({ x: pt[0], z: pt[1] });
    }
  }
  const m = raw.length;
  let s = 0;
  raw.forEach((p, i) => {
    const a = raw[(i - 1 + m) % m], b = raw[(i + 1) % m];
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    p.ux = dx / l; p.uz = dz / l;          // along
    p.lx = p.uz; p.lz = -p.ux;             // to the left
    p.heading = Math.atan2(p.ux, p.uz);
    if (i > 0) s += Math.hypot(p.x - raw[i - 1].x, p.z - raw[i - 1].z);
    p.s = s;
  });
  // How sharply it turns (1 / radius; + = to the left), smoothed over ~20 m
  const bend = raw.map((p, i) => {
    const a = raw[(i - 3 + m) % m], b = raw[(i + 3) % m];
    let d = b.heading - a.heading;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d / Math.max(1, Math.hypot(b.x - a.x, b.z - a.z));
  });
  raw.forEach((p, i) => {
    let sum = 0;
    for (let k = -5; k <= 5; k++) sum += bend[(i + k + m) % m];
    p.curve = sum / 11;
    // the start straight (from the last turn to turn 1) is wider
    p.width = D.widthAt ? D.widthAt(p) : Math.abs(p.x) < 30 && p.z > -270 && p.z < 300 ? STRAIGHT_WIDTH : WIDTH;
  });
  // Ease the width change in and out
  const w = raw.map((p) => p.width);
  raw.forEach((p, i) => {
    let sum = 0;
    for (let k = -10; k <= 10; k++) sum += w[(i + k + m) % m];
    p.width = sum / 21;
  });
  return raw;
}

// Corners: stretches where the track turns tighter than a 400 m radius
// (widened a little either side), with which way they turn
function findCorners(line) {
  const m = line.length;
  const inCorner = line.map((p) => Math.abs(p.curve) > 1 / 400);
  const corners = [];
  let i = 0;
  // start from a point on a straight so no corner wraps round the start
  const start = inCorner.findIndex((c) => !c);
  for (let k = 0; k < m; k++) {
    const idx = (start + k) % m;
    if (inCorner[idx] && (!corners.length || corners[corners.length - 1].open === false || corners[corners.length - 1].end !== (idx - 1 + m) % m)) {
      corners.push({ startI: idx, end: idx, open: true });
    } else if (inCorner[idx]) {
      corners[corners.length - 1].end = idx;
    } else if (corners.length) corners[corners.length - 1].open = false;
  }
  return corners.map((c) => {
    const pad = 6;
    const a = c.startI - pad, b = (c.end < c.startI ? c.end + m : c.end) + pad;
    let sum = 0, peak = 0, apex = c.startI;
    for (let k = c.startI; k <= (c.end < c.startI ? c.end + m : c.end); k++) {
      const v = line[k % m].curve;
      sum += v;
      if (Math.abs(v) > Math.abs(peak)) { peak = v; apex = k % m; }
    }
    return { a, b, side: Math.sign(sum), radius: 1 / Math.abs(peak), apex };
  }).filter((c) => c.b - c.a > 14);
}

// A strip alongside the centre line from point i0 to i1 (may wrap), from
// lateral offset o0 to o1 (+ = left), at height y. uvScale: metres per texture repeat along.
// (the ground being built on, for strips laid on a bridge's deck: held at the deck's height)
let TERRAIN = null;
export const DEBUG_TRACK = {};   // (the last circuit's line and ground, for the checks run on it outside the game)
function strip(line, i0, i1, o0, o1, y, uvAlong = 1, uvAcross = 1, prof = null) {   // (prof: a shape across it, [share of the way across, height] pairs: the kerbs)
  const m = line.length;
  const at = (i) => line[((i % m) + m) % m];
  const offs = (p) => [typeof o0 === 'function' ? o0(p) : o0, typeof o1 === 'function' ? o1(p) : o1];
  // Wide strips (run-offs, gravel traps) get a row of points every ~2.5 m
  // across, so they can follow the ground's shape over the hills instead of
  // cutting straight across it (and letting the grass show through)
  let widest = 0;
  for (let i = i0; i <= i1; i++) { const [a, b] = offs(at(i)); widest = Math.max(widest, Math.abs(b - a)); }
  const n = prof ? prof.length - 1 : Math.max(1, Math.ceil(widest / 2.5));
  const pos = [], uv = [], index = [];
  let k = 0;
  for (let i = i0; i <= i1; i++, k++) {
    const p = at(i);
    const [a, b] = offs(p);
    const along = (i - i0) * STEP / uvAlong;
    for (let j = 0; j <= n; j++) {
      const f = prof ? prof[j][0] : j / n, o = a + (b - a) * f, lift = prof ? prof[j][1] : 0;
      const vx = p.x + p.lx * o, vz = p.z + p.lz * o;
      const eE = p.endEase ?? 1, gE = Math.min(1, eE / 0.25), gsE = gE * gE * (3 - 2 * gE);
      pos.push(vx, y + lift + (p.deck && TERRAIN ? (p.y + (o * (p.endSlope ?? 0) + (p.endOff ?? 0)) * (1 - eE) - TERRAIN.heightAt(vx, vz)) * gsE : 0), vz);   // (eased on at the deck's ends, as the physics is)
      uv.push(along, (Math.abs(b - a) * f) / uvAcross);
    }
    if (i < i1) {
      for (let j = 0; j < n; j++) {
        const v = k * (n + 1) + j, w = v + n + 1;
        // (facing up whichever side is which)
        if (b > a) index.push(v, w, v + 1, v + 1, w, w + 1);
        else index.push(v, v + 1, w, v + 1, w + 1, w);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------
// TEXTURES
// ---------------------------------------------------------------------
function asphaltTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#45484b';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {              // the stones in the asphalt
      const v = 40 + Math.random() * 60;
      g.fillStyle = `rgba(${v},${v + 2},${v + 4},${0.25 + Math.random() * 0.35})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
  });
}
function kerbTexture() {
  // PAINTED CONCRETE, used: red and white blocks, 2 m each, a joint every metre, the paint worn through to grey
  // concrete along the track edge where tyres clip it, black rubber scuffed across it at an angle, dust
  return canvasTexture(512, 64, (g, w, h) => {
    g.fillStyle = '#9c1511'; g.fillRect(0, 0, w / 2, h);
    g.fillStyle = '#dedad0'; g.fillRect(w / 2, 0, w / 2, h);
    // (the paint's own unevenness)
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.06})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }   // (only darker flecks: light ones washed the red out to pink)
    // (joints, every metre)
    g.fillStyle = 'rgba(40,36,32,0.55)'; for (let k = 0; k < 4; k++) g.fillRect(k * w / 4, 0, 2, h);
    // (worn to concrete along the track edge: the top of the picture is the track side)
    for (let i = 0; i < 160; i++) { const x = Math.random() * w, y = Math.random() * h * 0.35 * Math.random(), r = 1 + Math.random() * 5;
      g.fillStyle = `rgba(120,118,114,${0.5 + Math.random() * 0.4})`; g.beginPath(); g.ellipse(x, y, r * 1.6, r, 0, 0, Math.PI * 2); g.fill(); }
    // (rubber scuffs, at an angle, where cars run over it)
    g.strokeStyle = 'rgba(20,20,20,0.16)'; g.lineCap = 'round';
    for (let i = 0; i < 9; i++) { const x = Math.random() * w, y = h * (0.05 + Math.random() * 0.4); g.lineWidth = 3 + Math.random() * 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 50 + Math.random() * 70, y + h * (0.08 + Math.random() * 0.15)); g.stroke(); }
    // (dust thrown over the back edge from the verge)
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(110,96,70,${0.08 + Math.random() * 0.12})`; g.fillRect(Math.random() * w, h * (0.75 + Math.random() * 0.25), 2, 2); }
  });
}
function gravelTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#b39a70';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 7000; i++) {
      const r = 0.6 + Math.random() * 1.6;
      const v = Math.random();
      g.fillStyle = v < 0.3 ? 'rgba(120,98,68,0.7)' : v < 0.6 ? 'rgba(212,194,158,0.7)' : 'rgba(150,130,96,0.6)';
      g.beginPath(); g.arc(Math.random() * w, Math.random() * h, r, 0, Math.PI * 2); g.fill();
    }
  });
}
function grassTexture() {
  // (a photographed grass with darker and lighter patches, Poly Haven's CC0 grass ground,
  // recoloured a muted natural green to go with the tufts)
  if (typeof document !== 'undefined') {
    const t = new THREE.TextureLoader().load('grassground.jpg');
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#4c7a2f';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const v = Math.random();
      g.fillStyle = v < 0.5 ? 'rgba(70,112,42,0.6)' : 'rgba(96,140,58,0.5)';
      g.fillRect(Math.random() * w, Math.random() * h, 1, 3);
    }
    // mowing stripes
    g.fillStyle = 'rgba(255,255,255,0.035)';
    g.fillRect(0, 0, w / 2, h);
  });
}
function netTexture() {
  // grass-protection mesh, as it really looks: dull olive-charcoal plastic (not bright green), sunk down among the grass
  // so the blades poke up through its open cells, and muddied in patches
  return canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.lineWidth = 2.5;
    for (let k = 0; k <= w; k += 16) {
      for (const [st, off] of [['rgba(8,10,6,0.6)', 1], ['rgba(26,34,18,1)', 0]]) {
        g.strokeStyle = st;
        g.beginPath(); g.moveTo(k + off, 0); g.lineTo(k + off, h); g.stroke();
        g.beginPath(); g.moveTo(0, k + off); g.lineTo(w, k + off); g.stroke();
      }
    }
    // (mud and soil over about a third of it)
    for (let i = 0; i < 60; i++) { const x = Math.random() * w, y = Math.random() * h, r = 3 + Math.random() * 9;
      const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(58,44,28,0.75)'); gr.addColorStop(1, 'rgba(58,44,28,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  });
}
function runoffTexture() {
  // painted run-off: grey tarmac with a broad green band and a blue one
  return canvasTexture(64, 256, (g, w, h) => {
    g.fillStyle = '#505457'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2f7d45'; g.fillRect(0, 0, w, h * 0.45);
    g.fillStyle = '#2b5fa8'; g.fillRect(0, h * 0.45, w, h * 0.12);
  });
}

// ---------------------------------------------------------------------
// BUILD
// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
// ELEVATION: Sepang isn't flat. There's 22 m between its lowest point
// (round turn 3) and its highest (turn 11). Heights along the lap, in
// metres, by distance from the line's start (just after the finish line):
// down through the turn 1-2 hairpin and on to turn 3, rising through the
// apex of turn 4, up and down before turn 5, climbing gently through 7
// and 8, down the straight to turn 9 (uphill, with a crest at the apex),
// on up past turn 10 to the top at turn 11, dropping through the 12-13
// chicane, then gently down the back straight and the start straight.
// (Shaped from circuit guides; the exact survey heights aren't public.)
// ---------------------------------------------------------------------
const SEPANG_ELEVATION = [
  [0, 6], [250, 6.3], [386, 6.2], [482, 3.2], [600, 1], [720, 0], [865, 1.8], [1100, 3.2],
  [1304, 5.2], [1450, 8.6], [1601, 7], [1780, 7.4], [1956, 8.2], [2286, 9.6], [2395, 10.6],
  [2650, 8.2], [2840, 9.5], [2889, 10.2], [2950, 9.8], [3005, 12.4], [3130, 17.2], [3262, 22],
  [3400, 21.2], [3561, 18.8], [3700, 15], [3941, 12], [4200, 10.4], [4500, 8.8], [4872, 7.2],
  [5200, 6.4],
];
function elevationAt(s, L) {
  s = ((s % L) + L) % L;
  const E = D.elevation, n = E.length;
  let i = n - 1;
  while (i > 0 && E[i][0] > s) i--;
  const P = (k) => { const kk = ((k % n) + n) % n; return [E[kk][0] + Math.floor(k / n) * L, E[kk][1]]; };
  const [s0, y0] = P(i - 1), [s1, y1] = P(i), [s2, y2] = P(i + 1), [s3, y3] = P(i + 2);
  const t = (s - s1) / Math.max(1e-6, s2 - s1);
  // a smooth curve through the points (Catmull-Rom, scaled for uneven gaps)
  const m1 = ((y2 - y0) / (s2 - s0)) * (s2 - s1), m2 = ((y3 - y1) / (s3 - s1)) * (s2 - s1);
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * y2 + (t3 - t2) * m2;
}

export function buildSepang(scene, opts = {}) {
  return buildCircuit(scene, { name: 'sepang', outline: SEPANG_OUTLINE, elevation: SEPANG_ELEVATION, official: [1, 2, 3, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15],
    width: 16, straightWidth: 22, pit: { x0: 13, x1: 29, z0: -215, z1: 175 }, garages: [-186, 150], stand: [-34, -150, 150], standFence: [-14, -200, 200] }, opts);
}
// Any circuit, from its data (D): the outline (x, z every few metres, from the start/finish
// line, the start straight running along -z), the heights along it, the widths, the pits
export function buildCircuit(scene, data, { isMobile = false, gravelMaps = null } = {}) {
  D = data; WIDTH = data.width ?? 16; STRAIGHT_WIDTH = data.straightWidth ?? 22;
  startScenery();
  const line = centreLine();
  const m = line.length;
  const corners = findCorners(line);
  // Their official numbers: the long turn 3 shows up as two bends, and the
  // gentle turn 13 is too open to count as one here
  const OFFICIAL = D.official || [];
  if (corners.length === OFFICIAL.length) corners.forEach((c, i) => { c.number = OFFICIAL[i]; });
  const echoes = [];

  // --- Surfaces, as a grid of 1 m squares (for the physics and the effects) ---
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of line) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  minX -= 80; maxX += 80; minZ -= 80; maxZ += 80;
  const GW = Math.ceil(maxX - minX), GH = Math.ceil(maxZ - minZ);
  const terrain = buildTerrain(line, minX, maxX, minZ, maxZ, isMobile ? 6 : 4);
  TERRAIN = terrain; DEBUG_TRACK.line = line; DEBUG_TRACK.terrain = terrain;
  DEBUG_TRACK.surface = (x, z) => surface(x, z); DEBUG_TRACK.deckAt = (x, z) => deckAt?.(x, z) ?? null; DEBUG_TRACK.edgeDist = (x, z) => edgeDist(x, z); DEBUG_TRACK.cleanly = (w, x, z) => cleanly(w, x, z);   // (for testing in the browser)
  // THE ROAD SMOOTHED: its height along the lap (as driven: the ground, or on a bridge the deck
  // eased in) evened out over about 20 m, and the ground under it moved to match, twice over, so
  // there are no lumps where two bits of track meet in the ground (as under the bridge) or
  // anywhere else; on a deck it's the deck's own heights evened instead
  // (a deck's ends folded into its own heights: blended there from the ground's height at the road's
  // middle up to the deck's, then the deck's road is just its own heights, level across, no
  // ground under its edges pulling it about)
  for (const p of line) if (p.deck && (p.deckEase ?? 1) < 1) { const t = terrain.heightAt(p.x, p.z); p.y = t + (p.y - t) * p.deckEase; p.endEase = p.deckEase; p.deckEase = 1; }   // (endEase: how much of the ground's tilt across it keeps, to meet the road off the end)
  for (let pass = 0; pass < 6; pass++) {
    const asks = [];
    // (along the middle, and along each edge, so it's level across as well as along)
    for (const side of [0, -1, 1]) {
      const off = (p) => side * (p.width / 2 - 0.5);
      const hNow = line.map((p) => { const x = p.x + p.lx * off(p), z = p.z + p.lz * off(p), t = terrain.heightAt(x, z); return p.deck ? p.y + (t - terrain.heightAt(p.x, p.z)) * (1 - (p.endEase ?? 1)) : t; });
      line.forEach((p, i) => {
        let sw = 0, sh = 0; for (let k = -10; k <= 10; k++) { const w = Math.exp(-(k * k) / 32); sw += w; sh += w * hNow[(i + k + m) % m]; }
        const dy = sh / sw - hNow[i];
        if (Math.abs(dy) < 0.005) return;
        if (p.deck) { if (side === 0) { p.y += dy; return; } if ((p.endEase ?? 1) >= 1) return; }   // (on a bridge: its deck evened; near its ends, the tilt across it too)
        if (p.deckCore) return;
        asks.push({ x: p.x + p.lx * off(p), z: p.z + p.lz * off(p), dy, r: side === 0 ? p.width / 2 + KERB + 6 : 4 });
      });
    }
    terrain.smoothUnderRoad(asks);
  }
  // the decks: where on a bridge (x, z) is, its road's height (else null), for the
  // physics (a car above it rides on it; one below drives underneath)
  // (each end of the deck evened out to the ground there exactly: endOff, faded out along with endEase,
  // so the deck meets the road at its ends without a step)
  for (let i = 0; i < m; i++) {
    const p = line[i];
    if (!p.deck) continue;
    let a = i, b = i;
    while (line[(a - 1 + m) % m].deck && i - a < m) a--;
    while (line[(b + 1) % m].deck && b - i < m) b++;
    const end = line[((i - a <= b - i ? a : b) % m + m) % m];
    p.endOff = terrain.heightAt(end.x, end.z) - end.y;
    // (and the ground's tilt across the road there, where it's still the road's own ground: under
    // the bridge it's the cutting for the road below, no use for tilting the deck)
    p.endSlope = (terrain.heightAt(end.x + end.lx, end.z + end.lz) - terrain.heightAt(end.x - end.lx, end.z - end.lz)) / 2;
  }
  const deckPts = line.filter((p) => p.deck);
  const deckAt = deckPts.length ? (x, z) => {
    let best = null, bd = Infinity;
    for (const p of deckPts) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } }
    // (as far out as the deck is wide: it used to look only 6 m from the middle, so near its
    // sides the deck came and went, and a wheel there dropped through to the road below)
    if (!best || bd > best.width / 2 + KERB + 2) return null;
    const lat = Math.abs((x - best.x) * best.lx + (z - best.z) * best.lz);
    if (lat > best.width / 2 + KERB + 0.5) return null;
    // (between the two nearest points along the road, so the deck's slope is smooth, not in steps)
    const i = line.indexOf(best), nx = line[(i + 1) % m], pv = line[(i - 1 + m) % m];
    const along = (x - best.x) * best.ux + (z - best.z) * best.uz, q = along >= 0 ? nx : pv;
    // (past the deck's last point: the ground's own road, not the deck carried on towards a height
    // the road was only planned at; that overshot by up to 40 cm, a step up onto the bridge and off it)
    if (!q.deck) return null;
    const seg = Math.hypot(q.x - best.x, q.z - best.z) || 1;
    const yd = best.y + (q.y - best.y) * Math.min(1, Math.abs(along) / seg);
    // (near the deck's ends, eased into the ground's own height there: they didn't quite meet, so
    // the road stepped up onto the bridge and dropped off it, a ramp that threw cars in the air)
    const e = best.endEase ?? 1;   // (near its ends the deck keeps some of the ground's tilt across, to meet the road)
    // (near its ends: the ground's tilt across the road and its height, taken at the deck's end and
    // faded out smoothly along it, so the deck meets the road there without a step or a saw)
    const fr = Math.min(1, Math.abs(along) / seg), eS = e + ((q.endEase ?? 1) - e) * fr;
    if (eS >= 1) return yd;
    const sl = (x - best.x) * best.lx + (z - best.z) * best.lz;
    const dk = yd + (sl * (best.endSlope ?? 0) + (best.endOff ?? 0)) * (1 - eS);
    // (its last few metres: the ground itself, curve and all, so it hands over without a lip)
    const g = Math.min(1, eS / 0.25), gs = g * g * (3 - 2 * g);
    return gs >= 1 ? dk : terrain.heightAt(x, z) + (dk - terrain.heightAt(x, z)) * gs;
  } : null;
  // the bridge itself: a concrete deck under the road, its parapets (solid for a car up on the
  // deck, not for one on the road underneath)
  if (deckPts.length) {
    const concrete = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.9 });
    const deckBits = [];   // (all of it then one piece: it was ~100 separate draws)
    for (let i = 0; i < m; i++) {
      const p = line[i], q = line[(i + 1) % m];
      if (!p.deck || !q.deck) continue;
      const len = Math.hypot(q.x - p.x, q.z - p.z) + 0.05, w = p.width + 2 * KERB + 1.2;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 1.1, len), concrete);
      // (its top a good 25 cm under the road, and tipped with the road's own slope along it: level, and only 3 cm
      // down, its ends and its edges on a banked or sloping road poked up through the tarmac and flickered)
      slab.position.set((p.x + q.x) / 2, (p.y + q.y) / 2 - 0.8, (p.z + q.z) / 2); slab.rotation.set(-Math.atan2(q.y - p.y, len), p.heading, 0, 'YXZ'); slab.castShadow = slab.receiveShadow = true;
      slab.userData.noLift = true; deckBits.push(slab);
      for (const sd of [1, -1]) {
        const o = sd * (w / 2 - 0.15), par = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, len), concrete);
        par.position.set((p.x + q.x) / 2 + p.lx * o, (p.y + q.y) / 2 + 0.45, (p.z + q.z) / 2 + p.lz * o); par.rotation.y = p.heading; par.castShadow = true;
        par.userData.noLift = true; deckBits.push(par);
        // (solid, but only for a car up on the deck: y0 is its road's height)
        const px = (p.x + q.x) / 2 + p.lx * o, pz = (p.z + q.z) / 2 + p.lz * o, hx = Math.abs(p.ux) * len / 2 + 0.3, hz = Math.abs(p.uz) * len / 2 + 0.3;
        addCollider(px - hx, px + hx, pz - hz, pz + hz, 'concrete', { y0: Math.min(p.y, q.y), ob: { x: px, z: pz, ux: p.ux, uz: p.uz, hl: len / 2, hw: 0.15 } });
      }
    }
    const whole = new THREE.Mesh(mergeMeshes(deckBits), concrete); whole.castShadow = whole.receiveShadow = true;
    whole.userData.noLift = true; scene.add(whole);
  }
  const grid = new Uint8Array(GW * GH);        // 0 grass, 1 tarmac, 2 kerb, 3 gravel
  const trackOnly = new Uint8Array(GW * GH);   // just the track itself (to keep run-offs and barriers off other parts of it)
  const cell = (x, z) => {
    const gx = Math.floor(x - minX), gz = Math.floor(z - minZ);
    return gx < 0 || gz < 0 || gx >= GW || gz >= GH ? -1 : gz * GW + gx;
  };
  const paint = (x, z, type) => {
    const gx = Math.floor(x - minX), gz = Math.floor(z - minZ);
    if (gx < 0 || gz < 0 || gx >= GW || gz >= GH) return;
    const k = gz * GW + gx;
    if (type === 1 || grid[k] === 0 || (type === 2 && grid[k] === 3)) grid[k] = type;   // tarmac wins
  };
  // Paints a band beside the track, from offset o0 to o1 (numbers, or
  // worked out at each point). Far out on the outside of a corner the
  // points of the line fan out, so it fills in between them every half
  // metre; it used to step a whole point at a time, which left gaps of
  // "grass" in wide gravel traps (and grass grew there).
  // Exactly what's laid beside each point of the line (how far out to each
  // side the track, kerbs and run-offs reach, and where the gravel is), so
  // grass tufts and gravel stones can be kept strictly on their own ground
  const cover = line.map(() => ({ lo: 0, hi: 0, gLo: 0, gHi: 0, gravel: false, kLo: Infinity, kHi: -Infinity, bands: [] }));   // (kLo/kHi: how far the kerbs reach; bands: each thing laid, [from, to, kerb?], so grass can grow in a gap between two)
  const paintBand = (i0, i1, o0, o1, type) => {
    const offs = (p) => [typeof o0 === 'function' ? o0(p) : o0, typeof o1 === 'function' ? o1(p) : o1];
    for (let i = i0; i <= i1; i++) {
      const p = line[((i % m) + m) % m];
      {
        const [a, b] = offs(p), cv = cover[((i % m) + m) % m];
        cv.lo = Math.min(cv.lo, a, b); cv.hi = Math.max(cv.hi, a, b);
        if (type === 3) { cv.gravel = true; cv.gLo = Math.min(a, b); cv.gHi = Math.max(a, b); }
        if (type === 2) { cv.kLo = Math.min(cv.kLo, a, b); cv.kHi = Math.max(cv.kHi, a, b); }
        cv.bands.push([Math.min(a, b), Math.max(a, b), type === 2]);
      }
      const q = i < i1 ? line[(((i + 1) % m) + m) % m] : p;
      const [a, b] = offs(p);
      const [qa, qb] = q === p ? [a, b] : offs(q);
      // how far apart this point and the next are at the far edge of the band
      const far = Math.max(Math.abs(a), Math.abs(b), Math.abs(qa), Math.abs(qb));
      const gap = Math.max(Math.hypot(q.x + q.lx * far - p.x - p.lx * far, q.z + q.lz * far - p.z - p.lz * far),
        Math.hypot(q.x - q.lx * far - p.x + p.lx * far, q.z - q.lz * far - p.z + p.lz * far));
      const steps = q === p ? 1 : Math.max(1, Math.ceil(gap / 0.5));
      for (let k = 0; k < steps; k++) {
        const t = k / steps, u = 1 - t;
        const x = p.x * u + q.x * t, z = p.z * u + q.z * t;
        let lx = p.lx * u + q.lx * t, lz = p.lz * u + q.lz * t;
        const len = Math.hypot(lx, lz) || 1; lx /= len; lz /= len;
        const ea = a * u + qa * t, eb = b * u + qb * t;
        const lo = Math.min(ea, eb), hi = Math.max(ea, eb);
        for (let o = lo; o <= hi + 0.01; o += 0.5) paint(x + lx * Math.min(o, hi), z + lz * Math.min(o, hi), type);
      }
      if (q === p) for (const ds of [-0.75, 0.75]) {
        const lo = Math.min(a, b), hi = Math.max(a, b);
        for (let o = lo; o <= hi; o += 0.5) paint(p.x + p.lx * o + p.ux * ds, p.z + p.lz * o + p.uz * ds, type);
      }
    }
  };

  // --- Materials ---
  // (photographed tarmac, a tile every 4 m with its bumpy normal map: from a CC-BY road texture,
  // its lane lines cut out; the drawn one stands in where there's no page to load it from)
  const photo = typeof document !== 'undefined';
  const ld = (f, srgb) => new THREE.TextureLoader().load(f, (t) => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; });
  const asphalt = photo ? ld('asphalt.jpg?v=2', true) : asphaltTexture();
  if (photo) asphalt.wrapS = asphalt.wrapT = THREE.RepeatWrapping;
  const asphaltN = photo ? ld('asphaltnrm.jpg?v=2', false) : null;
  if (asphaltN) { asphaltN.wrapS = asphaltN.wrapT = THREE.RepeatWrapping; asphaltN.repeat.set(2, 2); }
  // (and how rough it is, the stones' polished tops a little glossier than the gaps, and the shading in the gaps
  // between them: both from the same tarmac's height map)
  const asphaltR = photo ? ld('asphrough.jpg', false) : null, asphaltO = photo ? ld('asphao.jpg', false) : null;
  for (const t of [asphaltR, asphaltO]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); }
  const trackMat = new THREE.MeshStandardMaterial({ map: asphalt, normalMap: asphaltN, normalScale: new THREE.Vector2(0.6, 0.6), roughness: asphaltR ? 1 : 0.9, roughnessMap: asphaltR, aoMap: asphaltO, aoMapIntensity: 1 });
  asphalt.repeat.set(photo ? 2 : 1, photo ? 2 : 1);
  // (painted lines sit on the tarmac: pulled slightly towards the camera
  // so they never flicker against it, even far away)
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xe4e3dc, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  // (painted lines: the road's own grain shows through the paint, the low stones poke out, and it's worn
  //  thinner in patches, where the tyres run, so it looks part of the road, not a sticker on it)
  lineMat.onBeforeCompile = (sh) => {
    sh.uniforms.uAsph = { value: asphalt };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLwp;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 w4 = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          w4 = instanceMatrix * w4;
          #endif
          vLwp = (modelMatrix * w4).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLwp; uniform sampler2D uAsph;
      float lnH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float lnN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(lnH(i), lnH(i + vec2(1, 0)), f.x), mix(lnH(i + vec2(0, 1)), lnH(i + 1.0), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 a = texture2D(uAsph, vLwp.xz * 0.25).rgb;
          float g = dot(a, vec3(0.333)) / max(0.02, dot(texture2D(uAsph, vec2(0.5), 10.0).rgb, vec3(0.333)));
          float patchy = lnN(vLwp.xz * 0.35) * 0.65 + lnN(vLwp.xz * 2.1) * 0.35;
          float wear = smoothstep(0.45, 0.95, patchy) * 0.55;        // thinner, greyer patches
          float gaps = smoothstep(0.8, 0.45, g) * 0.85;              // the low spots between stones stay dark
          vec3 paint = diffuseColor.rgb * mix(0.78, 1.05, clamp(g * 0.6, 0.0, 1.0));
          paint = mix(paint, paint * 0.82 + a * 0.35, wear);
          diffuseColor.rgb = mix(paint, a, max(gaps * 0.6, wear * 0.45)); }`);
  };
  // (the pit entry and exit sit 3 mm below the track, so the track wins
  // where they overlap, but still well above the grass: they used to be
  // pushed back by the graphics card instead, which at a distance pushed
  // them right under the grass so they only showed up close by)
  const wedgeMat = trackMat;
  const kerbMat = new THREE.MeshStandardMaterial({ map: kerbTexture(), roughness: 0.55 });
  kerbMat.map.flipY = false; kerbMat.map.needsUpdate = true;   // (the picture's top edge along the track's edge)
  // (the concrete walls' photographed bumps under the paint, at twice their size: no new picture to load)
  if (typeof document !== 'undefined') { const nm = new THREE.TextureLoader().load('concwallnrm.jpg'); nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.repeat.set(2, 2); kerbMat.normalMap = nm; kerbMat.normalScale.set(0.35, 0.35); }
  // (the game hands over the test area's gravel look: stones with a bumpy
  // normal map, a tile every 3.5 m)
  const gravelMat = gravelMaps
    ? new THREE.MeshStandardMaterial({ map: gravelMaps.colourMap, normalMap: gravelMaps.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 1, roughnessMap: gravelMaps.roughnessMap || null, aoMap: gravelMaps.aoMap || null, aoMapIntensity: 1 })
    : new THREE.MeshStandardMaterial({ map: gravelTexture(), roughness: 1 });
  const runoffMat = new THREE.MeshStandardMaterial({ map: runoffTexture(), roughness: 0.85 });
  const netMat = new THREE.MeshStandardMaterial({ map: netTexture(), transparent: true, alphaTest: 0.3, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, color: 0x9a9a9a });   // (dull plastic, darkened: in the sun it read light grey)
  const add = (geo, mat, receive = true) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = receive;
    scene.add(mesh);
    return mesh;
  };
  const half = (p) => p.width / 2;

  // The track itself, and its white edge lines
  add(strip(line, 0, m, (p) => -half(p), (p) => half(p), 0, 8, 8), trackMat);
  for (let i = 0; i < m; i++) {
    const p = line[i];
    for (let o = -half(p) - KERB; o <= half(p) + KERB; o += 0.5) {
      for (const ds of [-1, 0, 1]) { const k = cell(p.x + p.lx * o + p.ux * ds, p.z + p.lz * o + p.uz * ds); if (k >= 0) trackOnly[k] = 1; }
    }
  }
  // How much room there is outside point i on one side before another part
  // of the track (so run-offs and barriers never spill onto it)
  const roomOut = (i, side, max) => {
    const p = line[((i % m) + m) % m];
    for (let o = half(p) + KERB + 1.5; o <= half(p) + KERB + max + 4; o += 1) {
      for (const ds of [-1.5, 0, 1.5]) {
        const k = cell(p.x + p.lx * side * o + p.ux * ds, p.z + p.lz * side * o + p.uz * ds);
        if (k >= 0 && trackOnly[k]) return Math.max(0, o - (half(p) + KERB) - 9);   // keep barriers well clear of it
      }
    }
    return max;
  };
  add(strip(line, 0, m, (p) => half(p) - 0.45, (p) => half(p) - 0.2, 0.001), lineMat);
  add(strip(line, 0, m, (p) => -half(p) + 0.2, (p) => -half(p) + 0.45, 0.001), lineMat);
  paintBand(0, m, (p) => -half(p), (p) => half(p), 1);

  // Start/finish line, and the grid boxes behind it (two columns, staggered)
  const startI = line.reduce((best, p, i) => (Math.abs(p.z) < Math.abs(line[best].z) && Math.abs(p.x) < 30 ? i : best), 0);
  const sp = line[startI];
  const sfl = new THREE.Mesh(new THREE.PlaneGeometry(STRAIGHT_WIDTH - 1, 1.2), lineMat);
  sfl.rotation.set(-Math.PI / 2, 0, sp.heading);
  sfl.position.set(sp.x, 0.001, sp.z);
  scene.add(sfl);
  const gridBox = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.2, 0.25), lineMat, 24);
  for (let k = 0; k < 24; k++) {
    const p = line[(startI - 3 - k * 4 + m) % m];                  // every 8 m behind the line
    const side = k % 2 ? -1 : 1;
    const o = side * STRAIGHT_WIDTH / 4;
    const mm = new THREE.Matrix4().compose(
      new THREE.Vector3(p.x + p.lx * o - p.ux * (side > 0 ? 0 : 4), 0.001, p.z + p.lz * o - p.uz * (side > 0 ? 0 : 4)),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, p.heading)),
      new THREE.Vector3(1, 1, 1));
    gridBox.setMatrixAt(k, mm);
  }
  scene.add(gridBox);

  // --- Corners: kerbs both sides, sausage kerbs and bollards at the
  // tightest apexes, grass mesh inside, run-off outside, then barriers ---
  const sausages = [], bollards = [];
  // (a circuit's measured barriers or gravel by kind, on one side, over line points a..b: the distances out)
  const measured = (kind, side, a, b) => {
    const arr = D.barriers?.[kind]?.[side > 0 ? 0 : 1]; if (!arr) return [];
    const out = [];
    for (let i = a; i <= b; i++) { const p = line[((i % m) + m) % m], v = arr[Math.round(p.s / 6)]; if (v) out.push(v / 2); }
    return out;
  };
  // WHERE GRAVEL MEETS GRASS: not a hard line. A ribbon along the edge, the grass's colour fading in over the last
  // 35 cm of the gravel and the gravel's dust over the first 70 cm of the grass, unevenly (a few grass tufts and
  // loose stones cross over too: see cleanly)
  const edgeMat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 });
  const gravelEdge = (i0, i1, edge, so, when = null) => {
    const pos = [], col = [], idx = [];
    for (let i = i0; i <= i1; i++) {
      const p = line[((i % m) + m) % m], e = edge(p), on = !when || when(p), w = on ? 0.55 + 0.45 * Math.abs(Math.sin(p.s * 0.37) * Math.sin(p.s * 0.113 + 1.3)) : 0;
      const b = pos.length / 3;
      for (const [d, c, a] of [[-0.35, [0.3, 0.33, 0.18], 0], [0, [0.44, 0.43, 0.33], 0.42 * w], [0.7, [0.56, 0.53, 0.47], 0]]) {
        const o = e + so * d; pos.push(p.x + p.lx * o, 0.0012, p.z + p.lz * o); col.push(c[0], c[1], c[2], a); }
      if (i > i0) { const a0 = b - 3; idx.push(a0, b, a0 + 1, a0 + 1, b, b + 1, a0 + 1, b + 1, a0 + 2, a0 + 2, b + 1, b + 2); }
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, edgeMat); mesh.receiveShadow = true; mesh.renderOrder = 1; mesh.material.side = THREE.DoubleSide; scene.add(mesh);
  };
  // A circuit with measured run-offs: gravel exactly where it is, point by point, as far out as it
  // goes (so a run-off that turns to grass part-way, like turn 2's, does); grass everywhere else
  if (D.barriers?.gravel) for (const side of [1, -1]) {
    // (measured from the reference: where each trap starts and ends, out from the centre, every 6 m)
    const gi = D.barriers.gravelIn[side > 0 ? 0 : 1], go = D.barriers.gravel[side > 0 ? 0 : 1], N = go.length;
    const at = (arr, p) => { const f = p.s / 6, a = Math.floor(f) % N, b = (a + 1) % N, t = f - Math.floor(f), va = arr[a], vb = arr[b];
      return (va && vb ? va + (vb - va) * t : va || vb) / 2; };
    let i0 = -1;
    for (let i = 0; i <= m; i++) {
      const p = line[i % m], on = i < m && !p.deck && at(go, p) > at(gi, p) + 1;
      if (on && i0 < 0) i0 = i;
      if (!on && i0 >= 0) {
        if (i - i0 > 3) {
          const inner = (p) => side * Math.max(half(p) + KERB, at(gi, p) || half(p) + KERB), outer = (p) => side * Math.max(half(p) + KERB + 1, at(go, p));
          add(strip(line, i0, i - 1, inner, outer, 0.0005, 3.5, 3.5), gravelMat);
          paintBand(i0, i - 1, inner, outer, 3);
          // (where it meets grass, a soft edge: its outer edge always, its inner one where grass runs between it and the kerb)
          gravelEdge(i0, i - 1, outer, side);
          gravelEdge(i0, i - 1, inner, -side, (p) => Math.abs(inner(p)) > half(p) + KERB + 0.3);
        }
        i0 = -1;
      }
    }
  }
  corners.forEach((c, ci) => {
    const armcoRuns = [], tyreRuns = [];
    const inside = c.side;                                     // + = left
    // kerbs: from the track edge out, on both sides (only at a real corner, not a long sweep or a straight)
    if (c.radius < 250) for (const side of [1, -1]) {
      // (RAISED, as real kerbs are: flush with the track at its edge, sloping up over the first 20 cm to a flat top
      // 3.5 cm high, a short drop at the back edge into the grass)
      add(strip(line, c.a, c.b, (p) => side * half(p), (p) => side * (half(p) + KERB + 0.06), 0.001, 4, KERB + 0.06,
        [[0, 0], [0.04, 0.012], [0.15, 0.03], [0.5, 0.035], [0.955, 0.035], [1, 0]]), kerbMat);
      paintBand(c.a, c.b, (p) => side * half(p), (p) => side * (half(p) + KERB), 2);
    }
    // grass-protection mesh on the inside, beyond the kerb
    // (only where it's grass under it: not on gravel, a service road or another part of the track)
    { const onGrass = (i) => { const p = line[((i % m) + m) % m]; let ok = true;
        for (const o of [0.5, 1.5, 2.5]) { const off = inside * (half(p) + KERB + o), k = cell(p.x + p.lx * off, p.z + p.lz * off); if (k < 0 || grid[k] === 1 || grid[k] === 3 || trackOnly[k]) ok = false; }
        return ok; };
      let i0 = null;
      for (let i = c.a + 2; i <= c.b - 1; i++) {
        const on = i <= c.b - 2 && onGrass(i);
        if (on && i0 === null) i0 = i;
        if (!on && i0 !== null) { if (i - 1 - i0 >= 3) add(strip(line, i0, i - 1, (p) => inside * (half(p) + KERB), (p) => inside * (half(p) + KERB + 3), 0.002, 1.5, 1.5), netMat, false); i0 = null; }
      } }
    // run-off outside: gravel at the tight corners (every other one), painted tarmac at the rest
    let wide = Math.min(26, Math.max(12, 3000 / c.radius));
    let gravel = c.radius < 140 && ci % 2 === 0;
    // (a circuit with its own measured run-offs: gravel where it really has gravel, as wide as it is)
    if (D.barriers) {
      const g = measured('gravel', -inside, c.a, c.b);
      gravel = g.length > 2; if (gravel) wide = Math.max(6, Math.min(40, Math.max(...g) - 6));
    }
    // the room at each point, smoothed so the edge doesn't zig-zag
    const room = new Map();
    for (let i = c.a - 6; i <= c.b + 6; i++) room.set(((i % m) + m) % m, roomOut(i, -inside, wide));
    const roomAt = (p) => {
      const i = line.indexOf(p);
      let r = wide;
      for (let k = -4; k <= 4; k++) r = Math.min(r, room.get(((i + k) % m + m) % m) ?? wide);
      return r;
    };
    const o0 = (p) => -inside * (half(p) + KERB), o1 = (p) => -inside * (half(p) + KERB + Math.max(0.5, roomAt(p)));
    if (!D.barriers) {
      add(strip(line, c.a, c.b, o0, o1, 0.0005, gravel ? 3.5 : 4, gravel ? 3.5 : wide), gravel ? gravelMat : runoffMat);
      paintBand(c.a, c.b, o0, o1, gravel ? 3 : 1);
    }
    // barriers at the back of the run-off: Armco, with a tyre wall in front at the big stops
    // (only where there's proper room: none where another part of the track is close)
    const back = (p) => -inside * (half(p) + KERB + roomAt(p) + 3);
    const run = [];
    for (let i = c.a - 4; i <= c.b + 4; i += 4) {
      const p = line[((i % m) + m) % m];
      run.push(roomAt(p) >= 6 ? [p.x + p.lx * back(p), p.z + p.lz * back(p)] : null);
    }
    if (!D.barriers) for (let k = 0; k < run.length - 1; k++) if (run[k] && run[k + 1]) armcoRuns.push([run[k][0], run[k][1], run[k + 1][0], run[k + 1][1]]);
    if (c.radius < 70 && !D.barriers) {
      const front = (p) => -inside * (half(p) + KERB + roomAt(p) + 1.6);
      const tr = [];
      for (let i = c.apex - 10; i <= c.apex + 22; i += 4) {
        const p = line[((i % m) + m) % m];
        tr.push(roomAt(p) >= 6 ? [p.x + p.lx * front(p), p.z + p.lz * front(p)] : null);
      }
      // (tyre walls are laid with their back row on the barrier side)
      for (let k = 0; k < tr.length - 1; k++) if (tr[k] && tr[k + 1]) tyreRuns.push(inside > 0 ? [tr[k + 1][0], tr[k + 1][1], tr[k][0], tr[k][1]] : [tr[k][0], tr[k][1], tr[k + 1][0], tr[k + 1][1]]);
    }
    // bollards at the tightest apexes (no sausage kerbs)
    if (c.radius < 90) {
      for (let i = c.apex - 5; i <= c.apex + 5; i++) {
        const p = line[((i % m) + m) % m];
        // (no sausage kerbs, on any circuit: the user's call)
        void p;
      }
      for (let i = c.apex - 6; i <= c.apex + 6; i += 2) {
        const p = line[((i % m) + m) % m];
        const o = inside * (half(p) + KERB + 4.5);
        void o;                                  // (no bollards at any corner: the user's call)
      }
    }
    // (each corner's barriers are their own model, so denting one is quick)
    if (armcoRuns.length) echoes.push(...buildArmco(scene, armcoRuns, { back: -inside }));
    // (the fast corners get TecPro, the slower ones tyre walls)
    if (tyreRuns.length) echoes.push(...(c.radius >= 70 ? buildTecPro(scene, tyreRuns) : buildTyreWalls(scene, tyreRuns, { belt: c.radius < 45 })));   // (red-and-white panels only at the tightest stops)
  });

  // A CIRCUIT'S OWN BARRIERS, where they really are (D.barriers: measured every 6 m along the lap,
  // how far out from the centre each kind is, left and right): Armco, concrete walls, tyre walls,
  // catch fences, each laid in runs along the track at its measured distance (none on a bridge)
  if (D.barriers) {
    const sOf = [], Lap = line[m - 1].s;
    const atS = (sv) => { let lo = 0, hi = m - 1; while (lo < hi) { const md = (lo + hi) >> 1; if (line[md].s < sv) lo = md + 1; else hi = md; } return line[lo]; };
    const runsOf = (kind, side) => {
      const arr = D.barriers[kind][side > 0 ? 0 : 1], out = [];
      let prev = null;
      for (let j = 0; j < arr.length; j++) {
        const o = arr[j] / 2, sv = j * 6;
        if (sv > Lap) break;
        const p = atS(sv);
        if (!o || p.deck) { prev = null; continue; }
        const pt = [p.x + p.lx * side * o, p.z + p.lz * side * o, o];
        // (none across the pit lane, its way in or its way out: the pit wall is the barrier there)
        if (D.pit && pt[0] > 6.5 && pt[0] < D.pit.x1 + 2 && pt[1] > D.pit.z0 - 62 && pt[1] < D.pit.z1 + 74) { prev = null; continue; }
        if (prev && Math.abs(prev[2] - o) < 3) out.push([prev[0], prev[1], pt[0], pt[1]]);
        prev = pt;
      }
      return out;
    };
    void sOf;
    for (const side of [1, -1]) {
      const ar = runsOf('armco', side); if (ar.length) echoes.push(...buildArmco(scene, ar, { back: side }));
      const cw = runsOf('concrete', side); if (cw.length) echoes.push(...buildConcreteWalls(scene, cw));
      const ty = runsOf('tyres', side).map((r) => (side < 0 ? [r[2], r[3], r[0], r[1]] : r));
      // (red-and-white panels on some of them: the walls at the tighter corners, not everywhere)
      const tight = (x, z) => corners.some((c) => c.radius < 70 && Math.hypot(line[c.apex].x - x, line[c.apex].z - z) < 90);
      const withBelt = ty.filter((r) => tight(r[0], r[1])), plain = ty.filter((r) => !tight(r[0], r[1]));
      if (withBelt.length) echoes.push(...buildTyreWalls(scene, withBelt, { belt: true }));
      if (plain.length) echoes.push(...buildTecPro(scene, plain));   // (away from the tight stops: TecPro, as at the fast corners now)
      const fe = runsOf('fence', side).map((r) => [...r, side > 0 ? -1 : 1]);   // (the top bends in, over the track) if (fe.length) echoes.push(...buildFences(scene, fe));
    }
  }

  // Sausage kerbs: low yellow humps with black stripes
  const sausageGeo = new THREE.CylinderGeometry(0.22, 0.22, 1.8, 14, 1, false, 0, Math.PI);
  sausageGeo.rotateZ(Math.PI / 2);
  sausageGeo.rotateY(Math.PI / 2);
  const sausageTex = canvasTexture(64, 16, (g, w, h) => {
    g.fillStyle = '#f1c40f'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b1b1b'; g.fillRect(w * 0.42, 0, w * 0.16, h);
  });
  const sausageMesh = new THREE.InstancedMesh(sausageGeo, new THREE.MeshStandardMaterial({ map: sausageTex, roughness: 0.55 }), Math.max(1, sausages.length));
  sausages.forEach((s, i) => sausageMesh.setMatrixAt(i, new THREE.Matrix4().compose(
    new THREE.Vector3(s.x, 0, s.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.heading), new THREE.Vector3(1, 1, 1))));
  sausageMesh.count = sausages.length;
  sausageMesh.castShadow = sausageMesh.receiveShadow = true;
  scene.add(sausageMesh);

  // Bollards: orange posts with a white band. Knock one and it falls over.
  const bollardGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.9, 10);
  bollardGeo.translate(0, 0.45, 0);
  const bollardTex = canvasTexture(16, 64, (g, w, h) => {
    g.fillStyle = '#ff6a13'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f4f4f2'; g.fillRect(0, h * 0.15, w, h * 0.15);
  });
  const bollardMesh = new THREE.InstancedMesh(bollardGeo, new THREE.MeshStandardMaterial({ map: bollardTex, roughness: 0.5 }), Math.max(1, bollards.length));
  const bq = new THREE.Quaternion(), bp = new THREE.Vector3(), bs = new THREE.Vector3(1, 1, 1), bm = new THREE.Matrix4();
  bollards.forEach((b, i) => {
    bollardMesh.setMatrixAt(i, bm.compose(bp.set(b.x, 0, b.z), bq.identity(), bs));
    b.collider = addCollider(b.x - 0.1, b.x + 0.1, b.z - 0.1, b.z + 0.1, 'bollard', {
      hit: (point, normal) => {
        // tips over, away from the car, and no longer blocks anything
        const axis = new THREE.Vector3(normal.z, 0, -normal.x).normalize();
        bollardMesh.setMatrixAt(i, bm.compose(bp.set(b.x - normal.x * 0.3, groundAt(b.x, b.z) + 0.1, b.z - normal.z * 0.3), bq.setFromAxisAngle(axis, -Math.PI / 2 * 0.95), bs));
        bollardMesh.instanceMatrix.needsUpdate = true;
        b.collider.minX = b.collider.maxX = b.collider.minZ = b.collider.maxZ = 1e6;
        return { absorb: 0.9 };
      },
    });
  });
  bollardMesh.count = bollards.length;
  bollardMesh.castShadow = true;
  scene.add(bollardMesh);

  // --- The pit lane: alongside the start straight on the right (+x),
  // behind the pit wall, with the garages behind it ---
  const PIT = D.pit;
  // (in 2 m squares, finer than the ground's own, so it follows every rise
  // and dip of it and the grass never pokes through)
  const pitGeo = new THREE.PlaneGeometry(PIT.x1 - PIT.x0, PIT.z1 - PIT.z0, 6, Math.ceil((PIT.z1 - PIT.z0) / 2));
  pitGeo.rotateX(-Math.PI / 2);
  // (its texture laid by the metre, as the track's and the pit entry's are: with the plane's own 0-1 it was the whole
  // 390 m lane stretched over two tiles, streaked and blurred, not looking like the same tarmac at all)
  { const P = pitGeo.attributes.position, U = pitGeo.attributes.uv, cx = (PIT.x0 + PIT.x1) / 2, cz = (PIT.z0 + PIT.z1) / 2;
    for (let i = 0; i < P.count; i++) U.setXY(i, (P.getX(i) + cx) / 8, (P.getZ(i) + cz) / 8); U.needsUpdate = true; }
  const pit = add(pitGeo, trackMat);
  pit.position.set((PIT.x0 + PIT.x1) / 2, 0, (PIT.z0 + PIT.z1) / 2);
  for (let x = PIT.x0; x <= PIT.x1; x += 0.5) for (let z = PIT.z0; z <= PIT.z1; z += 0.5) paint(x, z, 1);
  // pit entry (from the last corner) and exit (towards turn 1): wedges of tarmac
  const wedge = (pts) => {
    // (a four-sided piece, made as a grid of ~2 m squares so it bends over
    // the ground: as one flat piece only its corners followed the slope,
    // and the grass showed through the middle of it)
    const [a, b, c, d] = pts;
    const len = Math.max(Math.hypot(d[0] - a[0], d[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]));
    const wid = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - d[0], c[1] - d[1]));
    const nu = Math.max(1, Math.ceil(wid / 2)), nv = Math.max(1, Math.ceil(len / 2));
    const pos = [], uvs = [], idx = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      const x = (a[0] + (b[0] - a[0]) * u) * (1 - v) + (d[0] + (c[0] - d[0]) * u) * v;
      const z = (a[1] + (b[1] - a[1]) * u) * (1 - v) + (d[1] + (c[1] - d[1]) * u) * v;
      pos.push(x, -0.003, z); uvs.push(x / 8, z / 8);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = j * (nu + 1) + i;
      idx.push(k, k + nu + 1, k + 1, k + 1, k + nu + 1, k + nu + 2);
    }
    // (facing up, whichever way round the corners were given)
    const e1 = [pos[3] - pos[0], pos[5] - pos[2]], e2 = [pos[(nu + 1) * 3] - pos[0], pos[(nu + 1) * 3 + 2] - pos[2]];
    if (e2[1] * e1[0] - e2[0] * e1[1] < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    add(g, wedgeMat);
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) {
      for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.5) {
        // inside the polygon?
        let inPoly = false;
        for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
          if ((pts[a][1] > z) !== (pts[b][1] > z) && x < ((pts[b][0] - pts[a][0]) * (z - pts[a][1])) / (pts[b][1] - pts[a][1]) + pts[a][0]) inPoly = !inPoly;
        }
        if (inPoly) paint(x, z, 1);
      }
    }
  };
  wedge([[PIT.x0, PIT.z1], [PIT.x1, PIT.z1], [10, PIT.z1 + 70], [8, PIT.z1 + 70]]);
  // (the exit runs on right into the track's edge, under it: it stopped 1-2 m short, a band of grass across the way out)
  wedge([[PIT.x0, PIT.z0], [PIT.x1, PIT.z0], [9.5, PIT.z0 - 58], [3, PIT.z0 - 58]]);
  // pit lane lines
  const pitLine = new THREE.Mesh(new THREE.PlaneGeometry(0.2, PIT.z1 - PIT.z0), lineMat);
  pitLine.rotation.x = -Math.PI / 2;
  pitLine.position.set(PIT.x0 + 4.5, 0.001, (PIT.z0 + PIT.z1) / 2);
  scene.add(pitLine);
  // Pit wall (concrete) with a catch fence behind it, then the garages
  echoes.push(...buildConcreteWalls(scene, [[12.2, PIT.z0 + 10, 12.2, PIT.z1 - 10]]));
  echoes.push(...buildFences(scene, [[12.7, PIT.z0 + 10, 12.7, PIT.z1 - 10, -1]]));
  echoes.push(...buildGarages(scene, PIT.x1, D.garages[0], D.garages[1]));

  // --- The main grandstand, across the start straight (on the left) ---
  echoes.push(...buildGrandstand(scene, D.stand[0], D.stand[1], D.stand[2]));
  // a catch fence in front of it
  echoes.push(...buildFences(scene, [[D.standFence[0], D.standFence[1], D.standFence[0], D.standFence[2], 1]]));

  // --- Puddles (on the track, in the low spots) and mud (on the grass) ---
  // Rain runs downhill: puddles collect where the track dips (lower than
  // the track either side of it), deeper dips first and biggest. On the
  // level bits a few small ones form in the odd uneven patch; none on the
  // slopes (the water just runs off).
  const puddles = [];
  const yAt = (i) => line[((i % m) + m) % m].y;
  const span = Math.round(25 / STEP);
  const dips = [];
  for (let i = 0; i < m; i++) {
    const around = (yAt(i - span) + yAt(i + span)) / 2;
    const dip = around - yAt(i);
    const lowest = yAt(i) <= yAt(i - 1) && yAt(i) <= yAt(i + 1);   // the very bottom of the dip
    if (dip > 0.02 && lowest) dips.push({ i, dip });
  }
  dips.sort((a, b) => b.dip - a.dip);
  const wanted = isMobile ? 16 : 26;
  const farEnough = (x, z, r) => puddles.every((q) => Math.hypot(q.x - x, q.z - z) > q.r + r + 6);
  for (const d of dips) {
    if (puddles.length >= Math.round(wanted * 0.75)) break;
    const p = line[d.i];
    const r = Math.min(3.8, 1.4 + d.dip * 6);
    // a dip often holds a couple of pools across the track
    for (let k = 0; k < (d.dip > 0.15 ? 2 : 1); k++) {
      const o = (Math.random() * 2 - 1) * (half(p) - 2.5);
      const x = p.x + p.lx * o, z = p.z + p.lz * o;
      if (farEnough(x, z, r)) puddles.push({ x, z, r: r * (0.8 + Math.random() * 0.3), start: Math.max(0, 0.3 - d.dip) * Math.random() });
    }
  }
  for (let tries = 0; puddles.length < wanted && tries < 400; tries++) {
    const i = Math.floor(Math.random() * m), p = line[i];
    const grade = Math.abs(yAt(i + 3) - yAt(i - 3)) / (6 * STEP);
    if (grade > 0.01) continue;                                  // on a slope: it drains away
    const o = (Math.random() * 2 - 1) * (half(p) - 2.5);
    const x = p.x + p.lx * o, z = p.z + p.lz * o, r = 1 + Math.random() * 1.2;
    if (farEnough(x, z, r)) puddles.push({ x, z, r, start: 0.25 + Math.random() * 0.35 });   // (small, and they fill later)
  }
  // Mud: in the low, flat-bottomed bits of the grass beside the track
  const mud = [];
  for (let k = 0; k < 200 && mud.length < 12; k++) {
    const p = line[Math.floor(Math.random() * m)];
    const side = Math.random() < 0.5 ? 1 : -1;
    const o = side * (half(p) + 10 + Math.random() * 22);
    const x = p.x + p.lx * o, z = p.z + p.lz * o;
    if (surface(x, z) !== 'grass') continue;
    const here = terrain.heightAt(x, z);
    let around = 0;
    for (let a = 0; a < 6; a++) around += terrain.heightAt(x + Math.cos(a) * 8, z + Math.sin(a) * 8);
    if (around / 6 - here < 0.03) continue;                     // not a hollow
    mud.push({ x, z, r: 1.4 + Math.random() * 1.6, start: Math.random() * 0.4 });
  }

  // Is this spot cleanly gravel, or cleanly grass? (well inside it, going by
  // the real edges of the gravel traps and run-offs, not just the 1 m map)
  const nearB = 16, nearBuckets = new Map();
  line.forEach((p, i) => {
    const key = Math.floor(p.x / nearB) * 100003 + Math.floor(p.z / nearB);
    if (!nearBuckets.has(key)) nearBuckets.set(key, []);
    nearBuckets.get(key).push(i);
  });
  const nearest = (x, z, reach) => {
    let best = -1, bd = reach * reach;
    const bx = Math.floor(x / nearB), bz = Math.floor(z / nearB), r = Math.ceil(reach / nearB);
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      for (const i of nearBuckets.get((bx + dx) * 100003 + (bz + dz)) || []) {
        const p = line[i], d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
        if (d < bd) { bd = d; best = i; }
      }
    }
    return best;
  };
  function cleanly(want, x, z) {
    const here = surface(x, z);
    const i = nearest(x, z, 45);
    if (i < 0) return here === want && want === 'grass';       // far from the track: all grass
    const p = line[i], cv = cover[i];
    const o = (x - p.x) * p.lx + (z - p.z) * p.lz;            // how far out from the middle of the track
    // (a little of each crosses the line where gravel meets grass: some loose stones out on the grass, thinning over
    // 60 cm; some tufts in on the gravel's edge, over 35 cm)
    const hash = (Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1, rnd = hash < 0 ? hash + 1 : hash;
    if (want === 'gravel') {
      if (!cv.gravel) return false;
      if (o > cv.gLo + 0.12 && o < cv.gHi - 0.12) return here === want;
      const out = o <= cv.gLo + 0.12 ? cv.gLo + 0.12 - o : o - (cv.gHi - 0.12);
      if (out > 0.72) return false;
      for (const [a, b] of cv.bands) if (!(Math.abs(a - cv.gLo) < 0.01 && Math.abs(b - cv.gHi) < 0.01) && o > a - 0.05 && o < b + 0.05) return false;   // (never on the track or a kerb)
      return rnd < 0.45 * (1 - out / 0.72);
    }
    // grass: clear of each thing laid beside the track (the track, kerbs, run-offs, gravel), by a
    // hand's width, by 70 cm beside a kerb (so tufts never poke up through it); and it grows in a
    // gap between two of them (it used to count everything from the track out to the furthest
    // run-off as covered, leaving bare strips)
    for (const [a, b, kerb] of cv.bands) { const mg = kerb ? 0.7 : 0.12; if (o > a - mg && o < b + mg) {
      const isGravel = cv.gravel && Math.abs(a - cv.gLo) < 0.01 && Math.abs(b - cv.gHi) < 0.01, inby = Math.min(o - a, b - o);
      if (isGravel && inby < 0.35 && rnd < 0.4 * (1 - Math.max(0, inby) / 0.35)) continue;
      return false; } }
    if (here === 'grass') return true;
    // (the 1 m surface map rounds a strip along the track's edge into the track: there, the
    // exact edge worked out above is trusted instead)
    return (here === 'tarmac' || here === 'kerb' || here === 'gravel') && cv.bands.some(([a, b]) => o > a - 1.2 && o < b + 1.2);
  }

  // How far (x, z) is past the edge of everything laid beside the track (tarmac, kerbs, run-offs);
  // negative on it, 99 well away from the track
  function edgeDist(x, z) {
    let i = nearest(x, z, 45);
    if (i < 0) i = nearest(x, z, 85);                         // (further out: a wider, slower search, only when needed)
    if (i < 0) return 99;
    const p = line[i], cv = cover[i], o = (x - p.x) * p.lx + (z - p.z) * p.lz;
    let d = Infinity;
    for (const [a, b] of cv.bands) { if (o >= a && o <= b) return -1; d = Math.min(d, o < a ? a - o : o - b); }
    return d === Infinity ? 99 : d;
  }

  function surface(x, z) {
    const gx = Math.floor(x - minX), gz = Math.floor(z - minZ);
    if (gx < 0 || gz < 0 || gx >= GW || gz >= GH) return 'grass';
    const t = grid[gz * GW + gx];
    return t === 1 ? 'tarmac' : t === 2 ? 'kerb' : t === 3 ? 'gravel' : 'grass';
  }

  // Where the car starts: on the start straight, 30 m behind the line, facing down it
  const startP = line[(startI + Math.round(30 / STEP) * -1 + m) % m];
  const start = { x: startP.x + startP.lx * 2.5, z: startP.z + startP.lz * 2.5, heading: startP.heading };

  // --- Trackside: marshal posts and flags, watchtowers, the start gantry,
  // TV cameras, distance boards, advertising (trackside.js) ---
  const finished = finishScenery(echoes);
  const trackside = buildTrackside(scene, { title: D.title || 'TEST TRACK', mainStand: D.stand, line, kerb: KERB, surfaceAt: surface, colliders: finished.colliders, corners, startI, heightAt: terrain.heightAt, isMobile });

  return {
    echoes: finished,
    trackside,
    surfaceAt: surface,
    cleanly,                 // cleanly('grass' | 'gravel', x, z): well inside that surface, nowhere near the other
    edgeDist,                // how far past the edge of the track and its run-offs (for the long grass)
    nearestLine: (x, z) => { let i = nearest(x, z, 45); if (i < 0) i = nearest(x, z, 85); return i < 0 ? null : line[i]; },   // (the nearest point of the centre line, within 85 m)
    start,
    puddles,
    mud,
    grassTexture: grassTexture(),
    view: { fogNear: 120, fogFar: 900, far: 1400 },
    groundY: -0.04,          // the grass sits just below the track, so they never flicker against each other
    heightAt: terrain.heightAt,   // how high the ground is at a point (the hills and dips)
    deckAt,                  // on a bridge's deck: its height there (else null)
    craneSpots: D.craneSpots || null,   // where the circuit keeps its recovery cranes (ours park there)
    terrain,
    lengthM: Math.round(line[m - 1].s),
    corners: corners.length,
    line,                    // the centre line (for testing and, later, AI drivers)
    sausages,                // the sausage kerbs' positions (the car's wheels ride up over them)
    cornerList: corners,     // each corner: { a, b (line indices), apex, side (+1 = left), radius }
  };
}

// The main grandstand: tiers of seats rising away from the track (facing
// +x, towards the start straight), under a big curved roof. Solid to the
// car, and dry underneath when it rains.
function buildGrandstand(scene, x, z0, z1, look = false) {
  const TIERS = 14, DEPTH = 1.2, RISE = 0.6, len = z1 - z0;
  const concrete = new THREE.MeshStandardMaterial({ color: 0xc9c6bf, roughness: 0.9 });
  const seatTex = canvasTexture(64, 16, (g, w, h) => {
    // rows of seats in Sepang yellow, blue and red blocks
    g.fillStyle = '#e4b51c'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let k = 0; k < w; k += 4) g.fillRect(k, 0, 1, h);
  }, Math.round(len / 2), 1);
  const seats = new THREE.MeshStandardMaterial({ map: seatTex, roughness: 0.6 });
  const group = new THREE.Group();
  for (let t = 0; t < TIERS; t++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(DEPTH, RISE * (t + 1), len), concrete);
    step.position.set(x - t * DEPTH, RISE * (t + 1) / 2, (z0 + z1) / 2);
    step.castShadow = step.receiveShadow = true;
    group.add(step);
    const row = new THREE.Mesh(new THREE.BoxGeometry(DEPTH * 0.5, 0.35, len - 0.4), seats);
    row.position.set(x - t * DEPTH - DEPTH * 0.15, RISE * (t + 1) + 0.17, (z0 + z1) / 2);
    row.castShadow = true;
    group.add(row);
  }
  // the roof: a big curved canopy on columns, like Sepang's leaf-shaped roof
  const top = RISE * TIERS + 7;
  const back = x - TIERS * DEPTH;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(x - back + 12, 0.4, len + 10),
    new THREE.MeshStandardMaterial({ color: 0xe8e9ea, roughness: 0.5, metalness: 0.3 }));
  roof.position.set((x + back) / 2 + 3, top, (z0 + z1) / 2);
  roof.rotation.z = 0.08;                                   // rising towards the track
  roof.castShadow = true;
  group.add(roof);
  for (let z = z0; z <= z1; z += 15) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, top, 10), concrete);
    col.position.set(back - 0.5, top / 2, z);
    col.castShadow = true;
    group.add(col);
  }
  // (only its shelter, solidity and echo now: the stands seen there are trackside.js's, the same blue and white
  // ones as round the circuit, in a row along the straight)
  if (look) scene.add(group);
  addCollider(back - 1, x + DEPTH / 2, z0, z1, 'building');
  addRoof(back - 4, x + 6, z0 - 5, z1 + 5, top);
  return [echoBox(back - 1, 0, z0, x + DEPTH / 2, top, z1, 0.9)];
}

// ---------------------------------------------------------------------
// THE GROUND'S SHAPE: a grid of heights (every 4 m; 6 m on phones). On and
// near the track the ground is at the track's height (level across it);
// further out it eases into smooth rolling ground, and it flattens out
// towards the edges into the open plain beyond. Everything (the track,
// the car, the trees, skid marks) uses the same heights, read off the grid
// as flat triangles, so nothing floats or sinks into the ground.
// ---------------------------------------------------------------------
function buildTerrain(line, minX, maxX, minZ, maxZ, cell) {
  const m = line.length, L = line[m - 1].s + Math.hypot(line[0].x - line[m - 1].x, line[0].z - line[m - 1].z);
  // the height along the line, eased over ~60 m so the slopes are gentle
  const rawY = line.map((p) => elevationAt(p.s, L));
  const ease = 15;
  line.forEach((p, i) => {
    let sum = 0, w = 0;
    for (let k = -ease; k <= ease; k++) { const wk = 1 - Math.abs(k) / (ease + 1); sum += rawY[(i + k + m) % m] * wk; w += wk; }
    p.y = sum / w;
  });
  // BRIDGES: where the track crosses over another part of itself (Suzuka's figure of eight),
  // the upper part is a deck: points well above another bit of track close by in plan,
  // far along the lap from it. The ground ignores the deck (it follows the road
  // underneath), and the deck's road is held up at its own height
  { const Bk = 20, bk = new Map();
    line.forEach((p, i) => { const key = Math.floor(p.x / Bk) * 100003 + Math.floor(p.z / Bk); if (!bk.has(key)) bk.set(key, []); bk.get(key).push(i); });
    const seed = new Set();
    line.forEach((p, i) => {
      const bx = Math.floor(p.x / Bk), bz = Math.floor(p.z / Bk);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const j of bk.get((bx + dx) * 100003 + (bz + dz)) || []) {
        const q = line[j], ds = Math.abs(p.s - q.s), far = Math.min(ds, L - ds) > 200;
        if (far && p.y - q.y > 4 && Math.hypot(p.x - q.x, p.z - q.z) < q.width / 2 + 9) seed.add(i);
      }
    });
    // (the core, right over the road below: the ground ignores it and follows that road; the deck
    // runs on 20 m past it each way, the ground there still pinned to the upper road, so the
    // road on and off the bridge is one smooth slope, no dip where they meet)
    for (const i of seed) { line[i].deckCore = true; for (let k = -16; k <= 16; k++) line[(i + k + m) % m].deck = true; }   // (long enough that its ends sit past the cutting for the road below)
    // (how far each deck point is from the deck's ends, eased: the road there blends from the
    // ground's height up to the deck's, so there's no step onto or off the bridge)
    line.forEach((p, i) => { if (!p.deck) return; let k = 0; while (k < 16 && line[(i + k + 1) % m].deck && line[(i - k - 1 + m) % m].deck) k++; const w = k / 16; p.deckEase = w * w * (3 - 2 * w); });
  }
  const mean = line.reduce((a, p) => a + p.y, 0) / m;
  // the open plain beyond the hills sits at the lowest point of the circuit,
  // so it's always underneath everything (never above the ground anywhere)
  const base = line.reduce((a, p) => Math.min(a, p.y), Infinity) - 0.3;
  // the line's points sorted into 20 m squares, to find the nearby ones quickly
  const B = 20, buckets = new Map();
  line.forEach((p, i) => {
    const key = Math.floor(p.x / B) * 100003 + Math.floor(p.z / B);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(i);
  });
  const margin = 160;
  const x0 = minX - margin, z0 = minZ - margin;
  const NX = Math.ceil((maxX - minX + 2 * margin) / cell) + 1, NZ = Math.ceil((maxZ - minZ + 2 * margin) / cell) + 1;
  const h = new Float32Array(NX * NZ);
  const free = new Float32Array(NX * NZ);   // how free each point is to be smoothed (0 = pinned to the track's height)
  const R = 150, sig2 = 2 * 48 * 48, reachB = Math.ceil(R / B);
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const x = x0 + i * cell, z = z0 + j * cell;
      // (bestY: the height of the nearest bit of track, blended softly with
      // any other bit of track nearly as close, so there's no step in the
      // ground halfway between two parts of the circuit)
      let best = Infinity, nearSum = 0, nearW = 0, sum = 0, wsum = 0;
      const TAU = 8;
      const bx = Math.floor(x / B), bz = Math.floor(z / B);
      for (let dx = -reachB; dx <= reachB; dx++) {
        for (let dz = -reachB; dz <= reachB; dz++) {
          const list = buckets.get((bx + dx) * 100003 + (bz + dz));
          if (!list) continue;
          for (let k = 0; k < list.length; k += 2) {        // (every other point is plenty)
            const p = line[list[k]];
            if (p.deckCore || (p.deck && (p.deckEase ?? 1) > 0.3)) continue;   // (a bridge's deck: the ground follows the road below, only the deck's very ends pin it)
            const d2 = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
            if (d2 < R * R) {
              const dd = Math.sqrt(d2);
              const wk = Math.exp(-d2 / sig2) * smooth((R - dd) / 45); sum += p.y * wk; wsum += wk;   // (fading to nothing at the edge of the search, so there's no step there)
              if (dd < best) { const shrink = Math.exp(-(best - dd) / TAU); nearSum *= shrink; nearW *= shrink; best = dd; }
              const wn = Math.exp(-(dd - best) / TAU); nearSum += p.y * wn; nearW += wn;
            }
          }
        }
      }
      const d = best;
      const bestY = nearW > 0 ? nearSum / nearW : mean;
      const away = (sum + mean * 0.004) / (wsum + 0.004);     // rolling ground (drifting to the average far out)
      const t = smooth((d - 40) / 50);                         // level with the track out to ~40 m (past the run-offs)
      let y = bestY * (1 - t) + away * t;
      // flatten out towards the edges of the grid
      const edge = Math.min(i, j, NX - 1 - i, NZ - 1 - j) * cell;
      y = base + (y - base) * smooth(edge / 140);   // (sloping gently down to the plain)
      h[j * NX + i] = y;
      free[j * NX + i] = t;
    }
  }
  // Smooth out the open ground (not near the track, not the edges), so the
  // hills roll gently with no steep banks between them
  const tmp = new Float32Array(NX * NZ);
  for (let it = 0; it < 160; it++) {
    tmp.set(h);
    for (let j = 1; j < NZ - 1; j++) {
      for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i, f = free[k];
        if (f <= 0) continue;
        const avg = (tmp[k - 1] + tmp[k + 1] + tmp[k - NX] + tmp[k + NX]) * 0.25;
        h[k] = tmp[k] + (avg - tmp[k]) * f;
      }
    }
  }
  // Height at any point: a smooth curve through the grid's points (it used to be the grid's flat
  // triangles, whose slope jumps at every edge: at speed each of those kinks kicked the car up, a
  // hop slow and a jump fast). Same hills, the same heights at the grid's points, slopes that flow.
  const hAt = (i, j) => h[Math.max(0, Math.min(NZ - 1, j)) * NX + Math.max(0, Math.min(NX - 1, i))];
  const cr = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  function heightAt(x, z) {
    const gx = (x - x0) / cell, gz = (z - z0) / cell;
    if (!(gx >= 0 && gz >= 0 && gx < NX - 1 && gz < NZ - 1)) return base;
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    const r0 = cr(hAt(i - 1, j - 1), hAt(i, j - 1), hAt(i + 1, j - 1), hAt(i + 2, j - 1), fx);
    const r1 = cr(hAt(i - 1, j), hAt(i, j), hAt(i + 1, j), hAt(i + 2, j), fx);
    const r2 = cr(hAt(i - 1, j + 1), hAt(i, j + 1), hAt(i + 1, j + 1), hAt(i + 2, j + 1), fx);
    const r3 = cr(hAt(i - 1, j + 2), hAt(i, j + 2), hAt(i + 1, j + 2), hAt(i + 2, j + 2), fx);
    return cr(r0, r1, r2, r3, fz);
  }
  // The ground's 3D shape (rendering.js draws it with the grass)
  function geometry(groundY, uvSize) {
    const pos = new Float32Array(NX * NZ * 3), uv = new Float32Array(NX * NZ * 2);
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i, x = x0 + i * cell, z = z0 + j * cell;
        // (near the track, held just under the smooth surface the road is laid on: drawn as flat triangles
        // between the grid's points, in a dip the ground ran a few cm above that curve and the grass showed up
        // through the road, as after Spoon. Each point lowered by as much as any edge from it sags under the
        // curve, twice over, as an edge's middle only moves half as far as its end)
        let low = 0;
        if (free[k] < 0.5 && i > 0 && j > 0 && i < NX - 1 && j < NZ - 1) {
          for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]) {
            const k2 = (j + dj) * NX + (i + di), lin = (h[k] + h[k2]) / 2, mid = heightAt(x + di * cell / 2, z + dj * cell / 2);
            low = Math.max(low, (lin - mid) * 2);
          }
          low = Math.min(0.2, low > 0 ? low + 0.01 : 0) * (1 - free[k] * 2);
        }
        pos[k * 3] = x; pos[k * 3 + 1] = h[k] + groundY - low; pos[k * 3 + 2] = z;
        uv[k * 2] = (x + uvSize / 2) / uvSize; uv[k * 2 + 1] = 1 - (z + uvSize / 2) / uvSize;
      }
    }
    const index = new (NX * NZ > 65535 ? Uint32Array : Uint16Array)((NX - 1) * (NZ - 1) * 6);
    let n = 0;
    for (let j = 0; j < NZ - 1; j++) {
      for (let i = 0; i < NX - 1; i++) {
        const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
        // (wound so the faces point up)
        index[n++] = a; index[n++] = c; index[n++] = b;
        index[n++] = d; index[n++] = b; index[n++] = c;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.computeVertexNormals();
    return g;
  }
  // (the road's own lumps smoothed out: each road point says how far its ground should move
  // (dy) and over how wide (r); every grid point near the road moves by the average of what the
  // points round it ask, fully at the road and fading out past its edges)
  function smoothUnderRoad(asks) {
    const sumWC = new Float32Array(NX * NZ), sumW = new Float32Array(NX * NZ), maxW = new Float32Array(NX * NZ);
    for (const { x, z, dy, r } of asks) {
      const i0 = Math.max(0, Math.floor((x - r - x0) / cell)), i1 = Math.min(NX - 1, Math.ceil((x + r - x0) / cell));
      const j0 = Math.max(0, Math.floor((z - r - z0) / cell)), j1 = Math.min(NZ - 1, Math.ceil((z + r - z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(x0 + i * cell - x, z0 + j * cell - z); if (d > r) continue;
        const u = Math.min(1, Math.max(0, (r - d) / (r * 0.45))), w = u * u * (3 - 2 * u), k = j * NX + i;
        sumWC[k] += w * dy; sumW[k] += w; if (w > maxW[k]) maxW[k] = w;
      }
    }
    for (let k = 0; k < NX * NZ; k++) if (sumW[k] > 0) h[k] += (sumWC[k] / sumW[k]) * maxW[k];
  }
  return { heightAt, geometry, mean, base, cell, nodes: NX * NZ, smoothUnderRoad };
}

function smooth(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}
