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

// Version stamp: goes up by one every time this file changes, so the game
// can tell if your browser loaded an old saved copy (see updates.js)
export const BUILD = 7;

const DIR = new URL('./people/', import.meta.url).href;
const DATA = {};         // the loaded files: body_m, body_f, hair_*
let ready = null;

// ------------------------------------------------------------ loading
async function bin(name) {
  const buf = await (await fetch(DIR + name + '.bin?v=4')).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const base = 4 + n, T = { float32: Float32Array, int8: Int8Array, uint8: Uint8Array, uint16: Uint16Array };
  const A = {};
  for (const [k, [off, dt, shape]] of Object.entries(head.arrays)) A[k] = new T[dt](buf, base + off, shape.reduce((a, b) => a * b, 1));
  return { ...head, A };
}
const HAIR = { m: ['short', 'buzz', 'short', 'buzz'], f: ['long', 'buns', 'buzzf', 'long'] };
const HAIR_TEX = { short: 1, buzz: 1, beard: 1, buzzf: 1, long: 2, buns: 2 };
export function loadHumans() {
  if (ready) return ready;
  ready = (async () => {
    const names = ['body_m', 'body_f', 'hair_short', 'hair_buzz', 'hair_beard', 'hair_long', 'hair_buns', 'hair_buzzf'];
    const got = await Promise.all(names.map(bin));
    names.forEach((n, i) => { DATA[n] = got[i]; });
    for (const s of ['m', 'f']) prepare(s);
    return true;
  })();
  return ready;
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
  }
  g.setIndex(new THREE.BufferAttribute(A[p + 'idx'], 1));
  g.computeBoundingSphere();
  return g;
}
function prepare(s) {
  const D = DATA['body_' + s], A = D.A;
  const J = D.joints.map((j) => new THREE.Vector3(j[0], j[1], j[2]));
  const idx = Object.fromEntries(D.bones.map((b, i) => [b, i]));
  // the arms made as long as the old figures' (0.29 m a bone), so what they hold sits in their hands
  const off = J.map((j, i) => (D.parents[i] < 0 ? j.clone() : j.clone().sub(J[D.parents[i]])));
  for (const side of ['l', 'r']) for (const b of ['lowerarm_', 'hand_']) off[idx[b + side]].setLength(0.29);
  SH[s] = {
    D, J, idx, off,
    lods: [geo(A, 'l0_', true), geo(A, 'l1_', false), geo(A, 'l2_', false)], shell: geo(A, 'sh_', false),
    eyes: geo(A, 'eyes_', true), brows: geo(A, 'brows_', false),
    inv: J.map((j) => new THREE.Matrix4().makeTranslation(-j.x, -j.y, -j.z)),
    // (where the clothes' vest sits, and the reflective bands, measured on this body)
    vest: [J[idx.pelvis].y + 0.08, J[idx.spine_03].y + 0.12], neck: J[idx.neck_01].y,
    headC: J[idx.Head].clone().add(new THREE.Vector3(0, 0.07, 0.02)),
  };
  for (const h of HAIR[s].concat(s === 'm' ? ['beard'] : [])) if (!SH['hair_' + h]) SH['hair_' + h] = geo(DATA['hair_' + h].A, '', true);
}

// ------------------------------------------------------------ the clothes: one material, coloured by body zone
// zones: 0 face and neck (skin), 1 torso, 2 arms, 3 legs, 4 feet, 5 hands
const CLOTH_VS = /* glsl */`
attribute float aZone; attribute float aPuff;
uniform vec2 uVest; uniform float uVestOn; uniform float uHelmet; uniform vec3 uHeadC; uniform float uNeckY; uniform float uFirst; uniform float uUnder; uniform float uLayer;
varying vec3 vZa; varying vec3 vZb; varying float vRestY; varying float vRestX;`;
const CLOTH_FS = /* glsl */`
uniform vec3 uCol[6]; uniform vec3 uSkin; uniform vec3 uVestCol; uniform vec2 uVest; uniform float uVestOn; uniform float uBands; uniform float uHands; uniform float uTex; uniform float uLayer; uniform float uUnder;
varying vec3 vZa; varying vec3 vZb; varying float vRestY; varying float vRestX;
float clothK = 0.0;`;
function bodyMaterial(s, lod, look) {
  const S = SH[s];
  // (lod 'shell': the clothes, over the near body)
  const m = new THREE.MeshStandardMaterial({ map: lod === 0 ? tex(`skin_${s}_${look.dark ? 'dark' : 'light'}.jpg`) : null, roughness: 0.8 });
  const U = m.userData.u = {
    uCol: { value: look.cols }, uSkin: { value: look.skin }, uVestCol: { value: new THREE.Color(0xd8f22a) }, uVest: { value: new THREE.Vector2(...S.vest) },
    uVestOn: { value: look.vest ? 1 : 0 }, uHelmet: { value: look.helmet ? 1 : 0 }, uFirst: { value: 0 }, uUnder: { value: lod === 0 ? 1 : 0 }, uLayer: { value: lod === 'vest' ? 2 : lod === 'shell' ? 1 : 0 }, uNeckY: { value: S.neck }, uHeadC: { value: S.headC }, uBands: { value: look.bands ? 1 : 0 }, uHands: { value: look.gloves ? 0 : 1 }, uTex: { value: lod === 0 ? 1 : 0 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + CLOTH_VS)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // (each zone as its own amount, blended across the triangle: wherever any cloth reaches, it's cloth, so skin never shows at a cuff or collar)
        vZa = vec3(float(aZone > 0.5 && aZone < 1.5), float(aZone > 1.5 && aZone < 2.5), float(aZone > 2.5 && aZone < 3.5));
        vZb = vec3(float(aZone > 3.5 && aZone < 4.5), float(aZone > 4.5), float(aZone < 0.5));
        vRestY = position.y; vRestX = position.x;
        // under a helmet: the head drawn smaller, all of it inside the shell
        if (uHelmet > 0.5 && aZone < 0.5 && position.y > uNeckY + 0.03) transformed = uHeadC + (transformed - uHeadC) * 0.78;
        // seen from inside (first person): the head and neck folded away to the base of the neck, so the camera, where the eyes were, looks out cleanly
        if (uFirst > 0.5 && aZone < 0.5 && position.y > uNeckY - 0.04) transformed = vec3(0.0, uNeckY - 0.04, position.z * 0.3);
        // loose clothes: out from the body; the vest further out still, over the overalls
        float puff = aPuff * 0.001;
        // (the near body, under its clothes: everything the clothes cover drawn well inside them, so no skin ever shows through)
        if (uUnder > 0.5 && aZone > 0.5 && aZone < 3.5) puff = -0.02;
        // (no collar: the clothes lie flat against the neck, easing out over the shoulders and chest)
        if (aZone > 0.5 && aZone < 1.5) puff *= smoothstep(uNeckY + 0.01, uNeckY - 0.13, position.y);
        // (the hi-vis vest: its own layer, worn over the overalls; far off it's just painted on)
        if (uLayer > 1.5) puff += 0.013;
        else if (uLayer < 0.5 && uUnder < 0.5 && aZone > 0.5 && aZone < 1.5 && uVestOn > 0.5 && position.y > uVest.x && position.y < uVest.y) puff += 0.008;
        transformed += normal * puff;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + CLOTH_FS)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { float handsC = uHands > 0.5 ? 0.0 : vZb.y;       // (gloves are clothing; bare hands are skin)
          int z = 0; float best = 0.001;
          if (vZa.x > best) { best = vZa.x; z = 1; } if (vZa.y > best) { best = vZa.y; z = 2; } if (vZa.z > best) { best = vZa.z; z = 3; }
          if (vZb.x > best) { best = vZb.x; z = 4; } if (handsC > best) { best = handsC; z = 5; }
          bool skin = z == 0;
          if (!skin) {
            vec3 c = uCol[z];
            // the vest: over the chest and back, hi-vis, with two silver bands round it
            // (the vest layer: only its own part, cut clean at its hem, its neck and round the arms)
            if (uLayer > 1.5 && (z != 1 || vRestY < uVest.x || vRestY > uVest.y)) discard;
            bool vestHere = uLayer > 1.5 || (uLayer < 0.5 && uUnder < 0.5 && uVestOn > 0.5 && z == 1 && vRestY > uVest.x && vRestY < uVest.y);
            if (vestHere) {
              c = uVestCol;
              float t = (vRestY - uVest.x) / (uVest.y - uVest.x);
              if (abs(t - 0.25) < 0.06 || abs(t - 0.62) < 0.06) { c = vec3(0.82, 0.84, 0.85); clothK = -1.0; }
            }
            // bands round the lower legs
            if (z == 3 && uBands > 0.5 && vRestY > 0.26 && vRestY < 0.31) { c = vec3(0.82, 0.84, 0.85); clothK = -1.0; }
            // (a little unevenness in the cloth: creases, wear)
            float n = fract(sin(dot(floor(vec2(vRestX, vRestY) * 40.0), vec2(12.9898, 78.233))) * 43758.5453);
            diffuseColor.rgb = c * (0.94 + 0.08 * n);
            if (clothK == 0.0) clothK = 1.0;
          } else if (uTex < 0.5) diffuseColor.rgb = uSkin;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (clothK > 0.5) roughnessFactor = 0.88; else if (clothK < -0.5) roughnessFactor = 0.3; else roughnessFactor = 0.62;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (clothK < -0.5) totalEmissiveRadiance += vec3(0.05);`);
  };
  m.customProgramCacheKey = () => 'tt-human-' + lod;
  return m;
}

// ------------------------------------------------------------ dressing a person
const SKINS = { light: [0xe0b394, 0xd6a27f, 0xc99a7a], dark: [0x8a5a3c, 0x6e4630, 0x5a3826] };
const HAIRCOL = [0x1b1410, 0x2d1f16, 0x4a3222, 0x7a5a3a, 0xb8955f, 0x8a8680];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const _q = new THREE.Quaternion(), _qa = new THREE.Quaternion();
const QL = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);   // (a T-posed left arm, turned to hang)
const QR = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);

// what they wear, from the old figure's materials and look
function outfit(p, mats) {
  const look = mats.look || 'crew';
  const suit = (mats.suits?.[0]?.color || new THREE.Color(0x444444)).clone();
  const boot = (mats.boot?.color || new THREE.Color(0x18191b)).clone();
  const glove = (mats.glove?.color || new THREE.Color(0x222222)).clone();
  const dark = Math.random() < 0.4;
  const skin = new THREE.Color(pick(dark ? SKINS.dark : SKINS.light));
  const o = { look, dark, skin, vest: look === 'marshal', bands: look === 'marshal' || look === 'medic', gloves: look === 'crew' || look === 'driver',
    helmet: look === 'crew' || look === 'driver', cap: (look === 'marshal' && Math.random() < 0.55) || look === 'camera' };
  // overalls, long sleeves and long trousers all in the suit; boots; gloves (or bare hands)
  o.cols = [skin.clone(), suit.clone(), suit.clone(), suit.clone(), boot, glove];
  if (look === 'camera') { o.cols[3] = new THREE.Color(0x2a2c30); }
  return o;
}

export function dress(p) {
  const mats = p.mats; if (!mats || p.body || mats.look === 'driver') return;     // (drivers keep their printed suits for now)
  const s = p.sex || (p.sex = Math.random() < 0.38 ? 'f' : 'm');
  const S = SH[s]; if (!S) return;
  const look = outfit(p, mats);
  // the old body: out of sight (what's held, the helmet and visor stay)
  const keep = new Set([mats.helmet, mats.visor].filter(Boolean));
  const old = [];
  p.root.traverse((o) => { if ((o.isMesh || o.isSkinnedMesh) && !keep.has(o.material)) { o.layers.disableAll(); old.push(o); } });
  // the skeleton: each bone at its joint, square to the world at rest
  const bones = S.D.bones.map(() => new THREE.Bone());
  bones.forEach((b, i) => { b.position.copy(S.off[i]); const par = S.D.parents[i]; if (par >= 0) bones[par].add(b); });
  const rig = new THREE.Group(); rig.add(bones[0]); p.root.add(rig);
  const skel = new THREE.Skeleton(bones, S.inv.map((m) => m.clone()));
  const meshes = S.lods.map((g, lod) => {
    const m = new THREE.SkinnedMesh(g, bodyMaterial(s, lod, look));
    m.bind(skel, new THREE.Matrix4()); m.castShadow = lod < 2; m.receiveShadow = lod === 0; m.frustumCulled = false; m.visible = false;
    rig.add(m); return m;
  });
  // the clothes: their own shape, over the near body
  const shell = new THREE.SkinnedMesh(S.shell, bodyMaterial(s, 'shell', look));
  shell.bind(skel, new THREE.Matrix4()); shell.castShadow = true; shell.receiveShadow = true; shell.frustumCulled = false; shell.visible = false;
  rig.add(shell);
  // the hi-vis vest, over the overalls: its own piece (the clothes' chest and back, between its hem and its neck)
  let vest = null;
  if (look.vest) {
    vest = new THREE.SkinnedMesh(vestGeo(S), bodyMaterial(s, 'vest', look));
    vest.bind(skel, new THREE.Matrix4()); vest.castShadow = true; vest.frustumCulled = false; vest.visible = false;
    rig.add(vest);
  }
  // on the head: eyes, brows, hair, a cap
  const head = bones[S.idx.Head], onHead = [];
  const hairCol = new THREE.Color(pick(HAIRCOL));
  if (!look.helmet) {
    const eyes = new THREE.Mesh(S.eyes, eyeMat()); head.add(eyes); onHead.push(eyes);
    const brows = new THREE.Mesh(S.brows, new THREE.MeshStandardMaterial({ color: hairCol.clone().multiplyScalar(0.8), roughness: 0.9 })); head.add(brows); onHead.push(brows);
  }
  if (!look.helmet) {
    const style = look.cap ? (s === 'm' ? 'buzz' : 'buzzf') : pick(HAIR[s]);     // (a cap only over cropped hair: nothing pokes through it)
    const hm = new THREE.Mesh(SH['hair_' + style], hairMat(style, hairCol)); head.add(hm); onHead.push(hm);
    if (s === 'm' && Math.random() < 0.25) { const b = new THREE.Mesh(SH.hair_beard, hairMat('beard', hairCol)); head.add(b); onHead.push(b); }
    if (look.cap) { const c = capMesh(s, mats.cap?.color || (Math.random() < 0.5 ? new THREE.Color(0xff7a12) : new THREE.Color(0x1d1f24))); head.add(c); onHead.push(c); }
  }
  for (const o of onHead) { o.castShadow = true; o.layers.enableAll(); }
  // the old head's helmet goes on the new head, where the old head was
  if (look.helmet) p.root.traverse((o) => { if (o.isMesh && keep.has(o.material)) o.layers.enableAll(); });
  p.body = { s, S, bones, rig, skel, meshes, shell, vest, onHead, old, lod: -1, n: 0 };
}
// the vest's shape: the clothes' triangles round the chest and back (with a little spare; the shader cuts the exact edge)
function vestGeo(S) {
  if (S.vestGeo) return S.vestGeo;
  const g = S.shell, P = g.attributes.position.array, Z = g.attributes.aZone.array, I = g.index.array, keep = [];
  for (let t = 0; t < I.length; t += 3) {
    let ok = true;
    for (let k = 0; k < 3; k++) { const v = I[t + k], y = P[v * 3 + 1]; if (Z[v] !== 1 || y < S.vest[0] - 0.05 || y > S.vest[1] + 0.05) { ok = false; break; } }
    if (ok) keep.push(I[t], I[t + 1], I[t + 2]);
  }
  const v = g.clone(); v.setIndex(keep);
  return (S.vestGeo = v);
}
let _eye = null;
function eyeMat() { return _eye || (_eye = new THREE.MeshStandardMaterial({ map: tex('eyes.png'), roughness: 0.25 })); }
const _hair = {};
function hairMat(style, col) {
  const k = style + col.getHexString();
  return _hair[k] || (_hair[k] = new THREE.MeshStandardMaterial({ map: tex(`hair${HAIR_TEX[style]}.jpg`), color: col.clone().multiplyScalar(2.2), roughness: 0.75, side: THREE.DoubleSide }));
}
const _caps = {};
function capMesh(s, col) {
  const k = s + col.getHexString();
  let g = _caps['g' + s];
  if (!g) {
    // a crown over the top of the head and a brim out the front (sized to each body's head)
    const r = s === 'm' ? 0.112 : 0.104, up = s === 'm' ? 0.105 : 0.095;
    const crown = new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, 1.25).scale(0.96, 0.82, 1.06).translate(0, up, 0.005);
    const brim = new THREE.CylinderGeometry(r * 0.86, r * 0.86, 0.01, 16, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 0.95).translate(0, up + 0.02, r * 0.62);
    g = _caps['g' + s] = mergeTwo(crown, brim);
  }
  return new THREE.Mesh(g, _caps[k] || (_caps[k] = new THREE.MeshStandardMaterial({ color: col, roughness: 0.8 })));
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
  for (const m of [...B.meshes, B.shell, ...(B.vest ? [B.vest] : [])]) m.material.userData.u.uFirst.value = on ? 1 : 0;
  for (const h of B.onHead) h.layers[on ? 'disableAll' : 'enableAll']();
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
    D[I[c]].copy(D[I[t]]).multiply(p[kn].quaternion); D[I[f]].copy(D[I[c]]); D[I[bl]].copy(D[I[c]]);
  }
  // each bone: its turn, relative to its parent's
  const par = S.D.parents;
  for (let i = 0; i < b.length; i++) {
    if (par[i] < 0) b[i].quaternion.copy(D[i]);
    else b[i].quaternion.copy(_qa.copy(D[par[i]]).invert()).multiply(D[i]);
  }
  // (the pelvis where the old hips are)
  b[0].position.set(p.hips.position.x, p.hips.position.y + (S.J[0].y - 0.95), p.hips.position.z + S.J[0].z);
}

// how near each detail level reaches; past the last, not drawn at all
const NEAR = [26, 75, 260];
let frame = 0;
export function updateHumans(camera, Person, quality = 1) {
  frame++;
  _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  let full = 0;
  for (const p of Person.all) {
    if (!p.body) { if (SH.m && p.mats) dress(p); if (!p.body) continue; }
    const B = p.body;
    // (not out there, or hidden: nothing to do)
    let o = p.root, shown = !!p.root.parent; while (o && shown) { if (!o.visible) shown = false; o = o.parent; }
    p.root.getWorldPosition(_p);
    const d = shown ? _p.distanceTo(camera.position) : Infinity;
    _s.center.copy(_p).setY(_p.y + 0.9); _s.radius = 1.4;
    const inView = shown && _f.intersectsSphere(_s);
    let lod = !inView ? -1 : d < NEAR[0] * quality && full < 14 ? 0 : d < NEAR[1] * quality ? 1 : d < NEAR[2] * quality ? 2 : -1;
    if (lod === 0) full++;
    if (lod !== B.lod) {
      B.meshes.forEach((m, i) => { m.visible = i === lod; });
      B.shell.visible = lod === 0; if (B.vest) B.vest.visible = lod === 0;
      for (const h of B.onHead) h.visible = lod === 0 || lod === 1;
      B.lod = lod;
    }
    if (lod < 0) continue;
    // far off: the bones moved every third frame (no one can tell)
    if (lod === 2 && (frame + (B.n = B.n || (Math.random() * 3) | 0)) % 3) continue;
    pose(p);
  }
}
