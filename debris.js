// =====================================================================
// DEBRIS: what flies out when the engine blows.
//   - A shower of sparks that bounce off the tarmac and cool from
//     white-yellow to orange, plus a split-second orange flash
//   - Jagged chunks of metal that bounce and skitter to a stop
//   - A blown piston that lands on its side and rolls away
//   - A snapped piece of camshaft that tumbles on its lobes
// The metal stays where it lands until the car is reset.
// =====================================================================

import * as THREE from 'three';
import { airAt } from './wake.js';
const _sAir = new THREE.Vector3();
import { groundAt } from './ground.js';

// How steeply the ground rises towards +x and +z at a point (rise per metre)
function slopeAt(x, z) {
  const e = 0.3;
  return [(groundAt(x + e, z) - groundAt(x - e, z)) / (2 * e), (groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e)];
}

// Version stamp: goes up by one every time this file changes, so the game
// can tell if your browser loaded an old saved copy (see updates.js)
export const BUILD = 9;

const GRAVITY = 9.81;
const rand = (a, b) => a + Math.random() * (b - a);

// --- Sparks: tiny glowing points, added together so they glow ---
// --- Sparks: each one a glowing orb with a short tail dragging behind it,
// all of them drawn at once (one instanced quad each). The quad runs from the
// tail end to the head in the view and is shaded as a soft capsule: a bright
// round head, the tail thinning and fading behind it ---
const sparkVertex = /* glsl */ `
  attribute vec2 corner;        // (along: -1 tail .. 1 head, across: -1 .. 1)
  attribute vec3 iHead;
  attribute vec3 iTail;
  attribute float aHeat;
  attribute float aSize;        // the orb's radius (m)
  varying float vHeat;
  varying vec2 vC;              // (along, in radii from the tail's centre; across, -1 .. 1)
  varying float vLen;           // the tail's length, in radii
  void main() {
    vHeat = aHeat;
    vec4 h = modelViewMatrix * vec4(iHead, 1.0);
    vec4 t = modelViewMatrix * vec4(iTail, 1.0);
    vec2 d = h.xy - t.xy;
    float L = length(d);
    vec2 ax = L > 1e-5 ? d / L : vec2(1.0, 0.0);
    vec2 ac = vec2(-ax.y, ax.x);
    float r = aHeat > 0.0 ? aSize : 0.0;
    vLen = L / max(r, 1e-5);
    float u = corner.x * 0.5 + 0.5;                     // (0 at the tail, 1 at the head)
    vec4 p = mix(t, h, u);
    p.xy += ax * corner.x * r + ac * corner.y * r;      // (a radius past each end, a radius either side)
    vC = vec2(u * vLen + corner.x, corner.y);
    gl_Position = projectionMatrix * p;
  }
`;
const sparkFragment = /* glsl */ `
  varying float vHeat;
  varying vec2 vC;
  varying float vLen;
  void main() {
    if (vHeat <= 0.0) discard;
    // the head: a round glowing orb; the tail: a soft line behind it, fading to nothing
    float dh = length(vec2(vC.x - vLen, vC.y));
    float orb = pow(max(0.0, 1.0 - dh), 2.0);
    float along = clamp(vC.x / max(vLen, 1e-3), 0.0, 1.0);
    float tail = (vC.x < vLen ? pow(max(0.0, 1.0 - abs(vC.y)), 2.0) : 0.0) * along * along * 0.55;
    float glow = max(orb, tail);
    if (glow < 0.01) discard;
    // Hot sparks are white-yellow, cooling ones go orange then deep red
    vec3 hot = vec3(1.0, 0.95, 0.75);
    vec3 warm = vec3(1.0, 0.55, 0.12);
    vec3 cool = vec3(0.7, 0.12, 0.02);
    vec3 col = vHeat > 0.5 ? mix(warm, hot, (vHeat - 0.5) * 2.0) : mix(cool, warm, vHeat * 2.0);
    gl_FragColor = vec4(col * glow * 2.6, glow * vHeat);
  }
`;

// --- Shapes for the bigger pieces ---
function makePiston(material) {
  // A piston: the crown and skirt as one short cylinder, with the gudgeon
  // pin poking through the side. 87 mm across, like the real engine.
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.0435, 0.0425, 0.065, 20), material);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.006, 20), material);
  crown.position.y = 0.033;
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.095, 10), material);
  pin.rotation.z = Math.PI / 2;
  pin.position.y = -0.008;
  g.add(body, crown, pin);
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}

function makeCamshaftChunk(material) {
  // A snapped length of camshaft: a steel rod with egg-shaped lobes
  const g = new THREE.Group();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 10), material);
  g.add(rod);
  for (const [y, turn] of [[-0.06, 0], [-0.015, 1.9], [0.04, 3.7]]) {
    const lobe = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.016, 14), material);
    lobe.scale.set(1.4, 1, 1);                // egg-shaped
    lobe.position.set(Math.cos(turn) * 0.006, y, Math.sin(turn) * 0.006);
    lobe.rotation.y = turn;
    g.add(lobe);
  }
  // The jagged snapped end
  const snap = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.02, 6), material);
  snap.position.y = 0.11;
  g.add(snap);
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}

// --- Eight recognisable broken engine parts ---
// Each is built lying flat (long side along x, thin side up), so once it
// lands it can settle naturally onto the tarmac. restHeight: how high its
// centre sits when lying flat.
function shadow(g) {
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}

function makeConRod(steel) {
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.016), steel);
  const bigEnd = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.008, 6, 16), steel);
  bigEnd.rotation.x = Math.PI / 2;
  bigEnd.position.x = 0.07;
  const smallEnd = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.006, 6, 14), steel);
  smallEnd.rotation.x = Math.PI / 2;
  smallEnd.position.x = -0.065;
  g.add(beam, bigEnd, smallEnd);
  return { obj: shadow(g), radius: 0.035, restHeight: 0.009 };
}

function makeValve(steel) {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.1, 8), steel);
  stem.rotation.z = Math.PI / 2;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.006, 0.006, 16), steel);
  head.rotation.z = Math.PI / 2;
  head.position.x = 0.052;
  g.add(stem, head);
  return { obj: shadow(g), radius: 0.017, restHeight: 0.006 };
}

function makeValveSpring(steel) {
  // A little coil: a tube following a helix
  class Helix extends THREE.Curve {
    getPoint(t, out = new THREE.Vector3()) {
      const a = t * Math.PI * 2 * 6;   // 6 turns
      return out.set(t * 0.042 - 0.021, Math.sin(a) * 0.013, Math.cos(a) * 0.013);
    }
  }
  const coil = new THREE.Mesh(new THREE.TubeGeometry(new Helix(), 90, 0.0018, 5, false), steel);
  return { obj: shadow(coil), radius: 0.016, restHeight: 0.015 };
}

function makeBolt(steel) {
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 6), steel);
  head.rotation.z = Math.PI / 2;
  head.position.x = -0.022;
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.045, 8), steel);
  shank.rotation.z = Math.PI / 2;
  g.add(head, shank);
  return { obj: shadow(g), radius: 0.012, restHeight: 0.008 };
}

function makeNut(steel) {
  const nut = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.004, 4, 6), steel);
  nut.rotation.x = Math.PI / 2;   // lying flat
  const g = new THREE.Group();
  g.add(nut);
  return { obj: shadow(g), radius: 0.01, restHeight: 0.004 };
}

function makeBlockShard(alloy) {
  // A jagged lump of the engine block's aluminium casing
  const shard = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), alloy);
  shard.scale.set(0.05, 0.022, 0.035);
  const g = new THREE.Group();
  g.add(shard);
  return { obj: shadow(g), radius: 0.04, restHeight: 0.02 };
}

function makeBracket(steel) {
  // A bent steel bracket, torn off its mounting
  const g = new THREE.Group();
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.004, 0.026), steel);
  a.position.x = -0.028;
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.004, 0.026), steel);
  b.position.set(0.018, 0.014, 0);
  b.rotation.z = 0.7;   // bent up
  g.add(a, b);
  return { obj: shadow(g), radius: 0.03, restHeight: 0.002 };
}

function makePistonRing(steel) {
  // A snapped piston ring: most of a thin circle
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.0018, 4, 32, Math.PI * 1.55), steel);
  ring.rotation.x = Math.PI / 2;   // lying flat
  const g = new THREE.Group();
  g.add(ring);
  return { obj: shadow(g), radius: 0.03, restHeight: 0.002 };
}

function makeRockerArm(steel) {
  // A rocker arm: a short bar that's thicker in the middle, with a pad at
  // one end and an adjuster screw at the other
  const g = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.009, 0.012), steel);
  const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.016, 12), steel);
  boss.rotation.x = Math.PI / 2;
  const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.016, 6), steel);
  screw.position.set(0.024, 0.006, 0);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.006, 0.012), steel);
  pad.position.set(-0.026, -0.005, 0);
  g.add(bar, boss, screw, pad);
  return { obj: shadow(g), radius: 0.028, restHeight: 0.008 };
}

function makeSpringRetainer(steel) {
  // A valve spring retainer: a small dished washer with a hole
  const g = new THREE.Group();
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.009, 0.006, 16, 1, true), steel);
  cap.material = steel;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0125, 0.0018, 4, 16), steel);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.003;
  g.add(cap, rim);
  return { obj: shadow(g), radius: 0.014, restHeight: 0.003 };
}

function makeSumpPiece(alloy) {
  // A torn piece of the oil pan (sump): a bent sheet with a flange along one edge
  const g = new THREE.Group();
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.003, 0.07), alloy);
  sheet.rotation.z = 0.12;
  const flange = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.004), alloy);
  flange.position.set(0, 0.01, 0.035);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.018, 0.06), alloy);
  lip.position.set(-0.054, 0.008, 0);
  lip.rotation.z = -0.4;
  g.add(sheet, flange, lip);
  return { obj: shadow(g), radius: 0.06, restHeight: 0.004 };
}

// Which way is backwards for a spark: against the car's motion when it's made
// (its heading's back if it's hardly moving)
function backwards(carVel, fx, fz) {
  const vx = carVel ? carVel.x : 0, vz = carVel ? carVel.z : 0, v = Math.hypot(vx, vz);
  return v > 1 ? [-vx / v, -vz / v] : [-fx, -fz];
}

export class EngineDebris {
  constructor(scene, { maxSparks = 220, chunkCount = 12 } = {}) {
    this.scene = scene;
    this.maxSparks = maxSparks;

    // Sparks
    this.sparkPos = new Float32Array(maxSparks * 3);
    this.sparkVel = new Float32Array(maxSparks * 3);
    this.sparkHeat = new Float32Array(maxSparks);
    this.sparkSize = new Float32Array(maxSparks);
    this.sparkLife = new Float32Array(maxSparks);
    this.sparkNext = 0;     // which spark slot is used next (must start at 0, or
                            // sparks made before an engine failure go nowhere)
    this.sparkStream = 0;
    // (where each spark's head and tail are, for drawing)
    this.headPos = new Float32Array(maxSparks * 3);
    this.trailPos = new Float32Array(maxSparks * 3);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('corner', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.posAttr = new THREE.InstancedBufferAttribute(this.headPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.trailPosAttr = new THREE.InstancedBufferAttribute(this.trailPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.heatAttr = new THREE.InstancedBufferAttribute(this.sparkHeat, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iHead', this.posAttr);
    geo.setAttribute('iTail', this.trailPosAttr);
    geo.setAttribute('aHeat', this.heatAttr);
    geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(this.sparkSize, 1));
    geo.instanceCount = maxSparks;
    this.sparkMat = new THREE.ShaderMaterial({
      vertexShader: sparkVertex,
      fragmentShader: sparkFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparks = new THREE.Mesh(geo, this.sparkMat);
    this.sparks.frustumCulled = false;
    this.sparks.layers.set(1);          // (with the other see-through effects: no blobs in the sun rays)
    scene.add(this.sparks);

    // The flash: a brief orange light at the engine
    this.flash = new THREE.PointLight(0xff8a2a, 0, 9, 2);
    scene.add(this.flash);
    this.flashTime = 0;

    // Metal: jagged chunks (instanced), a piston and a camshaft piece
    const steel = new THREE.MeshStandardMaterial({ color: 0x55585e, metalness: 0.85, roughness: 0.45 });
    const scorched = new THREE.MeshStandardMaterial({ color: 0x3a3632, metalness: 0.7, roughness: 0.6 });
    const alloy = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, metalness: 0.9, roughness: 0.3 });
    this.chunkCount = chunkCount;
    // Fresh-broken metal: bright and shiny, so the chunks stand out on dark tarmac
    const bare = new THREE.MeshStandardMaterial({ color: 0xa9adb3, metalness: 0.95, roughness: 0.28 });
    this.chunkMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), bare, chunkCount);
    this.chunkMesh.castShadow = true;
    // The chunks fly all over the place, so never skip drawing them (the 3D
    // library only works out where a group like this is once, at the start)
    this.chunkMesh.frustumCulled = false;
    this.chunkMesh.count = 0;
    this.chunkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.chunkMesh);

    this.piston = makePiston(alloy);
    this.cam = makeCamshaftChunk(scorched);
    this.piston.visible = false;
    this.cam.visible = false;
    scene.add(this.piston, this.cam);

    this.parts = [
      makeConRod(steel), makeValve(steel), makeValveSpring(steel), makeBolt(steel),
      makeNut(steel), makeBlockShard(alloy), makeBracket(scorched), makePistonRing(steel),
      makeRockerArm(steel), makeSpringRetainer(steel), makeSumpPiece(scorched),
    ];
    for (const part of this.parts) {
      part.obj.visible = false;
      scene.add(part.obj);
    }

    this.pieces = [];   // every flying/rolling bit of metal
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._axis = new THREE.Vector3();
  }

  setViewport() { }      // (the sparks are sized in metres now: nothing to do)

  // The engine just blew. origin: engine bay (world), carVel: the car's velocity,
  // heading: which way the car faces
  burst(origin, carVel, heading) {
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const lx = fz, lz = -fx;   // the car's left

    // Sparks: a big first burst, then a stream for a while as the engine
    // grinds itself apart (see update)
    this.sparkStream = 1.6;
    this.sparkNext = 0;
    for (let i = 0; i < Math.floor(this.maxSparks * 0.55); i++) this.spawnSpark(origin, carVel, heading, 1);
    this.sparks.geometry.attributes.aSize.needsUpdate = true;

    this.flash.position.copy(origin);
    this.flashTime = 0.18;

    // Metal: flung out of the sides, up and forwards
    this.clearMetal();
    const fling = (speedOut, up) => {
      const side = Math.random() < 0.5 ? -1 : 1;
      return new THREE.Vector3(
        carVel.x * 0.85 + lx * side * speedOut + fx * rand(-0.6, 1.2),
        up,
        carVel.z * 0.85 + lz * side * speedOut + fz * rand(-0.6, 1.2),
      );
    };
    const spin = (n) => new THREE.Vector3(rand(-n, n), rand(-n, n), rand(-n, n));

    // Up to 25 pieces in all: the named parts, plus a random number of chunks
    const chunks = Math.max(4, Math.round(this.chunkCount * rand(0.55, 1)));
    for (let i = 0; i < chunks; i++) {
      const size = rand(0.02, 0.025);   // 4-5 cm across: about half a piston
      this.pieces.push({
        kind: 'chunk', index: i, size, radius: size * 0.8,
        pos: new THREE.Vector3(origin.x, origin.y, origin.z),
        vel: fling(rand(0.8, 2.4), rand(1.5, 3.5)),
        rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6))),
        ang: spin(25), bounce: 0.35, rolls: false, resting: false,
        stretch: new THREE.Vector3(rand(0.85, 1.25), rand(0.6, 0.95), rand(0.85, 1.15)),   // jagged, uneven shapes
      });
    }
    this.chunkMesh.count = chunks;

    this.piston.visible = true;
    this.pieces.push({
      kind: 'piston', obj: this.piston, radius: 0.0435,
      pos: new THREE.Vector3(origin.x, origin.y, origin.z),
      vel: fling(rand(1.2, 2.2), rand(2, 3)),
      rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6))),
      ang: spin(18), bounce: 0.3, rolls: true, rollRadius: 0.0435,
      curve: rand(-0.6, 0.6),   // pistons roll in a gentle curve (slightly tapered)
      rolling: false, rollAngle: 0, resting: false,
    });

    // The eleven broken parts
    for (const part of this.parts) {
      part.obj.visible = true;
      this.pieces.push({
        kind: 'part', obj: part.obj, radius: part.radius, restHeight: part.restHeight,
        pos: new THREE.Vector3(origin.x, origin.y, origin.z),
        vel: fling(rand(0.8, 2.4), rand(1.8, 3.8)),
        rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6))),
        ang: spin(20), bounce: 0.3, rolls: false, resting: false,
        // the way it ends up lying: flat, facing a random direction
        flat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand(0, Math.PI * 2)),
      });
    }

    this.cam.visible = true;
    this.pieces.push({
      kind: 'cam', obj: this.cam, radius: 0.02,
      pos: new THREE.Vector3(origin.x, origin.y, origin.z),
      vel: fling(rand(1, 2), rand(2, 3.5)),
      rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6))),
      ang: spin(22), bounce: 0.25, rolls: true, rollRadius: 0.02,
      lumpy: true,   // the lobes make it roll awkwardly
      curve: rand(-1.5, 1.5), rolling: false, rollAngle: 0, resting: false,
    });
  }

  // One spark, thrown mostly out of the sides and down onto the road
  spawnSpark(origin, carVel, heading, strength) {
    const i = this.sparkNext;
    this.sparkNext = (this.sparkNext + 1) % this.maxSparks;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const lx = fz, lz = -fx;
    const side = Math.random() < 0.5 ? -1 : 1;
    const out = rand(3, 9) * strength;
    const [bx, bz] = backwards(carVel, fx, fz), back = rand(1, 5) * strength;
    this.sparkPos.set([origin.x + rand(-0.2, 0.2), origin.y - rand(0.1, 0.35), origin.z + rand(-0.2, 0.2)], i * 3);
    this.sparkVel.set([
      bx * back + lx * side * out,
      rand(-1, 6) * strength,
      bz * back + lz * side * out,
    ], i * 3);
    this.sparkLife[i] = rand(0.35, 0.9);     // real sparks burn out fast
    this.sparkHeat[i] = 1;
    this.sparkSize[i] = rand(0.022, 0.04);   // a small glowing orb, its tail dragging behind
  }

  // A spark from a bare rim grinding on the road. Same as the engine's
  // sparks (size, glow time, how they're thrown), but sprayed out backwards
  // from behind the wheel, the way the wheel is turning.
  // origin: just behind the wheel (world), carVel: the car's velocity,
  // heading: which way the car faces
  // groundY: the road's height there (the hills: not 0); low: from right under the car (the plank), skimming the road
  spawnRimSpark(origin, carVel, heading, groundY = 0, low = false) {
    const i = this.sparkNext;
    this.sparkNext = (this.sparkNext + 1) % this.maxSparks;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const lx = fz, lz = -fx;
    // (thrown out backwards, against the way the car was moving as it was made)
    const [bx, bz] = backwards(carVel, fx, fz);
    const back = rand(2, 8);
    const side = rand(-2, 2);
    this.sparkPos.set([origin.x + rand(-0.1, 0.1), groundY + (low ? rand(0.005, 0.03) : rand(0.1, 0.3)), origin.z + rand(-0.1, 0.1)], i * 3);
    this.sparkVel.set([
      bx * back + lx * side,
      low ? rand(0.3, 2.5) : rand(0, 4),
      bz * back + lz * side,
    ], i * 3);
    this.sparkLife[i] = rand(0.3, 0.8);          // as short as the engine's
    this.sparkHeat[i] = 1;
    this.sparkSize[i] = rand(0.022, 0.04);       // the engine's size
  }

  // origin/carVel: where the engine bay is now and how fast the car is going,
  // so the stream of sparks keeps coming from the car as it rolls on
  update(dt, origin = null, carVel = null, heading = 0) {
    // --- A stream of sparks while the engine grinds to a halt ---
    if (this.sparkStream > 0 && origin) {
      this.sparkStream -= dt;
      const rate = 90 * Math.max(0, this.sparkStream / 1.6);   // fewer and fewer
      this.sparkCarry = (this.sparkCarry || 0) + rate * dt;
      while (this.sparkCarry >= 1) {
        this.spawnSpark(origin, carVel, heading, 0.7);
        this.sparkCarry -= 1;
      }
      this.sparks.geometry.attributes.aSize.needsUpdate = true;
    }

    // --- Sparks ---
    for (let i = 0; i < this.maxSparks; i++) {
      if (this.sparkHeat[i] <= 0) continue;
      const k = i * 3;
      this.sparkVel[k + 1] -= GRAVITY * dt;
      this.sparkVel[k] *= 1 - 0.5 * dt;
      this.sparkVel[k + 2] *= 1 - 0.5 * dt;
      // (sparks are light: the cars' own wind sucks them into the slipstream and swirls them aside)
      airAt(this.sparkPos[k], this.sparkPos[k + 1], this.sparkPos[k + 2], _sAir);
      this.sparkVel[k] += (_sAir.x - this.sparkVel[k]) * Math.min(1, 1.5 * dt) * Math.min(1, Math.abs(_sAir.x) + Math.abs(_sAir.z));
      this.sparkVel[k + 2] += (_sAir.z - this.sparkVel[k + 2]) * Math.min(1, 1.5 * dt) * Math.min(1, Math.abs(_sAir.x) + Math.abs(_sAir.z));
      this.sparkPos[k] += this.sparkVel[k] * dt;
      this.sparkPos[k + 1] += this.sparkVel[k + 1] * dt;
      this.sparkPos[k + 2] += this.sparkVel[k + 2] * dt;
      const sparkFloor = groundAt(this.sparkPos[k], this.sparkPos[k + 2]) + 0.01;
      if (this.sparkPos[k + 1] < sparkFloor) {        // skip off the tarmac
        this.sparkPos[k + 1] = sparkFloor;
        // skip off at a glancing angle, scattered a little, and lose heat
        this.sparkVel[k + 1] = Math.abs(this.sparkVel[k + 1]) * rand(0.2, 0.5);
        this.sparkVel[k] = this.sparkVel[k] * 0.75 + rand(-1, 1);
        this.sparkVel[k + 2] = this.sparkVel[k + 2] * 0.75 + rand(-1, 1);
        this.sparkHeat[i] -= 0.15;
      }
      this.sparkHeat[i] = Math.max(0, this.sparkHeat[i] - dt / this.sparkLife[i]);
      // the streak: back along its path, longer the faster it goes (about
      // what the eye keeps of it in 1/30 s), never longer than 0.6 m
      // the tail: back along its path, a little longer the faster it goes, never more than 0.3 m
      let tl = 0.03;
      const vv = Math.hypot(this.sparkVel[k], this.sparkVel[k + 1], this.sparkVel[k + 2]);
      if (vv * tl > 0.3) tl = 0.3 / vv;
      this.headPos[k] = this.sparkPos[k]; this.headPos[k + 1] = this.sparkPos[k + 1]; this.headPos[k + 2] = this.sparkPos[k + 2];
      this.trailPos[k] = this.sparkPos[k] - this.sparkVel[k] * tl;
      this.trailPos[k + 1] = Math.max(sparkFloor, this.sparkPos[k + 1] - this.sparkVel[k + 1] * tl);
      this.trailPos[k + 2] = this.sparkPos[k + 2] - this.sparkVel[k + 2] * tl;
    }
    this.trailPosAttr.needsUpdate = true;
    this.posAttr.needsUpdate = true;
    this.heatAttr.needsUpdate = true;

    // --- Flash ---
    if (this.flashTime > 0) {
      this.flashTime -= dt;
      this.flash.intensity = Math.max(0, this.flashTime / 0.18) * 40;
    } else if (this.flash.intensity !== 0) {
      this.flash.intensity = 0;
    }

    // --- Metal ---
    for (const p of this.pieces) {
      // a round piece lying still on a slope steep enough starts rolling again
      if (p.resting && p.rolls && p.rolling) {
        const [gx, gz] = slopeAt(p.pos.x, p.pos.z);
        if (0.714 * GRAVITY * Math.hypot(gx, gz) > (p.lumpy ? 1.6 : 0.25) * 1.15) p.resting = false;
      }
      if (!p.resting) this.stepPiece(p, dt);
      this.drawPiece(p);
    }
    if (this.pieces.length) this.chunkMesh.instanceMatrix.needsUpdate = true;
  }

  stepPiece(p, dt) {
    // Lowest the piece can sit: its bounce radius, or its lying-flat height
    // once an engine part has started settling onto its side
    const ground = groundAt(p.pos.x, p.pos.z);   // (the hills)
    const floor = ground + (p.settling ? p.restHeight : p.radius);
    const onGround = p.pos.y <= floor + 0.002;
    p.vel.y -= GRAVITY * dt;
    const px = p.pos.x, py = p.pos.y, pz = p.pos.z;
    p.pos.addScaledVector(p.vel, dt);
    // (a barrier in the way: it bounces back off it, not through it)
    this.wallHit?.({ x: px, y: py, z: pz }, p.pos, p.vel, p.radius || 0.08);

    // Hit the ground: bounce, losing energy each time
    if (p.pos.y < floor) {
      p.pos.y = floor;
      if (p.vel.y < -0.6) {
        p.vel.y = -p.vel.y * p.bounce;
        // Each real impact with the tarmac scrubs off some sideways speed too
        // (not just sitting on it, or rolling along it)
        p.vel.x *= 0.7;
        p.vel.z *= 0.7;
      } else if (p.vel.y < 0) p.vel.y = 0;
      if (Math.abs(p.vel.y) < 0.4) p.vel.y = 0;
      if (p.rolls) p.rolling = true;
    }

    if (p.rolling && p.vel.y === 0) {
      // Rolling along the ground on its side (and downhill, on a slope)
      const [gx, gz] = slopeAt(p.pos.x, p.pos.z);
      p.vel.x -= 0.714 * GRAVITY * gx * dt;      // (a rolling cylinder feels 5/7 of the pull)
      p.vel.z -= 0.714 * GRAVITY * gz * dt;
      const speed = Math.hypot(p.vel.x, p.vel.z);
      // Gently curve, and slow down from rolling resistance (lumpy things far faster)
      const turn = p.curve * dt * Math.min(1, speed);
      const c = Math.cos(turn), s = Math.sin(turn);
      const vx = p.vel.x * c - p.vel.z * s;
      p.vel.z = p.vel.x * s + p.vel.z * c;
      p.vel.x = vx;
      const slow = (p.lumpy ? 1.6 : 0.25) * dt + 0.6 * dt * speed;
      const scale = speed > 0 ? Math.max(0, speed - slow) / speed : 0;
      p.vel.x *= scale;
      p.vel.z *= scale;
      p.rollAngle += (speed / p.rollRadius) * dt;
      if (speed < 0.03 && 0.714 * GRAVITY * Math.hypot(gx, gz) <= (p.lumpy ? 1.6 : 0.25) * 1.15) { p.vel.set(0, 0, 0); p.resting = true; }   // (unless the slope keeps it rolling)
    } else if (onGround && p.vel.y === 0 && p.flat) {
      // Engine parts: scrape along and topple over onto their flat side
      p.settling = true;
      p.vel.x *= Math.max(0, 1 - 5 * dt);
      p.vel.z *= Math.max(0, 1 - 5 * dt);
      p.ang.set(0, 0, 0);
      p.rot.slerp(p.flat, Math.min(1, 9 * dt));
      p.pos.y += (ground + p.restHeight - p.pos.y) * Math.min(1, 9 * dt);
      if (Math.hypot(p.vel.x, p.vel.z) < 0.03) {
        p.rot.copy(p.flat);
        p.pos.y = ground + p.restHeight;
        p.resting = true;
      }
      return;
    } else if (onGround && p.vel.y === 0) {
      // Chunks: slide, scrape and tumble to a stop
      p.vel.x *= Math.max(0, 1 - 5 * dt);
      p.vel.z *= Math.max(0, 1 - 5 * dt);
      p.ang.multiplyScalar(Math.max(0, 1 - 6 * dt));
      if (Math.hypot(p.vel.x, p.vel.z) < 0.03 && p.ang.length() < 0.3) p.resting = true;
    }

    // Tumbling through the air
    if (!p.rolling || p.vel.y !== 0) {
      const w = p.ang.length();
      if (w > 0) {
        this._axis.copy(p.ang).divideScalar(w);
        this._q.setFromAxisAngle(this._axis, w * dt);
        p.rot.premultiply(this._q);
      }
    }
  }

  drawPiece(p) {
    if (p.kind === 'chunk') {
      this._m.compose(p.pos, p.rot, this._v.copy(p.stretch).multiplyScalar(p.size));
      this.chunkMesh.setMatrixAt(p.index, this._m);
      return;
    }
    if (p.rolling && (p.vel.y === 0 || p.resting)) {
      // Lying on its side: its axis across the direction it rolls, spinning about it
      const speed = Math.hypot(p.vel.x, p.vel.z);
      if (speed > 0.01) p.rollDir = Math.atan2(p.vel.x, p.vel.z);
      const dir = p.rollDir ?? 0;
      const lie = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);   // axis -> sideways
      const face = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dir);
      const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rollAngle);
      p.obj.quaternion.copy(face).multiply(lie).multiply(roll);
      // Lumpy parts bob up and down as the lobes come round
      const bob = p.lumpy ? Math.abs(Math.sin(p.rollAngle * 1.5)) * 0.006 : 0;
      p.obj.position.set(p.pos.x, p.radius + bob, p.pos.z);
    } else {
      p.obj.quaternion.copy(p.rot);
      p.obj.position.copy(p.pos);
    }
  }

  clearMetal() {
    this.pieces.length = 0;
    this.chunkMesh.count = 0;
    this.piston.visible = false;
    this.cam.visible = false;
    for (const part of this.parts) part.obj.visible = false;
  }

  clear() {
    this.clearMetal();
    this.sparkHeat.fill(0);
    this.heatAttr.needsUpdate = true;
    this.sparkStream = 0;
    this.heatAttr.needsUpdate = true;
    this.flashTime = 0;
    this.flash.intensity = 0;
  }
}
