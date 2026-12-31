// =====================================================================
// SANDBOX: an admin playground, opened only from the hidden menu. Spawn
// people and things, grab and drag anything (people go limp and swing
// from where you hold them, props tumble, cars slide) and throw it, fling
// it, blast it, delete it. Take over a person and walk them about in
// first or third person. Slow time down, see the wireframe and the
// triangle count.
//
//   As a person:  W A S D move, Space jump, Shift sprint, C crouch,
//                 V first/third person, mouse looks (crosshair in the
//                 middle), Tab frees the mouse for the buttons (Tab again
//                 locks it), Exit button: back to the car
// =====================================================================

import * as THREE from 'three';
import { firstPerson, eyes } from './humans.js';
import { stairsAt, STAIRS } from './scenery.js';

// Version stamp: goes up by one every time this file changes, so the game
// can tell if your browser loaded an old saved copy (see updates.js)
// THE CLIMB-UP ONTO A LEDGE, measured from the pack's ClimbUp_1m: [fraction, lean, thL, knL, thR, knR] (the arms are put
// on the top by armIK while they're on it)
const CLIMB_UP = [[0, 0.3, 0.73, 0.66, -0.5, 0.86], [0.12, 0.38, 0.74, 0.99, 1.75, 2.04], [0.25, 0.6, 0.93, 1.7, 2.29, 2.36], [0.37, 0.97, 1.08, 2.35, 1.92, 2.07],
  [0.5, 1.15, 1.05, 2.5, 1.28, 2.0], [0.62, 1.1, 1.33, 2.29, 0.62, 1.48], [0.75, 0.86, 1.21, 1.53, -0.1, 0.41], [0.87, 0.45, 0.7, 0.8, -0.1, 0.5], [1, 0, 0, 0, 0, 0]];
function climbUpAt(f) {
  let i = 0; while (i < CLIMB_UP.length - 2 && CLIMB_UP[i + 1][0] <= f) i++;
  const a = CLIMB_UP[i], b = CLIMB_UP[i + 1], t = (f - a[0]) / (b[0] - a[0]), e = t * t * (3 - 2 * t), L = (k) => a[k] + (b[k] - a[k]) * e;
  return { lean: L(1), thL: L(2), knL: L(3), thR: L(4), knR: L(5), shL: 1.2, shR: 1.2, elL: 0.3, elR: 0.3, outL: 0.25, outR: 0.25, head: 0.2 };
}
const CLIMB_KEYS = ['drop', 'lean', 'shL', 'shR', 'elL', 'elR', 'outL', 'outR', 'thL', 'thR', 'knL', 'knR', 'head'];
export const BUILD = 59;

// the fastest anything the sandbox moves may go, in any direction: the land speed record, 1,228 km/h (in m/s)
const LAND_RECORD = 341;
const GRAV = 9.81;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2();
const _st = new THREE.Vector3(), _st2 = new THREE.Vector3();
// THE MOVES PANEL: [id, button]
const MOVE_GROUPS = [
  ['Walking and running', [['walkslow', 'Stroll'], ['walk', 'Walk'], ['jog', 'Jog'], ['sprint', 'Sprint'], ['crouchwalk', 'Crouch walk'], ['stairs', 'Stairs']]],
  ['Jumps and falls', [['jump', 'Jump'], ['runjump', 'Running jump'], ['mantle', 'Climb over'], ['crouch', 'Crouch'], ['stumble', 'Stumble'], ['knock', 'Knocked down + get up']]],
  ['Standing about', [['IDLE_SHIFT', 'Weight on one leg'], ['IDLE_ARMS', 'Arms folded'], ['IDLE_POCKETS', 'Hands in pockets'], ['IDLE_BEHIND', 'Hands behind back'], ['IDLE_THUMBS', 'Thumbs in belt'], ['IDLE_HIPS', 'Hands on hips'], ['IDLE_HIP1', 'Hand on hip'], ['IDLE_ELBOW', 'Holding an elbow'], ['IDLE_TALK', 'Talking'], ['IDLE_PHONE', 'On the phone'], ['IDLE_NOD', 'Nodding'], ['IDLE_SCRATCH', 'Scratching head'], ['IDLE_WIPE', 'Wiping brow'], ['IDLE_NECKRUB', 'Rubbing neck'], ['IDLE_COUGH', 'Cough']]],
  ['Poses', [['SB_JPREP', 'Jump crouch'], ['SB_JLAND', 'Landing'], ['SB_JAIR', 'In the air'], ['SB_MANTLE', 'Over a wall'], ['SB_POSE_LEAN', 'Leaning back'], ['SB_POSE_SIT', 'Sitting']]],
];
const MOVE_NAMES = Object.fromEntries(MOVE_GROUPS.flatMap(([, l]) => l));
// HANDS AND FEET EXACTLY WHERE THEY GO: an arm (shoulder and elbow, 29 cm each) or a leg (hip and knee, 45 cm each)
// worked out so the wrist or ankle lands on a point: the reach capped just short of straight, the elbow bending
// the way elbows do (out and down, never through the body), the knee forwards. k: how fully (0..1)
const _ik = new THREE.Vector3(), _iu = new THREE.Vector3(), _ih = new THREE.Vector3(), _if = new THREE.Vector3(), _iv = new THREE.Vector3();
function armIK(p, side, world, k = 1) {
  const sh = p['sh' + side], el = p['el' + side]; if (!sh || !el || !p.torso) return;
  p.torso.updateMatrixWorld(true);
  _iv.copy(world); p.torso.worldToLocal(_iv); _iv.sub(sh.position);
  const L1 = 0.29, L2 = 0.29, d = Math.min((L1 + L2) * 0.98, Math.max(0.08, _iv.length()));
  const vh = _iv.clone().normalize(), a = Math.acos(Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2))));
  _iu.copy(vh); let rx = 0, rz = 0;
  for (let it = 0; it < 4; it++) {
    rz = Math.asin(Math.max(-1, Math.min(1, _iu.x))); rx = Math.atan2(-_iu.z, -_iu.y);
    _ih.set(Math.cos(rz), Math.sin(rz) * Math.cos(rx), Math.sin(rz) * Math.sin(rx));        // (the elbow's hinge)
    _if.crossVectors(_iu, _ih).normalize();                                                // (the way the forearm folds)
    _if.addScaledVector(vh, -_if.dot(vh)); if (_if.lengthSq() < 1e-6) break; _if.normalize();
    _iu.copy(vh).multiplyScalar(Math.cos(a)).addScaledVector(_if, -Math.sin(a)).normalize();
  }
  rz = Math.asin(Math.max(-1, Math.min(1, _iu.x))); rx = Math.atan2(-_iu.z, -_iu.y);
  sh.rotation.x += (rx - sh.rotation.x) * k; sh.rotation.y += (0 - sh.rotation.y) * k; sh.rotation.z += (rz - sh.rotation.z) * k;
  el.rotation.x += (-bend - el.rotation.x) * k;
}
function legIK(p, side, world, k = 1) {
  const th = p['th' + side], kn = p['kn' + side]; if (!th || !kn) return;
  const par = th.parent; par.updateMatrixWorld(true);
  _ik.copy(world); par.worldToLocal(_ik);
  const hy = _ik.y - th.position.y, hz = _ik.z - th.position.z;
  const d = Math.min(0.88, Math.max(0.25, Math.hypot(hy, hz))), L1 = 0.45, L2 = 0.45;
  const a = Math.atan2(hz, -hy), b = Math.acos(Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const thigh = a + b, bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2))));
  th.rotation.x += (-thigh - th.rotation.x) * k; kn.rotation.x += (bend - kn.rotation.x) * k;
}

export class Sandbox {
  // ctx: { scene, camera, renderer, groundAt(x,z), Person, POSES, mats: { marshal }, player(): { physics, obj },
  //        aiCars(): [{ physics, obj }], setFreeCam(on) }
  constructor(ctx) {
    this.ctx = ctx;
    this.open = false;
    this.tool = 'drag';
    this.timeScale = 1;
    this.people = [];        // the sandbox's own people
    this.props = [];         // the sandbox's own things
    this.fires = [];         // what's burning
    this.held = null;        // what the mouse is holding
    this.me = null;          // the person you're being
    this.view = 3;           // 1st or 3rd person
    this.look = { yaw: 0, pitch: -0.1 };
    this.keys = new Set();
    this.jump = { y: 0, v: 0 };
    this.crouch = false;
    this.spawnKind = 'marshal';
    this.wire = null;
    this.mats = this.makeMats();
    this.buildUI();
    this.hookInput();
    const P = ctx.POSES;
    // the jump: a crouch to spring from (arms swung back), the push up (arms thrown up, body stretched),
    // in the air (knees tucked, arms out for balance), the landing (crouching into it)
    if (P && !P.SB_JPREP) Object.assign(P, {
      // a punch: drawn back, then thrown (the right arm, the body turning into it)
      // climbing: hands up the fence or trunk, one knee up, then the other
      SB_CLIMB1: { rate: 9, lean: 0.12, shL: 2.7, shR: 2.3, elL: 0.6, elR: 1.1, outL: 0.25, outR: 0.25, thL: 1.1, knL: 1.4, thR: 0.3, knR: 0.5 },
      SB_CLIMB2: { rate: 9, lean: 0.12, shL: 2.3, shR: 2.7, elL: 1.1, elR: 0.6, outL: 0.25, outR: 0.25, thL: 0.3, knL: 0.5, thR: 1.1, knR: 1.4 },
      SB_PWIND: { rate: 16, lean: -0.04, shR: 0.55, elR: 2.1, outR: 0.15, shL: 0.5, elL: 1.9, outL: 0.1 },
      SB_PUNCH: { rate: 26, lean: 0.14, shR: 1.55, elR: 0.08, outR: -0.05, shL: 0.45, elL: 2.0, outL: 0.1 },
      // (the crouch, landing, in-air and crouching poses measured from motion capture: Quaternius' Universal Animation
      // Library, CC0. Deeper than they were: a real jump loads the legs a lot)
      SB_JPREP: { rate: 11, drop: 0.32, lean: 0.42, thL: 1.15, thR: 1.0, knL: 1.75, knR: 1.6, shL: -0.6, shR: -0.6, elL: 0.3, elR: 0.3 },
      SB_JUP: { rate: 10, lean: 0.05, shL: 1.6, shR: 1.6, elL: 0.3, elR: 0.3, thL: 0.1, knL: 0.15, knR: 0.1 },
      SB_JAIR: { rate: 6, lean: 0.02, shL: 1.0, shR: 0.9, outL: 0.35, outR: 0.35, elL: 0.6, elR: 0.6, thL: 0.8, thR: 0.2, knL: 1.7, knR: 0.45 },
      SB_JLAND: { rate: 12, drop: 0.4, lean: 0.45, thL: 1.35, thR: 1.0, knL: 1.95, knR: 1.85, shL: 0.6, shR: 0.6, elL: 0.5, elR: 0.5 },
      // (a standing jump: at the top, knees drawn up; coming down, legs reaching for the ground, arms out)
      SB_JTUCK: { rate: 9, lean: 0.2, thL: 1.05, thR: 0.95, knL: 1.5, knR: 1.4, shL: 1.2, shR: 1.15, outL: 0.3, outR: 0.3, elL: 0.7, elR: 0.7 },
      SB_JREACH: { rate: 8, lean: 0.08, thL: 0.35, thR: 0.3, knL: 0.35, knR: 0.3, shL: 0.95, shR: 0.9, outL: 0.55, outR: 0.55, elL: 0.4, elR: 0.4 },
      // A RUNNING JUMP, off the left foot or the right: driven off the back foot, the other knee thrust up and forward and
      // the opposite arm with it; a stride held in the air (front leg reaching, back leg trailing, bent); then the front
      // leg out for the ground, to land running on it
      SB_RJ_UP_L: { rate: 14, lean: 0.22, thL: 1.35, knL: 1.65, thR: -0.45, knR: 0.25, shR: 1.35, elR: 0.9, shL: -0.6, elL: 0.6, outL: 0.1, outR: 0.1 },
      SB_RJ_UP_R: { rate: 14, lean: 0.22, thR: 1.35, knR: 1.65, thL: -0.45, knL: 0.25, shL: 1.35, elL: 0.9, shR: -0.6, elR: 0.6, outL: 0.1, outR: 0.1 },
      SB_RJ_AIR_L: { rate: 8, lean: 0.15, thL: 1.0, knL: 0.7, thR: -0.4, knR: 1.1, shR: 1.0, elR: 0.7, shL: 0.2, elL: 0.5, outL: 0.45, outR: 0.35 },
      SB_RJ_AIR_R: { rate: 8, lean: 0.15, thR: 1.0, knR: 0.7, thL: -0.4, knL: 1.1, shL: 1.0, elL: 0.7, shR: 0.2, elR: 0.5, outL: 0.35, outR: 0.45 },
      SB_RJ_DOWN_L: { rate: 9, lean: 0.1, thL: 0.75, knL: 0.25, thR: -0.15, knR: 0.9, shR: 0.7, elR: 0.6, shL: 0.35, elL: 0.5, outL: 0.5, outR: 0.4 },
      SB_RJ_DOWN_R: { rate: 9, lean: 0.1, thR: 0.75, knR: 0.25, thL: -0.15, knL: 0.9, shL: 0.7, elL: 0.6, shR: 0.35, elR: 0.5, outL: 0.4, outR: 0.5 },
      SB_RJ_LAND: { rate: 14, drop: 0.12, lean: 0.3, thL: 0.5, thR: 0.4, knL: 0.8, knR: 0.7, shL: 0.5, shR: 0.5, elL: 0.6, elR: 0.6 },
      // (over the top of a wall: hands pressed down on it, one knee up onto it)
      SB_MANTLE: { rate: 10, lean: 0.95, shL: 0.35, shR: 0.35, elL: 0.15, elR: 0.15, outL: 0.2, outR: 0.2, thL: 1.9, knL: 2.2, thR: 0.9, knR: 1.9, head: 0.25 },
    });
    if (P && !P.SB_POSE_LEAN) Object.assign(P, {
      // POSING WITH THE CAR: leaning back against its side, arms folded, one ankle over the other; sat on the nose,
      // hands flat on it either side; stood by it, a forearm along the roof, the other hand on the hip
      SB_POSE_LEAN: { rate: 5, tilt: -0.13, lean: -0.04, shL: 0.5, shR: 0.55, elL: 1.9, elR: 1.85, outL: -0.35, outR: -0.35, thL: 0.16, knL: 0.08, thR: -0.04, knR: 0.02, head: -0.05 },
      SB_POSE_SIT: { rate: 5, drop: 0, lean: 0.06, thL: 1.4, thR: 1.35, knL: 1.0, knR: 1.1, shL: 0.1, shR: 0.1, elL: 0.2, elR: 0.2, outL: 0.25, outR: 0.25, head: 0.05 },
      SB_POSE_ROOF: { rate: 5, lean: 0.02, shL: 0.1, elL: 0.3, outR: 0.6, elR: 1.65, shR: -0.1, thL: 0.12, knL: 0.2, hipRoll: 0.06 },
    });
    if (P && !P.SB_CROUCH) P.SB_CROUCH = { rate: 10, drop: 0.42, lean: 0.6, thL: 1.55, thR: 1.05, knL: 1.75, knR: 2.2, shL: 0.35, shR: 0.3, elL: 0.6, elR: 0.6, head: -0.35 };
  }

  // ---------------------------------------------------------------- looks
  makeMats() {
    const M = (c, r = 0.75) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    const boot = M(0x18191b, 0.6), glove = M(0x2a2a2a, 0.7);
    const helmet = new THREE.MeshPhysicalMaterial({ color: 0xf2f2f2, roughness: 0.25, clearcoat: 1 });
    const visor = new THREE.MeshStandardMaterial({ color: 0x111418, metalness: 0.6, roughness: 0.1 });
    return {
      marshal: this.ctx.mats?.marshal || { look: 'marshal', suits: [M(0xff7a12)], helmet, visor, glove, boot },
      crew: { look: 'crew', suits: [M(0x1d2a66, 0.8)], helmet, visor, glove, boot },
      medic: { look: 'medic', suits: [M(0xf4f4f0, 0.8)], helmet, visor, glove, boot },
      fan: { look: 'fan', suits: [M(0x777777, 0.8)], helmet, visor, glove, boot },
      prop: {
        cone: M(0xff6a13, 0.6), tyre: M(0x151515, 0.9), barrel: M(0x2f6fb5, 0.5), crate: M(0x9a7b4f, 0.85), ball: M(0xd8262c, 0.4),
      },
    };
  }

  // ---------------------------------------------------------------- the panel
  buildUI() {
    const css = (el, s) => { el.style.cssText = s; return el; };
    const panel = this.panel = css(document.createElement('div'), 'position:fixed;right:10px;top:60px;z-index:40;display:none;flex-direction:column;gap:6px;width:200px;max-height:80vh;overflow-y:auto;padding:10px;border-radius:12px;background:rgba(18,22,16,0.92);color:#eee;font:600 12px system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,0.5)');
    const head = document.createElement('div'); head.textContent = 'SANDBOX'; head.style.cssText = 'font-size:13px;letter-spacing:1px;color:#f5b642'; panel.appendChild(head);
    // (on a phone: a dropdown from the top of the screen, its title bar opening and closing it)
    this.phone = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    if (this.phone) {
      panel.style.cssText += ';right:auto;left:50%;top:0;transform:translateX(-50%);width:min(92vw,380px);max-height:72vh;border-radius:0 0 14px 14px';
      head.textContent = 'SANDBOX  ▾'; head.style.cursor = 'pointer'; head.style.textAlign = 'center'; head.style.padding = '2px 0';
      this.folded = true;
    }
    // (the title bar opens and closes it whenever it's a dropdown: always on a phone; on a computer, while you're someone)
    head.addEventListener('pointerdown', (e) => { if (!this.dropMode()) return; e.stopPropagation(); this.folded = !this.folded; this.fold(); });
    this.sideCss = panel.style.cssText;
    const row = () => { const r = css(document.createElement('div'), 'display:flex;flex-wrap:wrap;gap:4px'); panel.appendChild(r); return r; };
    const label = (t) => { const l = document.createElement('div'); l.textContent = t; l.style.cssText = 'margin-top:4px;color:#aab'; panel.appendChild(l); };
    const btn = (r, text, fn, id) => {
      const b = css(document.createElement('button'), 'flex:1 1 auto;padding:6px 7px;border:0;border-radius:7px;background:#3a4034;color:#eee;font:600 12px system-ui,sans-serif;cursor:pointer');
      b.type = 'button'; b.textContent = text; b.addEventListener('pointerdown', (e) => { e.stopPropagation(); }); b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); });
      if (id) b.dataset.id = id; r.appendChild(b); return b;
    };
    this.toolBtns = [];
    label('Mouse does');
    const tr = row();
    for (const [id, t] of [['drag', 'Grab & drag'], ['fling', 'Fling'], ['none', 'Nothing'], ['hit', 'Hit'], ['blast', 'Blast'], ['fire', 'Set on fire'], ['spawn', 'Place'], ['control', 'Be them'], ['choose', 'Choose for moves'], ['delete', 'Delete']]) this.toolBtns.push(btn(tr, t, () => this.setTool(id), id));
    label('Place what (free camera: right-click places)');
    const sr = row(); this.spawnBtns = [];
    for (const [id, t] of [['marshal', 'Marshal'], ['crew', 'Pit crew'], ['medic', 'Medic'], ['cone', 'Cone'], ['tyre', 'Tyre'], ['barrel', 'Barrel'], ['crate', 'Crate'], ['ball', 'Ball'], ['tree:oak', 'Oak'], ['tree:beech', 'Beech'], ['tree:birch', 'Birch'], ['tree:pine', 'Pine'], ['tree:cedar', 'Cedar'], ['tree:cypress', 'Cypress']]) this.spawnBtns.push(btn(sr, t, () => { this.spawnKind = id; this.setTool('spawn'); this.paint(); }, id));
    label('Time');
    const tm = row(); this.timeBtns = [];
    for (const [s, t] of [[1, '1×'], [0.5, '½×'], [0.2, '⅕×'], [0, 'Stop']]) this.timeBtns.push(btn(tm, t, () => { this.timeScale = s; this.paint(); }, String(s)));
    label('View');
    const vw = row();
    this.freeBtn = btn(vw, 'Free camera', () => { this.free = !this.free; if (this.me) this.leave(); this.ctx.setFreeCam(this.free); this.paint(); this.phoneControls(); });
    this.wireBtn = btn(vw, 'Wireframe', () => this.toggleWire());
    // (photo mode, kept here for now: every button and dial hidden for a clean picture; P, or a double tap on a phone, to come back)
    btn(vw, 'Photo mode', () => window.__ttPhoto?.(true));
    // (the car's own driver: out of the car and you're him; again, and he's back in his seat)
    this.driverBtn = btn(vw, 'Be the driver', () => this.toggleDriver());
    // (the driver a man or a woman: the one in the car, and the one out of it, if he's out)
    this.sexBtn = btn(vw, 'Driver: Male', () => this.toggleDriverSex());
    // MOVES: tell someone to do one of the movements, to watch it without having to be him or wait for it. Pick
    // who with "Choose for moves" (or make a new tester in front of you); the name of what he's doing floats over him
    label('Moves (on the chosen person)');
    const mv0 = row();
    btn(mv0, 'New tester here', () => this.newTester());
    btn(mv0, 'Stop', () => this.command(null));
    for (const [title, list] of MOVE_GROUPS) {
      label(title); const r = row();
      for (const [id, t] of list) btn(r, t, () => this.command(id));
    }
    this.info = css(document.createElement('div'), 'color:#cfd;font:500 11px ui-monospace,monospace;white-space:pre'); panel.appendChild(this.info);
    // (the name over the chosen person's head)
    this.tag = css(document.createElement('div'), 'position:fixed;z-index:38;display:none;transform:translate(-50%,-100%);padding:3px 8px;border-radius:6px;background:rgba(0,0,0,0.6);color:#ffe6a0;font:600 12px system-ui,sans-serif;pointer-events:none;white-space:nowrap');
    document.body.appendChild(this.tag);
    label('');
    const end = row();
    btn(end, 'Clear all', () => this.clear());
    btn(end, 'Close', () => this.close());
    document.body.appendChild(panel);

    // being someone: the crosshair, the hint, the way out, and buttons for phones
    this.cross = css(document.createElement('div'), 'position:fixed;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;z-index:39;display:none;pointer-events:none;background:radial-gradient(circle,#fff 0 1.5px,transparent 2px),linear-gradient(#fff,#fff) center/2px 18px no-repeat,linear-gradient(#fff,#fff) center/18px 2px no-repeat;opacity:0.85;mix-blend-mode:difference');
    document.body.appendChild(this.cross);
    this.hint = css(document.createElement('div'), 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:39;display:none;padding:6px 12px;border-radius:8px;background:rgba(0,0,0,0.55);color:#eee;font:600 12px system-ui,sans-serif;pointer-events:none');
    document.body.appendChild(this.hint);
    this.exitBtn = css(document.createElement('button'), 'position:fixed;left:12px;top:50%;transform:translateY(-50%);z-index:41;display:none;padding:9px 14px;border-radius:9px;border:0;font:600 14px system-ui,sans-serif;color:#f0ecd8;background:rgba(51,54,44,0.9);cursor:pointer');
    this.exitBtn.type = 'button'; this.exitBtn.textContent = 'Exit person';
    this.exitBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.leave(); });
    document.body.appendChild(this.exitBtn);
    // DRIVE: as the driver, standing by the car on the steering wheel's side (either side of a single-seater): a
    // button to get back in and drive (Z on a keyboard)
    this.driveBtn = css(document.createElement('button'), 'position:fixed;left:50%;bottom:22%;transform:translateX(-50%);z-index:41;display:none;padding:11px 22px;border-radius:10px;border:0;font:700 16px system-ui,sans-serif;color:#1a1a14;background:#f5d36b;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,0.35)');
    this.driveBtn.type = 'button'; this.driveBtn.setAttribute('data-sb', '1');
    this.driveBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); this.driveAway(); });
    document.body.appendChild(this.driveBtn);
    // ZOOM, in third person: the mouse wheel, or two fingers on the screen (pinch in: further away; spread: nearer)
    const cv = this.ctx.renderer.domElement;
    cv.addEventListener('wheel', (e) => { if (!this.me || this.view === 1) return; e.preventDefault(); this.zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12); }, { passive: false });
    const span = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    cv.addEventListener('touchstart', (e) => { if (this.me && this.view !== 1 && e.targetTouches.length === 2) { this.pinch = { s: span(e.targetTouches), d: this.camDist ?? 3.4 }; this.touchLook = null; } }, { passive: true });
    cv.addEventListener('touchmove', (e) => { if (this.pinch && e.targetTouches.length === 2) { const sp = span(e.targetTouches); if (sp > 10) { this.camDist = Math.max(1.0, Math.min(14, this.pinch.d * this.pinch.s / sp)); } } }, { passive: true });
    cv.addEventListener('touchend', (e) => { if (e.targetTouches.length < 2) this.pinch = null; }, { passive: true });
    // PHONES. Being someone: a joystick under the left thumb (push further to go faster), and on the right
    // a big Jump, Run and Crouch that stay on until tapped again, and first/third person. Free camera: one
    // joystick on the right to fly about. Looking round: drag anywhere else
    const stick = (side) => {
      const base = css(document.createElement('div'), `position:fixed;${side}:22px;bottom:26px;z-index:41;display:none;width:124px;height:124px;border-radius:50%;background:rgba(30,34,28,0.45);border:2px solid rgba(255,255,255,0.25);touch-action:none`);
      const knob = css(document.createElement('div'), 'position:absolute;left:37px;top:37px;width:50px;height:50px;border-radius:50%;background:rgba(240,236,216,0.8);pointer-events:none');
      base.appendChild(knob); document.body.appendChild(base);
      const v = { x: 0, y: 0, id: null, base };
      const move = (e) => { const r = base.getBoundingClientRect(); let dx = e.clientX - (r.left + 62), dy = e.clientY - (r.top + 62); const l = Math.hypot(dx, dy); if (l > 50) { dx *= 50 / l; dy *= 50 / l; }
        v.x = dx / 50; v.y = dy / 50; knob.style.left = 37 + dx + 'px'; knob.style.top = 37 + dy + 'px'; };
      base.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); v.id = e.pointerId; base.setPointerCapture?.(e.pointerId); move(e); });
      base.addEventListener('pointermove', (e) => { if (e.pointerId === v.id) { e.stopPropagation(); move(e); } });
      const end = (e) => { if (e.pointerId !== v.id) return; v.id = null; v.x = v.y = 0; knob.style.left = knob.style.top = '37px'; };
      base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end);
      return v;
    };
    this.joyL = stick('left');
    this.joyR = stick('right');
    this.pad = css(document.createElement('div'), 'position:fixed;right:18px;bottom:22px;z-index:41;display:none;grid-template-columns:repeat(2,64px);gap:8px;align-items:end');
    const pb = (t, fn, big) => { const b = css(document.createElement('button'), `height:${big ? 78 : 52}px;border:0;border-radius:${big ? 39 : 12}px;background:rgba(40,44,36,0.8);color:#eee;font:700 13px system-ui;touch-action:none`);
      b.type = 'button'; b.textContent = t; b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); fn(b); }); return b; };
    const lit = (b, on) => { b.style.background = on ? 'rgba(201,138,28,0.92)' : 'rgba(40,44,36,0.8)'; b.style.color = on ? '#111' : '#eee'; };
    this.runBtn = pb('Run', (b) => { this.runOn = !this.runOn; if (this.runOn) this.crouch = false; lit(b, this.runOn); lit(this.duckBtn, this.crouch); });
    this.poseBtn = pb('Pose', () => this.cyclePose());
    this.duckBtn = pb('Crouch', (b) => { this.crouch = !this.crouch; if (this.crouch) this.runOn = false; lit(b, this.crouch); lit(this.runBtn, this.runOn); });
    this.viewBtn = pb('1st', (b) => { this.view = this.view === 1 ? 3 : 1; b.textContent = this.view === 1 ? '3rd' : '1st'; });
    const jump = pb('Jump', () => this.press('Space', true), true); jump.style.gridRow = 'span 2';
    for (const b of [this.viewBtn, jump, this.duckBtn, this.poseBtn]) this.pad.appendChild(b);   // (no Run: push the stick all the way to run)
    this.padLit = () => { lit(this.runBtn, this.runOn); lit(this.duckBtn, this.crouch); this.viewBtn.textContent = this.view === 1 ? '3rd' : '1st'; };
    document.body.appendChild(this.pad);
    for (const el of [this.joyL.base, this.joyR.base]) el.dataset.sb = '1';
    for (const el of [panel, this.cross, this.hint, this.exitBtn, this.pad]) el.dataset.sb = '1';
    // being someone: no car dials or timing on screen, only what a person would see (and the panel when the mouse is free)
    const st = document.createElement('style');
    st.textContent = `body.sb-person > *:not(#game):not([data-sb]) { visibility: hidden !important; }
      body.sb-person #game > *:not(canvas) { visibility: hidden !important; }
      `;
    document.head.appendChild(st);
    panel.dataset.sbPanel = '1';
    this.paint();
  }
  paint() {
    const on = (b, yes) => { b.style.background = yes ? '#c98a1c' : '#3a4034'; b.style.color = yes ? '#111' : '#eee'; };
    for (const b of this.toolBtns) on(b, b.dataset.id === this.tool);
    for (const b of this.spawnBtns) on(b, b.dataset.id === this.spawnKind);
    for (const b of this.timeBtns) on(b, Number(b.dataset.id) === this.timeScale);
    on(this.freeBtn, !!this.free); on(this.wireBtn, !!this.wire);
  }
  setTool(t) { this.tool = t; this.paint(); }
  dropMode() { return this.phone || !!this.me; }
  // a computer, being someone: the panel becomes the same dropdown from the top as on a phone (Tab frees the mouse to
  // open it); back to the side panel after
  dropStyle() {
    if (this.phone) return;
    const p = this.panel, shown = p.style.display;
    if (this.me) { p.style.cssText = this.sideCss + ';right:auto;left:50%;top:0;transform:translateX(-50%);width:min(92vw,380px);max-height:72vh;border-radius:0 0 14px 14px'; this.panel.firstChild.style.cursor = 'pointer'; this.panel.firstChild.style.textAlign = 'center'; this.folded = true; }
    else { p.style.cssText = this.sideCss; this.panel.firstChild.style.textAlign = ''; this.folded = false; }
    p.style.display = shown; this.fold();
  }
  fold() {
    if (!this.dropMode()) { [...this.panel.children].forEach((c, i) => { if (i) c.style.display = ''; }); this.panel.firstChild.textContent = 'SANDBOX'; return; }
    [...this.panel.children].forEach((c, i) => { if (i) c.style.display = this.folded ? 'none' : ''; });
    this.panel.firstChild.textContent = this.folded ? 'SANDBOX  ▾' : 'SANDBOX  ▴';
  }
  show() { document.body.classList.add('sb-open'); this.open = true; this.panel.style.display = 'flex'; this.fold(); this.paint(); this.phoneControls(); this.driverText(); }
  // which phone controls are showing: being someone (left stick and the buttons), the free camera (right stick)
  phoneControls() {
    if (!this.phone) return;
    const me = !!this.me, fly = !me && !!this.free && this.open;
    this.joyL.base.style.display = me ? 'block' : 'none';
    this.pad.style.display = me ? 'grid' : 'none';
    this.joyR.base.style.display = fly ? 'block' : 'none';
    if (me) this.padLit();
  }
  close() {
    document.body.classList.remove('sb-open');
    if (this.me) this.leave();
    if (this.driver) this.driverBack();
    if (this.free) { this.free = false; this.ctx.setFreeCam(false); }
    if (this.wire) this.toggleWire();
    this.timeScale = 1; this.open = false; this.panel.style.display = 'none'; this.phoneControls();
  }
  toggleWire() {
    const s = this.ctx.scene;
    if (this.wire) { s.overrideMaterial = null; this.wire = null; }
    else { this.wire = new THREE.MeshBasicMaterial({ color: 0x7cf3a0, wireframe: true }); s.overrideMaterial = this.wire; }
    this.paint();
  }

  // ---------------------------------------------------------------- input
  hookInput() {
    const el = this.ctx.renderer.domElement;
    // (being someone: the keys are theirs, not the car's; captured before the game sees them)
    const MINE = new Set(['KeyB', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyC', 'KeyV', 'Tab', 'KeyE', 'KeyQ', 'KeyX', 'KeyF', 'KeyR', 'KeyZ']);
    window.addEventListener('keydown', (e) => {
      if (!this.me || !MINE.has(e.code)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.code === 'Tab') { this.setCaptured(!this.captured); return; }
      if (e.code === 'KeyV') { this.view = this.view === 1 ? 3 : 1; return; }
      if (e.code === 'KeyZ' && this.canDrive) { this.driveAway(); return; }   // (Z: E changes gear up once you're in)
      if (e.code === 'KeyC') { this.crouch = !this.crouch; return; }
      if (e.code === 'KeyB') { this.cyclePose(); return; }
      this.press(e.code, true);
    }, true);
    window.addEventListener('keyup', (e) => { if (this.me && MINE.has(e.code)) { e.stopImmediatePropagation(); this.press(e.code, false); } }, true);
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked; this.locked = document.pointerLockElement === el;
      // (Escape lets go of a lock: that frees the mouse too)
      if (was && !this.locked && this.captured && this.me) { this.captured = false; el.style.cursor = ''; document.body.style.cursor = ''; }
      this.cross.style.display = this.me ? 'block' : 'none'; this.hintText(); });
    // the mouse: looking about (locked), or the tools
    window.addEventListener('mousemove', (e) => {
      if (!this.me) return;
      // (captured: the mouse turns the view, locked or not: some browsers won't lock it, so the cursor's just hidden)
      if (this.captured && (e.movementX || e.movementY)) { this.look.yaw -= e.movementX * 0.0025; this.look.pitch = Math.max(-1.4, Math.min(1.3, this.look.pitch - e.movementY * 0.0025)); }
    });
    el.addEventListener('pointerdown', (e) => {
      if (!this.open) return;
      if (this.me) {
        // (a person, unlocked: a click on the world locks the mouse again; on a phone, a drag looks round)
        if (e.pointerType === 'mouse') {
          if (!this.captured) this.setCaptured(true);
          else {
            // (looking through the crosshair: right-click places there, left-click does the tool on what it's on)
            const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            if (e.button === 2) { const g = this.groundHit(cx, cy); if (g) this.spawn(this.spawnKind, g); }
            else if (e.button === 0 && this.tool !== 'spawn') { this.pointerDown({ clientX: cx, clientY: cy, pointerId: e.pointerId }); if (this.held) this.held.centre = true; }
            else if (e.button === 0) { const g = this.groundHit(cx, cy); if (g) this.spawn(this.spawnKind, g); }
          }
          e.preventDefault();
        } else {
          // (a phone, being someone: a touch on a thing grabs, flings, removes or takes it over, by the tool;
          // anything else is a drag to look round, and a quick tap without a drag places or blasts there)
          const onThing = this.tool !== 'spawn' && this.tool !== 'blast' && this.tool !== 'fire' && this.tool !== 'hit' && this.pointerDown(e);
          if (!onThing && !this.pinch && !this.touchLook) this.touchLook = { x: e.clientX, y: e.clientY, id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now() };
        }
        e.stopImmediatePropagation(); return;
      }
      // (free camera: a right-click places whatever's picked under "Place what", whatever the mouse is set to)
      if (e.button === 2 && this.free) { const g = this.groundHit(e.clientX, e.clientY); if (g) this.spawn(this.spawnKind, g); e.stopImmediatePropagation(); e.preventDefault(); return; }
      if (e.button === 2) return;
      if (this.pointerDown(e)) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
    el.addEventListener('contextmenu', (e) => { if (this.open) e.preventDefault(); });
    window.addEventListener('pointermove', (e) => {
      if (this.pinch) { this.touchLook = null; return; }   // (two fingers: zooming, not looking round)
      if (this.touchLook && e.pointerId === this.touchLook.id) {
        this.look.yaw -= (e.clientX - this.touchLook.x) * 0.005; this.look.pitch = Math.max(-1.4, Math.min(1.3, this.look.pitch - (e.clientY - this.touchLook.y) * 0.005));
        this.touchLook.x = e.clientX; this.touchLook.y = e.clientY; return;
      }
      if (this.held && e.pointerId === this.held.id) { this.held.sx = e.clientX; this.held.sy = e.clientY; e.stopImmediatePropagation(); }
    }, true);
    const up = (e) => {
      if (this.touchLook && e.pointerId === this.touchLook.id) {
        const T = this.touchLook; this.touchLook = null;
        if ((this.tool === 'spawn' || this.tool === 'blast' || this.tool === 'fire' || this.tool === 'hit') && Math.hypot(e.clientX - T.x0, e.clientY - T.y0) < 14 && performance.now() - T.t0 < 400) this.pointerDown(e);
      }
      if (this.held && e.pointerId === this.held.id) { this.drop(); e.stopImmediatePropagation(); }
    };
    window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  }
  press(code, down) {
    const map = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD', ShiftRight: 'ShiftLeft' };
    code = map[code] || code;
    if (code === 'KeyC') { if (down) this.crouch = !this.crouch; return; }
    if (down) this.keys.add(code); else this.keys.delete(code);
    if (code === 'Space' && down && this.jump.state === 'climb') { this.letGo(); return; }
    if (code === 'Space' && down && !this.jump.state && this.me && !this.me.rag) this.takeOff();
  }
  // the mouse captured for looking (Tab toggles): locked to the window if the browser lets it, the cursor hidden either way
  setCaptured(on) {
    this.captured = on;
    document.body.classList.toggle('sb-captured', on);
    const el = this.ctx.renderer.domElement;
    el.style.cursor = on ? 'none' : '';
    document.body.style.cursor = on ? 'none' : '';
    if (on && document.pointerLockElement !== el) this.toggleLock();
    if (!on && document.pointerLockElement) document.exitPointerLock();
    this.hintText();
  }
  // a jump starts with a crouch; the way he's moving carries him on through the air
  takeOff() {
    const j = this.jump, W = this.wish(), fwd = W.fwd, side = W.side;
    const fx = -Math.sin(this.look.yaw), fz = -Math.cos(this.look.yaw), rx = Math.cos(this.look.yaw), rz = -Math.sin(this.look.yaw);
    let mx = fx * fwd + rx * side, mz = fz * fwd + rz * side; const l = Math.hypot(mx, mz);
    const spd = l < 0.01 ? 0 : this.crouch ? 0.9 : W.run ? 6.2 : 1.7;
    if (l > 0.01) { mx /= l; mz /= l; }
    j.vx = mx * spd; j.vz = mz * spd; j.state = 'prep'; j.t = spd > 4 ? 0.06 : 0.12;
  }
  toggleLock() {
    const el = this.ctx.renderer.domElement;
    if (document.pointerLockElement === el) document.exitPointerLock();
    else { try { const r = el.requestPointerLock(); if (r?.catch) r.catch(() => {}); } catch (e) { /* not allowed here */ } }
  }
  hintText() {
    if (!this.me) { this.hint.style.display = 'none'; return; }
    this.hint.style.display = 'block';
    this.hint.textContent = this.captured ? 'WASD move · Space jump · Shift sprint · C crouch · B pose by the car · V view · Tab free the mouse'
      : 'Tab or click the world to lock the mouse · WASD move · Space jump · Shift sprint · C crouch · B pose by the car · V view';
  }

  // ---------------------------------------------------------------- picking
  ray(sx, sy) {
    const el = this.ctx.renderer.domElement, r = el.getBoundingClientRect();
    _ndc.set(((sx - r.left) / r.width) * 2 - 1, -((sy - r.top) / r.height) * 2 + 1);
    _ray.setFromCamera(_ndc, this.ctx.camera); _ray.layers.enable(31);   // (31: the car's parts drawn in one piece)
    return _ray;
  }
  // everything that can be picked: [object, entity]
  pickables() {
    const out = [];
    for (const p of this.ctx.Person.all) if (p.root.parent && p.root.visible && p !== this.me) out.push([p.root, { kind: 'person', p }]);
    for (const q of this.props) out.push([q.mesh, { kind: 'prop', q }]);
    if (this.tool === 'delete') for (const t of this.trees || []) out.push([t.group, { kind: 'tree', t }]);   // (planted trees: only for taking away)
    const pl = this.ctx.player(); if (pl?.obj) out.push([pl.obj, { kind: 'car', c: pl }]);
    for (const c of this.ctx.aiCars()) if (c.obj?.visible) out.push([c.obj, { kind: 'car', c }]);
    return out;
  }
  pick(sx, sy) {
    const ray = this.ray(sx, sy), list = this.pickables(), map = new Map(list);
    let best = null;
    for (const [o, ent] of list) {
      // (cheap first: is it anywhere near the ray?)
      o.getWorldPosition(_v); if (ray.ray.distanceSqToPoint(_v) > 36) continue;
      const hits = ray.intersectObject(o, true);
      if (hits.length && (!best || hits[0].distance < best.hit.distance)) best = { ent, hit: hits[0] };
    }
    // (a spectator in a stand, near or far: made real and handed over to the sandbox, then picked)
    const fan = this.ctx.fanOnRay?.(ray.clone ? ray : ray);
    if (fan && (!best || fan.distance < best.hit.distance)) {
      const p = this.ctx.takeFan(fan.C, fan.q);
      if (p) { this.people.push(p); p.sandbox = true; return { ent: { kind: 'person', p }, hit: { point: fan.point, distance: fan.distance } }; }
    }
    // (people are thin: near enough the ray counts)
    if (!best) for (const [o, ent] of list) {
      if (ent.kind !== 'person') continue;
      o.getWorldPosition(_v); _v.y += 0.9;
      const d = ray.ray.distanceSqToPoint(_v);
      if (d < 0.3 && (!best || d < best.d)) best = { ent, d, hit: { point: ray.ray.closestPointToPoint(_v, new THREE.Vector3()), distance: _v.distanceTo(ray.ray.origin) } };
    }
    void map;
    return best;
  }
  // where the ray from the screen meets the ground
  groundHit(sx, sy) {
    const r = this.ray(sx, sy).ray, g = this.ctx.groundAt;
    let t0 = 0, t = 0;
    for (let i = 0; i < 300; i++) {
      t = t0 + 1.5; r.at(t, _w);
      if (_w.y < g(_w.x, _w.z)) { let a = t0, b = t; for (let k = 0; k < 12; k++) { const m = (a + b) / 2; r.at(m, _w); if (_w.y < g(_w.x, _w.z)) b = m; else a = m; } r.at(b, _w); return _w.clone(); }
      t0 = t;
    }
    return null;
  }

  pointerDown(e) {
    const sx = e.clientX, sy = e.clientY;
    if (this.tool === 'spawn') { const g = this.groundHit(sx, sy); if (g) this.spawn(this.spawnKind, g); return !!g; }
    if (this.tool === 'blast') { const g = this.groundHit(sx, sy); if (g) this.blast(g, 9, 18); return !!g; }
    // NOTHING: clicks and taps do nothing at all (to run about harmlessly)
    if (this.tool === 'none') return false;
    // HIT: as someone, a punch at whatever's in front of you (it lands as the arm goes out); with the free
    // camera, a smack to what you click, smaller than a fling
    if (this.tool === 'hit') {
      if (this.me) { if (!(this.punchT > 0)) { this.punchT = 0.36; this.punchHit = false; } return true; }
      const got = this.pick(sx, sy); if (!got) return false;
      _v.copy(got.hit.point).sub(this.ctx.camera.position).setY(0).normalize();
      if (got.ent.kind === 'car') { this.ctx.thud?.(); return true; }   // (as weak as a punch: a car just thuds)
      this.push(got.ent, got.hit.point, _v.x * 2.2, 0.3, _v.z * 2.2); return true;
    }
    // SET ON FIRE: whatever's under the pointer (a person, a thing, a car), or the ground there
    if (this.tool === 'fire') {
      const got = this.pick(sx, sy);
      if (got) { if (got.ent.kind === 'person' && got.ent.p._fanL) { const q = this.ctx.releaseLive(got.ent.p); if (q) { this.people.push(q); q.sandbox = true; got.ent = { kind: 'person', p: q }; } } this.ignite(got.ent); return true; }
      const g = this.groundHit(sx, sy); if (g) this.ignite(null, g); return !!g;
    }
    const got = this.pick(sx, sy);
    if (!got) return false;
    const { ent, hit } = got, cam = this.ctx.camera;
    if (ent.kind === 'person') this.markHome(ent.p);
    if (ent.kind === 'person' && ent.p._fanL) { const q = this.ctx.releaseLive(ent.p); if (q) { this.people.push(q); q.sandbox = true; } }
    if (this.tool === 'delete') { this.remove(ent); return true; }
    if (this.tool === 'control') { if (ent.kind === 'person') this.become(ent.p); return true; }
    if (this.tool === 'choose') { if (ent.kind === 'person') this.choose(ent.p); return true; }
    _v.copy(hit.point).sub(cam.position).normalize();
    if (this.tool === 'fling') { this.push(ent, hit.point, _v.x * 16, 6, _v.z * 16); return true; }
    // grab
    const h = this.held = { ent, id: e.pointerId, sx, sy, depth: hit.distance, last: hit.point.clone(), vel: new THREE.Vector3() };
    if (ent.kind === 'person') {
      const p = ent.p; if (!p.rag || p.rag.up > 0) p.knock(0, 0.2, 0, true);
      const P = p.rag.pos, loc = this.toLocal(p, hit.point);
      let bi = 0, bd = Infinity;
      for (let i = 0; i < P.length / 3; i++) { const d = (P[i * 3] - loc.x) ** 2 + (P[i * 3 + 1] - loc.y) ** 2 + (P[i * 3 + 2] - loc.z) ** 2; if (d < bd) { bd = d; bi = i; } }
      h.point = bi;
    } else if (ent.kind === 'prop') { h.off = ent.q.mesh.position.clone().sub(hit.point); ent.q.held = true; }
    else { const P = ent.c.physics; h.off = new THREE.Vector3(P.x - hit.point.x, 0, P.z - hit.point.z); }
    return true;
  }
  toLocal(p, w) { const par = p.root.parent; return par ? par.worldToLocal(w.clone()) : w.clone(); }
  holdTarget() {
    const h = this.held, r = this.ray(h.sx, h.sy).ray;
    return r.at(h.depth, new THREE.Vector3());
  }
  drop() {
    const h = this.held; this.held = null;
    if (!h) return;
    if (h.ent.kind === 'prop') { h.ent.q.held = false; h.ent.q.v.copy(h.vel); }
    if (h.ent.kind === 'car') this.carVel(h.ent.c.physics, h.vel.x, h.vel.z, true);
  }

  // ---------------------------------------------------------------- doing things to things
  carVel(P, vx, vz, set) {
    const s = Math.sin(P.heading), c = Math.cos(P.heading);
    const f = vx * s + vz * c, l = vx * c - vz * s;     // (into the car's own frame: along it, across it)
    const sp0 = Math.hypot(P.vx, P.vy) || 0;
    if (set) { P.vx = f; P.vy = l; } else { P.vx += f; P.vy += l; }
    // (never faster than a car can really go from being thrown or blasted: no stacking pushes up to thousands of km/h)
    const sp = Math.hypot(P.vx, P.vy), cap = Math.max(LAND_RECORD, sp0); if (sp > cap) { P.vx *= cap / sp; P.vy *= cap / sp; }
    if (!Number.isFinite(P.vx) || !Number.isFinite(P.vy)) { P.vx = 0; P.vy = 0; }
  }
  // WHERE SOMEONE BELONGS: the spot they were on before you first moved them. Let go of them (or stop being
  // them, or once they're back on their feet) and they walk straight back there and stand as they were
  markHome(p) {
    if (!p || p.home || p === this.me) return;
    p.home = { x: p.x, z: p.z, face: p.face, par: p.root.parent };
    (this.homed || (this.homed = new Set())).add(p);
  }
  goHome(dt) {
    if (!this.homed) return;
    for (const p of this.homed) {
      const H = p.home;
      if (!p.root.parent || p.root.parent !== H.par) { this.homed.delete(p); p.home = null; continue; }
      if (p === this.me || p.rag || p.panic || p.dead || (this.held && this.held.ent.p === p) || (p === this.chosen && this.cmd)) { p._homeAt = 0; continue; }
      const d = Math.hypot(p.x - H.x, p.z - H.z);
      if (d > 0.35) { if (!p.queue.length) p.queue.push(d > 8 ? { go: [H.x, H.z], run: true } : { go: [H.x, H.z] }); p._homeAt = 0; }
      else if (!p.queue.length) {
        // (there: turned back the way they faced, and standing as they were)
        let df = H.face - p.face; df = Math.atan2(Math.sin(df), Math.cos(df)); p.face += df * Math.min(1, dt * 6);
        p.want = 'STAND';
      }
    }
  }
  push(ent, at, vx, vy, vz) {
    if (ent.kind === 'person') this.markHome(ent.p);
    if (ent.kind === 'person') { const par = ent.p.root.parent; if (par) { par.updateMatrixWorld(); const m = new THREE.Matrix3().setFromMatrix4(par.matrixWorld).invert(); _w.set(vx, vy, vz).applyMatrix3(m); ent.p.knock(_w.x, _w.y, _w.z); } else ent.p.knock(vx, vy, vz); if (ent.p === this.me) this.jump.y = 0; }
    else if (ent.kind === 'prop') { const q = ent.q; q.v.x += vx * 40 / q.m * 0.5; q.v.y += vy * 40 / q.m * 0.5; q.v.z += vz * 40 / q.m * 0.5; q.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(12); }
    else this.carVel(ent.c.physics, vx * 0.6, vz * 0.6, false);
  }
  blast(at, R, power) {
    for (const { C, q } of this.ctx.fansNear?.(at, R) || []) { const p = this.ctx.takeFan(C, q); if (p) { this.people.push(p); p.sandbox = true; } }
    for (const [o, ent] of this.pickables()) {
      o.getWorldPosition(_v); const d = _v.distanceTo(at); if (d > R) continue;
      const k = power * (1 - d / R) ** 1.2; _w.copy(_v).sub(at).setY(0); if (_w.lengthSq() < 1e-4) _w.set(Math.random() - 0.5, 0, Math.random() - 0.5); _w.normalize();
      this.push(ent, _v, _w.x * k, k * 0.55, _w.z * k);
    }
  }
  // ---------------------------------------------------------------- fire
  // something catches: it burns for a while, flames and black smoke on it wherever it goes, and catches what's
  // close by. Someone alight panics and runs, then drops and rolls, and it goes out; they get up sooty.
  // A patch of ground burns where it is and dies down
  ignite(ent, at) {
    const same = (f) => ent && f.ent && (f.ent.kind === ent.kind) && (f.ent.p === ent.p && f.ent.q === ent.q && f.ent.c?.obj === ent.c?.obj);
    if (this.fires.some(same)) return;
    if (this.fires.length >= 14) return;     // (enough fire for one place: what's alight has to burn out first)
    const life = !ent ? 14 : ent.kind === 'person' ? 9 : ent.kind === 'car' ? 30 : 18;
    if (ent?.kind === 'person') this.markHome(ent.p);
    this.fires.push({ ent, at: at ? at.clone() : new THREE.Vector3(), t: 0, life, key: 'sbf' + (this._fk = (this._fk || 0) + 1), runT: 0 });
  }
  fireAt(f, out) {
    const e = f.ent;
    if (!e) return out.copy(f.at);
    if (e.kind === 'person') { e.p.root.getWorldPosition(out); out.y += e.p.rag ? 0.25 : 0.9; return out; }
    if (e.kind === 'prop') return out.copy(e.q.mesh.position);
    const o = e.c.obj; o.getWorldPosition(out); out.y += 0.5; return out;
  }
  updateFires(dt) {
    if (!this.fires.length) return;
    this._spreadT = (this._spreadT || 0) - dt;
    const spread = this._spreadT <= 0; if (spread) this._spreadT = 0.5;
    for (const f of this.fires) {
      f.t += dt;
      // how fiercely: catching, burning, dying down
      const lv = Math.min(1, f.t / 1.2) * Math.min(1, (f.life - f.t) / 3);
      const at = this.fireAt(f, _v);
      if (f.ent?.kind === 'person' && !f.ent.p.parent && !f.ent.p.root.parent) { f.t = f.life; continue; }
      this.ctx.fire?.(f.key, at, Math.max(0, lv), dt);
      // someone alight: running about in a panic, then down and rolling (and out quicker for it)
      if (f.ent?.kind === 'person') {
        const p = f.ent.p;
        if (p === this.me) { /* (you: it's your legs) */ }
        else if (f.t < 5.5) { p.panic = true; if ((f.runT -= dt) <= 0) { f.runT = 1 + Math.random(); const a = Math.random() * Math.PI * 2; p.queue.length = 0; p.queue.push({ go: [p.x + Math.sin(a) * 6, p.z + Math.cos(a) * 6], run: true }); } }
        else if (!f.dropped) { f.dropped = true; p.queue.length = 0; p.knock((Math.random() - 0.5) * 1.5, 0.5, (Math.random() - 0.5) * 1.5, true); f.life = Math.min(f.life, f.t + 2.5); }
        if (!f.sooted && f.t > 2) { f.sooted = true; const L = p.body?.look; if (L?.cols) for (const c of L.cols) c.multiplyScalar(0.8); }
      }
      // catching what's near
      if (spread && lv > 0.5) {
        for (const [o, ent] of this.pickables()) {
          if (Math.random() > 0.35) continue;
          o.getWorldPosition(_w); if (ent.kind === 'person') _w.y += 0.9;
          if (_w.distanceTo(at) < (ent.kind === 'car' ? 2.2 : 1.3)) this.ignite(ent);
        }
      }
    }
    for (const f of this.fires) if (f.t >= f.life) { this.ctx.fire?.(f.key, this.fireAt(f, _v), 0, dt); if (f.ent?.kind === 'person') f.ent.p.panic = false; }
    this.fires = this.fires.filter((f) => f.t < f.life);
  }
  remove(ent) {
    if (ent.kind === 'tree') { ent.t.group.removeFromParent(); { const c = ent.t.collider; c.gone = true; c.minX = c.maxX = c.minZ = c.maxZ = 1e9; } this.trees = this.trees.filter((x) => x !== ent.t); return; }
    if (ent.kind === 'person') {
      const p = ent.p; if (p === this.me) this.leave();
      if (!this.people.includes(p)) { p.root.visible = false; return; }      // (one of the game's own: hidden, not torn out of its job)
      p.root.removeFromParent(); p.body?.vest?.removeFromParent(); p.body?.radio?.mesh.removeFromParent(); for (const m of p.body?.shell || []) if (m.userData.sim) m.removeFromParent(); this.ctx.Person.all.delete(p); this.people = this.people.filter((x) => x !== p);
    } else if (ent.kind === 'prop') { ent.q.mesh.removeFromParent(); this.props = this.props.filter((x) => x !== ent.q); }
  }
  clear() {
    if (this.me) this.leave();
    for (const p of this.people) { p.root.removeFromParent(); p.body?.vest?.removeFromParent(); p.body?.radio?.mesh.removeFromParent(); for (const m of p.body?.shell || []) if (m.userData.sim) m.removeFromParent(); this.ctx.Person.all.delete(p); }
    for (const q of this.props) q.mesh.removeFromParent();
    this.people = []; this.props = []; this.fires = [];
  }
  spawn(kind, at, sex) {
    // (a tree: planted for good where you clicked; the Delete tool takes it away again)
    if (typeof kind === 'string' && kind.startsWith('tree:')) {
      const t = this.ctx.plantTree?.(kind.slice(5), at); if (!t) return null;
      (this.trees ??= []).push(t); return t;
    }
    if (this.mats[kind] || typeof kind === 'object') {
      const p = new this.ctx.Person(typeof kind === 'object' ? kind : this.mats[kind], 0);
      if (sex) p.sex = sex;
      const cam = this.ctx.camera.position;
      p.place(at.x, at.z, Math.atan2(cam.x - at.x, cam.z - at.z));
      this.ctx.scene.add(p.root); p.sandbox = true; this.people.push(p);
      this.markHome(p);
      return p;
    }
    const M = this.mats.prop[kind];
    const shapes = {
      cone: () => [new THREE.ConeGeometry(0.17, 0.5, 14).translate(0, 0, 0), 0.25, 1.2],
      tyre: () => [new THREE.TorusGeometry(0.24, 0.12, 10, 20).rotateX(Math.PI / 2), 0.36, 9],
      barrel: () => [new THREE.CylinderGeometry(0.29, 0.29, 0.88, 16), 0.45, 25],
      crate: () => [new THREE.BoxGeometry(0.6, 0.6, 0.6), 0.36, 20],
      ball: () => [new THREE.SphereGeometry(0.22, 16, 12), 0.22, 0.45],
    };
    const [geo, r, m] = shapes[kind]();
    const mesh = new THREE.Mesh(geo, M); mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.position.set(at.x, at.y + r + 0.4, at.z);
    this.ctx.scene.add(mesh);
    const q = { mesh, r, m, kind, v: new THREE.Vector3(), w: new THREE.Vector3(), held: false };
    this.props.push(q);
    return q;
  }

  // ---------------------------------------------------------------- being someone
  become(p) {
    if (this.me && p !== this.me) { const keep = this.captured; this.leave(); if (keep) this.captured = false; }
    if (p._fanL) { const q = this.ctx.releaseLive(p); if (q) { p = q; this.people.push(p); p.sandbox = true; } }
    if (!this.people.includes(p)) {
      // (one of the game's own people has a job; you take over a copy standing where they are)
      p.root.getWorldPosition(_v);
      p = this.spawn(p.mats?.look === 'fan' || p.mats?.look === 'medic' ? p.mats : 'marshal', _v, p.sex);
    }
    if (this.free) { this.free = false; this.ctx.setFreeCam(false); }
    this.markHome(p);
    if (this.me) this.me.isMe = false;
    this.me = p; p.isMe = true; p.queue.length = 0; p.want = 'STAND';
    this.look.yaw = p.face + Math.PI; this.look.pitch = -0.12; this.jump.y = 0; this.jump.v = 0; this.jump.state = null; this.crouch = false;
    this.exitBtn.style.display = 'block'; this.cross.style.display = 'block';
    document.body.classList.add('sb-person');
    this.dropStyle();
    if (this.phone) this.phoneControls(); else this.setCaptured(true);
    this.hintText(); this.paint();
  }
  // THE DRIVER, OUT OF THE CAR: he climbs out beside it and you're him. Stop being him and he stays where you
  // left him; press again to take him back over, or (with him out) to put him back in his seat
  // someone taken right out of the world, with every loose piece of them
  dropPerson(p) {
    if (!p) return;
    p.root.removeFromParent(); p.body?.vest?.removeFromParent(); p.body?.radio?.mesh.removeFromParent();
    for (const m of p.body?.shell || []) if (m.userData.sim) m.removeFromParent();
    this.people = this.people.filter((x) => x !== p); this.ctx.Person.all?.delete?.(p); this.homed?.delete(p);
  }
  // back in his seat (the car's never left without him)
  driverBack() {
    const d = this.driver; this.driver = null;
    if (d) this.dropPerson(d);
    this.ctx.driverIn?.(); this.driverText();
  }
  // get in and drive: back in the seat, and the sandbox put away so you're driving again
  driveAway() {
    // (a car with real doors: he opens his, sits in and swings his legs in, and shuts it, then he's driving)
    const p = this.me, moves = p && p === this.driver && !p.scripted ? this.ctx.driverEnter?.(p) : null;
    if (moves) { p.scripted = true; this.driveBtn.style.display = 'none'; p.queue.length = 0; p.queue.push(...moves, { fn: () => { p.scripted = false; this.leave(); this.driverBack(); this.close(); } }); return; }
    if (p?.scripted) return;
    if (this.me) this.leave(); this.driverBack(); this.close();
  }
  driveCheck() {
    const d = this.driver, show = !!d && this.me === d && !d.rag && !this.jump.state && !d.scripted;
    let near = false;
    if (show) { const s = this.ctx.driverSeat?.(); if (s) for (const side of s.sides) { const dx = d.x - (s.door[side][0]), dz = d.z - (s.door[side][1]); if (dx * dx + dz * dz < 1.4 * 1.4) near = true; } }
    this.canDrive = near;
    this.driveBtn.textContent = this.phone ? 'Drive' : 'Drive  [Z]';
    this.driveBtn.style.display = near ? '' : 'none';
  }
  toggleDriver() {
    const d = this.driver;
    if (d && d.root.parent) {
      if (this.me === d) this.leave(); else this.driverBack();      // (stop being him: he's back in the car)
      return;
    }
    const out = this.ctx.driverOut?.(); if (!out) return;
    const p = this.spawn(out.mats, out.at); if (!p) return;
    p.place(out.at.x, out.at.z, out.face); if (p.home) p.home.face = out.face; p.isDriver = true; this.driver = p;
    this.become(p); this.driverText();
    this.setTool('hit');      // (out of the car, your hands are your hands: always Hit, whatever was picked before)
    // (a car with real doors: he gets out through his, from his seat, before he's yours)
    if (out.moves) { p.scripted = true; p.want = out.pose || 'STAND'; p.queue.push(...out.moves, { fn: () => { p.scripted = false; this.markHome(p); } }); }
  }
  toggleDriverSex() {
    const now = this.ctx.driverSex?.() === 'f' ? 'm' : 'f';
    this.ctx.driverSex?.(now);
    // (him out of the car: swapped where he stands, and still you if you were him)
    const d = this.driver;
    if (d && d.root.parent) {
      const wasMe = this.me === d, x = d.x, z = d.z, face = d.face, home = d.home;
      if (wasMe) { this.leave(); this.ctx.driverOut?.(); }     // (leaving puts him back in the seat: out again, as the other)
      this.driver = null; this.dropPerson(d);
      const p = this.spawn(d.mats, new THREE.Vector3(x, 0, z)); p.place(x, z, face); p.home = home; if (home) this.homed?.add(p); p.isDriver = true; this.driver = p;
      if (wasMe) this.become(p);
    }
    this.driverText();
  }
  driverText() {
    if (this.sexBtn) this.sexBtn.textContent = this.ctx.driverSex?.() === 'f' ? 'Driver: Female' : 'Driver: Male';
    if (!this.driverBtn) return;
    const d = this.driver && this.driver.root.parent ? this.driver : null;
    this.driverBtnState = d ? (this.me === d ? 'me' : 'out') : 'in';
    this.driverBtn.textContent = !d ? 'Be the driver' : this.me === d ? 'Driver back in the car' : 'Be the driver again';
    if (d && this.me !== d) this.driverBtn.textContent = 'Be the driver again';
  }
  leave() {
    const p = this.me; this.me = null; if (p) p.crouching = false;
    if (p && p === this.driver) { p.isMe = false; this.driverBack(); if (this.driveBtn) this.driveBtn.style.display = 'none'; }   // (the driver never left standing: back in his seat)
    else if (p) { p.isMe = false; p.queue.length = 0; p.want = 'STAND'; if (!firstPerson(p, false) && p.head) p.head.visible = true; }
    this.keys.clear(); this.crouch = false;
    this.setCaptured(false);
    document.body.classList.remove('sb-person');
    this.dropStyle();
    this.exitBtn.style.display = 'none'; this.cross.style.display = 'none'; this.runOn = false;
    if (this.driverBtn) this.driverText();
    this.phoneControls();
    this.hintText();
  }
  // which way he's asked to go (forward, sideways; -1..1) and whether to run: the keys, or the phone's stick and toggles
  wish() {
    const k = this.keys, J = this.joyL;
    if (J && (Math.abs(J.x) > 0.12 || Math.abs(J.y) > 0.12)) {
      const m = Math.min(1, Math.hypot(J.x, J.y));
      // (sprinting any way he can face: in third person he turns to run where you push; in first person, where you look)
      return { fwd: -J.y, side: J.x, run: m > 0.92 && (this.view !== 1 || -J.y > 0.3), mag: m };
    }
    const fwd = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0), side = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    return { fwd, side, run: (k.has('ShiftLeft') || k.has('ShiftRight') || this.runOn) && (fwd > 0 || (this.view !== 1 && (fwd !== 0 || side !== 0))), mag: 1 };
  }
  // the punch, thrown: wound back, then out; when the fist is out, whoever's within reach in front gets it
  punch(dt) {
    const p = this.me; if (!(this.punchT > 0) || !p || p.rag) { if (this._fist && p) { p.fists(false); this._fist = false; } this.punchT = 0; return; }
    this.punchT -= dt;
    p.want = this.punchT > 0.22 ? 'SB_PWIND' : 'SB_PUNCH';
    if (!this._fist) { p.fists(true); this._fist = true; }       // (a punch is thrown with a fist)
    if (this.punchT <= 0) { p.fists(false); this._fist = false; }
    if (!this.punchHit && this.punchT <= 0.16) {
      this.punchHit = true;
      p.root.getWorldPosition(_v); _v.y += 1.3;
      const fx = -Math.sin(this.look.yaw), fz = -Math.cos(this.look.yaw);
      let best = null, bd = 1.7;
      for (const [o, ent] of this.pickables()) {
        o.getWorldPosition(_w); if (ent.kind === 'person') _w.y += 1.1; else if (ent.kind === 'car') _w.y += 0.5;
        const dx = _w.x - _v.x, dz = _w.z - _v.z, d = Math.hypot(dx, dz) - (ent.kind === 'car' ? 1.6 : 0);
        if (d > bd || (dx * fx + dz * fz) < 0.2 * Math.hypot(dx, dz)) continue;      // (in reach, and in front)
        best = { ent, at: _w.clone() }; bd = d;
      }
      // (a punch is weak: a person takes a step or two back from it; a car doesn't move at all, it just thuds)
      if (best?.ent.kind === 'car') this.ctx.thud?.();
      else if (best) this.push(best.ent, best.at, fx * 2.2, 0.3, fz * 2.2);
    }
  }
  driveMe(dt) {
    const p = this.me, k = this.keys;
    if (p.scripted || p.stumbling) return;      // (getting in or out of the car, or stumbling from a push: his moves are his own till he's done)
    if (!this.climb && p.keyed && !p.queue.some((q) => q.keys)) p.keyed = false;   // (off the wall or the tree, however that happened: his own poses again)
    if (p.rag) { p.queue.length = 0; this.jump.y = 0; this.jump.v = 0; this.jump.state = null; return; }       // (knocked down: nothing to do till he's up)
    // jumping: no walking; carried along by the run-up, posed for each part of it
    const j = this.jump;
    if (j.state === 'climb') { this.climbing(dt); return; }
    if (j.state) {
      // (the run-up carried on through it: he keeps going, his stride with him, at the same pace; a running
      // jump doesn't stop to crouch, and lands rolling straight on into the next stride)
      const sp0 = Math.hypot(j.vx, j.vz), fast = sp0 > 4;
      const carry = j.state === 'prep' ? (fast ? 1 : 0.5) : j.state === 'land' ? (fast ? 1 : 0.35) : 1, sp = sp0 * carry;
      p.queue.length = 0;
      if (sp > 0.2) { const ux = j.vx / sp0, uz = j.vz / sp0; p.queue.push(fast ? { go: [p.x + ux * 2, p.z + uz * 2], run: true } : { go: [p.x + ux * 2, p.z + uz * 2], v: sp }); p.gait.spd = fast ? sp / 4.6 : 1; }
      p.airT = j.state === 'air' ? 1 : j.state === 'prep' && !fast ? 0.3 : 0;
      // (which foot he springs off: the one that was down when he went, kept for the whole jump)
      if (j.state === 'prep' || j.lead == null) j.lead = Math.sin(p.phase || 0) >= 0 ? 'L' : 'R';
      if (fast) p.want = j.state === 'land' ? 'SB_RJ_LAND' : j.state === 'prep' || j.v > 2.2 ? 'SB_RJ_UP_' + j.lead : j.v > -1.2 ? 'SB_RJ_AIR_' + j.lead : 'SB_RJ_DOWN_' + j.lead;
      else p.want = j.state === 'prep' ? 'SB_JPREP' : j.state === 'land' ? 'SB_JLAND' : j.v > 2.2 ? 'SB_JUP' : j.v > -1.5 ? 'SB_JTUCK' : 'SB_JREACH';
      if (j.state === 'land') j.lead = null;
      return;
    }
    p.airT = 0;
    const W = this.wish(), fwd = W.fwd, side = W.side;
    // (the way the camera looks, flattened: forward and right)
    const fx = -Math.sin(this.look.yaw), fz = -Math.cos(this.look.yaw), rx = Math.cos(this.look.yaw), rz = -Math.sin(this.look.yaw);
    let mx = fx * fwd + rx * side, mz = fz * fwd + rz * side;
    const len = Math.hypot(mx, mz);
    const sprint = W.run && !this.crouch;
    if (len > 0.01) {
      mx /= len; mz /= len;
      const v = (this.crouch ? 0.9 : sprint ? 6.2 : 1.7) * (sprint ? 1 : Math.max(0.4, W.mag));
      p.queue.length = 0;
      p.queue.push(sprint ? { go: [p.x + mx * 2, p.z + mz * 2], run: true } : { go: [p.x + mx * 2, p.z + mz * 2], v: v / Math.max(0.5, p.gait.spd) });
      if (sprint) p.gait.spd = 6.2 / 4.6; else p.gait.spd = 1;
      // (first person, walking sideways or back: he keeps facing where you look)
      if (this.view === 1 && fwd <= 0) { p.queue[0].sidestep = true; p.face = Math.atan2(fx, fz); }
    } else {
      p.queue.length = 0;
      if (this.view === 1) p.face = Math.atan2(fx, fz);
    }
    p.want = this.crouch ? 'SB_CROUCH' : 'STAND';
    p.crouching = this.crouch;     // (his walk becomes the crouching walk: pits.js)
  }
  // after his update: the jump on top of where his feet are
  afterMe(dt) {
    const p = this.me, j = this.jump;
    if (p.scripted) { this.lastSup = null; return; }    // (in the car's doorway: not pushed out of it)
    if (p.rag) { this.lastSup = null; return; }
    // SOLID THINGS: nothing taller than you can step is walked through; it pushes you back out. Low things
    // (a car, the Armco, tyres) you can jump up onto and stand on; a fence or a tree you climb by walking into it
    const sup = this.supportAt(p.x, p.z);
    if (this.lastSup != null && j.state !== 'climb') {
      const dSup = sup - this.lastSup;
      if (j.state === 'air' || j.state === 'prep') { j.y -= dSup; if (j.y < 0 && j.v <= 0) j.y = 0; }
      else if (dSup < -0.35) { j.state = 'air'; j.v = 0; j.y = -dSup; j.vx = 0; j.vz = 0; }          // (walked off the edge: falling)
    }
    this.lastSup = sup;
    // TOO STEEP TO WALK UP (a ramp's sides, a bank): over about 40 degrees (50 running at it) he can't get up it, and
    // anything steeper than that he slides back down; only on the bare ground, not up on something
    if (!j.state && !this.onCar) {
      const G = this.ctx.groundAt, y0 = p.root.position.y + 0.5, e = 0.35;
      if (Math.abs(sup - G(p.x, p.z, y0)) < 0.05) {
        const gx = (G(p.x + e, p.z, y0) - G(p.x - e, p.z, y0)) / (2 * e), gz = (G(p.x, p.z + e, y0) - G(p.x, p.z - e, y0)) / (2 * e), sl = Math.hypot(gx, gz);
        const limit = this.wish().run ? 1.2 : 0.85;
        if (sl > limit && this._px != null) {
          const ux = gx / sl, uz = gz / sl, up = (p.x - this._px) * ux + (p.z - this._pz) * uz;
          const back = Math.max(0, up) + Math.min(0.6, (sl - limit) * 0.8) * dt * 3;     // (no way up, and sliding back)
          p.x -= ux * back; p.z -= uz * back; p.root.position.x = p.x; p.root.position.z = p.z;
        }
      }
    }
    // (the edge of the world, 30 m past the track: walked into, you stop there)
    { const back = this.ctx.edgeBack?.(p.x, p.z); if (back) { p.x = back[0]; p.z = back[1]; p.root.position.x = p.x; p.root.position.z = p.z; } }
    this._px = p.x; this._pz = p.z;
    if (j.state !== 'climb' && !this.posing) this.walls(p, sup + j.y);     // (posing against the car: up against it on purpose)
    // standing on a car: carried along with it
    // RIDING ON A CAR: carried along and round with it, wherever on it he's walked to (kept where he is on the car,
    // its turning turning him too). Crouched, he holds on, up to about 1.5 g of braking, cornering or speeding up;
    // standing, about 0.6 g. More than that and he's thrown off, going the way the car was going; fast, he's thrown
    // off his feet and tumbles
    const P = this.onCarP;
    if (this.onCar && P && j.state !== 'air' && j.state !== 'climb') {
      const R = this.ride;
      if (R && R.P === P && dt > 0) {
        const sn0 = Math.sin(R.h), cs0 = Math.cos(R.h), dx = p.x - R.x, dz = p.z - R.z, la = dx * sn0 + dz * cs0, lb = dx * cs0 - dz * sn0;
        const sn = Math.sin(P.heading), cs = Math.cos(P.heading);
        p.x = P.x + la * sn + lb * cs; p.z = P.z + la * cs - lb * sn; p.face += P.heading - R.h;
        p.root.position.x = p.x; p.root.position.z = p.z;
        const vx = (P.x - R.x) / dt, vz = (P.z - R.z) / dt, ax = (vx - R.vx) / dt, az = (vz - R.vz) / dt;
        R.a += (Math.hypot(ax, az) - R.a) * Math.min(1, dt * 8);         // (smoothed: a frame's jitter isn't a jolt)
        const limit = (this.crouch ? 1.5 : 0.6) * 9.81;
        if (R.a > limit && R.n > 10) {
          const sp = Math.hypot(R.vx, R.vz);
          this.ride = null; this.onCar = null; this.onCarP = null;
          if (sp > 8) { p.knock(R.vx * 0.8, 2, R.vz * 0.8, true); return; }
          j.state = 'air'; j.v = 1.2; j.vx = R.vx; j.vz = R.vz; j.y = Math.max(j.y, 0.05);
          return;
        }
        R.x = P.x; R.z = P.z; R.h = P.heading; R.vx = vx; R.vz = vz; R.n++;
      } else this.ride = { P, x: P.x, z: P.z, h: P.heading, vx: this.onCar[0], vz: this.onCar[1], a: 0, n: 0 };
    } else if (this.onCar && j.state !== 'air' && j.state !== 'climb') { p.x += this.onCar[0] * dt; p.z += this.onCar[1] * dt; p.root.position.x = p.x; p.root.position.z = p.z; }
    else if (j.state !== 'air') this.ride = null;
    if (j.state === 'prep') { j.t -= dt; if (j.t <= 0) { j.state = 'air'; j.v = this.crouch ? 3.2 : 4.2; } }
    else if (j.state === 'air') {
      j.v -= GRAV * dt; j.y += j.v * dt;
      if (j.y <= 0) {
        // (dropping off a fence or a wall lands just as a jump does, a deeper soak-up the further he fell; only a
        // really long drop, seven metres or more, takes him off his feet)
        const hard = j.v < -12, vLand = j.v;
        j.y = 0; j.v = 0; j.state = 'land'; j.t = Math.hypot(j.vx, j.vz) > 4 ? 0.08 : 0.22 + Math.min(0.2, Math.max(0, -vLand - 5) * 0.04);
        if (hard) { j.state = null; p.knock(j.vx * 0.3, 0.5, j.vz * 0.3, true); }
      }
    } else if (j.state === 'land') { j.t -= dt; if (j.t <= 0) j.state = null; }
    if (j.state === 'climb') p.root.position.y = this.ctx.groundAt(p.x, p.z) + j.y;
    else p.root.position.y = sup + j.y;
    this.stairs(p, dt, sup);
    if (this.posing) this.holdPose(p, dt);
    if (this.climb) this.climbIK(p);
    if (!firstPerson(p, this.view === 1) && p.head) p.head.visible = this.view !== 1;
  }
  // ---------------------------------------------------------------- moves, on command
  choose(p) { this.chosen = p; this.cmd = null; }
  newTester() {
    const cam = this.ctx.camera, d = new THREE.Vector3(); cam.getWorldDirection(d); d.y = 0; d.normalize();
    const at = cam.position.clone().addScaledVector(d, 4); at.y = this.ctx.groundAt(at.x, at.z);
    const p = this.spawn('marshal', at, Math.random() < 0.5 ? 'f' : 'm'); this.choose(p); return p;
  }
  // what each move is, on whoever's chosen: walking ones loop back and forth over 7 m; poses hold; one-offs play
  command(id) {
    const p = this.chosen && this.chosen.root.parent ? this.chosen : this.newTester();
    if (p === this.me) this.leave();
    if (p.rag) p.rag = null;
    p.queue.length = 0; p.crouching = false; p.keyed = false; p.noIdle = true; p.panic = false; p.stagger = false; p._stairWalk = false;
    p.idleAct = null; p.want = 'STAND';
    this.cmd = id ? MOVE_NAMES[id] : null;
    if (!id) { p.noIdle = false; return; }
    const f = p.face, fx = Math.sin(f), fz = Math.cos(f), A = [p.x, p.z], B = [p.x + fx * 7, p.z + fz * 7];
    const loop = (step) => { const go = (to) => ({ ...step, go: to }); const seq = () => [go(B), go(A), { fn: () => { if (this.chosen === p && this.cmd === MOVE_NAMES[id]) p.queue.push(...seq()); } }]; p.queue.push(...seq()); };
    const at = (k) => [p.x + fx * k, p.z + fz * k];
    switch (id) {
      case 'walk': loop({ v: 1.6 }); break;
      case 'walkslow': loop({ v: 0.9 }); break;
      case 'jog': loop({ v: 4.2 }); break;
      case 'sprint': loop({ v: 7.0 }); break;
      case 'crouchwalk': p.crouching = true; p.want = 'SB_CROUCH'; loop({ v: 0.9 }); p.queue.unshift({ pose: 'SB_CROUCH', t: 0.4 }); break;
      case 'crouch': p.queue.push({ pose: 'SB_CROUCH', t: 1e9 }); break;
      case 'jump': p.queue.push({ keys: [
        { t: 0, pose: 'STAND' }, { t: 0.28, pose: 'SB_JPREP' }, { t: 0.42, pose: 'SB_JUP', lift: 0.25 },
        { t: 0.62, pose: 'SB_JTUCK', lift: 0.55 }, { t: 0.82, pose: 'SB_JREACH', lift: 0.3 }, { t: 0.95, pose: 'SB_JLAND', lift: 0 }, { t: 1.35, pose: 'STAND' }], after: 'STAND' }); break;
      case 'runjump': p.queue.push({ go: at(-6), v: 4.2 }, { face: f }, { go: A, v: 4.6 }, { keys: [
        { t: 0, pose: 'SB_RJ_UP_L', at: A }, { t: 0.18, pose: 'SB_RJ_UP_L', at: at(1.0), lift: 0.3 }, { t: 0.42, pose: 'SB_RJ_AIR_L', at: at(2.4), lift: 0.6 },
        { t: 0.66, pose: 'SB_RJ_DOWN_L', at: at(3.7), lift: 0.25 }, { t: 0.78, pose: 'SB_RJ_LAND', at: at(4.3), lift: 0 }, { t: 1.05, pose: 'STAND', at: at(4.9) }], after: 'STAND' }); break;
      case 'mantle': {     // (the climb-up onto a 1 m ledge, as he does it onto a wall: lifted a metre, moved on half a metre)
        const keys = [{ t: 0, pose: 'STAND' }]; for (let k = 0; k <= 9; k++) { const f = k / 9, sm = (a, b) => { const x = Math.max(0, Math.min(1, (f - a) / (b - a))); return x * x * (3 - 2 * x); };
          keys.push({ t: 0.25 + f * 0.9, pose: climbUpAt(f), lift: sm(0.08, 0.72), at: at(0.5 * sm(0.3, 0.85)) }); }
        keys.push({ t: 1.6, pose: 'STAND', lift: 1, at: at(0.5) }, { t: 2.3, pose: 'STAND', lift: 0, at: at(0.5) });
        p.queue.push({ keys, after: 'STAND' }); break;
      }
      case 'stumble': p.stumble(-fx * 3.2, -fz * 3.2); break;
      case 'knock': p.knock(-fx * 6, 3, -fz * 6, true); break;
      case 'stairs': {
        const st = STAIRS[0]; if (!st) { this.cmd = 'Stairs: only in the test area'; break; }
        const cx = st.x0 + st.width / 2, z0 = st.z0 - 1.2, z1 = st.z0 + st.n * st.tread - 0.2;
        p.place(cx, z0, 0); p._stairWalk = true;
        const seq = () => [{ go: [cx, z1], v: 1.1 }, { wait: 0.6 }, { go: [cx, z0], v: 1.0, back: false }, { wait: 0.6 }, { fn: () => { if (this.chosen === p && this.cmd === MOVE_NAMES.stairs) p.queue.push(...seq()); } }];
        p.queue.push(...seq()); break;
      }
      default:
        if (id.startsWith('IDLE_') || id.startsWith('SB_')) p.queue.push({ pose: id, t: 1e9 });
    }
  }
  // (each frame: the chosen person's name tag, and stairs walked by someone told to)
  movesFrame(dt) {
    const p = this.chosen;
    if (!p || !p.root.parent || !this.open) { this.tag.style.display = 'none'; return; }
    if (p._stairWalk) this.stairs(p, dt, null);
    const v = new THREE.Vector3(); p.root.getWorldPosition(v); v.y += 2.05; v.project(this.ctx.camera);
    if (v.z > 1) { this.tag.style.display = 'none'; return; }
    const r = this.ctx.renderer.domElement.getBoundingClientRect();
    this.tag.style.display = 'block'; this.tag.style.left = r.left + (v.x + 1) / 2 * r.width + 'px'; this.tag.style.top = r.top + (1 - v.y) / 2 * r.height + 'px';
    this.tag.textContent = (this.cmd || 'Chosen') + (p.rag ? ' · ragdoll' : '');
  }
  // CLIMBING, the hands and feet ON the wall or fence (they hung in the air in front of it): hand over hand, each hand
  // gripping above the other in turn, the feet on it lower down, stepping up in time; over a wall's top, both hands
  // pressed on the top edge until he's up past them
  climbIK(p) {
    const c = this.climb, o = c.ob; if (!o) return;
    p.root.updateMatrixWorld(true);
    // (the face of it: how far the person's middle is from its surface, along its outward normal)
    const bx = o.uz, bz = -o.ux, la = (p.x - o.x) * o.ux + (p.z - o.z) * o.uz, lb = (p.x - o.x) * bx + (p.z - o.z) * bz;
    const cla = Math.max(-o.hl, Math.min(o.hl, la)), clb = Math.max(-o.hw, Math.min(o.hw, lb));
    const wx = o.x + o.ux * cla + bx * clb, wz = o.z + o.uz * cla + bz * clb;      // (nearest point of it)
    const tx = -c.nz, tz = c.nx, feet = p.root.position.y;
    if (c.mantle != null) {
      if (c.mantle < 0.62) { const top = c.top + 0.03, k = 1 - Math.max(0, (c.mantle - 0.45) / 0.17);
        for (const [side, sd] of [['L', 1], ['R', -1]]) armIK(p, side, _st2.set(wx - c.nx * 0.12 + tx * sd * 0.24, top, wz - c.nz * 0.12 + tz * sd * 0.24), k); }
      return;
    }
    const b = 0.5 - 0.5 * Math.cos(c.ph * Math.PI);           // (0: left hand high, right foot high; 1: the other way)
    const handH = (hi) => feet + (hi ? 2.0 : 1.7), footH = (hi) => feet + (hi ? 0.55 : 0.2);
    const top = c.kind === 'fence' || c.kind === 'concrete' ? c.top : Infinity;
    for (const [side, sd, hiK] of [['L', 1, 1 - b], ['R', -1, b]]) {
      const hy = Math.min(top - 0.02, feet + 1.7 + 0.3 * hiK);
      armIK(p, side, _st2.set(wx + c.nx * 0.03 + tx * sd * 0.22, hy, wz + c.nz * 0.03 + tz * sd * 0.22), 1);
      legIK(p, side, _st2.set(wx + c.nx * 0.08 + tx * sd * 0.14, feet + 0.15 + 0.35 * (1 - hiK) + 0.07, wz + c.nz * 0.08 + tz * sd * 0.14), 1);
    }
    void handH; void footH;
  }
  // POSING WITH THE CAR (B, near your car when it's stopped): leaning on its side, sat on its nose, an arm on its
  // roof (a car with one), B again for the next; move, and you step away. Placed by the car's own shape, measured
  // once (its length, width, and the height of the nose and roof under where you'd lean, sit or rest an arm);
  // the hands put exactly onto it (see armIK)
  cyclePose() {
    const p = this.me, pl = this.ctx.player(); if (!p || !pl?.obj || p.rag || p.scripted || this.jump.state) return;
    if (Math.hypot(pl.physics.vx || 0, pl.physics.vy || 0) > 0.5) return;
    const sh = this.carShape(pl.obj);
    const near = Math.hypot(p.x - pl.obj.position.x, p.z - pl.obj.position.z) < Math.max(sh.hl, sh.hw) + 2.5;
    if (!near && !this.posing) return;
    const kinds = sh.roof ? ['lean', 'sit', 'roof'] : ['lean', 'sit'];
    const i = this.posing ? kinds.indexOf(this.posing.kind) + 1 : 0;
    if (i >= kinds.length) { this.posing = null; this.me.want = 'STAND'; return; }
    // (which side: the one you're on)
    _st.set(p.x, 0, p.z); pl.obj.worldToLocal(_st);
    this.posing = { kind: kinds[i], side: _st.x >= 0 ? 1 : -1 };
  }
  carShape(obj) {
    if (obj.userData._shape) return obj.userData._shape;
    obj.updateMatrixWorld(true);
    const inv = obj.matrixWorld.clone().invert(), box = new THREE.Box3(), b = new THREE.Box3(), m = new THREE.Matrix4();
    obj.traverse((o) => { if (!o.isMesh || !o.visible || !o.geometry) return; const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); if (!g.boundingBox || !isFinite(g.boundingBox.min.x)) return;
      b.copy(g.boundingBox).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)); if (b.max.y - b.min.y < 4) box.union(b); });
    const ray = new THREE.Raycaster(), meshes = []; ray.layers.enable(31); obj.traverse((o) => { if (o.isMesh && o.visible) meshes.push(o); });
    const topAt = (x, z) => { const o = obj.localToWorld(new THREE.Vector3(x, box.max.y + 1, z)), d = new THREE.Vector3(0, -1, 0);
      ray.set(o, d); const h = ray.intersectObjects(meshes, false)[0]; return h ? obj.worldToLocal(h.point.clone()).y : box.min.y + 0.4; };
    const hl = Math.max(box.max.z, -box.min.z), hw = Math.max(box.max.x, -box.min.x);
    const front = box.max.z - 0.3, nose = topAt(0, front), roof = topAt(hw * 0.5, 0), mid = topAt(0, 0);
    return (obj.userData._shape = { hl, hw, front, nose, roofY: roof, roof: mid > 1.05 && roof > 1.0, sideZ: 0 });
  }
  holdPose(p, dt) {
    const pl = this.ctx.player(), P = this.posing, obj = pl?.obj;
    const moving = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].some((k) => this.keys.has(k)) || (this.joy && Math.hypot(this.joy.x || 0, this.joy.y || 0) > 0.3);
    if (!obj || moving || p.rag || Math.hypot(pl.physics.vx || 0, pl.physics.vy || 0) > 0.5) { this.posing = null; p.want = 'STAND'; return; }
    const S = this.carShape(obj), s = P.side;
    const yaw = new THREE.Euler().setFromQuaternion(obj.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y;
    let lx, lz, ly = null, face;
    if (P.kind === 'lean') { lx = s * (S.hw + 0.34); lz = S.hl * 0.3; face = s * Math.PI / 2; p.want = 'SB_POSE_LEAN'; }
    else if (P.kind === 'sit') { lx = 0; lz = S.front + 0.12; face = 0; ly = S.nose - 0.95 + 0.02; p.want = 'SB_POSE_SIT'; }
    else { lx = s * (S.hw + 0.38); lz = 0; face = 0; p.want = 'SB_POSE_ROOF'; }
    _st.set(lx, 0, lz); obj.localToWorld(_st);
    const k = Math.min(1, dt * 6);
    p.x += (_st.x - p.x) * k; p.z += (_st.z - p.z) * k;
    let df = yaw + face - p.face; df = Math.atan2(Math.sin(df), Math.cos(df)); p.face += df * k;
    p.root.position.x = p.x; p.root.position.z = p.z;
    p.root.position.y = ly != null ? obj.localToWorld(_st2.set(0, ly, 0)).y : this.ctx.groundAt(p.x, p.z);
    p.root.rotation.y = p.face;
    p.root.updateMatrixWorld(true);
    // the hands onto the car
    if (P.kind === 'sit') {
      for (const [side, sx] of [['L', 1], ['R', -1]]) armIK(p, side, obj.localToWorld(_st2.set(sx * 0.3, S.nose + 0.03, S.front - 0.05)), 0.8);
      // (the feet down on the ground in front, if it's close enough; otherwise they hang)
      const gy = this.ctx.groundAt(p.x, p.z);
      for (const [side, sx] of [['L', 1], ['R', -1]]) { const t = obj.localToWorld(_st2.set(sx * 0.17, 0, S.front + 0.75)); t.y = gy + 0.08; legIK(p, side, t, 0.9); }
    } else if (P.kind === 'roof') {
      const side = s > 0 ? 'R' : 'L';      // (the arm nearer the car)
      armIK(p, side, obj.localToWorld(_st2.set(s * (S.hw - 0.12), S.roofY + 0.04, 0.12)), 1);
    }
  }
  // WALKING UP AND DOWN STAIRS, a step at a time: each foot goes from one tread to the one two above (the other
  // foot's always on the tread between), lifted up over the edge of the tread in between, then planted while the
  // body rises over it. The legs reach those exact spots: hip and knee worked out from where the foot has to be
  // (a thigh and a shin, 45 cm each), the knee bending forward, the foot kept level on the tread. The body
  // goes up one riser for every tread it passes, smoothly
  stairs(p, dt, sup) {
    const j = p === this.me ? this.jump : {}, st = stairsAt(p.x, p.z);
    const on = !!st && !j.state && !p.rag && !p.keyed;
    p.stairK = (p.stairK || 0) + ((on ? 1 : 0) - (p.stairK || 0)) * Math.min(1, dt * 10);
    const K = p.stairK; if (K < 0.01 || !st) return;
    const n = st.n, T = st.tread, Rz = st.riser, H = st.H, y0 = st.y0;
    const t = (p.z - st.z0) / T - 0.5;                     // (where the body is, in treads: 0 over the first)
    const top = (i) => y0 + (i < 0 ? 0 : i >= n ? H : (i + 1) * Rz);
    // (the body at the height of the lower foot's tread, a touch under: so the trailing leg is near straight and the
    // leading one bent up onto its tread; any higher and neither foot could reach)
    const rootY = y0 + Math.max(0, Math.min(H, Rz * t - 0.06));
    if (p.torso) p.torso.rotation.x += 0.14 * K;      // (leaning into the climb a little)
    p.root.position.y += (rootY - p.root.position.y) * K;
    p.root.updateMatrixWorld(true);
    const ss = (e) => e * e * (3 - 2 * e);
    for (const [q, th, kn, ank] of [[0, p.thL, p.knL, 'ankL'], [1, p.thR, p.knR, 'ankR']]) {
      if (!th || !kn) continue;
      // (running up: two treads at a time, each foot from one to the one four above)
      const sk = p.runK > 0.5 || (p === this.me && this.keys.has('ShiftLeft')) ? 2 : 1;
      const c = (t - q * sk) / (2 * sk), k = Math.floor(c), u = c - k;
      const from = 2 * sk * k + q * sk - sk, to = from + 2 * sk;
      const w = ss(Math.min(1, u * 2));                    // (swinging in the first half, planted in the second)
      const fz = st.z0 + (from + 0.5 + (to - from) * w) * T;
      const fy = top(from) + (top(to) - top(from)) * w + Math.sin(Math.PI * w) * 0.13 + 0.07;   // (0.07: the ankle above the tread)
      // (into the hips' frame: the leg swings in its y-z plane there)
      const par = th.parent; par.updateMatrixWorld(true);
      _st.set(p.x + (th.position.x ? 0 : 0), fy, fz); par.worldToLocal(_st);
      const hy = _st.y - th.position.y, hz = _st.z - th.position.z;
      const d = Math.min(0.89, Math.max(0.3, Math.hypot(hy, hz))), L1 = 0.45, L2 = 0.45;
      const a = Math.atan2(hz, -hy), b = Math.acos(Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
      const thigh = a + b, bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2))));
      th.rotation.x += (-thigh - th.rotation.x) * K; kn.rotation.x += (bend - kn.rotation.x) * K;
      p[ank] = (p[ank] || 0) * (1 - K) + (thigh - bend) * K;          // (the foot level: turned back by the shin's lean)
    }
  }
  // what's solid round here (the barriers, walls, buildings, fences, trees and the cars), each with its top
  solids(x, z) { return this.ctx.solidsNear?.(x, z) || []; }
  // the ground under you: the real ground, or the top of something you're up on (anything whose top is no
  // higher than a step above your feet, and whose footprint you're over)
  supportAt(x, z) {
    const p = this.me, g0 = this.ctx.groundAt(x, z, p ? (this.lastSup ?? p.root.position.y) + 0.5 : undefined), g = g0;
    if (!p) return g;
    const feet = (this.lastSup ?? g) + (this.jump.state === 'climb' ? 0 : this.jump.y);
    let best = g; this.onCar = null;
    for (const s of this.solids(x, z)) {
      if (s.top <= best || s.top > feet + 0.3 || (s.base != null && s.base > feet + 1.85)) continue;
      const o = s.ob, la = (x - o.x) * o.ux + (z - o.z) * o.uz, lb = (x - o.x) * o.uz - (z - o.z) * o.ux;
      if (Math.abs(la) < o.hl + 0.12 && Math.abs(lb) < o.hw + 0.12) { best = s.top; this.onCar = s.vel || null; this.onCarP = s.P || null; }
    }
    return best;
  }
  // pushed back out of anything too tall to step onto; walking into a fence or a tree, you start up it
  walls(p, feet) {
    const r = 0.28, W = this.wish();
    const fx = -Math.sin(this.look.yaw), fz = -Math.cos(this.look.yaw), rx = Math.cos(this.look.yaw), rz = -Math.sin(this.look.yaw);
    const mx = fx * W.fwd + rx * W.side, mz = fz * W.fwd + rz * W.side;
    for (const s of this.solids(p.x, p.z)) {
      if (s.top <= feet + 0.3) continue;                     // (low enough to be on, or step up on)
      if (s.base != null && s.base > feet + 1.85) continue;   // (above his head: a bridge's parapet, seen from the road under it)
      const o = s.ob, bx = o.uz, bz = -o.ux;
      const la = (p.x - o.x) * o.ux + (p.z - o.z) * o.uz, lb = (p.x - o.x) * bx + (p.z - o.z) * bz;
      const ca = Math.max(-o.hl, Math.min(o.hl, la)), cb = Math.max(-o.hw, Math.min(o.hw, lb));
      let da = la - ca, db = lb - cb, d = Math.hypot(da, db), nx, nz, push;
      if (d > 1e-6) { if (d >= r) continue; nx = (da * o.ux + db * bx) / d; nz = (da * o.uz + db * bz) / d; push = r - d; }
      else {   // (inside it: out the nearest side)
        const ea = o.hl - Math.abs(la), eb = o.hw - Math.abs(lb);
        if (ea < eb) { const sg = Math.sign(la) || 1; nx = o.ux * sg; nz = o.uz * sg; push = ea + r; } else { const sg = Math.sign(lb) || 1; nx = bx * sg; nz = bz * sg; push = eb + r; }
      }
      p.x += nx * push; p.z += nz * push; p.root.position.x = p.x; p.root.position.z = p.z;
      // walking into a fence or a tree: up it you go
      if ((s.kind === 'fence' || s.kind === 'tree' || s.kind === 'concrete') && !this.jump.state && (mx * nx + mz * nz) < -0.5) {
        const g = this.ctx.groundAt(p.x, p.z);
        this.jump.state = 'climb'; this.jump.y = Math.max(0, feet - g); this.jump.v = 0;
        this.climb = { nx, nz, kind: s.kind, top: s.top, max: s.kind === 'tree' ? 6 : s.kind === 'concrete' ? Math.max(0, s.top - g - 1.0) : Math.max(1, s.top - g - 0.35), ob: o, ph: 0 };
      }
    }
  }
  // up (forward), down (back), hang still, or let go (jump); at the top of a fence, over it and down the far side
  climbing(dt) {
    const p = this.me, j = this.jump, c = this.climb, W = this.wish();
    p.queue.length = 0; p.airT = 0;
    p.face = Math.atan2(-c.nx, -c.nz);
    // OVER THE TOP OF A WALL: hands pressed down on it, a knee up onto it, and stepping up and on (half a second)
    // (as the captured climb-up onto a ledge goes, Quaternius' Universal Animation Library: the hands planted on the
    // top, one knee driven up onto it, leaning right over it as he pulls and pushes himself up, the other leg brought
    // through, then standing up on top; 0.9 s)
    if (c.mantle != null) {
      if (c.y0 == null) { c.y0 = j.y; c.rise = Math.max(0, c.top - this.ctx.groundAt(p.x, p.z) - j.y); }
      c.mantle = Math.min(1, c.mantle + dt / 0.9);
      const f = c.mantle, sm = (a, b) => { const x = Math.max(0, Math.min(1, (f - a) / (b - a))); return x * x * (3 - 2 * x); };
      const fwd = 0.5 * sm(0.3, 0.85), step = fwd - (c.moved || 0);
      p.x -= c.nx * step; p.z -= c.nz * step; c.moved = fwd; p.root.position.x = p.x; p.root.position.z = p.z;
      j.y = c.y0 + c.rise * sm(0.08, 0.72);
      p.keyed = true; const K = climbUpAt(f); for (const k of CLIMB_KEYS) p.p[k] = K[k] || 0;
      if (c.mantle >= 1) { this.climb = null; j.state = null; j.y = 0; j.v = 0; this.lastSup = c.top; p.keyed = false; p.want = 'STAND'; }
      return;
    }
    const v = W.fwd > 0.2 ? 1.1 : W.fwd < -0.2 ? -1.4 : 0;
    j.y += v * dt; c.ph += Math.abs(v) * dt * 2.2;
    // (hand over hand, a foot up at a time, flowing between the two holds as he goes, not snapping from one to the
    // other; still, he just hangs where he is)
    { const P1 = this.ctx.POSES.SB_CLIMB1, P2 = this.ctx.POSES.SB_CLIMB2, b = 0.5 - 0.5 * Math.cos(c.ph * Math.PI);
      p.keyed = true; for (const k of CLIMB_KEYS) p.p[k] = (P1[k] || 0) + ((P2[k] || 0) - (P1[k] || 0)) * b; }
    // (a wall no higher than his chest: straight up onto it)
    if (c.kind === 'concrete' && c.max <= 0.05 && W.fwd > 0.2) { c.mantle = 0; c.moved = 0; return; }
    if (j.y <= 0) { j.y = 0; j.state = null; this.climb = null; p.keyed = false; return; }
    if (j.y >= c.max) {
      j.y = c.max;
      // (a fence: over the top and dropping down the other side; a tree: as high as it goes)
      if (c.kind === 'fence' && W.fwd > 0.2) { p.x -= c.nx * 0.9; p.z -= c.nz * 0.9; p.root.position.x = p.x; p.root.position.z = p.z; p.keyed = false; this.letGo(true); }
      // (a concrete wall: up and onto the top of it, over the edge, standing there)
      if (c.kind === 'concrete' && W.fwd > 0.2) { c.mantle = 0; c.moved = 0; }
    }
  }
  letGo(over = false) {
    const j = this.jump, c = this.climb; if (!c) return;
    if (this.me) this.me.keyed = false;
    const g = this.ctx.groundAt(this.me.x, this.me.z);
    this.climb = null; j.state = 'air'; j.v = over ? 0.5 : 2; j.vx = over ? -c.nx * 1 : c.nx * 2; j.vz = over ? -c.nz * 1 : c.nz * 2;
    this.lastSup = g;     // (falling from where he was, down to the ground)
  }
  // the middle of someone's head (the new body's head bone, a little up from it), in the world
  headCentre(p) {
    const H = p.body?.bones?.[p.body.S.idx.Head]; if (!H) return null;
    H.updateWorldMatrix(true, false); return _u.set(0, 0.09, 0.01).applyMatrix4(H.matrixWorld);
  }
  zoom(k) { this.camDist = Math.max(1.0, Math.min(14, (this.camDist ?? 3.4) * k)); }
  // the camera, while you're someone (true: it's been placed)
  cameraFrame(camera, dt) {
    if (!this.me) return false;
    const p = this.me;
    p.root.updateMatrixWorld(true);
    // (the head: from the body as it is now, even lying on the ground)
    // (the eyes of the new body; the old figure's head if it has none yet)
    if (!(this.view === 1 && eyes(p, _v))) { if (p.head) p.head.getWorldPosition(_v); else p.root.getWorldPosition(_v).setY(_v.y + 1.6); _v.y += 0.1; }
    const y = this.look.yaw, pi = this.look.pitch;
    const dx = -Math.sin(y) * Math.cos(pi), dy = Math.sin(pi), dz = -Math.cos(y) * Math.cos(pi);
    if (this.view === 1) {
      camera.position.copy(_v);
    } else {
      // (third person: turning round the middle of his head, as the showroom turns round the car; pinch or the
      // mouse wheel for nearer or further)
      { const hd = this.headCentre(p); if (hd) _v.copy(hd); }
      const D = this.camDist ?? (this.camDist = 3.4);
      const want = _w.set(_v.x - dx * D, _v.y - dy * D, _v.z - dz * D);
      const g = this.ctx.groundAt(want.x, want.z) + 0.3; if (want.y < g) want.y = g;
      if (!this.camAt) this.camAt = want.clone();
      this.camAt.lerp(want, Math.min(1, dt * 14));
      camera.position.copy(this.camAt);
    }
    camera.rotation.set(pi, y, 0, 'YXZ');
    return true;
  }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    if (!this.open && !this.people.length && !this.props.length) return;
    const g = this.ctx.groundAt, cam = this.ctx.camera;
    // what the mouse is holding
    const h = this.held;
    if (h) {
      if (h.centre) { const r = this.ctx.renderer.domElement.getBoundingClientRect(); h.sx = r.left + r.width / 2; h.sy = r.top + r.height / 2; }
      const t = this.holdTarget();
      h.vel.copy(t).sub(h.last).divideScalar(Math.max(dt, 1e-3)); h.last.copy(t);
      if (h.vel.length() > LAND_RECORD) h.vel.setLength(LAND_RECORD);
      if (h.ent.kind === 'person') {
        const p = h.ent.p, r = p.rag;
        if (!r || r.up > 0) p.knock(0, 0, 0, true);
        const R = p.rag, i = h.point * 3, L = this.toLocal(p, t);
        // (the point you hold goes where the mouse is; the rest of him hangs from it)
        R.prev[i] = R.pos[i]; R.prev[i + 1] = R.pos[i + 1]; R.prev[i + 2] = R.pos[i + 2];
        R.pos[i] = L.x; R.pos[i + 1] = L.y; R.pos[i + 2] = L.z; R.rest = 0;
      } else if (h.ent.kind === 'prop') {
        const q = h.ent.q; q.mesh.position.copy(t).add(h.off); q.v.copy(h.vel); q.w.multiplyScalar(0.9);
      } else {
        // (a car's held on the ground: the mouse's ray at the ground, not up in the air. It follows the pointer no
        // faster than the land speed record, however far the pointer jumps: no flinging it across the map in a frame)
        const P = h.ent.c.physics, gh = this.groundHit(h.sx, h.sy), tgt = gh || t;
        let mx = tgt.x + h.off.x - P.x, mz = tgt.z + h.off.z - P.z; const md = Math.hypot(mx, mz), mMax = LAND_RECORD * dt;
        if (md > mMax) { mx *= mMax / md; mz *= mMax / md; }
        P.x += mx; P.z += mz; P.vx = 0; P.vy = 0;
        h.vel.set(mx, 0, mz).divideScalar(Math.max(dt, 1e-3));
      }
    }
    this.updateFires(dt);
    this.driveCheck();
    this.goHome(dt);
    // you, as someone; or flying the free camera with the phone's right stick
    if (this.me) { this.driveMe(dt); this.punch(dt); }
    if (this.joyR) this.ctx.setFreeJoy?.(this.free && !this.me ? this.joyR.x : 0, this.free && !this.me ? -this.joyR.y : 0);
    // the sandbox's people: their own lives, and a little sense
    const car = this.ctx.player()?.physics;
    for (const p of this.people) {
      if (p !== this.me && !p.rag && car) this.instinct(p, car);
      p.update(dt, p === this.me && !p.scripted ? this.gMe || (this.gMe = (x, z) => this.supportAt(x, z)) : g, {});   // (getting in or out: on the road, not stood on the car he's in)
      if (p === this.me) this.afterMe(dt);
      // (anyone held up in the air by the mouse doesn't lie still and get up)
    }
    this.movesFrame(dt);       // (after everyone's moved: the stairs and the name tag)
    // the things
    this.props.forEach((q, i) => this.stepProp(q, dt, i));
    // the readout
    if (this.open && (this.infoT = (this.infoT || 0) + dt) > 0.5) {
      this.infoT = 0; const info = this.ctx.renderer.info;
      this.info.textContent = `tris ${(info.render.triangles / 1e6).toFixed(2)}M  calls ${info.render.calls}\npeople ${this.people.length}  things ${this.props.length}\ncam ${cam.position.x.toFixed(0)}, ${cam.position.y.toFixed(0)}, ${cam.position.z.toFixed(0)}`;
    }
  }
  // a car coming straight at him, fast and close: he gets out of the way (or tries to)
  instinct(p, car) {
    if (p.queue.length) return;
    const s = Math.sin(car.heading), c = Math.cos(car.heading);
    const wvx = s * car.vx + c * car.vy, wvz = c * car.vx - s * car.vy, sp = Math.hypot(wvx, wvz);
    if (sp < 6) return;
    const dx = p.x - car.x, dz = p.z - car.z, along = (dx * wvx + dz * wvz) / sp, across = (dx * -wvz + dz * wvx) / sp;
    if (along < 0 || along / sp > 1.4 || Math.abs(across) > 2.6) return;
    const side = across >= 0 ? 1 : -1, nx = -wvz / sp * side, nz = wvx / sp * side;
    if (along / sp < 0.45) p.run([{ dive: [p.x + nx * 2.4, p.z + nz * 2.4] }, { wait: 1.6 }, { pose: 'STAND' }]);
    else p.run([{ go: [p.x + nx * 3.5, p.z + nz * 3.5], panic: true }, { face: [car.x, car.z] }]);
  }
  stepProp(q, dt, i) {
    const m = q.mesh, g = this.ctx.groundAt;
    if (!q.held) {
      q.v.y -= GRAV * dt;
      m.position.addScaledVector(q.v, dt);
      const gy = g(m.position.x, m.position.z) + q.r * 0.8;
      if (m.position.y < gy) {
        m.position.y = gy;
        if (q.v.y < 0) q.v.y = q.v.y < -2 ? -q.v.y * (q.kind === 'ball' ? 0.7 : 0.3) : 0;
        const fr = Math.max(0, 1 - dt * (q.kind === 'ball' ? 0.6 : 3.5));
        q.v.x *= fr; q.v.z *= fr; q.w.multiplyScalar(Math.max(0, 1 - dt * 3));
        if (q.kind === 'ball' || q.kind === 'tyre') q.w.set(q.v.z / q.r, q.w.y, -q.v.x / q.r);     // (rolling)
      }
    }
    if (q.w.lengthSq() > 1e-6) { const a = q.w.length() * dt; m.rotateOnWorldAxis(_w.copy(q.w).normalize(), a); }
    // into each other
    for (let k = i + 1; k < this.props.length; k++) {
      const o = this.props[k]; _v.copy(o.mesh.position).sub(m.position); const d = _v.length(), min = q.r + o.r;
      if (d > 1e-4 && d < min) {
        _v.divideScalar(d); const push = (min - d) / 2;
        m.position.addScaledVector(_v, -push); o.mesh.position.addScaledVector(_v, push);
        const rel = _w.copy(o.v).sub(q.v).dot(_v);
        if (rel < 0) { const j = -1.4 * rel / (1 / q.m + 1 / o.m); q.v.addScaledVector(_v, -j / q.m); o.v.addScaledVector(_v, j / o.m); }
      }
    }
    // into people: fast and heavy enough, it knocks them over
    const sp = q.v.length();
    if (sp > 3.5 && !q.held) {
      for (const p of this.ctx.Person.all) {
        if (!p.root.parent || !p.root.visible) continue;
        p.root.getWorldPosition(_v);
        if ((_v.x - m.position.x) ** 2 + (_v.z - m.position.z) ** 2 > (q.r + 0.3) ** 2 || m.position.y < _v.y - 0.2 || m.position.y > _v.y + 1.9) continue;
        const k = Math.min(1, q.m / 30) * 0.8;
        if (sp * k > 1.5) this.push({ kind: 'person', p }, _v, q.v.x * k, 1.5 * k, q.v.z * k);
        q.v.multiplyScalar(0.5);
      }
    }
    // into cars: shoved by them, and shoving back if it's heavy
    for (const c of [this.ctx.player(), ...this.ctx.aiCars()]) {
      const P = c?.physics; if (!P) continue;
      const s = Math.sin(P.heading), co = Math.cos(P.heading), dx = m.position.x - P.x, dz = m.position.z - P.z;
      const a = dx * s + dz * co, b = dx * co - dz * s, L = 2.3 + q.r, W = 0.95 + q.r;
      if (Math.abs(a) > L || Math.abs(b) > W || m.position.y > g(P.x, P.z) + 1.3 + q.r) continue;
      // (out of the nearer side)
      const outA = L - Math.abs(a), outB = W - Math.abs(b);
      const nx = outA < outB ? s * Math.sign(a) : co * Math.sign(b), nz = outA < outB ? co * Math.sign(a) : -s * Math.sign(b);
      m.position.x += nx * Math.min(outA, outB); m.position.z += nz * Math.min(outA, outB);
      const cvx = s * P.vx + co * P.vy, cvz = co * P.vx - s * P.vy;
      const rel = (q.v.x - cvx) * nx + (q.v.z - cvz) * nz;
      if (rel < 0) {
        q.v.x -= 1.4 * rel * nx; q.v.z -= 1.4 * rel * nz; q.v.y += Math.min(6, -rel * 0.25);
        q.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(-rel * 1.5);
        this.carVel(P, rel * nx * q.m / 700, rel * nz * q.m / 700, false);
      }
    }
  }
}
