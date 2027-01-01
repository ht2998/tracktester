// =====================================================================
// HUMANS: real bodies for everyone (marshals, pit crews, medics, camera
// crews, the people in the sandbox). Each person (pits.js: Person) keeps
// its own joints and moves exactly as before: walking, diving, sitting,
// ragdolling. This dresses it in a proper skinned body that follows those
// joints, and hides the old blocky one.
//
// The bodies: "Universal Base Characters" by Quaternius (CC0), a man and a
// woman, cut down to 22 bones, with three levels of detail each (12.6k,
// 2.6k and 650 triangles: the detail bubble), clothes coloured on by body
// zone and puffed out loose from the body, eyes, brows and hair rigid with
// the head. See people/ and CREDITS.md.
// =====================================================================

import * as THREE from 'three';
import { airAt } from './wake.js';
const _air = new THREE.Vector3();

// Version stamp: goes up by one every time this file changes, so the game
// can tell if your browser loaded an old saved copy (see updates.js)
export const BUILD = 72;

const DIR = new URL('./people/', import.meta.url).href;
const DATA = {};         // the loaded files: body_m, body_f, hair_*
let ready = null;

// ------------------------------------------------------------ loading
async function bin(name) {
  const buf = await (await fetch(DIR + name + '.bin?v=14')).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const base = 4 + n, T = { float32: Float32Array, int8: Int8Array, uint8: Uint8Array, uint16: Uint16Array };
  const A = {};
  for (const [k, [off, dt, shape]] of Object.entries(head.arrays)) A[k] = new T[dt](buf, base + off, shape.reduce((a, b) => a * b, 1));
  return { ...head, A };
}
const HAIR = { m: ['short', 'buzz', 'short'], f: ['long', 'buns', 'long'] };   // (women: long hair or buns; men: short or cropped)
const HAIR_TEX = { short: 1, buzz: 1, beard: 1, buzzf: 1, long: 2, buns: 2 };
export function loadHumans() {
  if (ready) return ready;
  ready = (async () => {
    const names = ['body_m', 'body_f', 'hair_short', 'hair_buzz', 'hair_beard', 'hair_long', 'hair_buns', 'cap_m', 'cap_f', 'shoe_m', 'shoe_f'];
    const got = await Promise.all(names.map(bin));
    names.forEach((n, i) => { DATA[n] = got[i]; });
    for (const s of ['m', 'f']) prepare(s);
    await loadHelmet().catch(() => null);
    HELMET_TRIED = true;      // (nobody dressed till the helmet's in: a crewman dressed before it would have had no head)
    return true;
  })();
  return ready;
}

// THE PIT CREW'S HELMET: the drivers' full racing helmet (helmet.bin, also used in the cars), its shell,
// visor and dark trim, sized to a real helmet and put on in place of the head
let HELMET = null, HELMET_TRIED = false;
async function loadHelmet() {
  const buf = await (await fetch(new URL('./helmet.bin', import.meta.url).href)).arrayBuffer();
  const hl = new DataView(buf).getUint32(0, true), hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), base = 4 + hl, lo = hdr.lo, hi = hdr.hi;
  const G = {};
  for (const p of hdr.parts) {
    const q = new Uint16Array(buf, base + p.v, p.nv * 3), pos = new Float32Array(p.nv * 3);
    for (let i = 0; i < p.nv * 3; i++) { const a = i % 3; pos[i] = lo[a] + q[i] / 65535 * (hi[a] - lo[a]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf.slice(base + p.f, base + p.f + p.nf * 12)), 1));
    G[p.k] = g;
  }
  // (about 27 cm across, as a real one is; centred on the middle of the head it replaces)
  G.shell.computeBoundingBox(); const b = G.shell.boundingBox, c = b.getCenter(new THREE.Vector3()), k = 0.27 / (b.max.x - b.min.x);
  for (const g of Object.values(G)) { g.translate(-c.x, -c.y, -c.z).scale(k, k, k); g.computeVertexNormals(); }
  HELMET = G;
}
function helmetOn(head, S, col, k = 1) {
  if (!HELMET) return [];
  const at = new THREE.Vector3(0, 0.085, 0.012).multiplyScalar(k);   // (k: a smaller head's helmet, a size down and sat lower)
  const shell = new THREE.Mesh(HELMET.shell, new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.25, clearcoat: 1, side: THREE.DoubleSide }));
  const visor = HELMET.visor && new THREE.Mesh(HELMET.visor, new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.05, metalness: 0.7, side: THREE.DoubleSide }));
  const dark = HELMET.dark && new THREE.Mesh(HELMET.dark, new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide }));
  const out = [shell, visor, dark].filter(Boolean);
  for (const m of out) { m.position.copy(at); m.scale.setScalar(k); m.castShadow = true; head.add(m); }
  // (further off, the same helmet in far fewer triangles: a rounded shell and its visor band; then just the shell)
  if (!HELMET.lo) {
    HELMET.shell.computeBoundingBox(); const bb = HELMET.shell.boundingBox, sz = bb.getSize(new THREE.Vector3()), cc = bb.getCenter(new THREE.Vector3());
    const ball = (w, h) => new THREE.SphereGeometry(0.5, w, h).scale(sz.x, sz.y, sz.z).translate(cc.x, cc.y, cc.z);
    HELMET.lo = [ball(16, 12), new THREE.SphereGeometry(0.5, 12, 4, -0.95 + Math.PI / 2, 1.9, 1.2, 0.55).scale(sz.x * 1.02, sz.y * 1.02, sz.z * 1.02).translate(cc.x, cc.y, cc.z), ball(9, 6)];
  }
  const loS = new THREE.Mesh(HELMET.lo[0], shell.material), loV = new THREE.Mesh(HELMET.lo[1], visor ? visor.material : shell.material), farS = new THREE.Mesh(HELMET.lo[2], shell.material);
  for (const m of [loS, loV, farS]) { m.position.copy(at); m.scale.setScalar(k); m.visible = false; head.add(m); }
  loS.castShadow = true;
  return { levels: [out, [loS, loV], [farS]] };
}

// the eyes as two, each moved to turn about its own middle (so they can look about inside the head)
function splitEyes(g) {
  const P = g.attributes.position.array, I = g.index.array, out = [];
  for (const side of [1, -1]) {
    const keep = []; for (let t = 0; t < I.length; t += 3) if (Math.sign(P[I[t] * 3] || 1e-6) === side) keep.push(I[t], I[t + 1], I[t + 2]);
    const e = g.clone(); e.setIndex(keep);
    let n = 0; const c = new THREE.Vector3();
    for (const i of new Set(keep)) { c.x += P[i * 3]; c.y += P[i * 3 + 1]; c.z += P[i * 3 + 2]; n++; }
    c.divideScalar(Math.max(1, n)); e.translate(-c.x, -c.y, -c.z);
    out.push({ g: e, at: c });
  }
  return out;
}

// ------------------------------------------------------------ shared shapes and pictures
const SH = { m: null, f: null };
const TEX = {};
const tl = new THREE.TextureLoader();
function tex(name, srgb = true) {
  if (TEX[name]) return TEX[name];
  const t = tl.load(DIR + name + '?v=1'); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (TEX[name] = t);
}
function geo(A, p, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(A[p + 'pos'], 3));
  g.setAttribute('normal', new THREE.BufferAttribute(A[p + 'nor'], 3, true));
  if (uv && A[p + 'uv']) g.setAttribute('uv', new THREE.BufferAttribute(A[p + 'uv'], 2, true));
  if (A[p + 'si']) {
    g.setAttribute('skinIndex', new THREE.BufferAttribute(A[p + 'si'], 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(A[p + 'sw'], 4, true));
    g.setAttribute('aZone', new THREE.BufferAttribute(A[p + 'z'], 1));
    g.setAttribute('aPuff', new THREE.BufferAttribute(A[p + 'puff'], 1));
    if (A[p + 'soft']) g.setAttribute('aSoft', new THREE.BufferAttribute(A[p + 'soft'], 1, true));
    if (A[p + 'edge']) g.setAttribute('aEdge', new THREE.BufferAttribute(A[p + 'edge'], 1, true));
  }
  g.setIndex(new THREE.BufferAttribute(A[p + 'idx'], 1));
  g.computeBoundingSphere();
  return g;
}
// how much narrower at each height: the full 15% from the top of the pelvis down through the hips and the
// tops of the thighs, easing back to nothing at the waist above and towards the knees below
function pelvisNarrow(waistY, pelvisY, hipJointY, kneeY) {
  const top = pelvisY + 0.06, bot = hipJointY - 0.08; waistY = Math.max(waistY, top + 0.02);
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return (y) => 1 - 0.15 * (y > top ? 1 - ss(top, waistY + 0.04, y) : y < bot ? ss(kneeY + 0.12, bot, y) : 1);
}
function prepare(s) {
  const D = DATA['body_' + s], A = D.A;
  const J = D.joints.map((j) => new THREE.Vector3(j[0], j[1], j[2]));
  const idx = Object.fromEntries(D.bones.map((b, i) => [b, i]));
  // THE WOMEN'S PELVIS: about 15% narrower across the hips, the thighs to match (easing out up towards the
  // waist and down towards the knees). The hip joints come in with it, so the legs turn where they should
  const narrow = s === 'f' ? pelvisNarrow(J[idx.spine_01].y, J[idx.pelvis].y, J[idx.thigh_l].y, J[idx.calf_l].y) : null;
  if (narrow) for (const b of ['thigh_l', 'thigh_r']) J[idx[b]].x *= narrow(J[idx[b]].y);
  // THE MEN: less top-heavy (they read as all chest and shoulders over thin legs): the chest and shoulders 8%
  // narrower, the arms brought in with them and a little slimmer, the legs a touch fuller
  const ARM_IN = s === 'm' ? -0.08 * Math.abs(J[idx.upperarm_l].x) : 0;
  if (ARM_IN) for (const sd of ['l', 'r']) for (const b of ['upperarm_', 'lowerarm_', 'hand_']) J[idx[b + sd]].x += Math.sign(J[idx[b + sd]].x) * ARM_IN;
  // the arms made as long as the old figures' (0.29 m a bone), so what they hold sits in their hands
  const off = J.map((j, i) => (D.parents[i] < 0 ? j.clone() : j.clone().sub(J[D.parents[i]])));
  for (const side of ['l', 'r']) for (const b of ['lowerarm_', 'hand_']) off[idx[b + side]].setLength(0.29);
  SH[s] = {
    D, J, idx, off,
    lods: [geo(A, 'l0_', true), geo(A, 'l1_', false), geo(A, 'l2_', false)], lodH: A.lh_pos ? geo(A, 'lh_', false) : null, shirt: geo(A, 'sh_', false), pants: geo(A, 'pt_', false), tee: geo(A, 'tee_', false), singlet: geo(A, 'sg_', false), shorts: geo(A, 'sr_', false), skirtGeo: geo(A, 'sk_', false), vestGeo: geo(A, 'vs_', false),
    cap: geo(DATA['cap_' + s].A, '', false),
    // ("Shoe" by abdullahyeahyea, CC-BY 4.0: sole and upper, cut down, fitted to this foot; the right one its mirror image)
    shoes: ['sole_', 'upper_'].map((k) => { const L = geo(DATA['shoe_' + s].A, k, false), R = L.clone();
      const P = R.attributes.position.array.slice(), N = R.attributes.normal.array.slice();
      for (let i = 0; i < P.length; i += 3) { P[i] = -P[i]; N[i] = -N[i]; }
      R.setAttribute('position', new THREE.BufferAttribute(P, 3)); R.setAttribute('normal', new THREE.BufferAttribute(N, 3, true));
      const I = R.index.array.slice(); for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } R.setIndex(new THREE.BufferAttribute(I, 1));
      return [L, R]; }),
    eyes: geo(A, 'eyes_', true), eyePair: splitEyes(geo(A, 'eyes_', true)), brows: geo(A, 'brows_', false),
    inv: J.map((j) => new THREE.Matrix4().makeTranslation(-j.x, -j.y, -j.z)),
    // (where the clothes' vest sits, and the reflective bands, measured on this body)
    vest: [J[idx.pelvis].y + 0.08, J[idx.neck_01].y - 0.005], neck: J[idx.neck_01].y, vestPin: J[idx.spine_03].y + 0.1,
    headC: J[idx.Head].clone().add(new THREE.Vector3(0, 0.07, 0.02)),
    // (where cloth bunches: the elbows, knees, waist and ankles; where the badges go: the chest, the back)
    coverArm: [Math.abs(J[idx.upperarm_l].x) + (Math.abs(J[idx.lowerarm_l].x) - Math.abs(J[idx.upperarm_l].x)) * 0.45, Math.abs(J[idx.upperarm_l].x) - 0.01],
    coverLeg: J[idx.calf_l].y + 0.13, waistY: J[idx.pelvis].y + 0.05,
    hipX: (() => { const P = A.l0_pos, Z = A.l0_z, wy = J[idx.pelvis].y + 0.05; let m = 0; for (let i = 0; i < Z.length; i++) if (Z[i] === 1 && Math.abs(P[i * 3 + 1] - wy) < 0.03) m = Math.max(m, Math.abs(P[i * 3])); return m || 0.16; })() + 0.03,
    // (how thick his thighs really are, at the top and just above the knee: the trousers' legs are only ever kept
    // off the leg itself, never pushed out wider than it, so the hips meet the pelvis as they should)
    legR: (() => { const P = A.l0_pos, Z = A.l0_z, th = J[idx.thigh_l], kn = J[idx.calf_l], top = [], low = [];
      for (let i = 0; i < Z.length; i++) { if (Z[i] !== 3 || P[i * 3] < 0) continue; const y = P[i * 3 + 1], d = Math.hypot(P[i * 3] - th.x, P[i * 3 + 2] - th.z);
        if (y < th.y - 0.06 && y > th.y - 0.16) top.push(d); else if (y < kn.y + 0.16 && y > kn.y + 0.08) low.push(d); }
      const q = (a) => { a.sort((x, y) => x - y); return a.length ? a[Math.floor(a.length * 0.6)] : 0.08; };
      return [q(top), q(low)]; })(),
    creases: new THREE.Vector4(Math.abs(J[idx.lowerarm_l].x), J[idx.calf_l].y, J[idx.pelvis].y + 0.05, J[idx.foot_l].y), chestY: J[idx.spine_03].y,
  };
  for (const h of HAIR[s].concat(s === 'm' ? ['beard'] : [])) if (!SH['hair_' + h]) SH['hair_' + h] = geo(DATA['hair_' + h].A, '', true);
  if (ARM_IN) {
    const S = SH.m, done = new Set(), y0 = J[idx.spine_02].y, y1 = J[idx.spine_03].y + 0.05, shX = Math.abs(J[idx.upperarm_l].x) - ARM_IN;
    const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const armY = J[idx.upperarm_l].y, armZ = J[idx.upperarm_l].z, thX = Math.abs(J[idx.thigh_l].x), thZ = J[idx.thigh_l].z;
    for (const g of [...S.lods, S.lodH, S.shirt, S.pants, S.tee, S.singlet, S.shorts, S.vestGeo]) {
      const a = g?.attributes.position, z = g?.attributes.aZone; if (!a || !z || done.has(a.array)) continue; done.add(a.array);
      for (let i = 0; i < a.count; i++) {
        const zz = z.getX(i), x = a.getX(i), y = a.getY(i), sg = Math.sign(x) || 1;
        if (zz === 1 || zz === 0) { if (zz === 1 || y < J[idx.neck_01].y) a.setX(i, x * (1 - 0.08 * ss(y0, y1, y))); }
        else if (zz === 2 || zz === 5) {   // (the arms: in with the shoulders, and their thickness a little less)
          a.setX(i, x + sg * ARM_IN);
          if (zz === 2) { a.setY(i, armY + (y - armY) * 0.93); a.setZ(i, armZ + (a.getZ(i) - armZ) * 0.93); }
        } else if (zz === 3) { a.setX(i, sg * thX + (x - sg * thX) * 1.04); a.setZ(i, thZ + (a.getZ(i) - thZ) * 1.04); }   // (fuller legs)
      }
      a.needsUpdate = true; g.computeBoundingSphere();
    }
    S.legR = S.legR.map((r) => r * 1.04);
  }
  // (the pelvis and thighs taken in: the body and every garment the same, so the clothes still fit as they did)
  if (narrow) {
    const S = SH.f, done = new Set();
    for (const g of [...S.lods, S.lodH, S.shirt, S.pants, S.tee, S.singlet, S.shorts, S.skirtGeo, S.vestGeo]) {
      const a = g?.attributes.position; if (!a || done.has(a.array)) continue; done.add(a.array);
      for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) * narrow(a.getY(i)));
      a.needsUpdate = true; g.computeBoundingSphere();
    }
    S.hipX *= narrow(J[idx.pelvis].y + 0.05);
    S.legR[0] *= narrow(J[idx.thigh_l].y - 0.11); S.legR[1] *= narrow(J[idx.calf_l].y + 0.12);
  }
}

// ------------------------------------------------------------ the clothes: one material, coloured by body zone
// zones: 0 face and neck (skin), 1 torso, 2 arms, 3 legs, 4 feet, 5 hands
const CLOTH_VS = /* glsl */`
attribute float aZone; attribute float aPuff; attribute float aSoft; attribute float aEdge; uniform vec3 uSoft; uniform float uBreath; varying float vEdge; attribute vec3 aRest; uniform float uDyn; uniform float uPieceV; uniform float uWaistV; uniform float uCollar; uniform float uPuffK; uniform float uBellyY; uniform float uOnePiece; uniform float uTight; uniform float uNoHands; uniform vec3 uWristL; uniform vec3 uWristR;
uniform vec2 uVest; uniform float uVestOn; uniform float uHelmet; uniform vec3 uHeadC; uniform float uNeckY; uniform float uFirst; uniform float uUnder; uniform float uLayer; uniform vec2 uCover; uniform float uShoes;
varying vec3 vZa; varying vec3 vZb; varying float vRestY; varying float vRestX; varying vec3 vRestP; varying vec3 vRestN;`;
const CLOTH_FS = /* glsl */`
uniform vec3 uCol[6]; uniform vec3 uSkin; uniform vec3 uVestCol; uniform vec2 uVest; uniform float uVestOn; uniform float uBands; uniform float uHands; uniform float uTex; uniform float uLayer; uniform float uUnder; uniform vec3 uSkinTint; varying float vEdge; uniform vec2 uCover;
varying vec3 vZa; varying vec3 vZb; varying float vRestY; varying float vRestX; varying vec3 vRestP; varying vec3 vRestN;
uniform float uPiece; uniform vec4 uCrease; uniform vec4 uBendL; uniform vec4 uBendR; uniform float uSuitPat; uniform vec3 uInk; uniform vec4 uSuitY;
// THE FACE, painted on (no detail to model): shade in the eye sockets and under the brows, a little under the
// nose and chin, warm cheeks, the lips. And their mood moving it: uMood = (smile, brows up, brows knit, mouth
// open). uFace = (the eyes' height, how far apart, the face's middle front z, mouth drop). Far off (uPaintEyes)
// the eyeballs aren't drawn: the eyes are painted in as they read from a distance, dark, not white
uniform vec4 uMood; uniform vec4 uFace; uniform float uPaintEyes; uniform float uShades; uniform float uHelmet; uniform float uNeckY; uniform float uOnePiece; uniform float uCollarF;
vec3 facePaint(vec3 c, vec3 p, vec3 n) {
  if (n.z < 0.1) return c;
  float ey = uFace.x, sep = uFace.y, ax = abs(p.x), dy = p.y - ey;
  float f = smoothstep(0.1, 0.45, n.z);
  // eye sockets, and the brow's shadow over them (deeper frowning, lifted with the brows)
  float sock = 1.0 - smoothstep(0.0, 1.0, length(vec2((ax - sep * 0.5) / (sep * 0.42), (dy - 0.002) / (sep * 0.3))));
  float brow = smoothstep(sep * 0.05, sep * 0.2, dy) * (1.0 - smoothstep(sep * 0.3, sep * 0.42 + uMood.y * sep * 0.08, dy)) * step(ax, sep * 0.85) * (1.0 - step(ax, sep * 0.12));
  c *= 1.0 - f * (sock * 0.22 + brow * (0.1 + uMood.z * 0.12));
  // the eyes themselves, far off: a dark almond, narrowed by the lids (calm: a little lowered)
  if (uPaintEyes > 0.5 && uShades < 0.5) {
    float open = clamp(0.75 - uMood.w * 0.0 + uMood.y * 0.35 - uMood.x * 0.2, 0.25, 1.1);
    float e = length(vec2((ax - sep * 0.5) / (sep * 0.2), dy / (sep * 0.085 * open)));
    c = mix(c, vec3(0.09, 0.07, 0.06), f * (1.0 - smoothstep(0.7, 1.0, e)));
  }
  // nose: a soft shade under it; the chin's underside
  float nose = 1.0 - smoothstep(0.0, 1.0, length(vec2(p.x / (sep * 0.22), (dy + sep * 0.72) / (sep * 0.08))));
  c *= 1.0 - f * nose * 0.16;
  // cheeks: a little warmer (more with a smile)
  float ck = 1.0 - smoothstep(0.0, 1.0, length(vec2((ax - sep * 0.62) / (sep * 0.32), (dy + sep * 0.55) / (sep * 0.25))));
  c = mix(c, c * vec3(1.06, 0.95, 0.93), f * ck * (0.6 + uMood.x * 0.6));
  // the mouth: a line of lip, its corners up with a smile (down when unhappy), parting when it opens
  float mw = sep * (0.36 + uMood.x * 0.06 - uMood.w * 0.06), my = -uFace.w, t = clamp(p.x / mw, -1.0, 1.0);
  float lineY = my + uMood.x * sep * 0.1 * t * t - uMood.x * sep * 0.02;
  float gap = uMood.w * sep * 0.12 * (1.0 - t * t);
  float d = dy - lineY;
  float inW = step(ax, mw);
  float lip = inW * (1.0 - smoothstep(sep * 0.035, sep * 0.06, abs(d + gap * 0.5) - gap * 0.5));
  float inner = inW * step(abs(d + gap * 0.5), gap * 0.5) * step(0.001, gap);
  c = mix(c, c * vec3(0.78, 0.6, 0.58), f * lip * 0.85);
  c = mix(c, vec3(0.16, 0.06, 0.06), f * inner);
  c = mix(c, c * 0.72, f * inW * (1.0 - smoothstep(0.0, sep * 0.018, abs(d))) * (1.0 - step(0.001, gap)));   // (where the lips meet)
  return c;
}
// THE DRIVER'S SUIT: white, with black side panels rising up the body to a sharp diagonal, a double chevron
// across the chest, black stripes down the outside of the arms and legs, a black collar and cuffs (1 = black)
float suitInk(vec3 p, vec3 n, int z) {
  float k = 0.0, ax = abs(p.x), chest = uSuitY.x, neck = uSuitY.y, knee = uSuitY.z, ankle = uSuitY.w;
  if (z == 1) {
    float side = abs(n.x) - (0.42 + 0.35 * clamp((p.y - chest + 0.25) / 0.35, 0.0, 1.0));
    k = max(k, step(0.0, side));
    float v = (p.y - chest + 0.05) + ax * 0.75;                                   // (a V, pointing down at the middle)
    k = max(k, step(abs(v - 0.0), 0.018) + step(abs(v - 0.06), 0.012));
    k = max(k, step(neck - 0.045, p.y));                                          // (the collar)
  }
  if (z == 2) {
    k = max(k, step(0.62, n.y) * (1.0 - step(abs(n.y - 0.8), 0.03)));            // (along the outside of the arm, a thin white line in it)
    k = max(k, step(uCrease.x + 0.22, ax));                                       // (the cuffs)
  }
  if (z == 3) {
    float outer = step(0.6, abs(n.x)) * step(0.0, n.x * p.x);
    float cut = step(knee - 0.12 + n.z * 0.12, p.y);                              // (cut at an angle above the knee; below it a lower stripe)
    k = max(k, outer * cut + outer * (1.0 - cut) * step(0.82, abs(n.x)));
    k = max(k, step(p.y, ankle + 0.1));                                           // (the ankle cuffs)
  }
  return k;
} uniform float uChestY; uniform sampler2D uDecal; uniform float uDecalKind; uniform vec3 uAccent;
float clothK = 0.0; int zoneG = 0;
uniform sampler2D uFabric;
// the cloth's weave (a herringbone wool), laid on from three sides by the cloth's resting shape; a tile every 40 cm
float fabricK = 1.0;      // (the detail bubble: the weave full close up, fading out by 15 m)
vec2 fabricAt(vec3 p, vec3 n) {
  if (fabricK < 0.01) return vec2(0.5);
  vec3 w = abs(n); w /= (w.x + w.y + w.z + 1e-4);
  vec2 a = texture2D(uFabric, p.zy * 2.5).rg, b = texture2D(uFabric, p.xz * 2.5).rg, c = texture2D(uFabric, p.xy * 2.5).rg;
  return mix(vec2(0.5), a * w.x + b * w.y + c * w.z, fabricK);
}
// creases and bunching, as a height over the cloth (in its resting shape): rings at the inside of the elbows and
// knees, round the waist, folds piling up at the ankles over the boots, and soft long folds everywhere
float creaseH(vec3 p, int z) {
  // (how bent each joint is, on this side: elbow, knee, hip, shoulder; 0 straight, 1 fully. The creases there
  // deepen as it bends and smooth out as it straightens)
  vec4 bd = p.x > 0.0 ? uBendL : uBendR;
  float h = (sin(p.y * 35.0 + p.x * 12.0 + p.z * 9.0) * 0.25 + sin(p.x * 28.0 - p.y * 15.0) * 0.15);
  if (z == 2) { h += smoothstep(0.07, 0.0, abs(abs(p.x) - uCrease.x)) * sin(abs(p.x) * 220.0 + p.y * 30.0) * (0.25 + 1.2 * bd.x);
                h += smoothstep(0.06, 0.0, abs(abs(p.x) - uCrease.x * 0.55)) * sin(abs(p.x) * 160.0 + p.z * 40.0) * 0.8 * bd.w; }
  if (z == 1) h += smoothstep(0.08, 0.0, abs(p.y - uCrease.z + 0.04)) * sin(p.y * 210.0 + p.x * 30.0) * 0.9 * bd.z;
  if (z == 3) { h += smoothstep(0.08, 0.0, abs(p.y - uCrease.y)) * sin(p.y * 190.0 + p.x * 40.0) * (0.25 + 1.2 * bd.y);
                h += smoothstep(0.1, 0.0, abs(p.y - uCrease.z + 0.08)) * sin(p.y * 170.0 + p.z * 25.0) * 0.8 * bd.z;
                h += smoothstep(uCrease.w + 0.2, uCrease.w + 0.02, p.y) * sin(p.y * 140.0 + p.z * 30.0 + p.x * 20.0) * 0.8; }
  if (z == 1) h += smoothstep(0.06, 0.0, abs(p.y - uCrease.z)) * sin(p.y * 170.0 + p.x * 25.0) * 0.5;
  return h * 0.0035;
}`;
function bodyMaterial(s, lod, look) {
  const S = SH[s];
  // (lod 'shell': the clothes, over the near body)
  const m = new THREE.MeshStandardMaterial({ map: lod === 0 ? tex(`skin_${s}_${look.dark ? 'dark' : 'light'}.jpg`) : null, roughness: 0.8 });
  const U = m.userData.u = {
    uCol: { value: look.cols }, uSkin: { value: look.skin }, uVestCol: { value: new THREE.Color(0xd6e01a) }, uVest: { value: new THREE.Vector2(...S.vest) },
    uWristL: { value: S.J[S.idx.hand_l].clone() }, uWristR: { value: S.J[S.idx.hand_r].clone() }, uVestOn: { value: look.vest ? 1 : 0 }, uHelmet: { value: look.helmet ? 1 : 0 }, uFirst: { value: 0 }, uSuitPat: { value: look.suitPat || 0 }, uInk: { value: look.ink || new THREE.Color(0.05, 0.05, 0.055) }, uSuitY: { value: new THREE.Vector4(S.chestY, S.neck, S.creases.y, S.creases.w) }, uBendL: { value: look.bendL }, uBendR: { value: look.bendR }, uShoes: { value: 0 }, uFabric: { value: fabricTex() }, uCover: { value: look.cover || new THREE.Vector2(9, -9) }, uSoft: { value: ['vest', 'skirt', 'pants', 'shorts'].includes(lod) ? new THREE.Vector3() : look.softV }, uDyn: { value: ['vest', 'skirt', 'pants', 'shorts'].includes(lod) ? 1 : 0 }, uSkinTint: { value: look.tint }, uBreath: look.breath, uMood: { value: look.mood }, uPieceV: { value: ['shirt', 'tee', 'singlet'].includes(lod) && look.look !== 'crew' && look.look !== 'driver' ? 1 : 0 }, uWaistV: { value: S.creases.z }, uOnePiece: { value: look.look !== 'fan' ? 1 : 0 }, uCollar: { value: look.look === 'driver' ? 1 : 0 }, uNoHands: { value: 0 }, uTight: { value: look.look === 'crew' || look.look === 'driver' ? 0.014 : 0.006 }, uBellyY: { value: S.J[S.idx.spine_02].y + 0.05 }, uPuffK: { value: (look.look === 'crew' || look.look === 'driver') && lod !== 'vest' ? 0.55 : 1 }, uCollarF: { value: look.look === 'driver' ? 1 : 0 }, uFace: { value: faceOf(S) }, uPaintEyes: { value: lod === 0 || look.shades ? 0 : 1 }, uShades: { value: look.shades ? 1 : 0 }, uUnder: { value: lod === 0 ? 1 : 0 }, uLayer: { value: lod === 'vest' ? 2 : ['shirt', 'pants', 'tee', 'singlet', 'shorts', 'skirt'].includes(lod) ? 1 : 0 }, uPiece: { value: ['shirt', 'tee', 'singlet'].includes(lod) ? 1 : ['pants', 'shorts'].includes(lod) ? 2 : 0 },
    uCrease: { value: S.creases }, uChestY: { value: S.chestY }, uDecal: { value: decalTex() }, uDecalKind: { value: look.decal || 0 }, uAccent: { value: look.accent || new THREE.Color(0xffffff) }, uNeckY: { value: S.neck }, uHeadC: { value: S.headC }, uBands: { value: look.bands ? 1 : 0 }, uHands: { value: look.gloves ? 0 : 1 }, uTex: { value: lod === 0 ? 1 : 0 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + CLOTH_VS)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // (each zone as its own amount, blended across the triangle: wherever any cloth reaches, it's cloth, so skin never shows at a cuff or collar)
        vZa = vec3(float(aZone > 0.5 && aZone < 1.5), float(aZone > 1.5 && aZone < 2.5), float(aZone > 2.5 && aZone < 3.5));
        vZb = vec3(float(aZone > 3.5 && aZone < 4.5), float(aZone > 4.5), float(aZone < 0.5));
        vec3 restP = uDyn > 0.5 ? aRest : position; vRestY = restP.y; vRestX = restP.x; vRestP = restP; vRestN = normal;
        // under a helmet: the head drawn smaller, all of it inside the shell
        if (uHelmet > 0.5 && aZone < 0.5 && position.y > uNeckY + 0.01) transformed = vec3(0.0, uNeckY + 0.01, position.z * 0.3);   // (under a helmet: the helmet is his head)
        // seen from inside (first person): the head and neck folded away to the base of the neck, so the camera, where the eyes were, looks out cleanly
        if (uFirst > 0.5 && aZone < 0.5 && position.y > uNeckY - 0.04) transformed = vec3(0.0, uNeckY - 0.04, position.z * 0.3);
        // loose clothes: out from the body; the vest further out still, over the overalls
        // (a one-piece suit sits closer to the body than loose everyday clothes: it follows the body's shape more,
        // still spanning the hollows between the chest, shoulders and arms as cloth does)
        float puff = aPuff * 0.001 * uPuffK;
        // (the near body, under its clothes: everything the clothes cover drawn well inside them, so no skin ever shows through)
        // (only what's covered: a spectator's bare arms below the sleeve and legs below the shorts stay as they are)
        bool coveredV = aZone > 0.5 && aZone < 1.5 || (aZone > 1.5 && aZone < 2.5 && abs(position.x) < uCover.x) || (aZone > 2.5 && aZone < 3.5 && position.y > uCover.y);
        if (uUnder > 0.5 && coveredV) puff = -0.02;
        if (uShoes > 0.5 && aZone > 3.5 && aZone < 4.5) puff = -0.014;      // (the feet, inside their shoes)
        // (no collar: the clothes lie flat against the neck, easing out over the shoulders and chest)
        if (aZone > 0.5 && aZone < 1.5) puff *= smoothstep(uNeckY + 0.01, uNeckY - 0.13, position.y);
        // (the hi-vis vest: its own layer, worn over the overalls; far off it's just painted on)
        if (uLayer < 0.5 && uUnder < 0.5 && aZone > 0.5 && aZone < 1.5 && uVestOn > 0.5 && position.y > uVest.x && position.y < uVest.y) puff += 0.008;
        // (a shirt or tee over the trousers: from just above the waistband down, it lies over them, never into them)
        if (uPieceV > 0.5 && uPieceV < 1.5) puff += 0.016 * smoothstep(uWaistV + 0.07, uWaistV + 0.01, position.y);
        // (the driver's collar: the suit's high fireproof collar standing out round his neck, up into the helmet)
        // (one suit, top to toe: the same small room in it everywhere, so its two halves meet exactly at the waist)
        // (and drawn in closer to the body than the cut leaves it, more so for the race suits: fitted, not baggy)
        if (uOnePiece > 0.5 && uLayer > 0.5 && uLayer < 1.5) puff = 0.011 * uPuffK - uTight;
        if (uCollar > 0.5 && aZone < 0.5 && position.y > uNeckY - 0.1 && position.y < uNeckY + 0.02) puff = 0.012;
        transformed += normal * puff;
        // (the seated driver's own hands folded away into his wrists: his jointed gloves do the holding. Folded to
        // the wrist, not to the body's origin: that drew spikes from his wrists down through the car's floor)
        if (uNoHands > 0.5 && aZone > 4.5) transformed = distance(position, uWristL) < distance(position, uWristR) ? uWristL : uWristR;
        // soft tissue (and the clothes over it) lagging behind his moves and wobbling back
        // (everywhere: the flesh mostly slides along under the skin, and only a little of it moves in towards him or
        // out away from him (a quarter of what it did); the belly and thighs firmer still)
        { vec3 sd = uSoft * aSoft * ((aZone > 2.5 && aZone < 3.5) || (aZone > 0.5 && aZone < 1.5 && normal.z > 0.2 && position.y < uBellyY) ? 0.54 : 1.0);
          transformed += sd - normal * dot(sd, normal) * 0.75; }
        // breathing: the chest and belly rising and filling out
        transformed += (normal * 0.007 + vec3(0.0, 0.004, 0.0)) * uBreath * aSoft;
        vEdge = aEdge;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + CLOTH_FS)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { float handsC = uHands > 0.5 ? 0.0 : vZb.y;       // (gloves are clothing; bare hands are skin)
          int z = 0; float best = 0.001;
          if (vZa.x > best) { best = vZa.x; z = 1; } if (vZa.y > best) { best = vZa.y; z = 2; } if (vZa.z > best) { best = vZa.z; z = 3; }
          if (vZb.x > best) { best = vZb.x; z = 4; } if (handsC > best) { best = handsC; z = 5; }
          // (bare skin where a spectator's sleeves and shorts stop)
          if (uLayer < 0.5 && ((z == 2 && abs(vRestX) > uCover.x) || (z == 3 && vRestY < uCover.y))) z = 0;
          bool skin = z == 0; zoneG = z;
          if (!skin) {
            vec3 c = uCol[z];
            // the vest: over the chest and back, hi-vis, with two silver bands round it
            // (the vest layer: only its own part, cut clean at its hem, its neck and round the arms)
            if (uLayer > 1.5 && (z != 1 || vRestY < uVest.x || vRestY > uVest.y)) discard;
            bool vestHere = uLayer > 1.5 || (uLayer < 0.5 && uUnder < 0.5 && uVestOn > 0.5 && z == 1 && vRestY > uVest.x && vRestY < uVest.y);
            if (vestHere) {
              // (as the reference vest: two grey reflective bands round, two up over the shoulders, black binding)
              c = uVestCol;
              float t = (vRestY - uVest.x) / (uVest.y - uVest.x), ax = abs(vRestX);
              float hh = vRestY - uVest.x;
              bool band = abs(hh - 0.1) < 0.026 || abs(hh - 0.255) < 0.026 || (hh > 0.255 && ax > 0.06 && ax < 0.105);
              if (band) { c = vec3(0.66, 0.68, 0.7); clothK = -1.0; }
              if (vEdge > 0.55) { c = vec3(0.05); clothK = 1.0; }
            }
            if (uOnePiece > 0.5 && ((uPiece > 0.5 && uPiece < 1.5 && vRestY < uCrease.z) || (uPiece > 1.5 && vRestY >= uCrease.z))) discard;   // (one suit: the halves meet at the waist, no overlap)
            if (uSuitPat > 0.5) { float ink = suitInk(vRestP, vRestN, z); c = mix(c, uInk, ink); if (ink > 0.5) clothK = 1.0; }
            // the two pieces: the trousers' waistband, dark; the shirt's hem, a touch shaded where it hangs over them
            if (uOnePiece < 0.5 && uPiece > 1.5 && z == 1 && vRestY > uCrease.z - 0.006) { c = vec3(0.1); }   // (overalls and race suits are one piece: no waistband)
            if (uOnePiece < 0.5 && uPiece > 0.5 && uPiece < 1.5 && vRestY < uCrease.z - 0.03) c *= 0.88;
            // badges: the team's on the crew's chest and back, side stripes down their trousers; the medics' cross and lettering
            if (uDecalKind > 0.5 && uPiece > 0.5) {
              vec4 d = vec4(0.0);
              if (z == 1 && vRestN.z > 0.35) {                       // (left chest)
                vec2 q = (vec2(vRestX, vRestY) - vec2(0.085, uChestY + 0.03)) / 0.085 + 0.5;
                if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) d = texture2D(uDecal, vec2((q.x + (uDecalKind > 1.5 ? 1.0 : 0.0)) * 0.25, q.y));
              }
              if (z == 1 && vRestN.z < -0.35) {                      // (across the back)
                if (uDecalKind > 1.5) { vec2 q = (vec2(-vRestX, vRestY) - vec2(0.0, uChestY - 0.02)) / vec2(0.3, 0.075) + 0.5;
                  if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) d = texture2D(uDecal, vec2(0.5 + q.x * 0.5, q.y)); }
                else { vec2 q = (vec2(-vRestX, vRestY) - vec2(0.0, uChestY - 0.04)) / 0.2 + 0.5;
                  if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) d = texture2D(uDecal, vec2(q.x * 0.25, q.y)); }
              }
              if (uDecalKind < 1.5 && z == 3 && abs(vRestN.x) > 0.8 && vRestN.x * vRestX > 0.0) d = vec4(uAccent, 1.0);
              if (d.a > 0.01 && uDecalKind < 1.5 && d.r > 0.9 && d.g > 0.9) d.rgb = uAccent;   // (the badge in the team's accent colour)
              c = mix(c, d.rgb, d.a);
            }
            // bands round the lower legs
            if (z == 3 && uBands > 0.5 && vRestY > 0.26 && vRestY < 0.31) { c = vec3(0.82, 0.84, 0.85); clothK = -1.0; }
            // (a little unevenness in the cloth: creases, wear)
            float n = fract(sin(dot(floor(vec2(vRestX, vRestY) * 40.0), vec2(12.9898, 78.233))) * 43758.5453);
            diffuseColor.rgb = c * (0.94 + 0.08 * n);
            fabricK = smoothstep(15.0, 5.0, length(vViewPosition));
            if (uLayer > 0.5) diffuseColor.rgb *= 0.8 + 0.4 * fabricAt(vRestP, vRestN).r;     // (the weave)
            if (clothK == 0.0) clothK = 1.0;
          } else if (uTex < 0.5) diffuseColor.rgb = uSkin; else diffuseColor.rgb *= uSkinTint;
          if (skin && uHelmet < 0.5 && vRestY > uNeckY + 0.03) diffuseColor.rgb = facePaint(diffuseColor.rgb, vRestP, vRestN);
          if (skin && uCollarF > 0.5 && vRestY > uNeckY - 0.1) { diffuseColor.rgb = vec3(0.05, 0.05, 0.055); clothK = 1.0; }   // (his neck: all collar)
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uLayer > 0.5 && uLayer < 1.5 && zoneG > 0) {
          float hb = creaseH(vRestP, zoneG) + (fabricAt(vRestP, vRestN).g - 0.5) * 0.0005;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          vec3 grad = sign(det) * (dFdx(hb) * r1 + dFdy(hb) * r2);
          normal = normalize(abs(det) * normal - grad);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (clothK > 0.5) roughnessFactor = 0.88; else if (clothK < -0.5) roughnessFactor = 0.3; else roughnessFactor = 0.62;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (clothK < -0.5) totalEmissiveRadiance += vec3(0.05);`);
  };
  m.customProgramCacheKey = () => 'tt-human-' + (['shirt', 'pants', 'tee', 'singlet', 'shorts'].includes(lod) ? 'cloth' : lod);
  return m;
}

// THE BADGES (made here, no picture to load): [0-1/4] the crew's team badge, a chevron in a ring (white:
// drawn in the team's accent colour); [1/4-1/2] the medics' red cross; [1/2-1] "MEDICAL", for their backs
let _fabric = null;
function fabricTex() {
  if (_fabric) return _fabric;
  _fabric = tex('fabric.jpg?v=2', false); _fabric.wrapS = _fabric.wrapT = THREE.RepeatWrapping; _fabric.anisotropy = 8;
  return _fabric;
}
let _decal = null;
function decalTex() {
  if (_decal || typeof document === 'undefined') return _decal;
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 128);
  g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 10;
  g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(30, 50); g.lineTo(64, 84); g.lineTo(98, 50); g.lineTo(98, 70); g.lineTo(64, 104); g.lineTo(30, 70); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(40, 30); g.lineTo(64, 54); g.lineTo(88, 30); g.lineTo(88, 44); g.lineTo(64, 68); g.lineTo(40, 44); g.closePath(); g.fill();
  g.fillStyle = '#fff'; g.fillRect(136, 16, 112, 96);
  g.fillStyle = '#d41f26'; g.fillRect(176, 26, 32, 76); g.fillRect(154, 48, 76, 32);
  g.fillStyle = '#d41f26'; g.fillRect(260, 14, 248, 100);
  g.fillStyle = '#fff'; g.font = 'bold 64px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('MEDICAL', 384, 68);
  _decal = new THREE.CanvasTexture(c); _decal.colorSpace = THREE.SRGBColorSpace; _decal.flipY = false;
  // (flipped: the picture's top at the top of the badge)
  const flip = document.createElement('canvas'); flip.width = 512; flip.height = 128; const f = flip.getContext('2d'); f.translate(0, 128); f.scale(1, -1); f.drawImage(c, 0, 0);
  _decal.image = flip; _decal.needsUpdate = true;
  return _decal;
}

// the face's measures, from where the eyes sit: their height, how far apart, the front, how far down the mouth is
const ACC_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
function accPiece(S, skel, items) {
  // (only pieces that really have a shape: one still loading, or replaced by an empty one, is left out rather than
  // stopping the game)
  const ok = items.filter(([m]) => m?.geometry?.attributes?.position?.count > 0);
  if (ok.length < items.length) console.warn('[tt] a person had a piece with no shape:', items.filter((x) => !ok.includes(x)).map(([m, bi]) => [m?.type, m?.material?.type, m?.userData?.col?.getHexString?.(), bi]));
  items = ok;
  let nv = 0, ni = 0;
  for (const [m] of items) { nv += m.geometry.attributes.position.count; ni += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), idx = new Uint32Array(ni);
  const v3 = new THREE.Vector3(), nm = new THREE.Matrix3(); let v = 0, i = 0;
  for (const [m, bi] of items) {
    const g = m.geometry, P = g.attributes.position.array, N = g.attributes.normal?.array, n = g.attributes.position.count, c = m.userData.col;
    m.updateMatrix(); nm.getNormalMatrix(m.matrix);
    const J = S.J[bi];
    for (let k = 0; k < n; k++) {
      v3.set(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
      if (m.userData.squash && v3.y > 0.085) v3.set(v3.x * 0.86, 0.085 + (v3.y - 0.085) * 0.72, v3.z * 0.86);   // (hair under a cap, pressed flat)
      v3.applyMatrix4(m.matrix).add(J); v3.toArray(pos, (v + k) * 3);
      if (N) { v3.set(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]).applyMatrix3(nm).normalize(); v3.toArray(nor, (v + k) * 3); }
      col[(v + k) * 3] = c.r; col[(v + k) * 3 + 1] = c.g; col[(v + k) * 3 + 2] = c.b;
      si[(v + k) * 4] = bi; sw[(v + k) * 4] = 1;
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) idx[i++] = g.index.array[k] + v; else for (let k = 0; k < n; k++) idx[i++] = v + k;
    v += n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const mesh = new THREE.SkinnedMesh(g, ACC_MAT); mesh.bind(skel, new THREE.Matrix4());
  mesh.castShadow = true; mesh.frustumCulled = false; mesh.visible = false;
  return mesh;
}
// THE DRIVER'S COLLAR: the race suit's high fireproof collar, a short black band standing round his neck up
// into the helmet (measured to each body's neck)
const _collars = new Map();
function collarMesh(S) {
  if (!_collars.has(S)) {
    const A = DATA['body_' + (S === SH.f ? 'f' : 'm')].A, P = A.l0_pos, Z = A.l0_z, J = S.J[S.idx.neck_01];
    let r = 0, cz = 0, n = 0;
    for (let i = 0; i < Z.length; i++) { if (Z[i] !== 0) continue; const y = P[i * 3 + 1]; if (Math.abs(y - (J.y - 0.02)) > 0.015) continue; cz += P[i * 3 + 2]; n++; }
    cz = n ? cz / n : J.z;
    for (let i = 0; i < Z.length; i++) { if (Z[i] !== 0) continue; const y = P[i * 3 + 1]; if (Math.abs(y - (J.y - 0.02)) > 0.015) continue; r = Math.max(r, Math.hypot(P[i * 3], P[i * 3 + 2] - cz)); }
    r = r || 0.055;
    const H = S.J[S.idx.Head], bot = -0.06, top = (H.y - J.y) + 0.06;   // (from inside the suit's neck up past the helmet's rim)
    const g = new THREE.CylinderGeometry(r + 0.03, r + 0.02, top - bot, 22, 1, true).translate(0, (top + bot) / 2, cz - J.z);
    _collars.set(S, g);
  }
  const m = new THREE.Mesh(_collars.get(S), _collarMat || (_collarMat = new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.75, side: THREE.DoubleSide })));
  m.userData.col = new THREE.Color(0x0d0d0f);
  return m;
}
let _collarMat = null;
const _faces = new Map();
function faceOf(S) {
  if (_faces.has(S)) return _faces.get(S);
  const H = S.J[S.idx.Head], [a, b] = S.eyePair.map((e) => e.at.clone().add(H)), sep = Math.abs(a.x - b.x);
  const v = new THREE.Vector4((a.y + b.y) / 2, sep, (a.z + b.z) / 2, sep * 1.12);
  _faces.set(S, v); return v;
}
// ------------------------------------------------------------ dressing a person
// SKIN: the six phototypes (I very fair, burns easily; VI deeply pigmented): which picture, a tint over it
// (near), and a flat colour (far)
const PHOTO = [
  { tex: 'light', tint: [1.75, 1.62, 1.55], flat: 0xf6e0cf },     // (the 'light' picture is itself a tan, and the lighting darkens it: the fair types lifted well above it)
  { tex: 'light', tint: [1.52, 1.4, 1.3], flat: 0xeccbb0 },
  { tex: 'light', tint: [1.28, 1.17, 1.05], flat: 0xd9ad87 },
  { tex: 'dark', tint: [1.6, 1.45, 1.3], flat: 0xb07e58 },
  { tex: 'dark', tint: [1.2, 1.12, 1.05], flat: 0x87583a },
  { tex: 'dark', tint: [0.85, 0.8, 0.78], flat: 0x55362a },
];
// who turns up where: the local mix at each circuit; the test area anyone at all
const REGION = {
  my: { photo: [0, 0.05, 0.27, 0.43, 0.22, 0.03], hair: [[0x141010, 0.8], [0x2d1f16, 0.2]] },             // (Sepang: Malaysian)
  jp: { photo: [0.02, 0.28, 0.52, 0.18, 0, 0], hair: [[0x141010, 0.72], [0x2d1f16, 0.22], [0x6a6560, 0.06]] },   // (Suzuka: Japanese)
  any: { photo: [1, 1, 1, 1, 1, 1], hair: null },
};
let region = REGION.any;
let DRIVER_SEX = 'm';
const SEATED = new Set();
let COCKPIT_VIEW = false;
export function setCockpitView(on) { COCKPIT_VIEW = !!on; }   // (looking out from the driver's seat: his collar not drawn round the view)
export function driverSex() { return DRIVER_SEX; }
export function setDriverSex(s) {
  const was = DRIVER_SEX; DRIVER_SEX = s === 'f' ? 'f' : 'm';
  if (was !== DRIVER_SEX) for (const d of SEATED) d.rebuild();     // (the one in his seat too: made again as the other)
}
export function setRegion(r) { region = REGION[r] || REGION.any; region = { ...region, photo: [1, 1, 1, 1, 1, 1] }; }   // (each of the six equally likely, everywhere; hair still by region)
const HAIRCOL = [0x1b1410, 0x2d1f16, 0x4a3222, 0x7a5a3a, 0xb8955f, 0x8a8680, 0x8a3b1c];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const FAN_TOPS = [0xd8312a, 0x2a62c9, 0xf2c12e, 0x2b9a52, 0xf4f4f0, 0x15171a, 0xff7a12, 0x7c1f8f, 0x9bc4e8, 0xe68fb0, 0x6b6f2a, 0x9a9da3];
const FAN_BOTTOMS = [0x2f4d78, 0x3b5f8f, 0x1c1d20, 0xc6b48a, 0x55606a, 0x7a6a52, 0xe8e4da];
const FAN_SKIRTS = [0x1c1d20, 0x2f4d78, 0xd8312a, 0xf4f4f0, 0xe68fb0, 0x6b6f2a, 0xc6b48a];
const weighted = (w) => { let t = Math.random() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) { t -= w[i]; if (t <= 0) return i; } return w.length - 1; };
// HAIR: black, brown or blonde; blonde only with the two fairest skins (types I and II)
const HAIR_BLACK = 0x161210, HAIR_BROWNS = [0x2d1f16, 0x4a3222, 0x6b4a30], HAIR_BLONDES = [0xa8844f, 0xc4a466, 0xd8be82];
function hairColour(photo) {
  const r = Math.random();
  if (photo <= 1) return r < 0.25 ? HAIR_BLACK : r < 0.6 ? pick(HAIR_BROWNS) : pick(HAIR_BLONDES);
  return r < 0.55 ? HAIR_BLACK : pick(HAIR_BROWNS);
}
const _q = new THREE.Quaternion(), _qa = new THREE.Quaternion();
// (a T-posed arm, turned to hang: 10 degrees short of straight down, so the sleeve clears the side of the overalls)
const QL = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2 + 0.17);
const QR = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2 - 0.17);

// what they wear, from the old figure's materials and look
// THE TEAM'S SUIT for the driver (null: the plain white one): { suit, ink, trim }
let DRIVER_COLS = null;
export function setDriverColours(c) { DRIVER_COLS = c; }
function outfit(p, mats) {
  const look = mats.look || 'crew';
  const suit = (mats.suits?.[0]?.color || new THREE.Color(0x444444)).clone();
  const boot = (mats.boot?.color || new THREE.Color(0x18191b)).clone();
  const glove = (mats.glove?.color || new THREE.Color(0x222222)).clone();
  const photo = weighted(region.photo), P = PHOTO[photo];
  const dark = P.tex === 'dark', skin = new THREE.Color(P.flat);
  const o = { mood: new THREE.Vector4(0.15, 0, 0, 0), moodT: new THREE.Vector4(), calm: 0.1 + Math.random() * 0.2, smileAt: 3 + Math.random() * 10, bendL: new THREE.Vector4(), bendR: new THREE.Vector4(), breath: { value: 0 }, breathPh: Math.random() * 6.28, blinkAt: 1 + Math.random() * 4, softV: new THREE.Vector3(), tint: new THREE.Vector3(...P.tint), photo, look, dark, skin, vest: look === 'marshal', bands: look === 'marshal' || look === 'medic', gloves: look === 'crew' || look === 'driver',
    helmet: look === 'crew' || look === 'driver', cap: look === 'marshal' || look === 'camera' };     // (every marshal in a cap)
  // overalls, long sleeves and long trousers all in the suit; boots; gloves (or bare hands)
  o.cols = [skin.clone(), suit.clone(), suit.clone(), suit.clone(), boot, glove];
  if (look === 'crew') { o.decal = 1; o.accent = new THREE.Color(0xf2f2ee); }   // (team badge; one-piece overalls, all one colour)
  if (look === 'medic') { o.decal = 2; }
  // THE DRIVER: a white race suit with black graphics, black gloves and boots, a white helmet
  if (look === 'driver') { o.suitPat = 1; o.cols = [skin.clone(), new THREE.Color(0xf4f4f2), new THREE.Color(0xf4f4f2), new THREE.Color(0xf4f4f2), new THREE.Color(0x121214), new THREE.Color(0x121214)];
    o.helmetCol = new THREE.Color(0xf4f4f2);
    // (a team's own suit, when the car has one set: its colour, the graphics in its second, gloves and boots in its third)
    if (DRIVER_COLS) { const D = DRIVER_COLS; o.cols[1] = new THREE.Color(D.suit); o.cols[2] = new THREE.Color(D.suit); o.cols[3] = new THREE.Color(D.suit);
      o.ink = new THREE.Color(D.ink); o.cols[4] = new THREE.Color(D.trim); o.cols[5] = new THREE.Color(D.trim); } }
  // SPECTATORS: a short-sleeved shirt or (some men) a singlet; shorts, or (some women) a skirt; trainers; bare hands
  if (look === 'fan') {
    const sex = p.sex, top = new THREE.Color(pick(FAN_TOPS)), bottom = new THREE.Color(pick(FAN_BOTTOMS)), shoe = new THREE.Color(pick([0xf2f2f0, 0x1a1b1e, 0x3a3f48, 0xb8b2a4]));
    o.top = sex === 'm' && Math.random() < 0.3 ? 'singlet' : 'tee';
    o.bottom = sex === 'f' && Math.random() < 0.4 ? 'skirt' : 'shorts';
    o.cols = [skin.clone(), top, top.clone(), o.bottom === 'skirt' ? new THREE.Color(pick(FAN_SKIRTS)) : bottom, shoe, skin.clone()];
    o.gloves = false; o.vest = false; o.bands = false; o.helmet = false; o.cap = Math.random() < 0.2;
    const S = SH[sex];
    o.cover = new THREE.Vector2(o.top === 'singlet' ? S.coverArm[1] : S.coverArm[0], o.bottom === 'skirt' ? S.waistY + 0.03 : S.coverLeg);
  }
  if (look === 'camera') { o.cols[3] = new THREE.Color(0x2a2c30); }
  // ON THE HEAD as people really go out: a cap on about a third, sunglasses on about a quarter, ordinary
  // glasses on some (not under a helmet)
  if (look === 'fan' && !o.cap) o.cap = Math.random() < 0.15;     // (with the 20% above: about a third)
  if (!o.helmet) { const r = Math.random(); o.shades = r < (look === 'fan' || look === 'marshal' ? 0.25 : 0.1); o.specs = !o.shades && r < (look === 'fan' ? 0.37 : 0.18); }
  return o;
}

export function dress(p) {
  const mats = p.mats; if (!mats || p.body) return;
  // (the driver: the one chosen in the hidden menu)
  const s = p.sex || (p.sex = mats.look === 'driver' ? DRIVER_SEX : Math.random() < 0.38 ? 'f' : 'm');
  const S = SH[s]; if (!S) return;
  const look = outfit(p, mats);
  // the old body: out of sight (what's held, the helmet and visor stay)
  const keep = new Set();   // (all of the old figure goes, its helmet too: the real helmet replaces it)
  const old = [];
  p.root.traverse((o) => { if ((o.isMesh || o.isSkinnedMesh) && !keep.has(o.material)) { o.layers.disableAll(); old.push(o); } });
  // the skeleton: each bone at its joint, square to the world at rest
  const bones = S.D.bones.map(() => new THREE.Bone());
  bones.forEach((b, i) => { b.position.copy(S.off[i]); const par = S.D.parents[i]; if (par >= 0) bones[par].add(b); });
  const rig = new THREE.Group(); rig.add(bones[0]); p.root.add(rig);
  const skel = new THREE.Skeleton(bones, S.inv.map((m) => m.clone()));
  // (a spectator close up: half the full body's triangles, unless you become them; skin a plain colour then)
  const half = look.look === 'fan' && S.lodH;
  const meshes = S.lods.map((g, lod) => {
    const m = new THREE.SkinnedMesh(lod === 0 && half ? S.lodH : g, bodyMaterial(s, lod, look));
    if (lod === 0 && half) m.material.userData.u.uTex.value = 0;
    m.bind(skel, new THREE.Matrix4()); m.castShadow = lod < 2; m.receiveShadow = lod === 0; m.frustumCulled = false; m.visible = false;
    rig.add(m); return m;
  });
  // the clothes: their own shape, over the near body, on bones of their own that follow the body's a moment
  // late and swing a little (held within the gap round the body, so only the body pushing them moves them)
  const cloth = S.D.bones.map(() => { const b = new THREE.Bone(); rig.add(b); return b; });
  const clothSkel = new THREE.Skeleton(cloth, S.inv.map((m) => m.clone()));
  // (two pieces: the shirt, hanging over the trousers' waistband; and the trousers)
  // (the trousers, like the vest: real cloth, held at the waistband, swinging a little round the legs as they move
  // and in the wind, pushed along by the legs inside them, never into them)
  const shell = (look.look === 'fan' ? [look.top, ...(look.bottom === 'skirt' ? [] : [look.bottom])] : ['shirt', 'pants']).map((k) => {
    if (k === 'shorts') {     // (a fan's shorts: real cloth. Everyone else's trousers are part of one suit, below)
      const src = S[k], g = src.clone();
      g.setAttribute('position', g.attributes.position.clone().setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aRest', src.attributes.position);
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
      const m = new THREE.Mesh(g, bodyMaterial(s, k, look));
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.visible = false;
      m.userData = { sim: true, geo: src, pin: S.waistY - 0.005, back: 0.25, lim: 0.022, legs: true };
      (p.root.parent || p.root).add(m); return m;
    }
    const m = new THREE.SkinnedMesh(S[k], bodyMaterial(s, k, look));
    if (k === 'pants') { const u = m.material.userData.u; u.uDyn.value = 0; u.uSoft.value = look.softV; }   // (the suit's trousers: skinned like the top, not free cloth)
    m.bind(clothSkel, new THREE.Matrix4()); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.visible = false;
    rig.add(m); return m;
  });
  // the hi-vis vest, over the overalls: its own piece (the clothes' chest and back, between its hem and its neck)
  // (real cloth: hung from the shoulders, falling under its own weight, pushed about by the body; see vestCloth.
  // A skirt is the same: hung from the waist, swinging round the legs)
  let vest = null;
  const hung = look.vest ? S.vestGeo : look.bottom === 'skirt' ? S.skirtGeo : null;
  if (hung) {
    const g = hung.clone();
    g.setAttribute('position', g.attributes.position.clone().setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRest', hung.attributes.position);
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    vest = new THREE.Mesh(g, bodyMaterial(s, look.vest ? 'vest' : 'skirt', look));
    vest.userData.skirt = !look.vest; vest.userData.geo = hung;
    if (!look.vest) vest.material.side = THREE.DoubleSide;
    vest.castShadow = true; vest.frustumCulled = false; vest.visible = false;
    (p.root.parent || p.root).add(vest);
  }
  // shoes on both feet: the upper in their shoe colour, the sole
  const feet = [];
  { const soleCol = look.look === 'fan' ? (Math.random() < 0.6 ? 0xeeeeea : 0x2a2b2e) : 0x141516;
    const mats2 = [new THREE.MeshStandardMaterial({ color: soleCol, roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: look.cols[4], roughness: look.look === 'fan' ? 0.7 : 0.45 })];
    [S.idx.foot_l, S.idx.foot_r].forEach((bi, side) => S.shoes.forEach((pair, part) => {
      const m = new THREE.Mesh(pair[side], mats2[part]); m.castShadow = false; bones[bi].add(m); feet.push(m); m.userData.col = mats2[part].color; m.userData.bone = bi; })); }
  // on the head: eyes, brows, hair, a cap
  const head = bones[S.idx.Head], onHead = [];
  // (no collar: taken off again on 30 Dec, it looked odd on the neck)
  const hairCol = new THREE.Color(hairColour(look.photo));
  if (!look.helmet) {
    if (!S.eyeR) { S.eyePair[0].g.computeBoundingSphere(); S.eyeR = S.eyePair[0].g.boundingSphere.radius; }
    const em = eyeMat(look, S.eyeR);
    // (a touch smaller, set a little back into the face, so they sit in it rather than on it)
    if (!look.shades) look.eyeMeshes = S.eyePair.map(({ g, at }) => { const e = new THREE.Mesh(g, em); e.position.copy(at).add(new THREE.Vector3(0, 0, -S.eyeR * 0.12)); e.scale.setScalar(0.88); head.add(e); onHead.push(e); return e; });
    const brows = new THREE.Mesh(S.brows, browMat(hairCol.clone().multiplyScalar(0.8), look.mood, faceOf(S).y)); head.add(brows); onHead.push(brows); brows.userData.col = hairCol.clone().multiplyScalar(0.8);
    if (look.shades || look.specs) { const gl = glassesMesh(S, look.shades); head.add(gl); onHead.push(gl); gl.userData.col = look.shades ? new THREE.Color(0x0b0c0e) : new THREE.Color(0x26221f); }
  }
  const hairU = { uSway: { value: new THREE.Vector3() }, uH1: { value: new THREE.Vector3() }, uH2: { value: new THREE.Vector3() }, uH3: { value: new THREE.Vector3() } };
  if (!look.helmet) {
    const style = look.cap ? (s === 'm' ? 'buzz' : 'long') : pick(HAIR[s]);     // (the cap is shaped over these: nothing pokes through it)
    const hm = new THREE.Mesh(SH['hair_' + style], hairMat(style, hairCol, hairU, look.cap)); head.add(hm); onHead.push(hm); hm.userData.col = hairCol; hm.userData.squash = look.cap;
    if (s === 'm' && Math.random() < 0.25) { const b = new THREE.Mesh(SH.hair_beard, hairMat('beard', hairCol, hairU)); head.add(b); onHead.push(b); b.userData.col = hairCol; }
    if (look.cap) { const capCol = look.look === 'fan' ? new THREE.Color(pick([0xf2f2ee, 0x15171a, 0xd8312a, 0x2a62c9, 0x9a9da3])) : new THREE.Color(0xf2f2ee); const c = capMesh(s, capCol); head.add(c); onHead.push(c); c.userData.col = capCol; }
  }
  for (const o of onHead) { o.castShadow = false; o.layers.enableAll(); }
  // the pit crew's helmet, in place of the head, in their helmet colour
  // (shown at every distance: under it there's no head)
  // (a woman driving: her head, so her helmet, about 7% smaller)
  const helmet = look.helmet ? helmetOn(head, S, look.helmetCol || mats.helmet?.color || new THREE.Color(0xf2f2f2), look.look === 'driver' && S === SH.f ? 0.93 : 1) : null;
  // ONE PIECE for the middle distance: the shoes, hair, brows, cap and glasses all merged into one skinned shape in
  // their own colours (one thing to draw instead of a dozen). Close up the separate, finer pieces are used instead
  const acc = accPiece(S, skel, [...feet.map((m) => [m, m.userData.bone]), ...onHead.filter((m) => m.userData.col).map((m) => [m, S.idx.Head])]);
  rig.add(acc);
  const bodyObj = { half, acc, feet, helmet, s, S, bones, rig, skel, clothSkel, meshes, shell, vest, onHead, old, lod: -1, n: 0, look, cloth, hairU, vc: null,
    sw: cloth.map(() => ({ e: new THREE.Vector3(), v: new THREE.Vector3(), T: new THREE.Quaternion(), on: false })), soft: null, hair: null };
  p.body = bodyObj;
  if (look.look === 'marshal') addRadio(p);
  // EVERYONE A LITTLE DIFFERENT: height (a few per cent either way) and build (broader or slimmer); about one
  // in five spectators a teenager, smaller and slimmer
  { const teen = look.look === 'fan' && Math.random() < 0.2, r = Math.random;
    const tall = teen ? 0.86 + r() * 0.06 : 0.95 + r() * 0.1, wide = teen ? 0.91 + r() * 0.05 : 0.94 + r() * 0.13;
    p.root.scale.setScalar(tall); rig.scale.set(wide, 1, wide); p.teen = teen; }
}
// the eyes, and the lids over them: blinking every few seconds (the eye drawn in his skin's colour for a moment)
function eyeMat(look, r) {
  // (the whites toned down, so they never stare out; a lid coming down from the top: calm, a little lowered;
  // blinking, all the way; surprised, up out of the way)
  const m = new THREE.MeshStandardMaterial({ map: tex('eyes.png'), roughness: 0.35, color: new THREE.Color(0.78, 0.76, 0.74) });
  look.blink = { value: 0 }; const lid = { value: look.skin.clone().multiplyScalar(0.8) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBlink = look.blink; sh.uniforms.uLid = lid; sh.uniforms.uER = { value: r };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vEyeY; uniform float uER;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vEyeY = position.y / uER;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBlink; uniform vec3 uLid; varying float vEyeY;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float lidAt = mix(0.75, -1.05, uBlink);
        if (vEyeY > lidAt) diffuseColor.rgb = uLid * (1.0 - 0.25 * smoothstep(lidAt + 0.25, lidAt, vEyeY));
        else diffuseColor.rgb *= 0.85 + 0.15 * smoothstep(lidAt - 0.6, lidAt - 0.1, -vEyeY + 2.0 * lidAt);`);
  };
  m.customProgramCacheKey = () => 'tt-eye';
  return m;
}
// HAIR that moves: the strands further from the scalp swing more, behind the head's moves and with the wind,
// and flutter in it (long hair a lot, cropped hair hardly at all)
// THE BROWS, moved by the mood: up (surprised, interested), knit together and down at the inner ends (frowning)
function browMat(col, mood, sep) {
  const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uMood = { value: mood }; sh.uniforms.uSep = { value: sep };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uMood; uniform float uSep;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float inner = 1.0 - smoothstep(uSep * 0.15, uSep * 0.75, abs(position.x));
          transformed.y += uMood.y * uSep * 0.1 * (0.6 + 0.4 * inner) - uMood.z * uSep * 0.08 * inner;
          transformed.x *= 1.0 - uMood.z * 0.06 * inner; }`);
  };
  m.customProgramCacheKey = () => 'tt-brow';
  return m;
}
// GLASSES: two lenses, a bridge, the arms back to the ears; sunglasses dark lenses, glasses thin frames
const _glass = {};
function glassesMesh(S, shades) {
  const k = (S === SH.m ? 'm' : 'f') + (shades ? 's' : 'g');
  if (!_glass[k]) {
    const [a, b] = S.eyePair.map((e) => e.at), sep = Math.abs(a.x - b.x), r = sep * 0.36, z = Math.max(a.z, b.z) + S.eyeR * 0.9, y = (a.y + b.y) / 2;
    const parts = [];
    for (const e of [a, b]) {
      if (shades) { const l = new THREE.CylinderGeometry(r, r * 0.92, 0.003, 20).rotateX(Math.PI / 2).scale(1.12, 0.82, 1).translate(e.x, y - r * 0.05, z); parts.push(l); }
      else { const t = new THREE.TorusGeometry(r * 0.95, 0.0016, 6, 24).scale(1.1, 0.8, 1).translate(e.x, y - r * 0.05, z); parts.push(t); }
      const side = Math.sign(e.x), arm = new THREE.BoxGeometry(0.003, 0.004, sep * 1.5).translate(e.x + side * r * 1.08, y, z - sep * 0.75); parts.push(arm);
    }
    parts.push(new THREE.BoxGeometry(sep - r * 2.1, 0.003, 0.003).translate(0, y + r * 0.2, z));
    _glass[k] = mergeMany(parts);
  }
  return new THREE.Mesh(_glass[k], shades ? (_glass.ms || (_glass.ms = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.12, metalness: 0.4 })))
    : (_glass.mg || (_glass.mg = new THREE.MeshStandardMaterial({ color: 0x26221f, roughness: 0.4, metalness: 0.3 }))));
}
function mergeMany(list) {
  let nv = 0, ni = 0; const gs = list.map((g) => { g = g.index ? g : g.setIndex([...Array(g.attributes.position.count).keys()]); nv += g.attributes.position.count; ni += g.index.count; return g; });
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni); let v = 0, i = 0;
  for (const g of gs) { pos.set(g.attributes.position.array, v * 3); nor.set(g.attributes.normal.array, v * 3); for (let k = 0; k < g.index.count; k++) idx[i++] = g.index.array[k] + v; v += g.attributes.position.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
const HAIR_K = { long: 1, buns: 0.35, short: 0.28, buzz: 0.04, beard: 0.12 };
export const hairTime = { value: 0 };
function hairMat(style, col, U, capped = false) {
  const m = new THREE.MeshStandardMaterial({ map: tex(`hair${HAIR_TEX[style]}.jpg`), color: col.clone().multiplyScalar(2.2), roughness: 0.75, side: THREE.DoubleSide });
  const k = HAIR_K[style] ?? 0.2;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uSway: U.uSway, uH1: U.uH1, uH2: U.uH2, uH3: U.uH3, uT: hairTime, uK: { value: k }, uCap: { value: capped ? 1 : 0 } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uSway; uniform vec3 uH1; uniform vec3 uH2; uniform vec3 uH3; uniform float uT; uniform float uK; uniform float uCap;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // (under a cap: the hair over the top of the head pressed down flat under it)
        if (uCap > 0.5 && position.y > 0.085) transformed = vec3(0.0, 0.085, 0.0) + (transformed - vec3(0.0, 0.085, 0.0)) * vec3(0.86, 0.72, 0.86);
        float w = clamp((0.2 - position.y) / 0.35, 0.0, 1.0) + clamp(-position.z / 0.12, 0.0, 1.0) * 0.4;
        w = clamp(w, 0.0, 1.0);
        // (the hair bends along its chain: near the scalp it stays put, further down it follows each weight in turn)
        vec3 chain = w < 0.34 ? uH1 * (w / 0.34) : w < 0.67 ? mix(uH1, uH2, (w - 0.34) / 0.33) : mix(uH2, uH3, (w - 0.67) / 0.33);
        transformed += chain * uK;
        w = w * w * uK;
        transformed += vec3(sin(uT * 7.0 + position.y * 31.0), 0.0, cos(uT * 6.3 + position.x * 27.0)) * 0.006 * length(uSway) * 6.0 * w;`);
  };
  m.customProgramCacheKey = () => 'tt-hair';   // (one program: the cap's a uniform)
  return m;
}
let windX = 0, windZ = 0;
export function setHumanWind(x, z) { windX = x; windZ = z; }
const _caps = {};
function capMesh(s, col) {
  // (shaped offline over this body's head and the hair worn under it: see people/cap_*.bin)
  const k = s + col.getHexString();
  // ("Baseball Cap" by Scott VanArsdale, CC-BY 4.0: its crown, peak and button, cut down and fitted to this head)
  return new THREE.Mesh(SH[s].cap, _caps[k] || (_caps[k] = new THREE.MeshStandardMaterial({ color: col, roughness: 0.85, side: THREE.DoubleSide })));
}
function mergeTwo(a, b) {
  const g = new THREE.BufferGeometry(), pa = a.attributes.position, pb = b.attributes.position;
  const pos = new Float32Array((pa.count + pb.count) * 3), nor = new Float32Array(pos.length);
  pos.set(pa.array); pos.set(pb.array, pa.array.length); nor.set(a.attributes.normal.array); nor.set(b.attributes.normal.array, pa.array.length);
  const ia = a.index.array, ib = b.index.array, idx = new Uint16Array(ia.length + ib.length);
  idx.set(ia); for (let i = 0; i < ib.length; i++) idx[ia.length + i] = ib[i] + pa.count;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// first person (the sandbox): no head or neck to see from inside; eyes() is where the camera goes
export function firstPerson(p, on) {
  const B = p.body; if (!B) return false;
  if (B.first === on) return true;
  B.first = on;
  for (const m of [...B.meshes, ...B.shell, ...(B.vest ? [B.vest] : [])]) m.material.userData.u.uFirst.value = on ? 1 : 0;
  for (const h of B.onHead) h.layers[on ? 'disableAll' : 'enableAll']();
  // (his own helmet too: it would fill the view from inside. Everyone else's stays on)
  if (B.helmet?.levels) for (const L of B.helmet.levels) for (const m of L) m.layers[on ? 'disableAll' : 'enableAll']();
  if (on) for (const o of B.old) o.layers.disableAll();
  return true;
}
const _e = new THREE.Vector3(), _eq = new THREE.Quaternion();
export function eyes(p, out) {
  const B = p.body; if (!B) return null;
  const h = B.bones[B.S.idx.Head];
  h.updateWorldMatrix(true, false);
  return out.set(0, 0.075, 0.11).applyQuaternion(h.getWorldQuaternion(_eq)).add(h.getWorldPosition(_e));
}

// ------------------------------------------------------------ every frame: the bones from the joints, and the detail bubble
const D = Array.from({ length: 22 }, () => new THREE.Quaternion());
const _p = new THREE.Vector3(), _f = new THREE.Frustum(), _m = new THREE.Matrix4(), _s = new THREE.Sphere();
function pose(p) {
  const B = p.body, S = B.S, I = S.idx, b = B.bones;
  const Rh = _q.copy(p.hips.quaternion);
  const Rt = D[I.spine_03].copy(Rh).multiply(p.torso.quaternion);
  D[I.pelvis].copy(Rh);
  D[I.spine_01].slerpQuaternions(Rh, Rt, 0.35); D[I.spine_02].slerpQuaternions(Rh, Rt, 0.7);
  D[I.Head].copy(Rt).multiply(p.head.quaternion);
  D[I.neck_01].slerpQuaternions(Rt, D[I.Head], 0.5);
  D[I.clavicle_l].copy(Rt); D[I.clavicle_r].copy(Rt);
  for (const [sh, el, hd, ua, la, hn, A] of [['shL', 'elL', 'handL', 'upperarm_l', 'lowerarm_l', 'hand_l', QL], ['shR', 'elR', 'handR', 'upperarm_r', 'lowerarm_r', 'hand_r', QR]]) {
    const qs = _qa.copy(Rt).multiply(p[sh].quaternion);
    D[I[ua]].copy(qs).multiply(A);
    qs.multiply(p[el].quaternion); D[I[la]].copy(qs).multiply(A);
    if (p[hd]) qs.multiply(p[hd].quaternion); D[I[hn]].copy(qs).multiply(A);
  }
  for (const [th, kn, t, c, f, bl] of [['thL', 'knL', 'thigh_l', 'calf_l', 'foot_l', 'ball_l'], ['thR', 'knR', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']]) {
    D[I[t]].copy(Rh).multiply(p[th].quaternion);
    D[I[c]].copy(D[I[t]]).multiply(p[kn].quaternion);
    // THE ANKLE AND TOES: walking, the heel lands with the toes up, the foot rolls flat, and pushes off from the
    // toes as the leg goes behind (running, landing more on the front of the foot); standing or sat, flat
    { const mv = p.moving || 0, rk = p.runK || 0, ph = (p.phase || 0) + (th === 'thR' ? Math.PI : 0), sn = Math.sin(ph);
      const aRun = mv * (-(0.24 - 0.16 * rk) * Math.max(0, sn) + (0.36 + 0.1 * rk) * Math.max(0, -Math.sin(ph - 0.5)));
      // (walking: the foot as the walk itself sets it, heel strike to push-off; running: as it was)
      const aWalk = th === 'thL' ? p.ankL : p.ankR, a = aWalk == null ? aRun : aRun * rk + aWalk;
      D[I[f]].copy(D[I[c]]).multiply(_qa.setFromAxisAngle(_X, a)); D[I[bl]].copy(D[I[f]]).multiply(_qa.setFromAxisAngle(_X, -a * 0.6)); }
  }
  // each bone: its turn, relative to its parent's
  const par = S.D.parents;
  for (let i = 0; i < b.length; i++) {
    if (par[i] < 0) b[i].quaternion.copy(D[i]);
    else b[i].quaternion.copy(_qa.copy(D[par[i]]).invert()).multiply(D[i]);
  }
  // (the pelvis where the old hips are)
  b[0].position.set(p.hips.position.x, p.hips.position.y + (S.J[0].y - 0.95), p.hips.position.z + S.J[0].z);
  // (each joint's place in the body's own frame, for the clothes' bones)
  JP[0].copy(b[0].position);
  for (let i = 1; i < b.length; i++) JP[i].copy(S.off[i]).applyQuaternion(D[par[i]]).add(JP[par[i]]);
}
const JP = Array.from({ length: 22 }, () => new THREE.Vector3());
const _X = new THREE.Vector3(1, 0, 0);
// how far each of the clothes' bones may lag its body bone (radians): about the gap between cloth and body at its far end
const LAG = { pelvis: 0.05, spine_01: 0.05, spine_02: 0.06, spine_03: 0.06, clavicle_l: 0.05, clavicle_r: 0.05, upperarm_l: 0.07, upperarm_r: 0.07,
  lowerarm_l: 0.08, lowerarm_r: 0.08, thigh_l: 0.05, thigh_r: 0.05, calf_l: 0.07, calf_r: 0.07 };
const _rq = new THREE.Quaternion(), _ri = new THREE.Quaternion(), _tw = new THREE.Quaternion(), _qe = new THREE.Quaternion(), _ax = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const qExp = (e, out) => { const a = e.length(); return a < 1e-7 ? out.identity() : out.setFromAxisAngle(_ax.copy(e).divideScalar(a), a); };
const qLog = (q, out) => { let w = q.w, x = q.x, y = q.y, z = q.z; if (w < 0) { w = -w; x = -x; y = -y; z = -z; } const sn = Math.hypot(x, y, z); if (sn < 1e-7) return out.set(0, 0, 0); const a = 2 * Math.atan2(sn, w); return out.set(x, y, z).multiplyScalar(a / sn); };
// a weight on a spring: lags behind a moving point and wobbles back (k: stiffness, d: damping, max: how far it may lag)
function spring(st, at, dt, k, d, max) {
  if (!st.L) { st.L = at.clone(); st.v = new THREE.Vector3(); }
  st.v.addScaledVector(_b.copy(at).sub(st.L), k * dt).multiplyScalar(Math.max(0, 1 - d * dt));
  st.L.addScaledVector(st.v, dt);
  const off = _b.copy(st.L).sub(at); if (off.length() > max) { off.setLength(max); st.L.copy(at).add(off); }
  return off;
}
function clothes(p, dt) {
  const B = p.body, S = B.S;
  p.root.getWorldQuaternion(_rq); _ri.copy(_rq).invert();
  for (let i = 0; i < B.cloth.length; i++) {
    const c = B.cloth[i], st = B.sw[i], max = LAG[S.D.bones[i]] || 0;
    c.position.copy(JP[i]);
    if (!max) { c.quaternion.copy(D[i]); continue; }
    _tw.copy(_rq).multiply(D[i]);                                       // (where the body bone points, in the world)
    if (!st.on) { st.on = true; st.T.copy(_tw); st.e.set(0, 0, 0); st.v.set(0, 0, 0); }
    // the cloth stays where it was in the world while the body turns under it...
    qExp(st.e, _qe).multiply(st.T).multiply(st.T.copy(_tw).invert()); qLog(_qe, st.e);
    // ...and is pulled after it, springing a little past and back
    st.v.addScaledVector(st.e, -160 * dt).multiplyScalar(Math.max(0, 1 - 9 * dt));
    st.e.addScaledVector(st.v, dt);
    const l = st.e.length(); if (l > max) { st.e.multiplyScalar(max / l); st.v.multiplyScalar(0.5); }
    st.T.copy(_tw);
    c.quaternion.copy(_ri).multiply(qExp(st.e, _qe)).multiply(_tw);
  }
  // soft tissue: a weight on a spring at his middle
  p.root.getWorldPosition(_a); _a.add(_b.copy(p.hips.position).applyQuaternion(_rq));
  B.soft = B.soft || {};
  const off = spring(B.soft, _a, dt, 220, 9, 0.03);
  B.look.softV.copy(off).multiplyScalar(1.05).applyQuaternion(_ri);   // (soft: half as much again as it first was; the stomach and thighs kept firm, in the shader)
}
// breathing (slow standing still, faster on the move, fast after running) and blinking; how bent the joints
// are (for the clothes' creases); where the eyes look
function life(p, dt, t) {
  const L = p.body.look;
  const cl = (v) => Math.max(0, Math.min(1, v));
  L.bendL.set(cl(-p.elL.rotation.x / 2), cl(p.knL.rotation.x / 2), cl(-p.thL.rotation.x / 1.5), cl(Math.abs(p.shL.rotation.x) / 2.5 + Math.abs(p.shL.rotation.z) / 2));
  L.bendR.set(cl(-p.elR.rotation.x / 2), cl(p.knR.rotation.x / 2), cl(-p.thR.rotation.x / 1.5), cl(Math.abs(p.shR.rotation.x) / 2.5 + Math.abs(p.shR.rotation.z) / 2));
  if (L.eyeMeshes) for (const e of L.eyeMeshes) e.rotation.set(-(p.eyeP || 0), p.eyeY || 0, 0);
  props(p);
  if (p.body.radio && !p.body.radio.inHand) radioSwing(p, dt);
  // one breath: in (smoothly, a third of it), out (slower), then a pause before the next. About every 4.5 s at rest,
  // quicker moving about, quick when panicking
  const rate = 0.22 + 0.3 * Math.min(1, p.moving || 0) + (p.panic ? 0.4 : 0);
  L.breathPh = (L.breathPh + dt * rate) % 1;
  const b = L.breathPh, ss = (x) => x * x * (3 - 2 * x);
  L.breath.value = b < 0.33 ? ss(b / 0.33) : b < 0.78 ? 1 - ss((b - 0.33) / 0.45) : 0;
  // THE MOOD on their face: calm by default (a slight, easy smile, the lids a little lowered); now and then a
  // smile at nothing much; cheering, a big open smile; a car flashing past close, surprise (brows up, mouth
  // open, eyes wide); watching a car go by, interest; hurt, a wince; out cold, eyes shut
  { const T = L.moodT, M = L.mood; let lid = 0.22;
    L.smileAt -= dt; if (L.smileAt < -2.5) L.smileAt = 6 + Math.random() * 14;
    T.set(L.calm + (L.smileAt < 0 ? 0.35 : 0), 0, 0, 0);
    if (p.want === 'CHEER') { T.set(0.95, 0.45, 0, 0.55); lid = 0.05; }
    else if (p.flinchT > 0 || p.panic) { T.set(-0.15, 1, 0.25, 0.6); lid = 0; }
    else if (p.hurt) { T.set(-0.4, 0, 1, 0.25); lid = 0.55; }
    else if (p._lookCar) { T.y = 0.3; lid = 0.12; }
    const k = Math.min(1, dt * (p.flinchT > 0 ? 14 : 4)); M.lerp(T, k);
    L.lid = (L.lid ?? lid) + (lid - (L.lid ?? lid)) * k; }
  if (L.blink) {
    L.blinkAt -= dt;
    if (L.blinkAt <= 0) { L.blinkAt = 2 + Math.random() * 4.5; L.blinkT = 0.13; }
    if (L.blinkT > 0) { L.blinkT -= dt; L.blink.value = 1; } else L.blink.value = p.rag || p.dead ? 1 : L.lid || 0;   // (out cold: eyes shut)
  }
}
// THE VEST AS CLOTH. Each point of it has where the body would hold it (the clothes' bones carrying it,
// as if it were stuck on) and a surface it can't go inside. The shoulders are held there; the rest hangs:
// it falls under gravity, keeps its own shape (each edge its length), and is pushed out wherever the body
// comes into it. So it swings and settles, lifts off the chest leaning over, and only the body moves it.
const _M = Array.from({ length: 22 }, () => new THREE.Matrix4()), _pi = new THREE.Matrix4();
function clothEdges(src) {
  if (src.userData.E) return src.userData.E;
  const I = src.index.array, R = src.attributes.position.array, seen = new Set(), E = [];
  for (let t = 0; t < I.length; t += 3) for (const [a, b] of [[I[t], I[t + 1]], [I[t + 1], I[t + 2]], [I[t + 2], I[t]]]) {
    const k = a < b ? a * 65536 + b : b * 65536 + a; if (seen.has(k)) continue; seen.add(k);
    E.push(a, b, Math.hypot(R[a * 3] - R[b * 3], R[a * 3 + 1] - R[b * 3 + 1], R[a * 3 + 2] - R[b * 3 + 2]));
  }
  return (src.userData.E = new Float32Array(E));
}
const _dm = new THREE.Matrix4();
function vestCloth(p, dt, v = p.body.vest, rigid = false) {
  const B = p.body, S = B.S; if (!v || !v.parent) return;
  const src = v.userData.geo || S.vestGeo, skirt = !!v.userData.skirt, U = v.userData;
  const g = v.geometry, n = g.attributes.position.count, R = src.attributes.position.array, NR = src.attributes.normal.array;
  const SI = src.attributes.skinIndex.array, SW = src.attributes.skinWeight.array;
  // the clothes' bones, into the space the vest is drawn in
  B.rig.updateMatrixWorld(true);
  _pi.copy(v.parent.matrixWorld).invert();
  for (let j = 0; j < B.cloth.length; j++) _M[j].multiplyMatrices(_pi, B.cloth[j].matrixWorld).multiply(B.clothSkel.boneInverses[j]);
  const C = U.vc || (U.vc = { X: new Float32Array(n * 3), P: new Float32Array(n * 3), T: new Float32Array(n * 3), N: new Float32Array(n * 3), on: false });
  const T = C.T, N = C.N, X = C.X, P = C.P;
  for (let i = 0; i < n; i++) {
    let tx = 0, ty = 0, tz = 0, nx = 0, ny = 0, nz = 0;
    const x = R[i * 3], y = R[i * 3 + 1], z = R[i * 3 + 2], a = NR[i * 3] / 127, b = NR[i * 3 + 1] / 127, c = NR[i * 3 + 2] / 127;
    if (U.puffed === undefined) U.puffed = 0;
    for (let k = 0; k < 4; k++) {
      const w = SW[i * 4 + k] / 255; if (!w) continue;
      const m = _M[SI[i * 4 + k]].elements;
      tx += w * (m[0] * x + m[4] * y + m[8] * z + m[12]); ty += w * (m[1] * x + m[5] * y + m[9] * z + m[13]); tz += w * (m[2] * x + m[6] * y + m[10] * z + m[14]);
      nx += w * (m[0] * a + m[4] * b + m[8] * c); ny += w * (m[1] * a + m[5] * b + m[9] * c); nz += w * (m[2] * a + m[6] * b + m[10] * c);
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    T[i * 3] = tx; T[i * 3 + 1] = ty; T[i * 3 + 2] = tz; N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
  }
  if (!C.on) { X.set(T); P.set(T); C.S = Float32Array.from(T); C.on = true; }
  // THE LEGS ARE SOLID TO IT: a skirt (or anything hung round the legs) is kept outside a rounded tube round each
  // thigh, the cloth's own thickness out from the skin, every pass, so a leg swinging forward in a stride pushes
  // the skirt ahead of it instead of passing through it
  const legsOut = (Y) => {
    if (!(skirt || U.legs)) return;
    const I = S.idx;
    for (const [a, b] of [[I.thigh_l, I.calf_l], [I.thigh_r, I.calf_r]]) {
      B.bones[a].getWorldPosition(_a).applyMatrix4(_pi); B.bones[b].getWorldPosition(_b).applyMatrix4(_pi);
      const ax = _a.x, ay = _a.y, az = _a.z, bx = _b.x - ax, by = _b.y - ay, bz = _b.z - az, L2 = bx * bx + by * by + bz * bz || 1;
      for (let i = 0; i < n; i++) { const k = i * 3; if (R[k + 1] > pin) continue;
        const px = Y[k] - ax, py = Y[k + 1] - ay, pz = Y[k + 2] - az, t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / L2));
        const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, r = S.legR[0] + (S.legR[1] - S.legR[0]) * t + 0.012;
        if (d < r) { const f = (r - d) / d; Y[k] += dx * f; Y[k + 1] += dy * f; Y[k + 2] += dz * f; } }
    }
  };
  const pin = U.pin ?? (skirt ? S.waistY - 0.0 : S.vestPin);
  // (past the few nearest: no cloth sim, the piece just carried on the body as it hangs at rest — cheap)
  if (rigid) { C.root = null; legsOut(T); X.set(T); P.set(T); g.attributes.position.array.set(T); g.attributes.position.needsUpdate = true;
    if (g.attributes.normal) { g.attributes.normal.array.set(N); g.attributes.normal.needsUpdate = true; } return; }
  // (the surface it lies on moves exactly as the shirt under it does: its soft tissue and breathing too, so the
  // vest can never sink into it; any smoothness in the vest's movement comes from its own weight and the air)
  { const SO = src.attributes.aSoft?.array, L = B.look;
    if (SO) {
      p.root.getWorldQuaternion(_eq); _a.copy(L.softV).applyQuaternion(_eq);
      const br = (L.breath?.value || 0) * 0.007;
      for (let i = 0; i < n; i++) { const k = i * 3, sf = SO[i] / 255; if (!sf) continue;
        T[k] += (_a.x + N[k] * br) * sf; T[k + 1] += (_a.y + N[k + 1] * br + 0.004 * (L.breath?.value || 0)) * sf; T[k + 2] += (_a.z + N[k + 2] * br) * sf; } } }
  // falling: carried on by its own momentum, a little air drag, and its weight; and pushed by the air moving
  // past it (the breeze, and the air a passing car drags along)
  // CARRIED WITH HIM: the cloth's last positions moved along with his body's own move since the last step (walking,
  // turning, riding along), so it swings only from his speeding up, slowing, turning and stopping, as cloth on a
  // person does, and never trails a step behind him just because he's moving
  { p.root.updateMatrix(); const Rm = p.root.matrix;
    if (C.root) { _dm.copy(C.root).invert().premultiply(Rm); const e = _dm.elements;
      for (const A of [X, P]) for (let i = 0; i < n; i++) { const k = i * 3, x = A[k], y = A[k + 1], z = A[k + 2];
        A[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; A[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; A[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } }
    (C.root || (C.root = new THREE.Matrix4())).copy(Rm); }
  const h = Math.min(dt, 1 / 30), gy = -9.81 * h * h;
  airAt(T[0], T[1], T[2], _air); _air.x += windX; _air.z += windZ;
  const cA = (skirt ? 4 : 2) * h, ax = _air.x * h, ay = _air.y * h, az = _air.z * h;
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    if (R[k + 1] > pin) { X[k] = P[k] = T[k]; X[k + 1] = P[k + 1] = T[k + 1]; X[k + 2] = P[k + 2] = T[k + 2]; continue; }    // (held on the shoulders)
    for (let c = 0; c < 3; c++) { const x = X[k + c], vel = (x - P[k + c]) * 0.95; P[k + c] = x; X[k + c] = x + vel + (c === 1 ? gy : 0) + cA * ((c === 0 ? ax : c === 1 ? ay : az) - vel); }
  }
  // (a fitted vest: drawn back to the body's shape each step, so it follows it and only sways a little; a skirt, less)
  const back = U.back ?? (skirt ? 0.05 : 0.18);
  for (let i = 0; i < n; i++) { const k = i * 3; if (R[k + 1] > pin) continue;
    X[k] += (T[k] - X[k]) * back; X[k + 1] += (T[k + 1] - X[k + 1]) * back; X[k + 2] += (T[k + 2] - X[k + 2]) * back; }
  const E = clothEdges(src);
  for (let it = 0; it < 4; it++) {
    // keeping its shape
    for (let q = 0; q < E.length; q += 3) {
      const a = E[q] * 3, b = E[q + 1] * 3, L = E[q + 2];
      const dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const pa = R[a + 1] > pin ? 0 : 1, pb = R[b + 1] > pin ? 0 : 1; if (!pa && !pb) continue;
      const f = (d - L) / d / (pa + pb);
      X[a] += dx * f * pa; X[a + 1] += dy * f * pa; X[a + 2] += dz * f * pa;
      X[b] -= dx * f * pb; X[b + 1] -= dy * f * pb; X[b + 2] -= dz * f * pb;
    }
    // never inside the body (the surface it would lie on), and never far from it
    for (let i = 0; i < n; i++) {
      const k = i * 3; if (R[k + 1] > pin) continue;
      let dx = X[k] - T[k], dy = X[k + 1] - T[k + 1], dz = X[k + 2] - T[k + 2];
      const into = skirt ? 0 : dx * N[k] + dy * N[k + 1] + dz * N[k + 2];
      if (into < 0) { X[k] -= N[k] * into; X[k + 1] -= N[k + 1] * into; X[k + 2] -= N[k + 2] * into; dx = X[k] - T[k]; dy = X[k + 1] - T[k + 1]; dz = X[k + 2] - T[k + 2]; }
      const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const lim = U.lim ?? (skirt ? 0.14 : 0.025);
      if (far > lim) { const s = lim / far; X[k] = T[k] + dx * s; X[k + 1] = T[k + 1] + dy * s; X[k + 2] = T[k + 2] + dz * s; }
    }
    legsOut(X);
  }
  g.attributes.position.array.set(X); g.attributes.position.needsUpdate = true;
  g.computeVertexNormals();
}
// hair: a lighter, looser spring at the head, plus the wind; in the head's own frame
// HAIR, LIKE THE VEST: three weights hung in a chain down the back of the hair from the scalp. Each falls under
// gravity, trails behind as the head moves (momentum), is blown by the breeze and passing cars, stays its
// length from the one above, is drawn back towards where it rests, and never swings into the head. The hair
// bends along the chain (long hair a lot, cropped hair hardly at all)
const HC = [new THREE.Vector3(0, 0.06, -0.1), new THREE.Vector3(0, -0.02, -0.11), new THREE.Vector3(0, -0.1, -0.1)];
const _hw = new THREE.Vector3(), _hv = new THREE.Vector3(), _hq = new THREE.Quaternion(), _hi = new THREE.Quaternion(), _hc = new THREE.Vector3(), _hb = new THREE.Vector3();
function hair(p, dt) {
  const B = p.body, I = B.S.idx, hb = B.bones[I.Head];
  hb.updateWorldMatrix(true, false); hb.getWorldQuaternion(_hq); _hi.copy(_hq).invert();
  const C = B.hair || (B.hair = { X: [], P: [] }), h = Math.min(dt, 1 / 30);
  hb.getWorldPosition(_hc); _hc.add(_hb.set(0, 0.08, 0.01).applyQuaternion(_hq));          // (the middle of the head)
  airAt(_hc.x, _hc.y, _hc.z, _air); _air.x += windX; _air.z += windZ;
  let prev = _hw.copy(_hc).add(_hb.set(0, 0.1, -0.06).applyQuaternion(_hq));               // (the root: on the crown)
  const prevRest = new THREE.Vector3().copy(prev);
  for (let k = 0; k < 3; k++) {
    const rest = new THREE.Vector3().copy(HC[k]).applyQuaternion(_hq).add(hb.getWorldPosition(new THREE.Vector3()));
    if (!C.X[k]) { C.X[k] = rest.clone(); C.P[k] = rest.clone(); }
    const X = C.X[k], P = C.P[k];
    // carried on, falling, blown about, drawn back towards rest
    _hv.copy(X).sub(P).multiplyScalar(0.9); P.copy(X);
    X.add(_hv).add(_hb.set(_air.x * 0.5 * h * h * 60, -9.81 * h * h * 0.6, _air.z * 0.5 * h * h * 60));
    X.lerp(rest, 0.12);
    // its length from the one above
    const L = rest.distanceTo(k ? C.X[k - 1] && new THREE.Vector3().copy(HC[k - 1]).applyQuaternion(_hq).add(hb.getWorldPosition(new THREE.Vector3())) : prevRest) || 0.08;
    _hv.copy(X).sub(k ? C.X[k - 1] : prev); const d = _hv.length() || 1e-6; X.copy(k ? C.X[k - 1] : prev).addScaledVector(_hv, L / d);
    // never into the head (a ball round its middle) nor far from where it rests
    _hv.copy(X).sub(_hc); const r = _hv.length(); if (r < 0.115) X.copy(_hc).addScaledVector(_hv, 0.115 / (r || 1e-6));
    _hv.copy(X).sub(rest); if (_hv.length() > 0.12) X.copy(rest).addScaledVector(_hv, 0.12 / _hv.length());
    // (into the head's own frame, for the hair to bend by)
    B.hairU['uH' + (k + 1)].value.copy(X).sub(rest).applyQuaternion(_hi);
  }
  B.hairU.uSway.value.copy(B.hairU.uH2.value).multiplyScalar(0.5);   // (for the flutter)
}

// how near each detail level reaches; past the last, not drawn at all
// (full detail only close by and only a few at once: that's where the cost is. Phones fewer still)
const MOBILE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const NEAR = [16, 60, 220], FULL_MAX = MOBILE ? 3 : 6, SIM_MAX = MOBILE ? 1 : 3;
let simmed = 0;
let frame = 0, lastT = 0;
export function updateHumans(camera, Person, quality = 1) {
  frame++;
  const now = performance.now(), dt = Math.min(0.05, Math.max(0.001, (now - (lastT || now)) / 1000)); lastT = now;
  hairTime.value = now / 1000;
  _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  let full = 0; simmed = 0;
  for (const p of Person.all) {
    if (!p.body) { if (SH.m && HELMET_TRIED && p.mats) dress(p); if (!p.body) continue; }
    const B = p.body;
    // (not out there, or hidden: nothing to do)
    let o = p.root, shown = !!p.root.parent; while (o && shown) { if (!o.visible) shown = false; o = o.parent; }
    p.root.getWorldPosition(_p);
    const d = shown ? _p.distanceTo(camera.position) : Infinity;
    _s.center.copy(_p).setY(_p.y + 0.9); _s.radius = 1.4;
    const inView = shown && _f.intersectsSphere(_s);
    let lod = !inView ? -1 : d < NEAR[0] * quality && full < FULL_MAX ? 0 : d < NEAR[1] * quality ? 1 : d < NEAR[2] * quality ? 2 : -1;
    if (p.isPlayer && inView) lod = 0;   // (the player: always in full, the full helmet too, however far the camera or however many others are close)
    else if (lod === 0) full++;
    if (lod !== B.lod) {
      B.meshes.forEach((m, i) => { m.visible = i === lod; });
      B.rig.visible = lod >= 0;
      if (B.helmet?.levels) B.helmet.levels.forEach((L, i) => { for (const m of L) m.visible = i === lod; });
      for (const m of B.shell) m.visible = lod === 0; if (B.vest) B.vest.visible = lod === 0;
      if (lod === 0) { for (const st of B.sw) st.on = false; B.soft = null; B.hair = null; for (const m of [B.vest, ...B.shell]) if (m?.userData.vc) m.userData.vc.on = false; }
      for (const h of B.onHead) h.visible = lod === 0;
      for (const f of B.feet || []) f.visible = lod === 0;
      if (B.acc) B.acc.visible = lod === 1;
      if (B.radio) { B.radio.mesh.visible = lod === 0; if (lod === 0) B.radio.bob = null; }
      for (const m of B.meshes) m.material.userData.u.uShoes.value = lod <= 1 ? 1 : 0;
      B.lod = lod;
    }
    // (loose pieces of cloth live beside the person, not in them: kept with them wherever they're moved to, and
    // gone with them when they go)
    { const home = p.root.parent; for (const m of [B.vest, ...B.shell]) if (m?.userData.sim && m.parent !== (home || null)) { m.removeFromParent(); if (home) { home.add(m); if (m.userData.vc) m.userData.vc.on = false; } } }
    // (a spectator you've become: the full body; anyone else's, half)
    if (B.half) { const full = !!p.isMe, m0 = B.meshes[0]; if ((m0.geometry === B.S.lods[0]) !== full) { m0.geometry = full ? B.S.lods[0] : B.S.lodH; m0.material.userData.u.uTex.value = full ? 1 : 0; } }
    if (lod < 0) continue;
    // far off: the bones moved every third frame (no one can tell)
    if (lod === 2 && (frame + (B.n = B.n || (Math.random() * 3) | 0)) % 3) continue;
    pose(p);
    // THE BUBBLE for everything that moves on them: cloth, the vest, hair, the radio, wobble, creases, props:
    // every frame within 10 m; every other frame (a double step) out to 26 m; none past that (the simpler bodies)
    if (lod <= 1) {
      // (every frame out to 16 m: stepping it every other frame, or every 4th, left the vest, skirt and hair still
      // while the body moved on, then jumping to catch up: choppy, and seeming to lag behind)
      const every = d < 16 ? 1 : d < 26 ? 2 : 4;
      B.simT = (B.simT || 0) + dt;      // (not 'acc': that's the merged middle-distance piece)
      if (((frame + (B.n || 0)) % every) === 0) {
        const step = Math.min(0.05, B.simT); B.simT = 0;
        // (the cloth sims, the costly part: only the nearest few people, and only within 10 m)
        // (never let one bad number poison them: anything gone NaN comes back to rest)
        { const L = B.look; if (!Number.isFinite(L.mood.x + L.softV.x + (L.smileAt ?? 0) + (L.lid ?? 0))) { L.mood.set(0.15, 0, 0, 0); L.softV.set(0, 0, 0); B.soft = null; L.smileAt = 5; L.lid = 0.22; } }
        if (lod === 0) { clothes(p, step); life(p, step, now / 1000);
          const rig = !(d < 10 && simmed < SIM_MAX); if (!rig) simmed++;
          vestCloth(p, step, undefined, rig); for (const m of B.shell) if (m.userData.sim) vestCloth(p, step, m, rig); }
        // (hair: no longer simulated; it sits on the head as it's modelled)
      }
    }
  }
}

// =====================================================================
// THE FAR CROWD: the same bodies, posed once sat on a seat (feet on the step below, hands in the lap),
// drawn all at once as copies, each in its own skin, top, shorts or skirt, shoes and hair colour. The
// nearest few in each stand are real people instead (trackside.js swaps them over)
// =====================================================================
const _crowd = {};
export function crowdShape(s, Person) {
  if (_crowd[s]) return _crowd[s];
  const S = SH[s]; if (!S) return null;
  // (a stand-in, posed sat down, never added to the world or the people list)
  const p = new Person({ look: 'fan', suits: [new THREE.MeshStandardMaterial()] }, 0); Person.all.delete(p);
  p.want = 'SEAT'; p.noIdle = true;
  for (let i = 0; i < 80; i++) p.update(0.05, () => 0);
  p.body = { S, bones: S.D.bones.map(() => new THREE.Bone()) };
  pose(p);
  const g0 = S.lods[2], R = g0.attributes.position.array, SI = g0.attributes.skinIndex.array, SW = g0.attributes.skinWeight.array, n = g0.attributes.position.count;
  const out = new Float32Array(n * 3), v = new THREE.Vector3(), acc = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    acc.set(0, 0, 0);
    for (let k = 0; k < 4; k++) { const w = SW[i * 4 + k] / 255; if (!w) continue; const b = SI[i * 4 + k];
      v.set(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]).sub(S.J[b]).applyQuaternion(D[b]).add(JP[b]); acc.addScaledVector(v, w); }
    acc.toArray(out, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  g.setAttribute('aRest', g0.attributes.position);
  g.setAttribute('aZone', g0.attributes.aZone);
  g.setIndex(g0.index); g.computeVertexNormals(); g.computeBoundingSphere();
  // (where they bend, sat as they are: the hips for the body, the neck for the head)
  g.userData.piv = { hip: JP[S.idx.spine_01 ?? S.idx.pelvis].clone(), neck: JP[S.idx.neck_01].clone() };
  return (_crowd[s] = g);
}
// the copies' colours: their skin, shirt, shorts or skirt, hair, and where their sleeves and legs end
export function crowdLook(s) {
  const S = SH[s], ph = weighted(region.photo), P = PHOTO[ph];
  const skirt = s === 'f' && Math.random() < 0.4, singlet = s === 'm' && Math.random() < 0.3;
  return { skin: new THREE.Color(P.flat), top: new THREE.Color(pick(FAN_TOPS)), bottom: new THREE.Color(pick(skirt ? FAN_SKIRTS : FAN_BOTTOMS)),
    hair: new THREE.Color(hairColour(ph)), cover: [singlet ? S.coverArm[1] : S.coverArm[0], skirt ? S.coverLeg + 0.03 : S.coverLeg] };
}
export function crowdMaterial(s) {
  const S = SH[s], hj = S.J[S.idx.Head];
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uHairY = { value: hj.y + 0.1 }; sh.uniforms.uHairZ = { value: hj.z + 0.06 };
    const piv = _crowd[s]?.userData.piv;
    sh.uniforms.uT = hairTime; sh.uniforms.uHip = { value: piv ? piv.hip : new THREE.Vector3(0, 0.5, 0) }; sh.uniforms.uNeck = { value: piv ? piv.neck : new THREE.Vector3(0, 1.0, 0) };
    sh.uniforms.uWaistR = { value: S.waistY }; sh.uniforms.uNeckR = { value: S.neck };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aRest; attribute float aZone; attribute vec3 iSkin; attribute vec3 iTop; attribute vec3 iBot; attribute vec3 iHair; attribute vec2 iCover;
      uniform float uHairY; uniform float uHairZ; varying vec3 vCrowd; varying vec3 vCR; varying float vCF;
      // EACH ONE SAT THEIR OWN WAY: turned a little in the seat, leaning in or back, the head turned and slowly
      // looking about (iVar: body turn, lean, a phase, head turn), so no two sit or stare quite alike
      attribute vec4 iVar; uniform float uT; uniform vec3 uHip; uniform vec3 uNeck; uniform float uWaistR; uniform float uNeckR;
      vec2 rot2(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
      vec3 sitWay(vec3 p, bool dir) {
        int z = int(aZone + 0.5);
        float up = (z == 3 || z == 4) ? 0.0 : smoothstep(uWaistR, uWaistR + 0.15, aRest.y);
        float hd = smoothstep(uNeckR - 0.02, uNeckR + 0.03, aRest.y) * (z == 0 ? 1.0 : 0.0);
        float hy = iVar.w * 0.55 + sin(uT * 0.27 + iVar.z * 1.7) * 0.3 + sin(uT * 0.11 + iVar.z) * 0.2, hp = sin(uT * 0.19 + iVar.z * 2.3) * 0.08;
        float by = iVar.x * 0.3 + sin(uT * 0.07 + iVar.z) * 0.06, bl = iVar.y * 0.16;
        vec3 o = dir ? vec3(0.0) : uNeck; vec3 q = p - o;
        q.yz = rot2(q.yz, hp * hd); q.xz = rot2(q.xz, hy * hd); p = q + o;
        o = dir ? vec3(0.0) : uHip; q = p - o;
        q.yz = rot2(q.yz, bl * up); q.xz = rot2(q.xz, by * up); return q + o;
      }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = sitWay(objectNormal, true);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed = sitWay(transformed, false);
        { int z = int(aZone + 0.5); vec3 c = iSkin;
          if (z == 0 && aRest.y > uHairY && aRest.z < uHairZ) c = iHair;
          else if (z == 1) c = iTop;
          else if (z == 2) c = abs(aRest.x) < iCover.x ? iTop : iSkin;
          else if (z == 3) c = aRest.y > iCover.y ? iBot : iSkin;
          else if (z == 4) c = vec3(0.16);
          vCrowd = c; vCR = aRest; vCF = (z == 0 && c == iSkin) ? normal.z : -1.0; }`);
    // (their faces, from the stands: dark eyes and a mouth, as a face reads from that far; never white eyes)
    sh.uniforms.uFace = { value: faceOf(S) };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCrowd; varying vec3 vCR; varying float vCF; uniform vec4 uFace;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = vCrowd;
        if (vCF > 0.3) { float sep = uFace.y, ax = abs(vCR.x), dy = vCR.y - uFace.x;
          float e = length(vec2((ax - sep * 0.5) / (sep * 0.28), dy / (sep * 0.14)));
          diffuseColor.rgb *= 1.0 - 0.55 * (1.0 - smoothstep(0.6, 1.0, e));
          float mo = step(ax, sep * 0.38) * (1.0 - smoothstep(sep * 0.05, sep * 0.1, abs(dy + uFace.w)));
          diffuseColor.rgb *= 1.0 - 0.3 * mo; }`);
  };
  m.customProgramCacheKey = () => 'tt-crowd';
  return m;
}
export const humansReady = () => !!SH.m && !!SH.f;

// =====================================================================
// THE MARSHALS' WALKIE-TALKIE: clipped to the belt on the right hip, hanging from the clip: a rigid block
// on a hinge, swinging as they move (left behind as they set off, swinging on as they stop, bouncing as they
// run) and in the wind, settling under its own weight, never swinging into the body
// =====================================================================
let RADIO = null;
function radioGeo() {
  if (RADIO) return RADIO;
  const body = new THREE.BoxGeometry(0.058, 0.12, 0.032).translate(0, -0.07, 0);
  const ant = new THREE.CylinderGeometry(0.006, 0.007, 0.07, 6).translate(0.018, -0.005 + 0.035, 0);
  const knob = new THREE.CylinderGeometry(0.008, 0.008, 0.014, 8).translate(-0.016, -0.004, 0);
  return (RADIO = [body, ant, knob].map((g) => g.toNonIndexed()).reduce((a, b) => {
    const m = new THREE.BufferGeometry(), A = a.attributes, Bt = b.attributes;
    for (const k of ['position', 'normal']) { const arr = new Float32Array(A[k].array.length + Bt[k].array.length); arr.set(A[k].array); arr.set(Bt[k].array, A[k].array.length); m.setAttribute(k, new THREE.BufferAttribute(arr, 3)); }
    return m; }));
}
export function addRadio(p) {
  const B = p.body, S = B.S;
  const mesh = new THREE.Mesh(radioGeo(), new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.5, metalness: 0.2 }));
  mesh.castShadow = true; mesh.visible = false;
  (p.root.parent || p.root).add(mesh);
  // (the clip: on the belt, at the right hip, just outside the overalls; in the hips' own frame)
  B.radio = { mesh, clip: new THREE.Vector3(-(S.hipX + 0.035), S.waistY - S.J[0].y, S.J[0].z + 0.02), bob: null, prev: null };
}
const _wp = new THREE.Vector3(), _wq = new THREE.Quaternion(), _wx = new THREE.Vector3(), _wy = new THREE.Vector3(), _wz = new THREE.Vector3(), _wm = new THREE.Matrix4();
function radioSwing(p, dt) {
  const R = p.body.radio, m = R.mesh, par = m.parent; if (!par) return;
  // where the clip is now (the clothes' hip bone, into the space the radio's drawn in)
  const hb = p.body.cloth[0]; hb.updateWorldMatrix(true, false);
  _wp.copy(R.clip).applyMatrix4(hb.matrixWorld); par.worldToLocal(_wp);
  hb.getWorldQuaternion(_wq);
  const out = _wx.set(-1, 0, 0).applyQuaternion(_wq);          // (outwards from his right hip)
  if (!R.bob) { R.bob = _wp.clone().add(new THREE.Vector3(0, -0.07, 0)); R.prev = R.bob.clone(); }
  const h = Math.min(dt, 1 / 30), L = 0.07;
  // swinging on: its own momentum, its weight, the air
  airAt(_wp.x, _wp.y, _wp.z, _air);
  const v = _wy.copy(R.bob).sub(R.prev).multiplyScalar(0.96);
  R.prev.copy(R.bob);
  R.bob.add(v).add(_wz.set((_air.x + windX) * 0.02 * h, -9.81 * h * h, (_air.z + windZ) * 0.02 * h));
  // on its hinge: always its length from the clip, and never into his hip
  _wy.copy(R.bob).sub(_wp); const into = _wy.dot(out); if (into < 0.004) _wy.addScaledVector(out, 0.004 - into);
  _wy.setLength(L); R.bob.copy(_wp).add(_wy);
  // the block hangs along clip -> bob, its face turned out from the hip
  _wy.multiplyScalar(-1 / L);
  _wz.copy(out).addScaledVector(_wy, -out.dot(_wy)).normalize(); _wx.crossVectors(_wy, _wz);
  m.quaternion.setFromRotationMatrix(_wm.makeBasis(_wx, _wy, _wz)); m.position.copy(_wp);
}

// THINGS IN HAND for the idle moves: a phone (looking at it, filming), a water bottle; a marshal's radio
// unclipped from the belt and held up to talk into, then clipped back
let PROP = null;
function propGeos() {
  if (PROP) return PROP;
  const phone = new THREE.BoxGeometry(0.072, 0.15, 0.009);
  const screen = new THREE.PlaneGeometry(0.064, 0.138).translate(0, 0, 0.0046);
  const bottle = new THREE.CylinderGeometry(0.033, 0.035, 0.2, 10);
  return (PROP = { phone, screen, bottle,
    phoneMat: new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.35, metalness: 0.4 }),
    screenMat: new THREE.MeshStandardMaterial({ color: 0x223040, emissive: 0x6c8fb8, emissiveIntensity: 0.8, roughness: 0.2 }),
    bottleMat: new THREE.MeshStandardMaterial({ color: 0x9ec9e8, roughness: 0.15, transparent: true, opacity: 0.65 }) });
}
const PROP_OF = { FAN_PHONE: 'phone', FAN_FILM: 'phone', SEAT_PHONE: 'phone', SEAT_FILM: 'phone', FAN_DRINK: 'bottle', SEAT_DRINK: 'bottle' };
function props(p) {
  const B = p.body, act = p.idleAct, want = PROP_OF[act] || null, hand = B.bones[B.S.idx.hand_r];
  if (B.prop && B.prop.kind !== want) { B.prop.obj.removeFromParent(); B.prop = null; }
  if (want && !B.prop) {
    const G = propGeos(), g = new THREE.Group();
    if (want === 'phone') { g.add(new THREE.Mesh(G.phone, G.phoneMat), new THREE.Mesh(G.screen, G.screenMat)); g.rotation.set(0, Math.PI / 2, Math.PI / 2); }
    else { g.add(new THREE.Mesh(G.bottle, G.bottleMat)); g.rotation.set(0, 0, Math.PI / 2); }
    g.position.set(-0.085, -0.01, 0.025);          // (in the palm: along the hand from the wrist, a little to the palm side)
    hand.add(g); B.prop = { kind: want, obj: g };
  }
  // the radio: in his hand while he talks into it, back on the belt after
  const R = B.radio;
  if (R) {
    const talk = act === 'MAR_RADIO_TALK';
    if (talk && !R.inHand) { hand.add(R.mesh); R.mesh.position.set(-0.08, 0.0, 0.03); R.mesh.rotation.set(0, 0, -Math.PI / 2); R.mesh.visible = true; R.inHand = true; }
    else if (!talk && R.inHand) { (p.root.parent || p.root).add(R.mesh); R.inHand = false; R.bob = null; }
  }
}

// =====================================================================
// THE DRIVER IN HIS SEAT: the same body as everyone, worn as the race suit, put on the joints the car's own
// driver rig works out every frame (hands on the wheel, the shifter and the handbrake, feet on the pedals,
// the hips in the seat, the shoulders against the belts). Each bone turned to lie along its limb as placed and
// stretched to its length, so where the rig puts his hand, his hand is. Under a helmet, the head folds away
// =====================================================================
// A SIX-POINT HARNESS, in a seat: two shoulder straps from the slots in the seat back over the shoulders and down
// either side of the chest, two lap belts from the seat's sides over the hips, and two crotch straps up from the
// cushion between the thighs, all meeting at one round buckle low on the belly. Each strap lies on whoever's
// sat in it (their bones, read each frame, so it moves with them, tight as they're thrown about); undone, the
// straps lie loose over the seat. set(body, k): body { bones, S } of who's in it (or null), k 0 (undone) to 1
// (done up). Its ends at the seat are measured once, from the first body done up in it
export function harness(parent, mask) {
  const N = 6, M = 9, W = 0.048;     // (six straps, nine points along each, 4.8 cm webbing)
  const pos = new Float32Array(N * M * 2 * 3), idx = [];
  for (let s = 0; s < N; s++) for (let i = 0; i < M - 1; i++) { const a = (s * M + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.85, side: THREE.DoubleSide }));
  mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; if (mask != null) mesh.layers.mask = mask; parent.add(mesh);
  const buckle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.016, 20).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb9bdc3, roughness: 0.3, metalness: 0.9 }));
  if (mask != null) buckle.layers.mask = mask; buckle.castShadow = true; parent.add(buckle);
  const V = () => new THREE.Vector3();
  const A = { ok: false, slot: [V(), V()], lap: [V(), V()], crotch: [V(), V()], up: new THREE.Vector3(0, 1, 0), fwd: new THREE.Vector3(0, 0, 1), side: new THREE.Vector3(1, 0, 0) };
  const inv = new THREE.Matrix4(), w = (b, v) => b.getWorldPosition(v).applyMatrix4(inv);
  const on = Array.from({ length: N }, () => Array.from({ length: 4 }, V)), off = Array.from({ length: N }, () => Array.from({ length: 4 }, V));
  const P = V(), Ch = V(), Nk = V(), ShL = V(), ShR = V(), ThL = V(), ThR = V(), up = V(), fwd = V(), side = V(), B = V(), t1 = V();
  const out = { mesh, buckle, k: 1, body: null };
  const curve = (pts, u) => { const n = pts.length - 1, f = Math.min(n - 1e-6, u * n), i = Math.floor(f), t = f - i;
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
    return t1.set(0, 0, 0).addScaledVector(p0, 0.5 * (-t + 2 * t * t - t * t * t)).addScaledVector(p1, 0.5 * (2 - 5 * t * t + 3 * t * t * t))
      .addScaledVector(p2, 0.5 * (t + 4 * t * t - 3 * t * t * t)).addScaledVector(p3, 0.5 * (-t * t + t * t * t)); };
  const S0 = V(), S1 = V(), Q = V(), wd = V(), tg = V(), nm = V();
  out.set = (body, k) => { out.body = body; out.k = k; };
  out.update = () => {
    parent.updateMatrixWorld(true); inv.copy(parent.matrixWorld).invert();
    const b = out.body, k = b ? out.k : 0;
    if (b) {
      const I = b.S.idx, bn = b.bones;
      w(bn[I.pelvis], P); w(bn[I.spine_03], Ch); w(bn[I.neck_01], Nk); w(bn[I.upperarm_l], ShL); w(bn[I.upperarm_r], ShR); w(bn[I.thigh_l], ThL); w(bn[I.thigh_r], ThR);
      up.subVectors(Nk, P).normalize(); side.subVectors(ShL, ShR); side.addScaledVector(up, -side.dot(up)).normalize(); fwd.crossVectors(side, up).normalize();
      if (fwd.z < 0) { fwd.negate(); side.negate(); }       // (his front is the car's front)
      B.copy(P).addScaledVector(up, 0.1).addScaledVector(fwd, 0.17);
      for (const sd of [1, -1]) {
        const Sh = sd > 0 ? (side.dot(ShL) > side.dot(ShR) ? ShL : ShR) : (side.dot(ShL) > side.dot(ShR) ? ShR : ShL), Th = sd > 0 ? (side.dot(ThL) > side.dot(ThR) ? ThL : ThR) : (side.dot(ThL) > side.dot(ThR) ? ThR : ThL);
        const j = sd > 0 ? 0 : 1, T = S0.lerpVectors(Nk, Sh, 0.45).addScaledVector(up, 0.065);
        // (its ends at the seat: from the first body done up in it, and kept)
        if (!A.ok && k > 0.99) { A.slot[j].copy(T).addScaledVector(fwd, -0.2).addScaledVector(up, -0.03); A.lap[j].copy(P).addScaledVector(side, sd * 0.21).addScaledVector(fwd, -0.03).addScaledVector(up, -0.03);
          A.crotch[j].copy(P).addScaledVector(fwd, 0.2).addScaledVector(up, -0.13).addScaledVector(side, sd * 0.045); A.up.copy(up); A.fwd.copy(fwd); A.side.copy(side); if (j === 1) A.ok = true; }
        const sl = A.ok ? A.slot[j] : S1.copy(T).addScaledVector(fwd, -0.2);
        on[j][0].copy(sl); on[j][1].copy(T).addScaledVector(fwd, -0.04); on[j][2].copy(Ch).addScaledVector(fwd, 0.2).addScaledVector(side, sd * 0.085).addScaledVector(up, 0.06); on[j][3].copy(B).addScaledVector(up, 0.06).addScaledVector(side, sd * 0.035).addScaledVector(fwd, 0.015);
        // (over the top of the shoulder: lifted a touch so it lies on it)
        on[j][1].addScaledVector(up, 0.01);
        const la = A.ok ? A.lap[j] : Q.copy(P).addScaledVector(side, sd * 0.21);
        on[2 + j][0].copy(la); on[2 + j][1].copy(Th).addScaledVector(fwd, 0.06).addScaledVector(up, 0.08).addScaledVector(side, sd * 0.03); on[2 + j][2].copy(Th).addScaledVector(fwd, 0.11).addScaledVector(up, 0.07).addScaledVector(side, -sd * 0.02); on[2 + j][3].copy(B).addScaledVector(side, sd * 0.045);
        const cr = A.ok ? A.crotch[j] : wd.copy(P).addScaledVector(fwd, 0.2).addScaledVector(up, -0.13);
        on[4 + j][0].copy(cr); on[4 + j][1].copy(cr).lerp(B, 0.35).addScaledVector(fwd, 0.02); on[4 + j][2].copy(cr).lerp(B, 0.7).addScaledVector(fwd, 0.015); on[4 + j][3].copy(B).addScaledVector(up, -0.035).addScaledVector(side, sd * 0.015);
      }
    }
    if (!A.ok) { mesh.visible = false; buckle.visible = false; return; }
    mesh.visible = true;
    // undone: lying loose on the seat (the shoulder straps down its back onto the cushion, the lap belts and crotch
    // straps across the cushion)
    for (const j of [0, 1]) { const sd = j === 0 ? 1 : -1, u = A.up, f = A.fwd, sv = A.side;
      off[j][0].copy(A.slot[j]); off[j][1].copy(A.slot[j]).addScaledVector(u, -0.18).addScaledVector(f, 0.03); off[j][2].copy(A.slot[j]).addScaledVector(u, -0.42).addScaledVector(f, 0.1); off[j][3].copy(A.slot[j]).addScaledVector(u, -0.5).addScaledVector(f, 0.26).addScaledVector(sv, -sd * 0.03);
      off[2 + j][0].copy(A.lap[j]); off[2 + j][1].copy(A.lap[j]).addScaledVector(f, 0.1).addScaledVector(u, 0.02); off[2 + j][2].copy(A.lap[j]).addScaledVector(f, 0.2).addScaledVector(u, 0.015).addScaledVector(sv, -sd * 0.03); off[2 + j][3].copy(A.lap[j]).addScaledVector(f, 0.28).addScaledVector(sv, -sd * 0.06);
      off[4 + j][0].copy(A.crotch[j]); off[4 + j][1].copy(A.crotch[j]).addScaledVector(f, 0.04).addScaledVector(u, 0.03); off[4 + j][2].copy(A.crotch[j]).addScaledVector(f, 0.09).addScaledVector(u, 0.03); off[4 + j][3].copy(A.crotch[j]).addScaledVector(f, 0.13).addScaledVector(u, 0.02); }
    const e = k * k * (3 - 2 * k), lift = Math.sin(Math.PI * e) * 0.1;
    const pts = [V(), V(), V(), V()];
    for (let s = 0; s < N; s++) {
      for (let q = 0; q < 4; q++) { pts[q].lerpVectors(off[s][q], b ? on[s][q] : off[s][q], b ? e : 0); if (q > 0 && s < 2) pts[q].addScaledVector(A.up, lift * (q / 3)); }
      for (let i = 0; i < M; i++) {
        const u = i / (M - 1); nm.copy(curve(pts, u)); const c = nm.clone();
        tg.copy(curve(pts, Math.min(1, u + 0.02))).sub(curve(pts, Math.max(0, u - 0.02))).normalize();
        // (the webbing lies flat on him: its width across his body)
        wd.copy(s < 2 ? A.side : s < 4 ? A.fwd : A.side); wd.addScaledVector(tg, -wd.dot(tg)).normalize().multiplyScalar(W / 2);
        const a = ((s * M + i) * 2) * 3; pos[a] = c.x - wd.x; pos[a + 1] = c.y - wd.y; pos[a + 2] = c.z - wd.z; pos[a + 3] = c.x + wd.x; pos[a + 4] = c.y + wd.y; pos[a + 5] = c.z + wd.z;
      }
    }
    g.attributes.position.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
    buckle.visible = true;
    if (b && e > 0.5) { buckle.position.copy(B).addScaledVector(fwd, 0.012); buckle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), fwd); }
    else { buckle.position.copy(off[2][3]).addScaledVector(A.up, 0.01); buckle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), A.up); }
  };
  return out;
}
export function seatedDriver(parent, mask) {
  const out = { mesh: null, ready: false, set: () => {} };
  SEATED.add(out);
  out.rebuild = () => {
    if (!out.mesh) return;
    const was = out.mesh; out.wasVisible = was.visible; was.removeFromParent(); for (const b of out.bones) b.removeFromParent();
    out.mesh = null; out.ready = false;
  };
  const tryBuild = () => {
    if (out.mesh) return true;
    const s = DRIVER_SEX, S = SH[s]; if (!S) return false;
    const look = outfit({ sex: s }, { look: 'driver' });
    const bones = S.D.bones.map((_, k) => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.userData.seatBone = k; parent.add(b); return b; });   // (numbered: a copy of the car, as the garage's, puts his body on its own copies)
    const skel = new THREE.Skeleton(bones, S.inv.map((m) => m.clone()));
    const mesh = new THREE.SkinnedMesh(S.lods[0], bodyMaterial(s, 1, look));     // (the near shape, drawn as clothed all over)
    mesh.material.userData.u.uShoes.value = 0; mesh.material.userData.u.uNoHands.value = 1;
    mesh.bind(skel, new THREE.Matrix4()); mesh.userData.seatBody = true; mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
    if (mask != null) mesh.layers.mask = mask;
    if (out.wasVisible !== undefined) mesh.visible = out.wasVisible;
    parent.add(mesh);
    out.collar = null;   // (no collar: taken off again on 30 Dec)
    out.mesh = mesh; out.S = S; out.bones = bones; out.look = look; out.ready = true;
    return true;
  };
  const I = () => out.S.idx;
  const q = new THREE.Quaternion(), m = new THREE.Matrix4(), sc = new THREE.Matrix4(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3();
  const P = Array.from({ length: 22 }, () => new THREE.Vector3()), Q = Array.from({ length: 22 }, () => new THREE.Quaternion()), K = new Float32Array(22).fill(1), AX = new Array(22).fill(1);
  const rest = (a, b) => out.S.J[b].clone().sub(out.S.J[a]);
  // a bone: at 'at', turned so its rest direction lies along 'dir', stretched to its length
  const along = (i, at, restDir, dir, front) => {
    P[i].copy(at);
    if (front) {   // (a full frame: along the limb, and a front to keep its twist right)
      by.copy(dir).normalize(); bz.copy(front).addScaledVector(by, -front.dot(by)).normalize(); bx.crossVectors(by, bz);
      const r = restDir.clone().normalize(), rz = new THREE.Vector3(0, 0, 1).addScaledVector(r, -r.z).normalize(), rx = new THREE.Vector3().crossVectors(r, rz);
      m.makeBasis(bx, by, bz); const mr = new THREE.Matrix4().makeBasis(rx, r, rz).transpose(); Q[i].setFromRotationMatrix(m.multiply(mr));
    } else Q[i].setFromUnitVectors(restDir.clone().normalize(), dir.clone().normalize());
    K[i] = dir.length() / Math.max(1e-6, restDir.length());
  };
  out.set = (T) => {
    if (!tryBuild()) return;

    const S = out.S, i = I(), J = S.J;
    // the trunk: hips to the collar, facing forward (the car's +z)
    const up = T.collar.clone().sub(T.hip), fwd = T.fwd || new THREE.Vector3(0, 0, 1);
    const trunkRest = rest(i.pelvis, i.neck_01);
    along(i.pelvis, T.hip, trunkRest, up, fwd);
    const tq = Q[i.pelvis], tk = K[i.pelvis];
    for (const n of ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'clavicle_r', 'root']) {
      const k = i[n]; if (k === undefined) continue;
      Q[k].copy(tq); K[k] = 1; P[k].copy(J[k]).sub(J[i.pelvis]).multiply(new THREE.Vector3(1, tk, 1)).applyQuaternion(tq).add(T.hip);
    }
    // the arms: shoulder, elbow, wrist, as the rig has them (hand straight on from the forearm)
    for (const [sd, L] of [['l', T.armL], ['r', T.armR]]) {
      if (!L) continue;
      const ua = i['upperarm_' + sd], la = i['lowerarm_' + sd], hn = i['hand_' + sd];
      // (the arm's front, as it was in the T-pose, is the side the elbow bends towards: towards the line from shoulder to wrist)
      const front = L.sh.clone().add(L.wr).multiplyScalar(0.5).sub(L.el); if (front.lengthSq() < 1e-6) front.set(0, 1, 0);
      along(ua, L.sh, rest(ua, la), L.el.clone().sub(L.sh), front);
      along(la, L.el, rest(la, hn), L.wr.clone().sub(L.el), front);
      Q[hn].copy(Q[la]); K[hn] = 1; P[hn].copy(L.wr);
    }
    // the legs: hip, knee, ankle; the foot along the pedal
    for (const [sd, L] of [['l', T.legL], ['r', T.legR]]) {
      if (!L) continue;
      const th = i['thigh_' + sd], ca = i['calf_' + sd], ft = i['foot_' + sd], bl = i['ball_' + sd];
      // (the knee cap: away from the line from hip to ankle)
      const front = L.kn.clone().sub(L.hip.clone().add(L.an).multiplyScalar(0.5)); if (front.lengthSq() < 1e-6) front.set(0, 1, 0);
      along(th, L.hip, rest(th, ca), L.kn.clone().sub(L.hip), front);
      along(ca, L.kn, rest(ca, ft), L.an.clone().sub(L.kn), front);
      along(ft, L.an, rest(ft, bl), L.toe.clone().setLength(rest(ft, bl).length()), null); K[ft] = 1;
      Q[bl].copy(Q[ft]); K[bl] = 1; P[bl].copy(J[bl]).sub(J[ft]).applyQuaternion(Q[ft]).add(L.an);
    }
    // each bone's matrix: placed, turned, stretched along its own rest direction
    for (let k = 0; k < out.bones.length; k++) {
      const b = out.bones[k], c = S.D.parents.indexOf(k), dir = c >= 0 ? J[c].clone().sub(J[k]).normalize() : new THREE.Vector3(0, 1, 0);
      const s = K[k];
      // (stretch along the bone: S = I + (s-1) d d^T)
      sc.set(1 + (s - 1) * dir.x * dir.x, (s - 1) * dir.x * dir.y, (s - 1) * dir.x * dir.z, 0,
        (s - 1) * dir.y * dir.x, 1 + (s - 1) * dir.y * dir.y, (s - 1) * dir.y * dir.z, 0,
        (s - 1) * dir.z * dir.x, (s - 1) * dir.z * dir.y, 1 + (s - 1) * dir.z * dir.z, 0, 0, 0, 0, 1);
      // (the skeleton's own inverse brings each point to its joint; this puts the joint where it goes)
      b.matrix.compose(P[k], Q[k], _one).multiply(sc);
      b.matrixWorldNeedsUpdate = true;
    }
    // (the face: calm, intent)
    out.look.mood.set(0.05, 0.1, 0.2, 0);
  };
  return out;
}
const _one = new THREE.Vector3(1, 1, 1);
