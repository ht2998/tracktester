// =====================================================================
// RENDERING: sets up the 3D scene, lighting, cameras and the test car,
// and runs the main loop that drives everything each frame.
// Track Tester - phase 1
// =====================================================================

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { SSRPass } from 'three/addons/postprocessing/SSRPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { readControls, wasTapped, setThrottleFeel } from './input.js';
import { CarPhysics, CATERHAM, TRANSMISSIONS, TYRES, AMBIENT_TEMP } from './physics.js';
import { EngineSound } from './sound.js';
import { TyreSmoke } from './smoke.js';
import { Hud } from './hud.js';
import { OilSlicks } from './oil.js';
import { SkidMarks, TyreShreds } from './skids.js';
import { buildScenery, rampHeight, cullScenery } from './scenery.js';
import { buildTown } from './town.js';
let cullTick = 0;
// (photo mode: see togglePhoto)
const photoCss = document.createElement('style');
photoCss.textContent = 'body.tt-photo * { visibility: hidden !important; } body.tt-photo canvas.tt-world { visibility: visible !important; }';
document.head.appendChild(photoCss);
function togglePhoto(on = !document.body.classList.contains('tt-photo')) { document.body.classList.toggle('tt-photo', on); }
{ let lastTap = 0; window.addEventListener('pointerdown', (e) => { if (!document.body.classList.contains('tt-photo') || e.pointerType === 'mouse') return; const t = performance.now(); if (t - lastTap < 320) togglePhoto(false); lastTap = t; }); }
window.__ttPhoto = togglePhoto;
import { GrassPatch, GrassField, StoneField, fernTexture, grassCull } from './grass.js';
import { SkySystem, TIME_SPEEDS, HAZE } from './sky.js';
import { EngineDebris } from './debris.js';
import { CarBatch, HIDDEN_LAYER, unbatchCopy, BUILD as CARBATCH_BUILD } from './carbatch.js';
import { TouchControls, isTouchDevice } from './touch.js';
import { startUpdates, BUILD as UPDATES_BUILD } from './updates.js';
import { GodRays, BUILD as GODRAYS_BUILD } from './godrays.js';
import { RainSystem } from './rain.js';
import { buildSepang } from './sepang.js';
import { buildSuzuka, BUILD as SUZUKA_BUILD } from './suzuka.js';
import { paintFlag, FLAG_NAMES, BUILD as TRACKSIDE_BUILD } from './trackside.js';
import * as sepangFile from './sepang.js';
import { BUILD as GLOBE_BUILD } from './globe.js';
import { buildFlora, makeTree } from './flora.js';
import { RacingLine, LapTimer, TrackMap } from './racingline.js';
import * as racingLineFile from './racingline.js';
import * as floraFile from './flora.js';
import { Cockpit, EYE } from './cockpit.js';
import { TyreLooks } from './tyres.js';
import { setGround, groundAt, lieOnGround, setGroundHint } from './ground.js';
import * as packFile from './assets.js';
import { AIField, BUILD as AI_BUILD } from './ai.js';
import { Garage, BUILD as GARAGE_BUILD } from './garage.js';
import { TuningSheet, withTune, loadTune, BUILD as TUNING_BUILD } from './tuning.js';
import { CrushFrame, tearPanel, mendPanel, BUILD as SOFTBODY_BUILD } from './softbody.js';
import { PitStop, SEPANG_PIT, Person as PersonFigure, POSES as PERSON_POSES, climbOutKeys, makeAxe, BUILD as PITS_BUILD } from './pits.js';
import { RaceControl, BUILD as RACECONTROL_BUILD } from './racecontrol.js';
import { updateLods, BUILD as LOD_BUILD } from './lod.js';
import { weldNormals, buildF1Body, buildF05Body, bodyForKind, WHEEL_LAYOUT, DRIVER_SUITS, RIM_STYLES, suitTorsoMaterial, helmetMaterial, F94_DRIVER_DZ, F72_DRIVER_DZ, F20_DRIVER_DZ, F88_DRIVER_DZ, P70_DRIVER_DZ, buildF1Cockpit, buildF1RimGeometry, tyreGeometry, F1_CAR, CATERHAM_CAR, ENGINES, withEngine, STOCK_ENGINE, specForKind, BUILD as F1_BUILD } from './f1.js';
import * as groundFile from './ground.js';
import * as tyresFile from './tyres.js';
import * as cockpitFile from './cockpit.js';
import { FlyingBits, MetalFlakes, LooseWheel } from './effects.js';
import * as rainFile from './rain.js';
import * as effectsFile from './effects.js';
// Every file's version stamp, for the old-file check (see updates.js)
import * as inputFile from './input.js';
import * as physicsFile from './physics.js';
import * as soundFile from './sound.js';
import * as smokeFile from './smoke.js';
import * as hudFile from './hud.js';
import * as oilFile from './oil.js';
import * as skidsFile from './skids.js';
import * as sceneryFile from './scenery.js';
import * as grassFile from './grass.js';
import * as skyFile from './sky.js';
import { setWakeCars, BUILD as WAKE_BUILD } from './wake.js';
import { Sandbox, BUILD as SANDBOX_BUILD } from './sandbox.js';
import { loadHumans, updateHumans, setRegion as setHumanRegion, setHumanWind, setDriverSex, driverSex as currentDriverSex, setCockpitView, BUILD as HUMANS_BUILD , setDriverColours } from './humans.js';
import * as debrisFile from './debris.js';
import * as touchFile from './touch.js';
// (a safety net: if anything ever makes a mesh out of something that isn't a shape, three.js throws and the whole game
// stops. Instead it's given an empty shape (drawn as nothing), and what it was is noted in the console so it can be found)
{ const _umt = THREE.Mesh.prototype.updateMorphTargets;
  THREE.Mesh.prototype.updateMorphTargets = function () {
    if (!this.geometry || !this.geometry.morphAttributes) {
      console.warn('[tt] a mesh was made from something that is not a shape:', this.geometry, this.name || this.type, new Error().stack);
      this.geometry = new THREE.BufferGeometry();
    }
    return _umt.call(this);
  }; }

// ONLY WHAT MOVED: three.js works out every object's placing afresh every frame (7,000 of them at Suzuka, 3 ms a
// frame). Now an object whose position, turn and size are just as they were keeps the placing it had, and nothing
// under it is redone unless something above it moved. Anything that moves is still worked out every frame
{ const P = THREE.Object3D.prototype, orig = P.updateMatrix;
  P.updateMatrix = function () {
    const p = this.position, q = this.quaternion, s = this.scale; let k = this._mk;
    if (k && k[0] === p.x && k[1] === p.y && k[2] === p.z && k[3] === q._x && k[4] === q._y && k[5] === q._z && k[6] === q._w && k[7] === s.x && k[8] === s.y && k[9] === s.z) return;
    if (!k) k = this._mk = new Float64Array(10);
    k[0] = p.x; k[1] = p.y; k[2] = p.z; k[3] = q._x; k[4] = q._y; k[5] = q._z; k[6] = q._w; k[7] = s.x; k[8] = s.y; k[9] = s.z;
    orig.call(this);
  }; }

// Version stamp: goes up by one every time this file changes, so the game
// can tell if your browser loaded an old saved copy (see updates.js)
const BUILD = 388;

// What's new + the old-file check. (A file too old to have a stamp counts as 0.)
const updateScreen = startUpdates({
  'rendering.js': BUILD, 'carbatch.js': CARBATCH_BUILD, 'updates.js': UPDATES_BUILD, 'godrays.js': GODRAYS_BUILD,
  'input.js': inputFile.BUILD, 'physics.js': physicsFile.BUILD, 'sound.js': soundFile.BUILD,
  'smoke.js': smokeFile.BUILD, 'hud.js': hudFile.BUILD, 'oil.js': oilFile.BUILD,
  'skids.js': skidsFile.BUILD, 'scenery.js': sceneryFile.BUILD, 'grass.js': grassFile.BUILD,
  'sky.js': skyFile.BUILD, 'wake.js': WAKE_BUILD, 'sandbox.js': SANDBOX_BUILD, 'humans.js': HUMANS_BUILD, 'debris.js': debrisFile.BUILD, 'touch.js': touchFile.BUILD,
  'rain.js': rainFile.BUILD, 'effects.js': effectsFile.BUILD, 'cockpit.js': cockpitFile.BUILD, 'tyres.js': tyresFile.BUILD, 'sepang.js': sepangFile.BUILD, 'suzuka.js': SUZUKA_BUILD, 'globe.js': GLOBE_BUILD, 'flora.js': floraFile.BUILD, 'racingline.js': racingLineFile.BUILD, 'ground.js': groundFile.BUILD, 'assets.js': packFile.BUILD, 'ai.js': AI_BUILD, 'f1.js': F1_BUILD, 'garage.js': GARAGE_BUILD, 'tuning.js': TUNING_BUILD, 'softbody.js': SOFTBODY_BUILD, 'pits.js': PITS_BUILD, 'trackside.js': TRACKSIDE_BUILD, 'racecontrol.js': RACECONTROL_BUILD, 'lod.js': LOD_BUILD,
});

// ---------------------------------------------------------------------
// QUALITY SETTINGS
// Phones get lighter settings so they stay smooth and don't overheat.
// ---------------------------------------------------------------------
const isMobile = window.matchMedia('(pointer: coarse)').matches;
// GRAPHICS DETAIL: Low, Medium or High, picked in the menus (Medium unless you've picked);
// Low is what phones used to get, High what computers used to get, Medium between the two.
// Changing it reloads the page (most of it is set as the track's built)
// (now just three: Low is new and lighter still, Medium is what Low was, High what Medium was; the old High and Super
// high are gone, and anyone who'd picked them is on High)
const GFX = (() => { let g = 'medium'; try { g = localStorage.getItem('tracktester-gfx') || 'medium'; } catch (e) { /* storage blocked */ } return g === 'high' || g === 'ultra' ? 'medium' : g; })();
const GFX_MIN = GFX === 'min', GFX_LOW = GFX === 'low' || GFX_MIN, GFX_ULTRA = false;
function Q(lo, hi) {
  if (GFX === 'low' || GFX === 'min') return lo; if (GFX === 'high' || GFX === 'ultra') return hi;
  if (typeof lo === 'number' && typeof hi === 'number') { const m = (lo + hi) / 2; return Number.isInteger(lo) && Number.isInteger(hi) ? Math.round(m) : m; }
  return hi;
}
function setGraphics(level) {
  const go = () => { try { localStorage.setItem('tracktester-gfx', level); } catch (e) { /* storage blocked */ } location.reload(); };
  if (level !== 'ultra') { go(); return; }
  // (Super high asks first: it's for gaming computers, and can bring others to a crawl)
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;z-index:100;display:grid;place-items:center;background:rgba(8,10,13,0.7);font:600 15px system-ui,-apple-system,sans-serif;color:#f2efe6';
  box.innerHTML = '<div style="max-width:340px;margin:16px;padding:20px 22px;border-radius:14px;background:#1d2127;border:1px solid rgba(255,255,255,0.14);text-align:left;line-height:1.45">' +
    '<div style="font-size:18px;margin-bottom:8px">Super high graphics?</div>' +
    '<div style="font-weight:400;color:#cfcac0;margin-bottom:16px">Ray-traced reflections, sharper picture, bigger shadows and more grass. It\'s made for gaming computers: on most laptops and phones the game will run very slowly. You can switch back in this menu.</div>' +
    '<div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="gx-no" style="font:inherit;padding:9px 16px;border-radius:9px;border:1px solid rgba(255,255,255,0.2);background:transparent;color:#fff;cursor:pointer">Cancel</button>' +
    '<button type="button" class="gx-yes" style="font:inherit;padding:9px 16px;border-radius:9px;border:0;background:#e5b53d;color:#15171a;cursor:pointer">Use Super high</button></div></div>';
  box.querySelector('.gx-no').addEventListener('click', () => box.remove());
  box.querySelector('.gx-yes').addEventListener('click', go);
  box.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.body.appendChild(box);
}
const GFX_NAMES = { min: 'Low', low: 'Medium', medium: 'High' };

const QUALITY = {
  pixelRatio: Math.min(window.devicePixelRatio, GFX_MIN ? 1 : GFX_ULTRA ? 2.5 : Q(1.5, 2)),   // (Low: never sharper than the screen's own pixels)
  shadowMapSize: GFX_MIN ? 512 : GFX_ULTRA ? 4096 : Q(1024, 2048),
  antialias: GFX === 'high' || GFX_ULTRA,
  smokeParticles: GFX_MIN ? 120 : Q(200, 400),
  smokeRate: Q(18, 30),
};

// ---------------------------------------------------------------------
// RENDERER: the part that actually draws to the screen
// ---------------------------------------------------------------------
const container = document.getElementById('game');

const renderer = new THREE.WebGLRenderer({ antialias: QUALITY.antialias, powerPreference: 'high-performance' });   // (asks for the strong graphics chip on a computer with two)
renderer.setPixelRatio(QUALITY.pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; // more natural, film-like colours
renderer.toneMappingExposure = 1.0;
container.appendChild(renderer.domElement);
renderer.domElement.classList.add('tt-world');     // (the picture itself: the one thing photo mode leaves showing)

// ---------------------------------------------------------------------
// SCENE: the 3D world everything lives in
// ---------------------------------------------------------------------
// SHADOWS IN TWO PARTS (see bakeShadows): the sun's own shadow map holds only what stands still, redrawn now and then;
// a small second map round your car, redrawn every frame, holds you and everything moving near you. The second
// darkens the sun's light as the first does (its own light gives none)
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;',
  `directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#if ( UNROLLED_LOOP_INDEX == 0 ) && ( NUM_DIR_LIGHT_SHADOWS > 1 )
		directLight.color *= receiveShadow ? getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
		#endif`);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ec9ef);   // sky blue
scene.fog = new THREE.Fog(0x9ec9ef, 40, 160);   // distant things fade into the sky
// HAZE: the distance fades into the horizon's colour (see the sky dome in sky.js) the way air does:
// building quickly through the middle distance, then slowly; thicker for things below the camera
// (valleys, the far side of a dip) than above it (hilltops stand out against the sky)
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying float vFogY; varying vec3 vFogDir;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z; { vec3 fw = (inverse(viewMatrix) * mvPosition).xyz; vFogY = fw.y; vFogDir = fw - cameraPosition; }\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; uniform vec3 uHazeSun; uniform vec3 uHazeWarm; varying float vFogDepth; varying float vFogY; varying vec3 vFogDir;\n #ifdef FOG_EXP2\n uniform float fogDensity;\n #else\n uniform float fogNear; uniform float fogFar;\n #endif\n#endif';
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp(- fogDensity * fogDensity * vFogDepth * vFogDepth);
  #else
    float fogT = clamp((vFogDepth - fogNear) / (fogFar - fogNear), 0.0, 1.0);
    float fogFactor = (1.0 - exp(-1.2 * fogT)) / (1.0 - exp(-1.2));
  #endif
  fogFactor = min(1.0, fogFactor * clamp(1.0 - (vFogY - cameraPosition.y) / 80.0, 0.5, 1.25));
  // (WARM HAZE: looking towards the sun the haze glows warm, gold at sunset; away from it, its plain colour)
  float hazeSun = pow(max(dot(normalize(vFogDir), uHazeSun), 0.0), 3.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor + uHazeWarm * hazeSun, fogFactor);
#endif`;

{ const share = { uHazeSun: { value: HAZE.sun }, uHazeWarm: { value: HAZE.warm } };
  for (const k of Object.keys(THREE.ShaderLib)) { const u = THREE.ShaderLib[k].uniforms; if (u && 'fogColor' in u) Object.assign(u, share); } }

// WHICH PLACE TO DRIVE: the test area (gravel trap, grass, slalom, cones,
// garages and barriers) or Sepang (a flat mock-up of the real circuit).
// Picked in the side panel; the page reloads to build the other one.
const TRACK_KEY = 'tracktester-track';
let TRACK = 'test';
try { const t = localStorage.getItem(TRACK_KEY); if (t === 'sepang' || t === 'suzuka') TRACK = t; } catch (e) { /* storage blocked: use the test area */ }
// (SEPANG: on a circuit, Sepang or Suzuka: both built by sepang.js's buildCircuit)
const SEPANG = TRACK === 'sepang' || TRACK === 'suzuka';
const SUZUKA = TRACK === 'suzuka';

// Reflections: gives the car paint and metal something to reflect
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

// ---------------------------------------------------------------------
// CAMERA + SHOWROOM CONTROLS
// ---------------------------------------------------------------------
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 500);
const camHeadS = new THREE.Vector3(); let camHeadP = 0, camHeadR = 0;
const _eyeO = new THREE.Vector3(), _eyeX = new THREE.Vector3(1, 0, 0), _eyeY = new THREE.Vector3(0, 1, 0);   // (the cockpit view's own, steadier, copy of his head's movement)

camera.position.set(0, 2.4, -6.5);
camera.layers.enable(1);
camera.layers.enable(2);   // (layer 2: a road car's cabin and the driver: seen, but the rear-view mirror looks past them)   // layer 1 = the sky (clouds, sun, stars): seen, but doesn't block sun rays

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.45, 0);
controls.enableDamping = true;      // smooth, gliding movement
controls.enablePan = false;         // keep the camera always circling the car
controls.minDistance = 2.5;
controls.maxDistance = 20;
controls.maxPolarAngle = Math.PI * 0.6;  // can tilt low enough to look up past the car at the sky
                                         // (kept above the ground in updateCamera)
controls.enabled = false;           // starts in chase mode
controls.update();

// ---------------------------------------------------------------------
// LIGHTING
// ---------------------------------------------------------------------
// Soft light from the sky above and the ground below
const hemiLight = new THREE.HemisphereLight(0xdbeeff, 0x5a5040, 0.6);
scene.add(hemiLight);

// The sun: bright, directional, and casts shadows. It follows the car
// so the shadows stay sharp wherever you drive.
const SUN_OFFSET = new THREE.Vector3(6, 10, 4);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
sun.position.copy(SUN_OFFSET);
sun.castShadow = true;
sun.shadow.mapSize.set(QUALITY.shadowMapSize, QUALITY.shadowMapSize);
// The shadows cover a big square (72 m across, 56 m on phones), pushed
// ahead of the car towards where you're looking, so buildings cast their
// shadows long before you reach them instead of popping in up close
const SHADOW_HALF = Q(28, 36);
sun.shadow.camera.left = -SHADOW_HALF;
sun.shadow.camera.right = SHADOW_HALF;
sun.shadow.camera.top = SHADOW_HALF;
sun.shadow.camera.bottom = -SHADOW_HALF;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 220;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;   // (stops speckled "shadow acne" on surfaces facing the sun)
scene.add(sun);
scene.add(sun.target);
// (the second, round the car: no light of its own, only its shadows; 24 m across, fine)
const carSun = new THREE.DirectionalLight(0xffffff, 0);
carSun.castShadow = true;
carSun.shadow.mapSize.set(GFX_MIN ? 512 : 1024, GFX_MIN ? 512 : 1024);
Object.assign(carSun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 160 });
carSun.shadow.bias = -0.0004; carSun.shadow.normalBias = 0.03;
scene.add(carSun, carSun.target);

// Time of day and weather (sky.js): moves the sun, colours the sky and
// light, brings out the stars at night and the clouds when it's cloudy
// (the sun follows its real path for where the track is: Sepang, Malaysia;
// the test area uses Singapore. North is -z in both.)
const sky = new SkySystem(scene, { sun, hemi: hemiLight, isMobile: GFX_LOW,
  place: SEPANG ? { lat: 2.76, solarNoon: 13.15, north: { x: 0, z: -1 } } : { lat: 1.35, solarNoon: 13.05, north: { x: 0, z: -1 } } });

// Moves the sun's shadow square: centred about 14 m ahead of the car (the
// way the camera looks), and snapped to the shadow map's own pixel grid so
// shadows don't shimmer or crawl as you drive
const carSpot = new THREE.Vector3();
const shadowCentre = new THREE.Vector3();
const lightRight = new THREE.Vector3();
const lightUp = new THREE.Vector3();
const lookAhead = new THREE.Vector3();
function placeShadows() {
  camera.getWorldDirection(lookAhead);
  lookAhead.y = 0;
  if (lookAhead.lengthSq() < 1e-6) lookAhead.set(0, 0, 1);
  lookAhead.normalize();
  shadowCentre.copy(carSpot).addScaledVector(lookAhead, SHADOW_HALF * 0.4);
  const dir = sky.lightDir;
  lightRight.set(dir.z, 0, -dir.x);                       // across the light, level
  if (lightRight.lengthSq() < 1e-6) lightRight.set(1, 0, 0);
  lightRight.normalize();
  lightUp.crossVectors(dir, lightRight).normalize();
  const texel = (2 * SHADOW_HALF) / QUALITY.shadowMapSize;
  const a = shadowCentre.dot(lightRight), b = shadowCentre.dot(lightUp);
  shadowCentre.addScaledVector(lightRight, Math.round(a / texel) * texel - a)
    .addScaledVector(lightUp, Math.round(b / texel) * texel - b);
  sun.target.position.copy(shadowCentre);
  sun.position.copy(shadowCentre).addScaledVector(dir, 100);   // the sun (or moon), far off in its direction
  // (the car's own square: on the car, snapped to its pixels too)
  const t2 = 24 / carSun.shadow.mapSize.x, c2 = _cs.copy(carSpot), a2 = c2.dot(lightRight), b2 = c2.dot(lightUp);
  c2.addScaledVector(lightRight, Math.round(a2 / t2) * t2 - a2).addScaledVector(lightUp, Math.round(b2 / t2) * t2 - b2);
  carSun.target.position.copy(c2); carSun.position.copy(c2).addScaledVector(dir, 80);
}
const _cs = new THREE.Vector3();
// BAKING THE STILL WORLD'S SHADOWS: redrawn only when the square's moved a quarter of its width, the sun's moved, or
// every 6 s (swaying trees, doors); everything that moves is left out of it (it's in the car's map instead, when near).
// Before, every shadow on the track was redrawn every frame
const bake = { at: new THREE.Vector3(1e9, 0, 0), dir: new THREE.Vector3(), t: 99 };
function bakeShadows(dt) {
  sun.shadow.autoUpdate = false;
  bake.t += dt;
  if (shadowCentre.distanceTo(bake.at) < SHADOW_HALF * 0.25 && sky.lightDir.dot(bake.dir) > 0.99998 && bake.t < 6) return;
  const off = [];
  const still = (root) => root?.traverse?.((o) => { if (o.castShadow) { off.push(o); o.castShadow = false; } });
  still(carModel.car);
  for (const p of PersonFigure.all) still(p.root);
  if (bigGroups) for (const g of bigGroups) still(g);
  for (const c of raceControl?.ai?.cars || []) still(c.model?.car);
  // (done in this frame's own drawing: the moving things left out of it, and the car's map kept from last frame
  // for this one frame, so the car's shadow never blinks; all put back straight after: bakeDone)
  sun.shadow.needsUpdate = true; carSun.shadow.autoUpdate = false;
  bake.off = off;
  bake.at.copy(shadowCentre); bake.dir.copy(sky.lightDir); bake.t = 0;
}
function bakeDone() {
  if (!bake.off) return;
  for (const o of bake.off) o.castShadow = true;
  bake.off = null; carSun.shadow.autoUpdate = true;
}

// ---------------------------------------------------------------------
// HILLS: things built flat (the track, kerbs, barriers, buildings, trees,
// the racing line) are moved up onto the ground's real height. Big shapes
// (the track surface, long barriers) bend to follow it point by point;
// small things (a post, a tree, a sign) just move up as a whole, so they
// stay upright.
// ---------------------------------------------------------------------
function liftOntoGround(objects) {
  const v = new THREE.Vector3(), m4 = new THREE.Matrix4(), inv = new THREE.Matrix4();
  const shared = new Map();
  const count = (o) => o.traverse((c) => { if (c.isMesh && c.geometry) shared.set(c.geometry, (shared.get(c.geometry) || 0) + 1);
    const pa = c.geometry?.attributes?.position; if (c.isMesh && !c.isInstancedMesh && pa) { let st = attrUsers.get(pa); if (!st) attrUsers.set(pa, st = new Set()); st.add(c.geometry); } });
  // (pieces drawn from one shared set of points, as the Armco's 120 m pieces are: the points raised once, the pieces
  // left where they are. Each piece raised them again, or was lifted whole by the ground's height at the middle of the
  // map, and the rails floated off above their posts)
  const attrUsers = new Map(), attrDone = new Set();
  objects.forEach(count);
  const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const refresh = (o) => { if (o.updateWorldMatrix) o.updateWorldMatrix(true, false); else o.updateMatrixWorld(true); };
  const liftWhole = (o) => {
    o.getWorldPosition(v);
    o.position.y += groundAt(v.x, v.z);
    o.updateMatrixWorld(true);
  };
  const visit = (o) => {
    if (o.isInstancedMesh) {
      refresh(o);
      const fg = o.userData?.followGround;   // ({ len }: blocks this long that lean with the slope along them)
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4);
        m4.decompose(pos, q, sc);
        v.copy(pos).applyMatrix4(o.matrixWorld);
        if (fg) {
          // (raised to the ground at both its ends and leaned between them, so a wall of blocks runs
          // smoothly up and down hills instead of stepping like a staircase; still upright across)
          const half = fg.len * sc.z / 2, fw = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
          const hA = groundAt(v.x - fw.x * half, v.z - fw.z * half), hB = groundAt(v.x + fw.x * half, v.z + fw.z * half);
          pos.y += (hA + hB) / 2;
          q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.atan2(hB - hA, 2 * half)));
        } else pos.y += groundAt(v.x, v.z);
        m4.compose(pos, q, sc);
        o.setMatrixAt(i, m4);
      }
      o.instanceMatrix.needsUpdate = true;
      o.computeBoundingSphere?.();
      return;
    }
    // (only points shared between DIFFERENT pieces of geometry, as the Armco's are: the same whole shape used for many
    // things, as every brake board is, is lifted thing by thing below; lifting those points once had put every board
    // at one height, floating or buried)
    if (o.isMesh && o.geometry?.attributes?.position && (attrUsers.get(o.geometry.attributes.position)?.size || 0) > 1) {
      const p = o.geometry.attributes.position;
      if (!attrDone.has(p)) {
        attrDone.add(p); refresh(o); inv.copy(o.matrixWorld).invert();
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); v.y += groundAt(v.x, v.z); v.applyMatrix4(inv); p.setXYZ(i, v.x, v.y, v.z); }
        p.needsUpdate = true;
      }
      // (and each piece's own outline raised with it: left at the old height, the game thought the rails were
      // underground and didn't draw them close up, only from far off)
      const bs = o.geometry.boundingSphere;
      if (bs && !bs.userData?.lifted) { bs.center.y += groundAt(bs.center.x, bs.center.z); bs.userData = { lifted: true }; }
      return;
    }
    if (o.isMesh && o.geometry?.attributes?.position) {
      const g = o.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const big = g.boundingSphere && g.boundingSphere.radius * Math.max(o.scale.x, o.scale.z) > 4;
      if (!big || shared.get(g) > 1) { liftWhole(o); return; }
      // bend it: each corner moved up by the ground's height under it
      refresh(o);
      inv.copy(o.matrixWorld).invert();
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        v.y += groundAt(v.x, v.z);
        v.applyMatrix4(inv);
        p.setXYZ(i, v.x, v.y, v.z);
      }
      p.needsUpdate = true;
      g.computeBoundingSphere();
      g.computeBoundingBox?.();
      o.children.forEach(visit);   // (anything fixed to it still needs lifting)
      return;
    }
    if (o.children && o.children.length && !o.isLight) { o.children.forEach(visit); return; }
    if (!o.isLight) liftWhole(o);
  };
  objects.forEach(visit);
}

// ---------------------------------------------------------------------
// GROUND: a big tarmac area
// ---------------------------------------------------------------------
// (at Sepang the ground is grass, and the track is laid on top of it)
const GROUND_DRY = SEPANG
  ? { roughness: 1, colour: new THREE.Color(0xffffff) }
  : { roughness: 0.92, colour: new THREE.Color(0xffffff) };   // rain darkens it and makes it shiny (the test area: the same asphalt picture as the circuits)
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(SEPANG ? 3000 : 2000, SEPANG ? 3000 : 2000),
  new THREE.MeshStandardMaterial({ color: GROUND_DRY.colour.getHex(), roughness: GROUND_DRY.roughness })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
if (!SEPANG) {
  const L = new THREE.TextureLoader(), rep = 2000 / 4;   // (one picture every 4 m, as on the circuits)
  const tex = (f, srgb) => L.load(f, (t) => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; t.needsUpdate = true; });
  ground.material.map = tex('asphalt.jpg?v=2', true);
  ground.material.normalMap = tex('asphaltnrm.jpg?v=2', false); ground.material.normalScale.set(0.6, 0.6);
  ground.material.roughnessMap = tex('asphrough.jpg', false); ground.material.aoMap = tex('asphao.jpg', false);
  ground.material.needsUpdate = true;
}
scene.add(ground);

// Grid lines help you feel your speed and see where you're sliding
const grid = new THREE.GridHelper(600, 300, 0x5d6166, 0x56595d);
grid.position.y = 0.002;
if (!SEPANG) scene.add(grid);

// SEPANG (sepang.js): the whole circuit, its buildings and barriers
// (gravel stone colours, for the textures and the loose stones)
const GRAVEL_SHADES = ['#9c8158', '#c9b086', '#a88d61', '#d8c39c', '#8a7350', '#bfa476', '#b39769'];
const beforeTrack = new Set(scene.children);
const sepang = SEPANG ? (SUZUKA ? buildSuzuka : buildSepang)(scene, { isMobile: GFX_LOW, gravelMaps: makeGravelMaps() }) : null;
// The ground's hills and dips, for everything that sits on it (ground.js)
if (sepang) setGround(sepang.heightAt, sepang.deckAt);
// The racing line, braking zones, corner panel, distance boards and old
// rubber on the track (racingline.js). On by default; L (or the phone
// menu) switches the line and the corner panel off and on.
const racing = sepang ? new RacingLine(scene, { line: sepang.line, corners: sepang.cornerList || [], car: CATERHAM, isMobile: GFX_LOW }) : null;
let racingLineOn = true;
// Damage on (crashes break things) or off (only scratches and dents)
let damageOn = true;
try { damageOn = localStorage.getItem('tracktester-damage') !== 'off'; } catch (e) { /* storage blocked */ }
function applyDamageSetting() {
  physics.damageOff = !damageOn;
  for (const c of aiField?.cars || []) c.physics.damageOff = !damageOn;   // (the computer cars too)
}
try { racingLineOn = localStorage.getItem('tracktester-racingline') !== 'off'; } catch (e) { /* storage blocked */ }
racing?.setVisible(racingLineOn);
// Lap and sector timing, and the track map in the corner
const lapTimer = racing ? new LapTimer(racing, { splitsAt: SUZUKA ? [0.353, 0.775] : null, onTrack: (x, z) => { const s = sepang.surfaceAt(x, z); return s === 'tarmac' || s === 'kerb' || !!pits?.inLane(x, z); } }) : null;   // (the pit lane counts as track)
const trackMap = racing ? new TrackMap(racing, lapTimer.cuts) : null;
// Lay the circuit, its barriers, buildings and the racing line onto the hills
if (sepang) liftOntoGround([...scene.children].filter((o) => !beforeTrack.has(o) && !o.userData?.noLift));
if (sepang) {
  sepang.grassTexture.repeat.set(3000 / 5, 3000 / 5);     // (tiled every 5 m)
  ground.material.map = sepang.grassTexture;
  // (and its bumps, roughness and shading in the hollows, from the same grass ground's height map)
  { const L = new THREE.TextureLoader();
    const [nm, rm, am] = ['grassgroundnrm.jpg', 'grassgroundrough.jpg', 'grassgroundao.jpg'].map((f) => { const t = L.load(f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3000 / 5, 3000 / 5); t.anisotropy = 4; return t; });
    ground.material.normalMap = nm; ground.material.normalScale.set(0.6, 0.6); ground.material.roughnessMap = rm; ground.material.aoMap = am; ground.material.needsUpdate = true; }
  // (no repeating grid seen from afar: the picture blended with itself at a quarter the size and
  // shifted, in slow patches, and lighter and darker in broad sweeps across the field)
  ground.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec4 gA = texture2D(map, vMapUv), gB = texture2D(map, vMapUv * 0.23 + vec2(0.37, 0.71));
        float gN = 0.5 + 0.5 * sin(vMapUv.x * 0.13 + sin(vMapUv.y * 0.11) * 2.0) * sin(vMapUv.y * 0.17 + 1.3);
        float gW = 0.5 + 0.5 * sin(vMapUv.x * 0.031 + 2.0) * sin(vMapUv.y * 0.027 + 0.7);
        diffuseColor *= mix(gA, gB, smoothstep(0.25, 0.75, gN) * 0.65) * vec4(vec3(0.9 + 0.2 * gW), 1.0);
        // THE SOIL UNDER THE GRASS: the flat ground darkened to the dark earth and roots at the foot of the blades,
        // in uneven patches (the blades themselves untouched)
        { float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          float sN = 0.5 + 0.5 * sin(vMapUv.x * 0.41 + sin(vMapUv.y * 0.37) * 1.7) * sin(vMapUv.y * 0.53 + sin(vMapUv.x * 0.29) * 1.3);
          // (a dark, mossy green-brown: the bare tan it was made the gaps between tufts look like dry straw)
          vec3 soil = vec3(0.15, 0.17, 0.08) * (0.7 + 0.9 * l);
          diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.66, 0.74, 0.6), soil, 0.25 + 0.25 * smoothstep(0.35, 0.8, sN));
          // BROWN BLOTCHES: worn and dried-out patches of bare earth, a metre to several metres across with ragged
          // edges, and straw-yellow thin grass round some of them, so the field isn't one even green
          vec2 bp = vMapUv * 5.0;   // (metres)
          float bn = ttNoise(bp * 0.18) * 0.55 + ttNoise(bp * 0.5 + 7.3) * 0.3 + ttNoise(bp * 2.3 + 3.1) * 0.15;
          float bare = smoothstep(0.64, 0.76, bn), dry = smoothstep(0.55, 0.66, bn) * (1.0 - bare);
          float bl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.32, 0.13) * (0.5 + 1.4 * bl), dry * 0.4);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.15, 0.08) * (0.55 + 1.6 * bl), bare * 0.8); }
      #endif`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `
      float ttHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float ttNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(ttHash(i), ttHash(i + vec2(1.0, 0.0)), f.x), mix(ttHash(i + vec2(0.0, 1.0)), ttHash(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main() {`);
  };
  ground.material.customProgramCacheKey = () => 'tt-ground-6';
  ground.position.y = sepang.groundY + sepang.terrain.base - 0.06;   // the open plain beyond: below the lowest point, so it's never above the ground
  // the rolling grass round the circuit (the same texture, lined up)
  const hills = new THREE.Mesh(sepang.terrain.geometry(sepang.groundY, 3000), ground.material);
  hills.receiveShadow = true;
  scene.add(hills);
  // SOFT EDGES: along both sides of the track, where it meets grass, a strip of dark earth fading out over a metre
  // and a half, laid on the ground (drawn over it, never in front of anything), so the grass doesn't start in a
  // hard straight line at the shoulder
  { const pos = [], col = [], idx = [], L = sepang.line, n = L.length, W = 1.6;
    for (const side of [1, -1]) {
      const b0 = pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const p = L[i % n], e = (p.width || 12) / 2 + 0.05, gx = p.x + p.lx * side * (e + W * 0.6), gz = p.z + p.lz * side * (e + W * 0.6);
        const grassy = sepang.surfaceAt(gx, gz) === 'grass' ? 1 : 0;
        for (const [d, a] of [[e, 0.5], [e + W, 0]]) { const x = p.x + p.lx * side * d, z = p.z + p.lz * side * d; pos.push(x, groundAt(x, z) + 0.025, z); col.push(0.2, 0.16, 0.1, a * grassy); }
      }
      for (let i = 0; i < n; i++) { const a = b0 + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }));
    m.receiveShadow = true; m.renderOrder = 1; m.userData.noLift = true; scene.add(m); }
  // (the grass is drawn a hair behind everything laid on it: the track,
  // the pit lane and its ramps, the run-offs. Only 4 cm separate them, and
  // from far away the graphics card can't always tell which is in front,
  // so the grass used to flicker through)
  ground.material.polygonOffset = true;
  ground.material.polygonOffsetFactor = 1;
  ground.material.polygonOffsetUnits = 2;
  ground.material.needsUpdate = true;
  // see much further: it's a big place
  scene.fog.near = sepang.view.fogNear;
  scene.fog.far = sepang.view.fogFar;
  scene.fog.base = { near: scene.fog.near, far: scene.fog.far };   // (the warm haze closes in from these with a low sun: sky.js)
  camera.far = sepang.view.far;
  camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------------
// GRAVEL TRAP: a 5 x 5 square patch (10 m x 10 m) ahead and to the right
// of the start. Loose, slippery and draggy, and the stones can puncture a
// tyre. Dirt tyres cope with it best.
// ---------------------------------------------------------------------
const GRAVEL = { minX: -16, maxX: -6, minZ: 6, maxZ: 16 };
function inGravel(x, z) {
  if (sepang) return sepang.surfaceAt(x, z) === 'gravel';
  return x > GRAVEL.minX && x < GRAVEL.maxX && z > GRAVEL.minZ && z < GRAVEL.maxZ;
}

// The gravel's look: a colour map and a bumpy normal map, each tile 3.5 m
// across (stones about 1-3 cm). Used for the test area's gravel trap and
// Sepang's gravel traps.
function makeGravelMaps() {
  // (a photographed limestone gravel, its colour and its bumps: Poly Haven's CC0 gravel)
  const L = new THREE.TextureLoader();
  // (all four of its maps now: colour, bumps, and how rough it is (the dusty gaps fully matt, the stones' worn tops a
  // touch less) and how shaded the gaps between the stones are, both made from the same gravel's height map)
  const colourMap = L.load('gravelcol.jpg'), normalMap = L.load('gravelnrm.jpg'), roughnessMap = L.load('gravelrough.jpg'), aoMap = L.load('gravelao.jpg');
  colourMap.colorSpace = THREE.SRGBColorSpace;
  for (const t of [colourMap, normalMap, roughnessMap, aoMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
  return { colourMap, normalMap, roughnessMap, aoMap };
}

function buildGravel() {
  const shades = GRAVEL_SHADES;
  const { colourMap, normalMap, roughnessMap, aoMap } = makeGravelMaps();
  const w = GRAVEL.maxX - GRAVEL.minX, d = GRAVEL.maxZ - GRAVEL.minZ;
  for (const t of [colourMap, normalMap, roughnessMap, aoMap]) t.repeat.set(w / 3.5, d / 3.5);   // each tile is 3.5 m: stones about 1-3 cm
  const patch = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ map: colourMap, normalMap, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 1, roughnessMap, aoMap, aoMapIntensity: 1 })
  );
  patch.rotation.x = -Math.PI / 2;
  patch.position.set((GRAVEL.minX + GRAVEL.maxX) / 2, 0.004, (GRAVEL.minZ + GRAVEL.maxZ) / 2);
  patch.receiveShadow = true;
  scene.add(patch);

  // A scattering of real 3D stones on top, half sunk in (one draw call)
  const count = Q(350, 700);
  const stones = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }),
    count
  );
  stones.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const r = 0.012 + Math.random() * Math.random() * 0.035;
    p.set(GRAVEL.minX + 0.05 + Math.random() * (w - 0.1), r * 0.25, GRAVEL.minZ + 0.05 + Math.random() * (d - 0.1));
    q.setFromEuler(e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    sc.set(r * (0.8 + Math.random() * 0.5), r * (0.5 + Math.random() * 0.3), r * (0.8 + Math.random() * 0.5));
    stones.setMatrixAt(i, m.compose(p, q, sc));
    stones.setColorAt(i, tint.set(shades[(Math.random() * shades.length) | 0]));
  }
  scene.add(stones);
}
if (!SEPANG) buildGravel();

// GRASS: a big patch (19 m x 28 m) just past the gravel trap.
// Slippery and a bit draggy (see SURFACES.grass in physics.js); tyres
// press it flat and leave dark brown tracks.
const GRASS = { minX: -24, maxX: -5, minZ: 16, maxZ: 44 };
// At Sepang the grass is everywhere off the track, so the 3D tufts grow
// wherever the camera is looking (thinning out and fading into the painted
// grass far away), and the gravel traps get loose stones the same way.
// They keep a little away from the edges, and out of the buildings.
// (grass right up to the track's edge, a hand's width off, and 70 cm off beside a kerb; never on
// the gravel, gravel stones never on the grass, nothing in the pit lane or under a roof: see cleanly)
// THE WOODS' EDGE: a few rows of trees just behind the barriers, all the way round, thick enough that you can't see
// past them. How far back it starts, how deep it is, and where it opens up are all from one smooth pattern across
// the ground, so it's uneven, clumping and thinning; under it the ground is dark and nothing mown grows (see below)
const wallNoise = (x, z, k) => 0.5 + 0.5 * Math.sin(x * 0.0123 * k + Math.sin(z * 0.0087 * k + 1.1) * 2.2) * Math.cos(z * 0.0109 * k + 1.3 + Math.sin(x * 0.0071 * k) * 1.7);
const wallBand = (x, z) => {
  if (wallNoise(x + 900, z - 300, 0.7) < 0.12) return null;                     // (here and there it opens up)
  const depth = 8 + 12 * wallNoise(x - 500, z + 700, 1.3);
  return [Math.max(12, 30 - depth), 30];          // (up to the edge of the world, 30 m out: the treeline stands just past it)
};
const _wallMemo = new Map();      // (remembered per 2 m square: the grass asks for every dot it fills, and the track-edge distance is slow)
const inWall = (x, z) => {
  if (!SEPANG) return false;
  const key = Math.floor(x / 2) * 100003 + Math.floor(z / 2); let v = _wallMemo.get(key);
  if (v === undefined) {
    const cx = (Math.floor(x / 2) + 0.5) * 2, cz = (Math.floor(z / 2) + 0.5) * 2, b = wallBand(cx, cz);
    if (!b) v = false; else { const e = sepang.edgeDist(cx, cz); v = e > b[0] + 2 && e < b[1] - 1.5; }
    if (_wallMemo.size > 400000) _wallMemo.clear();
    _wallMemo.set(key, v);
  }
  return v;
};
const surfaceClear = (want) => (x, z) => !(rain.roofAt(x, z) > 0) && !pits?.inLane?.(x, z) && sepang.cleanly(want, x, z);
const grass = SEPANG
  ? new GrassField(scene, (x, z) => surfaceClear('grass')(x, z) && !inWall(x, z), {
    // (quick: plainly grass on the circuit's 1 m map, three squares clear of anything else, and not under a roof)
    quick: (x, z) => { for (let dx = -2; dx <= 2; dx += 2) for (let dz = -2; dz <= 2; dz += 2) if (sepang.surfaceAt(x + dx, z + dz) !== 'grass') return false; return !(rain.roofAt(x, z) > 0) && !inWall(x, z); },
    groundY: sepang.groundY, near: Q(8, 10), far: GFX_ULTRA ? 160 : Q(55, 110), outer: 1.5,   // (outer: the light grass reaching half as far again) density: GFX_ULTRA ? 28 : Q(11, 21), maxTufts: GFX_ULTRA ? 170000 : Q(35000, 110000),   // (out as far as you look: the grass in view, not a ring round the car)   // (thicker: all one instanced tuft)
  })
  : new GrassPatch(scene, GRASS, { tufts: Q(15000, 40000) });
// UNDERGROWTH: long grass and ferns, where nobody mows. Long grass: in patches off the mown strip
// by the track, in a band at the foot of barriers, walls, fences and buildings, round tree trunks;
// ferns: under and among the trees, away from the track. Placed by the graphics card like the grass.
const nearThing = (x, z, r, kinds) => {
  for (const c of collidersNear(x, z)) {
    if (!kinds.has(c.kind)) continue;
    const dx = Math.max(c.minX - x, 0, x - c.maxX), dz = Math.max(c.minZ - z, 0, z - c.maxZ);
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
};
const BUILT = new Set(['armco', 'concrete', 'building', 'tyres', 'tecpro', 'fence', 'wall']), TREES = new Set(['tree']);
const wildPatch = (x, z, k) => 0.5 + 0.5 * Math.sin(x * 0.071 * k + Math.sin(z * 0.053 * k) * 2.1) * Math.sin(z * 0.067 * k + 1.7 + Math.sin(x * 0.04) * 1.3);
const tallGrassAt = (x, z) => {
  if (!grassAt(x, z)) return false;
  const e = sepang.edgeDist(x, z);
  if (e < 1.2) return false;
  if (e < 12) return false;                                            // (the verges by the track are mown, out past the barriers)
  if (nearThing(x, z, 1.4, BUILT)) return true;                       // (the foot of walls, buildings, fences further out)
  return nearThing(x, z, 2.6, TREES) || wildPatch(x, z, 1) > 0.62;
};
const fernAt = (x, z) => {
  if (!grassAt(x, z) || sepang.edgeDist(x, z) < 9) return false;
  return nearThing(x, z, 4.5, TREES) || (sepang.edgeDist(x, z) > 30 && wildPatch(x + 400, z, 1.3) > 0.72);
};
const grassAt = SEPANG ? surfaceClear('grass') : null;
const tallGrass = SEPANG ? new GrassField(scene, tallGrassAt, {
  groundY: sepang.groundY, near: 7, far: Q(32, 60), density: Q(1.8, 3.2), heightK: 3.2, widthK: 1.7, tint: [0.9, 1.02, 0.8], budget: 0.6,
}) : null;
const ferns = SEPANG ? new GrassField(scene, fernAt, {
  groundY: sepang.groundY, near: 6, far: Q(26, 50), density: Q(1.0, 1.8), heightK: 2.0, widthK: 3.4, tex: fernTexture(), budget: 0.5,
}) : null;
const stones = SEPANG
  ? new StoneField(scene, surfaceClear('gravel'), { groundY: 0.0005, near: 10, far: Q(25, 45), density: 7, maxStones: Q(2500, 8000), shades: GRAVEL_SHADES })
  : null;

// ---------------------------------------------------------------------
// CONES: drawn with INSTANCING (one cone model, drawn many times at once)
// They're ghosts for now: you drive through them. Collisions come later.
// ---------------------------------------------------------------------
function buildCones() {
  const positions = [];
  // A slalom straight ahead
  for (let i = 0; i < 10; i++) positions.push([i % 2 === 0 ? -1.5 : 1.5, 25 + i * 14]);
  // A ring to drive circles and drift around
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    positions.push([-40 + Math.cos(a) * 15, 40 + Math.sin(a) * 15]);
  }

  const coneGeo = new THREE.ConeGeometry(0.16, 0.45, 16);
  coneGeo.translate(0, 0.225, 0);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xff6a13, roughness: 0.6 });
  const cones = new THREE.InstancedMesh(coneGeo, coneMat, positions.length);
  cones.castShadow = true;
  const m = new THREE.Matrix4();
  positions.forEach(([x, z], i) => {
    m.makeTranslation(x, 0, z);
    cones.setMatrixAt(i, m);
  });
  scene.add(cones);
}
if (!SEPANG) buildCones();

// Buildings, walls, barriers and fences (scenery.js). Their surfaces are
// registered for echoes once the sound is set up, further down.
const echoSurfaces = sepang ? sepang.echoes : buildScenery(scene);
// (the test area's town, past the west edge of the driving ground, where the woods thin out into it: town.js)
const town = sepang ? null : buildTown(scene);
// (the test area's ground is flat but for the jump ramps)
if (!sepang) setGround(rampHeight);

// GRASSY ISLANDS on the test area's open ground: round patches of grass
// (real grass to drive on) scattered round the middle, each with its own
// trees, bushes and long grass. The area round the start, the buildings
// and the gravel trap stays open tarmac for driving.
const ISLANDS = [];
if (!SEPANG) {
  let t = 777;
  const rnd = () => { t = (t * 16807) % 2147483647; return t / 2147483647; };
  const blocked = (x, z, r) => (echoSurfaces.colliders || []).some((c) => x + r > c.minX - 6 && x - r < c.maxX + 6 && z + r > c.minZ - 6 && z - r < c.maxZ + 6)
    || (echoSurfaces.roofs || []).some((c) => x + r > c.minX - 6 && x - r < c.maxX + 6 && z + r > c.minZ - 6 && z - r < c.maxZ + 6)
    || (echoSurfaces.ramps || []).some((c) => x + r > c.minX - 15 && x - r < c.maxX + 15 && z + r > c.minZ - 25 && z - r < c.maxZ + 25);
  for (let tries = 0; tries < 400 && ISLANDS.length < (Q(16, 26)); tries++) {
    const a = rnd() * Math.PI * 2, d = 95 + rnd() * 200, r = 10 + rnd() * 22;
    const x = Math.sin(a) * d, z = Math.cos(a) * d;
    if (Math.hypot(x, z) - r < 80) continue;                                  // keep the middle open
    if (ISLANDS.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 25)) continue;   // room to drive between them
    if (blocked(x, z, r) || town?.contains(x, z, r + 12)) continue;
    ISLANDS.push({ x, z, r });
  }
  const islandMat = new THREE.MeshStandardMaterial({ color: 0x55743a, roughness: 1 });
  for (const isl of ISLANDS) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(isl.r, 40), islandMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(isl.x, 0.003, isl.z);
    disc.receiveShadow = true;
    scene.add(disc);
  }
}
const onIsland = (x, z, margin = 0) => ISLANDS.some((o) => Math.hypot(x - o.x, z - o.z) < o.r - margin);

// TREES, BUSHES AND TALL GRASS (flora.js): at Sepang a tropical mix all
// round the circuit, kept well back from the track, run-offs and buildings;
// at the test area, woods round the edges of the driving ground. The tree
// trunks are solid.
const beforeFlora = new Set(scene.children);
// UNDER THE WOODS, DARK: a soft dark patch on the ground under each tree of the woods' edge (where they crowd
// together, darker still), so the woods read as deep and shaded, going on into the dark, not a row of trees on
// bright grass. One shape drawn many times: one draw for all of them
function wallShade(spots) {
  if (!spots.length) return;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  const mat = new THREE.MeshBasicMaterial({ color: 0x0b120a, map: tex, transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  spots.forEach(([x, z, s], i) => {
    const hx = groundAt(x + 2, z, -1e9) - groundAt(x - 2, z, -1e9), hz = groundAt(x, z + 2, -1e9) - groundAt(x, z - 2, -1e9);
    n.set(-hx / 4, 1, -hz / 4).normalize(); q.setFromUnitVectors(up, n);
    const r = 17 * s; m4.compose(p.set(x, 0.06, z), q, sc.set(r, 1, r)); mesh.setMatrixAt(i, m4);   // (lifted onto the hills with the trees: liftOntoGround)
  });
  mesh.frustumCulled = false; mesh.renderOrder = -1;
  scene.add(mesh);
}
const flora = (() => {
  const colliders = echoSurfaces.colliders || (echoSurfaces.colliders = []);
  const roofs = echoSurfaces.roofs || [];
  // anything solid nearby? (sorted into 20 m squares so it's quick to check)
  const solid = new Map();
  for (const c of colliders) {
    for (let bx = Math.floor(c.minX / 20); bx <= Math.floor(c.maxX / 20); bx++) {
      for (let bz = Math.floor(c.minZ / 20); bz <= Math.floor(c.maxZ / 20); bz++) {
        const key = bx * 100003 + bz;
        if (!solid.has(key)) solid.set(key, []);
        solid.get(key).push(c);
      }
    }
  }
  const nearSolid = (x, z, r) => {
    for (let bx = Math.floor((x - r) / 20); bx <= Math.floor((x + r) / 20); bx++) {
      for (let bz = Math.floor((z - r) / 20); bz <= Math.floor((z + r) / 20); bz++) {
        for (const c of solid.get(bx * 100003 + bz) || []) {
          if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) return true;
        }
      }
    }
    return false;
  };
  const underRoof = (x, z) => roofs.some((r) => x > r.minX - 3 && x < r.maxX + 3 && z > r.minZ - 3 && z < r.maxZ + 3);
  // NO TREE THIS SIDE OF THE BARRIERS: a car leaving the track meets the Armco, the tyres or the wall, never a tree
  // trunk. A tree goes only where a barrier stands between it and the track (looking straight back to the nearest
  // bit of road), or so far out (45 m past the edge of the track and its run-offs) that no car gets there
  const BARRIER_KINDS = new Set(['armco', 'tyres', 'concrete', 'tecpro', 'fence', 'wall']);
  const barrierAt = (x, z) => { for (const c of solid.get(Math.floor(x / 20) * 100003 + Math.floor(z / 20)) || []) if (BARRIER_KINDS.has(c.kind) && x > c.minX - 0.4 && x < c.maxX + 0.4 && z > c.minZ - 0.4 && z < c.maxZ + 0.4) return true; return false; };
  const pastBarrier = (x, z) => {
    if (!SEPANG) return true;
    const p = sepang.nearestLine(x, z); if (!p) return true;
    const dx = p.x - x, dz = p.z - z, L = Math.hypot(dx, dz);
    for (let t = 0.4; t < L; t += 0.7) if (barrierAt(x + dx / L * t, z + dz / L * t)) return true;
    return sepang.edgeDist(x, z) > 45;
  };
  if (SEPANG) {
    const S = sepang.surfaceAt;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const pnt of sepang.line) { minX = Math.min(minX, pnt.x); maxX = Math.max(maxX, pnt.x); minZ = Math.min(minZ, pnt.z); maxZ = Math.max(maxZ, pnt.z); }
    const ring = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
    // (behind the backdrop wall, which stands 66 m past the track's edge: asked per 12 m square, remembered, as the
    // edge distance is slow to work out)
    const wallMemo = new Map();
    const behindWall = (x, z) => { const k = Math.floor(x / 12) * 100003 + Math.floor(z / 12); let b = wallMemo.get(k);
      if (b === undefined) { b = sepang.edgeDist((Math.floor(x / 12) + 0.5) * 12, (Math.floor(z / 12) + 0.5) * 12) > 62; wallMemo.set(k, b); } return b; };
    // thick woods further out: lots of trees in simpler shapes, kept well
    // away from the track (you see them across the run-offs and beyond)
    const woods = buildFlora(scene, {
      renderer, isMobile: GFX_LOW, style: SUZUKA ? 'temperate' : 'tropical', forest: true, groves: false, seed: 77, density: 0.6,   // (thinned: behind the woods' edge only the skyline shows)
      area: { minX: minX - 600, maxX: maxX + 600, minZ: minZ - 600, maxZ: maxZ + 600 },
      colliders,
      canPlace: (x, z) => {
        if (S(x, z) !== 'grass') return false;
        for (const [dx, dz] of ring) if (S(x + dx * 45, z + dz * 45) !== 'grass' || S(x + dx * 25, z + dz * 25) !== 'grass') return false;
        if (behindWall(x, z)) return false;   // (nothing behind the backdrop wall: it hides all of it)
        return !underRoof(x, z) && !nearSolid(x, z, 8) && pastBarrier(x, z);
      },
    });
    const near = buildFlora(scene, {
      renderer, isMobile: GFX_LOW, style: SUZUKA ? 'temperate' : 'tropical',
      area: { minX: minX - 260, maxX: maxX + 260, minZ: minZ - 260, maxZ: maxZ + 260 },
      colliders,
      canPlace: (x, z, clear, isTree) => {
        if (isTree && !pastBarrier(x, z)) return false;
        if (S(x, z) !== 'grass') return false;
        if (behindWall(x, z)) return false;   // (nothing behind the backdrop wall)
        for (const [dx, dz] of ring) {
          if (S(x + dx * clear, z + dz * clear) !== 'grass' || S(x + dx * clear * 0.5, z + dz * clear * 0.5) !== 'grass') return false;
        }
        return !underRoof(x, z) && !nearSolid(x, z, 3);
      },
    });
    // the tree belt: a thick band of trees, bushes and long grass all the way round, from just behind
    // the barriers (12 m past the track and its run-offs) out to 65 m, so the circuit sits in woods
    // rather than on a bare plain. In the detail bubble, so it costs little.
    const belt = buildFlora(scene, {
      renderer, isMobile: GFX_LOW, style: SUZUKA ? 'temperate' : 'tropical', groves: false, seed: 91, density: Q(1.3, 2),
      area: { minX: minX - 90, maxX: maxX + 90, minZ: minZ - 90, maxZ: maxZ + 90 },
      colliders,
      canPlace: (x, z, clear, isTree) => {
        if (S(x, z) !== 'grass') return false;
        if (isTree && !pastBarrier(x, z)) return false;
        const e = sepang.edgeDist(x, z);
        const b = wallBand(x, z);
        return e > 12 && e < (b ? b[0] : 65) && !underRoof(x, z) && !nearSolid(x, z, 4);
      },
    });
    // the woods' edge itself: tight rows of trees in the band (gaps where it opens up, round buildings and stands)
    const wall = buildFlora(scene, {
      renderer, isMobile: GFX_LOW, style: SUZUKA ? 'temperate' : 'tropical', forest: true, groves: false, seed: 177, density: Q(0.6, 1.3), flatAt: 60,   // (pictures from 60 m: the woods' edge is close to the track all round)
      area: { minX: minX - 120, maxX: maxX + 120, minZ: minZ - 120, maxZ: maxZ + 120 },
      colliders,
      canPlace: (x, z) => {
        if (S(x, z) !== 'grass') return false;
        const b = wallBand(x, z); if (!b) return false;
        const e = sepang.edgeDist(x, z);
        return e > b[0] && e < b[1] && !underRoof(x, z) && !nearSolid(x, z, 10) && pastBarrier(x, z);
      },
    });
    // HERO GROVES: where your eyes are, real trees closer together. On the outside of every real corner (where you
    // look as you turn in) and either side of every crest (where you look coming over it); the straights keep the
    // ordinary woods, a blur at speed
    const heroes = [];
    { const L = sepang.line, N = L.length, st = 12;
      for (let i = 0; i < N; i += 6) {
        const a = L[(i - st + N) % N], p = L[i], b = L[(i + st) % N];
        const t1x = p.x - a.x, t1z = p.z - a.z, t2x = b.x - p.x, t2z = b.z - p.z, l1 = Math.hypot(t1x, t1z) || 1, l2 = Math.hypot(t2x, t2z) || 1;
        const turn = Math.asin(Math.max(-1, Math.min(1, (t1x * t2z - t1z * t2x) / (l1 * l2)))) / ((l1 + l2) / 2);   // (how sharply it turns, per metre)
        const tx = (t1x / l1 + t2x / l2) / 2, tz = (t1z / l1 + t2z / l2) / 2, tl = Math.hypot(tx, tz) || 1, lx = -tz / tl, lz = tx / tl;   // (left, across the track)
        if (Math.abs(turn) > 0.006) { const out = turn > 0 ? -1 : 1; heroes.push([p.x + lx * out * 40, p.z + lz * out * 40]); }
        const crest = (p.y ?? 0) - ((a.y ?? 0) + (b.y ?? 0)) / 2;
        if (crest > 0.6) { heroes.push([p.x + lx * 38, p.z + lz * 38]); heroes.push([p.x - lx * 38, p.z - lz * 38]); }
      }
    }
    const heroGrid = new Map(); for (const [x, z] of heroes) { const k = Math.floor(x / 50) * 100003 + Math.floor(z / 50); (heroGrid.get(k) || heroGrid.set(k, []).get(k)).push([x, z]); }
    const nearHero = (x, z) => { for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) for (const [hx, hz] of heroGrid.get((Math.floor(x / 50) + gx) * 100003 + Math.floor(z / 50) + gz) || []) if ((hx - x) ** 2 + (hz - z) ** 2 < 28 * 28) return true; return false; };
    const hero = heroes.length ? buildFlora(scene, {
      renderer, isMobile: GFX_LOW, style: SUZUKA ? 'temperate' : 'tropical', groves: false, seed: 211, density: Q(1.2, 2.2),
      area: { minX: minX - 90, maxX: maxX + 90, minZ: minZ - 90, maxZ: maxZ + 90 },
      colliders,
      canPlace: (x, z, clear, isTree) => {
        if (!isTree || S(x, z) !== 'grass' || !nearHero(x, z)) return false;
        const e = sepang.edgeDist(x, z);
        return e > 14 && e < 52 && !underRoof(x, z) && !nearSolid(x, z, 4) && pastBarrier(x, z);
      },
    }) : null;
    // UNDERGROWTH along the foot of the woods: shrubs, ferns and long grass, thick, so the trunks stand in
    // scrub, not on a lawn (no trees in this one)
    const under = buildFlora(scene, {
      renderer, isMobile: GFX_LOW, style: SUZUKA ? 'temperate' : 'tropical', groves: false, seed: 313, density: Q(1.1, 1.8),
      area: { minX: minX - 100, maxX: maxX + 100, minZ: minZ - 100, maxZ: maxZ + 100 },
      colliders,
      canPlace: (x, z, clear, isTree) => {
        if (isTree || S(x, z) !== 'grass') return false;
        const e = sepang.edgeDist(x, z);
        return e > 16 && e < 64 && !underRoof(x, z) && !nearSolid(x, z, 2.5);
      },
    });
    wallShade(wall.placed || []);
    try { treeline(); } catch (e) { console.warn('treeline', e); }   // (scenery only: never worth not loading over)
    // THE TREELINE BEHIND: one long strip standing at the back of the woods' edge all the way round, painted with a
    // line of tree crowns along its top and going dark to its foot, so past the real trees the woods seem to go on
    // and on. Gaps where the woods open up, at buildings and stands, and wherever it would cross other track. One draw
    function treeline() {
      // (rows of tree pictures, the same pictures the far trees use, standing close together in four rows going back,
      // each row a little darker, with a dark film just behind each row so no bright sky or grass shows between the
      // trunks: deep woods, going back into the haze)
      const imps = wall.impostors || []; if (!imps.length) return;
      // (now two rows of tree pictures in front, and behind them THE BACKDROP: one solid painted wall of woods, see-
      // through only along its ragged treetops and going dark to its foot, drawn once instead of the old four rows
      // and their films layered over the same patch of screen)
      const ROWS = [22, 28], BACK = 35;   // (metres past the edge of the world, which is 30 m past the track and its run-offs)
      // ONE BELT ALL THE WAY ROUND: how far every spot is from the track and its run-offs, on a 4 m grid over the
      // whole circuit (worked out exactly near the track, carried on outwards from there), then each row follows
      // its own distance as one continuous line, round the outside and round the infields, wherever the track
      // goes, smoothed: never broken up where corners come close or the track crosses itself
      const L = sepang.line, Cg = 6;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const p of L) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      const PAD = 31 + BACK + 40; x0 -= PAD; z0 -= PAD; x1 += PAD; z1 += PAD;
      const GW = Math.ceil((x1 - x0) / Cg) + 1, GH = Math.ceil((z1 - z0) / Cg) + 1, D = new Float32Array(GW * GH).fill(1e6);
      // (worked out exactly only within 60 m of the centre line, found by sweeping along it: asking everywhere froze
      // the loading for many seconds)
      const near = new Uint8Array(GW * GH), R = Math.ceil(60 / Cg);
      for (let i = 0; i < L.length; i += 2) { const cx = Math.round((L[i].x - x0) / Cg), cz = Math.round((L[i].z - z0) / Cg);
        for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) { const gx = cx + dx, gz = cz + dz; if (gx >= 0 && gz >= 0 && gx < GW && gz < GH && dx * dx + dz * dz <= R * R) near[gz * GW + gx] = 1; } }
      for (let k = 0; k < near.length; k++) {
        if (!near[k]) continue;
        const e = sepang.edgeDist(x0 + (k % GW) * Cg, z0 + Math.floor(k / GW) * Cg); if (e < 80) D[k] = Math.max(0, e);
      }
      // (carried on outwards: each spot no further than its neighbours plus the step to them, both ways over the grid)
      const dg = Cg * Math.SQRT2;
      for (let pass = 0; pass < 2; pass++) {
        for (let gz = 0; gz < GH; gz++) for (let gx = 0; gx < GW; gx++) { const i = gz * GW + gx; let d = D[i];
          if (gx > 0) d = Math.min(d, D[i - 1] + Cg); if (gz > 0) { d = Math.min(d, D[i - GW] + Cg); if (gx > 0) d = Math.min(d, D[i - GW - 1] + dg); if (gx < GW - 1) d = Math.min(d, D[i - GW + 1] + dg); } D[i] = d; }
        for (let gz = GH - 1; gz >= 0; gz--) for (let gx = GW - 1; gx >= 0; gx--) { const i = gz * GW + gx; let d = D[i];
          if (gx < GW - 1) d = Math.min(d, D[i + 1] + Cg); if (gz < GH - 1) { d = Math.min(d, D[i + GW] + Cg); if (gx < GW - 1) d = Math.min(d, D[i + GW + 1] + dg); if (gx > 0) d = Math.min(d, D[i + GW - 1] + dg); } D[i] = d; }
      }
      const Dat = (x, z) => { const fx = (x - x0) / Cg, fz = (z - z0) / Cg, gx = Math.max(0, Math.min(GW - 2, Math.floor(fx))), gz = Math.max(0, Math.min(GH - 2, Math.floor(fz))), tx = fx - gx, tz = fz - gz, i = gz * GW + gx;
        return (D[i] * (1 - tx) + D[i + 1] * tx) * (1 - tz) + (D[i + GW] * (1 - tx) + D[i + GW + 1] * tx) * tz; };
      // (a row's line: the grid's crossings of its distance, joined end to end into whole loops, then smoothed)
      const contour = (lev) => {
        const segs = [], key = (x, z) => Math.round(x * 10) + ',' + Math.round(z * 10);
        for (let gz = 0; gz < GH - 1; gz++) for (let gx = 0; gx < GW - 1; gx++) {
          const i = gz * GW + gx, v = [D[i], D[i + 1], D[i + GW + 1], D[i + GW]], P = [[gx, gz], [gx + 1, gz], [gx + 1, gz + 1], [gx, gz + 1]], pts = [];
          for (let e = 0; e < 4; e++) { const a = v[e], b = v[(e + 1) % 4]; if ((a < lev) !== (b < lev)) { const t = (lev - a) / (b - a), A = P[e], B = P[(e + 1) % 4]; pts.push([x0 + (A[0] + (B[0] - A[0]) * t) * Cg, z0 + (A[1] + (B[1] - A[1]) * t) * Cg]); } }
          if (pts.length === 2) segs.push(pts); else if (pts.length === 4) { segs.push([pts[0], pts[1]]); segs.push([pts[2], pts[3]]); }
        }
        const ends = new Map(); segs.forEach((sg, k) => { for (const e of [0, 1]) { const kk = key(...sg[e]); (ends.get(kk) || ends.set(kk, []).get(kk)).push(k); } });
        const used = new Uint8Array(segs.length), lines = [];
        for (let k = 0; k < segs.length; k++) {
          if (used[k]) continue; used[k] = 1; const line = [segs[k][0], segs[k][1]];
          for (const dir of [1, 0]) {
            for (;;) { const tip = dir ? line[line.length - 1] : line[0], nb = (ends.get(key(...tip)) || []).find((m) => !used[m]); if (nb === undefined) break; used[nb] = 1;
              const sg = segs[nb], nxt = key(...sg[0]) === key(...tip) ? sg[1] : sg[0]; if (dir) line.push(nxt); else line.unshift(nxt); }
          }
          if (line.length > 8) lines.push(line);
        }
        // (smoothed twice: each corner cut a quarter of the way along both its sides)
        return lines.map((ln) => { let a = ln; for (let r = 0; r < 2; r++) { const b = [a[0]]; for (let k = 0; k < a.length - 1; k++) { const [px, pz] = a[k], [qx, qz] = a[k + 1]; b.push([px * 0.75 + qx * 0.25, pz * 0.75 + qz * 0.25], [px * 0.25 + qx * 0.75, pz * 0.25 + qz * 0.75]); } b.push(a[a.length - 1]); a = b; } return a; });
      };
      // (which way is towards the track at a spot: down the distance)
      const toTrack = (x, z) => { const gx = Dat(x + 2, z) - Dat(x - 2, z), gz = Dat(x, z + 2) - Dat(x, z - 2), l = Math.hypot(gx, gz) || 1; return [-gx / l, -gz / l]; };
      let sd = 31; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      const cards = imps.map(() => []), film = { pos: [], uv: [], nor: [], idx: [] };
      const clear = (x, z) => S(x, z) === 'grass' && !underRoof(x, z) && !nearSolid(x, z, 12);
      ROWS.forEach((back, r) => {
        const shade = 0.9 - r * 0.15;
        for (const run of contour(31 + back)) {
          for (let k = 1; k < run.length; k++) {
            const [ax, az] = run[k - 1], [bx, bz] = run[k], d = Math.hypot(bx - ax, bz - az); if (d < 1e-3) continue;
            const mx = (ax + bx) / 2, mz = (az + bz) / 2, ok = clear(mx, mz);
            if (ok) for (let t = rnd() * 4; t < d; t += 3 + rnd() * 2.5) {
              const f = t / d, cx0 = ax + (bx - ax) * f, cz0 = az + (bz - az) * f, [tx, tz] = toTrack(cx0, cz0), j = (rnd() - 0.5) * 3;
              const cx = cx0 - tx * j, cz = cz0 - tz * j, face = Math.atan2(tx, tz) + (rnd() - 0.5) * 0.3;     // (each board turned to face the track)
              cards[Math.floor(rnd() * imps.length)].push([cx, cz, 0.85 + rnd() * 0.5, face, shade * (0.9 + rnd() * 0.15)]);
            }
          }
        }
      });
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
      imps.forEach((imp, k) => {
        const list = cards[k]; if (!list.length) return;
        const mesh = new THREE.InstancedMesh(imp.geo, imp.matFixed || imp.mat, list.length);
        list.forEach(([x, z, s, yaw, sh], i) => { q.setFromAxisAngle(up, yaw); m4.compose(v.set(x, groundAt(x, z, -1e9), z), q, sc.set(s, s, s)); mesh.setMatrixAt(i, m4); mesh.setColorAt(i, col.setScalar(sh)); });
        mesh.frustumCulled = false; mesh.userData.noLift = true; scene.add(mesh);
      });
      // THE BACKDROP, along its own line of the belt: every stretch a wall from 2 m under the ground to the treetops
      // (their height wandering 15-21 m), its picture running on along it, facing the track
      { let along = 0, ti = 0;
        for (const run of contour(31 + BACK)) for (let k = 1; k < run.length; k++) {
          const [ax, az] = run[k - 1], [bx, bz] = run[k], d = Math.hypot(bx - ax, bz - az); if (d < 1e-3) continue;
          const mx = (ax + bx) / 2, mz = (az + bz) / 2;   // (never a break: one continuous wall all the way round)
          const [nx, nz] = toTrack(mx, mz), n = film.pos.length / 3;
          // (the picture slid up or down along the way, so the treetops rise and fall rather than run level)
          const sA = 3 * (wallNoise(ax * 3, az * 3, 2.1) - 0.5) * 2, sB = 3 * (wallNoise(bx * 3, bz * 3, 2.1) - 0.5) * 2;
          const ya = groundAt(ax, az, -1e9), yb = groundAt(bx, bz, -1e9);
          film.pos.push(ax, ya - 2, az, bx, yb - 2, bz, bx, yb + 22, bz, ax, ya + 22, az);
          const u0 = along / 32, u1 = (along + d) / 32; along += d;
          film.uv.push(u0, (-2 - sA) / 18, u1, (-2 - sB) / 18, u1, (22 - sB) / 18, u0, (22 - sA) / 18);
          film.nor.push(nx, 0.25, nz, nx, 0.25, nz, nx, 0.25, nz, nx, 0.25, nz);
          film.idx.push(n, n + 1, n + 2, n, n + 2, n + 3); ti++;
        }
      }
      if (film.idx.length) {
        // its picture, painted once: a ragged line of crowns and pine spires along the top (the only see-through
        // part), then solid woods beneath, leaf-dappled, a few trunks, going to near black at the foot
        const W = 1024, Hc = 576, cv = document.createElement('canvas'); cv.width = W; cv.height = Hc; const g = cv.getContext('2d');
        let sd2 = 7; const rr = () => (sd2 = (sd2 * 16807) % 2147483647) / 2147483647;
        const top = Hc * 0.2;
        const grd = g.createLinearGradient(0, top, 0, Hc); grd.addColorStop(0, '#34502a'); grd.addColorStop(0.35, '#1f3319'); grd.addColorStop(0.75, '#0f1a0c'); grd.addColorStop(1, '#070b06');
        g.fillStyle = grd; g.fillRect(0, top, W, Hc - top);
        const crown = (x, y, r, c) => { for (const ox of [-W, 0, W]) { g.fillStyle = c; g.beginPath(); g.arc(x + ox, y, r, 0, Math.PI * 2); g.fill(); } };
        const spire = (x, y, w, h, c) => { for (const ox of [-W, 0, W]) { g.fillStyle = c; g.beginPath(); g.moveTo(x + ox, y - h);
          for (let t = 1; t <= 6; t++) { const yy = y - h + h * t / 6, ww = w * t / 6; g.lineTo(x + ox + ww, yy); g.lineTo(x + ox + ww * 0.55, yy - h * 0.03); }
          for (let t = 6; t >= 1; t--) { const yy = y - h + h * t / 6, ww = w * t / 6; g.lineTo(x + ox - ww * 0.55, yy - h * 0.03); g.lineTo(x + ox - ww, yy); }
          g.closePath(); g.fill(); } };
        for (let i = 0; i < 90; i++) { const x = rr() * W, y = top + rr() * Hc * 0.12, r = 18 + rr() * 30, v = 0.75 + rr() * 0.35;
          crown(x, y, r, `rgb(${46 * v | 0},${72 * v | 0},${36 * v | 0})`); crown(x - r * 0.25, y - r * 0.3, r * 0.6, `rgb(${62 * v | 0},${92 * v | 0},${44 * v | 0})`); }
        if (SUZUKA) for (let i = 0; i < 26; i++) { const x = rr() * W, y = top + 30 + rr() * 40, v = 0.7 + rr() * 0.3; spire(x, y, 16 + rr() * 12, 90 + rr() * 60, `rgb(${34 * v | 0},${58 * v | 0},${34 * v | 0})`); }
        for (let i = 0; i < 2600; i++) { const x = rr() * W, y = top + rr() * (Hc - top), l = 1 - (y - top) / (Hc - top), v = rr();
          g.fillStyle = `rgba(${(70 + 40 * v) * l | 0},${(100 + 50 * v) * l | 0},${(50 + 20 * v) * l | 0},${0.25 + 0.3 * l})`; g.fillRect(x, y, 3 + rr() * 5, 2 + rr() * 4); }
        for (let i = 0; i < 40; i++) { const x = rr() * W, w = 3 + rr() * 5; g.fillStyle = `rgba(20,16,12,${0.35 + rr() * 0.3})`; g.fillRect(x, Hc * 0.55 + rr() * 40, w, Hc); }
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = 4;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(film.pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(film.uv, 2));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(film.nor.map((v, i) => v), 3)); geo.setIndex(film.idx); geo.normalizeNormals();
        // (the picture's rows counted from the top: flipped so its treetops are at the wall's top)
        tex.flipY = true; tex.repeat.set(1, 1);
        const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xd8d8d8 });
        const mesh = new THREE.Mesh(geo, mat); mesh.userData.noLift = true; mesh.receiveShadow = false; mesh.castShadow = false; scene.add(mesh);
      }
    }
    // saplings and bushes along the woods' edge, so the trees step down to the grass instead of
    // standing in a wall of trunks
    const edge = buildFlora(scene, {
      renderer, isMobile: GFX_LOW, style: SUZUKA ? 'temperate' : 'tropical', groves: false, seed: 133, density: Q(0.6, 0.9), size: 0.42,
      area: { minX: minX - 60, maxX: maxX + 60, minZ: minZ - 60, maxZ: maxZ + 60 },
      colliders,
      canPlace: (x, z, clear, isTree) => {
        if (S(x, z) !== 'grass') return false;
        if (isTree && !pastBarrier(x, z)) return false;
        const e = sepang.edgeDist(x, z);
        return e > 8 && e < 16 && !underRoof(x, z) && !nearSolid(x, z, 2.5);
      },
    });
    return { count: near.count + woods.count + belt.count + edge.count + wall.count + (hero?.count || 0) + under.count, setWind(x, z, t) { near.setWind(x, z, t); woods.setWind(x, z, t); belt.setWind(x, z, t); edge.setWind(x, z, t); wall.setWind(x, z, t); hero?.setWind(x, z, t); under.setWind(x, z, t); } };
  }
  // on the islands (trees a few metres in from the edge, so you can drive
  // round them), and woods beyond the far edges of the ground
  const onIslands = buildFlora(scene, {
    renderer, isMobile: GFX_LOW, style: 'temperate', seed: 99, density: 0.6, groves: false,
    area: { minX: -310, maxX: 310, minZ: -310, maxZ: 310 },
    colliders,
    canPlace: (x, z, clear, isTree) => onIsland(x, z, isTree ? 3 : 0.8) && !nearSolid(x, z, 2),
  });
  const woods = buildFlora(scene, {
    renderer, isMobile: GFX_LOW, style: 'temperate',
    area: { minX: -480, maxX: 480, minZ: -480, maxZ: 480 },
    colliders,
    canPlace: (x, z) => !(Math.abs(x) < 310 && Math.abs(z) < 310) && !underRoof(x, z) && !nearSolid(x, z, 4) && (!town || town.woodsOK(x, z)),
  });
  // the town's own: garden trees and shrubs in some yards, and its pockets of woodland
  const townTrees = town ? buildFlora(scene, {
    renderer, isMobile: GFX_LOW, style: 'temperate', seed: 515, density: 0.55, groves: false, size: 0.8,
    area: town.area, colliders,
    canPlace: (x, z, clear, isTree) => town.plantOK(x, z, isTree) && !underRoof(x, z) && !nearSolid(x, z, 1.2),
  }) : { count: 0, setWind() {} };
  return {
    count: onIslands.count + woods.count + townTrees.count,
    setWind(x, z, t) { onIslands.setWind(x, z, t); woods.setWind(x, z, t); townTrees.setWind(x, z, t); },
  };
})();
// (the trees and bushes onto the hills)
if (sepang) liftOntoGround([...scene.children].filter((o) => !beforeFlora.has(o) && !o.userData?.noLift));

// ---------------------------------------------------------------------
// RAIN (rain.js): falling rain, a wet track that dries out afterwards,
// puddles that form in random places on the tarmac, and mud on the grass
// (which takes longer to form). Puddle spots are picked fresh each time the
// game loads, kept off the gravel, grass, buildings and walls.
// ---------------------------------------------------------------------
function pickPuddleSpots(count) {
  const blocked = [
    [-25, 0, -4, 45],      // gravel trap, grass patch, tyre wall and fence
    [21, 39, 33, 83],      // pit garages
    [-31, 71, -15, 87],    // race control
    [8.5, 94, 11.5, 142],  // concrete wall
    [-12, 94, -8, 146],    // Armco and fence
  ];
  const spots = [];
  let tries = 0;
  while (spots.length < count && tries++ < 500) {
    const r = 1.2 + Math.random() * 2.2;
    const x = -60 + Math.random() * 90, z = -30 + Math.random() * 180;
    const hit = blocked.some(([x0, z0, x1, z1]) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r);
    const tooClose = spots.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r + 4);
    if (hit || tooClose) continue;
    spots.push({ x, z, r, start: Math.random() * 0.5 });   // some fill up later than others
  }
  // ...and always one or two near the start, so you meet them straight away
  spots.push({ x: 3 + Math.random() * 3, z: -10 - Math.random() * 6, r: 2.2, start: 0 });
  spots.push({ x: -2 - Math.random() * 3, z: 32 + Math.random() * 8, r: 1.8, start: 0.15 });
  return spots;
}
const rain = new RainSystem(scene, {
  isMobile: GFX_LOW,
  roofs: echoSurfaces.roofs || [],         // rain stops on the garage and race control roofs
  spots: {
    puddles: sepang ? sepang.puddles : pickPuddleSpots(Q(12, 18)),
    // Mud: low spots in the grass patch
    mud: sepang ? sepang.mud : Array.from({ length: 6 }, (_, i) => ({
      x: -21 + Math.random() * 13, z: 19 + (i / 6) * 22 + Math.random() * 3,
      r: 1.1 + Math.random() * 1.2, start: i === 0 ? 0 : Math.random() * 0.5,
    })),
  },
});

// ---------------------------------------------------------------------
// MATERIALS for the car
// ---------------------------------------------------------------------
const MAT = {
  paint: new THREE.MeshPhysicalMaterial({  // British racing green with a glossy clear coat
    color: 0x0f4d2c, metalness: 0.3, roughness: 0.35, clearcoat: 1.0, clearcoatRoughness: 0.08,
  }),
  aluminium: new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 1.0, roughness: 0.3 }),
  black: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.6 }),
  interior: new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.9 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1.0, roughness: 0.1 }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.85 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }),
  spoke: new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.7, roughness: 0.35 }),
  // brake disc: bare iron, glowing red-orange when very hot (see updateWheels)
  disc: new THREE.MeshStandardMaterial({ color: 0x6d6e70, metalness: 0.75, roughness: 0.45, emissive: 0xff3a00, emissiveIntensity: 0 }),
  caliper: new THREE.MeshStandardMaterial({ color: 0xb3221c, metalness: 0.3, roughness: 0.45 }),
  arm: new THREE.MeshStandardMaterial({ color: 0x2b2b2e, metalness: 0.6, roughness: 0.4 }),
  damper: new THREE.MeshStandardMaterial({ color: 0xd8262e, metalness: 0.3, roughness: 0.4 }),
  lens: new THREE.MeshStandardMaterial({ color: 0xfff8e0, emissive: 0x332a10, roughness: 0.1 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.05, transmission: 0.9, transparent: true, opacity: 0.35,
  }),
};
// Fenders are open shapes, so draw both sides
const fenderMat = MAT.paint.clone();
fenderMat.side = THREE.DoubleSide;

// ---------------------------------------------------------------------
// TEST CAR: a simple Caterham-style car built from basic shapes
// The front of the car points along +z, and +x is the car's left side.
// ---------------------------------------------------------------------
// WHICH CAR: the Caterham or the TT-88 (f1.js). It's settled when the game
// starts (picking another car restarts the game), so every part of the
// game (wheels, brakes, suspension, tyres, damage, cameras) is built for it.
const CAR_KIND = (() => { try { const c = JSON.parse(localStorage.getItem('tracktester-car') || 'null'); return c && ['f1', 'f05', 'f20', 'f94', 'f92', 'f72', 'f76', 'f78', 'f91', 'f04', 'e20', 'p70', 'p91', 'r90', 'r99', 'r91', 'r85'].includes(c.kind) ? c.kind : 'caterham'; } catch (e) { return 'caterham'; } })();
const IS_MOD = CAR_KIND === 'f04' || CAR_KIND === 'e20';   // (the TTF-04 and TTF-12: modern cars measured off references, laid out as the TT-05)
const IS_F05 = CAR_KIND === 'f05';        // (the TT-05: the 2005-style V10 car)
const IS_F20 = CAR_KIND === 'f20';        // (the TTF-20: the 2020-style hybrid car)
const IS_F78 = CAR_KIND === 'f78';        // (the TTF-78: the fan car)
const IS_F76 = CAR_KIND === 'f76' || IS_F78;   // (laid out like the TTF-76: the 1970s flat-12s, five gears through a lever)        // (the TTF-76: the 1976 flat-12, five gears through a lever)
const IS_F72 = CAR_KIND === 'f72';        // (the TTF-72: the 1972 wedge, a V8 and five gears through a lever)
const IS_F91 = CAR_KIND === 'f91';        // (the TTF-91: laid out as the TTF-92, but six gears through a lever)
const IS_F94 = CAR_KIND === 'f94' || CAR_KIND === 'f92' || IS_F91;   // (the TT-94, the 1994-style V12 car; and the TTF-92, laid out the same: driver forward, paddles)
const IS_P70 = CAR_KIND === 'p70';        // (the TTP-70: the 1970 flat-12 prototype; closed, the driver on the right)
const IS_P91 = CAR_KIND === 'p91';        // (the TTP-91: the 1991 four-rotor Group C car; closed, the driver on the right)
const IS_R90 = CAR_KIND === 'r90';        // (the TTJ-89: the 1990 mid-engined road coupe; closed, right-hand drive (its model mirrored), pop-up lights)
const IS_R99 = CAR_KIND === 'r99';        // (the TTJ-00: the 1999 roadster; right-hand drive (its model mirrored), top down)
const IS_R91 = CAR_KIND === 'r91';        // (the TTJ-90: the 1990 mid-engined V6 coupe; closed, right-hand drive, pop-up lights, the game's own cabin)
const IS_R85 = CAR_KIND === 'r85';        // (the TTJ-85: the 1985 hatchback, twin-cam four, rear drive; pop-up lights, the game's own cabin, a cup of water on the dash)
const IS_ROAD = IS_R90 || IS_R99 || IS_R91 || IS_R85;         // (the road cars made from full models: their own cabins, wheels, levers)
const CLOSED_RHD = IS_P70 || IS_P91 || IS_ROAD;
const IS_F1 = CAR_KIND === 'f1' || IS_MOD || IS_F72 || IS_F76 || IS_F05 || IS_F20 || IS_F94 || IS_P70 || IS_P91 || IS_ROAD;    // (the race cars built like the single-seaters: wings, slicks, the cockpit, the lot)
const PADDLES = IS_F05 || IS_MOD || IS_F20 || (IS_F94 && !IS_F91);
// what this car has: the single-seaters have neither headlights nor a horn
// (their buttons and keys aren't there); the long-distance cars and the road car have both
const HAS_LIGHTS = !IS_F1 || CAR_KIND === 'p70' || CAR_KIND === 'p91' || IS_ROAD;
const HAS_HORN = HAS_LIGHTS;          // (these change gear on paddles behind the wheel)
// THE WASHING MACHINE (the code WASHED): the TT-88 underneath, with the
// 2003-style V10, and nothing of it to see but a big front-loader; no
// driver showing; no engine to hear, just its little tune
const WASHER = IS_F1 && (() => { try { return !!JSON.parse(localStorage.getItem('tracktester-car') || 'null')?.washer; } catch (e) { return false; } })();
const WHEEL_RADIUS = IS_F1 ? 0.33 : 0.288;   // 195/50 R15 on the Caterham; big slicks on the TT-88 (same as the physics)
const WHEEL_WIDTH = IS_F1 ? 0.36 : 0.2;      // (the TT-88's fronts are narrower and its rears wider: see WHEEL_WIDTHS)
// (each single-seater's own wheels: f1.js WHEEL_LAYOUT)
const LAYOUT = IS_F1 ? WHEEL_LAYOUT[CAR_KIND] : null;
const WHEEL_WIDTHS = LAYOUT ? [LAYOUT[0][2] / 0.36, LAYOUT[1][2] / 0.36, LAYOUT[2][2] / 0.36, LAYOUT[3][2] / 0.36] : [1, 1, 1, 1];
const TRACK_HALF = LAYOUT ? LAYOUT[0][0] : 0.68;   // half the distance between left and right wheels
const FRONT_AXLE = LAYOUT ? LAYOUT[0][1] : 1.1;
const REAR_AXLE = LAYOUT ? LAYOUT[2][1] : -1.1;
// (each wheel's own size: a car can have smaller fronts (the 1970s: 20-inch fronts, 26-inch
// rears); per physics tyre FL, FR, RL, RR; the rears are WHEEL_RADIUS)
const FRONT_RADIUS = LAYOUT?.[0][3] ?? WHEEL_RADIUS;
const WR = [FRONT_RADIUS, FRONT_RADIUS, WHEEL_RADIUS, WHEEL_RADIUS];

function part(geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Draws many rods between pairs of points as ONE instanced object.
// Each rod is [startPoint, endPoint, thickness].
// Joins several shapes into one (keeping each as its own group, so a tyre
// can have different materials for its tread and sidewalls)
function mergeGeos(geos, groups = false) {
  const out = new THREE.BufferGeometry();
  const pos = [], nor = [], uv = [], idx = [];
  let base = 0, start = 0;
  geos.forEach((g, gi) => {
    const gg = g.index ? g : g;
    const p = gg.attributes.position, n = gg.attributes.normal, u = gg.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
    const ix = gg.index ? Array.from(gg.index.array) : [...Array(p.count).keys()];
    for (const v of ix) idx.push(v + base);
    if (groups) out.addGroup(start, ix.length, gi);
    start += ix.length;
    base += p.count;
  });
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

// An open-spoked alloy rim (axle along x, the outer face towards +x):
// the barrel the tyre sits on, a lip round the outside, six pairs of thin
// split spokes dished out to the hub, and four wheel nuts round a centre cap
function buildRimGeometry(r, width) {
  const parts = [];
  // barrel and lips
  parts.push(new THREE.CylinderGeometry(r * 1.005, r * 1.005, width * 0.92, 32, 1, true).rotateZ(Math.PI / 2));
  parts.push(new THREE.TorusGeometry(r * 1.005, 0.008, 6, 32).rotateY(Math.PI / 2).translate(width * 0.5 + 0.002, 0, 0));
  parts.push(new THREE.TorusGeometry(r * 1.005, 0.006, 6, 32).rotateY(Math.PI / 2).translate(-width * 0.5 - 0.002, 0, 0));
  // spokes: from the hub (dished out towards the face) to the barrel
  const hubR = 0.045, faceX = width * 0.36, innerX = width * 0.26;
  for (let k = 0; k < 6; k++) {
    for (const split of [-0.13, 0.13]) {
      const a = (k / 6) * Math.PI * 2;
      const a0 = a + split * 0.35, a1 = a + split;            // the pair splits apart towards the rim
      const p0 = new THREE.Vector3(faceX + 0.01, Math.cos(a0) * hubR, Math.sin(a0) * hubR);
      const p1 = new THREE.Vector3(innerX + 0.02, Math.cos(a1) * r * 0.93, Math.sin(a1) * r * 0.93);
      const len = p0.distanceTo(p1);
      const spoke = new THREE.BoxGeometry(0.016, len, 0.014);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
      spoke.applyQuaternion(q);
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      spoke.translate(mid.x, mid.y, mid.z);
      parts.push(spoke);
    }
  }
  // hub, centre cap and wheel nuts
  parts.push(new THREE.CylinderGeometry(hubR + 0.008, hubR + 0.012, 0.03, 20).rotateZ(Math.PI / 2).translate(faceX, 0, 0));
  parts.push(new THREE.CylinderGeometry(0.02, 0.022, 0.016, 16).rotateZ(Math.PI / 2).translate(faceX + 0.022, 0, 0));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    parts.push(new THREE.CylinderGeometry(0.0065, 0.0065, 0.018, 6).rotateZ(Math.PI / 2).translate(faceX + 0.018, Math.cos(a) * 0.032, Math.sin(a) * 0.032));
  }
  return mergeGeos(parts);
}

function rodSet(rods, material) {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 8);   // scaled per rod
  const mesh = new THREE.InstancedMesh(geo, material, rods.length);
  mesh.castShadow = true;
  const up = new THREE.Vector3(0, 1, 0);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const m = new THREE.Matrix4();
  rods.forEach(([p1, p2, radius], i) => {
    a.fromArray(p1);
    b.fromArray(p2);
    dir.subVectors(b, a);
    const length = dir.length();
    mid.addVectors(a, b).multiplyScalar(0.5);
    q.setFromUnitVectors(up, dir.normalize());
    scale.set(radius, length, radius);
    m.compose(mid, q, scale);
    mesh.setMatrixAt(i, m);
  });
  return mesh;
}

// Smooth shading across a shape's seams: points in the same spot share one
// averaged normal (so rounded edges look round, not faceted)
function smoothNormals(g) {
  g.computeVertexNormals();
  const pos = g.attributes.position, nor = g.attributes.normal;
  if (!pos || !nor || !pos.array || !nor.array) return;
  const P = pos.array, N = nor.array;
  // (which points sit on top of each other: worked out once per mesh, as
  // denting moves them together, and it was the slowest part of a crash)
  let groups = g.userData.weld;
  if (!groups) {
    const byKey = new Map();
    for (let i = 0; i < pos.count; i++) {
      const key = `${Math.round(P[i * 3] * 2e3)},${Math.round(P[i * 3 + 1] * 2e3)},${Math.round(P[i * 3 + 2] * 2e3)}`;
      let list = byKey.get(key);
      if (!list) byKey.set(key, list = []);
      list.push(i);
    }
    groups = g.userData.weld = [...byKey.values()].filter((l) => l.length > 1);
  }
  // (each point shaded with only those of its fellows facing its own way: a sheet's inside and
  // outside sit on the same points, facing opposite ways, and averaged together they cancel to
  // nothing: the panel went black after a crash)
  for (const list of groups) {
    const n = list.length, own = list.map((i) => [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]);
    for (let a = 0; a < n; a++) {
      let x = 0, y = 0, z = 0; const [ax, ay, az] = own[a];
      for (let b = 0; b < n; b++) { const [bx, by, bz] = own[b]; if (ax * bx + ay * by + az * bz > 0.2) { x += bx; y += by; z += bz; } }
      const l = Math.hypot(x, y, z); const i = list[a];
      if (l > 1e-6) { N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l; }
    }
  }
  nor.needsUpdate = true;
}

// A body panel that can be dented: a box made of a fine grid of points
// (more rows near the edges), with rounded edges and corners of radius r
function softBox(w, h, d, r, segs) {
  const sg = segs || [Math.max(2, Math.round(w / 0.07)), Math.max(1, Math.round(h / 0.07)), Math.max(1, Math.round(d / 0.07))];
  const g = new THREE.BoxGeometry(w, h, d, ...sg);
  const pos = g.attributes.position;
  if (!pos || !pos.array) return g;
  const half = [w / 2, h / 2, d / 2];
  r = Math.min(r, half[0] - 0.001, half[1] - 0.001, half[2] - 0.001);
  const v = [0, 0, 0], c = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    for (let k = 0; k < 3; k++) {
      const t = pos.array[i * 3 + k] / half[k];
      v[k] = half[k] * Math.sin(t * Math.PI / 2);          // rows bunch up near the edges
      c[k] = Math.max(-(half[k] - r), Math.min(half[k] - r, v[k]));
    }
    const dx = v[0] - c[0], dy = v[1] - c[1], dz = v[2] - c[2], l = Math.hypot(dx, dy, dz);
    if (l > 1e-9) { v[0] = c[0] + dx / l * r; v[1] = c[1] + dy / l * r; v[2] = c[2] + dz / l * r; }
    pos.array[i * 3] = v[0]; pos.array[i * 3 + 1] = v[1]; pos.array[i * 3 + 2] = v[2];
  }
  smoothNormals(g);
  return g;
}

// THE WASHING MACHINE's body: a big front-loader over the car (all of the
// car hidden under it: wheels, driver and all). White, slightly rounded
// box; on the front, a round chrome-ringed door with a dark glass
// porthole and the drum's paddles behind it; a control panel along the
// top with a big dial, a little display and buttons; a detergent drawer
function buildWasher(car) {
  for (const c of car.children) c.visible = false;
  // (and anything later made visible inside it stays hidden: the machine's a separate group, the rest stays off)
  const g = new THREE.Group(); g.name = 'washer';
  const W = 2.1, H = 2.0, D = 2.3, y0 = 0.08;
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f3f1, roughness: 0.35, metalness: 0.05 });
  const grey = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.4, metalness: 0.3 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe0e3e8, roughness: 0.15, metalness: 0.95 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x1a2430, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.82, clearcoat: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.5 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x5fb8ff, emissive: 0x2a7fd0, emissiveIntensity: 0.8, roughness: 0.3 });
  const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  // the cabinet, its corners rounded
  const r = 0.12, sh = new THREE.Shape();
  sh.moveTo(-W / 2 + r, 0); sh.lineTo(W / 2 - r, 0); sh.quadraticCurveTo(W / 2, 0, W / 2, r); sh.lineTo(W / 2, H - r); sh.quadraticCurveTo(W / 2, H, W / 2 - r, H);
  sh.lineTo(-W / 2 + r, H); sh.quadraticCurveTo(-W / 2, H, -W / 2, H - r); sh.lineTo(-W / 2, r); sh.quadraticCurveTo(-W / 2, 0, -W / 2 + r, 0);
  const cab = new THREE.ExtrudeGeometry(sh, { depth: D - 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 3, curveSegments: 6 });
  cab.translate(0, y0, -D / 2 + 0.05);
  mesh(cab, white, 0, 0, 0);
  const front = D / 2 + 0.06;
  // the control panel along the top: a grey strip, the dial, the display, the buttons
  mesh(new THREE.BoxGeometry(W - 0.16, 0.34, 0.03), grey, 0, y0 + H - 0.26, front);
  const dial = mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.07, 28).rotateX(Math.PI / 2), chrome, 0.35, y0 + H - 0.26, front + 0.04);
  mesh(new THREE.BoxGeometry(0.03, 0.09, 0.02), dark, 0.35, y0 + H - 0.2, front + 0.08);
  mesh(new THREE.BoxGeometry(0.34, 0.13, 0.015), dark, -0.12, y0 + H - 0.26, front + 0.02);
  mesh(new THREE.BoxGeometry(0.22, 0.06, 0.01), blue, -0.12, y0 + H - 0.26, front + 0.03);
  for (let k = 0; k < 4; k++) mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 14).rotateX(Math.PI / 2), grey, 0.62 + k * 0.1, y0 + H - 0.26, front + 0.03);
  // the detergent drawer, top left
  mesh(new THREE.BoxGeometry(0.5, 0.2, 0.04), white, -0.65, y0 + H - 0.26, front + 0.02);
  mesh(new THREE.BoxGeometry(0.2, 0.03, 0.02), grey, -0.65, y0 + H - 0.31, front + 0.05);
  // the door: a chrome ring round a dark glass porthole, the drum and its paddles behind
  const doorY = y0 + H * 0.45;
  // (the door on its hinge, at its left edge, so it swings open)
  const door = new THREE.Group(); door.position.set(-0.69, doorY, front + 0.03); g.add(door);
  const dm = (geo, mat, x) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, 0, 0); m.castShadow = true; door.add(m); return m; };
  dm(new THREE.TorusGeometry(0.62, 0.07, 14, 48), chrome, 0.69);
  dm(new THREE.CylinderGeometry(0.6, 0.6, 0.02, 48).rotateX(Math.PI / 2), glass, 0.69);
  dm(new THREE.BoxGeometry(0.06, 0.26, 0.06).translate(0, 0, 0.05), grey, 1.31);
  // (the round opening behind it, dark inside the rim)
  mesh(new THREE.TorusGeometry(0.6, 0.04, 10, 40), dark, 0, doorY, front + 0.005);
  const drum = new THREE.Group(); drum.position.set(0, doorY, front - 0.15); g.add(drum);
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.3, metalness: 0.9, side: THREE.DoubleSide });
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.25, 32, 1, true).rotateX(Math.PI / 2), steel); drum.add(can);
  for (let k = 0; k < 3; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.22), steel); p.position.set(Math.sin(k * 2.094) * 0.5, Math.cos(k * 2.094) * 0.5, 0); p.rotation.z = -k * 2.094; drum.add(p); }
  // (some laundry in it)
  const cloth = new THREE.MeshStandardMaterial({ color: 0x4a76c8, roughness: 0.9 });
  for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.14 + k * 0.02, 10, 8), k % 2 ? cloth : new THREE.MeshStandardMaterial({ color: [0xe04848, 0xf2f2f2][k % 2 ? 0 : 1], roughness: 0.9 })); b.position.set(Math.sin(k * 1.7) * 0.32, -0.3 + Math.cos(k * 1.3) * 0.12, 0); drum.add(b); }
  // the feet
  for (const [x, z] of [[-W / 2 + 0.18, D / 2 - 0.2], [W / 2 - 0.18, D / 2 - 0.2], [-W / 2 + 0.18, -D / 2 + 0.2], [W / 2 - 0.18, -D / 2 + 0.2]]) mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 10), dark, x, 0.04, z);
  car.add(g);
  return { group: g, drum, door, doorAt: new THREE.Vector3(0, doorY, front) };
}
// the trophy: a gold cup with two handles on a black base
function buildTrophy() {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xf2c12e, metalness: 1, roughness: 0.22 });
  const base = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.4 });
  const pts = [[0, 0], [0.07, 0], [0.07, 0.02], [0.025, 0.05], [0.02, 0.16], [0.05, 0.19], [0.1, 0.24], [0.115, 0.32], [0.11, 0.36], [0.1, 0.36], [0.095, 0.32], [0, 0.3]].map(([x, y]) => new THREE.Vector2(x, y));
  const cup = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), gold); cup.position.y = 0.06; g.add(cup);
  for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.009, 8, 16, Math.PI * 1.2), gold); h.position.set(sx * 0.12, 0.34, 0); h.rotation.z = sx > 0 ? -1.2 : Math.PI + 1.2 - Math.PI * 1.2 + Math.PI; g.add(h); }
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.06, 0.13).translate(0, 0.03, 0), base));
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function buildCar() {
  const car = new THREE.Group();

  let crush, headLens, beam, beam2, tailLens;
  let cycleWings = [];
  if (IS_F1) {
    // THE TT-88's body (f1.js): every painted panel can be dented
    const panels = [];
    const body = bodyForKind(CAR_KIND)(car, (m) => panels.push(m));
    // (a car with a crush frame: everything on its body goes where the frame
    // takes it, every winglet, gill, vane and sponsor's badge, not only the
    // painted skin, so nothing's left floating where it was; except what
    // comes off whole: the wings, the mirrors, and the driver and engine inside)
    if (CAR_KIND === 'f05') {
      const keep = new Set(panels), whole = new Set();
      for (const g of [...Object.values(body.wings || {}), body.driver, body.engine, ...Object.values(body.mirrors || {}).map((mm) => mm.pod)]) g?.traverse?.((o) => whole.add(o));
      car.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !keep.has(o) && !whole.has(o)) panels.push(o); });
    }
    crush = { panels, grille: new THREE.Object3D(), lamps: [...(body.lamps || [])], tail: [] };
    // (a single-seater has no headlights; the long-distance cars do, in their noses)
    headLens = body.lampMat || new THREE.MeshStandardMaterial({ color: 0x000000 });
    beam = new THREE.SpotLight(0xfff1d6, 0, 60, 0.5, 0.5, 1.3);
    beam.visible = !!body.lampMat;
    if (body.lampAt) { beam.position.set(...body.lampAt); beam.target.position.set(0, 0, 14); }
    // (two beams, one from each side's lamps)
    beam2 = beam.clone(); beam2.target = new THREE.Object3D(); beam2.visible = false;
    { const lx = body.lampX ?? 0.7; beam.position.x = lx; beam2.position.x = -lx; beam.target.position.x = lx; beam2.target.position.copy(beam.target.position).setX(-lx); }
    car.add(beam, beam.target, beam2, beam2.target);
    tailLens = body.rainMat;                                                 // the rain light does the braking and lights glow
    car.userData.f1 = body;
    if (body.helmet?.length && !body.noHelmet) fitHelmet(body.helmet);   // (a bare-headed driver keeps his own head)
  } else {
    // --- Main body tub: a solid lower half, then an open-topped cockpit with
    // a footwell running forward under the scuttle (the seats, pedals and
    // driver's legs are in cockpit.js). Rounded edges all round. ---
    // (every panel is made of a fine grid of points, so a crash can dent it
    // where it hit: see dentBody)
    const panels = [];
    const panel = (geo, mat, x, y, z) => { const m = part(geo, mat, x, y, z); car.add(m); panels.push(m); return m; };
    panel(softBox(0.9, 0.32, 1.9, 0.05), MAT.paint, 0, 0.31, -0.35);                       // lower tub (floor at 0.47)
    for (const side of [-1, 1]) {
      panel(softBox(0.04, 0.22, 1.9, 0.018), MAT.paint, side * 0.43, 0.56, -0.35);         // cockpit sides
    }
    panel(softBox(0.9, 0.22, 0.04, 0.018), MAT.paint, 0, 0.56, -1.28);                     // back of the cockpit
    panel(softBox(0.9, 0.04, 0.62, 0.018), MAT.paint, 0, 0.65, -0.98);                     // rear deck behind the seats
    panel(softBox(0.9, 0.04, 0.44, 0.018), MAT.paint, 0, 0.65, 0.39);                      // scuttle over the footwell
    panel(softBox(0.9, 0.22, 0.04, 0.018), MAT.paint, 0, 0.56, 0.58);                      // front bulkhead

    // --- Long nose (aluminium, like a classic Seven) ---
    const nose = part(softBox(0.62, 0.34, 0.9, 0.06, [12, 7, 16]), MAT.aluminium, 0, 0.38, 1.05);
    panels.push(nose);
    car.add(nose);
    // Grille at the very front
    const grille = part(new THREE.BoxGeometry(0.5, 0.26, 0.02), MAT.black, 0, 0.38, 1.505);
    car.add(grille);
    crush = { panels, grille, lamps: [], tail: [] };   // parts that get dented or pushed in by crashes

    // --- Bonnet top between cockpit and nose ---
    panel(softBox(0.66, 0.04, 0.16, 0.015), MAT.aluminium, 0, 0.58, 0.66);

    // (the seats, floor, pedals, steering wheel, levers, mirrors and the
    // driver are in cockpit.js)

    // --- Windscreen ---
    const screen = part(new THREE.PlaneGeometry(0.82, 0.26), MAT.glass, 0, 0.78, 0.22);
    screen.rotation.x = -0.25;
    screen.castShadow = false;
    car.add(screen);
    // ...in a thin frame: a bar along the top and a post up each side (the
    // rear-view mirror hangs from the middle of the top bar: cockpit.js)
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, metalness: 0.4, roughness: 0.5 });
    const rodBetween = (a, b, r) => {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
      const m = part(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 10), frameMat, (A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
      car.add(m);
    };
    const TOP = [0.906, 0.188], BOTTOM = [0.654, 0.252];            // the glass's top and bottom edge (height, along)
    rodBetween([-0.42, TOP[0], TOP[1]], [0.42, TOP[0], TOP[1]], 0.012);
    for (const side of [-1, 1]) rodBetween([side * 0.42, BOTTOM[0], BOTTOM[1]], [side * 0.42, TOP[0], TOP[1]], 0.012);

    // --- Roll bar behind the seats ---
    const barSide = new THREE.CylinderGeometry(0.025, 0.025, 0.42, 10);
    car.add(part(barSide, MAT.chrome, -0.33, 0.86, -0.75));
    car.add(part(barSide, MAT.chrome, 0.33, 0.86, -0.75));
    const barTop = part(new THREE.CylinderGeometry(0.025, 0.025, 0.66, 10), MAT.chrome, 0, 1.07, -0.75);
    barTop.rotation.z = Math.PI / 2;
    car.add(barTop);

    // --- Fuel filler cap: on the rear deck, on the car's left (the fuel
    // gauge's arrow points this way) ---
    const filler = part(new THREE.CylinderGeometry(0.055, 0.06, 0.03, 18), MAT.chrome, 0.3, 0.665, -1.12);
    car.add(filler);
    car.add(part(new THREE.BoxGeometry(0.07, 0.012, 0.016), MAT.chrome, 0.3, 0.684, -1.12));   // its flip handle

    // --- Rear wings (fenders over the back wheels) ---
    for (const side of [-1, 1]) {
      panel(softBox(0.3, 0.06, 0.8, 0.025, [5, 1, 12]), MAT.paint, side * 0.62, 0.64, -1.1);
      panel(softBox(0.3, 0.25, 0.06, 0.02, [5, 4, 1]), MAT.paint, side * 0.62, 0.52, -1.48);
    }

    // --- Front cycle wings (curved fenders over the front wheels) ---
    const cycleWing = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 20, 1, true, 0.25, 2.3);
    cycleWing.rotateZ(Math.PI / 2);
    // (they're bolted to the front uprights: they steer, rise and fall with the
    // wheels, bend with a crash-bent corner and go with a torn-off wheel)
    cycleWings = [TRACK_HALF, -TRACK_HALF].map((x) => { const m = part(cycleWing, fenderMat, x, WHEEL_RADIUS, FRONT_AXLE); car.add(m); m.castShadow = true; return m; });

    // --- Headlights: round lamps, each a chrome bowl at the back, a domed
    // glass front over a silver reflector, and a chrome rim where they meet ---
    headLens = MAT.lens.clone();           // its own, so it can glow when switched on
    headLens.metalness = 0.35;                   // the reflector shows through the glass
    headLens.roughness = 0.08;
    const lampChrome = new THREE.MeshStandardMaterial({ color: 0xe8eaec, metalness: 0.9, roughness: 0.25 });   // satin, not a mirror
    const bowlGeo = new THREE.SphereGeometry(0.09, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    bowlGeo.rotateX(-Math.PI / 2);               // the half that faces backwards
    const domeGeo = new THREE.SphereGeometry(0.086, 22, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    domeGeo.rotateX(Math.PI / 2);                // the half that faces forwards
    const lampRimGeo = new THREE.TorusGeometry(0.09, 0.009, 8, 28);
    for (const side of [-1, 1]) {
      const lamp = new THREE.Group();
      lamp.position.set(side * 0.42, 0.64, 1.22);
      const bowl = part(bowlGeo, lampChrome, 0, 0, 0);
      bowl.scale.z = 0.9;
      const dome = part(domeGeo, headLens, 0, 0, 0.004); dome.userData.lens = true; lamp.userData.side = side;
      dome.scale.z = 0.45;                       // a shallow dome of glass
      dome.castShadow = false;
      const lampRim = part(lampRimGeo, lampChrome, 0, 0, 0.004);
      lamp.add(bowl, dome, lampRim);
      car.add(lamp);
      crush.lamps.push(lamp);
    }
    // The beam: one light between the two lamps (one is much cheaper than
    // two, and looks the same from the driver's seat). It's always there,
    // just at zero when off, so switching on doesn't stall the game.
    beam = new THREE.SpotLight(0xfff1d6, 0, 60, 0.5, 0.5, 1.3);
    beam.position.set(0.5, 0.64, 1.32);
    beam.target.position.set(0.5, 0, 14);
    beam2 = beam.clone(); beam2.target = new THREE.Object3D(); beam2.visible = false; beam2.position.x = -0.5; beam2.target.position.set(-0.5, 0, 14);   // (one beam from each lamp)
    car.add(beam, beam.target, beam2, beam2.target);

    // --- Tail lights on the back of the rear wings: dim red with the lights
    // on, bright when braking ---
    tailLens = new THREE.MeshStandardMaterial({ color: 0x8a1010, emissive: 0xff1a10, emissiveIntensity: 0, roughness: 0.3 });
    const tailGeo = new THREE.CircleGeometry(0.045, 14);
    for (const side of [-1, 1]) {
      const tail = part(tailGeo, tailLens, side * 0.62, 0.55, -1.512);
      tail.rotation.y = Math.PI;                  // facing backwards
      tail.castShadow = false;
      car.add(tail);
      crush.tail.push(tail);
    }

    // --- Side exhaust ---
    const exhaust = part(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 12), MAT.chrome, 0.5, 0.3, -0.45);
    exhaust.rotation.x = Math.PI / 2;
    car.add(exhaust);
  }

  // --- Suspension: double wishbones, uprights, dampers, tie rods, driveshafts ---
  // Every rod links a point on the body to a point on the wheel's upright,
  // so the wheels are properly attached instead of floating.
  // Each end of a rod is either bolted to the body (it stays put) or moves
  // with a wheel: m = 1 rides fully with the upright, m = 0.6 sits 60% of
  // the way out along a wishbone, and t = true also swings round with the
  // steering. So when a wheel rises over a bump, the wishbones pivot up
  // with it, the damper squeezes, and the tie rod follows the steering.
  const arms = [];
  const dampers = [];
  // a rod: [inner point, outer point, radius, which wheel (0 FL 1 FR 2 RL 3 RR), m of each end, steer]
  const rod = (list, p1, p2, radius, w, m1, m2, steers = false) => list.push({ p1, p2, radius, w, m1, m2, steers });
  for (const s of [-1, 1]) {
    const F = FRONT_AXLE;
    const R = REAR_AXLE;
    const fw = s > 0 ? 0 : 1, rw = s > 0 ? 2 : 3;   // (+x is the car's left)
    if (IS_F1) {
      // THE TT-88: long thin wishbones from the narrow tub out to the wheels,
      // pushrods up to the rockers on the tub, track rods, driveshafts
      const ux = s * (TRACK_HALF - 0.13), rx = s * (TRACK_HALF - 0.15);
      // (the TT-05's raised nose: the wishbones start high on its sides and angle down to the wheel)
      const HN = IS_F05 || IS_MOD || IS_F20, nx = HN ? 0.15 : 0.2, ly = HN ? 0.34 : 0.14, uy = HN ? 0.52 : 0.32;
      rod(arms, [s * nx, ly, F + 0.22], [ux, 0.2, F], 0.012, fw, 0, 1);
      rod(arms, [s * (nx + 0.02), ly - 0.01, F - 0.27], [ux, 0.2, F], 0.012, fw, 0, 1);
      rod(arms, [s * nx, uy, F + 0.2], [ux, 0.4, F], 0.011, fw, 0, 1);
      rod(arms, [s * (nx + 0.02), uy - 0.02, F - 0.24], [ux, 0.4, F], 0.011, fw, 0, 1);
      rod(arms, [ux, 0.2, F], [ux, 0.4, F], 0.02, fw, 1, 1);                          // upright
      rod(arms, [s * nx, HN ? 0.4 : 0.26, F - 0.1], [ux, 0.28, F - 0.1], 0.009, fw, 0, 1, true);  // track rod
      rod(dampers, [ux * 0.92, 0.21, F + 0.01], [s * (HN ? 0.1 : 0.2), HN ? 0.6 : 0.46, F - 0.05], 0.011, fw, 0.9, 0);   // pushrod
      rod(arms, [s * 0.2, 0.12, R + 0.32], [rx, 0.18, R], 0.012, rw, 0, 1);
      rod(arms, [s * 0.3, 0.12, R - 0.3], [rx, 0.18, R], 0.012, rw, 0, 1);
      rod(arms, [s * 0.2, 0.3, R + 0.28], [rx, 0.4, R], 0.011, rw, 0, 1);
      rod(arms, [s * 0.3, 0.3, R - 0.26], [rx, 0.4, R], 0.011, rw, 0, 1);
      rod(arms, [rx, 0.18, R], [rx, 0.4, R], 0.02, rw, 1, 1);
      rod(arms, [s * 0.14, 0.28, R - 0.45], [rx, 0.29, R], 0.022, rw, 0, 1);            // driveshaft
      rod(dampers, [rx * 0.9, 0.19, R + 0.02], [s * 0.18, 0.44, R + 0.12], 0.011, rw, 0.9, 0);   // pushrod
      continue;
    }

    // Front lower wishbone (two legs meeting at the upright)
    rod(arms, [s * 0.30, 0.22, F + 0.18], [s * 0.56, 0.24, F], 0.014, fw, 0, 1);
    rod(arms, [s * 0.30, 0.22, F - 0.18], [s * 0.56, 0.24, F], 0.014, fw, 0, 1);
    // Front upper wishbone
    rod(arms, [s * 0.30, 0.47, F + 0.14], [s * 0.54, 0.42, F], 0.012, fw, 0, 1);
    rod(arms, [s * 0.30, 0.47, F - 0.14], [s * 0.54, 0.42, F], 0.012, fw, 0, 1);
    // Front upright (joins the wishbone ends, carries the wheel)
    rod(arms, [s * 0.56, 0.24, F], [s * 0.54, 0.42, F], 0.022, fw, 1, 1);
    // Steering tie rod (its outer end swings round with the steering)
    rod(arms, [s * 0.30, 0.30, F - 0.12], [s * 0.55, 0.31, F - 0.10], 0.010, fw, 0, 1, true);
    // Front coil-over damper (lower wishbone up to the chassis)
    rod(dampers, [s * 0.48, 0.24, F + 0.02], [s * 0.31, 0.53, F + 0.08], 0.03, fw, 0.7, 0);

    // Rear lower wishbone
    rod(arms, [s * 0.44, 0.20, R + 0.20], [s * 0.56, 0.22, R], 0.014, rw, 0, 1);
    rod(arms, [s * 0.44, 0.20, R - 0.20], [s * 0.56, 0.22, R], 0.014, rw, 0, 1);
    // Rear upper wishbone
    rod(arms, [s * 0.44, 0.45, R + 0.15], [s * 0.55, 0.42, R], 0.012, rw, 0, 1);
    rod(arms, [s * 0.44, 0.45, R - 0.15], [s * 0.55, 0.42, R], 0.012, rw, 0, 1);
    // Rear upright
    rod(arms, [s * 0.56, 0.22, R], [s * 0.55, 0.42, R], 0.022, rw, 1, 1);
    // Driveshaft from the differential to the wheel
    rod(arms, [s * 0.40, 0.30, R], [s * 0.57, 0.30, R], 0.028, rw, 0, 1);
    // Rear coil-over damper
    rod(dampers, [s * 0.52, 0.23, R + 0.06], [s * 0.45, 0.58, R + 0.12], 0.03, rw, 0.85, 0);
  }
  const armMesh = rodSet(arms.map((r) => [r.p1, r.p2, r.radius]), MAT.arm);
  const damperMesh = rodSet(dampers.map((r) => [r.p1, r.p2, r.radius]), MAT.damper);
  for (const mesh of [armMesh, damperMesh]) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  car.add(armMesh, damperMesh);
  if (IS_ROAD) { armMesh.visible = false; damperMesh.visible = false; }   // (a road car's own body hides its suspension: no single-seater wishbones hanging under it)
  const linkage = { arms, dampers, armMesh, damperMesh };

  // --- Wheels: drawn with INSTANCING ---
  // One tyre, rim, disc and caliper model, each drawn four times in a
  // single step. The tyre is a ring (tread and two sidewalls) round an
  // open-spoked alloy rim, so you can see the brake disc and caliper
  // behind the spokes.
  const RIM_R = WHEEL_RADIUS * (IS_F1 ? 0.6 : 0.66);   // 15-inch rim on the Caterham; 13-inch in a tall slick on the TT-88
  // (a real tyre's shape: rounded shoulders, bulging sidewalls)
  const tyreGeo = tyreGeometry(WHEEL_RADIUS, WHEEL_WIDTH, RIM_R * 0.99);
  // (the TT-05's grooves: painted by the tyre compounds, see tyres.js and the TyreLooks below)
  // (each TTF on wheels in the style of its own year's: see RIM_STYLES in f1.js)
  const rimStyle = RIM_STYLES[CAR_KIND];
  const rimGeo = IS_F1 ? buildF1RimGeometry(RIM_R, WHEEL_WIDTH, rimStyle) : buildRimGeometry(RIM_R, WHEEL_WIDTH);
  if (rimStyle) MAT.rim.color.setHex(rimStyle.color);
  if (rimGeo.attributes.color) MAT.rim.vertexColors = true;   // (a painted disc: its ring in its own colour)
  // (old spokes: kept but hidden, the rim has its own now)
  const spokeGeo = new THREE.BoxGeometry(0.001, 0.001, 0.001);

  const tyres = new THREE.InstancedMesh(tyreGeo, MAT.tyre, 4);
  const rims = new THREE.InstancedMesh(rimGeo, MAT.rim, 4);
  const spokes = new THREE.InstancedMesh(spokeGeo, MAT.spoke, 8);
  spokes.visible = false;
  // (WHEELS AT SPEED: a smeared disc over each rim, the spokes a soft blur through it, faded in with the speed, as
  // the eye sees a fast wheel; the hub left sharp in its middle; and no spokes seen turning backwards)
  const blurMap = (() => { if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.22, 'rgba(255,255,255,0)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.75)');
    gr.addColorStop(0.8, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.93, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c); })();
  const blurMat = new THREE.MeshStandardMaterial({ color: MAT.rim.color.clone().multiplyScalar(0.8), roughness: 0.45, metalness: 0.5, transparent: true, opacity: 0, alphaMap: blurMap, depthWrite: false });
  const blurs = new THREE.InstancedMesh(new THREE.CylinderGeometry(RIM_R * 0.97, RIM_R * 0.97, WHEEL_WIDTH * 0.92, 32, 1, false).rotateZ(Math.PI / 2), blurMat, 4);
  blurs.instanceMatrix.setUsage(THREE.DynamicDrawUsage); blurs.renderOrder = 1; blurs.visible = false;   // (not used now: the smear looked fake)
  for (const mesh of [tyres, rims]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); // updated every frame
    car.add(mesh);
  }
  // Brake discs: one each (each glows on its own when it gets hot), with
  // the caliper gripping it at the back, fixed to the upright (it steers
  // with the wheel but doesn't spin)
  const discGeo = mergeGeos([
    new THREE.CylinderGeometry(RIM_R * 0.68, RIM_R * 0.68, 0.024, 36).rotateZ(Math.PI / 2),     // the disc
    new THREE.CylinderGeometry(RIM_R * 0.36, RIM_R * 0.36, 0.05, 24).rotateZ(Math.PI / 2).translate(0.02, 0, 0),   // its hat, out to the hub
  ]);
  // (the disc's face drilled and slotted: rows of cross-drilled holes and curved slots across the
  // friction band, the darker hat in the middle)
  const discMap = typeof document !== 'undefined' ? (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#9a9b9d'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#3a3b3e'; g.beginPath(); g.arc(128, 128, 128 * 0.53, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(60,60,64,0.6)'; g.lineWidth = 1; for (let r = 72; r < 128; r += 6) { g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.stroke(); }
    for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2;
      g.fillStyle = '#18181a'; for (const r of [84, 100, 116]) { const aa = a + r * 0.004; g.beginPath(); g.arc(128 + Math.cos(aa) * r, 128 + Math.sin(aa) * r, 3.2, 0, Math.PI * 2); g.fill(); }
      const b = a + Math.PI / 24; g.strokeStyle = '#202022'; g.lineWidth = 3; g.beginPath(); g.arc(128 + Math.cos(b) * 30, 128 + Math.sin(b) * 30, 70, b - 0.25, b + 0.05); g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })() : null;
  if (discMap) { MAT.disc.map = discMap; MAT.disc.color.set(0xffffff); }
  const discs = [0, 1, 2, 3].map(() => {
    const m = new THREE.Mesh(discGeo, MAT.disc.clone());
    m.matrixAutoUpdate = false;
    m.castShadow = true;
    car.add(m);
    return m;
  });
  // (the caliper: a big multi-piston one, its body arched round the disc's edge, two pistons'
  // bulges on its face; studied from a CC-BY brake model. Its colour: MAT.caliper)
  const caliperGeo = mergeGeos([
    new THREE.BoxGeometry(0.056, 0.13, 0.05).translate(0, RIM_R * 0.6, 0),
    new THREE.CylinderGeometry(0.02, 0.02, 0.02, 12).rotateZ(Math.PI / 2).translate(-0.035, RIM_R * 0.6 + 0.03, 0),
    new THREE.CylinderGeometry(0.02, 0.02, 0.02, 12).rotateZ(Math.PI / 2).translate(-0.035, RIM_R * 0.6 - 0.03, 0),
    new THREE.BoxGeometry(0.03, 0.02, 0.06).translate(0.0, RIM_R * 0.6 + 0.075, 0),
  ]);
  caliperGeo.rotateX(-0.9);                    // at the back of the disc, a little above the middle
  const calipers = new THREE.InstancedMesh(caliperGeo, MAT.caliper, 4);
  calipers.castShadow = true;
  calipers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  car.add(calipers);

  return { car, tyres, rims, spokes, blurs, discs, calipers, headLens, beam, beam2, tailLens, crush, linkage, cycleWings };
}

const carModel = buildCar();
// The cockpit and the driver (cockpit.js)
const cockpit = new Cockpit(carModel.car, MAT, { isMobile: GFX_LOW, redline: CATERHAM.redline });
if (IS_F1) cockpit.group.visible = false;   // (the TT-88 has its own cockpit:)
// THE TT-88's COCKPIT (f1.js): the wheel, the lever on the right, the
// driver's arms fighting the car, his head thrown about
// (the TTF-05's driver in his team's suit: azure blue, yellow graphics, dark blue gloves and boots)
if (IS_F05) setDriverColours({ suit: 0x2f9be0, ink: 0xf2c200, trim: 0x14246a });
const f1Cockpit = IS_F1 ? buildF1Cockpit(carModel.car, { hideWheel: IS_R90 || IS_R99, leverAt: IS_R90 ? new THREE.Vector3(0.358, 0.195, 0.4) : IS_R99 ? new THREE.Vector3(0.327, 0.2665, 0.4709) : IS_R91 ? new THREE.Vector3(0.36, 0.23, 0.54) : IS_R85 ? new THREE.Vector3(0.36, 0.18, 0.37) : null, knobH: IS_R90 ? 0.11 : IS_R99 ? 0.1 : 0.275, rimR: IS_R90 ? 0.15 : IS_R99 ? 0.175 : 0, handbrakeAt: IS_R90 ? new THREE.Vector3(0.312, 0.24, 0.035) : IS_R99 ? new THREE.Vector3(0.443, 0.3965, 0.341) : IS_R91 ? new THREE.Vector3(0.44, 0.27, 0.2) : IS_R85 ? new THREE.Vector3(0.36, 0.17, 0.31) : null, boot: IS_R91 || IS_R85, wheelModel: IS_R91 || IS_R85 ? 'r91wheel.bin' : null, buttons: IS_R91 ? { pop: new THREE.Vector3(-0.27, 0.465, 0.79), stalk: new THREE.Vector3(-0.19, 0.4, 0.47), key: new THREE.Vector3(0.17, 0.36, 0.5) } : IS_R85 ? { pop: new THREE.Vector3(-0.27, 0.49, 0.46), stalk: new THREE.Vector3(-0.19, 0.4, 0.3), key: new THREE.Vector3(0.17, 0.36, 0.33) } : null, ...(IS_R91 ? { wheelZ: 0.56, wheelY: 0.43, wheelTilt: 0.12 } : IS_R85 ? { wheelZ: 0.45, wheelY: 0.45, wheelTilt: 0.35 } : IS_R90 ? { wheelZ: 0.48, wheelY: 0.47, wheelTilt: 0.3 } : IS_R99 ? { wheelZ: 0.48, wheelY: 0.47, wheelTilt: 0.54 } : {})   /* (the TTJ-89's and TTJ-00's hidden wheel set where the car's own is, so his hands hold the one you see) */, gated: IS_F72 || IS_F76 || IS_ROAD, wheelStyle: IS_ROAD ? 'oem' : ['f05', 'f20', 'f04', 'e20'].includes(CAR_KIND) || IS_MOD ? 'screen' : CAR_KIND === 'f94' ? 'butterfly' : 'round', paddles: PADDLES, hPattern: CAR_KIND === 'f1' || IS_F72 || IS_F76 || IS_F91 || IS_ROAD, ...(IS_F05 || IS_MOD || IS_F20 ? { wheelTilt: 0 } : {}), ...(IS_F72 ? { torso: { z: 0.12, y: 0.06 } } : CAR_KIND === 'f1' ? { torso: { z: 0, y: -0.03 } } : {}), ...(DRIVER_SUITS[CAR_KIND] ? { suit: DRIVER_SUITS[CAR_KIND].suit } : {}) }) : null;
// (the TTP-70's driver sits on the right, further back and a little higher)
if (IS_ROAD && f1Cockpit) f1Cockpit.group.traverse((o) => o.layers.set(2));
if (CLOSED_RHD && f1Cockpit) f1Cockpit.group.position.set(IS_R85 ? -0.36 : IS_R91 ? -0.37 : IS_R99 ? -0.3431 : IS_R90 ? -0.3723 : IS_P91 ? -0.155 : -0.27, IS_R85 ? 0.317 : IS_R91 ? 0.2 : IS_R99 ? 0.2335 : IS_R90 ? 0.31 : IS_P91 ? 0.06 : -0.08, IS_R85 ? -0.17 : IS_R91 ? -0.1 : IS_R99 ? -0.5109 : IS_R90 ? -0.165 : IS_P91 ? 0.03 : -0.24 + P70_DRIVER_DZ);   // (the TTP-91's where the reference has the seat)
if (IS_ROAD && f1Cockpit && carModel.car.userData.f1.shifter) { carModel.car.updateMatrixWorld(true); f1Cockpit.lever.attach(carModel.car.userData.f1.shifter); }
// (his helmet on his neck: wherever his body sits in the seat, the head goes on top of the neck, not
// at a spot of its own)
if (IS_ROAD && f1Cockpit) { const b = carModel.car.userData.f1, g = f1Cockpit.group.position, at = b.helmetAt;
  if (at) { const want = new THREE.Vector3(g.x, g.y + 0.615 + 0.115, g.z + 0.08 - 0.075 + 0.01 + 0.1);   /* (10 cm further forward: on his neck) */ for (const h of b.helmet) h.position.set(want.x - at[0], want.y - at[1], want.z - at[2]); } }   // (the model's own gear knob, moved by his hand through the gears)
if (IS_F94 && f1Cockpit) f1Cockpit.group.position.z = F94_DRIVER_DZ;
if (CAR_KIND === 'e20' && f1Cockpit) f1Cockpit.group.position.set(0, -0.04, 0.36);   // (the TTF-12's driver further forward and lying lower, clear of the tub's sides)
if (IS_F72 && f1Cockpit) f1Cockpit.group.position.set(0, 0.06, F72_DRIVER_DZ);
if (IS_F76 && f1Cockpit) f1Cockpit.group.position.set(0, IS_F78 ? 0.0 : 0.04, IS_F78 ? 0.3 : 0.12);     // (the TTF-76's)     // (the TTF-72's: sat up high)
if (CAR_KIND === 'f1' && f1Cockpit) f1Cockpit.group.position.set(0, -0.02, F88_DRIVER_DZ);     // (the TTF-88's too)
if (IS_F20 && f1Cockpit) f1Cockpit.group.position.set(0, 0.04, F20_DRIVER_DZ);     // (and the TTF-20's further still, a little higher)     // (the TTF-94's driver sits further forward, as the real car's)     // (the TT-05 changes gear on paddles)
const washerBody = WASHER ? buildWasher(carModel.car) : null;
// (your TT-88's driver moves with the cockpit's own body and arms: the body's still one is for other cars)
if (f1Cockpit && carModel.car.userData.f1?.driver) carModel.car.userData.f1.driver.visible = false;

// The other vehicle: packed away in assets.js, and only built once it's
// been opened (see OPENING THE PACK below)
let heavy = null;
// Where the mouse is pointing (for the heavy's turret): a spot on the
// ground under the pointer, or far off if it's pointing at the sky
const mouseAim = { x: 0, y: 0, moved: false };
window.addEventListener('mousemove', (e) => {
  mouseAim.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseAim.y = -(e.clientY / window.innerHeight) * 2 + 1;
  mouseAim.moved = true;
});
const aimRayEnd = new THREE.Vector3();
// PHONES: no mouse, so tap the spot you want to hit (a quick tap, not a
// drag) and the turret turns to it and stays on it; fire with the buttons
let touchAim = null;                  // a fixed spot in the world (phones)
let tapFrom = null;
window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && e.target === renderer.domElement) tapFrom = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; });
window.addEventListener('pointerup', (e) => {
  if (!tapFrom || e.pointerId !== tapFrom.id) return;
  const still = Math.hypot(e.clientX - tapFrom.x, e.clientY - tapFrom.y) < 12 && performance.now() - tapFrom.t < 400;
  tapFrom = null;
  if (!still || !heavyMode || cameraMode === 'cockpit') return;
  mouseAim.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseAim.y = -(e.clientY / window.innerHeight) * 2 + 1;
  touchAim = aimPoint().clone();
});
const heavyButtons = document.createElement('div');
heavyButtons.style.cssText = 'position:fixed;right:calc(12px + env(safe-area-inset-right));top:calc(150px + env(safe-area-inset-top));display:none;flex-direction:column;gap:10px;z-index:20';
const heavyButton = (label, size, colour) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;border:2px solid ${colour};background:rgba(20,22,16,0.6);color:${colour};font:700 13px system-ui,sans-serif;touch-action:none;-webkit-tap-highlight-color:transparent`;
  heavyButtons.appendChild(b);
  return b;
};
const fireButton = heavyButton('FIRE', 68, '#ffb347');
const mgButton = heavyButton('MG', 52, '#e8dfb8');
document.body.appendChild(heavyButtons);
fireButton.addEventListener('pointerdown', (e) => { e.preventDefault(); fireGun(); });
mgButton.addEventListener('pointerdown', (e) => { e.preventDefault(); COAX.held = true; });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) mgButton.addEventListener(ev, () => { COAX.held = false; });
// The pointer becomes a crosshair in the heavy, and a ring shows where the
// gun is actually pointing (it catches up with the crosshair as the turret turns)
const gunRing = document.createElement('div');
gunRing.style.cssText = 'position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border:2px solid rgba(235,240,215,0.85);border-radius:50%;box-shadow:0 0 0 1px rgba(0,0,0,0.35);pointer-events:none;display:none;z-index:15';
document.body.appendChild(gunRing);
// the coaxial machine gun's aim: a smaller circle (it points the same way
// as the big gun, from just beside it, so it sits inside the big one)
const coaxRing = document.createElement('div');
coaxRing.style.cssText = 'position:fixed;width:12px;height:12px;margin:-6px 0 0 -6px;border:1.5px solid rgba(255,214,150,0.9);border-radius:50%;box-shadow:0 0 0 1px rgba(0,0,0,0.35);pointer-events:none;display:none;z-index:15';
document.body.appendChild(coaxRing);
const coaxPos = new THREE.Vector3(), coaxDir = new THREE.Vector3();
// put a circle on screen where a gun's line meets the ground (or 400 m out)
function ringAt(el, pos, dir) {
  const dist = dir.y < -0.005 ? Math.min(400, (heavyPhys.y - pos.y) / dir.y) : 400;
  gunScreen.copy(pos).addScaledVector(dir, dist).project(camera);
  if (gunScreen.z > 1 || Math.abs(gunScreen.x) > 1.2 || Math.abs(gunScreen.y) > 1.2) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.style.left = ((gunScreen.x + 1) / 2 * window.innerWidth).toFixed(1) + 'px';
  el.style.top = ((1 - gunScreen.y) / 2 * window.innerHeight).toFixed(1) + 'px';
}
const gunPos = new THREE.Vector3(), gunDir = new THREE.Vector3(), gunScreen = new THREE.Vector3();
function placeGunRing() {
  heavyButtons.style.display = heavyMode && isMobile ? 'flex' : 'none';
  if (!heavyMode || cameraMode === 'cockpit' || cameraMode === 'turret') { gunRing.style.display = coaxRing.style.display = 'none'; return; }
  ringAt(gunRing, heavy.muzzle(gunPos, gunDir), gunDir);
  ringAt(coaxRing, heavy.coaxMuzzle(coaxPos, coaxDir), coaxDir);
}
// In the gunner's view (camera 3) the view sits up on the turret but
// faces the way the hull points: it doesn't turn with the turret. The
// mouse is a crosshair you move round the screen; the turret turns until
// its circle sits on the crosshair and stops (the two never chase each
// other, because turning the turret doesn't move the view).
const inSight = () => heavyMode && cameraMode === 'bonnet' && !isMobile;
function aimPoint() {
  const from = camera.position;
  const dir = aimRayEnd.set(mouseAim.x, mouseAim.y, 0.5).unproject(camera).sub(from).normalize();
  const groundY = heavyPhys.y;
  // where the ray meets the ground (within 400 m), else 400 m out
  let dist = dir.y < -0.01 ? (groundY - from.y) / dir.y : 400;
  if (!(dist > 0) || dist > 400) dist = 400;
  return from.clone().addScaledVector(dir, dist);
}
let heavyPhys = null;
let heavyMode = false;
let teleportGrace = 0;     // (just moved by the game, not driven: no crash counts for a moment)
const _whipN = new THREE.Vector3(), _whipN0 = new THREE.Vector3(), _whipNk = new THREE.Vector3(), _whipC = new THREE.Vector3(), _whipD = new THREE.Vector3(), _whipU = new THREE.Vector3(), _whipH = new THREE.Vector3(), _whipQ = new THREE.Quaternion(), _whipQb = new THREE.Quaternion(), _whipE = new THREE.Euler();
let driverOut = null, driverDead = false, burnStill = 0, bigHit = 0, bigHitT = 0;   // (the driver: out of the car, or killed in it: see THE DRIVER GETS OUT)
let typedKeys = '';
const toast = document.createElement('div');
toast.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);padding:10px 18px;border-radius:10px;background:rgba(20,24,16,0.85);color:#d8e2b8;font:700 18px system-ui,sans-serif;letter-spacing:0.08em;pointer-events:none;opacity:0;transition:opacity 0.4s;z-index:20';
document.body.appendChild(toast);
let toastTimer = null;
// --- TRACKSIDE (trackside.js): the start lights, and the flags. Works out
// what's happening on the track for the marshals, and shows the flag that
// applies to you on screen ---
const trackside = sepang?.trackside || null;
const flagBox = document.createElement('div');
flagBox.id = 'flag-box';
flagBox.innerHTML = '<canvas width="64" height="44"></canvas><span></span>';
document.body.append(flagBox);
{ const st = document.createElement('style');
  st.textContent = `#flag-box { position: fixed; left: 50%; top: 64px; transform: translateX(-50%); z-index: 30; display: none; align-items: center; gap: 8px;
    background: rgba(14, 16, 19, 0.8); color: #f2f2ee; padding: 6px 12px 6px 6px; border-radius: 10px; font: 600 13px system-ui, sans-serif; letter-spacing: 0.08em; pointer-events: none; }
    #flag-box canvas { width: 40px; height: 28px; border-radius: 3px; }`;
  document.head.append(st); }
const flagCanvas = flagBox.querySelector('canvas'), flagText = flagBox.querySelector('span');
const FLAG_TOASTS = {
  yellow: 'YELLOW FLAG: SLOW DOWN, NO OVERTAKING', yellow2: 'DOUBLE YELLOW: CAR STOPPED ON TRACK. BE READY TO STOP',
  red: 'RED FLAG: SESSION STOPPED. BACK TO THE PITS SLOWLY', blue: 'BLUE FLAG: LET THE FASTER CAR THROUGH',
  white: 'WHITE FLAG: SLOW CAR AHEAD', oil: 'SLIPPERY TRACK: OIL AHEAD', bw: 'BLACK AND WHITE FLAG: TRACK LIMITS WARNING',
  meatball: 'MEATBALL FLAG: YOUR CAR IS DAMAGED. PIT THIS LAP', black: 'BLACK FLAG: DISQUALIFIED', chequered: 'CHEQUERED FLAG',
};
let shownFlag = null, playerStopped = 0, crashFlash = 0;
let playerRecovered = false;     // (your wreck's been lifted away: parked, not a wreck out there any more)
const sprayFrom = new THREE.Vector3(), sprayVel = new THREE.Vector3();
const flagState = { race: null, strikes: 0, wasOff: false, bwTime: 0, meatLap: null, pitted: false };
const onTrackHere = (x, z) => { const s = sepang.surfaceAt(x, z); return s === 'tarmac' || s === 'kerb'; };
function updateTrackside(dt) {
  if (!trackside) return;
  const race = aiField?.race;
  // the start lights: counting down on the grid, off for the race, green when the track's open
  if (race && race.phase === 'grid') trackside.setStartLights(race.lit || 0, 'grid');
  else trackside.setStartLights(0, race ? 'off' : 'open');
  if (race !== flagState.race) Object.assign(flagState, { race, strikes: 0, bwTime: 0, meatLap: null, pitted: false, hinted: false });
  if (race && race.phase === 'grid' && !flagState.hinted) {
    flagState.hinted = true;
    showToast(touchMode ? 'HOLD THE CLUTCH TO REV. LET GO WHEN THE LIGHTS GO OUT' : 'HOLD X (CLUTCH) TO REV. LET GO WHEN THE LIGHTS GO OUT');
  }
  // --- what's happening out there ---
  const cars = [];
  const inPits = pits && (pits.phase !== 'off' || pits.inLane?.(physics.x, physics.z));
  const speed = Math.hypot(physics.vx, physics.vy);
  playerStopped = speed < 1.5 ? playerStopped + dt : 0;
  if (!heavyMode && !inPits && !(race && race.phase === 'grid')) {
    const broken = physics.engineDead || physics.tyres.some((t) => t.detached) || physics.burning;
    const on = onTrackHere(physics.x, physics.z);
    // (sitting still a long time counts too, but not waiting at the start where you spawn)
    const idle = playerStopped > 12 && (!sepang || Math.hypot(physics.x - sepang.start.x, physics.z - sepang.start.z) > 60);
    const hazard = playerStopped > 1 && (broken || idle) ? (on ? 2 : 1) : 0;
    const slow = on && speed > 1.5 && speed < 12 && (physics.tyres.some((t) => t.detached || t.rim) || physics.engineHealth < 0.3);
    cars.push({ x: physics.x, z: physics.z, v: speed, hazard, slow });
  }
  for (const c of aiField?.cars || []) {
    if (c.parked) continue;
    if (c.dnf || c.wrecked) cars.push({ x: c.physics.x, z: c.physics.z, v: 0, hazard: onTrackHere(c.physics.x, c.physics.z) ? 2 : 1 });
  }
  // red: a car burning on the track, or the burning engine block lying on it
  // race control: the safety car, the crane, the marshals, your penalties (racecontrol.js)
  if (raceControl && !heavyMode) {
    const blockPart = engineBlock ? flyingParts.find((p) => p.obj === engineBlock) : null;
    raceControl.update(dt, {
      physics, playerModel: carModel.car,
      playerBroken: !playerRecovered && (physics.engineDead || physics.tyres.some((t) => t.detached) || exploded),
      playerFire: physics.burning, playerStopped, inPits,
      driverOut: driverOut ? { x: driverOut.person.x, z: driverOut.person.z } : null,
      wreck: { burning: exploded && wreckBurn > 0 },
      engineBlock: engineBlock ? { obj: engineBlock, fire: engineBlockFire, rest: !blockPart || blockPart.rest } : null,
      debris: flyingParts.filter((p) => p.obj !== engineBlock),
      camera,
    });
    // the extinguishers' white clouds
    for (const s of raceControl.sprays()) {
      sprayFrom.set(s.x, groundAt(s.x, s.z) + 1, s.z);
      sprayVel.set((s.tx - s.x) * 2.2, 0.4, (s.tz - s.z) * 2.2);
      steam.emitFrom('ext' + s.x.toFixed(1), sprayFrom, 1, sprayVel, dt);
    }
  }
  const rcRed = raceControl?.phase === 'red';
  const red = rcRed || (!heavyMode && physics.burning && playerStopped > 1 && onTrackHere(physics.x, physics.z))
    || (engineBlockFire > 0 && engineBlock && onTrackHere(engineBlock.position.x, engineBlock.position.z));
  // --- your own flags ---
  let mine = null;
  if (race && race.phase === 'racing' && !heavyMode) {
    // track limits: each time you're off the track for long enough to lose the lap is a strike.
    // 3 strikes: the black and white flag; every 2 after that: 5 seconds
    const off = (lapTimer?.offFor || 0) > 0.5;
    if (off && !flagState.wasOff) {
      flagState.strikes++;
      if (flagState.strikes === 3) flagState.bwTime = 8;
      if (flagState.strikes >= 5 && flagState.strikes % 2 === 1) aiField.addPenalty(5, 'TRACK LIMITS');
    }
    flagState.wasOff = off;
    flagState.bwTime = Math.max(0, flagState.bwTime - dt);
    // the meatball: leaking, or bits hanging off. Pit within a lap, or you're out
    const damaged = damageOn && !physics.engineDead && (physics.leakingOil || (physics.radiator < 1 && physics.coolant > 0.02)
      || physics.fuelLeak > 0 || physics.sumpLeak > 0 || Object.values(physics.wingDamage).some((w) => w >= 1));
    if (damaged && flagState.meatLap == null) { flagState.meatLap = aiField.player.lap; flagState.pitted = false; }
    if (!damaged) flagState.meatLap = null;
    if (pits && pits.phase !== 'off') flagState.pitted = true;
    if (flagState.meatLap != null && !flagState.pitted && aiField.player.lap >= flagState.meatLap + 2 && !aiField.player.dsq) {
      aiField.player.dsq = aiField.player.dnf = true;
      if (lapTimer) lapTimer.valid = false;
    }
    // a drive-through not served within 3 laps: out (black flag)
    const DT = aiField.player.driveThrough;
    if (DT && aiField.player.lap > (DT.since ?? 0) + 3 && !aiField.player.dsq) { aiField.player.dsq = aiField.player.dnf = true; showToast('DRIVE-THROUGH NOT SERVED: BLACK FLAG'); }
    mine = aiField.player.dsq ? 'black' : flagState.meatLap != null && !flagState.pitted ? 'meatball'
      : flagState.bwTime > 0 ? 'bw' : aiField.blueFlagFor() ? 'blue' : null;
  }
  const chequered = !!race && (aiField.player.finished || aiField.cars.some((c) => c.finished));
  // who's moving near the marshals (they watch them, and step back from one coming off)
  const movers = [];
  // (with which way they're going, so a marshal can tell if one's coming at him)
  if (!heavyMode) movers.push({ x: physics.x, z: physics.z, v: speed, vx: carVelocity.x, vz: carVelocity.z, off: !onTrackHere(physics.x, physics.z), crash: crashFlash > 0 });
  for (const c of aiField?.cars || []) if (!c.parked && c.dist < 300) { const h = c.physics.heading, f = c.physics.vx; movers.push({ x: c.physics.x, z: c.physics.z, v: Math.abs(f), vx: Math.sin(h) * f, vz: Math.cos(h) * f, off: c.full && !onTrackHere(c.physics.x, c.physics.z), crash: c.crashT > 0 }); }
  crashFlash = Math.max(0, crashFlash - dt);
  trackside.setPitExit?.(!(rcRed || (race && race.phase === 'grid')));
  const res = trackside.update(dt, {
    cars, red, chequered, movers, phase: raceControl?.phase, wind: groundWind,
    slippery: (x, z) => oil.gripAt(x, z) < 0.9 || coolant.gripAt(x, z) < 0.9,
    player: { x: physics.x, z: physics.z, flag: mine },
  }, camera);
  // on screen: the flag that applies to you right now
  const f = heavyMode ? null : res.flag;
  if (f !== shownFlag) {
    shownFlag = f;
    flagBox.style.display = f ? 'flex' : 'none';
    if (f) {
      const g = flagCanvas.getContext('2d');
      paintFlag(g, flagCanvas.width, flagCanvas.height, f);
      flagText.textContent = FLAG_NAMES[f];
      if (FLAG_TOASTS[f] && f !== 'green') showToast(FLAG_TOASTS[f]);
    }
  }
}

// --- Stalled: a big button to turn the key (or press I) ---
const stallBtn = document.createElement('button');
stallBtn.id = 'stall-btn';
stallBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); physics.restartEngine(); });
document.body.append(stallBtn);
{ const st = document.createElement('style');
  st.textContent = `#stall-btn { position: fixed; left: 50%; top: 30%; transform: translateX(-50%); z-index: 40; display: none;
    font: 600 16px system-ui, sans-serif; letter-spacing: 0.08em; padding: 14px 26px; border-radius: 12px; border: 0;
    background: rgba(20, 22, 26, 0.85); color: #f2c14e; cursor: pointer; text-align: center; }
    #stall-btn small { display: block; font-size: 12px; letter-spacing: 0.02em; color: #c9ccd2; margin-top: 4px; font-weight: 400; }`;
  document.head.append(st); }
let stallShown = '';
// THE KEY BUTTON (phones, road cars): top left, under the menu
let keyTapped = false, exitTapped = false, exitOk = false;
const keyBtn = document.createElement('button'); keyBtn.type = 'button'; keyBtn.id = 'key-btn'; keyBtn.textContent = 'Key';
keyBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); keyTapped = true; });
// EXIT: shown once the car's stopped (and, from his seat, when you look toward his door), as Drive is outside it
const exitCarBtn = document.createElement('button'); exitCarBtn.type = 'button'; exitCarBtn.id = 'exit-car-btn';
exitCarBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); exitTapped = true; });
document.body.append(keyBtn, exitCarBtn);
{ const st = document.createElement('style');
  st.textContent = `#key-btn { position: fixed; left: calc(12px + env(safe-area-inset-left)); top: calc(62px + env(safe-area-inset-top)); z-index: 40; display: none;
    width: 42px; height: 42px; border-radius: 10px; border: 0; background: rgba(20, 22, 26, 0.7); color: #f0ecd8; font: 600 12px system-ui, sans-serif; }
    #exit-car-btn { position: fixed; left: calc(12px + env(safe-area-inset-left)); top: calc(112px + env(safe-area-inset-top)); z-index: 41; display: none;
    width: 42px; height: 42px; padding: 0; border-radius: 10px; border: 0; font: 700 12px system-ui, sans-serif; color: #1a1a14; background: #f2c14e; cursor: pointer; }`;
  document.head.append(st); }
function updateExit() {
  const phone = matchMedia('(pointer: coarse)').matches;
  keyBtn.style.display = phone && IS_ROAD && !heavyMode && !driverOut && !sbDriverOut && !(sandbox?.open) ? 'block' : 'none';
  // (anyone can get out, once the car's stopped: Z, or the phone's Exit button)
  const ok = !(sandbox?.open) && !heavyMode && !driverOut && !driverDead && !sbDriverOut && !WASHER && physics.speedKmh < 2 && !!(f1Cockpit || cockpit?.driver);
  exitOk = ok;
  const txt = phone ? 'Exit' : 'Exit  [Z]';
  if (exitCarBtn.textContent !== txt) exitCarBtn.textContent = txt;
  // (a keyboard: Z gets you out from any view, no button; a phone: the Exit button, right under the Key button)
  exitCarBtn.style.display = ok && phone ? 'block' : 'none';
  // (there, but not shown: a tap in that spot still gets you out, for those who know)
  exitCarBtn.style.opacity = '0';
}
let clogWarned = false;
function updateStallButton() {
  const touchy = matchMedia('(pointer: coarse)').matches;
  const want = physics.stalled && !heavyMode && !sbDriverOut && !driverOut
    ? (physics.cranking > 0 ? 'STARTING…' : physics.keyOff ? `ENGINE OFF · ${touchy ? 'TAP' : 'PRESS K'} TO START` : `STALLED · ${touchy ? 'TAP' : 'PRESS I'} TO RESTART`)
      + (physics.cranking > 0 || physics.keyOff ? '' : physics.gear >= 3 ? '<small>Shift down to 1st first, or it\'ll stall again</small>' : '')
    : '';
  if (want !== stallShown) { stallShown = want; stallBtn.innerHTML = want; stallBtn.style.display = want ? 'block' : 'none'; }
  // (a one-off warning when the radiator's packed with grass)
  if (!clogWarned && physics.radiatorBlock > 0.5) { clogWarned = true; showToast('RADIATOR CLOGGED: CLEAN IT OUT IN THE PITS'); }
  if (physics.radiatorBlock < 0.1) clogWarned = false;
}

function showToast(text) {
  toast.textContent = text;
  toast.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.style.opacity = '0'; }, 2200);
}
window.addEventListener('keydown', (e) => {
  if (!e.key || e.key.length !== 1) return;
  if (e.target && e.target.tagName === 'INPUT') return;
  typedKeys = (typedKeys + e.key.toUpperCase()).slice(-8);
  if (typedKeys.endsWith('CATERHAM')) { typedKeys = ''; enterCode('CATERHAM'); }
});
// CATERHAM typed brings the Caterham back into the garage; 'SWAP' switches
// between the car and the other vehicle (once the pack's been opened)
function enterCode(code) {
  code = String(code || '').toUpperCase().replace(/\s+/g, '');
  if (code === 'CATERHAM') {
    if (heavyMode) enterCode('SWAP');
    try { localStorage.setItem('tracktester-caterham', '1'); } catch (e) { /* storage blocked */ }   // (it shows in the garage from now on)
    setCar('caterham', STOCK_ENGINE.caterham);
    showToast('CATERHAM SEVEN');
    return true;
  }
  if (code === 'WASHED') {
    if (heavyMode) enterCode('SWAP');
    // (in: the TT-88 with the V10, as a washing machine; again: back to the plain TT-88)
    try { localStorage.setItem('tracktester-car', JSON.stringify(WASHER ? { kind: 'f1', engine: 'v10x' } : { kind: 'f1', engine: 'v10x', washer: true })); } catch (e) { /* storage blocked */ }
    location.reload();
    return true;
  }
  if (code === 'SWAP') {
    if (!heavy) return false;
    heavyMode = !heavyMode;
    // (a fresh start: the car's damage, leaks and dents don't carry over)
    { const x = physics.x, z = physics.z, h = physics.heading; repairAll(); physics.x = x; physics.z = z; physics.heading = h; }
    // hand over where you are, facing the same way, from a standstill
    if (heavyMode) heavyPhys.place(physics.x, physics.z, physics.heading);
    else {
      physics.x = heavyPhys.x; physics.z = heavyPhys.z; physics.heading = heavyPhys.heading;
      physics.vx = physics.vy = physics.yawRate = 0;
      physics.air = false;
      physics.ground.synced = false;
    }
    setCrashBox(heavyMode);
    if (!heavyMode && cameraMode === 'turret') { cameraMode = 'bonnet'; applyCamera(); }
    engineSound.setHeavy?.(heavyMode);   // its own engine and tracks
    carModel.car.visible = !heavyMode;
    renderer.domElement.style.cursor = heavyMode ? 'crosshair' : '';
    hud.showEngines?.(!heavyMode);
    backToCarBtn.style.display = heavyMode ? 'block' : 'none';
    heavy.group.visible = heavyMode;
    showToast(heavyMode ? packed.NAME.toUpperCase() : 'BACK IN THE CAR');
    return true;
  }
  return false;
}
// OPENING THE PACK: a particular run of taps on the dashboard's dials
// opens it. The run itself isn't written anywhere: it's the key that
// unlocks the pack (it's encrypted), so without it there's nothing here
// to switch on. Each tap adds its dial's letter; a pause ends the run.
let packed = null;          // what's in the pack, once opened
const dialTaps = [];
let tapTimer = null;
function tapDial(letter) {
  const now = performance.now();
  if (dialTaps.length && now - dialTaps[dialTaps.length - 1].t > 1500) dialTaps.length = 0;
  dialTaps.push({ letter, t: now });
  if (dialTaps.length > 16) dialTaps.shift();
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => { const run = dialTaps.map((d) => d.letter).join(''); dialTaps.length = 0; if (run.length >= 12) openPack(run.slice(-12)); }, 1200);
}
const b64bytes = (b) => Uint8Array.from(atob(b.replace(/\s+/g, '')), (c) => c.charCodeAt(0));
let openedWith = null;     // (the run that opened it, kept only in memory: the menu always needs it again)
async function openPack(run) {
  if (packed) { if (run === openedWith) { openVehicleMenu(); return true; } return false; }
  try {
    const sub = (globalThis.crypto || {}).subtle;
    if (!sub) return false;
    const base = await sub.importKey('raw', new TextEncoder().encode(run), 'PBKDF2', false, ['deriveKey']);
    const key = await sub.deriveKey({ name: 'PBKDF2', salt: b64bytes(packFile.SALT), iterations: packFile.ROUNDS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const plain = await sub.decrypt({ name: 'AES-GCM', iv: b64bytes(packFile.IV) }, key, b64bytes(packFile.PACK));
    // (the wrong run fails right there: nothing to show, nothing to say)
    const here = new URL('./', import.meta.url).href;
    const src = new TextDecoder().decode(plain)
      .replaceAll('@@THREE@@', globalThis.__THREE_URL || 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js')
      .replaceAll('@@BASE@@', globalThis.__PACK_BASE || here).replaceAll('@@EXT@@', globalThis.__PACK_EXT || '.js');
    const mod = await import(/* @vite-ignore */ 'data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(src))));
    heavy = mod.build();
    heavyPhys = new mod.Physics();
    heavy.group.visible = false;
    scene.add(heavy.group);
    heavy.setPeriscopePicture(periscopeRT.texture);
    packed = mod;
    openedWith = run;
    refreshEngineList();
    openVehicleMenu();
    return true;
  } catch (e) {
    return false;
  }
}
// (only while you're in the other vehicle: a plain way back to the car)
const backToCarBtn = document.createElement('button');
backToCarBtn.type = 'button';
backToCarBtn.textContent = 'Back to the car';
backToCarBtn.style.cssText = 'position:fixed;left:12px;top:50%;transform:translateY(-50%);z-index:21;display:none;padding:9px 14px;border-radius:9px;border:0;font:600 14px system-ui,sans-serif;color:#f0ecd8;background:rgba(51,54,44,0.88);cursor:pointer';
backToCarBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (heavyMode) enterCode('SWAP'); });
document.body.appendChild(backToCarBtn);
const DIALS = () => ({ t: hud.tyreBars?.canvas, r: hud.tach?.canvas, s: hud.speedo?.canvas, f: hud.fuelGauge?.canvas, o: hud.oilGauge?.canvas });
function hookDials() {
  for (const [letter, el] of Object.entries(DIALS())) {
    if (!el) continue;
    el.style.pointerEvents = 'auto';
    el.style.webkitTapHighlightColor = 'transparent';
    el.addEventListener('pointerdown', (e) => { e.stopPropagation(); tapDial(letter); });
  }
}
const vehicleMenu = document.createElement('div');
vehicleMenu.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);display:none;flex-direction:column;gap:8px;min-width:220px;padding:14px;border-radius:14px;background:rgba(20,24,16,0.94);box-shadow:0 8px 30px rgba(0,0,0,0.5);z-index:40;font:600 15px system-ui,sans-serif;color:#e8e2c4';
document.body.appendChild(vehicleMenu);
const menuButton = (label, onTap, dim) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.style.cssText = `padding:10px 12px;border-radius:9px;border:0;text-align:left;font:inherit;color:#f0ecd8;background:${dim ? '#33362c' : '#4f5c30'}`;
  b.addEventListener('click', (e) => { e.stopPropagation(); onTap(); });
  return b;
};
// FOOTSTEPS IN THE GRASS: each time a foot comes down (near enough to see), the grass under it is
// pressed flat, and stands back up over a minute; anyone lying on it flattens it where they lie
const _tread = new THREE.Vector3();
function peopleTread() {
  const fields = [grass, tallGrass, ferns].filter((g) => g?.trample);
  if (!fields.length) return;
  const now = performance.now();
  for (const p of PersonFigure.all) {
    if (!p.root.parent || !p.root.visible) continue;
    p.root.getWorldPosition(_tread);
    if (_tread.distanceToSquared(camera.position) > 80 * 80) continue;
    if (p.rag) {
      if (p.rag.rest > 0.4 && now - (p._lieT || 0) > 1500) { p._lieT = now; for (const f of fields) f.trample(_tread.x, _tread.z, 0.5); }
      continue;
    }
    const sgn = Math.sin(p.phase) >= 0 ? 1 : -1;
    if (p._stepSgn !== undefined && sgn !== p._stepSgn && p.moving > 0.3) {
      // (the foot that's just come down: a little to that side and a little ahead)
      const side = sgn > 0 ? -1 : 1, fx = Math.sin(p.face), fz = Math.cos(p.face);
      const x = _tread.x + fz * 0.1 * side + fx * 0.18, z = _tread.z - fx * 0.1 * side + fz * 0.18;
      for (const f of fields) f.trample(x, z, 0.16);
    }
    p._stepSgn = sgn;
  }
}
// THE SANDBOX (sandbox.js): only from this menu; made the first time it's opened
let sandbox = null;
// (the people's real bodies: loaded in the background; until then they wear the old ones)
setHumanRegion(SUZUKA ? 'jp' : SEPANG ? 'my' : null);
// (the driver: a man or a woman, chosen in the hidden menu and remembered)
let driverSex = 'm'; try { driverSex = localStorage.getItem('tracktester-driver-sex') === 'f' ? 'f' : 'm'; } catch (e) { /* storage blocked */ }
setDriverSex(driverSex);
// (on the preview only: when it was last updated, small in the corner, so you know you've the newest)
if (typeof location !== 'undefined' && /githack/.test(location.host)) fetch('versions.json?t=' + Date.now()).then((r) => r.json()).then((v) => {
  if (!v.updated) return; const b = document.createElement('div');
  b.style.cssText = 'position:fixed;right:8px;bottom:6px;z-index:60;padding:3px 8px;border-radius:6px;background:rgba(0,0,0,0.55);color:#f5d36b;font:600 11px system-ui,sans-serif;pointer-events:none';
  b.textContent = 'Preview · updated ' + v.updated; document.body.appendChild(b);
  // (preview only: a handle for measuring what the frame is made of)
  window.__tt = { renderer, scene, get camera() { return camera; }, people: PersonFigure.all, get circuit() { return sepang; }, get physics() { return physics; }, get raceControl() { return raceControl; }, get car() { return carModel?.car; }, get sandbox() { return sandbox; }, openSandbox: (q) => openSandbox(q), get pits() { return pits; }, startCrane: () => startCrane(), get crane() { return crane; } };
}).catch(() => {});   // (who turns up: the local mix at each circuit, anyone at the test area)
loadHumans().catch((e) => console.warn('people bodies not loaded', e));
let sandboxSeen = false;   // (the sandbox's own panel opened from the hidden menu this time: till then, getting out doesn't show it)
function openSandbox(quiet = false) {
  if (!sandbox) sandbox = new Sandbox({
    scene, camera, renderer, Person: PersonFigure,
    // (the ground, or the stands' steps where there's a stand: people walk up them and land on them)
    groundAt: (x, z) => { const g = groundAt(x, z), s = trackside?.standY?.(x, z); return s != null && s > g ? s : g; },
    fanOnRay: (ray) => trackside?.fanOnRay?.(ray) || null, fansNear: (pt, r) => trackside?.fansNear?.(pt, r) || [],
    takeFan: (C, q) => { const L = trackside?.liveFan?.(C, q); return L ? trackside.releaseFan(L) : null; },
    releaseLive: (p) => { const L = (trackside?.crowds || []).length ? p._fanL : null; return L ? trackside.releaseFan(L) : null; }, POSES: PERSON_POSES, mats: { marshal: marshalMats },
    player: () => ({ physics, obj: carModel.car }),
    aiCars: () => (aiField?.cars || []).filter((c) => !c.parked && c.model?.car).map((c) => ({ physics: c.physics, obj: c.model.car })),
    setFreeJoy: (x, y) => { spec.joy.x = x; spec.joy.y = y; },
    // (a fire the sandbox lit: flames and black smoke there, as the car's own fires have)
    // (what a person on foot can't walk through: every barrier, wall, building, fence and tree near there, as
    // turned boxes with their tops; and the cars, with how fast each is going, for standing on one)
    edgeBack: (x, z) => edgeBack(x, z),
    // (a tree planted where you click: a whole tree, its trunk solid to cars and people)
    plantTree: (kind, at) => {
      const T = makeTree(kind); T.group.position.set(at.x, groundAt(at.x, at.z, -1e9), at.z); scene.add(T.group);
      const r = Math.max(0.15, T.trunkR);
      const c = addLiveCollider({ minX: at.x - r, maxX: at.x + r, minZ: at.z - r, maxZ: at.z + r, kind: 'tree', top: 40 });
      return { group: T.group, collider: c };
    },
    solidsNear: (x, z) => {
      const out = [];
      for (const c of collidersNear(x, z)) {
        if (c.maxX < x - 3 || c.minX > x + 3 || c.maxZ < z - 3 || c.minZ > z + 3 || c.broken || c.gone) continue;
        const base = c.y0 ?? groundAt((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2);
        out.push({ kind: c.kind, base, top: base + (c.top ?? BARRIER_TOP[c.kind] ?? 3),
          ob: c.ob || { x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2, ux: 1, uz: 0, hl: (c.maxX - c.minX) / 2, hw: (c.maxZ - c.minZ) / 2 } });
      }
      // (a car, as long as it's built: nose to tail, the crash structures at either end too, which people walked
      // straight through when it was a box 3 m long; the nose and the tail narrower than the middle)
      const car = (P, heavy, obj) => {
        if (!P || Math.hypot(P.x - x, P.z - z) > 8) return;
        const h = P.heading, sn = Math.sin(h), cs = Math.cos(h), g = groundAt(P.x, P.z), F = footprint(obj);
        const vel = [sn * P.vx + cs * P.vy, cs * P.vx - sn * P.vy];
        if (heavy || !F) { out.push({ kind: 'car', P, top: g + (heavy ? 2.3 : 0.85), vel, ob: { x: P.x, z: P.z, ux: sn, uz: cs, hl: heavy ? 2.2 : 1.5, hw: heavy ? 1.1 : 0.8 } }); return; }
        const seg = (z0, z1, hw, top) => { const m = (z0 + z1) / 2; out.push({ kind: 'car', P, top: g + top, vel, ob: { x: P.x + sn * m, z: P.z + cs * m, ux: sn, uz: cs, hl: (z1 - z0) / 2, hw } }); };
        const L = F.front - F.rear, a = F.rear + L * 0.22, b = F.rear + L * 0.72;
        seg(F.rear, a, F.hw * 0.7, Math.min(0.85, F.top));            // (the tail: gearbox, crash structure, the wing over it)
        seg(a, b, F.hw, Math.min(0.85, F.top));                       // (the middle: wheels, sidepods, cockpit)
        seg(b, F.front, F.hw * 0.85, Math.min(0.5, F.top));           // (the nose and the front wing)
      };
      car(physics, heavyMode, carModel.car);
      for (const c of aiField?.cars || []) if (!c.parked && c.model?.car?.visible) car(c.physics, false, c.model.car);
      return out;
    },
    // (the car's own driver, out beside it: where he stands, which way he faces, what he wears; and back in)
    driverOut: () => { const c = carModel.car; c.updateMatrixWorld(true); const at = new THREE.Vector3(1.3, 0, 0).applyMatrix4(c.matrixWorld);
      const q = c.getWorldQuaternion(new THREE.Quaternion()), f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      const M = doorMoves();
      sbDriverOut = true; driverInCar(false);
      if (M) return { at: M.seatAt, face: M.fwd, mats: driverMats, moves: M.out, pose: 'CAR_SIT_FWD' };
      return { at, face: Math.atan2(f.x, f.z), mats: driverMats }; },
    driverEnter: () => doorMoves()?.in || null,
    thud: () => engineSound.playThud?.(0.6),
    driverIn: () => { sbDriverOut = false; driverInCar(true); },
    // (where his seat is: the doors either side of it, or the one side for a car with its wheel off-centre)
    driverSeat: () => {
      const c = carModel.car; c.updateMatrixWorld(true);
      const w = new THREE.Vector3(), part = f1Cockpit?.driverParts?.[0] || cockpit?.driver;
      if (part) part.getWorldPosition(w); else c.getWorldPosition(w);
      const L = c.worldToLocal(w.clone()), sides = Math.abs(L.x) < 0.25 ? [0, 1] : [L.x > 0 ? 1 : 0];
      const door = [-1, 1].map((sg) => { const d = new THREE.Vector3(sg * (Math.abs(L.x) < 0.25 ? 1.1 : Math.abs(L.x) + 0.85), 0, L.z).applyMatrix4(c.matrixWorld); return [d.x, d.z]; });
      return { sides, door };
    },
    driverSex: (set) => { if (set) { driverSex = set; setDriverSex(set); try { localStorage.setItem('tracktester-driver-sex', set); } catch (e) { /* storage blocked */ } } return driverSex; },
    fire: (key, at, level, dt) => { flames.emitFrom(key, at, level, ZERO_V, dt); engineSmoke.emitFrom(key, at, level * 0.7, ZERO_V, dt); },
    setFreeCam: (on) => { const want = on ? 'spectator' : 'chase'; if (cameraMode !== want) { cameraMode = want; applyCamera(); } },
  });
  sandbox.show();
  if (quiet && !sandboxSeen) { sandbox.panel.style.display = 'none'; sandbox.quiet = true; } else { sandboxSeen = true; sandbox.quiet = false; }
}
function openVehicleMenu() {
  vehicleMenu.innerHTML = '';
  if (!packed) return;
  vehicleMenu.appendChild(menuButton(heavyMode ? `${packed.NAME}  ✓` : packed.NAME, () => { if (!heavyMode) enterCode('SWAP'); vehicleMenu.style.display = 'none'; }));
  if (heavyMode) vehicleMenu.appendChild(menuButton('Back to the car', () => { enterCode('SWAP'); vehicleMenu.style.display = 'none'; }, true));
  vehicleMenu.appendChild(menuButton('Sandbox', () => { openSandbox(); vehicleMenu.style.display = 'none'; }));
  vehicleMenu.appendChild(menuButton(`Driver: ${driverSex === 'f' ? 'Female' : 'Male'}`, () => {
    driverSex = driverSex === 'f' ? 'm' : 'f'; setDriverSex(driverSex);
    try { localStorage.setItem('tracktester-driver-sex', driverSex); } catch (e) { /* storage blocked */ }
    openVehicleMenu(); }));
  vehicleMenu.appendChild(menuButton('Close', () => { vehicleMenu.style.display = 'none'; }, true));
  vehicleMenu.style.maxHeight = '86vh';
  vehicleMenu.style.overflowY = 'auto';
  vehicleMenu.style.display = 'flex';
}
// Each kind of tyre has its own look: F1-style coloured bands, tread
// patterns, knobbly dirt tyres, snow chains (tyres.js)
const tyreLooks = new TyreLooks(carModel.car, carModel.tyres, { radius: WHEEL_RADIUS, width: WHEEL_WIDTH, grooves: IS_F05 || CAR_KIND === 'f04' ? 4 : 0 });

// HEADLIGHTS: G cycles off -> auto -> dipped -> main beam. Dipped lights
// the road close ahead; main beam reaches much further. Auto (the default)
// switches the dipped lights on by itself at dusk, at night and in rain.
let popsRaised = false;   // (a pop-up car's lamps raised unlit (H, or the Pop-ups button))
let lightsMode = 0;          // what the lights are doing now: 0 off, 1 dipped, 2 main beam
let lightsSetting = 1;       // the switch: 0 off, 1 auto, 2 dipped, 3 main beam
let autoLightsOn = false;
const LIGHTS = [
  { intensity: 0, distance: 60, angle: 0.5, aim: [0, 0, 14], glow: 0 },
  { intensity: 90, distance: 70, angle: 0.55, aim: [0, 0, 14], glow: 1.2 },       // dipped
  { intensity: 260, distance: 170, angle: 0.4, aim: [0, 0.35, 45], glow: 2.2 },   // main beam
];
function setLights(mode) {
  lightsMode = mode;
  const l = LIGHTS[mode];
  const { beam, beam2, headLens } = carModel;
  for (const b of [beam, beam2]) { if (!b) continue;
    // (one beam, always there, from between the lamps: turned up and down, never added or taken away.
    // A second light switched in made the whole game rebuild every surface (a freeze of seconds) and
    // doubled what every surface cost while it was on)
    b.intensity = b.userData.dead || b === beam2 ? 0 : l.intensity;
    if (b === beam2) { b.visible = false; continue; }   // (the second beam only while the lights are on: always there, it made every surface in the game cost more, all the time)   // (the second beam only while they're on: a light that's there at all, even dark, costs every surface)            // (each side a little over half: together a touch brighter than the one beam was)
    b.distance = l.distance;
    b.angle = Math.min(1.0, l.angle * 1.25);
    b.position.x = 0;
    b.target.position.set(0, l.aim[1], l.aim[2]); }
  headLens.emissive.setHex(mode ? 0xfff1c8 : 0x332a10);
  headLens.emissiveIntensity = mode ? l.glow : 1;
}
scene.add(carModel.car);

// Where each wheel sits on the car: [x, y, z, isFront]
const WHEELS = [
  [-TRACK_HALF, FRONT_RADIUS, FRONT_AXLE, true],
  [TRACK_HALF, FRONT_RADIUS, FRONT_AXLE, true],
  [-TRACK_HALF, WHEEL_RADIUS, REAR_AXLE, false],
  [TRACK_HALF, WHEEL_RADIUS, REAR_AXLE, false],
];

// Turns the front wheels with the steering and spins all four
const wheelMatrix = new THREE.Matrix4();
const wheelPos = new THREE.Vector3();
const wheelRot = new THREE.Quaternion();
const wheelEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _camQ = new THREE.Quaternion(), _camAx = new THREE.Vector3();
const wheelScale = new THREE.Vector3(1, 1, 1);
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const ONE = new THREE.Vector3(1, 1, 1);

// Which physics tyre (FL, FR, RL, RR) each drawn wheel is (+x is the car's left)
const physicsWheel = (x, isFront) => (isFront ? 0 : 2) + (x > 0 ? 0 : 1);
const tyreSquash = [1, 1, 1, 1];
const _dragAx = { v: 0, vx: 0, dt: 0.016 };   // (the car's own pull forward, smoothed: drag slicks squat with it)   // per physics tyre: 1 = round, lower = squashed flat
const tyreHub = [...WR];   // how high each hub is off the road
const squashMatrix = new THREE.Matrix4();
const spinMatrix = new THREE.Matrix4();

// Moves the suspension links to follow each wheel (see buildCar)
const linkA = new THREE.Vector3(), linkB = new THREE.Vector3(), linkDir = new THREE.Vector3(), linkMid = new THREE.Vector3();
const linkQ = new THREE.Quaternion(), linkS = new THREE.Vector3(), linkM = new THREE.Matrix4(), LINK_UP = new THREE.Vector3(0, 1, 0);
function placeLinkEnd(out, p, m, w, steersWith, steer) {
  out.fromArray(p);
  const tyre = physics.tyres[w];
  // a wheel that's come off leaves its broken arms dangling, their outer
  // ends down on the road; a crash-bent corner drags them in and down
  // with the wheel
  if (tyre.detached) {
    if (m > 0) { out.y += (0.03 - out.y) * m; out.x -= Math.sign(out.x) * 0.12 * m; }
    return out;
  }
  out.y += wheelLift[w] * m;
  const sd = physics.suspDamage[w];
  if (sd > 0 && m > 0) { out.x -= (w % 2 === 0 ? 1 : -1) * 0.05 * sd * m; out.y -= 0.03 * sd * m; }
  if (steersWith && m > 0 && !tyre.detached) {
    // swing round the kingpin (the upright's line) with the steering
    const px = Math.sign(p[0]) * 0.55, pz = FRONT_AXLE;
    const dx = out.x - px, dz = out.z - pz, c = Math.cos(steer), s = Math.sin(steer);
    out.x = px + dx * c + dz * s;
    out.z = pz - dx * s + dz * c;
  }
  return out;
}
// A WHEEL TORN OFF, OR THE CAR BLOWN UP: the suspension breaks. Each
// wishbone, pushrod and track rod tears off whole at its mountings and
// goes flying: nothing is left hanging on the car that isn't fixed to it
// (the upright goes with the wheel). Fixed in the pits, it's all new again.
const _lw = new THREE.Vector3(), _lw2 = new THREE.Vector3();
function snapLink(r, mesh) {
  r.broken = true;
  if (r.m1 > 0 && r.m2 > 0) return;                          // (the upright: gone with the wheel)
  placeLinkEnd(linkA, r.p1, r.m1, r.w, false, 0);
  placeLinkEnd(linkB, r.p2, r.m2, r.w, false, 0);
  const len = linkA.distanceTo(linkB);
  if (len < 0.05) return;
  // the whole arm flies, torn from both its ends
  carModel.car.updateMatrixWorld();
  _lw.copy(linkA); _lw2.copy(linkB);
  carModel.car.localToWorld(_lw); carModel.car.localToWorld(_lw2);
  const piece = new THREE.Mesh(new THREE.CylinderGeometry(r.radius, r.radius, len, 6), mesh.material);
  piece.position.addVectors(_lw, _lw2).multiplyScalar(0.5);
  piece.quaternion.setFromUnitVectors(LINK_UP, _lw2.sub(_lw).normalize());
  piece.castShadow = true;
  scene.add(piece);
  flyingParts.push({ link: true, obj: piece, v: new THREE.Vector3().copy(carVelocity).multiplyScalar(0.6).add(new THREE.Vector3((Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6)), w: new THREE.Vector3((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18), rest: false });
}
function updateLinks(list, mesh, steer) {
  list.forEach((r, i) => {
    const torn = physics.tyres[r.w].detached || physics.wrecked;
    if (torn && !r.broken) snapLink(r, mesh);
    if (!torn) r.broken = false;
    if (torn) { mesh.setMatrixAt(i, HIDDEN); return; }      // (gone: torn off whole and flying, or left with the wheel)
    {
      placeLinkEnd(linkA, r.p1, r.m1, r.w, r.steers && r.m1 > 0, steer);
      placeLinkEnd(linkB, r.p2, r.m2, r.w, r.steers, steer);
    }
    linkDir.subVectors(linkB, linkA);
    const length = linkDir.length();
    linkMid.addVectors(linkA, linkB).multiplyScalar(0.5);
    linkQ.setFromUnitVectors(LINK_UP, linkDir.divideScalar(length));
    linkS.set(r.radius, length, r.radius);
    linkM.compose(linkMid, linkQ, linkS);
    mesh.setMatrixAt(i, linkM);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

// (the brake discs' glow: one soft sprite per wheel, on the car, shown when the disc is hot)
const _emberP = new THREE.Vector3();
const brakeHaloTex = (() => { if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const brakeHalos = [];
function brakeHalo(i) {
  if (brakeHalos[i] || !carModel?.car) return brakeHalos[i];
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: brakeHaloTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  sp.visible = false; sp.layers.set(1); carModel.car.add(sp); brakeHalos[i] = sp;
  return sp;
}
function updateWheels(steer, spin) {
  for (let k = 0; k < 4; k++) brakeHalo(k);
  const L = carModel.linkage;
  // the Caterham's cycle wings, on the front uprights
  carModel.cycleWings?.forEach((cw, k) => {
    const pi = k;                                   // (0: front left, 1: front right)
    if (cw.parent !== carModel.car) return;         // (gone: flying off, or lying on the track)
    if (physics.tyres[pi].detached) {
      // torn off with its wheel: it flies off too
      carModel.car.updateMatrixWorld();
      scene.attach(cw);
      flyingParts.push({ obj: cw, v: new THREE.Vector3().copy(carVelocity).multiplyScalar(0.7).add(new THREE.Vector3((Math.random() - 0.5) * 4, 2.5, (Math.random() - 0.5) * 4)), w: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14), rest: false });
      return;
    }
    const sd = physics.suspDamage[pi], x = k === 0 ? TRACK_HALF : -TRACK_HALF;
    cw.position.set(x - Math.sign(x) * 0.05 * sd, WHEEL_RADIUS + wheelLift[pi] - 0.03 * sd, FRONT_AXLE);
    cw.rotation.set(0, steer + (physics.wheelBend ? physics.wheelBend[pi] * 3 : 0), -Math.sign(x) * sd * 0.28);
  });
  updateLinks(L.arms, L.armMesh, steer);
  updateLinks(L.dampers, L.damperMesh, steer);
  { const ax = (physics.vx - _dragAx.vx) / Math.max(1e-3, fixedDt || 0.016); _dragAx.vx = physics.vx; _dragAx.v += (Math.max(-20, Math.min(20, ax)) - _dragAx.v) * 0.15; }
  WHEELS.forEach(([x, y, z, isFront], i) => {
    wheelPos.set(x, y + wheelLift[physicsWheel(x, isFront)], z);
    // A deflated tyre: the top keeps its shape while the bottom squashes flat
    // and bulges out where it meets the road. The rim stays round.
    const tyre = physics.tyres[physicsWheel(x, isFront)];
    const sy = tyreSquash[physicsWheel(x, isFront)];
    // (DRAG SLICKS: run soft, their walls bulging even at rest; pulling away hard the driven ones squat and wrinkle up)
    const dragT = TYRES[physics.tyreCompound]?.kind === 'drag', dragSquat = dragT && !isFront ? Math.min(1, Math.max(0, (_dragAx.v - 1) / 7)) : 0;
    const bulge = 1 - sy + (dragT ? 0.07 + 0.16 * dragSquat : 0);
    // A blown tyre shrinks as it sheds rubber, and wobbles as the loose
    // strips flap. Once it's all gone, only the rim is left.
    const shrink = tyre.rim ? 0 : tyre.blown
      ? (1 - 0.25 * tyre.shred) * (1 + (Math.random() - 0.5) * 0.06) : 1;
    // Off in a pit stop: the hub, disc and caliper stay; the wheel's in a mechanic's hands
    if (pits?.wheelGone[physicsWheel(x, isFront)] && !tyre.detached) {
      carModel.tyres.setMatrixAt(i, HIDDEN);
      tyreLooks.setMatrixAt(i, HIDDEN);
      carModel.rims.setMatrixAt(i, HIDDEN); carModel.blurs?.setMatrixAt(i, HIDDEN);
      carModel.spokes.setMatrixAt(i * 2, HIDDEN);
      carModel.spokes.setMatrixAt(i * 2 + 1, HIDDEN);
      return;
    }
    // Gone: the wheel has come off (it's rolling away on its own; see looseWheels)
    if (tyre.detached) {
      carModel.discs[i].visible = false;
      carModel.calipers.setMatrixAt(i, HIDDEN);
      carModel.tyres.setMatrixAt(i, HIDDEN);
      tyreLooks.setMatrixAt(i, HIDDEN);
      carModel.rims.setMatrixAt(i, HIDDEN); carModel.blurs?.setMatrixAt(i, HIDDEN);
      carModel.spokes.setMatrixAt(i * 2, HIDDEN);
      carModel.spokes.setMatrixAt(i * 2 + 1, HIDDEN);
      return;
    }
    // A bare rim grinds down: smaller and smaller as it wears
    const pi = physicsWheel(x, isFront);
    const rimScale = tyre.rim ? Math.min(1, (WR[pi] - physics.tyreSink[pi]) / (WR[pi] * 0.62)) : 1, sizeK = WR[pi] / WHEEL_RADIUS;
    wheelScale.set(WHEEL_WIDTHS[i], rimScale * sizeK, rimScale * sizeK);
    // The rim's face (with its spokes and wheel nuts) points out on both
    // sides: the right-hand wheels are the same rim turned round
    const turnRound = x < 0;
    // A crash-bent corner: the wheel knocked out of line (toe) and leaning
    // (camber), and sagging in towards the car
    const sd = physics.suspDamage ? physics.suspDamage[pi] : 0;
    const toe = physics.wheelBend ? physics.wheelBend[pi] * 3 : 0;
    const camber = -Math.sign(x) * sd * 0.28;
    if (sd > 0) { wheelPos.x -= Math.sign(x) * 0.05 * sd; wheelPos.y -= 0.03 * sd; }
    // the tuning sheet's camber (the top leaning in) and toe (pointing in)
    const look = physics.spec.look, cam = look ? (isFront ? look.camF : look.camR) : 0, toeT = (look ? (isFront ? look.toeF : look.toeR) * 2 : 0) + (isFront ? ((physics.spec.toeFront || 0) + (physics.dasToe || 0)) * 4 : 0);   // (and the set-up toe, and dual-axis steering's, shown larger so it can be seen)
    const yawBent = (isFront ? steer : 0) + toe - Math.sign(x) * toeT;
    // the caliper: steers with the wheel, but doesn't spin
    wheelEuler.set(0, yawBent, camber);
    wheelRot.setFromEuler(wheelEuler);
    // (the tuned camber: the whole wheel leant about its own forward line, so it leans steadily as it turns)
    if (cam) wheelRot.premultiply(_camQ.setFromAxisAngle(_camAx.set(Math.sin(yawBent), 0, Math.cos(yawBent)), Math.sign(x) * cam));
    wheelMatrix.compose(wheelPos, wheelRot, ONE);
    carModel.calipers.setMatrixAt(i, wheelMatrix);
    // A bent rim: the wheel wobbles as it turns, and it's out of round (a
    // flat in it, going round with it)
    const dent = tyre.rimDent || 0, ang0 = physics.w4 ? physics.w4.angle[pi] : spin;
    const yawW = yawBent + dent * 0.1 * Math.sin(ang0), camW = camber + dent * 0.07 * Math.cos(ang0);
    if (dent > 0) wheelScale.y *= 1 - 0.1 * dent;
    for (let k = 0; k < 2; k++) {
      // (each wheel turns at its own speed: a locked wheel stops, a spinning one blurs)
      const turned = (physics.w4 ? physics.w4.angle[pi] : spin) + k * Math.PI / 2;
      wheelEuler.set(turnRound ? -turned : turned, yawW + (turnRound ? Math.PI : 0), camW);
      wheelRot.setFromEuler(wheelEuler);
      if (cam) { const yw = yawW + (turnRound ? Math.PI : 0); wheelRot.premultiply(_camQ.setFromAxisAngle(_camAx.set(Math.sin(yw), 0, Math.cos(yw)), cam)); }
      wheelMatrix.compose(wheelPos, wheelRot, wheelScale);
      if (k === 0) {
        spinMatrix.makeRotationFromQuaternion(wheelRot);
        // The tyre reaches from the road up to its (possibly shrunken) top,
        // always round the hub, so the rim never pokes out of it: a
        // shredding tyre gets smaller all round, and the hub drops with it
        const outer = WR[pi] * shrink;
        const hubUp = Math.max(WR[pi] * 0.64, Math.min(outer, tyreHub[pi]));
        const tall = (hubUp + outer) / (2 * WHEEL_RADIUS) * (1 - 0.07 * dragSquat - (dragT ? 0.015 : 0));
        squashMatrix.makeScale(WHEEL_WIDTHS[i] * (1 + bulge * 0.35) * (tyre.blown ? 1 + (Math.random() - 0.5) * 0.06 : 1),
          tall, (1 + bulge * 0.6) * shrink * sizeK).multiply(spinMatrix);
        squashMatrix.setPosition(x, wheelPos.y + (outer - hubUp) / 2, z);
        carModel.tyres.setMatrixAt(i, squashMatrix);
        tyreLooks.setMatrixAt(i, squashMatrix);
        carModel.rims.setMatrixAt(i, wheelMatrix); carModel.blurs?.setMatrixAt(i, wheelMatrix);
        // the brake disc turns with the wheel, and glows when it's very hot
        const disc = carModel.discs[i];
        disc.visible = true;
        disc.matrix.compose(wheelPos, wheelRot, ONE);
        // (glowing from about 250 C: dark red, orange, then yellow-orange by 900 C, fading as the disc cools)
        const hot = Math.min(1, Math.max(0, ((physics.brakeTemp?.[pi] ?? 0) - 250) / 650));
        disc.material.emissiveIntensity = Math.pow(hot, 1.3) * 4.5;
        disc.material.emissive.setRGB(1, 0.05 + 0.55 * hot, 0.02 + 0.18 * hot * hot);
        // (and a soft glow round it, seen through and round the rim)
        const halo = brakeHalos[i];
        if (halo) {
          halo.visible = hot > 0.04;
          if (halo.visible) {
            halo.position.copy(wheelPos); halo.scale.setScalar(WHEEL_RADIUS * (IS_F1 ? 0.6 : 0.66) * (2.2 + hot)); halo.material.opacity = 0.45 * Math.pow(hot, 1.2);
            halo.material.color.setRGB(1, 0.25 + 0.5 * hot, 0.05 + 0.2 * hot * hot);
          }
        }
        // (very hot brakes under hard braking: a few embers thrown off the disc)
        if (hot > 0.55 && physics.accelX < -8 && Math.abs(physics.speedKmh) > 60 && Math.random() < (hot - 0.55) * 0.9) {
          carModel.car.localToWorld(_emberP.copy(wheelPos));
          debris.spawnRimSpark(_emberP, carVelocity, physics.heading, groundAt(_emberP.x, _emberP.z), false);
        }
      }
      carModel.spokes.setMatrixAt(i * 2 + k, wheelMatrix);
    }
  });
  carModel.tyres.instanceMatrix.needsUpdate = true;
  tyreLooks.update();
  carModel.rims.instanceMatrix.needsUpdate = true;
  if (carModel.blurs) { carModel.blurs.instanceMatrix.needsUpdate = true; carModel.blurs.visible = false; }   // (the wheel-blur smear: gone, it looked fake)
  carModel.spokes.instanceMatrix.needsUpdate = true;
  carModel.calipers.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------------
// BODY LEAN on deflated tyres
// Each corner wants its hub at (tyre radius - how far that tyre has sunk).
// A rigid body can't follow four separate heights, so it settles on the
// best-fitting plane: the low corner drops, and the opposite wheel lifts.
// ---------------------------------------------------------------------
const bodyLean = { heave: 0, roll: 0, pitch: 0 };
const slopeView = { pitch: 0, roll: 0 };   // the slope the car is sitting on, as drawn
const HUB_X = [TRACK_HALF, -TRACK_HALF, TRACK_HALF, -TRACK_HALF];   // FL FR RL RR (+x = left)
const HUB_Z = [FRONT_AXLE, FRONT_AXLE, REAR_AXLE, REAR_AXLE];

// The car sits on its suspension (physics.js): the body rises, dips,
// pitches and leans on its springs, and each wheel moves up and down
// under it to stay on the road (over bumps and kerbs, or when a flat tyre
// lets that corner drop).
const wheelLift = [0, 0, 0, 0];
function fitBodyToTyres(dt) {
  const body = physics.body;
  bodyLean.heave = body.heave;
  bodyLean.pitch = body.pitch;
  bodyLean.roll = body.roll;
  // THE TUNED RIDE HEIGHT: the body sits lower (or higher) on its wheels,
  // front and rear apart, so lower at the front it sits nose-down
  const look = physics.spec.look;
  if (look && (look.dF || look.dR)) {
    const pitch = (look.dR - look.dF) / (FRONT_AXLE - REAR_AXLE);
    bodyLean.heave += look.dF + pitch * FRONT_AXLE;
    bodyLean.pitch += pitch;
  }
  for (let i = 0; i < 4; i++) {
    wheelLift[i] = body.travel[i] - (look ? (i < 2 ? look.dF : look.dR) : 0);   // how far the wheel has moved up into the body (and the tuned height: a lowered body has its wheels further up into it)
    // how squashed each tyre must be to reach the road (flat tyres)
    const hubHeight = WR[i] - physics.tyreSink[i];
    tyreHub[i] = hubHeight;
    tyreSquash[i] = Math.max(0.62, Math.min(1, (hubHeight + WR[i]) / (2 * WR[i])));
  }
}

// ---------------------------------------------------------------------
// PUNCTURES: running over sharp engine debris can puncture a tyre.
// Each piece gets one chance per tyre, and gets kicked away when hit.
// ---------------------------------------------------------------------
const PUNCTURE_CHANCE = { chunk: 0.45, part: 0.5, cam: 0.3, piston: 0.15 };
const tyreContact = new THREE.Vector3();

function checkDebrisPunctures() {
  if (!debris.pieces.length || Math.hypot(physics.vx, physics.vy) < 1) return;
  for (let i = 0; i < 4; i++) {
    tyreContact.set(HUB_X[i], 0, HUB_Z[i]);
    carModel.car.localToWorld(tyreContact);
    for (const piece of debris.pieces) {
      if (piece.pos.y > 0.25) continue;
      const reach = piece.radius + 0.1;
      const dx = piece.pos.x - tyreContact.x, dz = piece.pos.z - tyreContact.z;
      if (dx * dx + dz * dz > reach * reach) continue;
      piece.hitBy = piece.hitBy || new Set();
      if (piece.hitBy.has(i)) continue;
      piece.hitBy.add(i);
      if (Math.random() < (PUNCTURE_CHANCE[piece.kind] ?? 0.3)) {
        physics.puncture(i, 1 / (20 + Math.random() * 25));   // goes flat in roughly 30-60 s
      }
      // The tyre flicks the piece away
      piece.resting = false;
      piece.rolling = false;
      piece.settling = false;
      piece.vel.x += carVelocity.x * 0.3 + (Math.random() - 0.5) * 2;
      piece.vel.z += carVelocity.z * 0.3 + (Math.random() - 0.5) * 2;
      piece.vel.y = 1 + Math.random() * 1.5;
    }
  }
}

// ---------------------------------------------------------------------
// BLOWOUTS: a burst tyre bangs, puffs rubber smoke and flings strips of
// tread. While it flaps it drops a trail of rubber crumbs (1-5% extra grip
// where they lie). Once it has shredded off (about 30 s of driving), the
// bare rim sparks along the road.
// ---------------------------------------------------------------------
const blowoutPending = [];             // wheels that just burst
const crumbGap = [0, 0, 0, 0];         // metres until each tyre drops its next crumb
const shredClock = [0, 0, 0, 0];
const sparkCarry = [0, 0, 0, 0];
const behindWheel = new THREE.Vector3();
function updateBlownTyres(dt) {
  const speed = Math.hypot(physics.vx, physics.vy);
  let sparked = false;
  for (let i = 0; i < 4; i++) {
    const t = physics.tyres[i];
    // (end each road scratch once that corner stops grinding)
    if (!((t.rim || t.detached) && speed > 0.3)) gouges.update('g' + i, 0, 0, 0);
    if (!t.blown && !blowoutPending.includes(i)) continue;
    tyreContact.set(HUB_X[i], 0, HUB_Z[i]);
    carModel.car.localToWorld(tyreContact);
    tyreContact.y = 0;
    // Sparks come off the back of the wheel (it turns forwards at the top,
    // backwards where it meets the road)
    behindWheel.set(HUB_X[i], 0, HUB_Z[i] - WHEEL_RADIUS * 1.1);
    carModel.car.localToWorld(behindWheel);

    // The bang: a puff of rubber smoke and a handful of big strips of tread
    const just = blowoutPending.indexOf(i);
    if (just >= 0) {
      blowoutPending.splice(just, 1);
      for (let k = 0; k < 14; k++) smoke.spawn(tyreContact, 0.9, carVelocity);
      for (let k = 0; k < 6; k++) shreds.fling(tyreContact, carVelocity, 1);
      crumbGap[i] = 0.3;
    }

    if (!t.rim && speed > 1.5) {
      // Flapping: a trail of rubber crumbs, and now and then a strip flung off
      crumbGap[i] -= speed * dt;
      if (crumbGap[i] <= 0) {
        skids.addCrumb(tyreContact.x + (Math.random() - 0.5) * 0.15, tyreContact.z + (Math.random() - 0.5) * 0.15,
          0.06 + Math.random() * 0.1, 0.2 + Math.random() * 0.8);
        crumbGap[i] = 0.25 + Math.random() * 0.5;
      }
      shredClock[i] -= dt * Math.min(1, speed / 10) * (1 - 0.7 * t.shred);
      if (shredClock[i] <= 0) {
        shreds.fling(tyreContact, carVelocity, 0.3);
        shredClock[i] = 0.4 + Math.random() * 0.8;
      }
      // The rim edge starts catching the road through the thinning rubber:
      // the odd spark at first, more and more as the tyre wears away
      sparkCarry[i] += (4 + 26 * t.shred) * Math.min(1, speed / 12) * dt;
      while (sparkCarry[i] >= 1) {
        debris.spawnRimSpark(behindWheel, carVelocity, physics.heading, groundAt(behindWheel.x, behindWheel.z));
        sparkCarry[i] -= 1;
        sparked = true;
      }
    } else if (t.detached) {
      // The wheel has come off: no more rim sparks. The bare frame grinds
      // along (you hear it), scoring a pale scrape into the road
      behindWheel.set(HUB_X[i] * 0.85, 0, HUB_Z[i] - 0.1);
      carModel.car.localToWorld(behindWheel);
      gouges.update('g' + i, behindWheel.x, behindWheel.z, speed > 0.3 ? 1 : 0);
    } else if (t.rim && speed > 0.3) {
      // A bare rim leaves no rubber: it scores a thin, pale scratch into the road
      gouges.update('g' + i, tyreContact.x, tyreContact.z, 1);
      // Glittery shavings ground off the rim, left lying on the road
      flakes.emit(i, tyreContact, speed, dt);
      // Bare rim: always a shower of sparks while it's moving, more the faster you go
      sparkCarry[i] += (20 + 60 * Math.min(1, speed / 15)) * (1 - 0.5 * rain.wetness) * dt;
      while (sparkCarry[i] >= 1) {
        debris.spawnRimSpark(behindWheel, carVelocity, physics.heading, groundAt(behindWheel.x, behindWheel.z));
        sparkCarry[i] -= 1;
        sparked = true;
      }
    }
  }
  if (sparked) debris.sparks.geometry.attributes.aSize.needsUpdate = true;
  shreds.update(dt);
}

// Gravel: each trip into the gravel trap has a 40% chance that a sharp stone
// gets into one of the tyres in it (a slow puncture). Dirt tyres are tougher:
// a quarter of the chance. A trip ends once the car has been out of the
// gravel for a second and a half.
const GRAVEL_PUNCTURE_CHANCE = 0.4;
let gravelTrip = null;     // { strikeIn: metres until the stone gets in (Infinity = not this time) }
let outOfGravel = 99;      // seconds since any tyre was last in the gravel
function checkGravelPunctures(dt) {
  const speed = Math.hypot(physics.vx, physics.vy);
  const inside = [];
  for (let i = 0; i < 4; i++) {
    tyreContact.set(HUB_X[i], 0, HUB_Z[i]);
    carModel.car.localToWorld(tyreContact);
    if (inGravel(tyreContact.x, tyreContact.z)) inside.push(i);
  }
  if (!inside.length) {
    outOfGravel += dt;
    if (outOfGravel > 1.5) gravelTrip = null;
    return;
  }
  outOfGravel = 0;
  if (!gravelTrip) {
    const chance = GRAVEL_PUNCTURE_CHANCE * (dirtTyres() ? 0.25 : 1);
    // If it's going to happen, it happens within the first few metres
    gravelTrip = { strikeIn: Math.random() < chance ? 0.5 + Math.random() * 3.5 : Infinity };
  }
  gravelTrip.strikeIn -= speed * dt;
  if (gravelTrip.strikeIn <= 0) {
    gravelTrip.strikeIn = Infinity;   // one per trip
    const healthy = inside.filter((i) => physics.tyres[i].leak === 0 && physics.tyres[i].pressure > 0);
    if (healthy.length) {
      const wheel = healthy[Math.floor(Math.random() * healthy.length)];
      physics.puncture(wheel, 1 / (25 + Math.random() * 30));   // goes flat in roughly 30-60 s
    }
  }
}

// A WHEEL COMES OFF once its bare rim has ground down far enough for the
// frame to touch the road: it breaks free and rolls away in the direction
// and at the speed the car was going
const wheelOffPending = [];
const hubWorld = new THREE.Vector3();
function releaseWheels() {
  while (wheelOffPending.length) {
    const { i, torn } = wheelOffPending.shift();
    hubWorld.set(HUB_X[i], WHEEL_RADIUS * 0.5, HUB_Z[i]);
    carModel.car.localToWorld(hubWorld);
    // (worn down to the rim, or torn off whole, tyre and all, in a crash)
    const worn = torn ? 1 : Math.min(1, (WHEEL_RADIUS - CATERHAM.frameSink * 0.85) / (WHEEL_RADIUS * 0.62));
    if (torn) {
      // bits of the suspension come away with it
      chipVel.set(0, 2, 0).addScaledVector(carVelocity, 0.6);
      for (let k = 0; k < 14; k++) chips.spawn({ x: hubWorld.x, z: hubWorld.z }, chipVel, 1);
      addPaintScratch(hubWorld, 0, 0);
    }
    // (torn off with its tyre still on, it keeps it: as bouncy as the air left in it)
    const t = physics.tyres[i], tyreOn = torn && !t.rim && !(t.blown && t.shred > 0.6);
    const wi = WHEELS.findIndex(([x, , , f]) => physicsWheel(x, f) === i);
    looseWheels[i].release(hubWorld, carVelocity, physics.heading, i % 2 === 0 ? 1 : -1, tyreOn ? 1 : worn, tyreOn ? { pressure: t.pressure, width: WHEEL_WIDTHS[wi] ?? 1, mat: carModel.tyres.material } : null);
    // a burst of sparks as it tears free
    for (let k = 0; k < 30; k++) debris.spawnRimSpark(hubWorld, carVelocity, physics.heading, groundAt(hubWorld.x, hubWorld.z));
    debris.sparks.geometry.attributes.aSize.needsUpdate = true;
    engineSound.playClunk();
  }
}

// ---------------------------------------------------------------------
// DRIVING
// ---------------------------------------------------------------------
const physics = new CarPhysics();
// (racing cars start on racing tyres: the road compounds are for road cars)
if (IS_F1 && TYRES[physics.tyreCompound]?.kind === 'road') physics.setTyres('RM');
tyreLooks.apply(physics.tyreCompound);
// Where the car starts (and goes back to on reset): at Sepang, on the start straight
function placeAtStart() {
  teleportGrace = 0.6;
  if (driverOut || driverDead) clearDriverOut();     // (back in his seat)
  if (!sepang) return;
  physics.x = sepang.start.x;
  physics.z = sepang.start.z;
  physics.heading = sepang.start.heading;
}
placeAtStart();

// Oil dripped by a badly damaged engine. Tyres on oil lose grip.
const oil = new OilSlicks(scene, { colour: 0xc4891f });   // (engine oil: honey-coloured when fresh, see below)
// Coolant: pink-red, watery, dripping from the radiator at the front
// (the TT-88 runs on plain water with an additive, like real racing cars: racing bans slippery
// glycol antifreeze, so its leaks are clear and less slippery; the Caterham's a road car
// underneath: orange antifreeze)
const coolant = new OilSlicks(scene, { colour: IS_F1 ? 0x8fa3ad : 0xe0791f, ahead: IS_F1 ? 0 : 1.45, slickGrip: IS_F1 ? 0.78 : 0.55, roughness: IS_F1 ? 0.02 : 0.05, metalness: IS_F1 ? 0.35 : 0.1, maxSegments: 900, maxPuddles: 60, flowSpeed: 6, flowTime: 15, amount: 0.6, evaporate: 0.012 });   // (runs like water; about 4.5 litres of it against 7 of oil, and it dries up in the heat)
// The engine oil's colour: honey-yellow when fresh, going brown then black
// the further you drive, and milky tan once coolant gets into it
const OIL_HONEY = new THREE.Color(0xc4891f), OIL_BROWN = new THREE.Color(0x4b2c12), OIL_BLACK = new THREE.Color(0x120e0b), OIL_MILKY = new THREE.Color(0xcbb08f);
function oilColourNow(out) {
  const km = physics.distance / 1000;
  out.copy(OIL_HONEY).lerp(OIL_BROWN, Math.min(1, Math.max(0, (km - 2) / 14)));
  if (km > 16) out.lerp(OIL_BLACK, Math.min(1, (km - 16) / 30));
  return out.lerp(OIL_MILKY, physics.oilMilky * 0.85);
}
// Rubber from skidding tyres. Oil wins if both are on the same spot.
const skids = new SkidMarks(scene, { tread: true });
// (which tread this car's tyres leave: 0 slicks, 1 grooved racing tyres, 2 road tyres)
const TREAD = IS_ROAD || !IS_F1 ? 2 : specForKind(CAR_KIND)?.grooved ? 1 : 0;
// Tyre tracks in the gravel: the same marks, in the gravel dust's shade
const gravelTrails = new SkidMarks(scene, {
  maxSegments: Q(800, 1600), tyreWidth: 0.17, rubberBonus: 0,
  threshold: 0.05, height: 0.006, base: 0xa88c5f, mark: 0x8a7049, tread: true,
});
// ...and in the grass: dark brown, where the tyres have pressed it into the earth
const grassTrails = new SkidMarks(scene, {
  maxSegments: Q(800, 1600), tyreWidth: 0.18, rubberBonus: 0,
  threshold: 0.05, height: 0.006, base: 0x4a3b28, mark: 0x33261a, tread: true,
});
// The heavy's track marks: the imprint of the track's cleats, two to each
// piece, laid evenly (faint scuffs on tarmac, deep prints in the grass
// and gravel)
function cleatPattern() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.35)';          // the pressed band of the track
  g.fillRect(0, 0, 32, 64);
  g.fillStyle = 'rgba(255,255,255,1)';             // two cleats across it
  g.fillRect(1, 6, 30, 11);
  g.fillRect(1, 38, 30, 11);
  g.clearRect(14, 0, 4, 64);                       // the gap down the middle (the guide horns)
  g.fillStyle = 'rgba(255,255,255,0.2)';
  g.fillRect(14, 0, 4, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const cleats = cleatPattern();
const TRACK_STEP = 0.27;   // two links of the heavy's track
const trackMarks = {
  tarmac: new SkidMarks(scene, { maxSegments: Q(1200, 3000), tyreWidth: 0.43, rubberBonus: 0, threshold: 0.05, height: 0.0035, base: 0x4a4d50, mark: 0x26272a, step: TRACK_STEP, pattern: cleats }),
  grass: new SkidMarks(scene, { maxSegments: Q(1200, 3000), tyreWidth: 0.43, rubberBonus: 0, threshold: 0.05, height: 0.007, base: 0x4a3b28, mark: 0x2c2116, step: TRACK_STEP, pattern: cleats }),
  gravel: new SkidMarks(scene, { maxSegments: Q(800, 2000), tyreWidth: 0.43, rubberBonus: 0, threshold: 0.05, height: 0.007, base: 0xa88c5f, mark: 0x7d6442, step: TRACK_STEP, pattern: cleats }),
};
const trackWorld = new THREE.Vector3();
function layTrackMarks(speed) {
  // turning on the spot (or sharply) drags the tracks sideways: darker scuffs
  const scrub = Math.min(1, Math.abs(physics.yawRate) * 1.2);
  for (const side of [1, -1]) {
    trackWorld.set(side * 0.88, 0, -0.12);
    carModel.car.localToWorld(trackWorld);
    const id = side > 0 ? 'trackL' : 'trackR';
    const moving = speed > 0.2 || scrub > 0.15;
    const onGravel = inGravel(trackWorld.x, trackWorld.z);
    const onGrass = !onGravel && grass.contains(trackWorld.x, trackWorld.z);
    const soft = onGravel || onGrass || surfaceAt(trackWorld.x, trackWorld.z) === 'grass';
    trackMarks.tarmac.update(id, trackWorld.x, trackWorld.z, moving && !soft ? 0.25 + 0.6 * scrub : 0);
    trackMarks.grass.update(id, trackWorld.x, trackWorld.z, moving && soft && !onGravel ? 0.75 + 0.25 * scrub : 0);
    trackMarks.gravel.update(id, trackWorld.x, trackWorld.z, moving && onGravel ? 0.75 + 0.25 * scrub : 0);
    // the whole width of the track flattens the grass
    if (moving && onGrass) {
      const lx = Math.cos(physics.heading), lz = -Math.sin(physics.heading);
      for (const o of [-0.15, 0, 0.15]) grass.flatten(trackWorld.x + lx * o, trackWorld.z + lz * o, 0.12);
    }
  }
}

// Strips of tread flung off a blown tyre (they land as crumbs of rubber)
const shreds = new TyreShreds(scene, skids, { max: Q(40, 60) });
// What's under a tyre: 'gravel', 'grass', 'soil' (see SURFACES in
// physics.js) or 'tarmac'. There's a gravel trap and a grass patch so far.
// (Sepang also has kerbs: grippy like tarmac when dry, slippery when wet)
const surfaceAt = sepang ? sepang.surfaceAt
  : (x, z) => (inGravel(x, z) ? 'gravel' : grass.contains(x, z) || onIsland(x, z) ? 'grass' : 'tarmac');
const dirtTyres = () => TYRES[physics.tyreCompound].kind === 'dirt';
// IN THE WET: grip depends on how much water each tyre can clear away.
// Every second, a tyre has to push aside (water depth x tyre width x speed)
// litres of water. Its tread grooves can clear DRAIN litres a second; if
// more water arrives than it can clear, the tyre starts riding up on the
// water (aquaplaning) and loses grip. So slicks (no grooves) only cope
// slowly on a damp track, road tyres handle a wet road but not deep
// puddles at speed, and full wets clear even big puddles.
// Also, rubber on a wet surface grips a little less anyway (WET_RUBBER).
const DRAIN = {                       // litres per second
  RS: 2.5, RM: 2.5, RH: 2.5,
  SS: 18, SM: 20, SH: 21, CS: 22, CM: 23, CH: 24,
  IM: 38, W: 68, DIRT: 22, SNOW: 25,
};
const WET_RUBBER = { slick: 0.22, road: 0.1, wet: 0.03, dirt: 0.1, snow: 0.07 };
const TYRE_WIDTH = 0.195;              // metres
const tyreKind = () => TYRES[physics.tyreCompound].kind;
// How deep the water is at a point, in metres
function waterDepth(x, z) {
  const film = (0.4 * rain.wetness + 0.3 * rain.intensity) / 1000;   // a thin film over the whole track
  const puddle = rain.puddleAt(x, z);
  return film + (puddle > 0 ? (2 + 6 * puddle) / 1000 : 0);           // puddles: 2-8 mm
}
// Share of grip left in the water at a point (1 = as good as dry)
function wetGrip(x, z) {
  const depth = waterDepth(x, z);
  if (depth <= 0) return 1;
  const speed = Math.hypot(physics.vx, physics.vy);
  const litres = depth * TYRE_WIDTH * speed * 1000;                    // water to clear each second
  const over = litres / (DRAIN[physics.tyreCompound] ?? 16);          // >1: more than the tread can clear
  const aquaplane = THREE.MathUtils.smoothstep(over, 0.5, 2.2);
  const deep = Math.min(1, rain.puddleAt(x, z) * 1.5);
  const rubber = 1 - WET_RUBBER[tyreKind()] * Math.min(1, rain.wetness + rain.puddleAt(x, z));
  // standing water always takes some grip, even slowly (the tyre has to wade through it)
  const wading = 1 - 0.18 * deep;
  return rubber * wading * (1 - (0.5 + 0.35 * deep) * aquaplane);
}
physics.surfaceGrip = (x, z) => {
  const surface = surfaceAt(x, z);
  const wet = rain.wetness;
  const kind = tyreKind();
  if (surface !== 'tarmac') {
    let g = physics.surfaceGripFor(surface) * (1 - 0.22 * wet);    // wet grass and gravel: slipperier
    if (surface === 'grass') {
      const mud = rain.mudAt(x, z);
      if (mud > 0) g *= kind === 'dirt' ? 1 - 0.25 * mud : 1 - 0.55 * mud;   // mud: like ice for slicks
    }
    return g;
  }
  const g = wetGrip(x, z);
  const onOil = Math.min(oil.gripAt(x, z), coolant.gripAt(x, z));   // (coolant is slippery too)
  return g * (onOil < 1 ? onOil : skids.gripAt(x, z)) * (racing ? racing.rubberGrip(x, z) : 1);   // (old rubber: a touch more grip)
};
// THE ROAD'S SHAPE under each wheel (for the suspension): tarmac isn't
// perfectly flat, so there are very gentle swells and small ripples a few
// millimetres high; kerbs stand 2-3 cm proud with a ripple you feel through
// the car; grass and gravel are lumpy; at Sepang the grass is 4 cm below
// the track, so dropping a wheel off the edge drops that corner; and
// sausage kerbs are 22 cm humps the wheels ride up over.
const ROAD_BUMP = (x, z) => 0.0035 * Math.sin(x * 0.83 + z * 0.37) * Math.sin(z * 0.91 - x * 0.21)
  + 0.0016 * Math.sin(x * 3.1 + 1.3) * Math.sin(z * 2.7 + 0.4) + 0.0007 * Math.sin(x * 9.7) * Math.sin(z * 8.3);
const sausageCells = new Map();
for (const sk of sepang?.sausages || []) {
  const key = `${Math.floor(sk.x / 2)},${Math.floor(sk.z / 2)}`;
  if (!sausageCells.has(key)) sausageCells.set(key, []);
  sausageCells.get(key).push({ x: sk.x, z: sk.z, fx: Math.sin(sk.heading), fz: Math.cos(sk.heading) });
}
function sausageHeight(x, z) {
  const cx = Math.floor(x / 2), cz = Math.floor(z / 2);
  let best = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const list = sausageCells.get(`${cx + dx},${cz + dz}`);
    if (!list) continue;
    for (const sk of list) {
      const rx = x - sk.x, rz = z - sk.z;
      const along = rx * sk.fx + rz * sk.fz, across = rx * sk.fz - rz * sk.fx;
      if (Math.abs(along) < 0.9 && Math.abs(across) < 0.22) best = Math.max(best, Math.sqrt(0.0484 - across * across));
    }
  }
  return best;
}
physics.groundHeight = groundAt;
physics.roadHeight = (x, z) => {
  const surface = surfaceAt(x, z);
  const bump = ROAD_BUMP(x, z);
  if (surface === 'kerb') return 0.032 + 0.006 * Math.sin((x + z) * 6) + bump + (sausageCells.size ? sausageHeight(x, z) : 0);
  if (surface === 'grass') return (SEPANG ? sepang.groundY : 0) + 4 * bump + 0.006 * Math.sin(x * 5.3) * Math.sin(z * 4.9) + (sausageCells.size ? sausageHeight(x, z) : 0);
  if (surface === 'gravel') return 3 * bump + 0.008 * Math.sin(x * 7.1 + z * 2) * Math.sin(z * 6.7);
  return bump + (sausageCells.size ? sausageHeight(x, z) : 0);
};
// Loose ground also drags the tyres back as they plough through it (mud
// most of all), and so does deep water
physics.surfaceDrag = (x, z) => {
  const surface = surfaceAt(x, z);
  let d = physics.surfaceDragFor(surface);
  if (surface === 'grass') d += 0.16 * rain.mudAt(x, z) + 0.03 * rain.wetness;
  if (surface === 'tarmac') d += 0.06 * rain.puddleAt(x, z);
  return d;
};
// Tyre wear in the wet: rain cools the tyres, so they all wear slower; wet
// tyres on a dry track overheat and wear much faster
// (and the rain cools them: see tyre temperatures in physics.js)
physics.wearScale = () => {
  const wet = rain.wetness;
  return tyreKind() === 'wet' ? 1 - 0.6 * wet : 1 - 0.55 * wet;
};

// Tyre smoke, puffed from each tyre's contact patch when it loses traction
const smoke = new TyreSmoke(scene, { maxParticles: QUALITY.smokeParticles, puffsPerSecond: QUALITY.smokeRate });
smoke.setViewport(renderer.domElement.height, camera.fov);

// Thick dark grey smoke pouring from the engine bay once the engine blows
// (small puffs that rise fast and drift off on a breeze, so a stopped car
// trails a column of smoke instead of sitting inside a cloud)
const engineSmoke = new TyreSmoke(scene, {
  maxParticles: Q(200, 320), puffsPerSecond: Q(22, 34),
  color: 0x3a3a3c, thickness: 2.2, sizeScale: 0.5, rise: 3.4, lifeScale: 1.5,
  wind: { x: 1.1, z: 0.6 },
});
engineSmoke.setViewport(renderer.domElement.height, camera.fov);
// The heavy's diesel exhaust: a light grey haze at idle, and a thick black
// puff when you floor it (more fuel than the turbo has air for yet)
const dieselSmoke = new TyreSmoke(scene, {
  maxParticles: Q(160, 260), puffsPerSecond: Q(26, 40),
  color: 0x1b1b1c, thickness: 2.4, sizeScale: 0.42, rise: 1.6, lifeScale: 1.3,
  wind: { x: 1.1, z: 0.6 },
});
dieselSmoke.setViewport(renderer.domElement.height, camera.fov);
let dieselBoost = 0;              // how much air the turbo is giving (lags the throttle)
const exhaustWorld = new THREE.Vector3();

// --- Crash damage you can see: a crumpled nose and tail, scratches down
// the sides from scraping along walls, steam from a holed or boiling
// radiator, and fire ---
const steam = new TyreSmoke(scene, {
  maxParticles: Q(160, 260), puffsPerSecond: Q(16, 24),
  color: 0xeef1f4, thickness: 1.2, sizeScale: 0.4, rise: 2.4, lifeScale: 0.8,
  wind: { x: 1.1, z: 0.6 }, carry: 0.5,
});
steam.setViewport(renderer.domElement.height, camera.fov);
// Flames: bright puffs that add light, shoot up and shrink away, with a
// hotter yellow core
const flames = new TyreSmoke(scene, {
  maxParticles: Q(160, 280), puffsPerSecond: Q(40, 64),
  color: 0xff5a14, thickness: 2.4, sizeScale: 0.75, rise: 3.4, lifeScale: 0.24,
  wind: { x: 0.8, z: 0.4 }, carry: 0.7, glow: true, shrink: true,
});
flames.setViewport(renderer.domElement.height, camera.fov);
const flameCore = new TyreSmoke(scene, {
  maxParticles: Q(100, 180), puffsPerSecond: Q(30, 48),
  color: 0xffc640, thickness: 2.2, sizeScale: 0.42, rise: 2.6, lifeScale: 0.16,
  wind: { x: 0.8, z: 0.4 }, carry: 0.7, glow: true, shrink: true,
});
flameCore.setViewport(renderer.domElement.height, camera.fov);
// The fire's flickering orange glow on the car and the ground (not on
// phones: an extra light costs every surface some drawing time)
// Coolant bursting out of a holed radiator: a quick pink spray
const coolantMist = new TyreSmoke(scene, {
  maxParticles: Q(120, 200), puffsPerSecond: Q(60, 90),
  color: 0xf06090, thickness: 1.6, sizeScale: 0.32, rise: 0.6, lifeScale: 0.45,
  wind: { x: 0.8, z: 0.4 }, carry: 0.6,
});
coolantMist.setViewport(renderer.domElement.height, camera.fov);
let coolantBurst = 0;      // seconds of spray left
const fireLight = GFX_LOW ? null : new THREE.PointLight(0xff7a2a, 0, 10, 2);
if (fireLight) scene.add(fireLight);
const RADIATOR = IS_F1 ? new THREE.Vector3(0.52, 0.3, 0.5) : new THREE.Vector3(0, 0.42, 1.5);   // (the TT-88's radiators: in the sidepods, steam from the left one's mouth)
const radiatorWorld = new THREE.Vector3();

// --- DENTS: each hit pushes the body in around where it struck, deepest
// in the middle and fading out (with a little wrinkling, like crumpled
// metal). The body keeps its original shape, and every panel is reshaped
// from it and the list of dents, so the dents add up and a reset undoes
// them. The grille, headlights and tail lights move with the metal
// around them. (Car's own space: x = left, z = forward.)
const dents = [];
const fireWorld = new THREE.Vector3();
const crashFireWorld = new THREE.Vector3();   // (where the flames are: the engine bay, or a burning brake)
const _off = new THREE.Vector3();
function dentOffset(x, y, z, out) {
  out.set(0, 0, 0);
  for (const d of dents) {
    const dx = x - d.x, dy = y - d.y, dz = z - d.z;
    const f = Math.exp(-(dx * dx + dy * dy + dz * dz) / (d.r * d.r));
    if (f < 0.01) continue;
    // (a broad, gentle unevenness over the dent, a few tens of cm across: the
    // smooth bodies are finely meshed, and a fine ripple turned them into spikes)
    const wrinkle = 1 + 0.15 * Math.sin(x * 9 + d.seed) * Math.sin(y * 7 + d.seed * 1.7) * Math.sin(z * 8 + d.seed * 0.6);
    out.x += d.dx * d.depth * f * wrinkle;
    out.y += d.dy * d.depth * f * wrinkle - 0.25 * d.depth * f * f;      // the crumple sags a little
    out.z += d.dz * d.depth * f * wrinkle;
  }
  const l = out.length();
  if (l > 0.95) out.multiplyScalar(0.95 / l);                                 // metal only goes so far (a big crash pushes the front right in)
  if (crushFrame) return crushFrame.offset(x, y, z, out);                    // (a car with a crush frame: it does the rest)
  // AN F1 NOSE HIT HEAD ON: it's a crash structure, and it concertinas.
  // The tip's pushed straight back, the rest of the nose folding up
  // behind it in wrinkles, bulging out a little as it goes, down to the
  // tub (which doesn't give)
  if (noseCrush > 0 && z > NOSE_BASE) {
    const k = Math.min(1, (z - NOSE_BASE) / (NOSE_TIP - NOSE_BASE)), c = Math.min(noseCrush, (NOSE_TIP - NOSE_BASE) * 0.85);
    const crumple = Math.min(1, c / 0.25) * Math.sin(Math.PI * k);
    out.z -= c * k * k * (3 - 2 * k) * 0.6 + c * k * 0.4;
    out.y += Math.sin(z * 16 + 1.3) * 0.014 * crumple - 0.03 * c * k;               // (folds a hand's width apart)
    out.x += x * 0.35 * crumple * Math.min(1, c) + Math.sin(z * 16 + 0.4) * 0.006 * crumple * Math.sign(x);
  }
  // TOO BIG A HIT FOR THE FRONT (the road cars): once the front's folded up all it can, the rest goes on
  // into the next part: the scuttle and the screen's pillars pushed back, the roof buckling up over him,
  // fading out a metre behind the screen's foot; everything ahead of that carried back with it
  if (IS_ROAD && noseCrush > 0) {
    const ex = Math.min(0.35, noseCrush - (NOSE_TIP - NOSE_BASE) * 0.85);
    if (ex > 0 && z > NOSE_BASE - 1) {
      const k2 = Math.min(1, (z - (NOSE_BASE - 1)) / 1);
      out.z -= ex * k2 * k2 * (3 - 2 * k2);
      if (z < NOSE_BASE + 0.2 && y > 0.55) out.y += Math.sin(Math.PI * k2) * ex * 0.35 * Math.min(1, (y - 0.55) / 0.3);
      out.x += x * 0.12 * ex * Math.sin(Math.PI * k2);
    }
  }
  // A ROAD CAR HIT FROM BEHIND: the bumper pushed in and bowed, the tail folding up behind it in wrinkles, the boot
  // lid or hatch buckling up into a peak, the back panels bulging out a little, fading out about 70 cm in
  if (IS_ROAD && tailCrush > 0) {
    const TT = tailTip(), TB = TT + 0.75;
    if (z < TB) { const k = Math.min(1, (TB - z) / (TB - TT)), c = tailCrush, crumple = Math.min(1, c / 0.2) * Math.sin(Math.PI * k);
      out.z += c * k * k * (3 - 2 * k) * 0.6 + c * k * 0.4;
      out.y += Math.sin(z * 16 + 0.7) * 0.012 * crumple + (y > 0.6 ? c * 0.3 * Math.sin(Math.PI * k) * Math.min(1, (y - 0.6) / 0.3) : 0);
      out.x += x * 0.22 * crumple * Math.min(1, c * 2); }
  }
  return out;
}
let tailCrush = 0, tailLamps = 0, _tailTip = null;   // (m the tail's been pushed in; its lamps: 0 whole, 1 cracked and flickering, 2 broken)
function tailTip() { if (_tailTip != null) return _tailTip; let m = 0; for (const p of carModel.crush?.panels || []) { const o = bodyOriginals.get(p); const co = p.userData.carOffset; if (!o) continue; for (let i = 2; i < o.length; i += 3) m = Math.min(m, p.position.z + (co ? co.z : 0) + o[i] * (p.scale.z || 1)); } return (_tailTip = m < -1 ? m : -2.0); }
let noseCrush = 0;                                     // (m the F1 nose has been pushed back)
// THE CRUSH FRAME (softbody.js): the full soft-body crush, a fine lattice of
// points (about every 17 cm) through the whole car, its metal creasing and
// folding as it's squeezed. Heavy, so it's a setting ("Detailed crush", on
// the cars that have one: the TT-05 first); off, the car dents the old way.
let detailCrush = false;
try { detailCrush = localStorage.getItem('tracktester-crush') === 'full'; } catch (e) { /* storage blocked */ }
const makeCrushFrame = () => new CrushFrame({
  min: [-0.95, 0.05, -2.1], max: [0.95, 1.05, 2.9], n: [12, 7, 30], steps: 10, iters: 4, buckle: 0.3,
  rigid: (x, y, z) => z > -0.45 && z < 0.85 && Math.abs(x) < 0.4,                 // (the tub: carbon, as good as unbreakable)
  soft: (x, y, z) => (z > 1.2 ? 1 : z > 0.85 ? 0.6 : z < -1.4 ? 0.55 : Math.abs(x) > 0.4 ? 0.45 : 0.1),   // (the nose crumples; the pods, the back, give some)
});
let crushFrame = IS_F05 && detailCrush ? makeCrushFrame() : null;
function setDetailCrush(on) {
  detailCrush = on;
  try { localStorage.setItem('tracktester-crush', on ? 'full' : 'simple'); } catch (e) { /* storage blocked */ }
  if (!IS_F05) return;
  crushFrame = on ? makeCrushFrame() : null;
  clearDents();                                                               // (starts fresh, the new way)
}
const NOSE_TIP = CAR_KIND === 'e20' ? 2.87 : CAR_KIND === 'f04' ? 2.59 : IS_F91 ? 2.66 : IS_F78 ? 2.32 : IS_F76 ? 2.07 : IS_F72 ? 2.3 : IS_F20 ? 3.05 : IS_F05 ? 2.76 : IS_F94 ? 2.63 : IS_P70 ? 2.13 : IS_P91 ? 2.36 : IS_R90 ? 2.08 : IS_R99 ? 1.99 : IS_R91 ? 2.17 : IS_R85 ? 2.0 : 2.52, NOSE_BASE = IS_F76 ? 1.3 : IS_F72 ? 1.3 : IS_F20 ? 1.4 : IS_F05 ? 1.25 : IS_F94 ? 1.2 : IS_P70 ? 1.45 : IS_P91 ? 1.6 : IS_R90 ? 1.1 : IS_R99 ? 1.0 : IS_R91 ? 1.05 : IS_R85 ? 0.75 : 1.15;   // (the road cars: the whole front gives, back to the windscreen's foot)
const bodyOriginals = new Map();
// (each panel's box on the car, so a hit only reshapes the panels it reaches)
const panelBoxes = new Map();
function panelBox(m, orig) {
  let b = panelBoxes.get(m);
  if (b) return b;
  const sx = m.scale.x || 1, sy = m.scale.y || 1, sz = m.scale.z || 1;
  b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < orig.length; i += 3) {
    const co = m.userData.carOffset, x = m.position.x + (co ? co.x : 0) + orig[i] * sx, y = m.position.y + (co ? co.y : 0) + orig[i + 1] * sy, z = m.position.z + (co ? co.z : 0) + orig[i + 2] * sz;
    if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (z < b[2]) b[2] = z;
    if (x > b[3]) b[3] = x; if (y > b[4]) b[4] = y; if (z > b[5]) b[5] = z;
  }
  panelBoxes.set(m, b);
  return b;
}
// HEADLIGHTS BROKEN: hit hard enough there, a lamp's glass shatters (it goes dark, its beam
// out, bits of glass scattered); harder still, the whole lamp's torn off and thrown
function lampSide(m) { return Math.sign(m.userData.side ?? m.userData.base?.x ?? m.position.x) || 1; }
// A LAMP'S OWN DAMAGE, before it breaks outright: a light knock cracks its glass (it flickers and
// dims, a crack across it); on a pop-up, the hit can also bend its lid askew, and snap the arm that
// raises it, so it stays wherever it was then, up or down, and no longer answers the switch
function lampKnock(m, n) {
  const pv = m.parent?.userData?.up !== undefined ? m.parent : null;
  if (n > 0.025 && !m.userData.cracked) {
    m.userData.cracked = true;
    m.traverse((o) => { if (o.userData?.lens && o.material) { o.userData.mat0 ??= o.material; o.material = o.material.clone(); o.material.color.multiplyScalar(0.8); o.material.roughness = 0.5; } });
    engineSound.playClunk?.();
  }
  if (pv && n > 0.04 && !pv.userData.stuck && Math.random() < 0.6) pv.userData.stuck = true;
  if (pv && n > 0.05) { pv.userData.bend = Math.min(0.5, n * 1.6); pv.rotation.z = (pv.userData.side ?? 1) * pv.userData.bend * 0.5; pv.rotation.y = -pv.userData.bend * 0.3; }
}
function lampDamage(m, n) {
  lampKnock(m, n);
  if (n > 0.07 && !m.userData.broken) {
    m.userData.broken = true;
    m.traverse((o) => { if (o.userData?.lens) o.visible = false; });
    const b = lampSide(m) > 0 ? carModel.beam : carModel.beam2; if (b) { b.userData.dead = true; b.intensity = 0; }
    m.updateMatrixWorld(true); const at = m.getWorldPosition(new THREE.Vector3());
    chipVel.set(0, 1.5, 0).addScaledVector(carVelocity, 0.5);
    for (let k = 0; k < 14; k++) chips.spawn({ x: at.x + (Math.random() - 0.5) * 0.2, z: at.z + (Math.random() - 0.5) * 0.2 }, chipVel, 1);
    engineSound.playClunk?.();
  }
  if (n > 0.2 && !m.userData.gone) {
    m.userData.gone = true; m.userData.home ??= m.parent;   // (where it hangs: a pop-up's lamp on its hinge)
    m.updateMatrixWorld(true); scene.attach(m);
    const s = lampSide(m), lx = Math.cos(physics.heading), lz = -Math.sin(physics.heading);
    const v = new THREE.Vector3().copy(carVelocity).multiplyScalar(0.6).add(new THREE.Vector3(lx * s * 2 + (Math.random() - 0.5) * 2, 2 + Math.random() * 2, lz * s * 2 + (Math.random() - 0.5) * 2));
    flyingParts.push({ obj: m, v, w: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 12), rest: false, lamp: true });
  }
}
// (mended: the lamps back on, whole and lit)
function mendLamps() {
  for (const m of carModel.crush?.lamps || []) {
    if (m.userData.gone) { const i = flyingParts.findIndex((p) => p.obj === m); if (i >= 0) flyingParts.splice(i, 1); (m.userData.home || carModel.car).add(m); m.userData.gone = false; }   // (back where it hung, on its hinge if it's a pop-up's)
    if (m.userData.base) m.position.copy(m.userData.base);
    if (m.userData.rot0) m.rotation.copy(m.userData.rot0);
    if (m.userData.broken) { m.userData.broken = false; m.traverse((o) => { if (o.userData?.lens) o.visible = true; }); }
    if (m.userData.cracked) { m.userData.cracked = false; m.traverse((o) => { if (o.userData?.mat0) { o.material.dispose(); o.material = o.userData.mat0; delete o.userData.mat0; } }); }
    const pv = m.parent?.userData?.up !== undefined ? m.parent : null;
    if (pv) { pv.userData.wait = 0; pv.userData.stuck = false; pv.userData.bend = 0; pv.rotation.y = pv.rotation.z = 0; pv.scale.set(1, 1, 1); if (pv.userData.base) pv.position.copy(pv.userData.base); }
  }
  for (const b of [carModel.beam, carModel.beam2]) if (b) b.userData.dead = false;
  setLights(lightsMode);
}
// reach: [minX, minY, minZ, maxX, maxY, maxZ] of the car the hit can have moved (none: all of it)
function reshapeBody(reach) {
  for (const m of carModel.crush.panels) {
    if (m.userData.debris) continue;                  // (broken off and lying about: not part of the car any more)
    const pos = m.geometry.attributes.position;
    if (!pos || !pos.array) continue;
    let orig = bodyOriginals.get(m);
    if (!orig) { orig = Float32Array.from(pos.array); bodyOriginals.set(m, orig); }
    if (reach) { const b = panelBox(m, orig); if (b[3] < reach[0] || b[0] > reach[3] || b[4] < reach[1] || b[1] > reach[4] || b[5] < reach[2] || b[2] > reach[5]) continue; }
    const a = pos.array, sx = m.scale.x || 1, sy = m.scale.y || 1, sz = m.scale.z || 1;
    // (a part hung on something inside the car, a pop-up's lid or lamp: where it sits in the car's own frame)
    const co = m.userData.carOffset, ox = m.position.x + (co ? co.x : 0), oy = m.position.y + (co ? co.y : 0), oz = m.position.z + (co ? co.z : 0);
    const style = m.userData.crushStyle || (co ? 'popup' : null);
    // (a pop-up's lid or lamp is a solid part on its hinge: never reshaped point by point, which flattened it
    // to a sheet; the whole of it moved as one by the dent at its middle, still turning about its pivot)
    if (co) {
      m.userData.mid ??= (() => { let x = 0, y = 0, z = 0; for (let i = 0; i < orig.length; i += 3) { x += orig[i]; y += orig[i + 1]; z += orig[i + 2]; } const k = 3 / orig.length; return [x * k, y * k, z * k]; })();
      const [cx, cy, cz] = m.userData.mid;
      dentOffset(ox + cx * sx, oy + cy * sy, oz + cz * sz, _off);
      if (IS_ROAD && noseCrush > 0) crushStyleOffset(style, ox + cx * sx, oy + cy * sy, oz + cz * sz, _off);
      for (let i = 0; i < pos.count; i++) { a[i * 3] = orig[i * 3] + _off.x / sx; a[i * 3 + 1] = orig[i * 3 + 1] + _off.y / sy; a[i * 3 + 2] = orig[i * 3 + 2] + _off.z / sz; }
      pos.needsUpdate = true; m.geometry.computeBoundingSphere?.(); continue;
    }
    for (let i = 0; i < pos.count; i++) {
      const lx = orig[i * 3], ly = orig[i * 3 + 1], lz = orig[i * 3 + 2];
      dentOffset(ox + lx * sx, oy + ly * sy, oz + lz * sz, _off);
      if (IS_ROAD && noseCrush > 0) crushStyleOffset(style, ox + lx * sx, oy + ly * sy, oz + lz * sz, _off);
      a[i * 3] = lx + _off.x / sx; a[i * 3 + 1] = ly + _off.y / sy; a[i * 3 + 2] = lz + _off.z / sz;
    }
    pos.needsUpdate = true;
    smoothNormals(m.geometry);
    m.geometry.computeBoundingSphere?.();
  }
  // (a one-sheet skin: its pieces' shading shared again where they meet)
  if (carModel.car.userData.skinSheet) weldNormals(carModel.car.userData.skinSheet, 0.5);
  // Parts carried on the metal
  const c = carModel.crush;
  const carried = [c.grille, ...c.lamps, ...c.tail];
  for (const m of carried) {
    m.userData.base ??= m.position.clone();
    dentOffset(m.userData.base.x, m.userData.base.y, m.userData.base.z, _off);
    m.position.copy(m.userData.base).add(_off);
  }
  // the headlamps also get knocked askew, each its own way
  c.lamps.forEach((m, i) => {
    if (m.userData.gone) return;
    m.userData.base ??= m.position.clone();
    // (where it sits in the car: a pop-up's lamp hangs on its pivot, so that's where the dent's felt)
    const pv = m.parent?.userData?.up !== undefined ? m.parent : null, at = pv ? pv.position : m.userData.base;
    const side = i === 0 ? -1 : 1, n = Math.min(0.4, dentOffset(at.x, at.y, at.z, _off).length());
    m.userData.rot0 ??= m.rotation.clone();
    m.rotation.set(m.userData.rot0.x + n * (0.9 + 0.6 * side), m.userData.rot0.y + n * 1.4 * side, m.userData.rot0.z + n * 0.5 * side);
    lampDamage(m, n);
  });
  c.grille.rotation.x = Math.min(0.5, dentOffset(0, 0.38, 1.5, _off).length() * 2);
  placeScratches();
}
// A hit at (x, y, z) on the car, pushing in along (dx, dz), depth in metres
let dentBatch = null;            // (a hit's folds, gathered to reshape once)
function dentBody(x, y, z, dx, dz, depth, radius) {
  const l = Math.hypot(dx, dz) || 1;
  if (dents.length >= 40) { dents.shift(); dentBatch = 'all'; }   // (an old dent goes: everything it touched changes)
  dents.push({ x, y, z, dx: dx / l, dy: 0, dz: dz / l, depth, r: radius, seed: Math.random() * 100 });
  const e = radius * 2.2 + 0.05;                                   // (past this a dent moves nothing)
  if (dentBatch === 'all') return;
  dentBatch ??= [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  dentBatch[0] = Math.min(dentBatch[0], x - e); dentBatch[1] = Math.min(dentBatch[1], y - e); dentBatch[2] = Math.min(dentBatch[2], z - e);
  dentBatch[3] = Math.max(dentBatch[3], x + e); dentBatch[4] = Math.max(dentBatch[4], y + e); dentBatch[5] = Math.max(dentBatch[5], z + e);
}
function flushDents() {
  if (!dentBatch) return;
  const reach = dentBatch === 'all' ? undefined : dentBatch.slice();
  // (an F1 nose pushed back: the whole nose moves)
  if (reach && tailCrush > 0) reach[2] = -9, reach[5] = Math.max(reach[5], tailTip() + 1.2), reach[0] = -1.2, reach[3] = 1.2, reach[1] = -1, reach[4] = Math.max(reach[4], 2);
  if (reach && noseCrush > 0) reach[5] = Math.max(reach[5], 4), reach[2] = Math.min(reach[2], NOSE_BASE - (IS_ROAD ? 1.1 : 0.1)), reach[0] = Math.min(reach[0], -1.2), reach[3] = Math.max(reach[3], 1.2), reach[1] = -1, reach[4] = Math.max(reach[4], 2);
  dentBatch = null;
  reshapeBody(reach);
  tearChunks();
}
const _cfp = new THREE.Vector3(), _cfo = new THREE.Vector3();
// WHAT THE CRUSH TEARS OFF: anything fixed where the frame has been pushed
// too far, or its beams have snapped round it, comes away (a wing, a
// wheel, a mirror)
function crushBreaks() {
  if (!crushFrame || physics.damageOff) return;
  const gone = (x, y, z, far, frac) => crushFrame.offset(x, y, z, _cfo.set(0, 0, 0)).length() > far || crushFrame.brokenNear(x, y, z, 0.55) > frac;
  if (gone(0.45, 0.12, 2.5, 0.22, 0.08)) physics.breakWing('fl');
  if (gone(-0.45, 0.12, 2.5, 0.22, 0.08)) physics.breakWing('fr');
  if (gone(0, 0.7, -1.8, 0.25, 0.08)) physics.breakWing('rear');
  for (const [x, , z, isFront] of WHEELS) {
    const wi = physicsWheel(x, isFront), moved = crushFrame.offset(x * 0.75, 0.33, z, _cfo.set(0, 0, 0)).length();
    if (gone(x * 0.75, 0.33, z, 0.2, 0.1)) physics.tearWheel(wi);
    else if (moved > 0.05) physics.damageWheel(wi, moved * 4);       // (pushed in on it: the wheel itself is bent and cut)
  }
  if (gone(0.5, 0.62, 0.5, 0.12, 0.06)) snapMirror('l');
  if (gone(-0.5, 0.62, 0.5, 0.12, 0.06)) snapMirror('r');
}
// DUAL-AXIS STEERING (the TTF-20): it works itself. Flat out on a straight (fast,
// the wheel straight, no brake, hardly any cornering force, for a moment) the wheel
// is pulled back and the front wheels line up straight, taking off the toe-out they
// run for the corners: less drag and tyre scrub. Touch the brake, turn in, or slow
// down and it's pushed forward again at once. A lamp shows it at work
let dasT = 0, dasHold = 0, dasLamp = null;
function updateDas(dt, input) {
  if (!physics.spec.das) { physics.dasToe = 0; dasT = 0; if (dasLamp) dasLamp.style.display = 'none'; return; }
  const lat = Math.abs(physics.yawRate * physics.vx) / 9.81;
  const want = physics.speedKmh > 140 && Math.abs(physics.steer) < 0.025 && (input?.brake || 0) < 0.05 && lat < 0.35 && !physics.air;
  dasHold = want ? dasHold + dt : 0;
  const on = dasHold > 0.35;
  dasT += ((on ? 1 : 0) - dasT) * Math.min(1, dt * (on ? 7 : 14));        // (pulled in a fifth of a second; pushed back quicker)
  physics.dasToe = -(physics.spec.toeFront || 0) * dasT;
  if (typeof document === 'undefined') return;
  if (!dasLamp) {
    dasLamp = document.createElement('div');
    dasLamp.textContent = 'DAS';
    Object.assign(dasLamp.style, { position: 'fixed', right: '12px', top: isMobile ? '112px' : '150px', padding: '2px 8px', borderRadius: '6px', font: '700 12px system-ui, sans-serif', letterSpacing: '1px', zIndex: 20, pointerEvents: 'none', transition: 'background 0.15s, color 0.15s' });
    document.body.appendChild(dasLamp);
  }
  const lit = dasT > 0.5;
  dasLamp.style.display = '';
  dasLamp.style.background = lit ? '#00a19b' : 'rgba(20,21,24,0.55)';
  dasLamp.style.color = lit ? '#fff' : 'rgba(255,255,255,0.4)';
}
// TORN OFF IN CHUNKS: bodywork crushed too far comes away. Each torn piece
// is the very bit of the skin that was there, its own shape and colour,
// thrown off the car in a shower with the car's speed, tumbling, skidding
// to rest; the panel keeps the hole. (softbody.js tearPanel)
const CHUNK_MAX = Q(40, 90);                  // (lying about at once; the oldest go)
const chunkMats = new Map();
const _chC = new THREE.Vector3(), _chQ = new THREE.Quaternion(), _chW = new THREE.Vector3();
function tearChunks() {
  if (physics.damageOff || WASHER || !carModel.crush?.panels) return;
  const car = carModel.car;
  car.updateMatrixWorld();
  car.getWorldQuaternion(_chQ);
  const centre = car.getWorldPosition(new THREE.Vector3());
  let made = 0;
  for (const m of carModel.crush.panels) {
    if (!m.visible || m.parent !== car || m.userData.noTear) continue;      // (the body's own panels: not a wing, nor one lying on the track; the frame under the skin stays)
    const orig = bodyOriginals.get(m);
    if (!orig) continue;
    for (const ch of tearPanel(m, orig)) {
      const n = ch.tris.length / 3;
      if (n < 2) continue;                               // (a sliver: just gone)
      let cx = 0, cy = 0, cz = 0;
      for (let i = 0; i < ch.tris.length; i += 3) { cx += ch.tris[i]; cy += ch.tris[i + 1]; cz += ch.tris[i + 2]; }
      cx /= n; cy /= n; cz /= n;
      const pts = new Float32Array(ch.tris.length);
      for (let i = 0; i < ch.tris.length; i += 3) { pts[i] = ch.tris[i] - cx; pts[i + 1] = ch.tris[i + 1] - cy; pts[i + 2] = ch.tris[i + 2] - cz; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pts, 3)); g.computeVertexNormals();
      let mat = chunkMats.get(ch.mat);
      if (!mat) { mat = ch.mat.clone(); mat.side = THREE.DoubleSide; chunkMats.set(ch.mat, mat); }   // (seen from inside too, now it's loose)
      const piece = new THREE.Mesh(g, mat);
      piece.castShadow = true;
      piece.position.copy(car.localToWorld(_chC.set(cx, cy, cz)));
      piece.quaternion.copy(_chQ);
      scene.add(piece);
      // flung outward from the car, and up, carrying some of its speed
      _chW.copy(piece.position).sub(centre); _chW.y = 0; _chW.normalize();
      const out = 2 + Math.random() * 5;
      const v = new THREE.Vector3().copy(carVelocity).multiplyScalar(0.45 + Math.random() * 0.3)
        .add(new THREE.Vector3(_chW.x * out + (Math.random() - 0.5) * 3, 1.5 + Math.random() * 4, _chW.z * out + (Math.random() - 0.5) * 3));
      flyingParts.push({ obj: piece, v, w: new THREE.Vector3((Math.random() - 0.5) * 26, (Math.random() - 0.5) * 26, (Math.random() - 0.5) * 26), rest: false, chunk: true });
      if (made < 12) { chipVel.copy(v).multiplyScalar(0.6); chips.spawn({ x: piece.position.x, z: piece.position.z }, chipVel, 3); }
      made++;
    }
  }
  if (!made) return;
  // (the skin torn open: what's under it shows, the frame and, where it has one built, the engine)
  const bay = car.getObjectByName('bay'); if (bay) bay.visible = true;
  // (not too many lying about: the oldest tidied away)
  let count = 0;
  for (let i = flyingParts.length - 1; i >= 0; i--) {
    if (!flyingParts[i].chunk) continue;
    if (++count > CHUNK_MAX) { scene.remove(flyingParts[i].obj); flyingParts[i].obj.geometry?.dispose(); flyingParts.splice(i, 1); }
  }
  engineSound.playClunk?.();
}
function clearDents() {
  for (const m of carModel.crush?.panels || []) mendPanel(m);     // (the torn-off bodywork back)
  { const bay = carModel.car.getObjectByName('bay'); if (bay) bay.visible = false; }   // (and the engine out of sight under it again)
  dents.length = 0;
  crushFrame?.reset();
  noseCrush = 0; tailCrush = 0; tailLamps = 0;
  scratchList.length = 0;
  reshapeBody();
  mendLamps();
}

// Scratches: short, thin bright lines of bare metal where the side of the
// car scraped along a wall. Each sits on the face of the panel it's on
// (kept clear of its rounded edges) and moves with any dent there.
const SCRATCH_MAX = Q(120, 240);
const scratches = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshStandardMaterial({ color: 0xcfd1d3, metalness: 0.75, roughness: 0.32 }), SCRATCH_MAX);
scratches.count = 0;
scratches.frustumCulled = false;
scratches.castShadow = false;
carModel.car.add(scratches);
const scratchList = [];
let lastScratchAt = -9;
let lastCrashAt = -9;
const scratchM = new THREE.Matrix4(), scratchQ = new THREE.Quaternion(), scratchE = new THREE.Euler();
const scratchP = new THREE.Vector3(), scratchS = new THREE.Vector3();
// The flat outside face of the body at a point along the car: how far out
// it is, and the heights and lengths it covers (inside its rounded edges)
function bodySideAt(z) {
  if (z > 0.68) return { x: 0.312, y0: 0.27, y1: 0.49, z0: 0.68, z1: 1.43 };     // nose
  if (z < -0.74) return { x: 0.772, y0: 0.625, y1: 0.655, z0: -1.47, z1: -0.74 }; // edge of the rear wing
  return { x: 0.452, y0: 0.2, y1: 0.62, z0: -1.25, z1: 0.55 };                   // the tub
}
function addScratch(along, left, strength) {
  const b = bodySideAt(along);
  const room = b.z1 - b.z0;
  const len = Math.min(room * 0.9, 0.05 + (0.06 + 0.16 * Math.random()) * strength);
  const z = Math.max(b.z0 + len / 2, Math.min(b.z1 - len / 2, along + (Math.random() - 0.5) * 0.1));
  const y = b.y0 + Math.random() * (b.y1 - b.y0);
  scratchList.push({ side: left ? 1 : -1, x: b.x, y, z, len, tilt: (Math.random() - 0.5) * 0.25, w: 0.0025 + 0.004 * Math.random() });
  if (scratchList.length > SCRATCH_MAX) scratchList.shift();
  placeScratches();
}
function placeScratches() {
  scratchList.forEach((sc, i) => {
    dentOffset(sc.side * sc.x, sc.y, sc.z, _off);
    scratchP.set(sc.side * (sc.x + 0.0015) + _off.x, sc.y + _off.y, sc.z + _off.z);
    scratchQ.setFromEuler(scratchE.set(sc.tilt, 0, 0));
    scratchS.set(0.003, sc.w, sc.len);
    scratchM.compose(scratchP, scratchQ, scratchS);
    scratches.setMatrixAt(i, scratchM);
  });
  scratches.count = scratchList.length;
  scratches.instanceMatrix.needsUpdate = true;
}
// WIND at ground level: blows the same way as the wind carrying the clouds,
// light on a clear day and much stronger in a storm, in gusts. It slants
// the rain, sways the grass and carries smoke, steam and dust away.
const groundWind = { x: 0, z: 0 };
const viewDir = new THREE.Vector3(), viewAt = new THREE.Vector3();   // where the camera is and which way it looks (for the grass)
const WIND_USERS = [];   // [smoke system, how much of the wind it feels]
function updateWind(t) {
  const storm = rain.intensity ?? 0;
  const gust = 0.7 + 0.3 * Math.sin(t * 0.83) * Math.sin(t * 0.31 + 1.3) + (0.15 + 0.25 * storm) * Math.sin(t * 2.1) * Math.sin(t * 0.57);
  const speed = (1.3 + 6.5 * storm) * Math.max(0.25, gust);
  const len = Math.hypot(sky.wind.x, sky.wind.y) || 1;
  groundWind.x = (sky.wind.x / len) * speed;
  groundWind.z = (sky.wind.y / len) * speed;
  rain.wind = groundWind;
  grass.setWind?.(groundWind.x, groundWind.z, t); tallGrass?.setWind(groundWind.x * 1.4, groundWind.z * 1.4, t); ferns?.setWind(groundWind.x * 0.6, groundWind.z * 0.6, t);
  flora.setWind(groundWind.x, groundWind.z, t);
  setHumanWind(groundWind.x, groundWind.z);   // (people's hair)
  floraFile.FLORA_CAM?.value.copy(camera.position);     // (the trees' detail by distance)
  if (floraFile.FLORA_LOD) floraFile.FLORA_LOD.value = scene.fog ? scene.fog.near + (scene.fog.far - scene.fog.near) * 0.8 : 380;   // (simple shapes only deep in the fog)
  for (const [sys, k] of WIND_USERS) { sys.wind = { x: groundWind.x * k, z: groundWind.z * k }; }
}

// How hard each kind of barrier hits the car (soft tyre walls are kinder)
const CRASH_SOFT = { tyres: 0.55, fence: 0.7, armco: 0.85, concrete: 1, building: 1, tree: 0.95 };

// Tan dust kicked up by tyres rolling through the gravel (instead of tyre smoke)
const dust = new TyreSmoke(scene, {
  maxParticles: Q(160, 260), puffsPerSecond: Q(18, 28),
  color: 0xc4a87a, thickness: 1.3, sizeScale: 0.75, rise: 0.4, lifeScale: 0.75,
  wind: { x: 0.5, z: 0.3 },
});
dust.setViewport(renderer.domElement.height, camera.fov);

// Spray thrown up behind the tyres on a wet track (much thicker through
// puddles): pale, and carried along with the car
const spray = new TyreSmoke(scene, {
  maxParticles: Q(260, 460), puffsPerSecond: Q(26, 44),
  color: 0xd5dde4, thickness: 0.9, sizeScale: 0.85, rise: 0.15, lifeScale: 0.55, carry: 0.55,
});
spray.setViewport(renderer.domElement.height, camera.fov);
// ...and the water pumped out sideways by treaded tyres
const sideSpray = new TyreSmoke(scene, {
  maxParticles: Q(220, 400), puffsPerSecond: Q(30, 50),
  color: 0xdde4ea, thickness: 0.75, sizeScale: 0.5, rise: 0.25, lifeScale: 0.35, carry: 1,
});
sideSpray.setViewport(renderer.domElement.height, camera.fov);
const sideOut = new THREE.Vector3(), sideVel = new THREE.Vector3(), sidePos = new THREE.Vector3();
// Off the tarmac: brown dust from dry grass, brown muddy spray from wet grass
const grassDust = new TyreSmoke(scene, {
  maxParticles: Q(140, 220), puffsPerSecond: Q(16, 24),
  color: 0x8c6c48, thickness: 1.0, sizeScale: 0.7, rise: 0.35, lifeScale: 0.7, wind: { x: 0.5, z: 0.3 },
});
grassDust.setViewport(renderer.domElement.height, camera.fov);
const mudSpray = new TyreSmoke(scene, {
  maxParticles: Q(160, 260), puffsPerSecond: Q(20, 32),
  color: 0x5a4330, thickness: 1.3, sizeScale: 0.7, rise: 0.1, lifeScale: 0.5, carry: 0.45,
});
mudSpray.setViewport(renderer.domElement.height, camera.fov);
// How much of the ground wind each cloud of smoke or spray feels
WIND_USERS.push([smoke, 0.5], [engineSmoke, 0.6], [dieselSmoke, 0.6], [steam, 0.6], [flames, 0.3], [flameCore, 0.3],
  [dust, 0.4], [spray, 0.5], [sideSpray, 0.4], [grassDust, 0.4], [mudSpray, 0.2], [coolantMist, 0.5]);
const flatLast = {};      // (where each tyre last pressed the grass down)
// Bits flung by the tyres: grass clippings, and clumps of mud
const grassBits = new FlyingBits(scene, {
  max: Q(160, 300), colours: [0x4f7a2c, 0x5d8a33, 0x3f6524, 0x6e9440], size: [0.025, 0.06], flat: true,
});
const mudClumps = new FlyingBits(scene, {
  max: Q(90, 160), colours: [0x3b2a1a, 0x4a3522, 0x2f2215], size: [0.02, 0.05], flat: false,
});
// dry earth torn up out of the grass, and stones flung out of the gravel traps
const soilBits = new FlyingBits(scene, {
  max: Q(90, 180), colours: [0x6b4f33, 0x7a5c3c, 0x5a4029, 0x8a6a45], size: [0.02, 0.05], flat: false,
});
const gravelBits = new FlyingBits(scene, {
  max: Q(120, 260), colours: GRAVEL_SHADES.map((c) => parseInt(c.slice(1), 16)), size: [0.012, 0.035], flat: false,
});
// Glittery metal shavings ground off a bare rim
const flakes = new MetalFlakes(scene, { max: Q(900, 1600) });
// Pale scratches scored into the road by a bare rim or a dragging frame
const gouges = new SkidMarks(scene, {
  maxSegments: Q(600, 1200), tyreWidth: 0.035, rubberBonus: 0,
  threshold: 0.05, height: 0.0035, base: 0x4a4d50, mark: 0xb4b5b1,
});
// A wheel that has come off (one per corner)
const looseWheels = [0, 1, 2, 3].map(() => new LooseWheel(scene, {
  rimGeo: carModel.rims.geometry, spokeGeo: carModel.spokes.geometry,
  rimMat: carModel.rims.material, spokeMat: carModel.spokes.material,
  tyreGeo: carModel.tyres.geometry, tyreMat: carModel.tyres.material,
  radius: WHEEL_RADIUS * 0.66, tyreRadius: WHEEL_RADIUS,
}));
for (const w of looseWheels) w.wallHit = (a, b, v, r) => wallHit(a, b, v, r, 0.45);
const ENGINE_BAY = IS_F1 ? new THREE.Vector3(0, 0.55, -0.85) : new THREE.Vector3(0, 0.62, 0.95);   // (the TT-88's engine sits behind the driver)

// Sparks and flying metal when the engine blows
const debris = new EngineDebris(scene, { maxSparks: Q(140, 220), chunkCount: Q(8, 12) });
debris.wallHit = (a, b, v, r) => wallHit(a, b, v, r, 0.3);
debris.setViewport(renderer.domElement.height, camera.fov);
let debrisPending = false;
let bodySparks = 0;   // sparks owed from bodywork scraping the road   // set when the engine blows, fired once the engine bay position is known
const engineBayWorld = new THREE.Vector3();

const SMOKE_POINTS = [
  { id: 'rl', local: new THREE.Vector3(-TRACK_HALF, 0.12, REAR_AXLE), axle: 'rear' },
  { id: 'rr', local: new THREE.Vector3(TRACK_HALF, 0.12, REAR_AXLE), axle: 'rear' },
  { id: 'fl', local: new THREE.Vector3(-TRACK_HALF, 0.12, FRONT_AXLE), axle: 'front' },
  { id: 'fr', local: new THREE.Vector3(TRACK_HALF, 0.12, FRONT_AXLE), axle: 'front' },
];
const smokeWorld = new THREE.Vector3();
const skidDir = new THREE.Vector3(), skidTilt = new THREE.Quaternion(), skidYaw = new THREE.Quaternion(), skidUp = new THREE.Vector3(0, 1, 0);
const skidWorld = new THREE.Vector3();
const carVelocity = new THREE.Vector3();
let puddleUnder = 0;   // how much standing water the tyres are in (0-1), for the sound
let mudUnder = 0;      // ...and how much mud they're churning through

// (the cars' own wind, wake.js: yours and the nearest three computer cars, for the grass, smoke and sparks)
const _wakeList = [];
function wakeOf(p) { const sn = Math.sin(p.heading), cs = Math.cos(p.heading);
  return { x: p.x, y: groundAt(p.x, p.z), z: p.z, vx: sn * p.vx + cs * p.vy, vz: cs * p.vx - sn * p.vy }; }
function updateWake(at) {
  _wakeList.length = 0;
  _wakeList.push(wakeOf(physics));
  const ai = (aiField?.cars || []).filter((c) => !c.parked && c.physics !== physics && Math.abs(c.physics.vx) > 2)
    .map((c) => [c, (c.physics.x - at.x) ** 2 + (c.physics.z - at.z) ** 2]).sort((a, b) => a[1] - b[1]);
  for (let k = 0; k < Math.min(3, ai.length); k++) if (ai[k][1] < 250 * 250) _wakeList.push(wakeOf(ai[k][0].physics));
  setWakeCars(_wakeList);
}
function updateSmoke(dt) {
  const sin = Math.sin(physics.heading);
  const cos = Math.cos(physics.heading);
  carVelocity.set(sin * physics.vx + cos * physics.vy, 0, cos * physics.vx - sin * physics.vy);
  carModel.car.updateMatrixWorld();
  const speed = Math.hypot(physics.vx, physics.vy);
  const moving = Math.abs(physics.vx) > 1;
  const locked = physics.wheelsLocked ? 0.85 : 0;
  const rearSkid = Math.max(physics.tyreSlip.rear, locked, physics.handbrakeOn && moving ? 0.7 : 0);
  const frontSkid = Math.max(Math.min(1, physics.tyreSlip.front * 2.5), locked);

  // Tyre smoke on tarmac, tan dust in the gravel
  const smoothWet = THREE.MathUtils.smoothstep(rain.wetness, 0.05, 0.4);
  puddleUnder = 0;
  mudUnder = 0;
  let gravelWheels = 0;
  let grassWheels = 0, kerbWheels = 0;
  for (const p of SMOKE_POINTS) {
    smokeWorld.copy(p.local);
    carModel.car.localToWorld(smokeWorld);
    if (SEPANG && !physics.air && sepang.surfaceAt(smokeWorld.x, smokeWorld.z) === 'kerb') kerbWheels++;
    p.onGravel = inGravel(smokeWorld.x, smokeWorld.z);
    p.onGrass = grass.contains(smokeWorld.x, smokeWorld.z);
    if (p.onGravel) gravelWheels++;
    if (p.onGrass) grassWheels++;
    const wi = physicsWheel(p.local.x, p.axle === 'front');
    const tyre = physics.tyres[wi];
    const rubberOn = !tyre.rim && !tyre.detached;
    // (no tyre smoke from a bare rim or a missing wheel, and none in the wet)
    const slip = p.onGravel || p.onGrass || !rubberOn ? 0 : physics.tyreSlip[p.axle] * (1 - 0.8 * rain.wetness);
    smoke.emitFrom(p.id, smokeWorld, slip, carVelocity, dt);
    const skid = p.axle === 'rear' ? rearSkid : frontSkid;
    const kick = Math.min(1, Math.min(1, speed / 12) * 0.7 + skid * 0.8);   // dust whenever driving through it
    dust.emitFrom(p.id, smokeWorld, p.onGravel ? kick * (1 - 0.85 * rain.wetness) : 0, carVelocity, dt);
    // Wet tarmac: spray off the back of the tyre, much more through a puddle
    const puddle = p.onGravel || p.onGrass ? 0 : rain.puddleAt(smokeWorld.x, smokeWorld.z);
    puddleUnder += puddle / 4;
    // (whenever the car is moving on a wet road, not just when sliding: more
    // the faster you go)
    const fast = Math.min(1, speed / 14);
    const sprayAmount = p.onGravel || p.onGrass || tyre.detached || speed < 1 ? 0
      : Math.min(1, fast * (0.9 * smoothWet + 2 * puddle) + 0.3 * skid * rain.wetness);
    spray.emitFrom(p.id, smokeWorld, sprayAmount, carVelocity, dt);
    // Treaded tyres also pump water out sideways through their grooves:
    // a sheet of spray from each side of the tyre, strongest from full wets,
    // hardly any from slicks (they have no grooves to channel it)
    if (!p.onGravel && !p.onGrass && !tyre.detached && speed > 3 && rain.wetness > 0.05) {
      const channel = Math.min(1, (DRAIN[physics.tyreCompound] ?? 16) / 30);
      const sheet = Math.min(1, Math.min(1, speed / 14) * (0.6 * smoothWet + 2.2 * puddle)) * channel;
      const lx = Math.cos(physics.heading), lz = -Math.sin(physics.heading);
      for (const side of [-1, 1]) {
        sideOut.set(lx * side, 0, lz * side);
        sideVel.copy(carVelocity).multiplyScalar(0.55).addScaledVector(sideOut, 2.5 + speed * 0.12);
        sidePos.copy(smokeWorld).addScaledVector(sideOut, 0.12);
        sideSpray.emitFrom(p.id + side, sidePos, sheet, sideVel, dt);
      }
    }
    // Grass: clippings and brown dust when dry; brown spray when wet, worse in mud
    // (whenever the car is driving on it, more the faster, and more again when sliding)
    const churn = p.onGrass && !tyre.detached && speed > 0.4 ? Math.min(1, 0.45 + 0.55 * Math.min(1, speed / 10) + skid) : 0;
    const mud = p.onGrass ? rain.mudAt(smokeWorld.x, smokeWorld.z) : 0;
    grassDust.emitFrom(p.id, smokeWorld, churn * 0.8 * (1 - 0.7 * rain.wetness), carVelocity, dt);
    mudSpray.emitFrom(p.id, smokeWorld, Math.min(1, churn * (0.9 * rain.wetness + 1.2 * mud)), carVelocity, dt);
    mudUnder += mud * Math.min(1, churn * 2) / 4;
    grassBits.emit(p.id, smokeWorld, carVelocity, churn * (1 - 0.6 * mud), 40, dt);
    soilBits.emit(p.id, smokeWorld, carVelocity, churn * Math.min(1, 0.3 + skid * 1.2), 22, dt);   // (lumps of earth: more when it's sliding and digging in)
    gravelBits.emit(p.id, smokeWorld, carVelocity, p.onGravel && !tyre.detached && speed > 0.8 ? kick : 0, 55, dt);   // (stones thrown up off the tyres in the traps)
    mudClumps.emit(p.id, smokeWorld, carVelocity, churn * Math.min(1, mud * 1.5 + 0.3 * rain.wetness), 30, dt);
  }
  smoke.update(dt);
  dust.update(dt);
  spray.update(dt);
  sideSpray.update(dt);
  grassDust.update(dt);
  mudSpray.update(dt);
  soilBits.update(dt);
  gravelBits.update(dt);
  grassBits.update(dt);
  mudClumps.update(dt);
  chips.update(dt);

  // Skid marks: each tyre marks the tarmac while it slides, spins or locks
  // (not the gravel). Tyre squeal follows the same skid measure as the marks,
  // and gravel has its own grinding sound instead.
  const onTarmac = 1 - (gravelWheels + grassWheels) / 4;
  // (only tyres with rubber on them squeal: bare rims screech instead, see the sound section)
  const rubber = (a, b) => [a, b].filter((i) => !physics.tyres[i].blown).length / 2;
  engineSound.setSqueal(heavyMode ? 0 : Math.max(rearSkid * rubber(2, 3), frontSkid * rubber(0, 1)) * onTarmac * (1 - 0.75 * rain.wetness), speed);
  engineSound.setGravel(gravelWheels / 4, speed, Math.max(rearSkid, frontSkid));
  engineSound.setKerb?.(heavyMode ? 0 : kerbWheels / 4, speed);   // (the kerb rumble: thumps once a metre, deeper rumble under them)
  engineSound.setGrass(grassWheels / 4, speed, Math.max(rearSkid, frontSkid));
  // the heavy leaves track marks, not tyre marks
  if (heavyMode) layTrackMarks(speed);
  for (const p of heavyMode ? [] : SMOKE_POINTS) {
    skidWorld.set(p.local.x, 0, p.local.z);
    carModel.car.localToWorld(skidWorld);
    // (a bare rim or a missing wheel leaves no rubber; a wet track takes far less)
    const wt = physics.tyres[physicsWheel(p.local.x, p.axle === 'front')];
    const marks = p.onGravel || p.onGrass || wt.rim || wt.detached ? 0 : (p.axle === 'rear' ? rearSkid : frontSkid) * (1 - 0.6 * rain.wetness);
    // (each tyre's own width, and the way it points: the fronts turned by the steering)
    { const wi = p.axle === 'front' ? 0 : 2;
      skidDir.set(0, 0, 1).applyQuaternion(skidTilt.copy(carModel.car.quaternion).multiply(skidYaw.setFromAxisAngle(skidUp, (p.axle === 'front' ? physics.steer : 0)))).setY(0);
      skids.update(p.id, skidWorld.x, skidWorld.z, WASHER ? 0 : marks, WHEEL_WIDTH * WHEEL_WIDTHS[wi], skidDir.x, skidDir.z, TREAD);
      gravelTrails.update(p.id, skidWorld.x, skidWorld.z, (speed > 0.5 && inGravel(skidWorld.x, skidWorld.z)) ? 0.45 + 0.55 * (p.axle === 'rear' ? rearSkid : frontSkid) : 0, WHEEL_WIDTH * WHEEL_WIDTHS[wi], skidDir.x, skidDir.z, TREAD); }    // (the washing machine leaves no marks)
    // In the gravel every rolling tyre leaves a track, heavier when it slides
    // In the grass: the tyre presses the grass flat (it disappears) and
    // leaves a dark brown track in the earth
    const onGrass = speed > 0.3 && grass.contains(skidWorld.x, skidWorld.z);
    if (onGrass) {
      // (swept along the tyre's path since last frame, as wide as the tyre and the clumps' spread, so
      // nothing's left standing in the track it rolled over)
      const wr = WHEEL_WIDTH * WHEEL_WIDTHS[p.axle === 'front' ? 0 : 2] / 2 + 0.07, last = flatLast[p.id];
      if (last && Math.hypot(skidWorld.x - last.x, skidWorld.z - last.z) < 6) {
        const d = Math.hypot(skidWorld.x - last.x, skidWorld.z - last.z), n = Math.max(1, Math.ceil(d / 0.12));
        for (let s = 1; s <= n; s++) grass.flatten(last.x + (skidWorld.x - last.x) * s / n, last.z + (skidWorld.z - last.z) * s / n, wr);
      } else grass.flatten(skidWorld.x, skidWorld.z, wr);
      flatLast[p.id] = { x: skidWorld.x, z: skidWorld.z };
    } else flatLast[p.id] = null;
    grassTrails.update(p.id, skidWorld.x, skidWorld.z, onGrass ? 0.5 + 0.5 * (p.axle === 'rear' ? rearSkid : frontSkid) : 0, WHEEL_WIDTH * WHEEL_WIDTHS[p.axle === 'front' ? 0 : 2], skidDir.x, skidDir.z, TREAD);
  }

  // Engine smoke: pours out once blown
  engineBayWorld.copy(ENGINE_BAY);
  carModel.car.localToWorld(engineBayWorld);
  const fire = physics.fireLevel;
  engineSmoke.emitFrom('engine', engineBayWorld, Math.max(physics.engineBlown ? 1 : 0, fire * 0.9, physics.oilSmoke), carVelocity, dt);   // (black smoke: blown, burning, or cooking its oil)
  engineSmoke.update(dt);
  dieselSmoke.update(dt);
  // Steam from the radiator, flames from the engine bay
  radiatorWorld.set(RADIATOR.x, RADIATOR.y, RADIATOR.z - (IS_F1 ? Math.max(0, physics.noseCrush - 1.5) : physics.noseCrush));
  carModel.car.localToWorld(radiatorWorld);
  // the pressurised coolant bursting out: a pink spray with a cloud of steam
  if (coolantBurst > 0) {
    coolantBurst -= dt;
    if (!IS_F1) coolantMist.emitFrom('radiator', radiatorWorld, 1, carVelocity, dt);    // (racing cars run on water: theirs bursts out as steam, not a pink spray)
  }
  coolantMist.update(dt);
  steam.emitFrom('radiator', radiatorWorld, coolantBurst > 0 ? 1 : physics.steam, carVelocity, dt);
  steam.update(dt);
  // (a brake fire burns at its wheel; any other at the engine)
  if (physics.fireSpot != null) {
    const i = WHEELS.findIndex(([x, , , f]) => physicsWheel(x, f) === physics.fireSpot);
    fireWorld.set(WHEELS[i][0] * 0.9, WHEEL_RADIUS, WHEELS[i][2]);
    carModel.car.localToWorld(fireWorld);
  } else fireWorld.copy(engineBayWorld);
  flames.emitFrom('fire', fireWorld, fire, carVelocity, dt);
  flameCore.emitFrom('fire', fireWorld, fire, carVelocity, dt);
  // the crash fires: a fuel fire at the fuel cell (big, with thick black smoke), oil fires at the side
  physics.fires.forEach((f, k) => {
    crashFireWorld.set(f.at[0], f.at[1], f.at[2]);
    carModel.car.localToWorld(crashFireWorld);
    flames.emitFrom('crash' + k, crashFireWorld, Math.min(1, f.level), carVelocity, dt);
    flameCore.emitFrom('crash' + k, crashFireWorld, Math.min(1, f.level * 0.9), carVelocity, dt);
    if (f.kind === 'fuel') engineSmoke.emitFrom('crash' + k, crashFireWorld, Math.min(1, f.level), carVelocity, dt);
  });
  updateEngineBlock(dt);
  updateExplosion(dt);
  flames.update(dt);
  flameCore.update(dt);
  if (fireLight) {
    fireLight.position.copy(fireWorld);
    fireLight.position.y += 0.5;
    const glow = Math.max(fire, ...physics.fires.map((f) => Math.min(1, f.level)));
    if (fire <= 0 && physics.fires.length) { fireLight.position.copy(crashFireWorld); fireLight.position.y += 0.5; }
    fireLight.intensity = glow > 0 ? glow * (4 + 2 * Math.sin(clock.elapsedTime * 23) + 1.5 * Math.random()) : 0;
  }

  if (debrisPending) {
    debris.burst(engineBayWorld, carVelocity, physics.heading);
    debrisPending = false;
  }
  debris.update(dt, engineBayWorld, carVelocity, physics.heading);
  checkDebrisPunctures();
  checkGravelPunctures(dt);
  updateBlownTyres(dt);

  // Oil: drips below 10% health, pours once the engine has blown
  // (stops once the oil has all run out: there's nothing left to leak)
  const leakRate = !physics.leakingOil ? 0 : physics.engineBlown ? 2 : 1;
  oilColourNow(oil.oilColour);
  oil.update(dt, physics.x, physics.z, physics.heading, physics.vx, leakRate, physics.oilLevel);   // (thins out as it runs low)
  // coolant: pours just after the radiator bursts, then drips while there's any left
  const coolantRate = physics.radiator < 1 && physics.coolant > 0.01 ? (coolantBurst > 0 ? 2 : 1) : 0;
  coolant.update(dt, physics.x, physics.z, physics.heading, physics.vx, coolantRate, physics.coolant);
}

// ---------------------------------------------------------------------
// CRASHES: the car against buildings, walls and barriers
// The car is a rectangle seen from above; everything it can hit is a box
// (scenery.js). Each step, find the deepest overlap, push the car back out,
// and bounce it off: the part of its motion into the wall is stopped (and a
// little sent back), the part along the wall is slowed by friction, and a
// hit off the car's centre sets it spinning, as in a real crash.
// Barriers give way: Armco dents, tyre walls squash back, fences bulge,
// concrete cracks (and throws chips). Buildings don't move.
// ---------------------------------------------------------------------
const COLLIDERS = echoSurfaces.colliders || [];
let CAR_FRONT = 1.53, CAR_REAR = 1.52, CAR_HALF_W = 0.8;
let CAR_MASS = CATERHAM.mass || 560;
let CAR_INERTIA = CAR_MASS * ((CAR_FRONT + CAR_REAR) ** 2 + (2 * CAR_HALF_W) ** 2) / 12;
// The heavy is much bigger and heavier: walls push it about far less
function setCrashBox(isHeavy) {
  [CAR_FRONT, CAR_REAR, CAR_HALF_W, CAR_MASS] = isHeavy ? [2.25, 2.2, 1.1, 8000] : [1.53, 1.52, 0.8, CATERHAM.mass || 560];
  CAR_INERTIA = CAR_MASS * ((CAR_FRONT + CAR_REAR) ** 2 + (2 * CAR_HALF_W) ** 2) / 12;
}
// bounce: how much speed into the wall comes back out; grip: friction along it
const HIT = {
  building: { bounce: 0.15, grip: 0.5 },
  concrete: { bounce: 0.2, grip: 0.45 },
  armco: { bounce: 0.15, grip: 0.25 },      // you slide along it
  tyres: { bounce: 0.12, grip: 0.7 },       // they soak it up (and grab)
  fence: { bounce: 0.05, grip: 0.6 },       // catches you
  tree: { bounce: 0.2, grip: 0.55 },        // a solid trunk
};
// Points round the edge of the car, every 30 cm or so (car's own space: x = left, z = forward)
const CAR_POINTS = [];
for (let x = -CAR_HALF_W; x <= CAR_HALF_W + 1e-6; x += CAR_HALF_W / 3) CAR_POINTS.push([x, CAR_FRONT], [x, -CAR_REAR]);
for (let z = -CAR_REAR + 0.3; z < CAR_FRONT - 0.1; z += 0.3) CAR_POINTS.push([CAR_HALF_W, z], [-CAR_HALF_W, z]);
const lastHit = new Map();
var fixedDt = 0.016;
var helmetDetail = null; const _hdP = new THREE.Vector3();   // (this frame's step, for things worked out outside the main loop's own)
const rimPhase = [0, 0, 0, 0];
let sparkCarry2 = 0; const _skP = new THREE.Vector3();
const chips = new FlyingBits(scene, { max: Q(80, 140), colours: [0xb8b5ae, 0xa9a59c, 0xd0cdc5], size: [0.02, 0.06], flat: false });
const chipVel = new THREE.Vector3();

// Hit boxes sorted into 16 m squares, so only the ones near the car are
// checked (Sepang has thousands). Each box is filed under every square it
// could reach, allowing for barriers being pushed back a little.
const BUCKET = 16;
const buckets = new Map();
for (const c of COLLIDERS) {
  for (let bx = Math.floor((c.minX - 2) / BUCKET); bx <= Math.floor((c.maxX + 2) / BUCKET); bx++) {
    for (let bz = Math.floor((c.minZ - 2) / BUCKET); bz <= Math.floor((c.maxZ + 2) / BUCKET); bz++) {
      const key = bx * 100003 + bz;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(c);
    }
  }
}
const nearby = new Set();
// (something solid added while the game runs: filed in its squares like the rest)
function addLiveCollider(c) {
  COLLIDERS.push(c);
  for (let bx = Math.floor((c.minX - 2) / BUCKET); bx <= Math.floor((c.maxX + 2) / BUCKET); bx++)
    for (let bz = Math.floor((c.minZ - 2) / BUCKET); bz <= Math.floor((c.maxZ + 2) / BUCKET); bz++) { const key = bx * 100003 + bz; if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(c); }
  return c;
}
function collidersNear(x, z) {
  nearby.clear();
  for (let bx = Math.floor((x - 2.5) / BUCKET); bx <= Math.floor((x + 2.5) / BUCKET); bx++) {
    for (let bz = Math.floor((z - 2.5) / BUCKET); bz <= Math.floor((z + 2.5) / BUCKET); bz++) {
      const list = buckets.get(bx * 100003 + bz);
      if (list) for (const c of list) nearby.add(c);
    }
  }
  return nearby;
}

function findContact() {
  const cx = physics.x, cz = physics.z, h = physics.heading;
  const fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
  let best = null;
  const consider = (depth, nx, nz, px, pz, c) => {
    if (depth > 0 && (!best || depth > best.depth)) best = { depth, nx, nz, px, pz, c };
  };
  // (in the air: only what reaches up to the car stops it; a low barrier
  // can be flown over, a catch fence, a wall or a building can't)
  const bottom = physics.air ? physics.pose.y - 0.25 : -Infinity;
  for (const c of collidersNear(cx, cz)) {
    if (c.maxX < cx - 2.2 || c.minX > cx + 2.2 || c.maxZ < cz - 2.2 || c.minZ > cz + 2.2) continue;
    if (heavyMode && CRUSHABLE[c.kind]) continue;          // (it just rolls over them: see crushUnder)
    if (bottom > -Infinity && bottom > (c.y0 ?? groundAt((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2)) + (BARRIER_TOP[c.kind] ?? 50)) continue;   // (a bridge's parapet measured from its deck, not the road below it)
    // (up on a bridge: its parapets only stop a car that's up there too, not one on the road below)
    if (c.y0 !== undefined && (physics.air ? physics.pose.y : physics.ground.y) < c.y0 - 1.5) continue;
    // (and up on a bridge: nothing on the ground below it stops the car, the road's barriers and fences under the deck)
    if (!physics.air && c.y0 === undefined && physics.ground.y > groundAt((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2, -1e9) + Math.min(BARRIER_TOP[c.kind] ?? 50, 5) + 0.3) continue;
    // A turned box (a wall or barrier at an angle): tested in its own frame,
    // so it's hit exactly where it stands
    if (c.ob) {
      const o = c.ob, ax = o.ux, az = o.uz, bx = o.uz, bz = -o.ux;                 // (along it, across it)
      const ccA = (cx - o.x) * ax + (cz - o.z) * az, ccB = (cx - o.x) * bx + (cz - o.z) * bz;
      for (const [px, pz] of CAR_POINTS) {
        const wx = cx + fx * pz + lx * px, wz = cz + fz * pz + lz * px;
        const la = (wx - o.x) * ax + (wz - o.z) * az, lb = (wx - o.x) * bx + (wz - o.z) * bz;
        if (Math.abs(la) >= o.hl || Math.abs(lb) >= o.hw) continue;
        const faces = [[o.hw - lb, bx, bz, ccB > o.hw], [lb + o.hw, -bx, -bz, ccB < -o.hw], [o.hl - la, ax, az, ccA > o.hl], [la + o.hl, -ax, -az, ccA < -o.hl]];
        const facing = faces.filter((f) => f[3]);
        const pick = (facing.length ? facing : faces).reduce((p1, p2) => (p2[0] < p1[0] ? p2 : p1));
        consider(pick[0], pick[1], pick[2], wx, wz, c);
      }
      for (const [sa, sb] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const bxw = o.x + ax * sa * o.hl + bx * sb * o.hw, bzw = o.z + az * sa * o.hl + bz * sb * o.hw;
        const rx = bxw - cx, rz = bzw - cz, along = rx * fx + rz * fz, side = rx * lx + rz * lz;
        if (along >= CAR_FRONT || along <= -CAR_REAR || Math.abs(side) >= CAR_HALF_W) continue;
        const edges = [[CAR_FRONT - along, -fx, -fz], [along + CAR_REAR, fx, fz], [CAR_HALF_W - side, -lx, -lz], [side + CAR_HALF_W, lx, lz]];
        const e = edges.reduce((p1, p2) => (p2[0] < p1[0] ? p2 : p1));
        consider(e[0], e[1], e[2], bxw, bzw, c);
      }
      continue;
    }
    // Corners and edges of the car inside the box: pushed out through the
    // nearest face that's on the car's side of the box
    for (const [px, pz] of CAR_POINTS) {
      const wx = cx + fx * pz + lx * px, wz = cz + fz * pz + lz * px;
      if (wx <= c.minX || wx >= c.maxX || wz <= c.minZ || wz >= c.maxZ) continue;
      const faces = [
        [wx - c.minX, -1, 0, cx < c.minX], [c.maxX - wx, 1, 0, cx > c.maxX],
        [wz - c.minZ, 0, -1, cz < c.minZ], [c.maxZ - wz, 0, 1, cz > c.maxZ],
      ];
      const facing = faces.filter((f) => f[3]);
      const pick = (facing.length ? facing : faces).reduce((a, b) => (b[0] < a[0] ? b : a));
      consider(pick[0], pick[1], pick[2], wx, wz, c);
    }
    // Corners of the box inside the car (a post or the corner of a wall
    // poking into the car's side): the car is pushed off it
    for (const [bx, bz] of [[c.minX, c.minZ], [c.minX, c.maxZ], [c.maxX, c.minZ], [c.maxX, c.maxZ]]) {
      const rx = bx - cx, rz = bz - cz;
      const along = rx * fx + rz * fz, side = rx * lx + rz * lz;
      if (along >= CAR_FRONT || along <= -CAR_REAR || Math.abs(side) >= CAR_HALF_W) continue;
      const edges = [
        [CAR_FRONT - along, -fx, -fz], [along + CAR_REAR, fx, fz],
        [CAR_HALF_W - side, -lx, -lz], [side + CAR_HALF_W, lx, lz],
      ];
      const e = edges.reduce((a, b) => (b[0] < a[0] ? b : a));
      consider(e[0], e[1], e[2], bx, bz, c);
    }
  }
  return best;
}

// How high the car (or the heavy) is sitting right now: the heavy keeps its
// own height, as the car's physics isn't running while you drive it
function vehicleGroundY() {
  if (heavyMode) return heavyPhys.y;
  return physics.air ? physics.pose.y : physics.ground.y;
}

// ---- KNOCKED OVER: trees falling, signs flung, people knocked flying ----
// what the heavy just rolls over (flattening it), and what it can't
const CRUSHABLE = { tree: true, fence: true, armco: true, tyres: true, concrete: true, bollard: true, billboard: true };
const crushedAt = new Map();
function crushUnder(now) {
  const cx = physics.x, cz = physics.z, h = physics.heading;
  const fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
  const speed = Math.max(4, Math.abs(heavyPhys?.speed ?? Math.hypot(physics.vx, physics.vy)));
  for (const c of collidersNear(cx, cz)) {
    if (!CRUSHABLE[c.kind] || c.maxX < cx - 5 || c.minX > cx + 5 || c.maxZ < cz - 5 || c.minZ > cz + 5) continue;
    // under its footprint? (the box's middle or nearest point inside the hull's outline)
    const px = Math.max(c.minX, Math.min(c.maxX, cx)), pz = Math.max(c.minZ, Math.min(c.maxZ, cz));
    const rx = px - cx, rz = pz - cz, along = rx * fx + rz * fz, side = rx * lx + rz * lz;
    if (along > CAR_FRONT + 0.2 || along < -CAR_REAR - 0.2 || Math.abs(side) > CAR_HALF_W + 0.2) continue;
    if (c.kind === 'tree') { fellTree(c, fx, fz, 0.5); engineSound.playClunk?.(); shake = Math.max(shake, 0.12); continue; }
    if (now - (crushedAt.get(c) ?? -9) < 0.4) continue;
    crushedAt.set(c, now);
    // the barrier flattened under the tracks (pushed down the way it's going)
    let nx = -(px - cx), nz = -(pz - cz); const nd = Math.hypot(nx, nz) || 1; nx /= nd; nz /= nd;
    const res = c.hit?.({ x: px, z: pz }, { x: nx, z: nz }, 45);
    if (res?.fling) flingAway(res.fling, fx, fz, speed * 0.6 + 2);
    if (res?.chips) for (let i = 0; i < res.chips; i++) chips.spawn({ x: px, z: pz }, chipVel.set(fx * 3, 1, fz * 3), 1);
    shake = Math.max(shake, 0.08);
  }
}
// a tree, pushed over: it leans, then goes faster and faster, crashes
// down, bounces a little and lies there
const fallingTrees = [];
const _tq = new THREE.Quaternion(), _tq2 = new THREE.Quaternion(), _tm = new THREE.Matrix4(), _tp = new THREE.Vector3(), _ts = new THREE.Vector3(), _ta = new THREE.Vector3();
function fellTree(c, dx, dz, kick = 0.3) {
  const T = c.tree;
  c.minX = c.maxX = c.minZ = c.maxZ = 1e6; c.ob = null;  // (no longer in the way)
  if (!T || T.down) return;
  T.down = true;
  const d = Math.hypot(dx, dz) || 1;
  fallingTrees.push({ T, ax: dz / d, az: -dx / d, dx: dx / d, dz: dz / d, th: 0, w: 0.12 + kick, gy: groundAt(T.x, T.z), bounced: 0 });
}
function updateFallingTrees(dt) {
  for (let i = fallingTrees.length - 1; i >= 0; i--) {
    const f = fallingTrees[i], T = f.T;
    f.w += 2.4 * Math.sin(f.th + 0.04) * dt;
    f.th += f.w * dt;
    const end = Math.PI / 2 - 0.07;
    let done = false;
    if (f.th >= end) {
      f.th = end;
      if (!f.bounced) {
        // the crash as it hits the ground: dust and leaves all along it
        const len = 9 * T.sy;
        for (let k = 0; k < 16; k++) { const u = Math.random() * len; dust.spawn(fxP.set(T.x + f.dx * u, f.gy + 0.3, T.z + f.dz * u), 1, fxV.set((Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3)); }
        engineSound.playClunk?.();
        shake = Math.max(shake, 0.25 / (1 + camera.position.distanceTo(fxP.set(T.x, f.gy, T.z)) / 20));
      }
      f.bounced++;
      f.w = -f.w * 0.2;
      if (Math.abs(f.w) < 0.06 || f.bounced > 3) { f.w = 0; done = true; }
    }
    _tq.setFromAxisAngle(_ta.set(f.ax, 0, f.az), f.th).multiply(_tq2.copy(T.q));
    _tm.compose(_tp.set(T.x, f.gy, T.z), _tq, _ts.set(T.s, T.sy, T.s));
    for (const mesh of T.meshes) { mesh.setMatrixAt(T.i, _tm); mesh.instanceMatrix.needsUpdate = true; }
    if (done) fallingTrees.splice(i, 1);
  }
}
// something thrown loose (a sign off its post, a board off its legs): it
// flies, tumbles, lands and comes to rest lying flat
function flingAway(obj, dx, dz, speed) {
  if (!obj || obj.userData.flung) return;
  obj.userData.flung = true;
  obj.updateMatrixWorld(true);
  scene.attach(obj);
  const d = Math.hypot(dx, dz) || 1;
  const v = new THREE.Vector3(dx / d * speed + (Math.random() - 0.5) * 2, 2 + speed * 0.35 + Math.random() * 2, dz / d * speed + (Math.random() - 0.5) * 2);
  // (a rigid body: its own box's corners hit the ground, each bounce turning it as a real board would)
  const lb = new THREE.Box3(), inv = new THREE.Matrix4().copy(obj.matrixWorld).invert(), tmp = new THREE.Box3();
  obj.traverse((o) => { if (o.isMesh && o.geometry) { o.geometry.computeBoundingBox(); tmp.copy(o.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); lb.union(tmp); } });
  const corners = []; for (const x of [lb.min.x, lb.max.x]) for (const y of [lb.min.y, lb.max.y]) for (const z of [lb.min.z, lb.max.z]) corners.push(new THREE.Vector3(x, y, z));
  const size = lb.getSize(new THREE.Vector3()), ctr = lb.getCenter(new THREE.Vector3());
  flyingParts.push({ obj, v, w: new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 10), rest: false, rigid: { corners, ctr, I: (size.lengthSq() || 0.5) / 12 } });
}
// A RIGID BODY ON THE GROUND (a brake board knocked flying): each corner of its box that's gone
// below the ground pushes back at that corner, so a corner strike flips it, an edge rocks it, a face
// lands it flat; friction drags it to a stop, and it rests however it fell
const _rc = new THREE.Vector3(), _rr = new THREE.Vector3(), _rv = new THREE.Vector3(), _rn = new THREE.Vector3(0, 1, 0), _rt = new THREE.Vector3();
function rigidGround(p, dt) {
  const o = p.obj, R = p.rigid; o.updateMatrixWorld(true);
  const com = _rc.copy(R.ctr).applyMatrix4(o.matrixWorld);
  let deepest = 0, hits = 0;
  for (const c of R.corners) {
    const wpt = _rr.copy(c).applyMatrix4(o.matrixWorld), g = groundAt(wpt.x, wpt.z), pen = g - wpt.y;
    if (pen <= 0) continue;
    hits++; deepest = Math.max(deepest, pen);
    const r = wpt.sub(com);                                   // (from its middle to the corner)
    const vp = _rv.copy(p.w).cross(r).add(p.v);               // (how fast that corner's moving)
    const vn = vp.y;
    if (vn < 0) {
      const rxn = _rt.copy(r).cross(_rn), j = -(1 + 0.3) * vn / (1 + rxn.lengthSq() / R.I);
      p.v.y += j; p.w.addScaledVector(rxn, j / R.I);
      // (friction at the corner: its sliding along the ground slowed)
      const tx = vp.x, tz = vp.z, tl = Math.hypot(tx, tz);
      if (tl > 1e-4) { const f = Math.min(tl, 0.5 * j) / tl; p.v.x -= tx * f; p.v.z -= tz * f; _rt.set(-tx * f, 0, -tz * f); p.w.addScaledVector(r.clone().cross(_rt), 1 / R.I); }
    }
  }
  if (hits) { o.position.y += deepest; p.w.multiplyScalar(Math.max(0, 1 - dt * 1.5)); p.v.x *= Math.max(0, 1 - dt * 0.8); p.v.z *= Math.max(0, 1 - dt * 0.8);
    if (p.v.length() < 0.25 && p.w.length() < 0.35) p.rest = true; }
}
// everyone out there (marshals, crews, medics, camera crews), this frame
const peopleHere = [];
const _pw = new THREE.Vector3(), _pv = new THREE.Vector3();
function gatherPeople() {
  peopleHere.length = 0;
  for (const p of PersonFigure.all) {
    if (!p.root.parent || !p.root.visible) continue;
    let o = p.root, shown = true; while (o) { if (!o.visible) { shown = false; break; } o = o.parent; }
    if (!shown) continue;
    p.root.getWorldPosition(_pw);
    peopleHere.push({ p, x: _pw.x, y: _pw.y, z: _pw.z });
  }
}
function personAt(pt) {
  for (const h of peopleHere) {
    const dx = pt.x - h.x, dz = pt.z - h.z;
    if (dx * dx + dz * dz > (h.p.ragdolled ? 0.6 : 0.12)) continue;
    if (pt.y < h.y - 0.2 || pt.y > h.y + (h.p.ragdolled ? 0.5 : 1.85)) continue;
    return h;
  }
  return null;
}
// PEOPLE ARE SOLID TO EACH OTHER: nobody walks through anybody. Anyone closer than two bodies' width to someone
// else is pushed apart, each by their share: someone walking into someone standing still shoulders them aside (the
// one standing gives way most), and a pit crew at work, someone getting in or out of a car, lying down or keyed
// into a move, holds their ground (others move round them)
const _sepA = new THREE.Vector3(), _sepB = new THREE.Vector3(), _sepL = [], _sepGrid = new Map();
function separatePeople() {
  const L = _sepL; L.length = 0; _sepGrid.clear();
  for (const p of PersonFigure.all) {
    if (!p.root.parent || !p.root.visible || p.dead || p.seated) continue;
    p.root.getWorldPosition(_sepA);
    const firm = p.rag || p.scripted || p.keyed || p.held?.length || (p.role && p.queue.length);
    const e = { p, x: _sepA.x, y: _sepA.y, z: _sepA.z, w: firm ? 0 : (p.isMe ? 0.4 : (p.moving || 0) > 0.2 ? 0.6 : 1), dx: 0, dz: 0 };
    L.push(e); const k = Math.floor(e.x / 2) * 73856093 ^ Math.floor(e.z / 2) * 19349663; let b = _sepGrid.get(k); if (!b) _sepGrid.set(k, b = []); b.push(e);
  }
  const R = 0.46;
  for (const a of L) {
    const gx = Math.floor(a.x / 2), gz = Math.floor(a.z / 2);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of _sepGrid.get((gx + i) * 73856093 ^ (gz + j) * 19349663) || []) {
      if (b === a) continue;
      if (Math.abs(a.y - b.y) > 1.2) continue;
      let dx = a.x - b.x, dz = a.z - b.z; const d = Math.hypot(dx, dz);
      if (d >= R || a.w + b.w <= 0) continue;
      if (d < 1e-4) { dx = Math.random() - 0.5; dz = Math.random() - 0.5; }
      const n = Math.hypot(dx, dz) || 1, over = (R - d) / 2, share = a.w / (a.w + b.w);   // (each pair seen twice: half each time)
      a.dx += dx / n * over * share; a.dz += dz / n * over * share;
    }
  }
  // (and nobody stands inside a vehicle: the safety car, the ambulance, the recovery truck and cranes. Walk into one and
  // you stop at its side; one turning up on top of someone shoves him out to the nearer side. The crew getting in and
  // out on their own errands are left to it)
  const VC = raceControl?.solidCircles?.() || [];
  if (VC.length) for (const e of L) {
    if (e.w === 0 && !e.p.isMe) continue;
    if (e.y - groundAt(e.x, e.z, e.y) > 0.8) continue;     // (up on its roof, or on the truck's bed: let him be)
    for (const [cx, cz, r] of VC) {
      const x = e.x + e.dx, z = e.z + e.dz, R = r + 0.28;
      let dx = x - cx, dz = z - cz; const d = Math.hypot(dx, dz);
      if (d >= R) continue;
      if (d < 1e-4) { dx = 1; dz = 0; }
      const n = Math.hypot(dx, dz) || 1;
      e.dx += dx / n * (R - d); e.dz += dz / n * (R - d);
    }
  }
  for (const e of L) {
    if (!e.dx && !e.dz) continue;
    const p = e.p, par = p.root.parent;
    _sepB.set(e.x + e.dx, e.y, e.z + e.dz); par.worldToLocal(_sepB); _sepA.set(e.x, e.y, e.z); par.worldToLocal(_sepA);
    p.x += _sepB.x - _sepA.x; p.z += _sepB.z - _sepA.z; p.root.position.x = p.x; p.root.position.z = p.z;
  }
}
// WHERE THE DETAIL IS CENTRED: the camera, except when you're someone in the sandbox, seen from behind: then him. Zooming the
// camera in and out on him (it goes up to 14 m back) moved the grass's and the trees' detail with it, and they thinned and
// thickened round him as if reloading
function focusAt(v) {
  const me = sandbox?.me; if (!me || sandbox.view === 1 || !me.root.parent) return v;
  const y = v.y; me.root.getWorldPosition(v); v.y = y; return v;
}
// BREATHING SMOKE (checked twice a second, for everyone within 80 m of the camera): thick smoke at head height counts.
// Ten seconds or more in it and coming out, a fit of coughing; thirty seconds in it and he passes out where he
// stands, and stays down
let smokeTick = 0.5, peopleTick = 0;
// PEOPLE FAR OFF NOT DRAWN: each person is nearly a hundred little pieces, each its own draw; marshals and crews a
// kilometre away were being drawn, tiny, hundreds of draws. Past 170 m (a couple of pixels high) they're hidden, and
// shown again as you come near. Anyone the game hid for its own reasons stays hidden
// (and the same for the service vehicles parked round the track (ambulances, cranes, safety cars): each nearly a
// hundred pieces too; past 350 m, not drawn)
let bigGroups = null, smallThings = null;
function cullPeople() {   // (never the player's own driver)
  const cam = camera.position;
  if (!bigGroups) { bigGroups = []; for (const c of scene.children) { if (c.type !== 'Group' || c === carModel.car) continue; let n = 0; c.traverse((o) => { if (o.isMesh) n++; }); if (n > 20 && n < 200 && new THREE.Box3().setFromObject(c).getSize(new THREE.Vector3()).length() < 14) bigGroups.push(c); } }   // (small things only: a person, a van; never a building or a whole layer of scenery)
  // (and every other small fixed thing standing alone, a sign, a post, a cone: hidden once it's only a few pixels
  // across, the smaller the sooner; 600 of them were being drawn a few hundred metres off)
  if (!smallThings) { smallThings = []; const box = new THREE.Box3(), v = new THREE.Vector3(), c = new THREE.Vector3();
    for (const o of scene.children) { if (o === carModel.car || o.isLight || o.isCamera || bigGroups.includes(o)) continue; let n = 0, other = false; o.traverse((k) => { if (k.isMesh) n++; if (k.isLight || k.isInstancedMesh || k.isSkinnedMesh || k.frustumCulled === false || (k.geometry && k.geometry.instanceCount !== undefined && k.geometry.instanceCount !== Infinity)) other = true; }); if (!n || other || n > 12) continue;   // (never what's drawn round the camera wherever it is, like the grass, the sky or the rain: those sit at the map's middle, and were being hidden once you drove 250 m from it)
      box.setFromObject(o); if (box.isEmpty()) continue; const sz = box.getSize(v).length(); if (sz > 10) continue; box.getCenter(c);
      smallThings.push({ o, cut: (sz * 150 + 100) ** 2, dx: c.x - o.position.x, dz: c.z - o.position.z }); } }
  for (const t of smallThings) {
    const o = t.o; if (!o.parent) continue;
    const dx = o.position.x + t.dx - cam.x, dz = o.position.z + t.dz - cam.z, far = dx * dx + dz * dz > t.cut;
    if (far && o.visible) { o.visible = false; o.userData.farHidden = true; }
    else if (!far && o.userData.farHidden) { o.visible = true; o.userData.farHidden = false; }
  }
  for (const g of bigGroups) {
    if (g === carModel.car || !g.parent) continue;
    const far = Math.hypot(g.position.x - cam.x, g.position.z - cam.z) > 350;
    if (far && g.visible) { g.visible = false; g.userData.farHidden = true; }
    else if (!far && g.userData.farHidden) { g.visible = true; g.userData.farHidden = false; }
  }
  for (const p of PersonFigure.all) {
    const r = p.root; if (!r?.parent) continue;
    const far = Math.abs(r.position.x - cam.x) > 170 || Math.abs(r.position.z - cam.z) > 170 || Math.hypot(r.position.x - cam.x, r.position.z - cam.z) > 170;
    if (far && r.visible && r.parent === scene && p !== sandbox?.me && p !== driverOut?.person) { r.visible = false; r.userData.farHidden = true; }
    else if (!far && r.userData.farHidden) { r.visible = true; r.userData.farHidden = false; }
  }
}
const CAM_STOPS = new Set(['armco', 'tyres', 'concrete', 'tecpro', 'fence', 'wall']);   // (what the orbiting camera stays this side of)
const _sm = new THREE.Vector3();
function breatheSmoke(dt) {
  const cam = camera.position;
  for (const p of PersonFigure.all) {
    if (!p.root?.parent || p.root.visible === false || p.seated) continue;
    p.root.getWorldPosition(_sm); if (Math.abs(_sm.x - cam.x) > 80 || Math.abs(_sm.z - cam.z) > 80) { p.smokeT = 0; continue; }
    const y = _sm.y + (p.rag || p.dead ? 0.3 : 1.6);
    const d = engineSmoke.densityAt(_sm.x, y, _sm.z) + dieselSmoke.densityAt(_sm.x, y, _sm.z) + smoke.densityAt(_sm.x, y, _sm.z) * 0.6;
    if (d > 0.35) {
      p.smokeT = (p.smokeT || 0) + dt;
      if (p.smokeT >= 30 && !p.dead) { p.queue.length = 0; p.knock((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6, true); p.dead = true; p.smokeT = 0; }
    } else if (p.smokeT) {
      if (p.smokeT >= 10 && !p.dead) p.coughT = 2.5 + Math.random() * 2.5;
      p.smokeT = 0;
    }
  }
}
// HOW BIG A CAR IS, measured off its own meshes once (in its own terms: the front and rear ends along it, its half
// width, how high it stands)
function footprint(obj) {
  if (!obj) return null;
  if (obj.userData._foot) return obj.userData._foot;
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert(), box = new THREE.Box3(), b = new THREE.Box3(), m = new THREE.Matrix4();
  obj.traverse((o) => { if (!o.isMesh || !o.visible || !o.geometry || o.isSkinnedMesh) return; const gm = o.geometry; if (!gm.boundingBox) gm.computeBoundingBox();
    if (!gm.boundingBox || !isFinite(gm.boundingBox.min.x)) return; b.copy(gm.boundingBox).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld));
    if (b.max.y - b.min.y < 3 && b.max.z - b.min.z < 8) box.union(b); });
  if (box.isEmpty()) return null;
  return (obj.userData._foot = { front: box.max.z, rear: box.min.z, hw: Math.max(box.max.x, -box.min.x), top: box.max.y - box.min.y });
}
// knock someone flying (v: the push, in the world; hard: always off his feet, never just a stumble)
function knockPerson(h, vx, vy, vz, hard = false) {
  // (into his own surroundings' terms: some people stand in a group that's moved or turned)
  const par = h.p.root.parent;
  _pv.set(vx, vy, vz);
  if (par) { par.updateMatrixWorld(); const a = par.worldToLocal(_pw.set(h.x, h.y, h.z)).clone(); _pv.copy(par.worldToLocal(_pw.set(h.x + vx, h.y + vy, h.z + vz))).sub(a); }
  h.p.knock(_pv.x, _pv.y, _pv.z, hard);
}

let hardestHit = 0;
let sweptFromX = null, sweptFromZ = null;
// how tall each kind of barrier is (m): fly higher than that and you clear it
const BARRIER_TOP = { armco: 0.97, tyres: 0.99, concrete: 1.37, bollard: 0.5, fence: 4, building: 50, tree: 50 };   // (as tall as each is built)
// BITS OF CAR AND THE BARRIERS: anything flying off a car (a panel, a wing,
// a wheel, the engine, a chunk of it) stops at a barrier, a wall or a tree
// instead of passing through it: it bounces back off it, and only clears it
// if it's flying higher than the top. Checked along the way it went since
// last time (prev to pos), so a fast one can't skip through between frames.
// pos and vel are changed in place; r: how big it is. True if it hit.
const _wp = { x: 0, y: 0, z: 0 };
// THE CARS, as boxes, for the same: yours and the computer cars. (Only
// coming at one from outside counts, so a bit breaking off inside a car
// still flies out; and a car driving into a bit lying there knocks it on.)
let carBoxTick = 0, carBoxAt = -1, carBoxList = [];          // (worked out once a frame)
function carBoxes() {
  if (carBoxAt === carBoxTick) return carBoxList;
  carBoxAt = carBoxTick; carBoxList = [];
  // (each car's box: half its length and width, how high it stands, and how fast it's going, in the world)
  const add = (P, L, W, top) => {
    const h = P.heading, ux = Math.sin(h), uz = Math.cos(h), vy = P.vy || 0;
    carBoxList.push({ x: P.x, z: P.z, ux, uz, L, W, top: groundAt(P.x, P.z) + top, sx: P.vx * ux + vy * Math.cos(h), sz: P.vx * uz - vy * Math.sin(h) });
  };
  add(physics, heavyMode ? 3.5 : IS_F1 ? 2.45 : 1.75, heavyMode ? 1.7 : 0.92, heavyMode ? 2.4 : IS_F1 ? 0.95 : 1.1);
  for (const c of aiField?.cars || []) if (!c.parked) add(c.physics, IS_F1 ? 2.45 : 1.75, 0.92, IS_F1 ? 0.95 : 1.1);
  return carBoxList;
}
const inCar = (b, x, z, r) => { const dx = x - b.x, dz = z - b.z, la = dx * b.ux + dz * b.uz, lb = dx * b.uz - dz * b.ux; return Math.abs(la) < b.L + r && Math.abs(lb) < b.W + r ? [la, lb] : null; };
function wallHit(prev, pos, vel, r = 0.15, bounce = 0.3) {
  const dx = pos.x - prev.x, dy = pos.y - prev.y, dz = pos.z - prev.z;
  const steps = Math.min(16, Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1)));
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    _wp.x = prev.x + dx * t; _wp.y = prev.y + dy * t; _wp.z = prev.z + dz * t;
    for (const c of collidersNear(_wp.x, _wp.z)) {
      if (c.kind === 'bollard' || c.minX > 1e5) continue;                   // (a cone gets knocked, not hit like a wall)
      if (!(_wp.x > c.minX - r && _wp.x < c.maxX + r && _wp.z > c.minZ - r && _wp.z < c.maxZ + r)) continue;
      const top = groundAt((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2) + (BARRIER_TOP[c.kind] ?? 50);
      if (_wp.y - r * 0.5 > top) continue;                                   // (over the top of it)
      let nx, nz, pen;
      if (c.ob) {
        const o = c.ob, ax = o.ux, az = o.uz, bx = o.uz, bz = -o.ux;
        const la = (_wp.x - o.x) * ax + (_wp.z - o.z) * az, lb = (_wp.x - o.x) * bx + (_wp.z - o.z) * bz;
        const pa = o.hl + r - Math.abs(la), pb = o.hw + r - Math.abs(lb);
        if (pa <= 0 || pb <= 0) continue;
        if (pb < pa) { nx = bx * Math.sign(lb || 1); nz = bz * Math.sign(lb || 1); pen = pb; } else { nx = ax * Math.sign(la || 1); nz = az * Math.sign(la || 1); pen = pa; }
      } else {
        const f = [[_wp.x - (c.minX - r), -1, 0], [(c.maxX + r) - _wp.x, 1, 0], [_wp.z - (c.minZ - r), 0, -1], [(c.maxZ + r) - _wp.z, 0, 1]];
        const m = f.reduce((a, b) => (b[0] < a[0] ? b : a)); pen = m[0]; nx = m[1]; nz = m[2];
      }
      // out onto the side it came from, and bounced back off it (skidding along it a little)
      pos.x = _wp.x + nx * (pen + 0.01); pos.y = _wp.y; pos.z = _wp.z + nz * (pen + 0.01);
      const vn = vel.x * nx + vel.z * nz;
      if (vn < 0) { vel.x -= (1 + bounce) * vn * nx; vel.z -= (1 + bounce) * vn * nz; vel.x *= 0.75; vel.z *= 0.75; }
      return true;
    }
    // a car
    for (const b of carBoxes()) {
      if (_wp.y - r * 0.5 > b.top) continue;
      const now = inCar(b, _wp.x, _wp.z, r);
      if (!now) continue;
      // (where it was a moment ago, against where the car was: inside already means it started there)
      if (inCar({ ...b, x: b.x - b.sx / 60, z: b.z - b.sz / 60 }, prev.x, prev.z, r)) continue;
      const [la, lb] = now, pa = b.L + r - Math.abs(la), pb = b.W + r - Math.abs(lb);
      let nx, nz, pen;
      if (pb < pa) { const sg = Math.sign(lb || 1); nx = b.uz * sg; nz = -b.ux * sg; pen = pb; } else { const sg = Math.sign(la || 1); nx = b.ux * sg; nz = b.uz * sg; pen = pa; }
      pos.x = _wp.x + nx * (pen + 0.01); pos.y = _wp.y; pos.z = _wp.z + nz * (pen + 0.01);
      // bounced off it as off a moving wall: its speed counts
      const rvx = vel.x - b.sx, rvz = vel.z - b.sz, vn = rvx * nx + rvz * nz;
      if (vn < 0) { vel.x -= (1 + bounce) * vn * nx; vel.z -= (1 + bounce) * vn * nz; vel.y = Math.max(vel.y, Math.min(4, -vn * 0.25)); }
      return true;
    }
  }
  return false;
}
// THE EDGE OF THE WORLD: an invisible wall following the circuit 50 m out from its edge, all the
// way round (the pit lane and garages are well inside). The car bounces softly off it, with no
// damage, so it can't wander off across the fields forever. The scenery carries on past it as normal.
const EDGE_OUT = 50, EDGE_HALF = 11;
// THE EDGE, 30 m past the track and its run-offs: a point past it, put back onto it (null if it's fine). Gives the
// new spot and the way out through the edge
const EDGE_PAST = 30;
function edgeBack(x, z) {
  if (!sepang?.edgeDist) return null;
  const e = sepang.edgeDist(x, z); if (e <= EDGE_PAST || e >= 99) return null;
  const p = sepang.nearestLine(x, z); if (!p) return null;
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d, k = e - EDGE_PAST + 0.05;
  return [x - nx * k, z - nz * k, nx, nz];
}                // (metres past the track's edge; the track's widest half)
const worldEdge = (() => {
  const line = sepang?.line;
  if (!line || !line.length) return null;
  const R = EDGE_HALF + EDGE_OUT, C = 4;
  // (a quick map of the squares surely inside: anything near a centre line point)
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of line) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  minX -= R + C; minZ -= R + C; maxX += R + C; maxZ += R + C;
  const W = Math.ceil((maxX - minX) / C), H = Math.ceil((maxZ - minZ) / C), inside = new Uint8Array(W * H);
  const sure = (R - C * 1.5) / C;
  for (let i = 0; i < line.length; i++) {
    const a = line[i], b = line[(i + 1) % line.length], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / C));
    for (let k = 0; k < n; k++) {
      const cx = (a.x + (b.x - a.x) * k / n - minX) / C, cz = (a.z + (b.z - a.z) * k / n - minZ) / C;
      for (let gx = Math.floor(cx - sure); gx <= Math.ceil(cx + sure); gx++) for (let gz = Math.floor(cz - sure); gz <= Math.ceil(cz + sure); gz++) {
        if (gx < 0 || gz < 0 || gx >= W || gz >= H || (gx - cx) ** 2 + (gz - cz) ** 2 > sure * sure) continue;
        inside[gz * W + gx] = 1;
      }
    }
  }
  return function keepIn() {
    // (now 30 m past the track and its run-offs, wherever they reach, the woods standing just beyond: nothing goes on
    // into the trees)
    { const back = edgeBack(physics.x, physics.z);
      if (back) {
        const nx = back[2], nz = back[3];
        physics.x = back[0]; physics.z = back[1];
        const fx = Math.sin(physics.heading), fz = Math.cos(physics.heading);
        let wx = fx * physics.vx + fz * physics.vy, wz = fz * physics.vx - fx * physics.vy;
        const out = wx * nx + wz * nz;
        if (out > 0) { wx -= nx * out * 1.3; wz -= nz * out * 1.3; }
        physics.vx = wx * fx + wz * fz; physics.vy = wx * fz - wz * fx;
        return;
      } }
    const gx = Math.floor((physics.x - minX) / C), gz = Math.floor((physics.z - minZ) / C);
    if (gx >= 0 && gz >= 0 && gx < W && gz < H && inside[gz * W + gx]) return;
    // near the edge: how far from the nearest point of the centre line (between its points)?
    let best = Infinity, bx = 0, bz = 0;
    for (let i = 0; i < line.length; i++) {
      const a = line[i], b = line[(i + 1) % line.length], vx = b.x - a.x, vz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((physics.x - a.x) * vx + (physics.z - a.z) * vz) / (vx * vx + vz * vz || 1)));
      const px = a.x + vx * t, pz = a.z + vz * t, d = (physics.x - px) ** 2 + (physics.z - pz) ** 2;
      if (d < best) { best = d; bx = px; bz = pz; }
    }
    const d = Math.sqrt(best);
    if (d <= R) return;
    // past it: back onto the wall, and the speed out through it turned round, softly
    const nx = (physics.x - bx) / d, nz = (physics.z - bz) / d;
    physics.x = bx + nx * (R - 0.02); physics.z = bz + nz * (R - 0.02);
    const fx = Math.sin(physics.heading), fz = Math.cos(physics.heading);
    let wx = fx * physics.vx + fz * physics.vy, wz = fz * physics.vx - fx * physics.vy;
    const out = wx * nx + wz * nz;
    if (out > 0) { wx -= nx * out * 1.3; wz -= nz * out * 1.3; }
    physics.vx = wx * fx + wz * fz; physics.vy = wx * fz - wz * fx;
  };
})();

function collide(now) {
  const toX = physics.x, toZ = physics.z;
  const fromX = sweptFromX, fromZ = sweptFromZ;
  sweptFromX = toX; sweptFromZ = toZ;
  if (physics.air && physics.airHeight > 6) return;     // (high up, clear of everything)
  if (heavyMode) crushUnder(now);
  const speedBefore = Math.hypot(physics.vx, physics.vy);
  hardestHit = 0;
  // Fast: the car can move most of a metre in one frame, and a tyre wall's
  // barely more than that deep, so check the whole way it came, in short
  // steps, and stop it at the first touch (otherwise a nose that got more
  // than halfway in was pushed out of the far side: through the wall)
  if (fromX != null && teleportGrace <= 0) {
    const d = Math.hypot(toX - fromX, toZ - fromZ);
    if (d > 0.25 && d < 8) {
      const n = Math.ceil(d / 0.25);
      for (let k = 1; k <= n; k++) {
        physics.x = fromX + (toX - fromX) * k / n; physics.z = fromZ + (toZ - fromZ) * k / n;
        if (findContact()) break;
      }
    }
  }
  for (let iter = 0; iter < 4; iter++) {
    const k = findContact();
    if (!k) break;
    physics.x += k.nx * k.depth;
    physics.z += k.nz * k.depth;
    const h = physics.heading;
    const fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
    let vx = fx * physics.vx + lx * physics.vy, vz = fz * physics.vx + lz * physics.vy;
    let w = physics.yawRate;
    const rx = k.px - physics.x, rz = k.pz - physics.z;
    const pvx = vx + w * rz, pvz = vz - w * rx;                     // how fast that part of the car is moving
    const vn = pvx * k.nx + pvz * k.nz;
    if (vn >= 0) continue;                                          // already moving away
    // A bollard just gets knocked flat: it doesn't stop the car
    if (k.c.kind === 'bollard') { const res = k.c.hit?.({ x: k.px, z: k.pz }, { x: k.nx, z: k.nz }, -vn); if (res?.fling) flingAway(res.fling, -k.nx, -k.nz, -vn * 0.6); continue; }
    // METAL ON METAL, OR ON CONCRETE: rubbing or hitting the Armco, a wire fence or a concrete wall throws
    // sparks from where they touch, more the faster it's scraping and the harder it's pushed in
    if (!WASHER && (k.c.kind === 'armco' || k.c.kind === 'fence' || k.c.kind === 'concrete' || k.c.kind === 'building')) {
      const tang = Math.abs(pvx * -k.nz + pvz * k.nx), rub = tang + 2 * -vn;
      if (rub > 4) { sparkCarry2 += rub * 0.6 * fixedDt; const gy = groundAt(k.px, k.pz);
        while (sparkCarry2 >= 1) { sparkCarry2 -= 1; _skP.set(k.px, gy + 0.25 + Math.random() * 0.25, k.pz); debris.spawnRimSpark(_skP, carVelocity, physics.heading, gy, false); }
        debris.sparks.geometry.attributes.aSize.needsUpdate = true; } }
    const props = HIT[k.c.kind] || HIT.building;
    let bounce = props.bounce;
    // Which part of the car hit: the push from the wall in the car's own
    // terms (pushed backwards = a front hit, sideways = a side hit)
    const nf = k.nx * fx + k.nz * fz, nl = k.nx * lx + k.nz * lz;
    const zone = nf < -0.6 ? 'front' : nf > 0.6 ? 'rear' : nl > 0 ? 'right' : 'left';
    const along = rx * fx + rz * fz, across = rx * lx + rz * lz;
    const hitSpeed = -vn * (CRASH_SOFT[k.c.kind] ?? 1);
    hardestHit = Math.max(hardestHit, hitSpeed);
    if (hitSpeed > 2.5 && now - lastCrashAt > 0.3 && !heavyMode) {   // (the heavy barely notices)
      lastCrashAt = now;
      if (hitSpeed > 12) crashFlash = 1.5;      // (the marshals near it flinch)
      if (hitSpeed > 30 && teleportGrace <= 0 && !physics.damageOff) raceControl?.medical?.({ x: physics.x, z: physics.z });   // (a big one: the medical car's sent)
      if (teleportGrace <= 0 && !physics.damageOff) { noteBigHit(hitSpeed, zone); cellHit(hitSpeed, zone); }
      headKick(hitSpeed, zone);                                   // (his head thrown by the hit)
      physics.crashHit({ zone, speed: hitSpeed, along, across });
      // Dent the body where it struck (on the bodywork, not the wheel
      // that may have touched first), pushed in the way the wall pushed
      // (the harder the hit, the deeper and wider: and a big one crumples
      // the car further back in steps, like a real crumple zone folding up)
      if (hitSpeed > 3) {
        const k0px = k.px, k0pz = k.pz;
        const depth = Math.min(0.55, (hitSpeed - 3) * 0.018);
        const radius = 0.2 + Math.min(0.55, hitSpeed * 0.014);
        const NOSE = IS_F1 ? 2.35 : 1.5, TAIL = IS_F1 ? -1.9 : -1.5;
        const folds = hitSpeed > 28 ? 3 : hitSpeed > 16 ? 2 : 1;
        for (let k = 0; k < folds; k++) {
          const f = 1 - k * 0.3, back = k * (IS_F1 ? 0.6 : 0.45);
          // (a car with a crush frame: the wall driven into it, once, and the body follows)
          if (crushFrame) { if (k === 0 && hitSpeed > 4.5) { const lp = carModel.car.worldToLocal(_cfp.set(k0px, vehicleGroundY() + 0.4, k0pz)); if (crushFrame.impact(lp.x, 0.4, lp.z, nl, nf, hitSpeed) > 0) { reshapeBody(crushFrame.reach); crushBreaks(); tearChunks(); } } continue; }
          if (zone === 'rear' && IS_ROAD && k === 0) { tailCrush = Math.min(0.6, tailCrush + (hitSpeed - 3) * 0.02 * Math.min(1, Math.abs(nf) + 0.2)); if (hitSpeed > 5) tailLamps = Math.max(tailLamps, hitSpeed > 13 ? 2 : 1); }
          if (zone === 'front' && IS_F1 && k === 0) noseCrush = Math.min(1.2, noseCrush + (hitSpeed - 3) * 0.022 * Math.max(0, -nf));
          if (zone === 'front') dentBody(Math.max(-0.28, Math.min(0.28, across)) * f, 0.4, NOSE - back, nl, nf, depth * f, radius);
          else if (zone === 'rear') dentBody(Math.max(-0.7, Math.min(0.7, across)) * f, 0.52, TAIL + back, nl, nf, depth * 0.9 * f, radius);
          else if (k === 0) dentBody(zone === 'left' ? 0.45 : -0.45, 0.42, Math.max(-1.3, Math.min(1.45, along)), nl, nf, depth * 0.7, radius);
        }
        flushDents();
      }
    }
    // A proper hit: the barrier reacts (dents, squashes, cracks)
    if (k.c.hit && -vn > 1.5 && now - (lastHit.get(k.c) ?? -9) > 0.25) {
      lastHit.set(k.c, now);
      // (the washing machine leaves no marks: it bounces off without denting anything)
      const res = WASHER ? { absorb: 0.35 } : k.c.hit({ x: k.px, z: k.pz }, { x: k.nx, z: k.nz }, -vn, { x: carVelocity.x, z: carVelocity.z });   // (and which way the car was going: tyres shoved and thrown that way)
      if (res?.fling) flingAway(res.fling, -k.nx, -k.nz, -vn * 0.5);
      // (a barrier badly hit: race control sends a repair crew, and a safety car or a red flag)
      if (!WASHER && -vn > 18 && teleportGrace <= 0 && (k.c.kind === 'armco' || k.c.kind === 'tyres' || k.c.kind === 'fence')) raceControl?.barrierHit?.({ x: k.px, z: k.pz }, -vn, k.c.kind);
      if (res?.absorb) bounce *= 1 - res.absorb;                    // a barrier that gives way bounces you back less
      if (res?.chips) {
        chipVel.set(k.nx * 3, 0, k.nz * 3).addScaledVector(carVelocity, 0.3);
        for (let i = 0; i < res.chips; i++) chips.spawn({ x: k.px, z: k.pz }, chipVel, 1);
      }
    }
    // Stop (and bounce) the motion into the wall
    const rn = rz * k.nx - rx * k.nz;
    const jn = -(1 + bounce) * vn / (1 / CAR_MASS + rn * rn / CAR_INERTIA);
    vx += jn * k.nx / CAR_MASS; vz += jn * k.nz / CAR_MASS; w += rn * jn / CAR_INERTIA;
    // Friction along the wall (no more than the push allows)
    const tx = -k.nz, tz = k.nx;
    const vt = (vx + w * rz) * tx + (vz - w * rx) * tz;
    // Sliding along it: scratches (the Caterham's sides have their own
    // fitted ones; anywhere else, and anywhere on the TT-88, painted on
    // the panel that touched)
    if (Math.abs(vt) > 2 && now - lastScratchAt > 0.05 && !heavyMode) {
      lastScratchAt = now;
      if (!IS_F1 && (zone === 'left' || zone === 'right')) addScratch(along, zone === 'left', Math.min(1, Math.abs(vt) / 15));
      else { scrA.set(k.px, vehicleGroundY() + 0.3, k.pz); addPaintScratch(scrA, k.nx, k.nz, Math.min(1.5, Math.abs(vt) / 10)); }
    }
    // a hard hit marks the paint where it struck, too
    if (-vn > 4 && !heavyMode && now - lastScratchAt > 0.02) { scrA.set(k.px, vehicleGroundY() + 0.3, k.pz); addPaintScratch(scrA, k.nx, k.nz, 1.2); }
    const rt = rz * tx - rx * tz;
    let jt = -vt / (1 / CAR_MASS + rt * rt / CAR_INERTIA);
    jt = Math.max(-props.grip * jn, Math.min(props.grip * jn, jt));
    vx += jt * tx / CAR_MASS; vz += jt * tz / CAR_MASS; w += rt * jt / CAR_INERTIA;
    physics.vx = vx * fx + vz * fz;
    physics.vy = vx * lx + vz * lz;
    physics.yawRate = w;
  }
  sweptFromX = physics.x; sweptFromZ = physics.z;
  // Stopped dead from 150 km/h or more by something solid (not a scrape,
  // and never the game moving the car): it goes up
  const speedAfter = Math.hypot(physics.vx, physics.vy);
  if (speedBefore >= 150 / 3.6 && hardestHit >= 0.6 * speedBefore && speedAfter < speedBefore * 0.25
      && teleportGrace <= 0 && !heavyMode && !physics.damageOff && !physics.wrecked) {
    if (speedBefore >= 180 / 3.6) splitCar();      // (the very biggest: broken in two)
    physics.explode();
    driverKilled();                                // (with him still in it)
  }
}

// ---------------------------------------------------------------------
// SOUND
// Browsers block sound until the player interacts, so it starts on the
// first key press or tap. Buildings and walls reflect the car's sound
// back as echoes (see EchoSystem in sound.js).
// ---------------------------------------------------------------------
const engineSound = new EngineSound(CATERHAM);
if (WASHER) engineSound.setWasher?.(true);     // (the washing machine: its tune, not an engine)
// (If the browser is still using an older saved sound.js, skip the echoes
// rather than stopping the game; they'll work after a refresh)
if (typeof engineSound.echo.addBox === 'function') {
  for (const e of echoSurfaces) engineSound.echo.addBox(e.min, e.max, e.reflect);
} else {
  console.warn('Echoes off: sound.js is an older version. Refresh to update it.');
}
const startSound = () => {
  engineSound.start();
  soundHint.style.display = 'none';
};
window.addEventListener('keydown', startSound);
window.addEventListener('pointerdown', startSound);

// Controls guide in the corner label
const info = document.getElementById('info');
info.innerHTML =
  '<b>Track Tester</b><br>' +
  'W / S: throttle, brake · A / D: steer<br>' +
  'Space: handbrake · X: clutch · Q / E or , / . : shift<br>' +
  'Reverse: Q from 1st (manual), R (auto, CVT)<br>' +
  'T: gearbox · arrow on the right: gearbox and assists · J: skip ahead in a race<br>' +
  (HAS_LIGHTS ? 'F: horn · G: lights · ' + (IS_R90 || IS_R91 || IS_R85 ? 'H: pop-ups · ' : '') : '') + 'M: mute · C: camera (drag to look around in the on-car views) · Backspace: reset<br>' +
  '<span id="soundhint" style="color:#ffd76a">Press any key or tap for sound</span>';
const soundHint = document.getElementById('soundhint');
// The lap timing sits under the controls guide, and the race order under the lap timing
// (re-placed every quarter second, since the guide's height changes with the window and the sound hint)
setInterval(() => {
  const stack = (el, above) => {
    if (!el || !above || getComputedStyle(above).display === 'none') return above;
    const z = parseFloat(getComputedStyle(el).zoom) || 1;
    el.style.top = ((above.getBoundingClientRect().bottom + 8) / z) + 'px';
    return el;
  };
  const lap = stack(document.getElementById('lap-panel'), info);
  stack(document.getElementById('race-board'), lap || info);
}, 250);

// PHONES AND TABLETS: the menus and the timing drawn smaller, so they
// don't fill the screen (the dash and the driving controls keep their size)
{ const st = document.createElement('style');
  st.textContent = `@media (pointer: coarse) {
    #sidepanel, #lap-panel, #pause-screen > *, #garage > *, #updates > *, #info { zoom: 0.74; }
  }`;
  document.head.appendChild(st); }
// Phones and tablets: on-screen controls, and no keyboard guide
const touchMode = isTouchDevice();
const touchUI = touchMode ? new TouchControls() : null;
if (touchMode) info.style.display = 'none';

window.addEventListener('handbrakestyle', (e) => { globalThis.__hbStyle = e.detail; physics.handbrakeStyle = e.detail; });   // (classic drift or full spin: see the side panel)
// Dashboard: rev counter, speedometer with shift lights, side panel
const hud = new Hud({
  redline: CATERHAM.redline,
  onTransmission: (name) => physics.setTransmission(name),
  onAssist: (name, on) => { physics.assists[name] = on; },
  onEngine: (key) => { if (ENGINES[key]) { setCar(carKind, key); showToast(ENGINES[key].name.toUpperCase()); } },
  damageOn,
  detailCrush: IS_F05 ? detailCrush : null,
  onDetailCrush: (on) => { setDetailCrush(on); showToast(on ? 'DETAILED CRUSH ON' : 'DETAILED CRUSH OFF: SIMPLE DENTS'); },
  // (only the public codes work here)
  onCode: (c) => { const k = String(c || '').toUpperCase().replace(/\s+/g, ''); return (k === 'CATERHAM' || k === 'WASHED') && enterCode(k); },
  onDamage: (on) => {
    damageOn = on;
    applyDamageSetting();
    try { localStorage.setItem('tracktester-damage', on ? 'on' : 'off'); } catch (e) { /* storage blocked */ }
    showToast(on ? 'DAMAGE ON' : physics.engineDead || physics.radiator < 1 || physics.suspDamage.some((d) => d > 0) ? 'DAMAGE OFF: BACK ON TRACK TO FIX THE CAR' : 'DAMAGE OFF: ONLY SCRATCHES AND DENTS');
  },
  onTyres: (id) => { physics.setTyres(id); tyreLooks.apply(id); },
  // Track picker: remember the choice and reload to build it
  track: TRACK,
  onTrack: (id) => {
    try { localStorage.setItem(TRACK_KEY, id); } catch (e) { /* storage blocked */ }
    location.reload();
  },
  tyreOptions: TYRES,
  compact: touchMode,   // mini gauges at the top on phones
  timeSpeeds: TIME_SPEEDS,
  onWhatsNew: () => updateScreen.openAll(),
  onSky: {
    // (paused, a phone's menu open: the sky and the clock redrawn at once for the change, not only on carrying on)
    time: (h) => { sky.setTime(h); skyWhilePaused(); },
    speed: (x) => { sky.setSpeed(x); skyWhilePaused(); },
    lock: (on) => { sky.setLocked(on); skyWhilePaused(); },
    weather: (w) => { sky.setWeather(w); skyWhilePaused(); },
    changing: (on) => { sky.setChanging(on); skyWhilePaused(); },
  },
});
hookDials();
// The car's own dashboard dials show the HUD's drawings (cockpit.js)
cockpit.useHudDials(hud.parts);

// ---------------------------------------------------------------------
// CAMERAS (press C to cycle):
//   chase     - behind and above the car
//   close     - a closer, lower chase
//   bonnet    - on the bonnet, looking ahead
//   cockpit   - the driver's eyes: wheel, hands, dials and mirrors
//   tcam      - on top of the roll bar, like a racing car's T-camera
//   showroom  - orbit around the car
// In the cameras fixed to the car (bonnet, cockpit, T-cam) you can drag to
// look around, even straight up at the sky.
// ---------------------------------------------------------------------
const CAMERA_MODES = ['chase', 'close', 'bonnet', 'turret', 'cockpit', 'tcam', 'showroom', 'spectator'];   // ('spectator': fly about freely, the car left parked)   // ('turret': the heavy's crew view only)
const CAMERA_FOV = { chase: 50, close: 58, bonnet: 66, turret: 80, cockpit: 70, tcam: 62, showroom: 50, spectator: 60 };
// Cameras fixed to the car: where they sit, and how far they look down
// =====================================================================
// THE HEAVY'S GUN: left-click (a click, not a drag) fires the
// 90 mm. The barrel recoils and the hull rocks back, there's a flash, a
// blast of smoke and dust, and a tracer flies out. Where it lands: a
// fireball, a flash, a cloud of smoke and dirt, a scorch mark, and a boom
// that arrives later the further away it is. 34 rounds, about 6.5 s to
// load each one. Computers only.
// =====================================================================
const GUN = { rounds: 34, reload: 0, RELOAD: 6.5, SPEED: 700 };
const shells = [];
// TRACERS: every round burns as it flies, a white-hot core in a soft
// orange glow, so you can follow where your shots go (day or night)
const TRACER = {
  core: new THREE.MeshBasicMaterial({ color: 0xfff0d0, toneMapped: false }),
  glow: new THREE.MeshBasicMaterial({ color: 0xff7a24, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  geo: {},
};
function makeTracer(len, core, glow) {
  const key = `${len},${core},${glow}`;
  const G = TRACER.geo[key] || (TRACER.geo[key] = { c: new THREE.BoxGeometry(core, core, len), g: new THREE.BoxGeometry(glow, glow, len * 1.15) });
  const t = new THREE.Group();
  t.add(new THREE.Mesh(G.c, TRACER.core), new THREE.Mesh(G.g, TRACER.glow));
  t.children[1].renderOrder = 2;
  return t;
}
const blastLight = new THREE.PointLight(0xffa64d, 0, 60, 2);
scene.add(blastLight);
const muzzleLight = new THREE.PointLight(0xffc27a, 0, 30, 2);
scene.add(muzzleLight);
let shake = 0;                      // camera shake, dying away
// scorch marks: dark, soft-edged rings of burnt ground
const scorchTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(10,9,8,0.95)');
  grad.addColorStop(0.55, 'rgba(25,20,15,0.7)');
  grad.addColorStop(1, 'rgba(30,25,20,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const scorchGeo = new THREE.CircleGeometry(1, 20);
scorchGeo.rotateX(-Math.PI / 2);
const scorches = new THREE.InstancedMesh(scorchGeo, new THREE.MeshStandardMaterial({ map: scorchTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 30);
scorches.count = 0;
scorches.frustumCulled = false;
scene.add(scorches);
let nextScorch = 0;
const fxM = new THREE.Matrix4(), fxQ = new THREE.Quaternion(), fxS = new THREE.Vector3(), fxP = new THREE.Vector3(), fxV = new THREE.Vector3();
const muzzlePos = new THREE.Vector3(), muzzleDir = new THREE.Vector3();

function fireGun() {
  if (!heavyMode || GUN.reload > 0 || GUN.rounds <= 0) return;
  GUN.rounds--;
  GUN.reload = GUN.RELOAD;
  heavy.muzzle(muzzlePos, muzzleDir);
  // the shell (with the heavy's own speed added), and its tracer
  const tracer = makeTracer(3, 0.06, 0.26);   // (the big gun's: a long, fat streak)
  scene.add(tracer);
  shells.push({ p: muzzlePos.clone(), v: muzzleDir.clone().multiplyScalar(GUN.SPEED).add(carVelocity), t: 0, tracer });
  // the gun and hull kick back
  heavy.fired(GUN.rounds);
  heavyPhys.recoilKick(heavy.turretYaw);
  // flash, flame, a blast of smoke and dust round the muzzle
  muzzleLight.position.copy(muzzlePos);
  muzzleLight.intensity = 40;
  for (let k = 0; k < 8; k++) {
    fxP.copy(muzzlePos).addScaledVector(muzzleDir, 0.3 + Math.random() * 1.2);
    flames.spawn(fxP, 1, fxV.copy(muzzleDir).multiplyScalar(8 + Math.random() * 6));
  }
  for (let k = 0; k < 18; k++) {
    fxP.copy(muzzlePos).addScaledVector(muzzleDir, Math.random() * 3);
    fxV.copy(muzzleDir).multiplyScalar(4 + Math.random() * 8);
    fxV.x += (Math.random() - 0.5) * 4; fxV.z += (Math.random() - 0.5) * 4;
    dust.spawn(fxP, 1, fxV);
  }
  // the ground under the muzzle blasted up into dust
  for (let k = 0; k < 14; k++) {
    fxP.copy(muzzlePos).addScaledVector(muzzleDir, 1 + Math.random() * 3);
    fxP.y = groundAt(fxP.x, fxP.z) + 0.2;
    dust.spawn(fxP, 1, fxV.set((Math.random() - 0.5) * 6, 1, (Math.random() - 0.5) * 6));
  }
  engineSound.playCannon();
  shake = Math.max(shake, 0.35);
}

// THE COAXIAL MACHINE GUN: hold T. A 7.62 mm gun mounted beside the
// 90 mm, so it fires wherever the gunner is aiming: about 750 rounds a
// minute, every fourth one a tracer, puffs of dirt where they land.
const COAX = { rounds: 3000, RATE: 12.5, SPEED: 840, wait: 0, held: false, n: 0 };
const bullets = [];
const bulletGeo = new THREE.BoxGeometry(0.02, 0.02, 0.9);
const bulletMat = new THREE.MeshBasicMaterial({ color: 0xff7a3a });
window.addEventListener('keydown', (e) => { if (e.code === 'KeyT' && heavyMode) COAX.held = true; });
window.addEventListener('keyup', (e) => { if (e.code === 'KeyT') COAX.held = false; });
window.addEventListener('blur', () => { COAX.held = false; });
const coaxMuzzlePos = new THREE.Vector3(), coaxMuzzleDir = new THREE.Vector3();
function fireCoax() {
  COAX.rounds--;
  heavy.coaxMuzzle(coaxMuzzlePos, coaxMuzzleDir);
  // a little scatter
  coaxMuzzleDir.x += (Math.random() - 0.5) * 0.004;
  coaxMuzzleDir.y += (Math.random() - 0.5) * 0.004;
  coaxMuzzleDir.z += (Math.random() - 0.5) * 0.004;
  coaxMuzzleDir.normalize();
  // (every round a tracer now)
  COAX.n++;
  const tracer = makeTracer(2.2, 0.025, 0.12);
  scene.add(tracer);
  bullets.push({ p: coaxMuzzlePos.clone(), v: coaxMuzzleDir.clone().multiplyScalar(COAX.SPEED).add(carVelocity), t: 0, tracer });
  muzzleLight.position.copy(coaxMuzzlePos);
  muzzleLight.intensity = Math.max(muzzleLight.intensity, 6);
  if (Math.random() < 0.5) dust.spawn(fxP.copy(coaxMuzzlePos).addScaledVector(coaxMuzzleDir, 0.4), 1, fxV.copy(coaxMuzzleDir).multiplyScalar(3));
  engineSound.playMG?.();
  shake = Math.max(shake, 0.03);
}
function updateCoax(dt) {
  COAX.wait -= dt;
  if (!heavyMode) COAX.held = false;
  while (COAX.held && COAX.rounds > 0 && COAX.wait <= 0) { fireCoax(); COAX.wait += 1 / COAX.RATE; }
  if (!COAX.held) COAX.wait = Math.max(COAX.wait, 0);
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    let hit = false;
    const steps = 8, h = dt / steps;
    for (let k = 0; k < steps && !hit; k++) {
      b.v.y -= 9.81 * h;
      b.p.addScaledVector(b.v, h);
      b.t += h;
      if (b.t > 0.005) {
        // someone hit: knocked off their feet, the way the round was going
        const who = personAt(b.p);
        if (who) { const sp = Math.hypot(b.v.x, b.v.z) || 1; knockPerson(who, b.v.x / sp * 4.5, 1.8, b.v.z / sp * 4.5); hit = true; break; }
        // a sign: shot off its post
        for (const c of collidersNear(b.p.x, b.p.z)) {
          if ((c.kind !== 'bollard' && c.kind !== 'billboard') || b.p.x < c.minX || b.p.x > c.maxX || b.p.z < c.minZ || b.p.z > c.maxZ) continue;
          const res = c.hit?.({ x: b.p.x, z: b.p.z }, { x: -b.v.x, z: -b.v.z }, 10);
          if (res?.fling) flingAway(res.fling, b.v.x, b.v.z, 4);
        }
        if (shellHit(b.p)) hit = true;
      }
    }
    if (b.tracer) { b.tracer.position.copy(b.p); b.tracer.lookAt(fxP.copy(b.p).add(b.v)); }
    if (hit || b.t > 2.5) {
      if (hit) {
        // a puff of dirt (or dust off whatever it hit)
        for (let k = 0; k < 3; k++) dust.spawn(b.p, 1, fxV.set((Math.random() - 0.5) * 3, 1.5 + Math.random() * 3, (Math.random() - 0.5) * 3));
      }
      if (b.tracer) scene.remove(b.tracer);
      bullets.splice(i, 1);
    }
  }
}

function explode(at) {
  blastLight.position.copy(at).y += 1.5;
  blastLight.intensity = 90;
  for (let k = 0; k < 22; k++) {
    fxP.copy(at).add(fxV.set((Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2));
    flames.spawn(fxP, 1, fxV.set((Math.random() - 0.5) * 6, 2 + Math.random() * 5, (Math.random() - 0.5) * 6));
  }
  for (let k = 0; k < 26; k++) {
    fxP.copy(at).add(fxV.set((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3));
    dieselSmoke.spawn(fxP, 1, fxV.set((Math.random() - 0.5) * 5, 3 + Math.random() * 6, (Math.random() - 0.5) * 5));
  }
  for (let k = 0; k < 30; k++) {
    fxP.copy(at).add(fxV.set((Math.random() - 0.5) * 2, 0.2, (Math.random() - 0.5) * 2));
    dust.spawn(fxP, 1, fxV.set((Math.random() - 0.5) * 12, 4 + Math.random() * 10, (Math.random() - 0.5) * 12));
  }
  // a scorch mark on the ground
  const gy = groundAt(at.x, at.z);
  if (at.y - gy < 1.5) {
    lieOnGround(fxQ, at.x, at.z, Math.random() * 6.28);
    fxM.compose(fxP.set(at.x, gy + 0.012, at.z), fxQ, fxS.setScalar(1.6 + Math.random() * 0.8));
    scorches.setMatrixAt(nextScorch, fxM);
    nextScorch = (nextScorch + 1) % 30;
    scorches.count = Math.max(scorches.count, nextScorch === 0 ? 30 : nextScorch);
    scorches.instanceMatrix.needsUpdate = true;
  }
  // the blast wrecks whatever's close: barriers bend, fences cave in,
  // tyre walls burst, walls crack, chips fly (harder the closer it is)
  const R = 7;
  for (const c of COLLIDERS) {
    if (!c.hit) continue;
    const cx = Math.max(c.minX, Math.min(c.maxX, at.x)), cz = Math.max(c.minZ, Math.min(c.maxZ, at.z));
    const dx = cx - at.x, dz = cz - at.z, dd = Math.hypot(dx, dz);
    if (dd > R) continue;
    const power = 1 - dd / R;
    // the face towards the blast (pointing back at it)
    let nx = -dx / (dd || 1), nz = -dz / (dd || 1);
    if (dd < 0.05) { nx = 0; nz = 1; }
    for (let k = 0; k < (power > 0.6 ? 3 : 1); k++) {
      const off = (k - 1) * 1.2;
      const res = c.hit({ x: cx + nz * off, z: cz - nx * off }, { x: nx, z: nz }, 12 + 30 * power);
      if (res?.fling) flingAway(res.fling, -nx, -nz, 6 + 14 * power);
      if (res?.chips) for (let i = 0; i < res.chips + 4; i++) chips.spawn({ x: cx, z: cz }, chipVel.set(-nx * 8, 0, -nz * 8), 1);
    }
  }
  // trees close by are blown over, away from the blast
  for (const c of COLLIDERS) {
    if (c.kind !== 'tree' || !c.tree || c.tree.down) continue;
    const dx = c.tree.x - at.x, dz = c.tree.z - at.z, dd = Math.hypot(dx, dz);
    if (dd < 6) fellTree(c, dx || 1, dz, 0.4 + (1 - dd / 6) * 1.2);
  }
  // and anyone near is knocked flying (the closer, the harder)
  gatherPeople();
  for (const h of peopleHere) {
    const dx = h.x - at.x, dz = h.z - at.z, dd = Math.hypot(dx, dz);
    if (dd > 11) continue;
    const pw = 1 - dd / 11, sp = 3 + 15 * pw;
    knockPerson(h, dx / (dd || 1) * sp, 2 + 8 * pw, dz / (dd || 1) * sp);
  }
  // AI cars nearby are flung into the air, tumbling (ai.js)
  aiField?.blast(at, 9);
  const d = camera.position.distanceTo(at);
  engineSound.playExplosion(d);
  shake = Math.max(shake, 0.6 / (1 + d / 25));
}

// what a shell hits: the ground, or a wall, building, barrier or tree
function shellHit(p) {
  const gy = groundAt(p.x, p.z);
  if (p.y <= gy + 0.05) { p.y = gy + 0.05; return true; }
  if (aiField?.hitTest(p)) return true;          // (an AI car)
  if (personAt(p)) return true;                  // (someone standing there)
  if (p.y - gy > 12) return false;
  for (const c of COLLIDERS) {
    if (p.x < c.minX || p.x > c.maxX || p.z < c.minZ || p.z > c.maxZ) continue;
    if (p.y - gy < (c.kind === 'tree' ? 10 : 3)) return true;
  }
  return false;
}

// RUN DOWN: anyone the car drives into is knocked flying, thrown ahead
// of it and up, tumbling, as hard as it hit them. Slow, they pick
// themselves up; the faster it hits, the likelier it kills them (from a
// chance at 20 km/h to certain by 80), and then they stay down
// THE CAR'S SHAPE from above, for hitting people: where there's actually car.
// A single-seater is its wheels, its narrow nose, the wide front wing, the
// sidepods and the rear wing, with gaps between; others are their body.
// (along, side) in the car's own frame; pad = how far round it counts
function carTouches(along, side, pad) {
  if (heavyMode) return Math.abs(along) < 3.6 + pad && Math.abs(side) < 1.8 + pad;
  const box = (a0, a1, hw) => along > a0 - pad && along < a1 + pad && Math.abs(side) < hw + pad;
  if (!IS_F1) return box(-CAR_REAR, CAR_FRONT, CAR_HALF_W);
  for (const [x, , z, front] of WHEELS) { const wr = WHEEL_RADIUS + pad; if ((along - z) ** 2 / (wr * wr) + (side - x) ** 2 / ((0.22 + pad) ** 2) < 1) return true; }
  // (the nose and the tail out to where the car really ends: its crash structures hit people too)
  const F = footprint(carModel.car), FR = Math.max(CAR_FRONT, F?.front ?? 0), RR = Math.max(CAR_REAR, -(F?.rear ?? 0));
  return box(FR - 0.65, FR, 0.9) || box(0.9, FR, 0.2) || box(-1.25, 0.75, 0.72) || box(-1.25, 0.9, 0.36) || box(-RR, -1.25, 0.48);
}

// WHAT IT DOES TO SOMEONE, by how fast he was hit (km/h): a knock he gets up from, or knocked
// out cold, lying there till the medics come. No gore: a body is thrown and tumbles (the ragdoll),
// never torn apart, and nobody bleeds.
function hurtPerson(h, kmh) {
  const P = h.p;
  if (Math.random() < Math.max(0, Math.min(1, (kmh - 20) / 60))) P.dead = true;           // (out cold: he stays down)
}
const _bp = new THREE.Vector3(), _bv = new THREE.Vector3();

// BLOOD: red droplets flung out, falling and splashing into spots on the
// ground; and a pool spreading under anyone left lying hurt
const blood = (() => {
  const N = Q(160, 320), D = Q(60, 140);
  const drop = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.03, 0), new THREE.MeshStandardMaterial({ color: 0x7a0a0a, roughness: 0.35 }), N);
  const spot = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5c0707, roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -3, transparent: true, opacity: 0.92, depthWrite: false }), D);
  drop.frustumCulled = spot.frustumCulled = false; drop.count = 0; spot.count = 0;
  scene.add(drop, spot);
  const drops = [], spots = []; let nextSpot = 0;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const addSpot = (x, z, r) => {
    const k = nextSpot++ % D; spots[k] = { x, z, r, grow: r };
    spot.setMatrixAt(k, m4.compose(_pw.set(x, groundAt(x, z) + 0.012 + k * 0.00002, z), q.identity(), sc.set(r, 1, r))); spot.count = Math.max(spot.count, k + 1); spot.instanceMatrix.needsUpdate = true;
    return k;
  };
  return {
    spray(at, vel, n) {
      for (let i = 0; i < n; i++) {
        if (drops.length >= N) drops.shift();
        drops.push({ p: at.clone().add(_pv.set((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3)), v: new THREE.Vector3(vel.x * 0.25 + (Math.random() - 0.5) * 5, Math.abs(vel.y) * 0.2 + Math.random() * 3.5, vel.z * 0.25 + (Math.random() - 0.5) * 5) });
      }
    },
    pool(x, z, r) { return addSpot(x, z, r); },
    grow(k, r) { const s = spots[k]; if (!s) return; spot.setMatrixAt(k, m4.compose(_pw.set(s.x, groundAt(s.x, s.z) + 0.012 + k * 0.00002, s.z), q.identity(), sc.set(r, 1, r))); spot.instanceMatrix.needsUpdate = true; },
    update(dt) {
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i]; d.v.y -= 9.81 * dt; d.p.addScaledVector(d.v, dt);
        if (d.p.y < groundAt(d.p.x, d.p.z)) { if (Math.random() < 0.35) addSpot(d.p.x, d.p.z, 0.04 + Math.random() * 0.09); drops.splice(i, 1); }
      }
      drop.count = drops.length;
      drops.forEach((d, i) => drop.setMatrixAt(i, m4.makeTranslation(d.p.x, d.p.y, d.p.z)));
      if (drops.length) drop.instanceMatrix.needsUpdate = true;
    },
    clear() { drops.length = 0; drop.count = 0; spot.count = 0; nextSpot = 0; spots.length = 0; },
  };
})();
// (the hurt, bleeding where they lie: the pool under them spreads for a while)
const bleeders = new Set();
function updateBleeding(dt) {
  return;   // (no gore: no blood, no pools, no torn-off limbs)
  blood.update(dt);
  for (const P of bleeders) {
    if (!P.root.parent) { bleeders.delete(P); continue; }
    P.root.getWorldPosition(_pw);
    if (P.rag && P.rag.rest > 1 && P.pool == null) { P.pool = blood.pool(_pw.x, _pw.z, 0.15); P.poolR = 0.15; }
    if (P.pool != null) { P.poolR = Math.min(P.torn ? 1.4 : 0.8, P.poolR + dt * 0.03); blood.grow(P.pool, P.poolR); if (P.poolR >= (P.torn ? 1.4 : 0.8)) bleeders.delete(P); }
  }
  // torn-off limbs leave a trail as they fly
  for (const f of flyingParts) if (f.bleed > 0 && !f.rest) { f.bleed -= dt; if (Math.random() < 0.5) blood.spray(f.obj.getWorldPosition(_bp), _bv.set(0, 0, 0), 1); }
}

// FLYING DEBRIS HITTING PEOPLE: a loose wheel, a torn-off arm of the
// suspension, a wing. A hard enough hit knocks someone out (like Massa's
// spring); a suspension arm going fast enough runs him through (as killed
// Senna). Open cockpits: the driver's head is where he's exposed.
let driverHeadHit = null;
function debrisHits() {
  const parts = [];
  for (const f of flyingParts) if (!f.rest && f.v.lengthSq() > 36) parts.push({ f, p: f.obj.getWorldPosition(new THREE.Vector3()), v: f.v });
  for (const w of looseWheels) if (w.active && Math.hypot(w.vx, w.vz) > 6) parts.push({ wheel: w, p: new THREE.Vector3(w.x, w.y, w.z), v: new THREE.Vector3(w.vx, w.vy, w.vz), r: 0.33 });
  if (!parts.length) return;
  gatherPeople();
  for (const h of peopleHere) {
    if (h.p === driverOut?.person) continue;
    for (const q of parts) {
      const dx = q.p.x - h.x, dz = q.p.z - h.z, r = 0.3 + (q.r || 0);
      if (dx * dx + dz * dz > r * r || q.p.y < h.y - 0.1 || q.p.y > h.y + 1.9) continue;
      const kmh = q.v.length() * 3.6;
      knockPerson(h, q.v.x * 0.35, 1.5, q.v.z * 0.35);
      if (kmh > 30) h.p.dead = true;   // (knocked out cold: no gore, the part just knocks him down)
      if (q.f) { q.f.v.multiplyScalar(0.3); } else if (q.wheel) { q.wheel.vx *= 0.3; q.wheel.vz *= 0.3; }
    }
  }
  // the driver's head, in an open cockpit
  if (IS_F1 && !driverOut && !driverDead && !driverHeadHit && headG.pivot) {
    const head = carModel.car.localToWorld(_hp.copy(headG.pivot).add(_pv.set(0, 0.12, 0)));
    for (const q of parts) {
      if (q.p.distanceTo(head) > 0.28 + (q.r || 0)) continue;
      const kmh = q.v.length() * 3.6;
      if (kmh < 25) continue;
      driverHeadHit = 'struck';
      showToast('THE DRIVER\'S BEEN HIT ON THE HELMET BY DEBRIS');
      break;
    }
  }
}

let runOverT = 0, runFrom = null;
function runOver(dt) {
  // (how fast, from where it's got to: the same for whatever you're driving)
  const P = heavyMode && heavyPhys ? heavyPhys : physics, px = P.x, pz = P.z, h = P.heading;
  if (!runFrom) runFrom = { x: px, z: pz, t: 0 };
  runFrom.t += dt; runOverT -= dt;
  if (runOverT > 0) return;
  const mx = px - runFrom.x, mz = pz - runFrom.z, v = Math.hypot(mx, mz) / Math.max(1e-3, runFrom.t);
  runFrom.x = px; runFrom.z = pz; runFrom.t = 0; runOverT = 0.04;
  if (v < 1.5 || v > 120) return;                       // (still, or put somewhere new)
  gatherPeople();
  const fx = Math.sin(h), fz = Math.cos(h), sgn = mx * fx + mz * fz >= 0 ? 1 : -1;
  const cy = carModel.car.position.y, now = clock.elapsedTime;
  for (const p of peopleHere) {
    if ((p.p.hitUntil || 0) > now) continue;
    const dx = p.x - px, dz = p.z - pz, along = dx * fx + dz * fz, side = dx * fz - dz * fx;
    if (Math.abs(p.y - cy) > 1.6 || !carTouches(along, side, 0.22)) continue;
    // (struck by the front or the back, whichever way the car's going)
    if (along * sgn < -1) continue;
    p.p.hitUntil = now + 0.8;
    const push = v * 1.05, up = Math.min(9, 1.2 + v * 0.28), kick = (side >= 0 ? 1 : -1) * v * 0.22;
    knockPerson(p, fx * push * sgn + fz * kick, up, fz * push * sgn - fx * kick, true);   // (hit by a car: off his feet, every time)
    hurtPerson(p, v * 3.6, fx * push * sgn + fz * kick, up, fz * push * sgn - fx * kick);
  }
}

function updateGun(dt) {
  if (shells.length || bullets.length) gatherPeople();
  updateCoax(dt);
  GUN.reload = Math.max(0, GUN.reload - dt);
  muzzleLight.intensity *= Math.exp(-dt * 30);
  blastLight.intensity *= Math.exp(-dt * 7);
  shake *= Math.exp(-dt * 6);
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i];
    let hit = false;
    const steps = 12, h = dt / steps;
    for (let k = 0; k < steps && !hit; k++) {
      s.v.y -= 9.81 * h;
      s.p.addScaledVector(s.v, h);
      s.t += h;
      if (s.t > 0.01 && shellHit(s.p)) hit = true;
    }
    s.tracer.position.copy(s.p);
    s.tracer.lookAt(fxP.copy(s.p).add(s.v));
    if (hit || s.t > 3) {
      if (hit) explode(s.p);
      scene.remove(s.tracer);
      shells.splice(i, 1);
    }
  }
  // the ammunition and loading display
  gunHud.style.display = heavyMode && !isMobile ? 'block' : 'none';
  if (heavyMode) gunHud.textContent = `90 mm  ·  ${GUN.rounds} rounds  ·  ${GUN.rounds <= 0 ? 'EMPTY' : GUN.reload > 0 ? 'LOADING ' + GUN.reload.toFixed(1) + ' s' : 'READY'}  ·  7.62 mm (T)  ${COAX.rounds}`;
}
const gunHud = document.createElement('div');
gunHud.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);padding:5px 12px;border-radius:8px;background:rgba(15,18,12,0.7);color:#dfe8c4;font:600 13px system-ui,sans-serif;letter-spacing:0.05em;pointer-events:none;display:none;z-index:15';
document.body.appendChild(gunHud);
// a click (not a drag) fires
let clickFrom = null;
window.addEventListener('mousedown', (e) => { if (e.button === 0) clickFrom = { x: e.clientX, y: e.clientY, t: performance.now() }; });
window.addEventListener('mouseup', (e) => {
  if (e.button !== 0 || !clickFrom) return;
  const still = Math.hypot(e.clientX - clickFrom.x, e.clientY - clickFrom.y) < 6 && performance.now() - clickFrom.t < 450;
  clickFrom = null;
  if (!still || !heavyMode || e.target !== renderer.domElement) return;
  fireGun();
});

// =====================================================================
// THE DRIVER'S SEAT (the heavy's first-person view, camera 4): the driver
// sits at the front left, the engine right beside him on his right. He
// sees out through the wide periscope in his hatch; below it, his two
// steering levers (pull the left one to slow the left track and turn
// left, both to brake) and his instruments. At night the periscope is an
// image intensifier: everything glows green and grainy.
// =====================================================================
const driverSeat = document.createElement('div');
driverSeat.style.cssText = 'position:fixed;inset:0;pointer-events:none;display:none;z-index:12';
driverSeat.innerHTML = `
  <div style="position:absolute;left:9%;right:9%;top:7%;height:40%;border-radius:18px;box-shadow:0 0 0 200vmax rgba(13,14,11,0.97), inset 0 0 40px 14px rgba(0,0,0,0.75);border:3px solid #2a2c25"></div>
  <div class="nv-grain" style="position:absolute;left:9%;right:9%;top:7%;height:40%;border-radius:18px;opacity:0;mix-blend-mode:screen"></div>
  <svg viewBox="0 0 1000 560" preserveAspectRatio="xMidYMax meet" style="position:absolute;left:0;right:0;bottom:0;width:100%;height:52%">
    <rect x="300" y="40" width="400" height="120" rx="14" fill="#23251f" stroke="#3a3d33" stroke-width="4"/>
    <circle cx="400" cy="100" r="44" fill="#121410" stroke="#55594a" stroke-width="4"/>
    <circle cx="600" cy="100" r="44" fill="#121410" stroke="#55594a" stroke-width="4"/>
    <line class="needle-speed" x1="400" y1="100" x2="400" y2="66" stroke="#e8e2c8" stroke-width="5" stroke-linecap="round"/>
    <line class="needle-rpm" x1="600" y1="100" x2="600" y2="66" stroke="#e8e2c8" stroke-width="5" stroke-linecap="round"/>
    <text x="400" y="150" fill="#9aa08a" font-size="18" text-anchor="middle" font-family="system-ui">km/h</text>
    <text x="600" y="150" fill="#9aa08a" font-size="18" text-anchor="middle" font-family="system-ui">rpm</text>
    <g class="lever-left" transform="rotate(0 330 560)">
      <rect x="318" y="250" width="24" height="310" rx="8" fill="#34372f"/>
      <rect x="300" y="215" width="60" height="58" rx="16" fill="#151612"/>
    </g>
    <g class="lever-right" transform="rotate(0 670 560)">
      <rect x="658" y="250" width="24" height="310" rx="8" fill="#34372f"/>
      <rect x="640" y="215" width="60" height="58" rx="16" fill="#151612"/>
    </g>
  </svg>`;
document.body.appendChild(driverSeat);
const leverL = driverSeat.querySelector('.lever-left'), leverR = driverSeat.querySelector('.lever-right');
const needleSpeed = driverSeat.querySelector('.needle-speed'), needleRpm = driverSeat.querySelector('.needle-rpm');
const nvGrain = driverSeat.querySelector('.nv-grain');
const grainCanvas = document.createElement('canvas');
grainCanvas.width = grainCanvas.height = 96;
let nightVision = false;
// THE CREW VIEW (inside the turret): the gunner's handles, and his sight's
// picture in the corner of the screen (magnified, with its aiming marks)
const crewHandles = { traverse: 0, elevate: 0 };
const sightCam = new THREE.PerspectiveCamera(9, 16 / 9, 0.5, 900);
const sightTurn = new THREE.Quaternion(), sightSize = new THREE.Vector2();
const sightBox = document.createElement('div');
sightBox.style.cssText = 'position:fixed;right:16px;bottom:16px;width:min(38vw,480px);aspect-ratio:16/9;border:3px solid #1b1d17;border-radius:10px;box-shadow:0 0 0 2px rgba(0,0,0,0.4);pointer-events:none;display:none;z-index:15;overflow:hidden';
sightBox.innerHTML = '<svg viewBox="0 0 160 90" style="position:absolute;inset:0;width:100%;height:100%"><g stroke="#ffb347" stroke-width="0.6" fill="none">'
  + '<line x1="0" y1="45" x2="72" y2="45"/><line x1="88" y1="45" x2="160" y2="45"/><line x1="80" y1="49" x2="80" y2="90"/>'
  + '<path d="M76 45 L80 41 L84 45"/>'
  + [1, 2, 3, 4].map((k) => `<line x1="${80 - k * 2}" y1="${49 + k * 6}" x2="${80 + k * 2}" y2="${49 + k * 6}"/>`).join('')
  + '</g><text x="4" y="86" font-size="5" fill="#ffb347" font-family="sans-serif">×8</text></svg>';
document.body.appendChild(sightBox);
// (the gunner's eyepiece: the sight's markings over the whole screen, with
// the dark edge of the eyepiece round it, while he's at his sight)
const eyepiece = document.createElement('div');
eyepiece.style.cssText = 'position:fixed;inset:0;pointer-events:none;display:none;z-index:15;background:radial-gradient(circle at 50% 50%, transparent 0, transparent 40vmin, rgba(0,0,0,0.94) 47vmin)';
eyepiece.innerHTML = sightBox.innerHTML.replace('style="position:absolute;inset:0;width:100%;height:100%"', 'preserveAspectRatio="xMidYMid meet" style="position:absolute;left:50%;top:50%;width:92vmin;height:52vmin;transform:translate(-50%,-50%)"');
document.body.appendChild(eyepiece);
function renderSightInset() {
  const atSight = heavyMode && cameraMode === 'turret' ? 1 - heavy.gunnerLook : 0;
  eyepiece.style.display = atSight > 0.05 ? 'block' : 'none';
  eyepiece.style.opacity = Math.min(1, atSight * 1.4).toFixed(2);
  const show = false;   // (the little picture-in-picture: not needed now the view itself is the sight)
  sightBox.style.display = show ? 'block' : 'none';
  if (!show) return;
  const r = sightBox.getBoundingClientRect();
  if (r.width < 4) return;
  heavy.sight(sightCam.position, sightTurn);
  sightCam.quaternion.copy(sightTurn);
  sightCam.aspect = r.width / r.height;
  sightCam.updateProjectionMatrix();
  sightCam.updateMatrixWorld();
  const H = window.innerHeight;
  const keepShadows = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.setScissorTest(true);
  renderer.setViewport(r.left, H - r.bottom, r.width, r.height);
  renderer.setScissor(r.left, H - r.bottom, r.width, r.height);
  grassCull(false); renderer.render(scene, sightCam); grassCull(true);
  renderer.setScissorTest(false);
  renderer.getSize(sightSize);
  renderer.setViewport(0, 0, sightSize.x, sightSize.y);
  renderer.shadowMap.autoUpdate = keepShadows;
}
// The driver's periscope: what its head on the roof sees, drawn into the
// window in front of his face (like the car's mirrors)
const periscopeRT = new THREE.WebGLRenderTarget(Q(512, 1024), Q(164, 328), { type: THREE.HalfFloatType, depthBuffer: true });
const periscopeCam = new THREE.PerspectiveCamera(32, 0.5 / 0.16, 0.2, 500);
function renderPeriscope() {
  heavy.periscopeView(periscopeCam.position, periscopeCam.quaternion);
  periscopeCam.far = camera.far;
  periscopeCam.updateProjectionMatrix();
  periscopeCam.updateMatrixWorld();
  const keepTarget = renderer.getRenderTarget(), keepShadows = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;          // (shadows were already worked out this frame)
  renderer.setRenderTarget(periscopeRT);
  grassCull(false); renderer.render(scene, periscopeCam); grassCull(true);
  renderer.setRenderTarget(keepTarget);
  renderer.shadowMap.autoUpdate = keepShadows;
}
function updateDriverSeat(input) {
  const inSeat = heavyMode && cameraMode === 'cockpit';
  driverSeat.style.display = 'none';      // (the old flat picture: the real compartment is drawn in 3D now)
  heavy?.setCrew(heavyMode && cameraMode === 'turret', 1 / 60, crewHandles.traverse, crewHandles.elevate);
  heavy?.setInterior(inSeat, 1 / 60, { steer: input.steer, brake: input.brake, kmh: Math.abs(physics.vx) * 3.6, rpm: heavyPhys.rpm, gear: heavyPhys.gearLabel });
  engineSound.setDriverEar?.(inSeat);
  // night vision at night (the image intensifier), off by day
  const nv = inSeat && sky.daylight < 0.35;
  if (nv !== nightVision) {
    nightVision = nv;
    renderer.domElement.style.filter = nv ? 'grayscale(1) sepia(1) hue-rotate(52deg) saturate(3.5) brightness(2.7) contrast(1.2)' : '';
    if (nvGrain) nvGrain.style.opacity = nv ? '0.35' : '0';
  }
  if (!inSeat) return;
  if (nv && nvGrain) {
    // fresh grain every frame (the intensifier's sparkle)
    const g = grainCanvas.getContext('2d');
    const img = g.createImageData(96, 96);
    for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = v * 0.5; img.data[i + 1] = v; img.data[i + 2] = v * 0.4; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    nvGrain.style.backgroundImage = `url(${grainCanvas.toDataURL()})`;
  }
  // the levers: pulled back to steer that side (both to brake)
  const steer = input.steer || 0, brake = input.brake || 0;
  const pullL = Math.min(1, Math.max(0, steer) + brake * 0.8), pullR = Math.min(1, Math.max(0, -steer) + brake * 0.8);
  leverL?.setAttribute('transform', `rotate(${(-14 * pullL).toFixed(1)} 330 560)`);
  leverR?.setAttribute('transform', `rotate(${(14 * pullR).toFixed(1)} 670 560)`);
  const kmh = Math.abs(physics.vx) * 3.6, rpm = heavyPhys.rpm || 720;
  needleSpeed?.setAttribute('transform', `rotate(${(-120 + 240 * Math.min(1, kmh / 80)).toFixed(1)} 400 100)`);
  needleRpm?.setAttribute('transform', `rotate(${(-120 + 240 * Math.min(1, rpm / 3000)).toFixed(1)} 600 100)`);
}

const ON_CAR = {
  bonnet: { spot: new THREE.Vector3(0, 0.9, 0.42), pitch: 0, near: 0.05 },
  cockpit: { spot: EYE, pitch: -0.1, near: 0.02 },
  tcam: { spot: new THREE.Vector3(0, 1.2, -0.75), pitch: -0.08, near: 0.05 },
  turret: { spot: new THREE.Vector3(0, 1.2, -0.75), pitch: 0, near: 0.02 },   // (the heavy's crew view: placed by the heavy itself)
};
let cameraMode = 'chase';
// The heavy's own on-board views (the roof machine gun is in the way of the
// commander's hatch): the driver's hatch at the front left, and high up
// behind the turret (the gunner's sight is worked out from the gun itself)
const HEAVY_VIEWS = {
  tcam: new THREE.Vector3(0, 2.75, -1.55),
  bonnet: new THREE.Vector3(-0.3, 2.3, -0.42),   // the gunner's view: on the turret roof, his side (right)
};
const carPos = new THREE.Vector3();
const lastCarPos = new THREE.Vector3();
const forward = new THREE.Vector3();
const desiredCam = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const carTurn = new THREE.Quaternion();
const lookTurn = new THREE.Quaternion();
const lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');

// Free look: drag on the screen to look around; let go and it eases back
const look = { yaw: 0, pitch: 0, dragging: false, id: null, x: 0, y: 0, idle: 0 };
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!ON_CAR[cameraMode]) return;
  look.dragging = true; look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!look.dragging || e.pointerId !== look.id) return;
  const k = 3 / Math.max(window.innerWidth, 1);           // a full-width drag turns about 170 degrees
  look.yaw = THREE.MathUtils.clamp(look.yaw - (e.clientX - look.x) * k, -2.6, 2.6);
  look.pitch = THREE.MathUtils.clamp(look.pitch + (e.clientY - look.y) * k, cameraMode === 'cockpit' ? -1.1 : -0.45, 1.35);   // up to near straight up (and from his seat, down to his own lap and the pedals)
  look.x = e.clientX; look.y = e.clientY;
  look.idle = 0;
});
const endLook = (e) => { if (e.pointerId === look.id) look.dragging = false; };
window.addEventListener('pointerup', endLook);
window.addEventListener('pointercancel', endLook);

function updateCamera(dt) {
  const gy = vehicleGroundY();   // (follows the car or heavy over the hills and up into the air)
  carPos.set(physics.x, gy, physics.z);
  forward.set(Math.sin(physics.heading), 0, Math.cos(physics.heading));
  // (the washing machine's win: a camera out front, looking back at it and him)
  if (craneCamera(camera, dt)) return;
  if (sandbox?.cameraFrame(camera, dt)) return;   // (being someone in the sandbox)
  if (cameraMode !== 'spectator') spec.on = false;
  if (cameraMode === 'spectator') { spectatorCamera(dt); return; }
  if (washerParty?.cam) {
    const c = washerParty.cam;
    desiredCam.set(c.at[0], groundAt(c.at[0], c.at[1]) + 1.7, c.at[1]);
    camera.position.lerp(desiredCam, Math.min(1, dt * 2));
    camera.lookAt(c.look[0], groundAt(c.look[0], c.look[1]) + 1.1, c.look[1]);
    return;
  }

  if (cameraMode === 'chase' || cameraMode === 'close') {
    // Sit behind and above the car, catching up smoothly
    const close = cameraMode === 'close';
    desiredCam.copy(carPos).addScaledVector(forward, close ? -4.1 : -6.5);
    // (above the ground under the camera, too, so it never dips into a hill behind)
    desiredCam.y = Math.max(gy, groundAt(desiredCam.x, desiredCam.z)) + (close ? 1.45 : 2.4);
    camera.position.lerp(desiredCam, 1 - Math.exp((close ? -9 : -6) * dt));
    lookTarget.copy(carPos).addScaledVector(forward, close ? 3 : 2.5);
    lookTarget.y = gy + (close ? 0.6 : 0.7);
    camera.lookAt(lookTarget);
  } else if (ON_CAR[cameraMode]) {
    // Fixed to the car (so it pitches and rolls with it), looking ahead
    // plus wherever you've dragged the view
    if (!look.dragging) {
      look.idle += dt;
      if (look.idle > 0.8) {                     // a moment after letting go, ease back to the front
        const ease = 1 - Math.exp(-3 * dt);
        look.yaw -= look.yaw * ease;
        look.pitch -= look.pitch * ease;
      }
    }
    carModel.car.updateMatrixWorld();
    const mount = ON_CAR[cameraMode];
    if (heavyMode && cameraMode === 'turret') {
      // the gunner's own eyes: at his sight while he aims (its narrow
      // magnified view), turned to watch the commander while he reloads
      const k = heavy.gunnerView(camera.position, camera.quaternion, dt);
      const fov = 9 + (62 - 9) * k;
      if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    } else if (heavyMode && cameraMode === 'cockpit') {
      // the heavy's driver, in his compartment (see DRIVER'S SEAT), able to look round
      heavy.driverView(camera.position, camera.quaternion);
      camera.quaternion.multiply(lookTurn.setFromEuler(lookEuler.set(look.pitch, look.yaw, 0)));
    } else {
      const f1View = !heavyMode && IS_F1 ? F1_VIEWS[cameraMode] : null;
      camera.position.copy(heavyMode ? HEAVY_VIEWS[cameraMode] : f1View ? f1View.spot : mount.spot);
      // (a road car's view from his own eyes, inside his helmet, wherever his seat has him)
      // (and as you look round, his head turns on his neck: his eyes go round with it, and forward and down as he looks
      // down, as a real head does, not spinning on the spot between his ears)
      { const F = carModel.car.userData.f1, ey = F?.eyeAt, nk = F?.neckP;
        if (IS_ROAD && f1View && cameraMode === 'cockpit' && ey && nk) {
          _eyeO.copy(ey).sub(nk).applyAxisAngle(_eyeX, -look.pitch * 0.7).applyAxisAngle(_eyeY, look.yaw * 0.85);
          camera.position.copy(nk).add(_eyeO); } }
      // (his head thrown about as he fights the car: the view goes with his head, but smoothed and only part of the way, so
      // it moves as eyes steadied by the neck do, not shaken with every jolt)
      if (f1View && cameraMode === 'cockpit') { camHeadS.lerp(f1Cockpit.head, Math.min(1, dt * 5)); camera.position.addScaledVector(camHeadS, 0.55); }
      carModel.car.localToWorld(camera.position);
      carModel.car.getWorldQuaternion(carTurn);
      const inHead = !heavyMode && cameraMode === 'cockpit' && !driverOut;        // (from his eyes: tipped with his head)
      if (inHead) { camHeadP += (headG.pitch - camHeadP) * Math.min(1, dt * 4); camHeadR += (headG.roll - camHeadR) * Math.min(1, dt * 4); }
      lookEuler.set((heavyMode && cameraMode === 'bonnet' ? -0.05 : f1View ? f1View.pitch : mount.pitch) + look.pitch - (inHead ? camHeadP * 0.3 : 0), Math.PI + look.yaw, inHead ? -camHeadR * 0.3 : 0);   // the camera looks along -z; the car faces +z
      camera.quaternion.copy(carTurn).multiply(lookTurn.setFromEuler(lookEuler));
    }
  } else {
    // Showroom: orbit around the car and move along with it, never below the ground
    camera.position.add(carPos).sub(lastCarPos);
    controls.target.set(carPos.x, gy + 0.45, carPos.z);
    controls.update();
    // (never out past the barriers: looking for one between the car and the camera, the camera stops on this side
    // of it, a little in front; the car driving at the camera pushes it no further, it stays at the barrier)
    { const dx = camera.position.x - carPos.x, dz = camera.position.z - carPos.z, L = Math.hypot(dx, dz);
      for (let t = 1; t < L; t += 0.5) {
        const x = carPos.x + dx / L * t, z = carPos.z + dz / L * t;
        let hit = false;
        for (const c of collidersNear(x, z)) if (CAM_STOPS.has(c.kind) && !c.broken && !c.gone && x > c.minX - 0.3 && x < c.maxX + 0.3 && z > c.minZ - 0.3 && z < c.maxZ + 0.3) { hit = true; break; }
        if (hit) { const k = Math.max(0.8, t - 0.6) / L; camera.position.x = carPos.x + dx * k; camera.position.z = carPos.z + dz * k; camera.lookAt(controls.target); break; }
      } }
    { const back = edgeBack(camera.position.x, camera.position.z); if (back) { camera.position.x = back[0]; camera.position.z = back[1]; camera.lookAt(controls.target); } }
    const under = groundAt(camera.position.x, camera.position.z) + 0.15;
    if (camera.position.y < under) {
      camera.position.y = under;
      camera.lookAt(controls.target);
    }
  }
  lastCarPos.copy(carPos);
}

// Particles and the sun rays size themselves to the screen and the view angle
function fitViewport() {
  smoke.setViewport(renderer.domElement.height, camera.fov);
  engineSmoke.setViewport(renderer.domElement.height, camera.fov);
  dieselSmoke.setViewport(renderer.domElement.height, camera.fov);
  for (const f of [steam, flames, flameCore, coolantMist]) f.setViewport(renderer.domElement.height, camera.fov);
  dust.setViewport(renderer.domElement.height, camera.fov);
  for (const fx of [spray, sideSpray, grassDust, mudSpray]) fx.setViewport(renderer.domElement.height, camera.fov);
  debris.setViewport(renderer.domElement.height, camera.fov);
  godRays.resize();
}

function switchCamera() {
  cameraMode = CAMERA_MODES[(CAMERA_MODES.indexOf(cameraMode) + 1) % CAMERA_MODES.length];
  if (cameraMode === 'turret' && !heavyMode) cameraMode = CAMERA_MODES[CAMERA_MODES.indexOf('turret') + 1];
  // (the free camera only from the hidden board: in normal play the cameras stay at a car's or a person's height,
  // which is what the distant trees and the grass are made to be seen from)
  if (cameraMode === 'spectator' && !sandbox) cameraMode = CAMERA_MODES[0];
  applyCamera();
}
function applyCamera() {
  look.yaw = look.pitch = 0;
  camera.fov = CAMERA_FOV[cameraMode];
  camera.near = ON_CAR[cameraMode]?.near ?? (cameraMode === 'turret' ? 0.02 : 0.1);
  cockpit.setFirstPerson(cameraMode === 'cockpit');
  setCockpitView(cameraMode === 'cockpit');
  document.body.classList.toggle('spec-view', cameraMode === 'spectator');   // (spectating: only the menu and a stick)
  hud.setInCar?.(cameraMode === 'cockpit');   // (in the cockpit the car's own dials show it: the Caterham's dash, the TT-88's wheel)
  camera.updateProjectionMatrix();
  fitViewport();
  controls.enabled = cameraMode === 'showroom';
  if (controls.enabled) {
    camera.position.set(physics.x, 0, physics.z).addScaledVector(forward, -6).setY(vehicleGroundY() + 2.2);
    controls.target.set(physics.x, vehicleGroundY() + 0.45, physics.z);
    controls.update();
  }
}

// SUN RAYS (godrays.js): shafts of sunlight, blocked by buildings and the car
const godRays = new GodRays(renderer, scene, camera, { isMobile: GFX_LOW });

// ---------------------------------------------------------------------
// KEEP IT FITTING THE SCREEN when the window resizes or the phone rotates
// ---------------------------------------------------------------------
// SUPER HIGH: reflections traced as rays through the picture (screen-space ray tracing: each
// pixel's reflection found by marching a ray through the depth of what's on screen), on the
// paint, the wet track and the glass; then the colours finished as usual
const ultraFx = GFX_ULTRA ? (() => {
  const c = new EffectComposer(renderer);
  const ssr = new SSRPass({ renderer, scene, camera, width: window.innerWidth, height: window.innerHeight, groundReflector: null, selects: null });
  ssr.thickness = 0.03; ssr.infiniteThick = false; ssr.maxDistance = 40; ssr.opacity = 0.55; ssr.blur = true; ssr.bouncing = false; ssr.distanceAttenuation = true; ssr.fresnel = true;
  c.addPass(ssr); c.addPass(new OutputPass());
  return c;
})() : null;
// PICTURE RESOLUTION: a tiny picker by the fps counter (4K, 1080p, 720p, 440p, or Auto: the quality's own); the
// game drawn at about that many lines, whatever the window's size, and stretched to fill it
const RES_KEY = 'tracktester-res', RES_OPTS = [['auto', 'Auto'], [2160, '4K'], [1080, '1080p'], [720, '720p'], [440, '440p']];
// THE LOADING SCREEN'S PICTURE: a shot of your drive, taken 25 s in and every 5 minutes after, kept for the next
// load's screen (small: 640 across). Never of anything hidden: only your car, on the track, not in the sandbox
let shotNext = 25;
function loadShot() {
  if (perf.wallT === undefined) perf.wallT = 0;
  perf.wallT += fixedDt || 0.016; if (perf.wallT < shotNext) return;
  shotNext = perf.wallT + 300;
  if (heavyMode || sandbox || gamePaused || document.hidden || garage?.isOpen) return;
  try { const src = renderer.domElement, w = 640, h = Math.round(640 * src.height / src.width), c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(src, 0, 0, w, h); localStorage.setItem('tracktester-loadshot', c.toDataURL('image/jpeg', 0.62)); } catch (e) { /* storage full or blocked: no picture next time */ }
}
const dynRes = { scale: 1, n: 0, wall: 0, busy: 0, last: 0, drawn: 0 };   // (see RESOLUTION THAT GIVES WAY)
let resPick = (() => { try { return localStorage.getItem(RES_KEY) || 'auto'; } catch (e) { return 'auto'; } })();
function applyRes() {
  const h = Number(resPick), pr = h ? Math.max(0.2, Math.min(4, h / window.innerHeight)) : QUALITY.pixelRatio * dynRes.scale;
  renderer.setPixelRatio(pr); renderer.setSize(window.innerWidth, window.innerHeight); ultraFx?.setSize(window.innerWidth, window.innerHeight);
}
{ const sel = document.createElement('select'); sel.id = 'respick'; sel.title = 'Picture resolution';
  sel.style.cssText = 'position:fixed;right:118px;top:calc(8px + env(safe-area-inset-top));z-index:40;font:10px ui-monospace,monospace;background:rgba(14,16,19,0.6);color:#e8e4da;border:1px solid rgba(255,255,255,0.2);border-radius:5px;padding:1px 2px;';
  for (const [v, t] of RES_OPTS) { const o = document.createElement('option'); o.value = String(v); o.textContent = t; sel.appendChild(o); }
  sel.value = String(resPick);
  sel.addEventListener('change', () => { resPick = sel.value; try { localStorage.setItem(RES_KEY, resPick); } catch (e) { /* storage blocked */ } applyRes(); sel.blur(); });
  sel.addEventListener('keydown', (e) => e.stopPropagation());
  document.body.appendChild(sel); }
applyRes();
window.addEventListener('resize', () => {
  if (resPick !== 'auto') { const pr = Math.max(0.2, Math.min(4, Number(resPick) / window.innerHeight)); renderer.setPixelRatio(pr); }
  ultraFx?.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  fitViewport();
});

// ---------------------------------------------------------------------
// MAIN LOOP: runs about 60 times a second
// read controls -> move the car -> update visuals -> draw
// ---------------------------------------------------------------------
const clock = new THREE.Clock();

// Smoke, sparks, dust and other see-through effects go on layer 1 too:
// they shouldn't cast black blobs into the sun rays
let effectsLayered = false;
function layerEffects() {
  scene.traverse((o) => { if (o.isPoints || o.isSprite) o.layers.set(1); });
  effectsLayered = true;
}

// A fresh car: repaired, cleaned up (no leaks, debris, dents or loose bits)
function repairAll() {
  physics.reset();   // also repairs the engine
  oil.clear();
  coolant.clear();
  coolantBurst = 0;
  debris.clear();
  shreds.clear();
  blowoutPending.length = 0;
  wheelOffPending.length = 0;
  for (const w of looseWheels) w.clear();
  flakes.clear();
  grassBits.clear();
  mudClumps.clear();
  clearDents();
  clearScratchDecals();
  clearExplosion();
  clearFlyingParts();
  playerRecovered = false;
}
// THE CARS: the Caterham and the TT-88 (f1.js), and the engine in it (the
// engine swap is in the side panel). Switching repairs the car and keeps
// it where it is.
// the cameras on the TT-88 (car's own frame: +z forward)
const F1_VIEWS = CLOSED_RHD ? {
  // (the TTP-70: low over the long nose, and him on the right, under the roof)
  bonnet: { spot: new THREE.Vector3(0, IS_R85 ? 0.977 : IS_R90 ? 0.82 : IS_R99 ? 0.85 : IS_R91 ? 0.8 : 0.66, IS_R99 ? 1.3 : IS_R91 ? 1.25 : IS_R85 ? 0.95 : 1.5), pitch: -0.05 },
  cockpit: { spot: new THREE.Vector3(IS_R85 ? -0.36 : IS_R91 ? -0.37 : IS_R99 ? -0.3431 : IS_R90 ? -0.3723 : IS_P91 ? -0.155 : -0.27, IS_R85 ? 1.047 : IS_R91 ? 0.93 : IS_R99 ? 1.02 : IS_R90 ? 0.98 : IS_P91 ? 0.86 : 0.8, IS_R85 ? -0.24 : IS_R91 ? -0.17 : IS_R99 ? -0.4 : IS_R90 ? -0.16 : IS_P91 ? 0.06 : -0.22 + P70_DRIVER_DZ), pitch: IS_R90 || IS_R91 || IS_R85 ? -0.06 : -0.12 },
  tcam: { spot: new THREE.Vector3(0, 1.02, -0.6), pitch: -0.08 },
} : CAR_KIND === 'e20' ? {
  bonnet: { spot: new THREE.Vector3(0, 0.72, 1.8), pitch: -0.07 },
  cockpit: { spot: new THREE.Vector3(0, 0.84, 0.38), pitch: -0.25 },
  tcam: { spot: new THREE.Vector3(0, 1.12, -0.15), pitch: -0.1 },
} : (IS_F05 || IS_MOD) ? {
  // (the TT-05: the bonnet camera on top of the nose, in line with where the
  // front suspension meets it; the T-cam in the camera pod on the airbox)
  bonnet: { spot: new THREE.Vector3(0, 0.67, 1.67), pitch: -0.07 },
  cockpit: { spot: new THREE.Vector3(0, 0.88, 0.02), pitch: -0.27 },
  tcam: { spot: new THREE.Vector3(0, 1.1, -0.5), pitch: -0.1 },
} : IS_F20 ? {
  // (the TTF-20: him sat well forward under the halo; the T-cam on the airbox)
  bonnet: { spot: new THREE.Vector3(0, 0.8, 1.6), pitch: -0.07 },
  cockpit: { spot: new THREE.Vector3(0, 0.95, 0.02 + F20_DRIVER_DZ), pitch: -0.25 },
  tcam: { spot: new THREE.Vector3(0, 1.24, 0.1), pitch: -0.1 },
} : (IS_F72 || IS_F76) ? {
  // (the TTF-72: him sat up high in the slim tub; the T-cam on the airbox's top)
  bonnet: { spot: new THREE.Vector3(0, 0.5, 1.5), pitch: -0.05 },
  cockpit: { spot: new THREE.Vector3(0, 0.92, 0.02 + F72_DRIVER_DZ), pitch: -0.22 },
  tcam: { spot: new THREE.Vector3(0, 1.08, -0.5), pitch: -0.08 },
} : IS_F94 ? {
  // (the TTF-94: him sat further forward, the nose taller; the T-cam on the airbox's top)
  bonnet: { spot: new THREE.Vector3(0, 0.82, 1.4), pitch: -0.07 },
  cockpit: { spot: new THREE.Vector3(0, 0.9, 0.02 + F94_DRIVER_DZ), pitch: -0.27 },
  tcam: { spot: new THREE.Vector3(0, 1.13, -0.05), pitch: -0.1 },
} : {
  // (the TTF-88: him lying well back but further forward than he was, as the real car has him)
  bonnet: { spot: new THREE.Vector3(0, 0.6, 1.4), pitch: -0.06 },
  cockpit: { spot: new THREE.Vector3(0, 0.84, 0.02 + F88_DRIVER_DZ), pitch: -0.25 },     // (his eye well above the cockpit's sides, as a real driver's is)
  tcam: { spot: new THREE.Vector3(0, 0.84, -0.12), pitch: -0.08 },
};
let carKind = CAR_KIND, engineKey = STOCK_ENGINE[CAR_KIND];
// the car's physics: as built, with its engine, then the tuning sheet's settings on top
function buildSpec() { return washerTuned(withTune(withEngine(specForKind(carKind), engineKey), loadTune(carKind))); }
// the tuning sheet changed something: on the car at once, wherever it is
// (the tuned height, for the garage's copy of the car)
function setRideLook() {
  const look = physics.spec.look;
  const pitch = look ? (look.dR - look.dF) / (FRONT_AXLE - REAR_AXLE) : 0;
  carModel.car.userData.rideLook = look ? { heave: look.dF + pitch * FRONT_AXLE, pitch } : null;
}
function retune() {
  physics.spec = buildSpec();
  engineSound.setSpec?.(physics.spec);
  racing?.setCar(physics.spec);
  { let w = 0; for (const [r, nm] of physics.spec.torqueCurve) w = Math.max(w, nm * r * Math.PI / 30); setThrottleFeel(w / 745.7 / (physics.spec.mass / 1000)); }
  if (garage?.isOpen) {
    garage.showCar(physics.spec);
    // (the car on the turntable shows it too: its height, its wheels' lean and toe.
    // Put together again a moment after the slider stops, not at every step of it)
    clearTimeout(retune.timer);
    retune.timer = setTimeout(() => {
      if (!garage.isOpen) return;
      setRideLook();
      fitBodyToTyres(0);
      updateWheels(physics.steer, physics.wheelSpin);
      garage.placeCar({ keepView: true });
    }, 180);
  }
}
refreshEngineList();
// The side panel's engine list: every engine, except the other vehicle's
// own until the pack's been opened
function refreshEngineList() {
  try { if (!hud?.setEngines) return; } catch (e) { return; }   // (not built yet)
  const list = Object.entries(ENGINES).filter(([k]) => k !== 'diesel' || packed)
    .map(([k, e]) => [k, e.name, k === STOCK_ENGINE[carKind]]);
  hud.setEngines(list, engineKey);
}
function setCar(kind, engine) {
  kind = ['f1', 'f05', 'f20', 'f94', 'f92', 'f72', 'f76', 'f78', 'f91', 'f04', 'e20', 'p70', 'p91', 'r90', 'r99', 'r91', 'r85'].includes(kind) ? kind : 'caterham';
  const key = ENGINES[engine] ? engine : STOCK_ENGINE[kind];
  if (kind !== CAR_KIND) {
    // another car: save it and start the game again with it (so everything
    // is built for that car)
    try { localStorage.setItem('tracktester-car', JSON.stringify({ kind, engine: key })); } catch (e) { /* storage blocked */ }
    location.reload();
    return;
  }
  carKind = kind;
  engineKey = key;
  refreshEngineList();
  physics.spec = buildSpec();
  const x = physics.x, z = physics.z, h = physics.heading;
  repairAll();
  physics.x = x; physics.z = z; physics.heading = h;
  engineSound.setSpec?.(physics.spec);
  racing?.setCar(physics.spec);          // (the racing line's speeds and braking points for this car and engine)
  // (the keyboard / phone throttle squeezes on slower in a very powerful car)
  { let w = 0; for (const [r, nm] of physics.spec.torqueCurve) w = Math.max(w, nm * r * Math.PI / 30); setThrottleFeel(w / 745.7 / (physics.spec.mass / 1000)); }
  // (the TT-88 runs on racing slicks: if road tyres were fitted, it gets Racing Mediums)
  if (IS_F1 && TYRES[physics.tyreCompound]?.kind === 'road') { physics.setTyres('RM'); tyreLooks.apply('RM'); }
  try { localStorage.setItem('tracktester-car', JSON.stringify(WASHER ? { kind: carKind, engine: engineKey, washer: true } : { kind: carKind, engine: engineKey })); } catch (e) { /* storage blocked */ }
  if (carPicker) carPicker.value = carKind;
}
// THE GARAGE button in the side panel (the garage itself is set up
// further down, once everything it needs is built)
let carPicker = null;
{
  const panel = document.querySelector('#sidepanel .sp-panel');
  if (panel) {
    const heading = document.createElement('div');
    heading.className = 'sp-heading';
    heading.textContent = 'Car';
    const box = document.createElement('div');
    box.className = 'tyre-box';
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'garage-open';
    b.style.cssText = 'display:flex;align-items:center;gap:8px;width:100%;padding:9px 12px;border-radius:9px;border:1px solid rgba(255,255,255,0.16);background:#1d2127;color:#fff;font:inherit;font-weight:600;letter-spacing:0.05em;cursor:pointer';
    b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="7.5" cy="12" r="4"/><path d="M11.5 12H21M17.5 12v3M20.5 12v2.4"/></svg>Garage';
    b.addEventListener('click', () => { b.blur(); document.getElementById('sidepanel')?.classList.remove('open'); openGarage(); });
    box.appendChild(b);
    panel.insertBefore(box, panel.firstChild);
    panel.insertBefore(heading, box);
  }
}
// GRAPHICS: Low / Medium / High, in the side panel and the phone menu (reloads to apply)
{
  const next = { min: 'low', low: 'medium', medium: 'min' };
  const panel = document.querySelector('#sidepanel .sp-panel');
  if (panel) {
    const heading = document.createElement('div'); heading.className = 'sp-heading'; heading.textContent = 'Graphics';
    const box = document.createElement('div'); box.className = 'tyre-box'; box.style.cssText = 'display:flex;gap:6px';
    for (const lv of ['min', 'low', 'medium']) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = GFX_NAMES[lv];
      b.style.cssText = 'flex:1;padding:8px 0;border-radius:9px;border:1px solid rgba(255,255,255,0.16);font:inherit;font-weight:600;cursor:pointer;' + (lv === GFX ? 'background:#e5b53d;color:#15171a' : 'background:#1d2127;color:#fff');
      b.addEventListener('click', () => { if (lv !== GFX) setGraphics(lv); });
      box.appendChild(b);
    }
    panel.appendChild(heading); panel.appendChild(box);
  }
  const sheet = document.querySelector('#touch .t-sheet');
  if (sheet) {
    const b = document.createElement('button'); b.type = 'button';
    b.className = sheet.querySelector('button')?.className || 't-btn small';
    b.textContent = 'Graphics: ' + GFX_NAMES[GFX];
    b.addEventListener('click', () => setGraphics(next[GFX]));
    sheet.appendChild(b);
  }
}

// THE TT-88's FLOOR SCRAPING: it runs a few centimetres off the road on
// stiff springs, so over bumps and kerbs, under hard braking and squashed
// down by its downforce at speed, the plank under it touches: a shower of
// sparks from wherever it touches (more the harder and faster)
const PLANK = [[0.12, 1.15], [-0.12, 1.15], [0.12, 0.3], [-0.12, 0.3], [0.12, -0.6], [-0.12, -0.6], [0.12, -1.35], [-0.12, -1.35]];
const plankPt = new THREE.Vector3();
const scrapeCarry = new Array(PLANK.length).fill(0);
// ANY PART OF THE BODY on the ground (not only the plank): the car's own skin sampled once
// into a few hundred points round its underside and its top (for when it's over), each
// checked against the road under it every frame; wherever one's down, sparks fly from
// right there where the body meets the track. (Not on grass or gravel: no sparks off dirt)
let bodyPts = null;
function sampleBodyPoints() {
  const car = carModel.car, inv = new THREE.Matrix4(), m = new THREE.Matrix4(), v = new THREE.Vector3(), lo = new Map(), hi = new Map();
  car.updateMatrixWorld(true); inv.copy(car.matrixWorld).invert();
  const skip = new Set([carModel.tyres, carModel.rims, carModel.spokes, carModel.discs, carModel.calipers].filter(Boolean));
  const drv = car.userData.f1?.driver;
  car.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || skip.has(o) || !o.geometry?.attributes?.position) return;
    for (let p = o; p && p !== car; p = p.parent) if (p === drv) return;
    m.multiplyMatrices(inv, o.matrixWorld); const P = o.geometry.attributes.position, step = Math.max(1, Math.floor(P.count / 4000));
    for (let i = 0; i < P.count; i += step) {
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      const key = Math.round(v.x / 0.18) * 1000 + Math.round(v.z / 0.18);
      if (!lo.has(key) || lo.get(key).y > v.y) lo.set(key, v.clone());
      if (!hi.has(key) || hi.get(key).y < v.y) hi.set(key, v.clone());
    }
  });
  // (nothing of the wheels: tyres, their looks, hubs, uprights, brakes all stay out, so a wheel
  // on the road never counts as the body touching it)
  const wheelAt = [[TRACK_HALF, FRONT_AXLE], [-TRACK_HALF, FRONT_AXLE], [TRACK_HALF, REAR_AXLE], [-TRACK_HALF, REAR_AXLE]];
  const offWheels = (p) => wheelAt.every(([wx, wz]) => Math.abs(p.x - wx) > WHEEL_WIDTH * 0.9 + 0.12 || Math.abs(p.z - wz) > WHEEL_RADIUS + 0.1);
  for (const [k, p] of [...lo]) if (!offWheels(p)) lo.delete(k);
  for (const [k, p] of [...hi]) if (!offWheels(p)) hi.delete(k);
  const low = [...lo.values()].filter((p) => p.y < 0.3), pts = [...low, ...lo.values(), ...hi.values()];
  bodyPts = { pts, nLow: low.length, carry: new Float32Array(pts.length) };
}
const _bodyPt = new THREE.Vector3();
function scrapeBody(dt, speed) {
  if (carModel.car.userData.bodyChanged) { carModel.car.userData.bodyChanged = false; bodyPts = null; }   // (a body that arrived after the car was built: measured again)
  if (!bodyPts) sampleBodyPoints();
  const M = carModel.car.matrixWorld; let sparked = false;
  // (upright, only its underside can touch: just those points; over on its side or roof, all of them)
  const upright = M.elements[5] > 0.6, n = upright ? bodyPts.nLow : bodyPts.pts.length;
  for (let k = upright ? 0 : bodyPts.nLow; k < (upright ? n : bodyPts.pts.length); k++) { const p = bodyPts.pts[k];
    _bodyPt.copy(p).applyMatrix4(M);
    const road = groundAt(_bodyPt.x, _bodyPt.z) + (physics.roadHeight ? physics.roadHeight(_bodyPt.x, _bodyPt.z) : 0);
    if (_bodyPt.y - road > 0.004) { bodyPts.carry[k] = 0; continue; }
    const surf = surfaceAt(_bodyPt.x, _bodyPt.z); if (surf === 'grass' || surf === 'gravel') continue;
    bodyPts.carry[k] += (4 + 40 * Math.min(1, (0.004 - (_bodyPt.y - road)) / 0.03)) * Math.min(1, speed / 20) * (1 - 0.6 * rain.wetness) * dt;
    while (bodyPts.carry[k] >= 1) { _bodyPt.y = road + 0.01; debris.spawnRimSpark(_bodyPt, carVelocity, physics.heading, road, true); bodyPts.carry[k] -= 1; sparked = true; }
  }
  if (sparked) debris.sparks.geometry.attributes.aSize.needsUpdate = true;
}
function scrapeFloor(dt) {
  if (physics.air) return;
  const speed = Math.hypot(physics.vx, physics.vy);
  if (speed < 4) return;
  carModel.car.updateMatrixWorld();
  let sparked = false;
  PLANK.forEach(([x, z], k) => {
    carModel.car.localToWorld(plankPt.set(x, 0.024, z));
    const road = groundAt(plankPt.x, plankPt.z) + (physics.roadHeight ? physics.roadHeight(plankPt.x, plankPt.z) : 0);
    const gap = plankPt.y - road;
    if (gap > 0.006) return;                     // (touching, or within a few millimetres: ever so slightly)
    const press = Math.min(1, (0.006 - gap) / 0.02);
    scrapeCarry[k] += (6 + 60 * press) * Math.min(1, speed / 25) * (1 - 0.6 * rain.wetness) * dt;
    while (scrapeCarry[k] >= 1) {
      plankPt.y = road + 0.01;
      debris.spawnRimSpark(plankPt, carVelocity, physics.heading, road, true);   // (from right under the plank)
      scrapeCarry[k] -= 1;
      sparked = true;
    }
  });
  if (sparked) debris.sparks.geometry.attributes.aSize.needsUpdate = true;
}

// A wing hanging by its one remaining fixing: its pivot at that fixing, swinging about the
// car's length (the wing's free end drooping), pushed about by the bumps, resting on the road
// where it reaches it and scraping there
const _hgZ = new THREE.Vector3(0, 0, 1), _hgP = new THREE.Vector3(), _hgE = new THREE.Vector3();
function updateHanging(k, g, dt) {
  const car = carModel.car;
  let h = g.userData.hang;
  if (!h) {
    g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.updateMatrixWorld(true);
    const b = new THREE.Box3(), inv = new THREE.Matrix4().copy(car.matrixWorld).invert();
    g.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld))); } });
    h = g.userData.hang = { b, a: 0, v: 0, loose: false };
  }
  if (!h.loose) {
    h.loose = true; h.a = 0; h.v = 0;
    // which end holds: a front wing half by its root at the nose, the rear wing by one endplate
    h.side = k === 'fl' ? 1 : k === 'fr' ? -1 : (Math.random() < 0.5 ? 1 : -1);
    const inner = k === 'rear' ? -h.side * h.b.max.x : (h.side > 0 ? h.b.min.x : h.b.max.x);
    const outer = k === 'rear' ? h.side * h.b.max.x : (h.side > 0 ? h.b.max.x : h.b.min.x);
    h.pivot = new THREE.Vector3(inner, (h.b.min.y + h.b.max.y) / 2, (h.b.min.z + h.b.max.z) / 2);
    h.end = new THREE.Vector3(outer, h.b.min.y, (h.b.min.z + h.b.max.z) / 2);
    showToast(k === 'rear' ? 'REAR WING HANGING OFF' : 'FRONT WING HANGING OFF');
  }
  // swinging: gravity pulls the free end down, the car's bumps jolt it, damped
  const bump = (physics.ground?.rate || 0) * 0.4 + (Math.random() - 0.5) * 0.6 * Math.min(1, Math.hypot(physics.vx, physics.vy) / 30);
  h.v += (2.5 - 6 * h.a + bump * 8) * dt; h.v *= Math.exp(-2.5 * dt); h.a = Math.max(0, Math.min(1.1, h.a + h.v * dt));
  const place = (a) => { const r = -h.side * a; g.rotation.set(0, 0, r); g.position.copy(h.pivot).sub(_hgP.copy(h.pivot).applyAxisAngle(_hgZ, r)); };
  place(h.a);
  // where it reaches the road it rests on it, and scrapes
  g.updateMatrixWorld(true);
  _hgE.copy(h.end).applyAxisAngle(_hgZ, -h.side * h.a).add(g.position); car.localToWorld(_hgE);
  const road = groundAt(_hgE.x, _hgE.z) + 0.005;
  if (_hgE.y < road) {
    for (let it = 0; it < 12 && _hgE.y < road; it++) { h.a = Math.max(0, h.a - 0.04); place(h.a); _hgE.copy(h.end).applyAxisAngle(_hgZ, -h.side * h.a).add(g.position); car.localToWorld(_hgE); }
    h.v = Math.min(0, h.v);
    const sp = Math.hypot(physics.vx, physics.vy);
    if (sp > 3 && surfaceAt(_hgE.x, _hgE.z) !== 'grass') { h.carry = (h.carry || 0) + sp * 0.8 * dt; while (h.carry >= 1) { _hgE.y = road + 0.01; debris.spawnRimSpark(_hgE, carVelocity, physics.heading, road, true); h.carry -= 1; } debris.sparks.geometry.attributes.aSize.needsUpdate = true; }
  }
}
// WINGS SNAPPING OFF (the TT-88): a wing crushed enough breaks away and
// flies off, tumbling, then skids to a stop on the track; the car loses
// that end's downforce (physics)
const flyingParts = [];
let raceControl = null;      // (race control: safety car, recovery, flags; set up with the trackside)
function snapWing(part) {
  const F = carModel.car.userData.f1;
  const g = F?.wings?.[part];
  if (!g || !g.parent) return;
  carModel.car.updateMatrixWorld();
  g.updateMatrixWorld();
  const piece = g;
  scene.attach(piece);                       // (keeps where it is, now loose in the world)
  const side = part === 'fl' ? 1 : part === 'fr' ? -1 : 0;
  const fx = Math.sin(physics.heading), fz = Math.cos(physics.heading), lx = Math.cos(physics.heading), lz = -Math.sin(physics.heading);
  const v = new THREE.Vector3().copy(carVelocity).multiplyScalar(0.7)
    .add(new THREE.Vector3(lx * side * 3 + (Math.random() - 0.5) * 2, 3 + Math.random() * 3, lz * side * 3 + (Math.random() - 0.5) * 2));
  flyingParts.push({ obj: piece, v, w: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 14), rest: false });
  chipVel.set(0, 2, 0).addScaledVector(carVelocity, 0.5);
  for (let k = 0; k < 18; k++) chips.spawn({ x: piece.position.x, z: piece.position.z }, chipVel, 1);
  engineSound.playClunk?.();
  showToast(part === 'rear' ? 'REAR WING GONE' : 'FRONT WING DAMAGED');
}
const _q = new THREE.Quaternion(), _wv = new THREE.Vector3(), _q0 = new THREE.Quaternion(), _fb = new THREE.Box3(), _fa = new THREE.Vector3(), _fc = new THREE.Vector3();
const _fprev = new THREE.Vector3();
// The fan car's fan: blows loose bits lying behind the car away (clippings, earth,
// stones, chips, broken-off parts), harder with the revs
const _fanAt = new THREE.Vector3();
function fanBlow(dt) {
  const rpm = heavyMode ? 0 : physics.rpm;
  if (rpm < 1500) return;
  const fx = Math.sin(physics.heading), fz = Math.cos(physics.heading);
  const ox = physics.x - fx * 1.9, oz = physics.z - fz * 1.9, oy = groundAt(ox, oz);
  const dx = -fx, dz = -fz, reach = 7, power = 60 * Math.min(1.4, rpm / 9000);
  for (const bits of [grassBits, mudClumps, soilBits, gravelBits, chips]) bits.blow(ox, oy, oz, dx, dz, reach, power, dt);
  for (const p of flyingParts) {
    const o = p.obj.position, rx = o.x - ox, rz = o.z - oz, along = rx * dx + rz * dz;
    if (along < -0.3 || along > reach || o.y - oy > 1.5 || p.obj === engineBlock) continue;
    if (Math.abs(rx * dz - rz * dx) > 0.7 + along * 0.35) continue;
    const k = power * 0.12 * (1 - along / reach) * dt;   // (heavier than clippings: nudged, not flung)
    if (k < 0.04 && p.rest) continue;
    p.v.x += dx * k; p.v.z += dz * k; p.v.y += k * 0.3; p.rest = false;
  }
  for (const piece of debris.pieces) {
    const o = piece.pos, rx = o.x - ox, rz = o.z - oz, along = rx * dx + rz * dz;
    if (along < -0.3 || along > reach || o.y - oy > 1.5) continue;
    if (Math.abs(rx * dz - rz * dx) > 0.7 + along * 0.35) continue;
    const k = power * 0.15 * (1 - along / reach) * dt;
    piece.vel.x += dx * k; piece.vel.z += dz * k; piece.vel.y += k * 0.3;
    piece.resting = false;
  }
}
function updateFlyingParts(dt) {
  carBoxTick++;
  updateFallingTrees(dt);
  const now = clock.elapsedTime, h = physics.heading, fx = Math.sin(h), fz = Math.cos(h);
  const halfL = IS_F1 ? 2.5 : 1.9, halfW = IS_F1 ? 0.95 : 0.85, carSp = carVelocity.length();
  for (const p of flyingParts) {
    // DEBRIS: once off the car it isn't the car's any more: no dents, no tearing, no
    // part of its damage. It lies where it fell, and the car (yours) knocks it about
    if (!p.debris) { p.debris = true; p.born = now; p.obj.traverse((o) => { o.userData.debris = true; }); }
    if (carSp > 1 && now - p.born > 0.6 && !p.obj.userData.held) {
      const dx = p.obj.position.x - physics.x, dz = p.obj.position.z - physics.z;
      const along = dx * fx + dz * fz, across = dx * fz - dz * fx;
      if (Math.abs(along) < halfL && Math.abs(across) < halfW && p.obj.position.y < groundAt(p.obj.position.x, p.obj.position.z) + 1.1) {
        const side = Math.sign(across) || 1;
        p.v.copy(carVelocity).multiplyScalar(0.9 + Math.random() * 0.3);
        p.v.x += fz * side * (1.5 + Math.random() * 2.5); p.v.z += -fx * side * (1.5 + Math.random() * 2.5);
        p.v.y = 1.2 + Math.random() * 2.5 + carSp * 0.05;
        p.w.set((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20);
        p.rest = false; p.born = now;
        if (carSp > 6) { chipVel.copy(p.v).multiplyScalar(0.5); chips.spawn({ x: p.obj.position.x, z: p.obj.position.z }, chipVel, 2); }
      }
    }
    if (p.rest) continue;
    p.v.y -= 9.81 * dt;
    _fprev.copy(p.obj.position);
    p.obj.position.addScaledVector(p.v, dt);
    if (wallHit(_fprev, p.obj.position, p.v, p.obj === engineBlock ? 0.35 : 0.2, 0.25)) p.w.multiplyScalar(0.7);
    _wv.copy(p.w).multiplyScalar(dt);
    _q.setFromAxisAngle(_wv.clone().normalize(), _wv.length() || 0);
    if (_wv.lengthSq() > 0) p.obj.quaternion.premultiply(_q);
    if (p.rigid) { rigidGround(p, dt); continue; }
    if (p.flat) {
      // (a board or a sign: it lands on its face, resting on the ground, not sunk in it)
      _fb.setFromObject(p.obj);
      const g0 = groundAt(p.obj.position.x, p.obj.position.z);
      if (_fb.min.y < g0) {
        p.obj.position.y += g0 - _fb.min.y;
        if (p.v.y < 0) p.v.y = -p.v.y * 0.2;
        p.v.x *= 0.8; p.v.z *= 0.8; p.w.multiplyScalar(0.7);
        // tipping onto its broadest side
        _fa.set(0, 0, 1).applyQuaternion(p.obj.quaternion);
        _q.setFromUnitVectors(_fa, _fc.set(0, Math.sign(_fa.y) || 1, 0));
        p.obj.quaternion.premultiply(_q.slerp(_q0, 1 - Math.min(1, dt * 4)));
        if (p.v.length() < 0.3 && p.w.length() < 0.4) { p.rest = true; p.obj.position.y = p.obj.position.y + 0.01; }
      }
      continue;
    }
    const gy = groundAt(p.obj.position.x, p.obj.position.z) + 0.05;
    if (p.obj.position.y < gy) {
      // hits the ground: bounces a little, skids, slows down, and stops
      p.obj.position.y = gy;
      p.v.y = Math.abs(p.v.y) * 0.25;
      p.v.x *= 0.7; p.v.z *= 0.7;
      p.w.multiplyScalar(0.6);
      if (p.v.length() > 4) { debris.spawnRimSpark(p.obj.position, p.v, 0, groundAt(p.obj.position.x, p.obj.position.z)); debris.sparks.geometry.attributes.aSize.needsUpdate = true; }
      if (p.v.length() < 0.4 && p.w.length() < 0.5) p.rest = true;
    }
  }
}
// THE ENGINE TORN OUT in a huge crash: a big black block thrown out of the
// engine bay, tumbling down the road, on fire
let engineBlock = null, engineBlockFire = 0;
const engineBlockWorld = new THREE.Vector3(), ZERO_V = new THREE.Vector3();
function knockEngineOut() {
  if (!engineBlock) {
    const g = new THREE.Group();
    const iron = new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.55, metalness: 0.6 });
    const alloy = new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.4, metalness: 0.7 });
    const W = IS_F1 ? 0.55 : 0.5, H = 0.42, L = IS_F1 ? 0.6 : 0.62;
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
    add(new THREE.BoxGeometry(W, H * 0.62, L), iron, 0, H * 0.31, 0);                        // the block
    add(new THREE.BoxGeometry(W * 0.62, H * 0.3, L * 0.95), alloy, 0, H * 0.77, 0);           // the head and cam cover
    add(new THREE.BoxGeometry(W * 0.9, H * 0.18, L * 0.7), iron, 0, -0.01, 0);                // the sump
    for (let k = 0; k < 4; k++) add(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 8).rotateZ(Math.PI / 2), alloy, W * 0.62, H * 0.55, -L * 0.36 + k * L * 0.24);   // torn-off manifold pipes
    add(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 18).rotateX(Math.PI / 2), alloy, 0, H * 0.3, -L * 0.53);   // the flywheel end
    engineBlock = g;
  }
  engineBayWorld.copy(ENGINE_BAY);
  carModel.car.localToWorld(engineBayWorld);
  engineBlock.position.copy(engineBayWorld);
  engineBlock.quaternion.copy(carModel.car.quaternion);
  scene.add(engineBlock);
  const v = new THREE.Vector3().copy(carVelocity).multiplyScalar(0.75).add(new THREE.Vector3((Math.random() - 0.5) * 3, 3 + Math.random() * 2, (Math.random() - 0.5) * 3));
  flyingParts.push({ obj: engineBlock, v, w: new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6), rest: false });
  engineBlockFire = 1;
  engineSound.playClunk?.();
  debrisPending = true;
}
function updateEngineBlock(dt) {
  if (!engineBlock || !engineBlockFire || !engineBlock.parent) { engineBlockFire = 0; return; }
  // it burns for about half a minute, then dies down to smoke
  engineBlockFire = Math.max(0, engineBlockFire - dt / 32);
  engineBlockWorld.copy(engineBlock.position); engineBlockWorld.y += 0.35;
  const f = Math.min(1, engineBlockFire * 1.6);
  flames.emitFrom('engineOut', engineBlockWorld, f, ZERO_V, dt);
  flameCore.emitFrom('engineOut', engineBlockWorld, f * 0.9, ZERO_V, dt);
  engineSmoke.emitFrom('engineOut', engineBlockWorld, Math.max(0.4, f), ZERO_V, dt);
}
// THE CAR GOES UP: on fire for more than 45 seconds (a warning at 35), or
// stopped dead from 150 km/h or more against something solid. A fireball,
// the panels and wheels blown off, the engine thrown out, and a burnt-out
// shell left smouldering. Never from the game moving the car itself (a
// reset, Back on track, the grid, the pits, the garage): only real hits.
let fireTime = 0, fireWarned = false, exploded = false;
let boom = null;                      // the fireball, while it lasts
let boomScale = 1;
let wreckBurn = 0, wreckSmoulder = 0;
const carBatch = new CarBatch();
const charredMat = new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 1, metalness: 0.15 });
// NO FREEZE WHEN IT GOES UP: the fireball's light is in the scene from the start (dark until needed). Adding a light
// mid-game made the graphics card rebuild the shading of everything lit (a freeze of seconds on the spot, and again
// when the light was taken away). The fireball itself is made once and readied while loading
const boomLight = new THREE.PointLight(0xff8a30, 0, 60, 1.6); scene.add(boomLight);
const boomBall = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
setTimeout(() => { const g = new THREE.Group(), ch = new THREE.Mesh(boomBall.geometry, charredMat); ch.castShadow = ch.receiveShadow = true; g.add(boomBall, ch); scene.add(g);
  // (and the car's own parts in the burnt black, each kind of part readied: a half-second hitch otherwise)
  const swapped = []; carModel.car.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.material?.color && !Array.isArray(o.material)) { swapped.push([o, o.material]); o.material = charredMat; } });
  try { renderer.compile(scene, camera); } catch (e) { /* only a head start */ }
  for (const [o, m] of swapped) o.material = m;
  g.remove(boomBall); scene.remove(g); }, 1500);
const charredFrom = new Map();        // each part's own material, for the repair
const wreckWorld = new THREE.Vector3(), UP_V = new THREE.Vector3(0, 3, 0), splitWorld = new THREE.Vector3();
function explodeCar() {
  if (exploded) return;
  exploded = true;
  carModel.car.updateMatrixWorld();
  const at = carModel.car.getWorldPosition(new THREE.Vector3());
  // panels blown off: pieces of the bodywork, tumbling away in every direction
  const bodyMats = [];
  carModel.car.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.material?.color) bodyMats.push(o.material); });
  for (let k = 0; k < 9; k++) {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(0.35 + Math.random() * 0.6, 0.025, 0.25 + Math.random() * 0.5),
      k % 3 === 2 ? charredMat : bodyMats[Math.floor(Math.random() * bodyMats.length)] || charredMat);
    piece.castShadow = true;
    piece.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.4, (Math.random() - 0.5) * 2));
    scene.add(piece);
    const dir = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
    const v = new THREE.Vector3().copy(carVelocity).multiplyScalar(0.3).addScaledVector(dir, 6 + Math.random() * 9);
    v.y = 6 + Math.random() * 9;
    flyingParts.push({ obj: piece, v, w: new THREE.Vector3((Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24), rest: false, boom: true });
  }
  // the TT-88's wings and mirrors, the Caterham's wheel arches: all off
  for (const part of ['fl', 'fr', 'rear']) snapWing(part);
  for (const side of ['l', 'r']) snapMirror?.(side);
  carModel.cycleWings?.forEach((cw) => {
    if (cw.parent !== carModel.car) return;
    scene.attach(cw);
    flyingParts.push({ obj: cw, v: new THREE.Vector3((Math.random() - 0.5) * 10, 7 + Math.random() * 5, (Math.random() - 0.5) * 10), w: new THREE.Vector3((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20), rest: false });
  });
  // what's left: burnt black
  // (the car, not the driver in it)
  const him = new Set([...(f1Cockpit?.driverParts || []), ...(carModel.car.userData.f1?.helmet || [])]);
  cockpit.driver?.traverse((o) => him.add(o));
  f1Cockpit?.driverParts?.forEach((p) => p.traverse((o) => him.add(o)));
  carModel.car.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !charredFrom.has(o) && !him.has(o)) { charredFrom.set(o, o.material); o.material = charredMat; } });
  splitHalf?.obj.traverse((o) => { if (o.isMesh) o.material = charredMat; });
  if (splitHalf) boomScale = 1.6;
  // the fireball
  const ball = boomBall; ball.material.opacity = 0.95; ball.material.color.set(0xffa040); ball.scale.setScalar(0.6);
  ball.position.copy(at).add(new THREE.Vector3(0, 0.8, 0));
  const light = boomLight;
  light.position.copy(ball.position);
  scene.add(ball);
  boom = { ball, light, t: 0 };
  wreckBurn = 1; wreckSmoulder = 1;
  shake = Math.max(shake, 0.6);
  engineSound.playExplosion(camera.position.distanceTo(at));
  aiField?.blast?.(at, 6);
  showToast(driverOut || sbDriverOut ? 'THE CAR WENT UP AND NO LONGER WORKS' : 'THE CAR\'S GONE UP');   // (out of it: no grey screen, no FATAL)
  // in a race: out of it, and the session's stopped
  if (aiField?.race && aiField.race.phase === 'racing') { aiField.player.dnf = true; raceControl?.bigIncident?.('fire', at); }
}
function updateExplosion(dt) {
  teleportGrace = Math.max(0, teleportGrace - dt);
  // on fire too long: it goes up
  if (physics.burning && !heavyMode && !physics.damageOff && !exploded) {
    fireTime += dt;
    if (fireTime > 35 && !fireWarned) { fireWarned = true; showToast('FIRE SPREADING: GET OUT'); }
    if (fireTime > 45) physics.explode();
  } else if (!physics.burning) { fireTime = Math.max(0, fireTime - dt * 2); if (fireTime < 30) fireWarned = false; }
  if (boom) {
    boom.t += dt;
    const k = boom.t / 0.9;
    boom.ball.scale.setScalar((0.6 + 6.5 * Math.min(1, k * 1.6)) * boomScale);
    boom.ball.material.opacity = Math.max(0, 0.95 * (1 - k));
    boom.ball.material.color.setHSL(0.08 - 0.05 * Math.min(1, k), 1, 0.55 - 0.25 * Math.min(1, k));
    boom.light.intensity = Math.max(0, 2600 * (1 - k * 1.3));
    boom.ball.position.y += dt * 2.5;
    flames.emitFrom('boom', boom.ball.position, Math.max(0, 1 - k), UP_V, dt);
    flameCore.emitFrom('boom', boom.ball.position, Math.max(0, 1 - k), UP_V, dt);
    if (k >= 1) { scene.remove(boom.ball); boom.light.intensity = 0; boom = null; }
  }
  if (exploded && (wreckBurn > 0 || wreckSmoulder > 0)) {
    // the shell burns for about 25 seconds, then smoulders for a minute
    wreckBurn = Math.max(0, wreckBurn - dt / 25);
    wreckSmoulder = Math.max(0, wreckSmoulder - dt / 85);
    carModel.car.getWorldPosition(wreckWorld); wreckWorld.y += 0.5;
    if (wreckBurn > 0) { flames.emitFrom('wreck', wreckWorld, Math.min(1, wreckBurn * 1.4), ZERO_V, dt); flameCore.emitFrom('wreck', wreckWorld, wreckBurn, ZERO_V, dt); }
    engineSmoke.emitFrom('wreck', wreckWorld, Math.max(0.25, wreckSmoulder), ZERO_V, dt);
    // (and the torn-off half, burning where it landed)
    if (splitHalf) {
      splitHalf.obj.getWorldPosition(splitWorld); splitWorld.y += 0.4;
      if (wreckBurn > 0) { flames.emitFrom('half', splitWorld, Math.min(1, wreckBurn * 1.6), ZERO_V, dt); flameCore.emitFrom('half', splitWorld, wreckBurn, ZERO_V, dt); }
      engineSmoke.emitFrom('half', splitWorld, Math.max(0.3, wreckSmoulder), ZERO_V, dt);
    }
  }
  updateDriverEscape(dt);
  updateHeadG(dt);
  updateDeath(dt);
  updateWasherParty(dt);
  updateCrane(dt);
  updateDoor(dt);
  separatePeople();
  { const sp = Math.hypot(physics.vx, physics.vy); if (sp > 3 && !heavyMode && !WASHER) { carModel.car.updateMatrixWorld(); scrapeBody(dt, sp); } }   // (any part of the body down on the road: sparks)
  // (the fan car's fan: turned by the engine, faster with the revs)
  { const pu = carModel.car.userData.f1?.popups;   // (the pop-up lights, up while they're on; a snapped arm leaves one where it was)
    if (pu) pu.forEach((g, i) => { const want = lightsMode > 0 || popsRaised ? 1 : 0, st = g.userData.stock;
      if (st && !g.userData.stuck) { if (want !== g.userData.want) { g.userData.want = want; g.userData.wait = st.lag; }   // (the stock motors: a steady swing, one side a few ms behind)
        if ((g.userData.wait -= dt) <= 0) g.userData.up = Math.max(0, Math.min(1, g.userData.up + Math.sign(want - g.userData.up) * dt / st.time)); }
      else if (!g.userData.stuck) g.userData.up += (want - g.userData.up) * Math.min(1, dt * 3); g.rotation.x = -g.userData.up * (g.userData.ang ?? 0.95);
      // (a cracked lamp flickers and runs dim; one that's down, or broken, gives no light)
      const lamp = carModel.car.userData.f1.lamps?.[i], beam = (lamp?.userData.side ?? (i === 0 ? 1 : -1)) > 0 ? carModel.beam : carModel.beam2;   // (each pop-up's own beam)
      // (one flicker per lamp per frame, shared by its glass and its beam on the road, so they go together)
      const fl = lamp?.userData.cracked && !lamp.userData.broken ? (Math.random() < 0.08 ? 0.12 : 0.6 + Math.random() * 0.4) : 1;
      if (lamp && lamp.userData.cracked && !lamp.userData.broken) lamp.traverse((o) => { if (o.userData?.lens && o.material?.emissive) o.material.emissiveIntensity = lightsMode > 0 ? fl : 0.2; });
      // (with its lamp down, the fog lamp below it in the bumper still lights the road: lower, dimmer)
      if (beam) beam.position.y = g.userData.up < 0.6 ? 0.32 : (carModel.car.userData.f1.lampAt?.[1] ?? 0.75);
      if (beam && lightsMode > 0) beam.intensity = beam.userData.dead || lamp?.userData.broken ? 0 : LIGHTS[lightsMode].intensity * (g.userData.up < 0.6 ? 0.3 : fl); }); }
  if (helmetDetail) helmetDetail.material.visible = true;   // (YOUR helmet always in full, its fine detail and all, from any camera)
  updateWipers(dt);   // (the wipers, automatic)
  windscreenRain(dt);   // (rain on the windscreen itself, seen from anywhere)
  carRainShape();   // (the rain stops on the car, not through it)
  updateMirrors();   // (the mirrors showing what's behind)
  screenRain(dt);   // (rain on his visor, in a car with no windscreen)
  { const gz = carModel.car.userData.f1?.gauges;   // (the road car's own dials and warning lights)
    if (gz) gz.update(dt, physics.stalled ? 0 : physics.rpm, physics.speedKmh, physics.fuelLevel ?? 1, physics.coolantTemp ?? 0.45,
      { stalled: !!physics.stalled, oilLow: (physics.oilLevel ?? 1) < 0.3, hot: (physics.coolantTemp ?? 0) > 0.85, handbrake: !!physics.handbrakeOn }); }
  { const fan = carModel.car.userData.f1?.fan; if (fan) { fan.rotation.z += (heavyMode ? 0 : physics.rpm) * 0.042 * dt; fanBlow(dt); } }
}
// THE DRIVER GETS OUT, as a real one would. Three ways:
//   - the car's on fire (or blown up round him): he unclips, climbs out
//     over the side and runs well clear, then turns to watch
//   - a big hit, the car out of it: out he climbs, jogs clear to the
//     barrier and sits down by it to get his breath back (head in his
//     hands for a bit); the medics come and walk him to the ambulance
//   - a very big hit: he gets out slowly, staggers a few steps and goes
//     down by the side of the track; the medics put him on a stretcher
//     and carry him to the ambulance
// Blown up with him still in it: he doesn't make it.
const driverMats = {
  look: 'driver',
  suits: [new THREE.MeshStandardMaterial({ color: DRIVER_SUITS[CAR_KIND]?.suit ?? 0xc81d25, roughness: 0.85 })],     // (his team's suit; red in the Caterham)
  torso: suitTorsoMaterial(CAR_KIND),                     // (the TTF-05's: printed with its stripes and sponsors)
  helmet: helmetMaterial(CAR_KIND) || new THREE.MeshPhysicalMaterial({ color: 0xf2f2f2, roughness: 0.25, clearcoat: 1 }),     // (the TTF-05's: painted)
  visor: new THREE.MeshStandardMaterial({ color: CAR_KIND === 'f05' ? 0x2c2412 : 0x111418, metalness: CAR_KIND === 'f05' ? 0.95 : 0.6, roughness: 0.1 }),
  glove: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.7 }),
  boot: new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.6 }),
};
const marshalMats = {
  look: 'marshal',
  suits: [new THREE.MeshStandardMaterial({ color: 0xff7a12, roughness: 0.75 })],
  helmet: new THREE.MeshPhysicalMaterial({ color: 0xf2f2f2, roughness: 0.25, clearcoat: 1 }), visor: new THREE.MeshStandardMaterial({ color: 0x111418, metalness: 0.6, roughness: 0.1 }),
  glove: new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.7 }), boot: driverMats.boot,
};
// (the big track surfaces, half a million triangles each, cast no shadow: they only ever shaded themselves, for
// a lot of drawing and nothing to see. Looked for once the track's built)
let bigNoShadowT = 0;
function bigSurfacesNoShadow(dt) {
  const now = performance.now(); if (bigNoShadowT < 0) return; if (!bigNoShadowT) { bigNoShadowT = now; return; } if (now - bigNoShadowT < 2000) return; bigNoShadowT = -1;
  scene.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.castShadow && o.geometry) { const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position?.count || 0) / 3; if (n > 300000) o.castShadow = false; } });
}
let oldFigureGone = false;
let sbDriverOut = false;     // (the sandbox has him out of the car: nothing may put him back in his seat meanwhile)
function hideOldFigure() {   // (once the new body is in his seat, the car body's own old figure of him goes for good)
  if (oldFigureGone || !f1Cockpit?.seatIn?.()) return;
  const bd = carModel.car.userData.f1?.driver; if (bd) bd.visible = false; oldFigureGone = true;
}
// GETTING IN AND OUT THROUGH A REAL DOOR (a road car with its own doors): his moves, as key poses where they
// happen round the car. In: to the door's back corner, clear of its swing; his hand on the handle and pull it
// open; into the doorway, his back to the seat; down onto it, his left hand on its far edge taking his weight;
// round on his bottom, knees up over the sill, legs into the footwell; then his right hand to the armrest, and
// pull it shut. Out: the same backwards: the inside handle, push it open, round with his legs out, up off the
// seat and the door's edge, out, and push it shut behind him
function doorMoves() {
  const c = carModel.car, D = c.userData.f1?.door; if (!D?.real || !IS_ROAD) return null;
  c.updateMatrixWorld(true);
  const sx = Math.sign(f1Cockpit?.group?.position.x || -1) || -1, side = sx > 0 ? D.l : D.r, SX = Math.abs(f1Cockpit?.group?.position.x || 0.37);
  const W = (x, z) => { const v = new THREE.Vector3(sx * x, 0, z).applyMatrix4(c.matrixWorld); return [v.x, v.z]; };
  const q = c.getWorldQuaternion(new THREE.Quaternion()), F = (x, z) => { const v = new THREE.Vector3(sx * x, 0, z).applyQuaternion(q); return Math.atan2(v.x, v.z); };
  const fwd = F(0, 1), out = F(1, 0), diag = F(0.75, 0.66), toDoor = F(-1, 0.25);
  const seat = W(SX, -0.02), edge = W(SX + 0.27, 0.0), sill = W(1.02, 0.02), clear = W(1.36, -0.66), handle = W(1.28, -0.5);
  const door = (dir) => () => { doorAnim = { d: side, t: 0, dir }; };
  // (the harness: on whoever's getting in or out (the sandbox's driver, there by the time these happen), done up or undone
  // over a moment by his hands)
  const belt = (k, dur) => () => { const B = f1Cockpit?.belt; if (!B) return; B.body = sandbox?.driver?.body || null; beltAnim = { from: B.k, to: k, t: 0, dur }; if (!dur) B.k = k; };
  const at = (p) => new THREE.Vector3(p[0], 0, p[1]);
  // (each one flowing movement through its keys (see 'smooth' in pits.js), not a pose and a stop at a time; the
  // door opened and shut by his hand as he passes those moments)
  const S = 0.8;   // (20% quicker than they were first made)
  const T = (k) => k.map((f) => ({ ...f, t: f.t * S }));
  const moveIn = [
    { go: clear, v: 1.6 },
    { smooth: true, after: 'CAR_SIT_FWD', keys: T([
      { t: 0, pose: '@', face: '@' },
      { t: 0.35, pose: 'CAR_REACH', face: toDoor },
      { t: 0.6, pose: 'CAR_REACH', face: toDoor, call: door(1) },
      { t: 1.0, pose: 'CAR_PULL', at: W(1.42, -0.5), face: toDoor },
      { t: 1.45, pose: 'STAND', at: W(1.22, -0.2), face: F(0.3, -1), walk: true },
      { t: 1.85, pose: 'STAND', at: sill, face: out, walk: true },
      { t: 2.35, pose: 'CAR_LOWER', at: W(0.92, 0.01), face: out },
      { t: 2.85, pose: 'CAR_SIT_SIDE', at: edge, face: out },
      { t: 3.45, pose: 'CAR_LEGS_UP', at: W(SX + 0.12, -0.01), face: diag },
      { t: 4.0, pose: 'CAR_SIT_FWD', at: seat, face: fwd, call: belt(0, 0) },
      // (his harness on: hands up behind his shoulders for the straps, over them, down to the buckle and click)
      { t: 4.45, pose: 'CAR_BELT_REACH', at: seat, face: fwd },
      { t: 4.9, pose: 'CAR_BELT_OVER', at: seat, face: fwd, call: belt(1, 0.85) },
      { t: 5.4, pose: 'CAR_BELT_BUCKLE', at: seat, face: fwd },
      { t: 5.75, pose: 'CAR_BELT_BUCKLE', at: seat, face: fwd },
      { t: 6.1, pose: 'CAR_SHUT', at: seat, face: fwd, call: door(-1) },
      { t: 6.65, pose: 'CAR_SIT_FWD', at: seat, face: fwd },
    ]) },
  ];
  const moveOut = [
    { smooth: true, after: 'STAND', keys: T([
      { t: 0, pose: 'CAR_SIT_FWD', at: seat, face: fwd, call: belt(1, 0) },
      // (his harness off first: a twist of the buckle, the straps lifted off his shoulders, his hands out of them)
      { t: 0.35, pose: 'CAR_BELT_BUCKLE', at: seat, face: fwd },
      { t: 0.6, pose: 'CAR_BELT_BUCKLE', at: seat, face: fwd, call: belt(0, 0.8) },
      { t: 1.0, pose: 'CAR_BELT_OVER', at: seat, face: fwd },
      { t: 1.3, pose: 'CAR_SIT_FWD', at: seat, face: fwd, call: () => { const B = f1Cockpit?.belt; if (B) { B.body = null; B.k = 0; } } },
      { t: 1.65, pose: 'CAR_OPEN', at: seat, face: fwd, call: door(1) },
      { t: 2.1, pose: 'CAR_OPEN', at: seat, face: fwd },
      { t: 2.7, pose: 'CAR_LEGS_UP', at: W(SX + 0.12, -0.01), face: diag },
      { t: 3.3, pose: 'CAR_SIT_SIDE', at: edge, face: out },
      { t: 3.85, pose: 'CAR_RISE', at: W(0.92, 0.01), face: out },
      { t: 4.35, pose: 'STAND', at: sill, face: out },
      { t: 4.8, pose: 'STAND', at: W(1.3, -0.25), face: F(0.4, -1), walk: true },
      { t: 5.25, pose: 'STAND', at: clear, face: toDoor, walk: true },
      { t: 5.55, pose: 'CAR_PUSH', at: clear, face: toDoor, call: door(-1) },
      { t: 6.05, pose: 'STAND', at: clear, face: toDoor },
    ]) },
  ];
  return { in: moveIn, out: moveOut, seatAt: at(seat), fwd, handle };
}
function driverInCar(show) {
  if (sbDriverOut) show = false;
  if (IS_F1) { for (const m of carModel.car.userData.f1?.helmet || []) m.visible = show && cameraMode !== 'cockpit' && !WASHER; for (const m of f1Cockpit?.driverParts || []) m.visible = show && !WASHER;
    const bd = carModel.car.userData.f1?.driver; if (bd) bd.visible = show && !WASHER && !f1Cockpit?.seatIn?.(); }   // (the body's own figure of him too; gone once his new body is in)
  else if (cockpit.driver) cockpit.driver.visible = show;
  // (his harness: done up on him while he's in; with him out, lying loose (unless someone's getting in or out of it))
  { const B = f1Cockpit?.belt; if (B) { if (show) { if (B.body !== 'rig') { B.body = 'rig'; B.k = 1; } } else if (B.body === 'rig') { B.body = null; B.k = 0; } } }
}
// (collide() tells this how hard the last big hit was)
let bigHitZone = 'front', bigHitDone = false;
// THE DRIVER'S CELL HAS LIMITS: a race car's carbon tub takes any real crash and stays whole, but every hit past what
// it's built for (about 160 km/h head on into something solid) wears it down; a road car has no tub and no cage, so
// its cabin gives way much sooner, the sides sooner still. Worn through (1): the cockpit caves in round him and he
// can't get out by himself (the rescue takes a while); far past it (1.6), or blown up with him still in it: fatal
let cellDamage = 0, cellCrushed = 0, trappedT = 0;
function cellHit(v, zone) {
  const tub = IS_F1 && !IS_ROAD, side = zone === 'left' || zone === 'right';
  const k = tub ? Math.max(0, v - 45) / 70 : Math.max(0, v - 22) / 40 * (side ? 1.4 : 1);
  if (k <= 0) return;
  cellDamage += k;
  if (cellDamage >= 1 && cellCrushed < 1) { cellCrushed = 1; crushCell(zone, 1); }
  if (cellDamage >= 1.6 && cellCrushed < 2) { cellCrushed = 2; crushCell(zone, 1.8); }
}
function crushCell(zone, k) {
  // (the cockpit's sides pushed in from the side it was hit, the top (halo, hoop or roof) pressed down over him)
  const sx = zone === 'left' ? 1 : zone === 'right' ? -1 : 0, z0 = IS_ROAD ? -0.2 : 0.1;
  for (const s of sx ? [sx] : [1, -1]) dents.push({ x: s * 0.45, y: 0.55, z: z0, dx: -s, dy: 0, dz: 0, depth: 0.16 * k * (sx ? 1.3 : 0.8), r: 0.55, seed: Math.random() * 100 });
  dents.push({ x: 0, y: IS_ROAD ? 1.15 : 0.95, z: z0, dx: 0, dy: -1, dz: 0, depth: 0.14 * k, r: 0.6, seed: Math.random() * 100 });
  dentBatch = 'all';
}
function noteBigHit(v, zone = 'front') { if (v > bigHit || bigHitT > 6) { bigHit = v; bigHitZone = zone; } bigHitT = 0; }

// HIS HEAD UNDER G: thrown forward under braking, back under power, out to
// the side in a corner, and snapped about by a hit (whiplash), on a
// springy neck. Seen on his helmet from outside and in the cockpit view.
const headG = { pitch: 0, roll: 0, vp: 0, vr: 0, lastVx: 0, pivot: null };
function headKick(v, zone) {
  if (v < 3) return;
  const k = Math.min(9, v * 0.18);
  if (zone === 'front') headG.vp += k; else if (zone === 'rear') headG.vp -= k * 1.3;       // (a hit from behind: the worst whiplash)
  else headG.vr += zone === 'left' ? -k : k;
}
const _hq = new THREE.Quaternion(), _he = new THREE.Euler(), _hp = new THREE.Vector3();
function updateHeadG(dt) {
  if (dt <= 0) return;
  const along = (physics.vx - headG.lastVx) / dt; headG.lastVx = physics.vx;
  const lat = physics.vx * physics.yawRate;
  const tp = Math.max(-0.38, Math.min(0.38, -along * 0.0065)), tr = Math.max(-0.32, Math.min(0.32, lat * 0.0065));
  const K = 70, D = 9;
  headG.vp += ((tp - headG.pitch) * K - headG.vp * D) * dt; headG.pitch += headG.vp * dt;
  headG.vr += ((tr - headG.roll) * K - headG.vr * D) * dt; headG.roll += headG.vr * dt;
  headG.pitch = Math.max(-0.7, Math.min(0.7, headG.pitch)); headG.roll = Math.max(-0.6, Math.min(0.6, headG.roll));
  // the helmet, turned about his neck
  const H = carModel.car.userData.f1?.helmet;
  // (a road car's helmet is put on his neck, swinging on it, with the whiplash further down: this would put it back
  // where the car's model had it, 20 cm behind him, every frame)
  if (H?.length && !(IS_ROAD && f1Cockpit)) {
    if (!headG.pivot) { const b = new THREE.Box3(); for (const m of H) { m.geometry.computeBoundingBox?.(); if (m.geometry.boundingBox) b.union(m.geometry.boundingBox); } headG.pivot = b.isEmpty() ? new THREE.Vector3(0, 0.62, 0) : new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y - 0.02, (b.min.z + b.max.z) / 2); }
    _hq.setFromEuler(_he.set(headG.pitch, 0, headG.roll));
    _hp.copy(headG.pivot).applyQuaternion(_hq);
    for (const m of H) { m.quaternion.copy(_hq); m.position.copy(headG.pivot).sub(_hp); }
  }
}
// the way to go on foot, round things and over barriers (race control knows how)
const footTo = (from, to, opts) => raceControl?.footPath ? raceControl.footPath(from, to, opts) : [{ go: to, ...opts }];
function updateDriverEscape(dt) {
  bigHitT += dt;
  if (heavyMode || physics.damageOff || driverDead) return;
  const still = Math.hypot(physics.vx, physics.vy) < 1, inPit = pits && pits.phase !== 'off';
  burnStill = still && !inPit && !driverOut ? burnStill + dt : 0;
  const broken = physics.engineDead || physics.tyres.some((t) => t.detached) || physics.wrecked;
  // (his cell crushed past saving, or the car blown up with him still in it: he doesn't come out of that)
  if (!driverOut && !sbDriverOut && (cellDamage >= 1.6 || exploded)) { driverKilled(); return; }
  // (crushed in round him: trapped, waiting for the rescue to cut him out, a good while)
  if (!driverOut && cellDamage >= 1) { trappedT = still ? trappedT + dt : 0; if (trappedT < 25) return; }
  let how = null;
  if ((physics.burning || exploded) && burnStill > 1.5) how = 'fire';
  else if (bigHit >= 40 && bigHitT < 12) { if (burnStill > 3.5) how = 'hurt'; }
  else if (bigHit >= 26 && bigHitT < 12 && broken && burnStill > 2.5) how = 'shaken';
  if (!how && driverHeadHit && burnStill > 2) how = 'hurt';
  // THROWN OUT: in the very biggest hits he can be flung out of the car the
  // moment it hits, not once it's stopped
  let thrown = false;
  if (!driverOut && !how && bigHit >= 50 && bigHitT < 0.06 && !bigHitDone) { bigHitDone = true; if (Math.random() < 0.35) { how = 'hurt'; thrown = true; } }
  if (bigHitT > 0.5) bigHitDone = false;
  if (!driverOut && how) {
    // out on the side away from the track
    const seat = carModel.car.localToWorld(new THREE.Vector3(IS_F1 ? 0 : -0.18, 0, IS_F1 ? -0.1 + (IS_F94 ? F94_DRIVER_DZ : IS_F72 ? F72_DRIVER_DZ : IS_F76 ? (IS_F78 ? 0.3 : 0.12) : IS_F20 ? F20_DRIVER_DZ : CAR_KIND === 'f1' ? F88_DRIVER_DZ : IS_P70 ? P70_DRIVER_DZ : 0) : -0.45));
    const person = new PersonFigure(driverMats, 0);
    scene.add(person.root);
    let ax = Math.cos(physics.heading), az = -Math.sin(physics.heading);    // (the car's left)
    if (sepang) {
      const i = trackside?.nearestLine?.(seat.x, seat.z, 60) ?? -1;
      if (i >= 0) { const p = sepang.line[i]; const ox = seat.x - p.x, oz = seat.z - p.z, d = Math.hypot(ox, oz) || 1; ax = ox / d; az = oz / d; }
    }
    // (sat facing forward, turning towards the side he gets out on)
    const fwd = physics.heading, toSide = Math.atan2(ax, az);
    person.place(seat.x, seat.z, fwd + Math.atan2(Math.sin(toSide - fwd), Math.cos(toSide - fwd)) * 0.45);
    const over = [seat.x + ax * 1.05, seat.z + az * 1.05];
    const clear = (m) => [seat.x + ax * m, seat.z + az * m];
    const hipY = IS_F1 ? 0.3 : 0.62;
    // (sat still in it for a moment first, then out)
    // (a closed car: he opens the door on that side first, then steps out through it; an open
    // one he climbs out over the side)
    const CLOSED = (IS_P70 || IS_P91 || IS_ROAD) && carModel.car.userData.f1?.door;
    if (CLOSED) { const left = Math.cos(physics.heading) * ax - Math.sin(physics.heading) * az > 0; doorAnim = { d: carModel.car.userData.f1.door[left ? 'l' : 'r'], t: 0, dir: 1 }; }
    const climb = (hurry, still = 0) => { still += CLOSED ? 0.8 : 0; const K = climbOutKeys([seat.x, seat.z], over, hipY, hurry, IS_F1 && !CLOSED ? 0.62 : 0); if (still) { K.forEach((f) => { f.t += still; }); K.unshift({ ...K[0], t: 0 }); } return { keys: K, after: 'STAND' }; };
    // WHAT THE CRASH DID TO HIM: picked from how hard it was and which way
    const pick = (opts) => { let tot = 0; for (const [, w] of opts) tot += w; let x = Math.random() * tot; for (const [n, w] of opts) { x -= w; if (x <= 0) return n; } return opts[0][0]; };
    const front = bigHitZone === 'front', side = bigHitZone === 'left' || bigHitZone === 'right', rear = bigHitZone === 'rear';
    const inj = driverHeadHit ? 'out' : thrown ? 'thrown' : how === 'fire' ? (Math.random() < 0.45 ? 'burns' : 'fire')
      : how === 'hurt' ? pick([['out', 3], ['trapped', front ? 4 : 0.6], ['spine', 1], ['down', 2], ['leg', front ? 3 : 1], ['chest', side ? 3 : 1]])
      : pick([['shaken', 3], ['cuts', 2], ['leg', front ? 2 : 0.5], ['arm', 1.5], ['neck', rear ? 4 : 0.6], ['concussion', 2], ['chest', side ? 2 : 0.4], ['shock', 1.2], ['panic', 1.2]]);
    // (sat in the car, as he is when it stops)
    const seatPose = { drop: 0.95 - hipY, lean: -0.15, thL: 1.5, thR: 1.5, knL: 0.25, knR: 0.25, shL: 1.15, shR: 1.15, elL: 0.6, elR: 0.6 };
    const inSeat = (poses, every = 0.7, cycles = 1) => { const K = []; let t = 0; for (let c = 0; c < cycles; c++) for (const p of poses) { K.push({ t, pose: { ...seatPose, ...p }, at: [seat.x, seat.z] }); t += every; } return K; };
    const later = { ready: false };
    if (inj === 'thrown') {
      // flung out over the side, tumbling through the air, landing hard and sliding, and lying still
      const vx = physics.vx, dirA = Math.atan2(Math.sin(physics.heading), Math.cos(physics.heading)) + (bigHitZone === 'front' ? 0 : bigHitZone === 'left' ? -1.2 : 1.2);
      const D = 7 + Math.random() * 7, dx = Math.sin(dirA), dz = Math.cos(dirA), pt = (m) => [seat.x + dx * D * m + ax * 1.2 * Math.min(1, m * 3), seat.z + dz * D * m + az * 1.2 * Math.min(1, m * 3)];
      person.run([{ keys: [
        { t: 0, pose: seatPose, at: pt(0) },
        { t: 0.2, pose: 'DIVE', at: pt(0.15), lift: 1.1 },
        { t: 0.5, pose: { tilt: 2.6, shL: 2.4, shR: 1.2, outL: 0.6, outR: 0.4, thL: 0.9, knL: 1.2, thR: 0.3, knR: 0.4 }, at: pt(0.45), lift: 1.9 },
        { t: 0.8, pose: { tilt: 4.4, roll: 0.6, shL: 1.0, shR: 2.6, thL: 0.2, knL: 0.5, thR: 1.1, knR: 1.4 }, at: pt(0.75), lift: 1.0 },
        { t: 1.0, pose: 'FALL', at: pt(0.9), lift: 0.2 },
        { t: 1.4, pose: 'PRONE', at: pt(1), lift: 0.12 },
        { t: 2.2, pose: 'LIE', at: pt(1.04) },
      ], after: 'LIE' }, { fn: () => { later.ready = true; } }]);
    } else if (inj === 'shock') {
      // in shock: out, a few steps, and down onto the ground on his side, curled up, breathing hard
      person.hurt = { breathe: 1 };
      person.run([climb(0.2, 1.0), { go: clear(4), v: 1.0 }, { pose: 'KNEEL', t: 1.0 }, { pose: 'CURL', t: 2 }, { fn: () => { later.ready = true; } }]);
    } else if (inj === 'panic') {
      // panicking: out quickly, then sat hunched, rocking, hyperventilating
      person.hurt = { breathe: 2 };
      person.run([climb(0.8), { go: clear(5), v: 2.2 }, { face: [seat.x, seat.z] }, { pose: 'SIT', t: 1 }, { pose: 'SIT_HEAD' }, { fn: () => { later.ready = true; } }]);
    } else if (inj === 'out' || inj === 'spine') {
      // knocked out (or not daring to move, his back hurt): slumped in the seat, still. The medics get him out
      const slump = inj === 'out' ? { lean: 0.3, roll: 0.15, head: 0.9, shL: 0.05, shR: 0.0, elL: 0.2, elR: 0.25, outL: 0.12, outR: 0.08, knL: 0.35, knR: 0.3 } : { head: 0.05, lean: -0.1 };
      if (inj === 'out') person.limp = Math.random() < 0.5 ? 1 : -1;
      person.run([{ keys: inSeat([slump, slump], 600), after: 'LIE' }]);
      later.ready = true;
    } else if (inj === 'trapped') {
      // trapped: the front folded round his legs. He fights to get out and can't; a marshal runs over with an axe and cuts him free
      const twistA = { lean: 0.25, roll: 0.15, shL: 0.1, outL: 0.6, shR: 0.1, outR: 0.6, elL: 0.05, elR: 0.05, head: 0.2 }, twistB = { lean: 0.45, roll: -0.15, shL: 1.0, shR: 0.3, outR: 0.7, elL: 0.3, elR: 0.1, head: 0.4 };
      person.run([{ keys: inSeat([twistA, twistB, { lean: 0.1, head: -0.1, shL: 0.4, shR: 0.4, elL: 0.8, elR: 0.8 }], 0.55, 40), after: 'STAND' }]);
      const axe = makeAxe();
      const m = new PersonFigure(marshalMats, 0); scene.add(m.root); m.hold(axe, 'hand');
      const from = [seat.x + ax * 28 + Math.sin(physics.heading) * 8, seat.z + az * 28 + Math.cos(physics.heading) * 8], at = clear(1.15);
      m.place(from[0], from[1], 0);
      const up = { shR: 2.9, elR: 0.4, shL: 2.6, elL: 0.5, lean: -0.15 }, down = { shR: 0.8, elR: 0.1, shL: 0.8, elL: 0.15, lean: 0.55, drop: 0.12 };
      const chops = []; for (let k = 0; k < 7; k++) chops.push({ t: k * 0.75, pose: up }, { t: k * 0.75 + 0.3, pose: down });
      m.run([...footTo(from, at, { run: true }), { face: [seat.x, seat.z] }, { keys: chops, after: 'STAND' },
        { fn: () => {
          // free: out he climbs, slowly, and limps clear
          person.hurt = { limp: Math.random() < 0.5 ? 'L' : 'R' };
          person.run([climb(0, 0.3), ...footTo(over, clear(5), { v: 0.9 }), { face: [seat.x, seat.z] }, { pose: 'SIT', t: 2 }, { pose: 'SIT_HEAD' }, { fn: () => { later.ready = true; } }]);
        } },
        { go: clear(2.4), back: true }, { face: [seat.x, seat.z] }, { pose: 'STAND' }]);
      later.marshal = m;
      showToast('THE DRIVER\'S TRAPPED: A MARSHAL\'S ON HIS WAY');
    } else if (inj === 'leg' || inj === 'arm' || inj === 'neck' || inj === 'chest') {
      // hurt but walking: out carefully, then off to the side holding himself (or limping), and down
      person.hurt = inj === 'leg' ? { limp: Math.random() < 0.5 ? 'L' : 'R' } : { [inj]: inj === 'arm' ? (Math.random() < 0.5 ? 'L' : 'R') : true };
      person.run([climb(0.1, 0.8), ...footTo(over, clear(inj === 'leg' ? 5 : 7), { v: inj === 'chest' ? 0.8 : 1.1 }), { face: [seat.x, seat.z] },
        ...(inj === 'chest' ? [{ pose: 'HUNCH', t: 1.5 }, { pose: 'KNEEL', t: 1.2 }] : []), { pose: 'SIT', t: 1.5 }, { pose: inj === 'neck' || inj === 'chest' ? 'SIT_HEAD' : 'SIT' }, { fn: () => { later.ready = true; } }]);
    } else if (inj === 'cuts') {
      // cut and shaken: out, a few steps, and he drops to the ground
      person.run([climb(0.4, 0.5), { go: clear(3.2), v: 1.4 }, { pose: 'HUNCH', t: 0.4 },
        { keys: [{ t: 0, pose: 'HUNCH' }, { t: 0.35, pose: { drop: 0.5, lean: 0.7, thL: 0.2, knL: 1.6, thR: 0.25, knR: 1.6, shL: 1.1, shR: 1.1, elL: 0.1, elR: 0.1, head: 0.4 } }, { t: 1.1, pose: 'SIT' }], after: 'SIT' },
        { pose: 'SIT_HEAD', t: 4 }, { pose: 'SIT' }, { fn: () => { later.ready = true; } }]);
    } else if (inj === 'concussion') {
      // dazed: slow getting out, wandering unsteadily, then sits down, head in his hands
      person.run([climb(0, 1.6), { go: clear(2.5), stagger: true }, { go: clear(4.5), stagger: true }, { face: [seat.x, seat.z] }, { pose: 'SIT', t: 1.2 }, { pose: 'SIT_HEAD' }, { fn: () => { later.ready = true; } }]);
    } else if (inj === 'burns') {
      // burnt: out and running from the fire, then down onto the ground, rolling, and lying still
      person.run([climb(1), ...footTo(over, clear(12), { run: true, panic: true }),
        { keys: [{ t: 0, pose: 'HUNCH' }, { t: 0.5, pose: 'FALL' }, { t: 1.2, pose: 'PRONE' }, { t: 1.9, pose: 'LIE' }, { t: 2.6, pose: 'PRONE' }, { t: 3.3, pose: 'LIE' }], after: 'LIE' }, { fn: () => { later.ready = true; } }]);
    } else if (how === 'fire') {
      person.run([
        climb(1),                                                            // up, out over the side, quick
        ...footTo(over, clear(17), { run: true, panic: true }),              // and away from the fire, fast
        { face: [seat.x, seat.z] }, { look: [seat.x, seat.z] },
        { pose: 'HUNCH', t: 4 }, { pose: 'STAND' },
      ]);
    } else if (how === 'shaken') {
      // the way Leclerc got out at Monza: climbs out, jogs clear, then sits by the barrier
      person.run([
        climb(0.45, 0.6),                                                   // (a moment to gather himself first)
        { go: clear(2.2), stagger: true },                                   // (unsteady for a step or two)
        { pose: 'HUNCH', t: 0.8 },
        ...footTo(clear(2.2), clear(9), { v: 3.0 }),
        { face: [seat.x, seat.z] }, { look: [seat.x, seat.z] },
        { pose: 'HUNCH', t: 1.6 },
        { pose: 'SIT', t: 3 }, { look: null },
        { pose: 'SIT_HEAD', t: 4 }, { pose: 'SIT', t: 5 }, { pose: 'SIT_HEAD', t: 3 }, { pose: 'SIT' },
      ]);
    } else {
      // hurt: slowly out, a few unsteady steps, and down
      person.run([
        climb(0, 1.5),
        // a few lurching steps, a stop bent over with his hands on his knees,
        // a few more, then a knee goes, down onto it, and over onto his back
        { pose: 'HUNCH' },
        { go: clear(2.6), stagger: true },
        { pose: 'HUNCH', t: 1.6 },
        { go: clear(4.6), stagger: true },
        { keys: [
          { t: 0, pose: 'HUNCH' },
          // the knees give way: dropping, a hand going out to the ground
          { t: 0.45, pose: { drop: 0.32, lean: 0.55, thL: 0.95, knL: 1.7, thR: 0.75, knR: 1.5, shL: 1.05, elL: 0.25, shR: 0.75, elR: 0.5, head: 0.35 } },
          // on his knees, both hands on the ground
          { t: 1.0, pose: { drop: 0.5, lean: 0.75, thL: 0.15, knL: 1.65, thR: 0.2, knR: 1.6, shL: 1.15, elL: 0.1, shR: 1.15, elR: 0.1, head: 0.4 } },
          // a moment there
          { t: 1.9, pose: { drop: 0.52, lean: 0.7, thL: 0.18, knL: 1.65, thR: 0.2, knR: 1.62, shL: 1.1, elL: 0.12, shR: 1.12, elR: 0.12, head: 0.5 } },
          // sat back and down to one side, a hand behind him
          { t: 2.7, pose: { drop: 0.79, lean: -0.1, roll: 0.2, thL: 1.35, knL: 1.2, thR: 1.2, knR: 1.0, shL: -0.4, outL: 0.5, elL: 0.1, shR: 0.4, elR: 0.6, head: 0.2 } },
          // and slowly back onto the ground
          { t: 3.9, pose: 'LIE' },
        ], after: 'LIE' },
      ]);
    }
    driverOut = { person, t: 0, kind: how, inj, later };
    driverInCar(false);
    if (cameraMode === 'cockpit' || cameraMode === 'bonnet') { cameraMode = 'chase'; applyCamera(); }
    const SAY = { thrown: 'THE DRIVER\'S BEEN THROWN FROM THE CAR', shock: 'THE DRIVER\'S IN SHOCK', panic: 'THE DRIVER\'S PANICKING, STRUGGLING TO BREATHE', out: 'THE DRIVER\'S UNCONSCIOUS', spine: 'THE DRIVER CAN\'T MOVE: A SUSPECTED BACK INJURY', trapped: null, leg: 'THE DRIVER\'S HURT HIS LEG', arm: 'THE DRIVER\'S HURT HIS ARM', neck: 'WHIPLASH: THE DRIVER\'S HOLDING HIS NECK', chest: 'THE DRIVER\'S HURT HIS RIBS', cuts: 'THE DRIVER\'S CUT AND SHAKEN', concussion: 'THE DRIVER\'S CONCUSSED', burns: 'THE DRIVER\'S BURNT' };
    if (driverHeadHit) driverOut.later.ready = true; driverHeadHit = null;
    if (SAY[inj] !== null) showToast(SAY[inj] ? SAY[inj] + ': MEDICS ON THEIR WAY' : how === 'hurt' ? 'THE DRIVER\'S DOWN: MEDICS ON THEIR WAY' : 'THE DRIVER\'S OUT');
    raceControl?.medical?.({ x: seat.x, z: seat.z });
  }
  if (driverOut && !driverOut.gone) { driverOut.t += dt; driverOut.person.update(dt, driverOut.ground || groundAt); }
  if (driverOut?.later?.marshal) driverOut.later.marshal.update(dt, groundAt);
}
// the medics with him (race control asks): a stretcher for a hurt one
const driverHooks = {
  // (the medics come to him once he's settled: lying still, or sat down)
  casualty: () => {
    if (!driverOut || driverOut.gone || driverOut.t < 4) return null;
    const inj = driverOut.inj, onStretcher = ['out', 'spine', 'down', 'burns', 'chest', 'trapped', 'leg', 'thrown', 'shock'].includes(inj) || (driverOut.kind === 'hurt' && !inj);
    const ready = driverOut.later?.ready || (driverOut.kind === 'hurt' ? !driverOut.person.busy : /SIT/.test(driverOut.person.want));
    return ready ? { person: driverOut.person, hurt: onStretcher } : null;
  },
  people: () => (driverOut && !driverOut.gone ? [driverOut.person] : []),
  onStretcher: (st) => {
    if (!driverOut) return;
    const P = driverOut.person;
    P.run([{ pose: 'LIE' }]); P.limp = 0;
    // (his feet at the front end, lying back along it: the middle of him in the middle of it)
    P.follow = () => [st.position.x + Math.sin(st.rotation.y) * 0.85, st.position.z + Math.cos(st.rotation.y) * 0.85, st.rotation.y, 0];
    driverOut.ground = () => st.position.y - 0.08;
  },
  helpUp: (door) => {
    if (!driverOut) return;
    const P = driverOut.person;
    P.run([{ pose: 'HUNCH', t: 0.8 }, { pose: 'STAND', t: 0.5 }, ...footTo([P.x, P.z], door, { v: 1.2 }), { fn: () => { P.root.visible = false; driverOut.gone = true; } }]);
  },
  loaded: () => { if (driverOut) { driverOut.person.root.visible = false; driverOut.gone = true; } },
};
// THE WASHING MACHINE WINS: once it's stopped, the driver walks over,
// opens its door, leans in and takes the trophy out, and holds it up
let washerParty = null;
// (the washing machine's tyres: they never let go; its steering: twice the
// lock, three times as quick)
function washerTuned(spec) {
  if (!WASHER || spec.washer) return spec;
  // (and its weight carried almost at the road, so all that grip can't roll it over)
  return { ...spec, washer: true, frontGrip: spec.frontGrip * 1.6, rearGrip: spec.rearGrip * 1.3, maxSteer: 0.75, steerSpeed: 10, cgHeight: 0.04 };
}
function startWasherParty() {
  if (!washerBody || washerParty) return;
  washerParty = { state: 'stopping', t: 0 };
  showToast('THE WASHING MACHINE WINS!');
}
function updateWasherParty(dt) {
  const W = washerParty; if (!W) return;
  W.t += dt;
  if (W.state === 'stopping') {
    if (Math.hypot(physics.vx, physics.vy) > 0.4 && W.t < 20) return;
    // stopped: he comes from the left of it, round to the door
    const h = physics.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
    const C = { x: physics.x, z: physics.z };
    const doorFront = [C.x + fx * 2.25, C.z + fz * 2.25], start = [C.x + lx * 7 + fx * 3, C.z + lz * 7 + fz * 3];
    const P = new PersonFigure(driverMats, 0); scene.add(P.root);
    P.place(start[0], start[1], Math.atan2(doorFront[0] - start[0], doorFront[1] - start[1]));
    const trophy = buildTrophy();
    W.person = P; W.trophy = trophy; W.state = 'show'; W.t = 0; W.cam = { at: [C.x + fx * 7.5 + lx * 3.5, C.z + fz * 7.5 + lz * 3.5], look: [C.x + fx * 1.2, C.z + fz * 1.2] };
    P.run([
      { go: doorFront, v: 1.9 },
      { face: [C.x, C.z] },
      { fn: () => { W.opening = true; } },
      { wait: 0.9 },
      { pose: 'LEANIN', t: 1.1 },
      { fn: () => { trophy.position.set(0, -0.12, 0.04); trophy.rotation.set(Math.PI, 0, 0); P.hold(trophy, 'hand'); } },
      { pose: 'STAND', t: 0.4 },
      { go: [doorFront[0] + fx * 1.2, doorFront[1] + fz * 1.2], back: true },
      { face: [W.cam.at[0], W.cam.at[1]] },
      { pose: 'TROPHY' },
    ]);
  }
  if (W.opening) washerBody.door.rotation.y += (-1.9 - washerBody.door.rotation.y) * Math.min(1, dt * 3);
  if (W.person) W.person.update(dt, groundAt);
  // (the trophy upright once it's held up)
  if (W.trophy && W.person.want === 'TROPHY') W.trophy.rotation.x += (Math.PI - 0.4 - W.trophy.rotation.x) * Math.min(1, dt * 4);
}
function clearWasherParty() {
  if (!washerParty) return;
  if (washerParty.person) scene.remove(washerParty.person.root);
  if (washerBody) washerBody.door.rotation.y = 0;
  washerParty = null;
}
// THE TTF-05's WIN AT THE JAPANESE CIRCUIT: a celebration (a tribute to a famous one there):
// over the line, flicking the car left and right, seen from 30 m out in front; then parc ferme
// in the pit lane: he stops behind the "1" board, undoes his belts, takes the wheel off and puts
// it on the nose, pushes himself up, steps over it onto the nose, walks forward, and there:
// arms out like wings, balanced on one leg with the other tucked up, looking down; two seconds;
// two punches out to the sides; onto the right front tyre and a tuck jump off it to the right
let crane = null;
const craneBars = (() => {
  const st = document.createElement('style');
  st.textContent = `body.cutscene > *:not(#game):not(#crane-bars) { visibility: hidden !important; }
    body.cutscene #game > *:not(canvas) { visibility: hidden !important; }
    #crane-bars { position: fixed; inset: 0; pointer-events: none; z-index: 400; display: none; }
    #crane-bars::before, #crane-bars::after { content: ''; position: absolute; left: 0; right: 0; height: 11vh; background: #000; }
    #crane-bars::before { top: 0; } #crane-bars::after { bottom: 0; }`;
  document.head.appendChild(st);
  const d = document.createElement('div'); d.id = 'crane-bars'; document.body.appendChild(d);
  return d;
})();
// how high the top of the car is at a point on it (local x, z), above the road under it
function carTopAt(lx, lz, fallback) {
  const ray = new THREE.Raycaster(), from = carModel.car.localToWorld(new THREE.Vector3(lx, 3, lz)); ray.layers.enable(HIDDEN_LAYER);
  ray.set(from, new THREE.Vector3(0, -1, 0));
  const hits = ray.intersectObject(carModel.car, true).filter((h) => h.object.visible && h.object.isMesh);
  return hits.length ? hits[0].point.y - groundAt(from.x, from.z) : fallback;
}
// THE SPECTATOR CAMERA: fly anywhere round the circuit while the car waits. W / S forward and
// back, A / D sideways, Space up and Shift down (hold Ctrl to go faster); drag to look about
// (on a phone: drag to look, two fingers to fly forward)
const spec = { on: false, yaw: 0, pitch: -0.25, keys: new Set(), drag: null, two: false, joy: { x: 0, y: 0 } };   // (joy: the sandbox's phone stick)
// SPECTATING: nothing on screen but the menu button (top left) and, on a phone, a stick to fly about with (as when
// you're walking as someone); drag anywhere else to look round
{ const st = document.createElement('style');
  st.textContent = `body.spec-view > *:not(#game):not(#touch):not(#pause-screen):not(#spec-joy):not([data-sb]) { visibility: hidden !important; }
    body.spec-view #game > *:not(canvas) { visibility: hidden !important; }
    body.spec-view #touch > *:not(.t-menu):not(.t-sheet) { visibility: hidden !important; }
    #spec-joy { position: fixed; left: 26px; bottom: 26px; width: 128px; height: 128px; border-radius: 50%; background: rgba(255,255,255,0.12);
      border: 2px solid rgba(255,255,255,0.35); z-index: 45; display: none; touch-action: none; }
    #spec-joy > div { position: absolute; left: 39px; top: 39px; width: 50px; height: 50px; border-radius: 50%; background: rgba(255,255,255,0.55); }
    body.spec-view:not(.sb-open) #spec-joy { display: ${isMobile ? 'block' : 'none'}; }`;
  document.head.appendChild(st);
  const base = document.createElement('div'); base.id = 'spec-joy'; const knob = document.createElement('div'); base.appendChild(knob); document.body.appendChild(base);
  let id = null;
  const move = (e) => { const r = base.getBoundingClientRect(), R = r.width / 2; let x = e.clientX - r.left - R, y = e.clientY - r.top - R; const d = Math.hypot(x, y); if (d > R * 0.8) { x *= R * 0.8 / d; y *= R * 0.8 / d; }
    knob.style.transform = `translate(${x}px, ${y}px)`; spec.joy.x = x / (R * 0.8); spec.joy.y = -y / (R * 0.8); };
  base.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); id = e.pointerId; base.setPointerCapture(id); move(e); });
  base.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  const end = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; spec.joy.x = spec.joy.y = 0; };
  base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end); }
window.addEventListener('keydown', (e) => { if (cameraMode === 'spectator') spec.keys.add(e.code); });
window.addEventListener('keyup', (e) => spec.keys.delete(e.code));
renderer.domElement.addEventListener('pointerdown', (e) => { if (cameraMode !== 'spectator') return; spec.drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
window.addEventListener('pointermove', (e) => {
  if (cameraMode !== 'spectator' || !spec.drag || e.pointerId !== spec.drag.id) return;
  spec.yaw -= (e.clientX - spec.drag.x) * 0.004; spec.pitch = Math.max(-1.5, Math.min(1.4, spec.pitch - (e.clientY - spec.drag.y) * 0.004));
  spec.drag.x = e.clientX; spec.drag.y = e.clientY;
});
window.addEventListener('pointerup', (e) => { if (spec.drag?.id === e.pointerId) spec.drag = null; });
renderer.domElement.addEventListener('touchstart', (e) => { spec.two = e.touches.length >= 2; }, { passive: true });
renderer.domElement.addEventListener('touchend', (e) => { spec.two = e.touches.length >= 2; }, { passive: true });
function spectatorCamera(dt) {
  if (!spec.on) {
    // (starting from up behind the car)
    spec.on = true; spec.yaw = physics.heading + Math.PI; spec.pitch = -0.35;
    camera.position.set(physics.x - Math.sin(physics.heading) * 12, vehicleGroundY() + 7, physics.z - Math.cos(physics.heading) * 12);
  }
  const k = spec.keys, fast = k.has('ControlLeft') || k.has('ControlRight') ? 4 : 1;
  const v = 22 * fast * dt;
  const fx = -Math.sin(spec.yaw) * Math.cos(spec.pitch), fy = Math.sin(spec.pitch), fz = -Math.cos(spec.yaw) * Math.cos(spec.pitch);
  const rx = Math.cos(spec.yaw), rz = -Math.sin(spec.yaw);
  const go = (k.has('KeyW') || k.has('ArrowUp') || spec.two ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + spec.joy.y;
  const side = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + spec.joy.x;
  const up = (k.has('Space') ? 1 : 0) - (k.has('ShiftLeft') || k.has('ShiftRight') ? 1 : 0);
  camera.position.x += (fx * go + rx * side) * v; camera.position.z += (fz * go + rz * side) * v; camera.position.y += (fy * go + up) * v;
  camera.position.y = Math.max(groundAt(camera.position.x, camera.position.z) + 0.6, Math.min(400, camera.position.y));
  camera.rotation.set(spec.pitch, spec.yaw, 0, 'YXZ');
}
function startCrane() {
  if (crane) return;
  // (only a car that's on its wheels and in one piece celebrates: over, in the air, wrecked, or
  // with him out of it, there's no weave and no parc ferme show)
  if (physics.air || physics.wrecked || physics.engineDead || driverOut || driverDead || carModel.car.matrixWorld.elements[5] < 0.6) return;
  crane = { phase: 'drive', t: 0, trans: physics.transmission, cam: cameraMode, extras: [], scenery: new THREE.Group() };
  scene.add(crane.scenery); craneLineScene(crane);
  if (physics.transmission !== 'auto') physics.setTransmission('auto');
  if (cameraMode !== 'chase') { cameraMode = 'chase'; applyCamera(); }
  document.body.classList.add('cutscene'); craneBars.style.display = 'block';
}
// the line under the car: its direction, and how far the car is to its left
function craneLine() {
  const i = trackside?.nearestLine?.(physics.x, physics.z, 60) ?? -1;
  if (i < 0) return { h: physics.heading, lat: 0, half: 6 };
  const p = sepang.line[i];
  return { h: Math.atan2(p.ux, p.uz), lat: (physics.x - p.x) * p.lx + (physics.z - p.z) * p.lz, half: p.width / 2, p };
}
// over the line: flicking it left and right, fast, again and again, as he slows
function craneInput(input) {
  if (!crane) return;
  input.clutch = false; input.handbrake = false;
  if (crane.phase !== 'drive') { input.throttle = 0; input.brake = 1; input.steer = 0; return; }
  const L = craneLine(), v = Math.hypot(physics.vx, physics.vy), t = crane.t;
  let d = L.h - physics.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
  if (crane.lat0 == null) crane.lat0 = Math.max(-L.half + 1.5, Math.min(L.half - 1.5, L.lat));   // (the weave where he crossed the line, not pulled over to the middle)
  const hold = d * 2.2 - (L.lat - crane.lat0) * 0.12;
  input.steer = Math.max(-1, Math.min(1, hold + (t > 0.4 ? 0.85 * Math.sin(t * Math.PI * 2 / 0.32) : 0)));     // (a quick flick each way, about six a second)
  input.throttle = v < 22 ? 0.3 : 0;
  input.brake = v > 30 ? 0.5 : 0;
}
function updateCrane(dt) {
  const C = crane; if (!C) return;
  C.t += dt;
  for (const x of C.extras) x.update(dt, groundAt);   // (the crew, the marshal, the press)
  if (C.phase === 'drive') {
    if (physics.air || driverOut || carModel.car.matrixWorld.elements[5] < 0.6) { endCrane(); return; }   // (crashed during the weave: no show)
    if (C.t > 4.2) craneStage(); return;
  }
  C.st += dt;
  // THE DRIVE IN: down the pit lane at a walking pace, waving, easing to a stop behind the marker
  if (C.roll < 1) {
    C.roll = Math.min(1, C.st / C.rollT); const e = 1 - (1 - C.roll) ** 2;
    f1Cockpit?.wave?.(C.roll > 0.08 && C.roll < 0.82);
    physics.x = C.from[0] + (C.stop[0] - C.from[0]) * e; physics.z = C.from[1] + (C.stop[1] - C.from[1]) * e;
  } else { physics.x = C.stop[0]; physics.z = C.stop[1]; }
  physics.heading = C.h; physics.vx = physics.vy = 0; physics.yawRate = 0;
  // (sat on the pit lane's own surface there, not at the height of where it last was on track)
  if (physics.ground) { physics.ground.y = groundAt(physics.x, physics.z) + (physics.roadHeight ? physics.roadHeight(physics.x, physics.z) : 0); physics.ground.slopeF = physics.ground.slopeL = 0; }
  // (the runner-up rolling in after him, stopping behind)
  if (C.second) { const u = Math.max(0, Math.min(1, (C.st - 3.5) / 8)), e = 1 - (1 - u) ** 2, g = C.second;
    const x = g.userData.from[0] + (g.userData.to[0] - g.userData.from[0]) * e, z = g.userData.from[1] + (g.userData.to[1] - g.userData.from[1]) * e;
    g.position.set(x, groundAt(x, z) + (physics.roadHeight ? physics.roadHeight(x, z) : 0), z); g.visible = u > 0; }
  if (C.person) { C.person.update(dt, groundAt); driverInCar(false); }   // (kept out of the seat while he's out: a camera change mustn't put him back in it)
  if (C.st > C.endAt) endCrane();
}
function craneStage() {
  const C = crane;
  C.phase = 'show'; C.st = 0; C.roll = 0;
  // PARC FERME: in the pit lane, behind the "1" board
  const h = Math.PI, laneX = 21, stopZ = -20;
  C.h = h; C.stop = [laneX, stopZ]; C.from = [laneX, stopZ + 55]; C.rollT = 9;   // (55 m of pit lane, about 9 s at a walking pace, slowing)
  physics.x = C.from[0]; physics.z = C.from[1]; physics.heading = h; physics.vx = physics.vy = 0;
  physics.air = false; physics.yawRate = 0;   // (rolled into the lane on its wheels, whatever it was doing)
  if (physics.ground) physics.ground.synced = false;
  teleportGrace = 1;
  const f = [Math.sin(h), Math.cos(h)], l = [Math.cos(h), -Math.sin(h)];
  const W = (fw, lt) => [C.stop[0] + f[0] * fw + l[0] * lt, C.stop[1] + f[1] * fw + l[1] * lt];
  // the board: a "1" on a post, just in front of where he stops
  C.props = new THREE.Group();
  { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#c8201c'; g.fillRect(0, 0, 128, 14); g.fillRect(0, 114, 128, 14);
    g.fillStyle = '#111'; g.font = 'bold 96px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('1', 64, 70);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const [bx, bz] = W(FRONT_AXLE + 2.8, 0), gy = groundAt(bx, bz);
    const postM = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 8), new THREE.MeshStandardMaterial({ color: 0x8a8f94, metalness: 0.6, roughness: 0.4 }));
    postM.position.set(bx, gy + 0.75, bz); C.props.add(postM);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.03), [0, 0, 0, 0, 1, 1].map((k) => (k ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }) : new THREE.MeshStandardMaterial({ color: 0xdddddd }))));
    board.position.set(bx, gy + 1.75, bz); board.rotation.y = h; C.props.add(board);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.28, 0.06, 14), postM.material); base.position.set(bx, gy + 0.03, bz); C.props.add(base); }
  scene.add(C.props);
  // the shot: off the car's right, level with its front wing, 7 m out; while he drives in, from ahead of the
  // stop, panning with him as he comes
  const camAt = W(FRONT_AXLE + 0.6, -7), aim = W(0.6, 0), inAt = W(FRONT_AXLE + 9, -4.5);
  C.shot = (cam) => {
    if (C.roll < 1) { cam.position.set(inAt[0], groundAt(inAt[0], inAt[1]) + 1.4, inAt[1]); cam.lookAt(physics.x, groundAt(physics.x, physics.z) + 0.8, physics.z); return; }
    if (C.follow) { C.follow(cam); return; }
    cam.position.set(camAt[0], groundAt(camAt[0], camAt[1]) + 1.25, camAt[1]); cam.lookAt(aim[0], groundAt(aim[0], aim[1]) + 0.95, aim[1]); };
  // THE RUNNER-UP: a second car (his own car's shape in another team's red) rolling in after him, stopping behind
  { const g = carModel.car.clone(true); unbatchCopy(g); const red = new Map();
    g.traverse((o) => { if (o.isSkinnedMesh || o.isLight) o.visible = false; });   // (not his gloves, bound to his own bones; no second set of lamps)
    g.traverse((o) => { if (o.isMesh && o.material?.userData?.shell && o.material.color) { if (!red.has(o.material)) { const m = o.material.clone(); m.color.set(0xc4161c); red.set(o.material, m); } o.material = red.get(o.material); } });
    g.userData.from = W(-7 - 40, 0); g.userData.to = W(-7, 0); g.rotation.set(0, h, 0); g.visible = false; scene.add(g); C.second = g; }
  // HIS CREW at the barrier on the far side of the lane, waiting, flags ready
  craneCrew(C, W, h);
  // once it's stopped: him
  C.after = setTimeout(() => { if (crane === C) { f1Cockpit?.wave?.(false); craneDriver(W, h); } }, C.rollT * 1000 + 600);
  C.endAt = 60;
}
function craneDriver(W, h) {
  const C = crane;
  physics.x = C.stop[0]; physics.z = C.stop[1];
  carModel.car.position.x = C.stop[0]; carModel.car.position.z = C.stop[1];
  carModel.car.position.y = groundAt(C.stop[0], C.stop[1]) + (physics.roadHeight ? physics.roadHeight(C.stop[0], C.stop[1]) : 0);   // (on the lane's surface, so his steps up onto it are measured from there)
  carModel.car.updateMatrixWorld(true);
  driverInCar(false);
  const top = (z, x = 0, fb = 0.5) => carTopAt(x, z, fb);
  const noseZ = FRONT_AXLE - 0.3, noseH = top(noseZ, 0, 0.55), tyreH = top(FRONT_AXLE, -TRACK_HALF, 0.66);
  const wheelZ = 0.8, wheelH = top(wheelZ, 0, 0.5), stepZ = 1.05, stepH = top(stepZ, 0, 0.5);
  // the steering wheel: taken off the column and carried
  const wheelOnCar = f1Cockpit?.wheel || null;
  const prop = new THREE.Group();
  { const carbon = new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.45 }), grip = new THREE.MeshStandardMaterial({ color: 0x222224, roughness: 0.9 });
    prop.add(new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.12, 0.03), carbon));
    for (const s of [1, -1]) { const g = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.08, 4, 8), grip); g.position.x = s * 0.15; prop.add(g); }
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.035), new THREE.MeshStandardMaterial({ color: 0x0a1a10, emissive: 0x30ff70, emissiveIntensity: 0.35 })); scr.position.set(0, 0.02, 0.016); prop.add(scr); }
  const P = C.person = new PersonFigure(driverMats, 0); scene.add(P.root);
  const seat = W(-0.1, 0);
  P.place(seat[0], seat[1], h);
  const sit = 0.95 - 0.3;
  const SIT = { drop: sit, lean: -0.15, thL: 1.5, thR: 1.5, knL: 0.25, knR: 0.25, shL: 1.15, shR: 1.15, elL: 0.6, elR: 0.6 };
  const BELT = { ...SIT, shL: 0.45, shR: 0.45, elL: 2.1, elR: 2.1, outL: -0.25, outR: -0.25, head: 0.45 };
  const BELT2 = { ...SIT, shL: 0.5, shR: 0.5, elL: 1.1, elR: 1.1, outL: 0.55, outR: 0.55, head: 0.3 };
  const LIFT = { ...SIT, lean: 0.25, shL: 1.55, shR: 1.55, elL: 0.35, elR: 0.35, head: 0.15 };
  const PUT = { ...SIT, lean: 0.6, shL: 1.25, shR: 1.25, elL: 0.05, elR: 0.05, head: 0.45 };
  const SIDES = { ...SIT, lean: 0.05, knL: 0.6, knR: 0.6, shL: 0.25, shR: 0.25, outL: 0.55, outR: 0.55, elL: 0.35, elR: 0.35 };
  const PUSH = { drop: sit * 0.55, lean: 0.35, thL: 1.3, thR: 1.2, knL: 1.6, knR: 1.6, shL: 0.1, shR: 0.1, outL: 0.45, outR: 0.45, elL: 0.05, elR: 0.05 };
  const UP = { drop: 0.05, lean: 0.2, thL: 0.2, knL: 0.3, shL: 0.35, shR: 0.35, outL: 0.5, outR: 0.5, elL: 0.2, elR: 0.2 };
  const OVER = { lean: 0.3, thL: 1.5, knL: 1.7, thR: 0.1, knR: 0.15, shL: 0.5, shR: 0.5, outL: 0.6, outR: 0.6, elL: 0.2, elR: 0.2 };
  const BAL = { drop: 0.1, lean: 0.2, thL: 0.45, knL: 0.7, thR: 0.5, knR: 0.8, shL: 0.4, shR: 0.4, outL: 0.7, outR: 0.7, elL: 0.2, elR: 0.2 };
  const WALK1 = { thL: 0.45, knL: 0.3, thR: -0.25, knR: 0.35, shL: 0.2, shR: 0.2, outL: 0.35, outR: 0.35 };
  const WALK2 = { thR: 0.45, knR: 0.3, thL: -0.25, knL: 0.35, shL: 0.2, shR: 0.2, outL: 0.35, outR: 0.35 };
  const CRANE = { shL: 0.15, shR: 0.15, outL: 1.75, outR: 1.75, elL: 0.15, elR: 0.15, thR: 1.55, knR: 2.3, thL: 0, knL: 0.05, lean: 0.12, head: 0.5 };
  const STILL = { thL: 0, knL: 0, thR: 0, knR: 0, shL: 0, shR: 0, elL: 0.1, elR: 0.1, outL: 0.15, outR: 0.15, lean: 0, head: 0 };
  const CHAMB = { ...STILL, shL: 0.2, shR: 0.2, elL: 1.9, elR: 1.9, outL: 0.35, outR: 0.35 };
  const SIDEP = { ...STILL, shL: 0, shR: 0, elL: 0.05, elR: 0.05, outL: 1.6, outR: 1.6, lean: -0.05, head: -0.1 };
  // (fists up into the air: punched up from the shoulders, elbows driving straight; and drawn back down between)
  const FISTUP = { ...STILL, shL: 2.9, shR: 2.9, elL: 0.1, elR: 0.1, outL: 0.25, outR: 0.25, head: -0.3, lean: -0.05 };
  const FISTDN = { ...STILL, shL: 1.2, shR: 1.2, elL: 2.0, elR: 2.0, outL: 0.45, outR: 0.45, head: -0.15 };
  // (the punches out to the sides done on one leg, the other still tucked up, looking down)
  const ONE = { thR: CRANE.thR, knR: CRANE.knR, thL: 0, knL: 0.08, head: 0.45, lean: 0.12 };
  const CHAMB1 = { ...CHAMB, ...ONE }, SIDEP1 = { ...SIDEP, ...ONE };
  const STEP = { thR: 0.9, knR: 1.1, shL: 0.4, shR: 0.4, outL: 0.6, outR: 0.6, lean: 0.15 };
  const CROUCH = { drop: 0.3, lean: 0.4, thL: 0.95, knL: 1.5, thR: 0.95, knR: 1.5, shL: -0.4, shR: -0.4, elL: 0.2, elR: 0.2 };
  const TUCK = { lean: 0.25, thL: 1.75, knL: 2.35, thR: 1.75, knR: 2.35, shL: 1.0, shR: 1.0, elL: 1.4, elR: 1.4, outL: 0.25, outR: 0.25, head: 0.2 };
  const ARMSUP = { outL: 2.75, outR: 2.75, elL: 0.15, elR: 0.15, head: -0.25 }, HUG = { lean: 0.4, shL: 1.6, shR: 1.6, outL: 0.7, outR: 0.7, elL: 1.25, elR: 1.25, head: 0.2 };
  const l = [Math.cos(h), -Math.sin(h)];
  const nose = W(noseZ, 0), tyre = W(FRONT_AXLE, -TRACK_HALF), land = W(FRONT_AXLE, -TRACK_HALF - 1.4), mid = [(tyre[0] + land[0]) / 2, (tyre[1] + land[1]) / 2];
  const at = (z) => W(z, 0);
  const K = (list) => ({ keys: list, face2: h, after: list[list.length - 1].pose });
  // (a pose object as a named one, so he holds it after each stage)
  PERSON_POSES.C_SIT = SIT; PERSON_POSES.C_PUT = PUT; PERSON_POSES.C_BAL = BAL; PERSON_POSES.C_STAND = {}; PERSON_POSES.C_STILL = STILL; PERSON_POSES.C_CRANE = CRANE;
  P.run([
    // sat in it, hands on the wheel; the belts undone
    K([{ t: 0, pose: SIT, at: seat }, { t: 0.7, pose: SIT, at: seat }, { t: 1.2, pose: BELT, at: seat }, { t: 1.6, pose: BELT2, at: seat }, { t: 1.9, pose: BELT, at: seat }, { t: 2.3, pose: BELT2, at: seat }, { t: 2.8, pose: 'C_SIT', at: seat }]),
    // the wheel off: pulled off its column, lifted out over the front of the cockpit
    { fn: () => { if (wheelOnCar) wheelOnCar.visible = false; prop.position.set(0, -0.1, 0.06); prop.rotation.set(-Math.PI / 2, 0, 0); P.hold(prop, 'hand'); } },
    K([{ t: 0, pose: SIT, at: seat }, { t: 0.5, pose: LIFT, at: seat }, { t: 1.1, pose: 'C_PUT', at: seat }]),
    // and put down flat on the nose, right in front of him
    { fn: () => { P.held = P.held.filter((o) => o !== prop); prop.removeFromParent(); const [wx, wz] = W(wheelZ, 0); prop.position.set(wx, groundAt(wx, wz) + wheelH + 0.02, wz); prop.rotation.set(-Math.PI / 2 + 0.05, 0, h, 'YXZ'); prop.rotation.set(-Math.PI / 2, 0, 0); prop.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), h); scene.add(prop); C.wheelProp = prop; } },
    // hands on the cockpit sides, pushing himself up, stood in it; a leg over the wheel, onto the nose
    K([{ t: 0, pose: PUT, at: seat }, { t: 0.4, pose: SIDES, at: seat }, { t: 0.85, pose: PUSH, at: seat }, { t: 1.25, pose: UP, at: seat },
      { t: 1.75, pose: OVER, at: at(0.45), lift: Math.max(0, top(0.45, 0, 0.4) - 0.1), keepFace: true },
      { t: 2.2, pose: 'C_BAL', at: at(stepZ), lift: stepH, keepFace: true }]),
    // up straight, and walking forward along the nose
    K([{ t: 0, pose: BAL, at: at(stepZ), lift: stepH }, { t: 0.4, pose: 'C_STAND', at: at(stepZ), lift: stepH },
      { t: 0.8, pose: WALK1, at: at((stepZ * 2 + noseZ) / 3), lift: (stepH * 2 + noseH) / 3 }, { t: 1.2, pose: WALK2, at: at((stepZ + noseZ * 2) / 3), lift: (stepH + noseH * 2) / 3 },
      { t: 1.6, pose: 'C_STAND', at: nose, lift: noseH }]),
    // FIRST, BOTH FISTS PUNCHED UP INTO THE AIR, twice; THEN THE POSE: arms out like wings, on one leg, the other
    // tucked up, looking down; two seconds; THEN, STILL ON THE ONE LEG AND LOOKING DOWN, two punches out to the
    // sides with his fists (as in the real one); then a step onto the right front tyre and a tuck jump off to the right
    { fn: () => P.fists(true) },
    K([{ t: 0, pose: STILL, at: nose, lift: noseH }, { t: 0.25, pose: FISTDN, at: nose, lift: noseH }, { t: 0.45, pose: FISTUP, at: nose, lift: noseH },
      { t: 0.75, pose: FISTDN, at: nose, lift: noseH }, { t: 0.95, pose: FISTUP, at: nose, lift: noseH }, { t: 1.35, pose: FISTUP, at: nose, lift: noseH }, { t: 1.7, pose: 'C_STILL', at: nose, lift: noseH }]),
    { fn: () => P.fists(false) },
    K([{ t: 0, pose: STILL, at: nose, lift: noseH }, { t: 0.6, pose: CRANE, at: nose, lift: noseH }, { t: 2.6, pose: 'C_CRANE', at: nose, lift: noseH }]),
    { fn: () => P.fists(true) },
    K([{ t: 0, pose: CRANE, at: nose, lift: noseH }, { t: 0.2, pose: CHAMB1, at: nose, lift: noseH }, { t: 0.34, pose: SIDEP1, at: nose, lift: noseH }, { t: 0.56, pose: CHAMB1, at: nose, lift: noseH }, { t: 0.7, pose: SIDEP1, at: nose, lift: noseH },
      { t: 1.0, pose: SIDEP1, at: nose, lift: noseH }, { t: 1.4, pose: 'C_STILL', at: nose, lift: noseH }]),
    { fn: () => P.fists(false) },
    K([{ t: 0, pose: STILL, at: nose, lift: noseH },
      { t: 0.35, pose: STEP, at: [(nose[0] + tyre[0]) / 2, (nose[1] + tyre[1]) / 2], lift: Math.max(noseH, tyreH) + 0.12 },
      { t: 0.65, pose: {}, at: tyre, lift: tyreH }, { t: 0.95, pose: CROUCH, at: tyre, lift: tyreH },
      // (off the tyre as a real jump goes: up about half a metre in a third of a second, then down
      // to the ground in half a second, the knees tucked at the top, 1.4 m out to the side)
      ...jumpArc(1.1, tyre, land, tyreH, 0.5, (u) => (u < 0.2 ? {} : u < 0.75 ? TUCK : CROUCH)),
      { t: 2.15, pose: CROUCH, at: land, lift: 0 }, { t: 2.5, pose: 'C_STAND', at: land, lift: 0 }]),
    // OFF TO HIS CREW: running round the nose to the barrier, a jump with both arms up, then in among them
    ...craneRun(land, [W(FRONT_AXLE + 1.4, -2.2), W(FRONT_AXLE + 1.4, 2.6), W(2.2, 4.6)], 2.8),
    K2(W(2.2, 4.6), Math.atan2(l[0], l[1]), [{ t: 0, pose: 'C_STAND' }, { t: 0.25, pose: CROUCH }, ...jumpArc(0.45, W(2.2, 4.6), W(2.2, 4.6), 0, 0.45, () => ARMSUP),
      { t: 1.4, pose: ARMSUP }, { t: 1.7, pose: HUG }, { t: 4.2, pose: HUG }, { t: 4.6, pose: 'C_STAND' }]),
    // THE WALK-OFF: away down the lane past the photographers, his helmet still on, the camera ahead of him
    { fn: () => { C.walk = true; C.follow = (cam) => { const p = C.person, f = [Math.sin(C.walkH), Math.cos(C.walkH)];
      const cx = p.x + f[0] * 4.5 - f[1] * 1.2, cz = p.z + f[1] * 4.5 + f[0] * 1.2; cam.position.set(cx, groundAt(cx, cz) + 1.6, cz); cam.lookAt(p.x, groundAt(p.x, p.z) + 1.4, p.z); }; } },
    ...craneWalk(W(2.2, 4.6), W(-34, 3.4), 8.5),
    { fn: () => { C.endAt = C.st + 1.0; } },
  ]);
  C.walkH = Math.atan2(W(-34, 3.4)[0] - W(2.2, 4.6)[0], W(-34, 3.4)[1] - W(2.2, 4.6)[1]);
  pressAlong(C, W);
  function K2(pt, face, list) { return { keys: list.map((k) => ({ ...k, at: k.at || pt, lift: k.lift ?? 0 })), face2: face, after: list[list.length - 1].pose }; }
}

// THE CELEBRATION'S PEOPLE AND PLACES (after the win): the marshal with the chequered flag and his crew on the
// pit wall at the line; his crew at the barrier in parc ferme with their flags; the photographers along the lane
const crewMatsWin = { look: 'crew', suits: [new THREE.MeshStandardMaterial({ color: DRIVER_SUITS[CAR_KIND]?.suit ?? 0x1e4fbf, roughness: 0.85 })],
  helmet: new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.5 }), visor: new THREE.MeshStandardMaterial({ color: 0x111418, metalness: 0.6, roughness: 0.1 }),
  glove: new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.7 }), boot: driverMats.boot };
const pressMatsWin = { look: 'camera', suits: [new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: 0x5a6070, roughness: 0.9 })],
  helmet: crewMatsWin.helmet, visor: crewMatsWin.visor, glove: crewMatsWin.glove, boot: driverMats.boot };
const WAVE_A = { outL: 2.45, outR: 2.45, elL: 0.45, elR: 0.45, head: -0.2 }, WAVE_B = { outL: 2.95, outR: 2.95, elL: 0.1, elR: 0.1, head: -0.3 };
// (a figure doing the same thing over and over: two poses in turn, each `per` seconds, standing at a point)
function loopFigure(C, mats, at, face, A, B, per, { lift = 0, n = 60, phase = 0 } = {}) {
  const P = new PersonFigure(mats, Math.floor(Math.random() * 2)); C.scenery.add(P.root); P.place(at[0], at[1], face);
  const keys = [{ t: 0, pose: A, at, lift }]; for (let k = 1; k < n; k++) keys.push({ t: k * per + phase, pose: k % 2 ? B : A, at, lift });
  P.run([{ keys, face2: face, after: A }]); C.extras.push(P); return P;
}
function flagProp(chequer, colour = 0xffffff) {
  const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.1, 6), new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.5, roughness: 0.4 }));
  pole.position.y = 0.45; g.add(pole);
  let mat;
  if (chequer) { const cv = document.createElement('canvas'); cv.width = 96; cv.height = 64; const x = cv.getContext('2d');
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f0'; x.fillRect(i * 16, j * 16, 16, 16); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; mat = new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.8 }); }
  else mat = new THREE.MeshStandardMaterial({ color: colour, side: THREE.DoubleSide, roughness: 0.85 });
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.5, 6, 1), mat); cloth.position.set(0.38, 0.8, 0); g.add(cloth); g.userData.cloth = cloth;
  return g;
}
function craneLineScene(C) {
  const L = craneLine(); if (!L.p) return;
  const p = L.p, toLane = Math.sign((21 - p.x) * p.lx + (-20 - p.z) * p.lz) || 1;
  const along = (u, side) => [p.x + p.ux * u + p.lx * toLane * side, p.z + p.uz * u + p.lz * toLane * side];
  const faceTrack = Math.atan2(-p.lx * toLane, -p.lz * toLane), wall = L.half + 1.4;
  // (the pit wall itself, where they lean: a low concrete wall with a fence on it, along the line)
  { const a = along(0, wall + 0.25), len = 30, wm = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.0, len), new THREE.MeshStandardMaterial({ color: 0xc9c9c4, roughness: 0.9 }));
    wm.position.set(a[0], groundAt(a[0], a[1]) + 0.5, a[1]); wm.rotation.y = Math.atan2(p.ux, p.uz); C.scenery.add(wm); }
  // the marshal, up on the wall at the line, waving the chequered flag over the car
  const m = loopFigure(C, marshalMats, along(0.5, wall + 0.25), faceTrack, { shR: 2.3, outR: 0.6, elR: 0.2, shL: 0.2 }, { shR: 2.9, outR: 1.4, elR: 0.1, shL: 0.2 }, 0.22, { lift: 1.0 });
  const fl = flagProp(true); fl.rotation.set(0, 0, -Math.PI / 2); fl.position.set(0, -0.05, 0.05); m.hold(fl, 'hand');
  // his crew leaning over the wall just before the line, arms up, waving
  for (let k = 0; k < 7; k++) loopFigure(C, crewMatsWin, along(-2 - k * 1.1, wall + 0.75), faceTrack, { ...WAVE_A, lean: 0.35 }, { ...WAVE_B, lean: 0.3 }, 0.28 + 0.05 * (k % 3), { phase: k * 0.07 });
}
function craneCrew(C, W, h) {
  const face = Math.atan2(-Math.cos(h), Math.sin(h));   // (facing across the lane, toward the cars)
  // (the barrier: a run of grey crowd fencing on the lane's far side)
  for (let k = 0; k < 8; k++) { const a = W(-3 + k * 1.2, 5.3), f = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.05, 0.05), new THREE.MeshStandardMaterial({ color: 0x9da3a8, metalness: 0.4, roughness: 0.5, wireframe: false }));
    f.position.set(a[0], groundAt(a[0], a[1]) + 0.55, a[1]); f.rotation.y = h; C.scenery.add(f); }
  // the crew behind it, jumping and waving, some with flags in the team's colours
  for (let k = 0; k < 10; k++) { const P = loopFigure(C, crewMatsWin, W(-3 + k * 0.95, 6.0 + (k % 2) * 0.5), face, WAVE_A, { ...WAVE_B, drop: -0.08 }, 0.3 + 0.04 * (k % 3), { phase: k * 0.05 });
    if (k % 3 === 0) { const f = flagProp(false, k % 2 ? 0xf5c518 : DRIVER_SUITS[CAR_KIND]?.suit ?? 0x1e4fbf); f.rotation.set(0, 0, -Math.PI / 2); P.hold(f, 'hand'); } }
}
// the photographers along the lane where he'll walk, turned his way
function pressAlong(C, W) {
  for (let k = 0; k < 6; k++) { const a = W(-10 - k * 3.6, k % 2 ? 6.2 : 0.8);
    loopFigure(C, pressMatsWin, a, Math.atan2(W(-6, 3.4)[0] - a[0], W(-6, 3.4)[1] - a[1]), { shL: 1.5, shR: 1.5, elL: 1.8, elR: 1.8 }, { shL: 1.55, shR: 1.45, elL: 1.75, elR: 1.85, head: 0.05 }, 0.5); }
}
// a run along a path: strides of about 1.3 m at a jogger's pace, arms pumping, facing where he's going
function craneRun(from, pts, T) {
  const RUN1 = { thL: 0.75, knL: 0.55, thR: -0.45, knR: 0.95, shL: -0.55, shR: 0.65, elL: 1.4, elR: 1.4, lean: 0.22 }, RUN2 = { thR: 0.75, knR: 0.55, thL: -0.45, knL: 0.95, shR: -0.55, shL: 0.65, elL: 1.4, elR: 1.4, lean: 0.22 };
  const out = []; let a = from, total = 0; const segs = pts.map((b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); const s = { a, b, d }; a = b; total += d; return s; });
  for (const s of segs) { const tt = T * s.d / total, n = Math.max(2, Math.round(s.d / 1.3)), face = Math.atan2(s.b[0] - s.a[0], s.b[1] - s.a[1]), keys = [];
    for (let k = 1; k <= n; k++) { const u = k / n; keys.push({ t: tt * u, pose: k === n ? 'C_STAND' : k % 2 ? RUN1 : RUN2, at: [s.a[0] + (s.b[0] - s.a[0]) * u, s.a[1] + (s.b[1] - s.a[1]) * u], lift: 0 }); }
    out.push({ keys: [{ t: 0, pose: RUN1, at: s.a, lift: 0 }, ...keys], face2: face, after: 'C_STAND' }); }
  return out;
}
function craneWalk(a, b, T) {
  const W1 = { thL: 0.4, knL: 0.25, thR: -0.25, knR: 0.35, shL: -0.25, shR: 0.25, outL: 0.15, outR: 0.15 }, W2 = { thR: 0.4, knR: 0.25, thL: -0.25, knL: 0.35, shR: -0.25, shL: 0.25, outL: 0.15, outR: 0.15 };
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(d / 0.75), face = Math.atan2(b[0] - a[0], b[1] - a[1]), keys = [{ t: 0, pose: 'C_STAND', at: a, lift: 0 }];
  for (let k = 1; k <= n; k++) { const u = k / n; keys.push({ t: T * u, pose: k === n ? 'C_STAND' : k % 2 ? W1 : W2, at: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], lift: 0 }); }
  return [{ keys, face2: face, after: 'C_STAND' }];
}
// a jump as it really flies: off from (a, height h0) to (b, the ground), rising `up` above the
// start; the keys follow the true arc (gravity), sampled finely so it's a curve, not straight lines
function jumpArc(t0, a, b, h0, up, poseAt) {
  const g = 9.81, vy = Math.sqrt(2 * g * up), T = (vy + Math.sqrt(vy * vy + 2 * g * h0)) / g, out = [];
  for (let k = 1; k <= 8; k++) { const t = T * k / 8, u = k / 8;
    out.push({ t: t0 + t, pose: poseAt(u), at: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], lift: Math.max(0, h0 + vy * t - g * t * t / 2) }); }
  return out;
}
function craneCamera(cam, dt) {
  const C = crane; if (!C) return false;
  if (C.phase === 'drive') {
    // 30 m out in front, looking back at it
    const L = craneLine(), fx = Math.sin(L.h), fz = Math.cos(L.h);
    const ax = physics.x + fx * 30, az = physics.z + fz * 30;
    desiredCam.set(ax, groundAt(ax, az) + 1.6, az);
    if (!C.camSet) { cam.position.copy(desiredCam); C.camSet = true; } else cam.position.lerp(desiredCam, Math.min(1, dt * 6));
    cam.lookAt(physics.x, vehicleGroundY() + 0.6, physics.z);
    return true;
  }
  C.shot(cam, dt);
  return true;
}
function endCrane() {
  const C = crane; if (!C) return;
  clearTimeout(C.after);
  if (C.person) scene.remove(C.person.root);
  if (C.props) scene.remove(C.props);
  if (C.scenery) scene.remove(C.scenery); for (const x of C.extras || []) PersonFigure.all.delete?.(x);
  if (C.second) scene.remove(C.second); f1Cockpit?.wave?.(false);
  if (C.wheelProp) scene.remove(C.wheelProp);
  if (f1Cockpit?.wheel) f1Cockpit.wheel.visible = true;
  if (!driverOut && !driverDead) driverInCar(true);
  if (C.trans !== physics.transmission) physics.setTransmission(C.trans);
  if (C.cam !== cameraMode) { cameraMode = C.cam; applyCamera(); }
  document.body.classList.remove('cutscene'); craneBars.style.display = 'none';
  crane = null;
}
// (for testing it: the console can start it)
window.__craneTest = () => startCrane();
// (Esc ends it early)
window.addEventListener('keydown', (e) => { if (crane && crane.phase === 'show' && e.code === 'Escape') endCrane(); });
let doorAnim = null;     // (a closed car's door opening or shutting: see THE DRIVER GETS OUT)
let beltAnim = null;   // (the harness being done up or undone: see doorMoves)
function updateDoor(dt) {
  if (beltAnim) { const B = f1Cockpit?.belt; beltAnim.t = Math.min(1, beltAnim.t + dt / Math.max(0.01, beltAnim.dur || 0.01)); if (B) B.k = beltAnim.from + (beltAnim.to - beltAnim.from) * beltAnim.t; if (beltAnim.t >= 1) beltAnim = null; }
  if (!doorAnim) return;
  doorAnim.t = Math.min(1, doorAnim.t + dt / 0.7);
  const k = doorAnim.t * doorAnim.t * (3 - 2 * doorAnim.t);
  doorAnim.d.set(doorAnim.dir > 0 ? k : 1 - k);
  if (doorAnim.t >= 1 && doorAnim.dir < 0) doorAnim = null;
}
function clearDriverOut() {
  clearWasherParty();
  { const D = carModel.car.userData.f1?.door; if (D) { D.l.set(0); D.r.set(0); } doorAnim = null; }   // (his door shut again)
  if (driverOut) { scene.remove(driverOut.person.root); if (driverOut.later?.marshal) scene.remove(driverOut.later.marshal.root); driverOut = null; }
  driverHeadHit = null;
  burnStill = 0; bigHit = 0; driverDead = false; cellDamage = 0; cellCrushed = 0; trappedT = 0;
  driverInCar(true);
  setDeathScreen(false);
}
// DEAD: blown up with him in it. Everything drains to grey, then the word
// comes up; he's slumped in his seat and doesn't move again until reset.
const deathBox = document.createElement('div');
deathBox.style.cssText = 'position:fixed;inset:0;display:none;align-items:center;justify-content:center;flex-direction:column;pointer-events:none;z-index:40;background:radial-gradient(ellipse at center, rgba(0,0,0,0) 30%, rgba(0,0,0,0.55) 100%);opacity:0;transition:opacity 1.6s ease';
deathBox.innerHTML = '<div style="font:900 clamp(48px,11vw,128px)/1 Georgia,\'Times New Roman\',serif;font-style:italic;letter-spacing:0.04em;color:#b3121a;text-shadow:0 3px 0 #2a0204,0 0 30px rgba(0,0,0,0.6);transform:skewX(-6deg)">FATAL</div>'
  + '<div style="margin-top:14px;font:600 clamp(13px,2.4vw,18px)/1.4 system-ui,sans-serif;color:#e9e4dc;letter-spacing:0.18em;text-transform:uppercase;text-shadow:0 1px 4px #000">The car went up with you still in it</div>'
  + '<div style="margin-top:8px;font:500 clamp(11px,2vw,14px)/1.4 system-ui,sans-serif;color:#bdb6ac;letter-spacing:0.08em">Reset to go again</div>';
document.body.appendChild(deathBox);
let deathT = -1;
function setDeathScreen(on) {
  if (on) { deathT = 0; deathBox.style.display = 'flex'; requestAnimationFrame(() => { deathBox.style.opacity = '0'; }); }
  else { deathT = -1; deathBox.style.display = 'none'; deathBox.style.opacity = '0'; renderer.domElement.style.filter = ''; }
}
function updateDeath(dt) {
  if (deathT < 0) return;
  deathT += dt;
  const k = Math.min(1, deathT / 2.2);
  renderer.domElement.style.filter = `grayscale(${k}) contrast(${1 + 0.15 * k}) brightness(${1 - 0.15 * k})`;
  if (deathT > 1.2 && deathBox.style.opacity !== '1') deathBox.style.opacity = '1';
}
function driverKilled() {
  if (driverDead || driverOut || sbDriverOut) return;   // (out of it when it went up: he's fine, see explodeCar)
  driverDead = true;
  if (cameraMode === 'cockpit' || cameraMode === 'bonnet') { cameraMode = 'chase'; applyCamera(); }
  setDeathScreen(true);
  if (aiField?.player) aiField.player.dnf = true;
}
// THE CAR SPLIT IN TWO (a dead stop from 180 km/h or more): the end with
// the engine torn off the survival cell and thrown on, both halves in a
// fireball. The driver's cell stays where it stopped.
let splitHalf = null;
function splitCar() {
  if (splitHalf) return;
  carModel.car.updateMatrixWorld(true);
  const half = new THREE.Group();
  const cut = IS_F1 ? -0.3 : 0.55;                 // (the TT-88: behind the seat; the Caterham: ahead of the footwell)
  const box3 = new THREE.Box3(), mid = new THREE.Vector3();
  const torn = [];
  carModel.car.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.visible || o === scratches) return;
    box3.setFromObject(o); box3.getCenter(mid); carModel.car.worldToLocal(mid);
    if (IS_F1 ? mid.z < cut : mid.z > cut) torn.push(o);
  });
  const home = torn.map((o) => ({ o, parent: o.parent, pos: o.position.clone(), quat: o.quaternion.clone(), scale: o.scale.clone() }));
  half.position.copy(carModel.car.position); half.quaternion.copy(carModel.car.quaternion);
  scene.add(half); half.updateMatrixWorld(true);
  for (const o of torn) half.attach(o);
  half.traverse((o) => { if (o.isMesh && !charredFrom.has(o)) { charredFrom.set(o, o.material); } });
  const dir = new THREE.Vector3(Math.sin(physics.heading), 0, Math.cos(physics.heading));
  const v = new THREE.Vector3().copy(carVelocity).multiplyScalar(0.35).addScaledVector(dir, IS_F1 ? -3 : 3);
  v.y = 4 + Math.random() * 3;
  flyingParts.push({ obj: half, v, w: new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6), rest: false, boom: true, half: true });
  splitHalf = { obj: half, home };
  showToast('HUGE CRASH: THE CAR\'S BROKEN IN TWO');
}
function clearExplosion() {
  if (splitHalf) {
    // (the torn-off half back on the car)
    for (const h of splitHalf.home) { h.parent.add(h.o); h.o.position.copy(h.pos); h.o.quaternion.copy(h.quat); h.o.scale.copy(h.scale); }
    scene.remove(splitHalf.obj);
    splitHalf = null;
  }
  clearDriverOut();
  for (const [o, m] of charredFrom) o.material = m;
  charredFrom.clear();
  for (let i = flyingParts.length - 1; i >= 0; i--) if (flyingParts[i].boom) { scene.remove(flyingParts[i].obj); flyingParts[i].obj.geometry?.dispose(); flyingParts.splice(i, 1); }
  if (boom) { scene.remove(boom.ball); boom.light.intensity = 0; boom = null; }
  exploded = false; fireTime = 0; fireWarned = false; wreckBurn = wreckSmoulder = 0; boomScale = 1;
  teleportGrace = 0.6;     // (the car's just been moved by the game: not a crash)
}
function clearFlyingParts() {
  // (a fresh car: its wings back on)
  const F = carModel.car.userData.f1;
  for (const p of flyingParts) scene.remove(p.obj);
  flyingParts.length = 0;
  if (F?.wings) for (const [k, g] of Object.entries(F.wings)) { if (g.parent !== carModel.car) { carModel.car.add(g); g.position.set(0, 0, 0); g.quaternion.identity(); } g.visible = true; }
  if (F?.mirrors) for (const s of ['l', 'r']) fitMirror(s);
  // the cycle wings back on their uprights
  carModel.cycleWings?.forEach((cw) => {
    const i = flyingParts.findIndex((p) => p.obj === cw);
    if (i >= 0) flyingParts.splice(i, 1);
    if (cw.parent !== carModel.car) carModel.car.add(cw);
    cw.quaternion.identity();
  });
  carModel.car.traverse((o) => { o.userData.debris = false; });     // (everything on the car is the car's again)
}
// A mirror knocked off: the pod flies off, the bare stalk stays
function snapMirror(side) {
  const m = carModel.car.userData.f1?.mirrors?.[side];
  if (!m || m.off) return;
  m.off = true;
  carModel.car.updateMatrixWorld();
  scene.attach(m.pod);
  const v = new THREE.Vector3().copy(carVelocity).multiplyScalar(0.6).add(new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 2, (Math.random() - 0.5) * 3));
  flyingParts.push({ obj: m.pod, v, w: new THREE.Vector3((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20), rest: false });
  engineSound.playClunk?.();
}
function fitMirror(side) {
  const m = carModel.car.userData.f1?.mirrors?.[side];
  if (!m) return;
  const k = flyingParts.findIndex((p) => p.obj === m.pod);
  if (k >= 0) flyingParts.splice(k, 1);
  carModel.car.add(m.pod);
  m.pod.position.set(0, 0, 0); m.pod.quaternion.identity(); m.pod.visible = true;
  m.pod.traverse((o) => { o.userData.debris = false; });
  m.stalk.visible = true;
  m.off = false;
}
// A new wing from the pit crew
function fitWing(part) {
  const F = carModel.car.userData.f1;
  if (!F?.wings) return;
  for (const k of part === 'front' ? ['fl', 'fr'] : ['rear']) {
    const g = F.wings[k];
    const i = flyingParts.findIndex((p) => p.obj === g);
    if (i >= 0) flyingParts.splice(i, 1);
    carModel.car.add(g);
    g.position.set(0, 0, 0); g.quaternion.identity(); g.visible = true;
    g.traverse((o) => { o.userData.debris = false; });     // (on the car again)
    physics.wingDamage[k] = 0;
  }
  if (part === 'front') physics.aeroLoss.front = 0; else physics.aeroLoss.rear = 0;
}

// SCRATCH MARKS ON ANY BODY (the TT-88's, and anywhere on the Caterham the
// side scratches above don't reach: the nose, the tail): wherever the car
// scrapes or hits something, the paint is scratched there: pale streaks along the way it was moving, on the
// panel's own surface (found by aiming at the body from outside)
const scratchTex = (() => {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  for (let k = 0; k < 26; k++) {
    const y = 6 + Math.random() * 52, x0 = Math.random() * 60, x1 = 120 + Math.random() * 136;
    g.strokeStyle = `rgba(${210 + Math.random() * 40},${210 + Math.random() * 40},${205 + Math.random() * 40},${0.35 + Math.random() * 0.5})`;
    g.lineWidth = 0.6 + Math.random() * 1.6;
    g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y + (Math.random() - 0.5) * 6); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const scratchMat = new THREE.MeshStandardMaterial({ map: scratchTex, transparent: true, depthWrite: false, roughness: 0.4, metalness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
const scratchGeo = new THREE.PlaneGeometry(1, 0.28);
const scratchDecals = [];
const scratchRay = new THREE.Raycaster(); scratchRay.layers.enable(HIDDEN_LAYER);   // (the car's parts drawn in one piece are on that layer)
const scrA = new THREE.Vector3(), scrN = new THREE.Vector3(), scrO = new THREE.Vector3();
// at: a world point on (or near) the body; nx, nz: the way the wall pushed (world)
function addPaintScratch(at, nx, nz, size = 1) {
  if (!carModel.crush?.panels?.length || typeof scratchRay.intersectObjects !== 'function') return;
  carModel.car.updateMatrixWorld();
  // aim at the body from just outside where it was hit, back towards the car
  scrN.set(nx, 0, nz);
  if (scrN.lengthSq() < 1e-6) scrN.set(at.x - physics.x, 0, at.z - physics.z);
  scrN.normalize();
  scrO.copy(at).addScaledVector(scrN, 1.2);
  scratchRay.set(scrO, scrA.copy(scrN).multiplyScalar(-1));
  scratchRay.far = 2.4;
  const onCar = carModel.crush.panels.filter((m) => { let o = m; while (o && o !== carModel.car) o = o.parent; return !!o; });   // (not a wing lying on the track)
  const res = scratchRay.intersectObjects(onCar, false);
  const hit = Array.isArray(res) ? res[0] : null;
  if (!hit || !hit.face) return;
  const m = new THREE.Mesh(scratchGeo, scratchMat);
  m.renderOrder = -1;          // (soft-edged, so see-through: but drawn before smoke and flames, which then cover it)
  const p = carModel.car.worldToLocal(hit.point.clone());
  const n = hit.face.normal.clone();                       // (in the panel's own frame: the panels sit in the car's frame)
  m.position.copy(p).addScaledVector(n, 0.004);
  m.lookAt(m.position.clone().add(n));
  // streaks along the way the car was going past it
  m.rotateZ((Math.random() - 0.5) * 0.3);
  const len = 0.25 + Math.random() * 0.35 * size;
  m.scale.set(len, 0.6 + Math.random() * 0.6, 1);
  carModel.car.add(m);
  scratchDecals.push(m);
  if (scratchDecals.length > (Q(30, 70))) carModel.car.remove(scratchDecals.shift());
}
function clearScratchDecals() { for (const m of scratchDecals) carModel.car.remove(m); scratchDecals.length = 0; }

// RETURN TO TRACK (B, or the phone menu): back onto the track where you
// are, facing the right way, stopped (no repairs)
let backToTrack = false;
// J: in a race, skip ahead: put on the track 500 m in front of the leader, rolling at 120 km/h
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyJ' || (e.target && e.target.tagName === 'INPUT') || crane) return;
  const at = aiField?.jumpAhead?.(500); if (!at) return;
  if (driverOut || driverDead) return;
  teleportGrace = 0.6;
  physics.x = at.x; physics.z = at.z; physics.heading = at.heading;
  physics.vx = 33; physics.vy = 0; physics.yawRate = 0;
  if (physics.ground) physics.ground.synced = false;
  showToast('SKIPPED AHEAD: 500 m IN FRONT OF THE LEADER');
});
window.addEventListener('keydown', (e) => { if (e.code === 'KeyB' && !(e.target && e.target.tagName === 'INPUT')) backToTrack = true; });
function returnToTrack() {
  teleportGrace = 0.6;     // (the game moving the car: never a crash)
  // (a car that's blown up or burnt out comes back as a fresh one, and the
  // fire's out: no climbing out of it all over again)
  if (exploded || physics.wrecked) repairAll();
  physics.putOut();
  if (driverOut || driverDead) clearDriverOut();     // (back in his seat)
  bigHit = 0; burnStill = 0; cellDamage = 0; cellCrushed = 0; trappedT = 0;
  let x, z, h;
  if (pits?.holding) pits.reset();
  if (racing) {
    const pts = racing.pts;
    let best = 0, bd = Infinity;
    for (let i = 0; i < pts.length; i++) { const d = (pts[i].x - physics.x) ** 2 + (pts[i].z - physics.z) ** 2; if (d < bd) { bd = d; best = i; } }
    const p = pts[best];
    x = p.x - p.nx * (p.off || 0); z = p.z - p.nz * (p.off || 0);   // (the middle of the track)
    h = Math.atan2(p.fx, p.fz);
  } else if (sepang) { x = sepang.start.x; z = sepang.start.z; h = sepang.start.heading; }
  else { x = 0; z = 0; h = physics.heading; }
  physics.x = x; physics.z = z; physics.heading = h;
  physics.vx = physics.vy = physics.yawRate = 0;
  physics.steer = 0;
  physics.air = false;
  physics.ground.synced = false;
  if (heavyMode) heavyPhys.place(x, z, h);
  showToast('BACK ON TRACK');
}
{
  // ...and in the phone's menu
  const sheet = document.querySelector('#touch .t-sheet');
  if (sheet) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = sheet.querySelector('button')?.className || 't-btn small';
    b.textContent = 'Back on track';
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); backToTrack = true; });
    b.addEventListener('pointerup', () => { sheet.classList.remove('open'); });
    sheet.prepend(b);   // (at the top, where you can reach it)
  }
}
// MENUS ON PHONES: open the side panel or the phone menu and the game
// pauses. Everything stops exactly where it is (the car keeps its speed,
// its suspension, its slide, all of it, for when you carry on), the
// screen dims, and the menu sits in front. Close the menu and "Game
// paused" waits with a Continue button. Picking something from the phone
// menu (Back on track, Reset car...) carries on by itself.
// (In multiplayer, later: the others carry on; only you are frozen.)
let gamePaused = false, pauseDraw = false, lastHudArgs = null;
const CAMERA_NAMES = { chase: 'Chase', close: 'Close chase', bonnet: 'Bonnet', turret: 'Turret', cockpit: 'Cockpit', tcam: 'T-cam', showroom: 'Showroom', spectator: 'Spectator' };
// While paused: what's changed in the menus takes effect and shows straight away (camera,
// sound, lights, racing line, gearbox and the rest), and every press counts, not just the last
function skyWhilePaused() {
  if (!gamePaused) return;
  try { sky.update(0, carSpot, camera); } catch (e) { /* drawn on carrying on */ }
  pauseDraw = true;
}
function pausedMenus() {
  let changed = false;
  while (wasTapped('reset')) { repairAll(); raceControl?.allHome?.(); placeAtStart(); pits?.reset(); if (heavyMode) heavyPhys.place(physics.x, physics.z, physics.heading); pauseDraw = true; }   // (as when running: fixed and back at the start, still paused)
  while (wasTapped('camera')) { switchCamera(); changed = true; }
  while (wasTapped('mute')) { engineSound.setMuted(!engineSound.muted); changed = true; }
  const lightsHere = HAS_LIGHTS || heavyMode;
  while (wasTapped('lights')) { if (lightsHere) { lightsSetting = (lightsSetting + 1) % 4; changed = true; workSwitch('stalk'); } }
  // PHOTO MODE (P, or the Photo button in the panel; a double tap ends it on a phone): every button, dial, hint and
  // panel hidden, just the picture, for screenshots. The camera still moves as usual
  while (wasTapped('photo')) if (sandbox || document.body.classList.contains('tt-photo')) togglePhoto();   // (for now only with the test area's panel open)
  while (wasTapped('popups')) { if (carModel.car.userData.f1?.popups) { popsRaised = !popsRaised; changed = true; workSwitch('pop'); } }
  while (wasTapped('racingLine')) { if (racing) { racingLineOn = !racingLineOn; racing.setVisible(racingLineOn); try { localStorage.setItem('tracktester-racingline', racingLineOn ? 'on' : 'off'); } catch (e) { /* storage blocked */ } changed = true; } }
  while (wasTapped('transmission')) { if (!heavyMode) { physics.setTransmission(TRANSMISSIONS[(TRANSMISSIONS.indexOf(physics.transmission) + 1) % TRANSMISSIONS.length]); changed = true; } }
  if (lastHudArgs) hud.update({ ...lastHudArgs, sky: { clock: sky.clock, hours: sky.hours, speed: sky.speed, locked: sky.locked, weather: sky.weather, changing: sky.changing, now: sky.weatherNow }, transmission: physics.transmission, assists: physics.assists, gearLabel: heavyMode ? heavyPhys.gearLabel : physics.gearLabel, lights: lightsMode, lightsAuto: lightsSetting === 1 });
  touchUI?.update({ transmission: physics.transmission, gearLabel: physics.gearLabel, muted: engineSound.muted, lights: lightsSetting, racingLine: racing ? racingLineOn : null, camera: CAMERA_NAMES[cameraMode] || cameraMode });
  if (changed) { updateCamera(0.016); pauseDraw = true; }
}
const pauseEl = document.createElement('div');
pauseEl.id = 'pause-screen';
pauseEl.innerHTML = '<div class="ps-box"><div class="ps-title">GAME PAUSED</div><button type="button" class="ps-go">Continue</button></div>';
document.body.appendChild(pauseEl);
function pauseGame() {
  if (gamePaused || garage?.isOpen) return;
  gamePaused = true;
  document.body.classList.add('paused');
  try { engineSound.ctx?.suspend(); } catch (e) { /* no sound yet */ }
}
function resumeGame(keepMenus = false) {
  if (!gamePaused) return;
  if (!keepMenus) {
    const side = document.getElementById('sidepanel');
    if (side?.classList.contains('open')) side.querySelector('.sp-handle')?.click();
    document.querySelector('#touch .t-sheet')?.classList.remove('open');
  }
  gamePaused = false;
  document.body.classList.remove('paused');
  try { engineSound.ctx?.resume(); } catch (e) { /* no sound yet */ }
  clock.getDelta();   // (no jump for the time spent paused)
}
// Continue on a phone: a 3-second count first, the controls live through it, so you can be
// on the gas (or the brake, or steering) the instant it goes
let countdownT = null;
const countEl = document.createElement('div'); countEl.id = 'ps-count'; document.body.appendChild(countEl);
pauseEl.querySelector('.ps-go').addEventListener('click', () => {
  if (countdownT) return;   // (already counting)
  const side = document.getElementById('sidepanel');
  if (side?.classList.contains('open')) side.querySelector('.sp-handle')?.click();
  document.querySelector('#touch .t-sheet')?.classList.remove('open');
  document.body.classList.add('countdown');
  let n = 3; countEl.textContent = n;
  clearInterval(countdownT);
  countdownT = setInterval(() => {
    n--;
    if (n > 0) { countEl.textContent = n; return; }
    clearInterval(countdownT); countdownT = null;
    document.body.classList.remove('countdown');
    resumeGame(true);
  }, 1000);
});
window.addEventListener('resize', () => { pauseDraw = true; });
// ESC ON A COMPUTER: pauses the game and opens the side panel; Esc again (or Continue) carries on after the same
// 3-second count as on a phone (not while a crane replay's on: Esc ends that, as before; not while typing)
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || e.repeat) return;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
  if (crane && crane.phase === 'show') return;
  if (document.getElementById('assist-page')?.style.display === 'grid') { document.getElementById('assist-page').style.display = 'none'; return; }
  if (!gamePaused) {
    if (garage?.isOpen) return;
    pauseGame();
    const side = document.getElementById('sidepanel');
    if (side && !side.classList.contains('open')) side.querySelector('.sp-handle')?.click();
  } else if (!countdownT) pauseEl.querySelector('.ps-go').click();
});
// (a phone put away or switched to another app: paused too)
document.addEventListener('visibilitychange', () => { if (document.hidden && isMobile) pauseGame(); });
{
  const css = document.createElement('style');
  css.textContent = `
    #sidepanel { z-index: 60; }
    body.ui-menu #touch { z-index: 60; }
    body.ui-menu #touch > *:not(.t-menu):not(.t-sheet) { visibility: hidden !important; }
    #pause-screen { position: fixed; inset: 0; z-index: 58; display: none; place-items: center; background: rgba(8, 10, 13, 0.62);
      color: #f2efe6; font: 600 15px system-ui, -apple-system, sans-serif; text-align: center; }
    body.paused #pause-screen { display: grid; }
    body.paused.countdown #pause-screen { display: none; }
    #ps-count { display: none; position: fixed; inset: 0; z-index: 57; place-items: center; pointer-events: none; color: #f2efe6;
      font: 800 120px system-ui, sans-serif; text-shadow: 0 4px 24px rgba(0,0,0,0.6); }
    body.countdown #ps-count { display: grid; }
    #pause-screen .ps-title { font-size: 26px; letter-spacing: 0.2em; margin-bottom: 16px; }
    #pause-screen .ps-go { font: inherit; font-size: 17px; padding: 12px 34px; border-radius: 12px; border: 0; background: #e5b53d; color: #15171a; cursor: pointer; }
    body.paused:not(.countdown) #touch > *:not(.t-menu):not(.t-sheet):not(.t-rotate) { visibility: hidden !important; }
    body.paused #touch { z-index: 60; }   /* (its menu button above the pause screen: usable while paused) */
    body.paused #sidepanel { z-index: 61; }
    /* the phone menu: two columns on a short screen, and it scrolls if it still doesn't fit */
    #touch .t-sheet { max-height: calc(100vh - 72px - env(safe-area-inset-top)); overflow-y: auto; overscroll-behavior: contain; }
    #touch .t-sheet .t-btn { touch-action: pan-y; }
    @media (max-height: 520px) { #touch .t-sheet.open { display: grid; grid-template-columns: repeat(2, 140px); } }`;
  document.head.appendChild(css);
  const watch = () => {
    const side = document.getElementById('sidepanel'), sheet = document.querySelector('#touch .t-sheet');
    const sideOpen = !!side && side.classList.contains('open'), menuOpen = !!sheet && sheet.classList.contains('open');
    document.body.classList.toggle('ui-panel', sideOpen && isMobile);
    document.body.classList.toggle('ui-menu', menuOpen);
    // (the side panel open pauses the game on a computer too, as on a phone; the assists page counts as the panel)
    const assistsUp = document.getElementById('assist-page')?.style.display === 'grid';
    if (sideOpen || menuOpen || assistsUp) { if (countdownT) { clearInterval(countdownT); countdownT = null; document.body.classList.remove('countdown'); } pauseGame(); }
  };
  if (typeof MutationObserver !== 'undefined') {
    const mo = new MutationObserver(watch);
    for (const el of [document.getElementById('sidepanel'), document.querySelector('#touch .t-sheet')]) if (el) mo.observe(el, { attributes: true, attributeFilter: ['class'] });
    const ap = document.getElementById('assist-page'); if (ap) mo.observe(ap, { attributes: true, attributeFilter: ['style'] });
  }
  // (something picked from the phone menu: carry on and do it)
  // (picking from the phone menu does it and leaves the menu open, the game still paused: the
  // menu closes with its own button, and Continue carries on)
}

// AI CARS (ai.js): other Caterhams to practise with or race, at Sepang.
// Their settings are in the side panel.
const aiField = racing ? new AIField(scene, {
  racing, track: sepang.line, start: sepang.start, colliders: COLLIDERS, isMobile: GFX_LOW, sound: engineSound,
  // (they drive what you drive: TT-88s when you're in the TT-88, with its stock engine)
  spec: IS_F1 ? withEngine(specForKind(CAR_KIND), STOCK_ENGINE[CAR_KIND]) : null,
  hooks: {
    surfaceGrip: (x, z) => physics.surfaceGrip(x, z), surfaceDrag: (x, z) => physics.surfaceDrag(x, z),
    groundHeight: groundAt, roadHeight: (x, z) => physics.roadHeight(x, z), wearScale: () => physics.wearScale(),
  },
  // a time penalty (a jump start, track limits)
  onPenalty: (sec, why) => showToast(sec === 'drive' ? `${why}: DRIVE-THROUGH PENALTY` : `${why}: ${sec} SECOND TIME PENALTY`),
  onPlayerFinish: (pos) => { if (WASHER && pos === 1) startWasherParty(); else if (IS_F05 && SUZUKA && pos === 1) startCrane(); },   // (the washing machine's trophy)
  // the race grid: you go to the back of it, stopped and straightened up
  onPlacePlayer: (x, z, heading) => {
    teleportGrace = 0.6;
    physics.x = x; physics.z = z; physics.heading = heading;
    physics.vx = physics.vy = physics.yawRate = 0;
    physics.steer = 0;
    physics.air = false;
    physics.ground.synced = false;
    if (heavyMode) heavyPhys.place(x, z, heading);
  },
}) : null;

// The car you were in last time, with its engine (done here, once
// everything it sets up exists: run earlier it failed part way and left
// the TT-88 in the middle of the track facing backwards)
{
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('tracktester-car') || 'null'); } catch (e) { /* storage blocked */ }
  if (IS_F1 || (saved && saved.engine && saved.engine !== STOCK_ENGINE.caterham) || Object.keys(loadTune(CAR_KIND)).length) { setCar(CAR_KIND, saved?.engine); placeAtStart(); }
}

// THE GARAGE (garage.js): a studio away from the track with your car on a
// turntable, its figures, and the collection to pick another from
const garage = new Garage({
  renderer, sound: engineSound, env: scene.environment, isMobile: GFX_LOW,
  getModel: () => carModel.car, kind: CAR_KIND,
  unlocked: (kind) => { try { return kind === 'caterham' && (CAR_KIND === 'caterham' || localStorage.getItem('tracktester-caterham') === '1'); } catch (e) { return false; } },
  onDrive: () => closeGarage(),
  onPick: (kind) => {
    // (another car: the game starts again with it, back in here, and it fires up)
    try { localStorage.setItem('tracktester-garage', '1'); } catch (e) { /* storage blocked */ }
    setCar(kind, STOCK_ENGINE[kind]);
  },
  // TUNING: the settings sheet, beside Change car
  onTune: (name) => tuning.open(withEngine(specForKind(carKind), engineKey), carKind, name),
});
if (aiField) aiField.onContact = (x, z, push, slide, vx, vz) => {   // (two cars rubbing: sparks where their bodies meet)
  const rub = slide + 2 * push; if (rub < 3) return;
  const n = Math.min(12, Math.round(rub * 0.25 + Math.random())), gy = groundAt(x, z); _skV.set(vx, 0, vz);
  for (let q = 0; q < n; q++) { _skP.set(x, gy + 0.2 + Math.random() * 0.3, z); debris.spawnRimSpark(_skP, _skV, 0, gy, false); }
  debris.sparks.geometry.attributes.aSize.needsUpdate = true; };
const _skV = new THREE.Vector3();
const tuning = new TuningSheet({
  onChange: () => retune(),
  onTyres: (id) => { physics.setTyres(id); tyreLooks.apply(id); },
  tyre: () => physics.tyreCompound,
});
let garageOnStart = 0;

// PIT STOPS (pits.js): the pit lane at Sepang, the crew at your box
const pits = sepang ? (() => {
  // the car's length (nose and tail from its middle), measured standing still
  const c = carModel.car, keepP = c.position.clone(), keepQ = c.quaternion.clone();
  c.position.set(0, 0, 0); c.quaternion.identity(); c.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(c);
  c.position.copy(keepP); c.quaternion.copy(keepQ);
  const wheels = [0, 1, 2, 3].map((pi) => {
    const i = WHEELS.findIndex(([x, , , f]) => physicsWheel(x, f) === pi);
    const [x, , z] = WHEELS[i];
    return { x, z, r: WHEEL_RADIUS, w: WHEEL_WIDTH * WHEEL_WIDTHS[i] };
  });
  return new PitStop(scene, {
    physics, groundAt, sound: engineSound, isMobile: GFX_LOW,
    hooks: {
      car: carModel.car, wheels, f1: carModel.car.userData.f1 || null,
      len: { nose: Math.min(2.6, b.max.z), tail: Math.min(2.4, -b.min.z) },
      mats: { tyre: MAT.tyre, rim: carModel.rims.material },
      enginePoint: [ENGINE_BAY.x, ENGINE_BAY.y, ENGINE_BAY.z],
      firePoint: () => { if (physics.fireSpot == null) return [ENGINE_BAY.x, ENGINE_BAY.y, ENGINE_BAY.z]; const i = WHEELS.findIndex(([x, , , f]) => physicsWheel(x, f) === physics.fireSpot); return [WHEELS[i][0] * 1.1, WHEEL_RADIUS, WHEELS[i][2]]; },
      fillerPoint: IS_F1 ? [0, 0.8, -0.4] : [-0.45, 0.72, -1.25],
      tyreChoices: () => Object.entries(TYRES).filter(([, t]) => (IS_F1 ? ['slick', 'wet'] : ['road', 'slick', 'wet']).includes(t.kind)).map(([id, t]) => [id, t.name, t.kind]),
      fitTyre: (pi, id) => {
        if (id && id !== physics.tyreCompound) { physics.tyreCompound = id; tyreLooks.apply(id); }
        physics.tyres[pi] = { wear: 0, pressure: 1, leak: 0, blown: false, shred: 0, rim: false, heat: 0, rimWear: 0, detached: false, rimDent: 0, cut: 0, temp: AMBIENT_TEMP };
        physics.tyreSink[pi] = 0;
      },
      repairSusp: (pi) => { physics.suspDamage[pi] = 0; physics.wheelBend[pi] = 0; },
      repairRadiator: () => { physics.radiator = 1; physics.coolant = 1; physics.dryTime = 0; physics.coolantTemp = Math.min(physics.coolantTemp, 0.5); },
      repairWing: (part) => fitWing(part),
      repairMirror: (side) => fitMirror(side),
      extinguish: () => physics.putOut(),
      invalidLap: () => { if (lapTimer) lapTimer.valid = false; },
      retire: () => {
        if (lapTimer) lapTimer.valid = false;
        if (aiField?.player) aiField.player.dnf = true;
        showToast('DNF: THE TEAM HAVE RETIRED THE CAR');
      },
      toast: (t) => showToast(t),
      driveThrough: () => !!aiField?.player?.driveThrough && aiField.race?.phase === 'racing',
      served: () => { if (aiField?.player?.driveThrough) { aiField.player.driveThrough = null; showToast('DRIVE-THROUGH SERVED'); } },
    },
  });
})() : null;
// RACE CONTROL (racecontrol.js): Sepang only, with the computer cars' racing line
raceControl = sepang && aiField && trackside ? new RaceControl(scene, { craneSpots: sepang.craneSpots,
  line: sepang.line, trackside, aiField, groundAt, isMobile: GFX_LOW, pit: SEPANG_PIT, corners: sepang.cornerList || [],
  hooks: {
    driverWaiting: () => !!driverOut && !driverOut.gone,
    // the repair crew at work: every barrier within a few metres straightened a little
    repairBarrier: (rep, k) => { const seen = new Set(); for (const c of COLLIDERS) { if (!c.repair || c.maxX < rep.x - 5 || c.minX > rep.x + 5 || c.maxZ < rep.z - 5 || c.minZ > rep.z + 5) continue; const key = c.part || c; if (seen.has(key)) continue; seen.add(key); c.repair({ x: rep.x, z: rep.z }, k); } },
    ...driverHooks,
    // (what's in the way of someone on foot: a turned barrier or stand is tested
    // as it actually stands, not as the square round it, or a diagonal one
    // walls off a whole field and the marshals can't find a way through)
    blocked: (x, z, r = 0.3) => {
      for (const c of collidersNear(x, z)) {
        if (!(x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r)) continue;
        if (c.ob) { const o = c.ob, dx = x - o.x, dz = z - o.z; if (Math.abs(dx * o.ux + dz * o.uz) > o.hl + r || Math.abs(dx * o.uz - dz * o.ux) > o.hw + r) continue; }
        return c;
      }
      return null;
    },
    medicsDone: () => { if (driverOut && !driverOut.gone) { scene.remove(driverOut.person.root); driverOut.gone = true; showToast('THE DRIVER\'S BEEN TAKEN TO THE MEDICAL CENTRE: HE\'S OK'); } },
    toast: (t) => { if (t) showToast(t); },
    penalty: (sec, why) => aiField.addPenalty(sec, why),
    // an extinguisher burst on it: how much fire's left afterwards (0 = out)
    douse: (kind, amt) => {
      if (kind === 'car') return physics.douse(amt);
      if (kind === 'wreck') { wreckBurn = Math.max(0, wreckBurn - amt * 0.8); return wreckBurn; }
      if (kind === 'block') { engineBlockFire = Math.max(0, engineBlockFire - amt * 1.2); return engineBlockFire; }
      return 0;
    },
    fireLeft: (kind) => kind === 'car' ? physics.fireLeft : kind === 'wreck' ? wreckBurn : kind === 'block' ? engineBlockFire : 0,
    extinguish: (kind) => {
      if (kind === 'car') physics.putOut();
      if (kind === 'wreck') wreckBurn = 0;
      if (kind === 'block') engineBlockFire = 0;
      showToast('FIRE OUT');
    },
    removeDebris: (d) => { scene.remove(d.obj); const i = flyingParts.indexOf(d); if (i >= 0) flyingParts.splice(i, 1); },
    removeBlock: () => {
      if (!engineBlock) return;
      scene.remove(engineBlock);
      const i = flyingParts.findIndex((p) => p.obj === engineBlock); if (i >= 0) flyingParts.splice(i, 1);
      engineBlockFire = 0;
    },
    // your wreck, lifted clear: in practice a fresh car in your pit box; out of a race, parked in the garage
    recoverPlayer: () => {
      const B = SEPANG_PIT.box;
      teleportGrace = 0.6;
      // (set down on its wheels, whatever state it was lifted in: on its roof it was still being drawn
      // tumbling where the physics last had it, nowhere near the pits; and him back in his seat)
      physics.air = false;
      if (driverOut || driverDead) clearDriverOut();
      if (aiField?.race && (aiField.player.dnf || aiField.race.phase === 'racing')) {
        aiField.player.dnf = true;
        playerRecovered = true;
        physics.x = SEPANG_PIT.garageX + 4; physics.z = B.z; physics.heading = -Math.PI / 2;
        physics.vx = physics.vy = physics.yawRate = 0; physics.ground.synced = false;
        showToast('RECOVERED: OUT OF THE RACE');
      } else {
        repairAll();
        physics.x = B.x; physics.z = B.z; physics.heading = B.h;
        physics.vx = physics.vy = physics.yawRate = 0; physics.ground.synced = false;
        pits?.reset?.();
        showToast('RECOVERED: A FRESH CAR IN YOUR PIT BOX');
      }
    },
  },
}) : null;
try { if (localStorage.getItem('tracktester-garage') === '1') { localStorage.removeItem('tracktester-garage'); garageOnStart = 1; } } catch (e) { /* storage blocked */ }
function openGarage(opts) {
  if (garage.isOpen) return;
  resumeGame(true);                            // (the garage keeps the track waiting itself)
  if (heavyMode) enterCode('SWAP');            // (out of the other vehicle first)
  // the track's sounds stop: no tyres, wind, rain or other cars in here
  engineSound.setHiss?.(0);
  engineSound.setTyreFlap?.(0, 0);
  engineSound.setRimScrape?.(0, 0, 0);
  engineSound.setFrameScrape?.(0, 0);
  engineSound.setSqueal?.(0, 0);
  engineSound.setGravel?.(0, 0, 0);
  engineSound.setGrass?.(0, 0, 0);
  engineSound.setRain?.(0, 0, 0, 0);
  engineSound.setMud?.(0, 0);
  engineSound.setHorn?.(false);
  engineSound.setDriverEar?.(false);
  for (const c of aiField?.cars || []) if (c.voice) { c.voice.stop(); c.voice = null; }
  controls.enabled = false;
  setRideLook();
  garage.open(physics.spec, opts);
}
function closeGarage() {
  garage.close();
  applyCamera();
  clock.getDelta();
}

// PERFORMANCE READOUT: tap the fps counter (or press P) to see where each frame's time goes
const perf = { on: false, t0: 0, phys: 0, ai: 0, grass: 0, js: 0, draw: 0, n: 0, acc: { phys: 0, ai: 0, grass: 0, js: 0, draw: 0 } };
const perfBox = document.createElement('div');
perfBox.style.cssText = 'position:fixed;right:12px;top:calc(34px + env(safe-area-inset-top));z-index:40;display:none;padding:4px 8px;border-radius:6px;background:rgba(14,16,19,0.7);color:#e8e4da;font:11px ui-monospace,monospace;white-space:pre;pointer-events:none';
document.body.appendChild(perfBox);
const perfToggle = () => { perf.on = !perf.on; perfBox.style.display = perf.on ? 'block' : 'none'; if (perf.on) perfShow(); };
window.__ttPerf = perfToggle;
window.addEventListener('keydown', (e) => { if (e.code === 'KeyP' && !(e.target && e.target.tagName === 'INPUT')) perfToggle(); });
document.addEventListener('pointerdown', (e) => { if (e.target?.id === 'fps') perfToggle(); });
{ const s = document.createElement('style'); s.textContent = '#fps { pointer-events: auto; cursor: pointer; }'; document.head.appendChild(s); }
const pt = () => performance.now();
function perfShow() {
  const a = perf.acc, n = Math.max(1, perf.n), i = renderer.info.render;
  const fr = perf.wall ? perf.wall / n : 0;
  perfBox.textContent = `frame ${fr.toFixed(1)} ms (${fr ? Math.round(1000 / fr) : 0} fps)\n${GFX_NAMES[GFX]}  ${(renderer.getPixelRatio()).toFixed(2)}x  ${renderer.domElement.width}x${renderer.domElement.height}\n` +
    `game ${(a.js / n).toFixed(1)} ms  (physics ${(a.phys / n).toFixed(1)}, cars ${(a.ai / n).toFixed(1)}, grass ${(a.grass / n).toFixed(1)})\n` +
    `draw ${(a.draw / n).toFixed(1)} ms  ${i.calls} calls  ${(i.triangles / 1000).toFixed(0)}k tris\n` +
    `memory ${renderer.info.memory.geometries} shapes  ${renderer.info.memory.textures} pictures`;
  for (const k in a) a[k] = 0; perf.n = 0; perf.wall = 0;
}
setInterval(() => { if (perf.on) perfShow(); }, 500);
// RESOLUTION THAT GIVES WAY (on Auto only): every 15 frames, if they averaged over 17.5 ms and the time went to
// the graphics chip filling pixels (not to the game's own work, which fewer pixels wouldn't help), the picture
// drops 5% in sharpness, down to 70% at most; back up 5% at a time once frames are quick again
function dynResStep() {
  const t = pt(); if (dynRes.last) dynRes.wall += Math.min(250, t - dynRes.last); dynRes.last = t;
  if (++dynRes.n < 16) return;
  const fr = dynRes.wall / 15, busy = dynRes.busy / 15, all = dynRes.drawn >= 15; dynRes.n = 1; dynRes.wall = 0; dynRes.busy = 0; dynRes.drawn = 0;
  if (!all) return;   // (some frames not the track's: paused, the garage)
  if (resPick !== 'auto' || document.hidden || fr > 200) return;
  let s = dynRes.scale;
  if (fr > 17.5 && fr - busy > 4) s = Math.max(0.7, s - 0.05);          // (waiting on the chip: fewer pixels helps)
  else if (fr < 14.5 || (fr - busy < 2 && s < 1)) s = Math.min(1, s + 0.05);   // (quick again, or the chip's not the hold-up)
  if (Math.abs(s - dynRes.scale) > 1e-3) { dynRes.scale = s; renderer.setPixelRatio(QUALITY.pixelRatio * s); renderer.setSize(window.innerWidth, window.innerHeight); }
}
renderer.setAnimationLoop(() => {
  { const t = pt(); if (perf.last) perf.wall = (perf.wall || 0) + Math.min(250, t - perf.last); perf.last = t; }
  dynResStep();
  perf.t0 = pt();
  if (!effectsLayered) layerEffects();
  const dt = Math.min(clock.getDelta(), 0.05) * (sandbox ? Math.max(1e-4, sandbox.timeScale) : 1);   // avoid huge jumps after a pause (and the sandbox's slow motion)
  // (THE LOADING SCREEN: lifted once a few frames are drawn and the car's body has arrived, or after 15 s at most)
  { const L = (window.__ld ??= { n: 0, t: performance.now(), el: document.getElementById('loading') }); if (L.el) { L.n++;
      const body = carModel.car.userData.bodyLoading, ready = !body || carModel.car.userData.bodyShown2 || carModel.car.userData.bodyShown;
      window.__ldStage?.(Math.min(0.99, 0.8 + 0.02 * L.n - (ready ? 0 : 0.08)), ready ? 'Getting ready…' : 'Loading the car…');
      if ((L.n > 8 && ready) || performance.now() - L.t > 15000) window.__ldStage?.(1);
      if ((L.n > 8 && ready) || performance.now() - L.t > 15000) { const el = L.el; L.el = null; el.style.opacity = '0'; setTimeout(() => el.remove(), 600); } } }
  fixedDt = dt;
  // paused (a menu open on a phone): nothing moves; the last picture stays
  if (gamePaused) { pausedMenus(); if (pauseDraw) { pauseDraw = false; renderer.render(scene, camera); } return; }
  // in the garage: the track waits, the studio is drawn instead
  if (garage.isOpen) { garage.frame(dt); return; }
  if (garageOnStart && ++garageOnStart > 3) { garageOnStart = 0; openGarage({ rev: true }); }

  if (wasTapped('camera')) switchCamera();
  if (wasTapped('reset')) {
    repairAll();
    raceControl?.allHome?.();       // (no crane coming for a car that's been put right)
    placeAtStart();
    pits?.reset();
    if (heavyMode) heavyPhys.place(physics.x, physics.z, physics.heading);   // (the heavy goes back too)
  }
  if (backToTrack) { backToTrack = false; returnToTrack(); }

  if (wasTapped('reverse')) physics.toggleReverse();
  if (wasTapped('ignition')) physics.restartEngine();
  // THE KEY (K, or the key button on a phone): his hand to it and a turn; the engine off, or started
  if ((wasTapped('key') || keyTapped) && !heavyMode && !driverOut && !sbDriverOut && !driverDead) { if (physics.ignition()) f1Cockpit?.press?.('key'); }
  keyTapped = false;
  // GETTING OUT (Z, or the Exit button): once the sandbox has been opened, stopped, he gets out and you're him
  updateExit();
  if ((wasTapped('use') || exitTapped) && exitOk) { exitTapped = false; openSandbox(true); if (!sandbox.driver?.root?.parent) sandbox.toggleDriver(); }
  exitTapped = false;
  updateStallButton();
  applyDamageSetting();   // (every frame, so computer cars that join later get it too)
  if (wasTapped('shiftUp')) physics.shiftUp();
  if (wasTapped('shiftDown')) physics.shiftDown();
  if (wasTapped('mute')) engineSound.setMuted(!engineSound.muted);
  const lightsHere = HAS_LIGHTS || heavyMode, hornHere = HAS_HORN || heavyMode;
  if (wasTapped('lights') && lightsHere) { lightsSetting = (lightsSetting + 1) % 4; workSwitch('stalk'); }
  if (!lightsHere) lightsSetting = 0;
  if (wasTapped('popups') && carModel.car.userData.f1?.popups) { popsRaised = !popsRaised; workSwitch('pop'); }
  touchUI?.setFeatures?.({ lights: lightsHere, horn: hornHere, pops: !!carModel.car.userData.f1?.popups, popsUp: popsRaised });
  if (wasTapped('racingLine') && racing) {
    racingLineOn = !racingLineOn;
    racing.setVisible(racingLineOn);
    try { localStorage.setItem('tracktester-racingline', racingLineOn ? 'on' : 'off'); } catch (e) { /* storage blocked */ }
  }
  if (racing) {
    // the plan's grip: the tyres fitted, less in the wet
    const gripNow = 1.3 * TYRES[physics.tyreCompound].grip * (1 - 0.3 * rain.wetness);
    racing.update(dt, physics.x, physics.z, physics.heading, Math.hypot(physics.vx, physics.vy), gripNow, rain.intensity);
    lapTimer.update(dt, physics.x, physics.z);
    trackMap.update(physics.x, physics.z, physics.heading,
      (aiField?.cars || []).filter((c) => !c.parked).map((c) => ({ x: c.physics.x, z: c.physics.z, colour: c.driver.colour })));
  }
  // Auto: on when it gets dark or rains properly (off again a little later,
  // so they don't flicker at the changeover)
  if (lightsSetting === 1) {
    const dark = sky.daylight < (autoLightsOn ? 0.42 : 0.35);
    const wet = rain.intensity > (autoLightsOn ? 0.35 : 0.45);
    autoLightsOn = dark || wet;
  }
  const wantLights = [0, autoLightsOn ? 1 : 0, 1, 2][lightsSetting];
  if (wantLights !== lightsMode) setLights(wantLights);
  if (wasTapped('transmission') && !heavyMode) {   // (in the heavy, T fires the machine gun)
    const next = TRANSMISSIONS[(TRANSMISSIONS.indexOf(physics.transmission) + 1) % TRANSMISSIONS.length];
    physics.setTransmission(next);
  }

  const input = readControls();
  // (on the race grid: held on the brakes until the lights go out. Hold
  // the clutch (X) and you can rev it up ready; touch the throttle without
  // it and the brakes let go: that's a jump start)
  if (aiField?.holdPlayer && !(input.throttle > 0.05 && !input.clutch)) input.brake = 1;
  if (driverOut || driverDead || washerParty || sbDriverOut) { input.throttle = 0; input.brake = 1; input.steer = 0; if (sbDriverOut) input.handbrake = true; }     // (nobody in it: in gear and still, it stays where it is)     // (nobody in it, or nobody alive, or he's out with his trophy)
  craneInput(input);
  if (sandbox?.me) { input.throttle = 0; input.brake = 1; input.steer = 0; }   // (you're someone in the sandbox: the car waits)
  if (cameraMode === 'spectator' && !crane) { input.throttle = 0; input.brake = 1; input.steer = 0; }     // (flying about: the car waits)
  if (WASHER) { physics.damageOff = true; if (!physics.spec.washer) physics.spec = washerTuned(physics.spec); }      // (the washing machine can't be hurt, and grips like nothing else)
  // the pit lane: the limiter, the team guiding you in, the car held on its marks
  // (during the parc ferme show the pit crew leave the car alone: no stop, no service, not wheeled into the garage)
  const pitHold = pits && !heavyMode && !crane ? pits.control(input, dt) : false;
  // Fast cars move in smaller steps, so they can't skip through a thin
  // barrier between one frame and the next
  const stepSpeed = Math.hypot(physics.vx, physics.vy);
  const steps = Math.min(6, Math.max(1, Math.ceil(stepSpeed * dt / 0.3)));
  for (let k = 0; k < (pitHold ? 0 : steps); k++) {
    if (heavyMode) {
      // the heavy drives itself (in the pack); the rest of the game reads it
      // through the car's physics, and walls push it through that too
      heavyPhys.update(dt / steps, input, (x, z) => physics.surfaceGrip(x, z));
      Object.assign(physics, { x: heavyPhys.x, z: heavyPhys.z, heading: heavyPhys.heading, vx: heavyPhys.vx, vy: heavyPhys.vy, yawRate: heavyPhys.yawRate, rpm: heavyPhys.rpm, engineLoad: input.throttle });
      collide(clock.elapsedTime); worldEdge?.();
      Object.assign(heavyPhys, { x: physics.x, z: physics.z, vx: physics.vx, vy: physics.vy, yawRate: physics.yawRate });
    } else {
      const sp0 = WASHER ? Math.hypot(physics.vx, physics.vy) : 0;
      { const t = pt(); physics.update(input, dt / steps); perf.acc.phys += pt() - t; }
      // (the washing machine never lets go: whatever it's doing, it goes
      // where it's pointing, its speed carried round with it)
      if (WASHER && !physics.air) {
        let sp = Math.hypot(physics.vx, physics.vy);
        if (sp > 1) {
          const S = physics.spec, L = S.cgToFront + S.cgToRear;
          const fwd = Math.sign(physics.vx || 1);
          // (and the wheels scrubbing sideways don't slow it: only the brakes,
          // or lifting off, do)
          if ((input.brake || 0) < 0.05) sp = Math.max(sp, sp0 - 4 * dt / steps);
          // (turning exactly as the wheels point, like a car on rails, and the
          // rear wheels never step out)
          // (but never more than about 6 g of cornering, or it'd turn on the spot at 300)
          const want = fwd * sp * Math.tan(physics.steer) / L, most = 60 / sp;
          physics.yawRate = Math.max(-most, Math.min(most, want));
          physics.vy = physics.yawRate * S.cgToRear;
          physics.vx = fwd * Math.sqrt(Math.max(0, sp * sp - physics.vy * physics.vy));
        }
      }
      collide(clock.elapsedTime); worldEdge?.();
    }
  }
  { const t = pt(); aiField?.update(dt, { player: physics, camera, playerMass: heavyMode ? 8720 : physics.spec.mass, wetness: rain.wetness }); perf.acc.ai += pt() - t; }
  updateTrackside(dt);
  if (!crane) pits?.update(dt, camera);
  engineSound.setHorn(input.horn && (HAS_HORN || heavyMode));
  // Brake lights: bright while braking, dim red with the lights on
  carModel.tailLens.emissiveIntensity = (input.brake > 0.05 ? 2.2 : lightsMode ? 0.6 : 0) * (tailLamps === 2 ? 0 : tailLamps === 1 ? (Math.random() < 0.08 ? 0.1 : 0.55 + Math.random() * 0.45) : 1);   // (cracked in a hit from behind: flickering; smashed: dark)
  { const b = carModel.car.userData.f1;   // (the parking lamps lit with the lights; the reverse lamps in reverse)
    if (b?.parkMat) b.parkMat.emissiveIntensity = lightsMode ? 0.9 : 0;
    if (b?.rainMat2) b.rainMat2.emissiveIntensity = carModel.tailLens.emissiveIntensity;
    if (b?.revMat) b.revMat.emissiveIntensity = physics.gear === -1 ? 1.6 : 0;
    if (b?.cup || b?.hair) { const d = dtCup(); if (b.cup) updateCup(b.cup, d); if (b.hair && d > 0) b.hair.update(d, _cupAx, _cupAy); } }

  // Gear change sounds
  while (physics.events.length) {
    const e = physics.events.shift();
    if (e.type === 'pop') engineSound.playPop?.(e.size);
    if (e.type === 'shift') {
      engineSound.playShift(physics.transmission === 'cvt' ? 'cvt' : e.style);
      engineSound.v10Shift?.(e.direction);
      cockpit.onShift(physics.transmission, e.direction);
      if (!driverOut) f1Cockpit?.onShift(e.direction);
    }
    if (e.type === 'grind') engineSound.playGrind();
    if (e.type === 'blown') {
      engineSound.playClunk();
      debrisPending = true;
    }
    if (e.type === 'engineOut') knockEngineOut();
    if (e.type === 'exploded') explodeCar();
    if (e.type === 'stall') showToast('STALLED');
    if (e.type === 'crank') { if (IS_ROAD) engineSound.playStart?.(0.2, physics.spec.crankTime ?? 0.7); else engineSound.playCrank?.(); }
    if (e.type === 'sumpCracked') showToast('SUMP CRACKED: LEAKING OIL');
    if (e.type === 'blowout') {
      engineSound.playBlowout();
      blowoutPending.push(e.wheel);
    }
    if (e.type === 'wheelDamage' && e.rimDent > 0.3 && e.was <= 0.3) showToast(['FRONT LEFT', 'FRONT RIGHT', 'REAR LEFT', 'REAR RIGHT'][e.wheel] + ' WHEEL BENT');
    if (e.type === 'wheelOff') wheelOffPending.push({ i: e.wheel, torn: !!e.torn });
    if (e.type === 'wingOff') snapWing(e.part);
    // a knock on the side can take a mirror off (the TT-88's)
    if (e.type === 'crash' && IS_F1 && !physics.damageOff && (e.zone === 'left' || e.zone === 'right') && e.speed > 4 && Math.random() < Math.min(0.8, (e.speed - 3) * 0.12)) snapMirror(e.zone === 'left' ? 'l' : 'r');
    if (e.type === 'coolantBurst') coolantBurst = Math.max(coolantBurst, 0.7 * e.strength);
    // landing hard on the bodywork (a rollover, a bad landing): a dent where it struck
    if (e.type === 'bodyHit' && e.speed > 4.5) {
      const [lx, ly, lz] = e.local;
      const depth = Math.min(0.2, (e.speed - 4) * 0.02), radius = 0.22 + Math.min(0.2, e.speed * 0.01);
      dents.push({ x: lx, y: Math.min(ly, 0.8), z: lz, dx: -Math.sign(lx) * 0.4, dy: ly > 0.6 ? -0.9 : 0, dz: -Math.sign(lz) * 0.4 * (Math.abs(lz) > 1 ? 1 : 0), depth, r: radius, seed: Math.random() * 100 });
      if (dents.length > 40) dents.shift();
      reshapeBody();
    }
  }

  // Move the car model to where the physics says it is
  // Lean the body onto any corner whose tyre is going down. The body is
  // rigid, so dropping one corner lifts the diagonally opposite wheel a little.
  fitBodyToTyres(dt);
  // ...and tilt it with the slope it's on (uphill: nose up; across a
  // slope: leaning with it). Eased a touch, as the ground is made of small
  // flat triangles.
  const GRD = physics.ground;
  const ease = 1 - Math.exp(-dt / 0.06);
  slopeView.pitch += (-Math.atan(GRD.slopeF) - slopeView.pitch) * ease;
  slopeView.roll += (Math.atan(GRD.slopeL) - slopeView.roll) * ease;
  if (heavyMode) {
    // the heavy sits on the ground, tilted with it (the hidden car follows, for the effects)
    carModel.car.position.set(heavyPhys.x, heavyPhys.y, heavyPhys.z);
    carModel.car.rotation.set(heavyPhys.pitch + heavyPhys.rock.pitch, heavyPhys.heading, heavyPhys.roll + heavyPhys.rock.roll, 'YXZ');
  } else if (physics.air) {
    // flying, tipping or upside down: drawn exactly as the free 3D body is
    const P = physics.pose;
    carModel.car.position.set(P.x, P.y, P.z);
    carModel.car.quaternion.set(P.q[0], P.q[1], P.q[2], P.q[3]);
    slopeView.pitch = -Math.atan(GRD.slopeF); slopeView.roll = Math.atan(GRD.slopeL);
  } else {
    // (an oval, bent rim: that corner lifts twice every turn of the wheel, the whole car bouncing with it)
    let rimHop = 0; for (let q = 0; q < 4; q++) { const dn = physics.tyres[q]?.rimDent || 0; if (dn > 0.05) { rimPhase[q] += (Math.hypot(physics.vx, physics.vy) / (physics.spec.wheelRadius || 0.3)) * fixedDt;
      rimHop += dn * 0.022 * (1 - Math.cos(2 * rimPhase[q])) / 2; } }
    carModel.car.position.set(physics.x, GRD.y + bodyLean.heave + rimHop, physics.z);
    carModel.car.rotation.set(bodyLean.pitch + slopeView.pitch, physics.heading, bodyLean.roll + slopeView.roll, 'YXZ');
    // up on the pit crew's jacks
    if (pits && (pits.lift.f > 0.001 || pits.lift.r > 0.001)) {
      carModel.car.position.y += (pits.lift.f + pits.lift.r) / 2;
      carModel.car.rotation.x -= (pits.lift.f - pits.lift.r) / (FRONT_AXLE - REAR_AXLE);
    }
  }
  if (raceControl?.playerLift) carModel.car.position.y += raceControl.playerLift;   // (up on the recovery crane's hook, or on the flatbed)
  updateWheels(physics.steer, physics.wheelSpin);
  if (IS_F1) {
    // the TT-88: the driver's helmet hidden in his own view; exhausts glowing with the revs and boost
    const F = carModel.car.userData.f1;
    for (const m of F.helmet) m.visible = cameraMode !== 'cockpit' && !driverOut && !sbDriverOut && !WASHER;
    // (a woman driving: her helmet about 7% smaller, shrunk about its own bottom so it sits down on her collar)
    if (F.helmet?.length) { const H = F.helmSize ??= (() => { const b = new THREE.Box3(), t = new THREE.Box3();
        for (const m of F.helmet) { m.updateMatrix(); if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); b.union(t.copy(m.geometry.boundingBox).applyMatrix4(m.matrix)); }
        return { piv: new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2), p0: F.helmet.map((m) => m.position.clone()), s0: F.helmet.map((m) => m.scale.clone()), at: F.helmet.map(() => new THREE.Vector3()) }; })();
      const hk = currentDriverSex() === 'f' ? 0.93 : 1;
      F.helmet.forEach((m, k) => { H.at[k].copy(H.p0[k]).sub(H.piv).multiplyScalar(hk).add(H.piv); m.scale.copy(H.s0[k]).multiplyScalar(hk); m.position.copy(H.at[k]); }); }     // (and not there at all once he's out)
    // (WHIPLASH: his head on his neck, a weight on a spring: thrown forward under braking and in a crash, back under
    // acceleration, over to the outside in a corner, and swinging back; tipped about the base of his neck)
    if (IS_ROAD && f1Cockpit && F.helmet?.length && !driverOut) { const W = (F.whip ??= { vx: physics.vx, ax: 0, p: 0, pv: 0, r: 0, rv: 0, base: F.helmet.map((h) => h.position.clone()) });
      const ax = (physics.vx - W.vx) / Math.max(dt, 1e-3); W.vx = physics.vx; W.ax += (Math.max(-60, Math.min(60, ax)) - W.ax) * Math.min(1, dt * 20);
      const ay = (physics.yawRate || 0) * physics.vx, K = 90, C = 9;
      W.pv += (-K * W.p - C * W.pv - W.ax * 0.9) * dt; W.p += W.pv * dt; W.p = Math.max(-0.35, Math.min(0.5, W.p));
      W.rv += (-K * W.r - C * W.rv + ay * 0.5) * dt; W.r += W.rv * dt; W.r = Math.max(-0.3, Math.min(0.3, W.r));
      if (driverDead) W.p = W.r = 0;
      // (his whole upper body goes with it, turned about his hips, a part of the swing; his head on his neck the rest)
      W.body = { p: Math.max(-0.12, Math.min(0.15, W.p * 0.45)), r: Math.max(-0.1, Math.min(0.1, W.r * 0.45)) };
      const g = f1Cockpit.group.position, N = _whipN.set(g.x, g.y + 0.6, g.z + 0.05), Hc = _whipH.copy(f1Cockpit.hip).add(g);
      _whipQb.setFromEuler(_whipE.set(W.body.p, 0, W.body.r)); N.sub(Hc).applyQuaternion(_whipQb).add(Hc);
      _whipQ.setFromEuler(_whipE.set(W.p - W.body.p, 0, W.r - W.body.r)).premultiply(_whipQb);
      const N0 = _whipN0.set(g.x, g.y + 0.6, g.z + 0.05);
      // (ON HIS NECK: the helmet's own neck point put on his body's real neck, wherever the seat puts him, so it
      // never floats behind him into the headrest; the shell's middle 11 cm over the neck and 6.5 cm forward)
      // (sat up straight: the helmet a neck's length straight up from his neck, along the line of his back, not hunched
      // forward; and the cockpit view from its eyes)
      if (f1Cockpit.neckAt?.(_whipNk)) { const h0 = F.helmet[0], bb = h0.geometry.boundingBox || (h0.geometry.computeBoundingBox(), h0.geometry.boundingBox);
        const c0 = bb.getCenter(_whipC).multiply(h0.scale).add(F.helmSize?.at[0] || W.base[0]), up = f1Cockpit.trunkUp?.(_whipU) || _whipU.set(0, 1, 0);
        _whipD.copy(_whipNk).addScaledVector(up, 0.12); _whipD.z += 0.012;
        (F.eyeAt ??= new THREE.Vector3()).copy(_whipD).add(_whipU.set(0, -0.015, 0.075)); (F.neckP ??= new THREE.Vector3()).copy(_whipNk);
        N.copy(_whipD).sub(c0).add(N0); }
      F.helmet.forEach((h, k) => { h.quaternion.copy(_whipQ); h.position.copy(F.helmSize?.at[k] || W.base[k]).sub(N0).applyQuaternion(_whipQ).add(N); }); }
    // (the camera pod the T-cam looks out of: not in its own picture)
    F.tcamPod ??= carModel.car.getObjectByName('tcamPod') || false;
    if (F.tcamPod) F.tcamPod.visible = cameraMode !== 'tcam';
    if (washerBody) {
      // (the machine is all there is to see: anything of the car a repair put back stays hidden under it)
      for (const c of carModel.car.children) if (c !== washerBody.group) c.visible = false;
      // the drum turns as you go
      washerBody.drum.rotation.z -= physics.vx * dt * 0.6;
    }
    F.exhaustMat.emissiveIntensity = Math.max(0, physics.rpm / physics.spec.redline - 0.55) * 3 * (0.5 + (physics.boost || 0));
    updateDas(dt, input);
    { const hb = carModel.car.userData.f1?.handbrake, p = f1Cockpit?.handbrakePull?.(); if (hb) { if (p != null) hb.rotation.x = -0.55 * p; else hb.rotation.x += ((input.handbrake ? -0.55 : 0) - hb.rotation.x) * Math.min(1, dt * 12); } }   // (its handbrake pulled up while held)
    { const bt = carModel.car.userData.f1?.boot;   // (the lever's boot bent with it: each point turned with the lever as far as it is up the boot)
      if (bt?.mesh && f1Cockpit.lever) { const q = f1Cockpit.lever.quaternion, key = q.x * 1e4 + q.z * 1e2;
        if (key !== bt.key) { bt.key = key; const P = bt.mesh.geometry.attributes.position, o = bt.orig, pv = bt.pivot, h = bt.top - pv.y, v = new THREE.Vector3(), w = new THREE.Vector3();
          for (let i = 0; i < P.count; i++) { v.set(o[i * 3] - pv.x, o[i * 3 + 1] - pv.y, o[i * 3 + 2] - pv.z); const k = Math.max(0, Math.min(1, v.y / h)); w.copy(v).applyQuaternion(q); v.lerp(w, k); P.setXYZ(i, v.x + pv.x, v.y + pv.y, v.z + pv.z); }
          P.needsUpdate = true; bt.mesh.geometry.computeVertexNormals(); } } }
    { const sw = carModel.car.userData.f1?.steerWheel;   // (a road car's own wheel: about a turn and a half each way at full lock, eased so it turns smoothly)
      if (sw) { sw.a = (sw.a || 0) + ((physics.steer / physics.spec.maxSteer) * Math.PI * 1.2 - (sw.a || 0)) * Math.min(1, dt * 10); sw.g.quaternion.setFromAxisAngle(sw.axis, -sw.a); } }
    f1Cockpit.update(dt, {
      das: dasT,
      steer: physics.steer, maxSteer: physics.spec.maxSteer, speed: physics.vx, slip: physics.vy,
      bump: Math.abs(physics.ground.rate || 0) * 0.02 + Math.abs(bodyLean.heave) * 2,
      gear: physics.gearLabel, rpm: physics.rpm, redline: physics.spec.redline, kmh: physics.speedKmh, limp: driverDead, away: !!driverOut, whip: carModel.car.userData.f1?.whip?.body || null,
      throttle: input.throttle || 0, brake: input.brake || 0, clutch: input.clutch ? 1 : 0,
      wear: physics.tyres.map((t) => t.wear || 0), handbrake: !!input.handbrake, horn: !!input.horn && HAS_HORN,
    });
    scrapeFloor(dt);
    // crushed wings sag and twist before they snap
    // HANGING BY ONE JOINT: past half crushed, one of a wing's fixings lets go and it hangs off
    // the other, swinging with the car's bumps and dragging along the road where it reaches it
    // (sparks from where it scrapes); fully gone, it snaps off and flies (snapWing)
    if (F.wings) for (const [k, g] of Object.entries(F.wings)) {
      if (g.parent !== carModel.car) continue;
      const d = physics.wingDamage?.[k] || 0;
      if (d < 0.5) {
        g.position.set(0, -0.035 * d, 0);
        g.rotation.set(0, 0, (k === 'fl' ? -1 : k === 'fr' ? 1 : 0) * 0.08 * d);
        if (g.userData.hang) g.userData.hang.loose = false;
        continue;
      }
      updateHanging(k, g, dt);
    }
  }
  updateFlyingParts(dt);
  // The heavy: sits where the car is, each track running at the
  // speed of its own side
  if (heavyMode) {
    heavy.group.position.copy(carModel.car.position);
    heavy.group.quaternion.copy(carModel.car.quaternion);
    heavy.update(dt, physics.vx - physics.yawRate * 0.88, physics.vx + physics.yawRate * 0.88);
    heavy.setLights(lightsMode > 0);
    // the turret turns to face the mouse pointer
    // (the driver doesn't aim the gun; inside the turret the gunner turns it
    // with his handles: the further the mouse is from the middle of the
    // screen, the faster it turns that way)
    if (cameraMode === 'turret') {
      const dead = (v) => (Math.abs(v) < 0.05 ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - 0.05) / 0.55));
      crewHandles.traverse = mouseAim.moved && !isMobile ? dead(mouseAim.x) : 0;
      crewHandles.elevate = mouseAim.moved && !isMobile ? dead(mouseAim.y) : 0;
      if (isMobile && touchAim) heavy.aimAt(touchAim, dt);       // (phones: on the spot you tapped)
      else heavy.turnBy(-crewHandles.traverse * 0.7 * dt, crewHandles.elevate * 0.4 * dt);
    } else if (isMobile && touchAim && cameraMode !== 'cockpit') heavy.aimAt(touchAim, dt);
    else if (mouseAim.moved && !isMobile && cameraMode !== 'cockpit') heavy.aimAt(aimPoint(), dt);
    // black smoke when the throttle runs ahead of the turbo
    const thr = input.throttle || 0;
    dieselBoost += (thr * Math.min(1, heavyPhys.rpm / 2700) - dieselBoost) * Math.min(1, dt / (thr > dieselBoost ? 0.7 : 0.35));
    const sooty = 0.12 + 0.25 * thr + 1.4 * Math.max(0, thr - dieselBoost);
    dieselSmoke.emitFrom('exhaust', heavy.exhaust.getWorldPosition(exhaustWorld), Math.min(1, sooty), carVelocity, dt);
  }
  cockpit.update(dt, {
    steer: driverDead ? 0 : physics.steer, kick: driverDead ? 0 : physics.steerKick || 0, gear: physics.gear, transmission: physics.transmission,
    handbrake: !!input.handbrake, rpm: physics.rpm, redline: CATERHAM.redline,
    speedKmh: physics.speedKmh, lean: physics.yawRate * physics.vx,
    throttle: input.throttle, brake: input.brake, clutch: physics.clutchPedal, horn: !!input.horn,
  });
  if (driverDead && cockpit.head) { cockpit.head.rotation.x = 0.55; cockpit.head.rotation.z = 0.25; }   // (slumped, head down)
  cockpit.drawScreen(dt, {
    speedKmh: physics.speedKmh, rpm: physics.rpm, redline: heavyMode ? 2700 : physics.spec.redline, gearLabel: heavyMode ? heavyPhys.gearLabel : physics.gearLabel,
    limiter: physics.limiter, fuel: physics.fuelLevel, oil: physics.oilLevel, tyres: physics.tyres,
    health: physics.engineHealth, tyreWindow: physics.tempWindow,
    coolant: physics.coolantTemp, fire: physics.burning,
    hud: hud.parts,                 // the on-screen dashboard, copied onto the car's dash screen
  });
  updateSmoke(dt);
  releaseWheels();
  for (const w of looseWheels) w.update(dt);

  // Rain: follows the weather setting; wets and dries the track, fills
  // puddles, washes oil and rubber away, and brings lightning in a storm
  rain.setLevel(sky.rainLevel);
  updateWind(clock.elapsedTime);
  // (Sepang: tufts and stones grow wherever the camera is looking)
  if (SEPANG) {
    camera.getWorldDirection(viewDir);
    camera.getWorldPosition(viewAt);
    focusAt(viewAt);
    const halfView = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect);
    { const t = pt(); grass.update(viewAt.x, viewAt.z, viewDir.x, viewDir.z, halfView, viewAt.y);
    tallGrass?.update(viewAt.x, viewAt.z, viewDir.x, viewDir.z, halfView, viewAt.y); ferns?.update(viewAt.x, viewAt.z, viewDir.x, viewDir.z, halfView, viewAt.y);
    stones.update(viewAt.x, viewAt.z, viewDir.x, viewDir.z, halfView); perf.acc.grass += pt() - t; }
  }
  // (the detail bubble: tyre walls and TecPro drawn simpler further from the camera, not at all out of view)
  { camera.getWorldDirection(viewDir); camera.getWorldPosition(viewAt);
    updateWake(viewAt); focusAt(viewAt);
    setGroundHint(physics.air ? physics.pose.y : physics.ground.y);     // (which level things land on: the car's, on the bridge or under it)
    if ((cullTick -= 1) <= 0) { cullTick = 6; cullScenery(camera.position); }
    if ((smokeTick -= dt) <= 0) { smokeTick = 0.5; breatheSmoke(0.5); }
    if ((peopleTick -= dt) <= 0) { peopleTick = 0.25; cullPeople(); }   // (far scenery hidden, shadows only near: a few times a second)
    sandbox?.update(dt);
    const t = pt(); updateLods(viewAt, viewDir, Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect), dt); perf.acc.grass += pt() - t; }
  rain.update(dt, camera, carVelocity, sky.daylight);
  physics.trackWetness = rain.wetness;
  rain.wetLook(ground.material, GROUND_DRY);
  oil.weather(dt, rain.intensity);
  coolant.weather(dt, rain.intensity);
  skids.weather(dt, rain.intensity);
  trackMarks.tarmac.weather(dt, rain.intensity);
  if (rain.flash > 0) sky.flash = Math.max(sky.flash ?? 0, rain.flash);
  if (rain.thunderNow) engineSound.playThunder?.(rain.thunderNow.strength);

  // The sky follows the car; the sun's shadow area sits ahead of it
  carSpot.set(physics.x, vehicleGroundY(), physics.z);
  sky.update(dt, carSpot, camera);
  placeShadows();
  // Eyes adjust to the dark: a little brighter overall at night
  renderer.toneMappingExposure = 1 + 0.55 * (1 - sky.daylight);

  updateCamera(dt);
  engineSound.update(physics, carPos, camera.position);   // (and where you're hearing it from: the camera)
  engineSound.setHiss(physics.tyreHiss);
  const carSpeed = Math.hypot(physics.vx, physics.vy);
  // A blown tyre grinds, more as it shreds down towards the rim
  const grinding = physics.tyres.reduce((m, t) => Math.max(m, t.blown && !t.rim ? 0.4 + 0.6 * t.shred : 0), 0);
  engineSound.setTyreFlap(grinding, carSpeed);
  // How hard the bare rims are sliding (front rims slide with the fronts, rear with the rears)
  let rimSlide = 0;
  physics.tyres.forEach((t, i) => {
    if (t.rim) rimSlide = Math.max(rimSlide, i < 2 ? Math.min(1, physics.tyreSlip.front * 2.5) : physics.tyreSlip.rear);
  });
  engineSound.setRimScrape(physics.rimsDown, carSpeed, rimSlide);
  // (the bodywork scraping along the ground after a rollover sounds like a dragging frame)
  engineSound.setFrameScrape?.(Math.max(physics.framesDown || 0, physics.air ? Math.min(2, physics.fb.scrape / 3) : 0), carSpeed);
  // ...and throws sparks off the tarmac
  if (physics.air && physics.fb.scrape > 1.5 && physics.fb.scrapeAt && surfaceAt(physics.fb.scrapeAt[0], physics.fb.scrapeAt[2]) !== 'grass') {
    bodySparks += Math.min(60, physics.fb.scrape * 6) * dt;
    const at = { x: physics.fb.scrapeAt[0], y: physics.fb.scrapeAt[1] + 0.05, z: physics.fb.scrapeAt[2] };
    while (bodySparks >= 1) { debris.spawnRimSpark(at, carVelocity, physics.heading, at.y - 0.05, true); bodySparks -= 1; }
    debris.sparks.geometry.attributes.aSize.needsUpdate = true;
  }
  engineSound.setRain?.(rain.intensity, rain.wetness, carSpeed, puddleUnder);
  engineSound.setMud?.(mudUnder, carSpeed);

  hud.setRevScale?.(heavyMode ? 2700 : physics.spec.redline);   // (the heavy's diesel is governed at 2,700)
  hud.setTyreWear?.(true, heavyMode);                       // (a heavy: the box still there, but no tyres in it)
  hud.update(lastHudArgs = {
    sky: { clock: sky.clock, hours: sky.hours, speed: sky.speed, locked: sky.locked,
           weather: sky.weather, changing: sky.changing, now: sky.weatherNow },
    lights: lightsMode,
    lightsAuto: lightsSetting === 1,
    warnings: {
      absOff: physics.assistLevel('abs') === 0,
      absWorking: physics.absActive,
      tcsOff: physics.assistLevel('tcs') === 0,
      tcsWorking: physics.tractionControl,
      skid: carSpeed > 5 && (Math.abs(Math.atan2(physics.vy, Math.abs(physics.vx) + 0.1)) > 0.12
        || physics.tyreSlip.rear > 0.35 || physics.tyreSlip.front > 0.5),
      handbrake: !!input.handbrake,
      coolant: physics.coolantTemp,
      cold: !heavyMode && !physics.engineDead && physics.oilTemp < 70,
    },
    speedKmh: physics.speedKmh,
    rpm: physics.rpm,
    gearLabel: heavyMode ? heavyPhys.gearLabel : physics.gearLabel,
    limiter: physics.limiter,
    transmission: physics.transmission,
    engineHealth: physics.engineHealth,
    oilLevel: physics.oilLevel,
    fuelLevel: physics.fuelLevel,
    assists: physics.assists,
    clutchIn: physics.clutchIn,
    tyres: physics.tyres,
    tyreCompound: physics.tyreCompound,
    tyreWindow: physics.tempWindow,
    time: clock.elapsedTime,
  });
  touchUI?.update({ transmission: physics.transmission, gearLabel: physics.gearLabel, muted: engineSound.muted, lights: lightsSetting, racingLine: racing ? racingLineOn : null, camera: CAMERA_NAMES[cameraMode] || cameraMode });

  if (cameraMode === 'cockpit' && !heavyMode && !IS_F1) { grassCull(false); cockpit.renderMirrors(renderer, scene); grassCull(true); }
  if (cameraMode === 'cockpit' && heavyMode) renderPeriscope();
  // (your car, for people walking to step round: not while the crew are at it in a stop)
  { const P = heavyMode && heavyPhys ? heavyPhys : physics, busy = pits && pits.phase !== 'off';
    PersonFigure.obstacle = busy ? null : { x: P.x, z: P.z, h: P.heading, L: heavyMode ? 3.5 : IS_F1 ? 2.5 : 1.8, W: heavyMode ? 1.7 : 0.95 };
    // (and where it is and how fast it's going, for everyone watching it go by, and starting as it flashes past)
    const sn = Math.sin(P.heading), cs = Math.cos(P.heading);
    PersonFigure.car = { x: P.x, z: P.z, vx: sn * P.vx + cs * (P.vy || 0), vz: cs * P.vx - sn * (P.vy || 0) }; }
  runOver(dt);
  debrisHits();
  updateBleeding(dt);
  updateGun(dt);
  updateDriverSeat(input);
  placeGunRing();
  // the gun's blast shakes the camera
  if (shake > 0.005) camera.position.add(fxP.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake));
  { const me = [driverOut?.person, sandbox?.me].filter(Boolean); for (const p of PersonFigure.all) p.isPlayer = me.includes(p); }   // (you: always in full, helmet and all)
  updateHumans(camera, PersonFigure, GFX_LOW ? 0.7 : 1); hideOldFigure(); bigSurfacesNoShadow(dt);
  peopleTread();   // (their footsteps pressing the grass flat)   // (everyone's body follows their joints; near ones in full, far ones simpler)
  // SHADOWS EVERY FRAME, always: the player's car and driver never lag their own shadow (they were drawn every
  // other frame when the game was struggling)
  renderer.shadowMap.autoUpdate = true; bakeShadows(dt);   // (the still world's shadows now and then; the car's every frame)
  carBatch.update(sandbox?.open && sandbox.noBatch ? null : carModel.car);   // (THE CAR IN FEWER PIECES: see carbatch.js)
  { const t = pt(); perf.acc.js += t - perf.t0; if (ultraFx) ultraFx.render(); else renderer.render(scene, camera); const e = pt(); perf.acc.draw += e - t; perf.n++; bakeDone(); loadShot(); dynRes.busy += e - perf.t0; dynRes.drawn++; }
  if (shake > 0.005) camera.position.sub(fxP);
  godRays.render(sky.rays);
  renderSightInset();
});

// THE DRIVER'S HELMET: a full racing helmet (helmet.bin, from a Sketchfab Standard model: its scoop over
// the visor and its printed logo taken out), white, put where each car's round stand-in helmet was, the
// same size, facing forward; the stand-in's shell, visor and stripe meshes take its shell, visor and dark
// parts, so everything that moves or hides the helmet (his head turning, the cockpit view, getting out)
// works the same
// (loaded once, on first use: a function, so it's there however early the car's built)
function helmetLoad() { return (helmetLoad.p ??= typeof fetch !== 'undefined' ? fetch('helmet.bin').then((r) => r.arrayBuffer()).then((buf) => {
  const hl = new DataView(buf).getUint32(0, true), hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), base = 4 + hl, lo = hdr.lo, hi = hdr.hi;
  const helmetGeo = {};
  for (const p of hdr.parts) {
    const q = new Uint16Array(buf, base + p.v, p.nv * 3), pos = new Float32Array(p.nv * 3);
    for (let i = 0; i < p.nv * 3; i++) { const a = i % 3; pos[i] = lo[a] + q[i] / 65535 * (hi[a] - lo[a]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf.slice(base + p.f, base + p.f + p.nf * 12)), 1)); g.computeVertexNormals();
    helmetGeo[p.k] = g;
  }
  return helmetGeo;
}).catch(() => null) : Promise.resolve(null)); }
function fitHelmet(H) {
  helmetLoad().then((G) => {
    if (!G || !H[0]?.geometry) return;
    H[0].geometry.computeBoundingBox(); const b = H[0].geometry.boundingBox, c = b.getCenter(new THREE.Vector3()), k = (b.max.x - b.min.x) / 0.35;   // (sized to him: about 23 cm across, not a bobblehead)
    const put = (m, g) => { if (!m || !g) return; m.geometry = g.clone().scale(k, k, k).translate(c.x, c.y - 0.022, c.z);   /* (smaller now: lowered so it still sits on his neck) */ m.visible = m.visible; };
    put(H[0], G.shell); if (H[0].material?.color) H[0].material.color.set(0xf4f4f0); if (H[0].material) H[0].material.side = THREE.DoubleSide;   // (seen from either side of each sheet: its faces weren't all turned outwards, so the dark insides showed through)
    for (const m of H) if (m) { m.receiveShadow = false; m.castShadow = false; }
    // (and not part of the bodywork a crash reshapes: the dent code kept the old round helmet's points and
    // wrote them into the new helmet's, spiking it into a black fuzzball)
    for (const m of H) if (m) { bodyOriginals.delete(m); const P = carModel.crush?.panels; if (P) { const i = P.indexOf(m); if (i >= 0) P.splice(i, 1); } }   // (its fine vents shading themselves made it look fuzzy)
    put(H[1], G.visor); if (H[1]) H[1].material = new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.05, metalness: 0.7, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    if (H[2]) { put(H[2], G.dark); H[2].material = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide }); }
    if (H[2]) H[2].onBeforeRender = function () { };   // (kept)
    helmetDetail = H[2] || null;
    if (typeof headG !== 'undefined') headG.pivot = null;   // (his neck found again on the new helmet)
  });
}

// HIS HAND TO THE SWITCHES (the TTJ-90): H the retractor button by the column (it sinks in and its light
// shows while the lids are up unlit), G a twist of the light stalk's end
function workSwitch(name) {
  f1Cockpit?.press?.(name);
  const b = carModel.car.userData.f1; if (!b) return;
  const t0 = performance.now();
  const anim = () => { const k = Math.min(1, (performance.now() - t0) / 750), on = k > 0.3 && k < 0.6;
    if (name === 'pop' && b.retract) { const R = b.retract; R.userData.z0 ??= R.position.z;
      if (R.userData.knob) R.rotation.z = (k > 0.4 ? (popsRaised ? -Math.PI / 2 : 0) : (popsRaised ? 0 : -Math.PI / 2));   // (a knob: twisted round to three o'clock to raise them, back to close)
      else { R.position.z = R.userData.z0 + (on ? 0.006 : 0); R.material.emissiveIntensity = popsRaised ? 1.2 : 0; } }   // (a button: pressed in where it sits)
    if (name === 'stalk' && b.stalk) { const tip = b.stalk.userData.tip; if (tip) tip.rotation.x = (k > 0.3 ? lightsSetting % 4 : (lightsSetting + 3) % 4) * 0.7;   // (its end twisted round a click at a time, its mark turning with it)
      b.stalk.rotation.y = (k > 0.3 && lightsSetting === 3 ? -0.18 : 0) + (on ? -0.05 : 0); }   // (main beam: the stalk pushed away)
    if (k < 1) requestAnimationFrame(anim); };
  if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(anim);
}

// RAIN ON THE GLASS (seen from the driver's seat): drops land on the windscreen (or, in an open car, his
// visor) faster the harder it rains and the faster he goes, as the car drives into the falling rain; small
// ones cling where they land, bigger ones (and any, once the airflow's strong enough) are blown up and out
// across the glass, streaking, at speed; slow, they run down. Drops that touch merge and grow. The WIPERS
// (cars with a windscreen) are automatic: off when it's dry, a sweep every few seconds in a drizzle, steady,
// then fast, as more water lands; each blade clears the glass it passes over
function glassState() { if (glassState.s !== undefined) return glassState.s; return (glassState.s = (() => {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:5;display:none';
  document.body.appendChild(cv);
  return { cv, g: cv.getContext('2d'), drops: [], spawn: 0, wipe: 0, wipeT: 99, wipeDir: 0, ang: 0, nextWipe: 0 };
})()); }
function screenRain(dt) {
  const glass = glassState(); if (!glass) return;
  if (carModel.car.userData.f1?.wipers) { if (glass.cv.style.display !== 'none') { glass.cv.style.display = 'none'; glass.drops.length = 0; } return; }   // (a windscreen: the drops are on it, in the world)
  const inCar = cameraMode === 'cockpit' && !driverOut && IS_F1 !== undefined, rainNow = rain.intensity || 0;
  const W = innerWidth, H = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (!inCar || (rainNow < 0.01 && !glass.drops.length)) { if (glass.cv.style.display !== 'none') { glass.cv.style.display = 'none'; glass.drops.length = 0; } return; }
  if (glass.cv.width !== Math.round(W * dpr) || glass.cv.height !== Math.round(H * dpr)) { glass.cv.width = Math.round(W * dpr); glass.cv.height = Math.round(H * dpr); }
  glass.cv.style.display = '';
  const g = glass.g; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const v = Math.hypot(physics.vx, physics.vy);   // (m/s)
  const screen = IS_ROAD || IS_P70 || IS_P91;     // (a windscreen, so wipers; else his visor)
  // landing: the rain falling on it, plus the rain he drives into (a lot more, the faster he goes)
  glass.spawn += rainNow * (14 + 2.2 * v) * dt * (W * H / 1e6) * 1.6;
  while (glass.spawn >= 1) { glass.spawn -= 1; if (glass.drops.length > 900) break;
    glass.drops.push({ x: Math.random() * W, y: Math.random() * H * (screen ? 0.85 : 1), r: 0.8 + Math.random() * Math.random() * 3.2 * (1 + v / 40), vx: 0, vy: 0, st: 0 }); }
  // the airflow: up and out from the middle, strong past about 60 km/h; gravity: down
  const air = Math.max(0, v - 14) * Math.max(0, v - 14) * 0.9;
  const D = glass.drops;
  for (let k = D.length - 1; k >= 0; k--) {
    const d = D[k];
    const mass = d.r * d.r;
    const push = air * (d.r / 3), fall = 40 * Math.max(0, d.r - 2.2);
    const grip = 26;   // (water clings till pushed hard enough)
    const fy = fall - push, fx = (d.x - W / 2) / W * push * 0.8;
    if (Math.hypot(fx, fy) > grip || d.st) { d.st = 1; d.vx += (fx - d.vx) * Math.min(1, dt * 6); d.vy += (fy - d.vy) * Math.min(1, dt * 6); }
    d.x += d.vx * dt; d.y += d.vy * dt;
    if (d.y < -20 || d.y > H + 20 || d.x < -20 || d.x > W + 20) { D.splice(k, 1); continue; }
  }
  // merging: a moving drop that runs into another takes it in
  if (D.length < 500) for (let k = 0; k < D.length; k++) { const a = D[k]; if (!a.st) continue;
    for (let j = D.length - 1; j >= 0; j--) { const b = D[j]; if (b === a) continue; const dx = a.x - b.x, dy = a.y - b.y;
      if (dx * dx + dy * dy < (a.r + b.r) * (a.r + b.r)) { a.r = Math.min(9, Math.sqrt(a.r * a.r + b.r * b.r)); D.splice(j, 1); if (j < k) k--; } } }
  // (the drops the wipers' blades pass over, as they cross his view of the glass, wiped off)
  const W3 = carModel.car.userData.f1?.wipers;
  if (W3 && wiperState?.on) for (const w of W3) {
    const pa = _wpA.copy(w.dir).applyAxisAngle(w.n, wiperState.ang * (w.k ?? 1));
    const p0 = _wpB.copy(pa).multiplyScalar(w.len * 0.25), p1 = _wpC.copy(pa).multiplyScalar(w.len);
    w.g.localToWorld(p0); w.g.localToWorld(p1); p0.project(camera); p1.project(camera);
    if (p0.z > 1 || p1.z > 1) continue;
    const ax = (p0.x + 1) / 2 * W, ay = (1 - p0.y) / 2 * H, bx = (p1.x + 1) / 2 * W, by = (1 - p1.y) / 2 * H, L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    for (let k = D.length - 1; k >= 0; k--) { const d = D[k], t = Math.max(0, Math.min(1, ((d.x - ax) * (bx - ax) + (d.y - ay) * (by - ay)) / L2));
      if (Math.hypot(d.x - (ax + t * (bx - ax)), d.y - (ay + t * (by - ay))) < 14 + d.r) D.splice(k, 1); }
  }
  // the drops: each a little lens, bright on top, dark at its rim; a moving one trailing a streak
  for (const d of D) {
    if (d.st && (d.vx || d.vy)) { const sp = Math.hypot(d.vx, d.vy); if (sp > 30) { g.strokeStyle = 'rgba(210,220,230,0.18)'; g.lineWidth = d.r * 1.2; g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(d.x - d.vx * 0.05, d.y - d.vy * 0.05); g.stroke(); } }
    g.fillStyle = 'rgba(20,26,32,0.28)'; g.beginPath(); g.arc(d.x, d.y, d.r, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(235,242,250,0.55)'; g.beginPath(); g.arc(d.x - d.r * 0.3, d.y - d.r * 0.35, d.r * 0.35, 0, Math.PI * 2); g.fill();
  }
}

// THE WIPERS (the road cars' own, on the windscreen): automatic. Off while it's dry; how much water's
// landing (the rain, and more the faster he goes) decides the sweep: one every few seconds in a drizzle,
// then every second or so, then steady, then fast. Each sweep: up across the glass about 95 degrees and back
var wiperState = { on: false, t: 0, ang: 0, wait: 0 };   // (var: there even if a frame comes before this line's run)
var _wpA = new THREE.Vector3(), _wpB = new THREE.Vector3(), _wpC = new THREE.Vector3(), _wpQ = new THREE.Quaternion();
function updateWipers(dt) {
  const W3 = carModel.car.userData.f1?.wipers; if (!W3 || !wiperState) return;
  const v = Math.hypot(physics.vx, physics.vy), wet = (rain.intensity || 0) * (1 + v / 25);
  const pause = wet < 0.04 ? Infinity : wet < 0.2 ? 4.5 : wet < 0.45 ? 1.5 : 0, period = wet > 0.9 ? 0.75 : 1.1;
  if (!wiperState.on) { wiperState.wait -= dt; if (wiperState.wait <= 0 && pause < Infinity) { wiperState.on = true; wiperState.t = 0; } }
  if (wiperState.on) { wiperState.t += dt; const u = Math.min(1, wiperState.t / period); wiperState.ang = Math.sin(Math.PI * u) * 1.65;
    if (u >= 1) { wiperState.on = false; wiperState.ang = 0; wiperState.wait = pause; } }
  for (const w of W3) w.g.quaternion.copy(_wpQ.setFromAxisAngle(w.n, wiperState.ang * (w.k ?? 1)));
}

// RAIN ON THE WINDSCREEN (the cars with one): the drops are on the glass itself, a layer laid over the
// windscreen and moving with the car, so they're seen from any view that shows it: from the seat, the
// bonnet, the chase cameras, the trackside. Measured in real sizes on the glass: drops 1 to 4 mm land
// faster the harder it rains and the faster he goes (driving into the rain); small ones cling where they
// land; heavier ones run down the slope; past about 60 km/h the airflow drives them up and out over the
// glass, each leaving a thin wet trail that fades. Drops that run into others take them in and grow. The
// wipers' blades sweep them, and their trails, off as they pass
function windscreenRain(dt) {
  const b = carModel.car.userData.f1; if (!b?.wipers) return;
  let L = b.rainLayer;
  if (!L) {
    if (typeof document === 'undefined' || !b.mats?.glass || carModel.car.userData.bodyLoading && !carModel.car.userData.bodyShown2) {
      if (carModel.car.userData.bodyLoading && !carModel.car.userData.bodyWait2) { carModel.car.userData.bodyWait2 = true; carModel.car.userData.bodyLoading.then(() => { carModel.car.userData.bodyShown2 = true; }); }
      return; }
    // the windscreen: the glass facing up and forward, high on the car, ahead of the roof's back
    const pos = [], n = new THREE.Vector3(), a = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3();
    carModel.car.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(carModel.car.matrixWorld).invert();
    carModel.car.traverse((o) => { if (!o.isMesh || o.material !== b.mats.glass || !o.geometry.index) return;
      const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), P = o.geometry.attributes.position, I = o.geometry.index.array;
      for (let k = 0; k < I.length; k += 3) {
        a.fromBufferAttribute(P, I[k]).applyMatrix4(M); c.fromBufferAttribute(P, I[k + 1]).applyMatrix4(M); e.fromBufferAttribute(P, I[k + 2]).applyMatrix4(M);
        n.subVectors(c, a).cross(e.clone().sub(a)).normalize(); const cy = (a.y + c.y + e.y) / 3, cz = (a.z + c.z + e.z) / 3, cx = (a.x + c.x + e.x) / 3;
        const up = Math.abs(n.y), fw = Math.abs(n.z);
        if (up > 0.35 && fw > 0.3 && cy > 0.65 && cz > -0.3 && Math.abs(cx) < 0.75) pos.push(a.x, a.y, a.z, c.x, c.y, c.z, e.x, e.y, e.z); } });
    if (!pos.length) { b.rainLayer = { none: true }; return; }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let k = 0; k < pos.length; k += 3) { x0 = Math.min(x0, pos[k]); x1 = Math.max(x1, pos[k]); y0 = Math.min(y0, pos[k + 1]); y1 = Math.max(y1, pos[k + 1]); z0 = Math.min(z0, pos[k + 2]); z1 = Math.max(z1, pos[k + 2]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const nr = g.attributes.normal, pp = g.attributes.position, uv = [];
    for (let k = 0; k < pp.count; k++) {   // (lifted a hair off the glass, outward; mapped across and up the glass)
      const s2 = nr.getY(k) < 0 ? -1 : 1; pp.setXYZ(k, pp.getX(k) + nr.getX(k) * 0.003 * s2, pp.getY(k) + nr.getY(k) * 0.003 * s2, pp.getZ(k) + nr.getZ(k) * 0.003 * s2);
      uv.push((pp.getX(k) - x0) / (x1 - x0), (pp.getY(k) - y0) / (y1 - y0)); }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const tr = document.createElement('canvas'); tr.width = 1024; tr.height = 512;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.04, metalness: 0.1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    const mesh = new THREE.Mesh(g, mat); mesh.renderOrder = 3; carModel.car.add(mesh);
    L = b.rainLayer = { mesh, cv, g: cv.getContext('2d'), tr, tg: tr.getContext('2d'), tex, x0, x1, y0, y1, Wm: x1 - x0, Hm: Math.hypot(y1 - y0, z1 - z0), drops: [], spawn: 0 };
  }
  if (L.none) return;
  const rainNow = rain.intensity || 0, D = L.drops; L.clock = (L.clock || 0) + dt;
  if (rainNow < 0.01 && !D.length) { if (L.mesh.visible) { L.mesh.visible = false; } return; }
  L.mesh.visible = true;
  const v = Math.hypot(physics.vx, physics.vy), Wm = L.Wm, Hm = L.Hm;
  // landing: drops per square metre per second, more the faster he drives into the rain
  L.spawn += rainNow * (60 + 14 * v) * Wm * Hm * dt;
  while (L.spawn >= 1) { L.spawn -= 1; if (D.length > 1100) break;
    D.push({ x: Math.random() * Wm, y: Math.random() * Hm, r: 0.0008 + Math.random() * Math.random() * 0.0028 * (1 + v / 40), vx: 0, vy: 0, go: false }); }
  // the forces on each drop, along the glass (m/s): the airflow up it (strong past ~60 km/h, more on a
  // bigger drop), and out towards the sides; its weight down the slope; it stays put till they beat its cling
  const air = Math.max(0, v - 15);
  for (let k = D.length - 1; k >= 0; k--) {
    const d = D[k], rr = d.r * 1000;
    const off = (d.x - Wm / 2) / (Wm / 2), up = air * air * 0.0011 * rr, down = 0.05 * Math.max(0, rr - 2.2), side = Math.sign(off) * Math.pow(Math.abs(off), 1.6) * up * 1.5;   // (towards the edges the air spills round the pillars: the drops there veer out to the sides)
    const fy = up - down;
    if (!d.go && (Math.abs(fy) > 0.04 || Math.abs(side) > 0.04)) d.go = true;
    if (d.go) { d.vx += (side - d.vx) * Math.min(1, dt * 5); d.vy += (fy - d.vy) * Math.min(1, dt * 5);
      const ox = d.x, oy = d.y; d.x += d.vx * dt; d.y += d.vy * dt;
      // (its wet trail behind it)
      (d.trail ??= []).push(d.x, d.y, L.clock); if (d.trail.length > 240) d.trail.splice(0, 3); }   // (its path, for its wet line)
    if (d.y > Hm + 0.01 || d.y < -0.01 || d.x < -0.01 || d.x > Wm + 0.01) D.splice(k, 1);
  }
  // merging: a moving drop takes in any it runs into
  if (D.length < 700) for (let k = 0; k < D.length; k++) { const a = D[k]; if (!a.go) continue;
    for (let j = D.length - 1; j >= 0; j--) { const c = D[j]; if (c === a) continue; const dx = a.x - c.x, dy = a.y - c.y, rr = a.r + c.r;
      if (dx * dx + dy * dy < rr * rr) { a.r = Math.min(0.007, Math.sqrt(a.r * a.r + c.r * c.r)); D.splice(j, 1); if (j < k) k--; } } }
  // the wipers: each blade sweeps the water ahead of it along its whole length: drops it meets are pushed
  // on in front of it, gathering, and left in a bead where it turns back; their trails wiped
  if (wiperState) { const dAng = wiperState.ang - (L.lastAng ?? 0); L.lastAng = wiperState.ang;
    if (wiperState.on && dAng > 1e-5) for (const w of b.wipers) {   // (out across the glass only: the water's carried over to the right-hand side and left there to run down; coming back, the blade rides over what's left)
      const [b0, b1] = w.blade || [0.25, 1];
      const pa = _wpA.copy(w.dir).applyAxisAngle(w.n, wiperState.ang);
      const p0 = _wpB.copy(pa).multiplyScalar(w.len * b0).add(w.g.position), p1 = _wpC.copy(pa).multiplyScalar(w.len * b1).add(w.g.position);
      const ax = p0.x - L.x0, ay = (p0.y - L.y0) / (L.y1 - L.y0) * Hm, bx = p1.x - L.x0, by = (p1.y - L.y0) / (L.y1 - L.y0) * Hm, l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
      const ll = Math.sqrt(l2); let px = -(by - ay) / ll, py = (bx - ax) / ll;   // (square to the blade, on the side it's moving to)
      const ahead = Math.sign(dAng) * (w.n.x * 0 + 1); px *= ahead; py *= ahead;
      // (in the glass's own measure: the spindle, and the blade's angle now and a frame ago; every drop in the
      // band of glass the blade swept through since is carried along on its leading edge, gathering)
      const sp = w.g.position, ox = sp.x - L.x0, oy = (sp.y - L.y0) / (L.y1 - L.y0) * Hm;
      const angNow = Math.atan2(by - ay, bx - ax), r0 = Math.hypot(ax - ox, ay - oy), r1 = Math.hypot(bx - ox, by - oy);
      const pb = _wpA.copy(w.dir).applyAxisAngle(w.n, wiperState.ang - dAng).multiplyScalar(w.len * b1).add(sp);
      const angWas = Math.atan2((pb.y - L.y0) / (L.y1 - L.y0) * Hm - oy, pb.x - L.x0 - ox);
      let sweep = angNow - angWas; sweep = Math.atan2(Math.sin(sweep), Math.cos(sweep));
      for (const d of D) { const rr = Math.hypot(d.x - ox, d.y - oy); if (rr < r0 - 0.01 || rr > r1 + 0.01) continue;
        let da = Math.atan2(d.y - oy, d.x - ox) - angWas; da = Math.atan2(Math.sin(da), Math.cos(da));
        if (sweep > 0 ? da > -0.01 && da < sweep + 0.01 : da < 0.01 && da > sweep - 0.01) {
          const a2 = angNow + Math.sign(sweep) * 0.012 / Math.max(0.05, rr); d.x = ox + Math.cos(a2) * rr; d.y = oy + Math.sin(a2) * rr;
          d.go = true; d.vx = d.vy = 0; d.r = Math.max(d.r, 0.0032); d.trail = []; } }
      const sx = 1024 / Wm, sy = 512 / Hm; L.tg.save(); L.tg.globalCompositeOperation = 'destination-out'; L.tg.lineWidth = 0.035 * sx; L.tg.strokeStyle = '#000';
      L.tg.beginPath(); L.tg.moveTo(ax * sx, 512 - ay * sy); L.tg.lineTo(bx * sx, 512 - by * sy); L.tg.stroke(); L.tg.restore();
    } }
  // the trails dry off slowly
  L.tg.save(); L.tg.globalCompositeOperation = 'destination-out'; L.tg.fillStyle = `rgba(0,0,0,${Math.min(1, dt * 0.35)})`; L.tg.fillRect(0, 0, 1024, 512); L.tg.restore();
  // drawn: the trails, then each drop as a little lens: dark at its rim (the world seen through it, bent),
  // clear in its middle, a bright glint of the sky on its top
  const g = L.g, sx = 1024 / Wm, sy = 512 / Hm; g.clearRect(0, 0, 1024, 512);
  // (the wet lines: each drop's path as one smooth stroke, hair-thin, the oldest part fading as it dries)
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const d of D) { const T = d.trail; if (!T || T.length < 6) continue;
    while (T.length > 6 && L.clock - T[2] > 2.5) T.splice(0, 3);
    g.strokeStyle = 'rgba(205,218,232,0.09)'; g.lineWidth = Math.max(0.6, d.r * sx * 0.3); g.beginPath(); g.moveTo(T[0] * sx, 512 - T[1] * sy);
    for (let q = 3; q < T.length; q += 3) g.lineTo(T[q] * sx, 512 - T[q + 1] * sy); g.stroke(); }
  for (const d of D) {
    const x = d.x * sx, y = 512 - d.y * sy, rx = Math.max(1.2, d.r * sx), ry = Math.max(1.2, d.r * sy) * (d.go ? 1.3 : 1);
    const gr = g.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
    gr.addColorStop(0, 'rgba(235,240,246,0.02)'); gr.addColorStop(0.75, 'rgba(150,160,170,0.08)'); gr.addColorStop(1, 'rgba(20,24,28,0.32)');   // (clear water: almost see-through, a fine dark rim)
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(x - rx * 0.3, y - ry * 0.35, Math.max(0.5, rx * 0.2), 0, Math.PI * 2); g.fill();
  }
  L.tex.needsUpdate = true;
}

// THE MIRRORS (the road cars): each a live view, as a real flat mirror shows it: from where the driver's
// eyes are, the line to the mirror bounced off its glass gives where it looks; the picture flipped left to
// right. Its own camera at the glass draws what's behind into it, one mirror a frame in turn (cheap), and
// only while you're in the car (from outside they're too small to read: they keep their last picture).
// The rear-view mirror looks back through the cabin and the rear window
function updateMirrors() {
  const b = carModel.car.userData.f1; if (!b?.mirrorFaces) return;
  if (carModel.car.userData.bodyLoading && !carModel.car.userData.bodyShown2) return;   // (its body, and its own mirror glass, still on the way)
  if (!b.mirrorSet) {
    carModel.car.traverse((o) => { const k = o.material?.userData?.cabin; if (o.isMesh && k) o.layers.set(2); });
    for (const h of b.helmet || []) h.layers.set(2);
    b.mirrorSet = b.mirrorFaces.map((f) => {
      const rt = new THREE.WebGLRenderTarget(256, Math.max(32, Math.round(256 * f.h / f.w)));
      rt.texture.colorSpace = THREE.SRGBColorSpace; rt.texture.wrapS = THREE.RepeatWrapping; rt.texture.repeat.x = -1; rt.texture.offset.x = 1;   // (mirrored)
      let n = new THREE.Vector3(...f.n).normalize();
      // (the rear-view mirror: aimed as a driver sets one, halfway between his eyes and the middle of the
      // rear window, so it shows straight back through the car)
      if (!f.rear && b.helmetAt) { const at0 = new THREE.Vector3(...f.at), eye = new THREE.Vector3(...b.helmetAt).add(new THREE.Vector3(0, -0.02, 0.06));
        const back = new THREE.Vector3(Math.sign(at0.x) * 0.12, -0.03, -1).normalize(); n = eye.sub(at0).normalize().add(back).normalize(); }   // (a door mirror: set to show back along its side of the car, a sliver of the car's flank at its inner edge)
      if (f.rear && b.helmetAt) { const at0 = new THREE.Vector3(...f.at), eye = new THREE.Vector3(...b.helmetAt).add(new THREE.Vector3(0, -0.02, 0.06));
        const back = new THREE.Vector3(0, Math.max(0.75, at0.y - 0.12), -1.1).sub(at0).normalize(); n = eye.sub(at0).normalize().add(back).normalize(); }
      const at = new THREE.Vector3(...f.at).addScaledVector(n, 0.004);
      // (the glass: the car's own mirror glass round this spot, in its own shape, if it has some; else one
      // built, rounded at its corners; the picture laid across it square to the way it faces)
      const own = ownMirrorGlass(f, n);
      let face;
      if (own) { face = new THREE.Mesh(own, new THREE.MeshBasicMaterial({ map: rt.texture, color: 0xd8dde2 })); carModel.car.add(face); }
      else { const sh = new THREE.Shape(), W2 = f.w / 2, H2 = f.h / 2, R = Math.min(W2, H2) * 0.45;
        sh.moveTo(-W2 + R, -H2); sh.lineTo(W2 - R, -H2); sh.quadraticCurveTo(W2, -H2, W2, -H2 + R); sh.lineTo(W2, H2 - R); sh.quadraticCurveTo(W2, H2, W2 - R, H2);
        sh.lineTo(-W2 + R, H2); sh.quadraticCurveTo(-W2, H2, -W2, H2 - R); sh.lineTo(-W2, -H2 + R); sh.quadraticCurveTo(-W2, -H2, -W2 + R, -H2);
        const geo = new THREE.ShapeGeometry(sh, 8), uv = geo.attributes.uv, P = geo.attributes.position;
        for (let k = 0; k < P.count; k++) uv.setXY(k, (P.getX(k) + W2) / f.w, (P.getY(k) + H2) / f.h);
        face = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: rt.texture, color: 0xd8dde2 }));
        face.position.copy(at); face.lookAt(at.clone().add(n)); carModel.car.add(face); }
      if (f.rear && !f.own) {   // (the rear-view mirror's housing and its stem to the roof)
        const dk = new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.6 });
        const box = new THREE.Mesh(new THREE.BoxGeometry(f.w + 0.014, f.h + 0.012, 0.025), dk); box.position.copy(at).addScaledVector(n, -0.014); box.quaternion.copy(face.quaternion); carModel.car.add(box);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 8), dk); stem.position.copy(at).addScaledVector(n, -0.02).add(new THREE.Vector3(0, f.h / 2 + 0.03, 0)); carModel.car.add(stem);
      }
      const cam = new THREE.PerspectiveCamera(30, f.w / f.h, 0.05, 400);
      cam.layers.enableAll(); cam.layers.disable(HIDDEN_LAYER); if (f.rear) cam.layers.disable(2);   // (the rear-view mirror sees through the cabin, the seats and him, out of the back)
      return { f, rt, face, n, at, cam };
    });
    b.mirrorTurn = 0;
    carModel.car.traverse((o) => { if (o.userData?.mirrorCovered) o.visible = false; });   // (the car's own shiny glass under the pictures: hidden, so there's no second surface)
  }
  if (cameraMode !== 'cockpit' || driverOut) return;
  const M = b.mirrorSet[b.mirrorTurn++ % b.mirrorSet.length];
  // where his eyes are, in the car's frame; the line from them to the mirror, bounced off it
  const eye = carModel.car.worldToLocal(camera.getWorldPosition(new THREE.Vector3()));
  const d = M.at.clone().sub(eye), dist = d.length(); d.normalize();
  const r = d.clone().addScaledVector(M.n, -2 * d.dot(M.n));
  const wp = carModel.car.localToWorld(M.at.clone()), wl = carModel.car.localToWorld(M.at.clone().add(r));
  M.cam.position.copy(wp); M.cam.up.copy(carModel.car.localToWorld(new THREE.Vector3(0, 1, 0)).sub(carModel.car.localToWorld(new THREE.Vector3())).normalize()); M.cam.lookAt(wl);
  M.cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(M.f.h / 2 / Math.max(0.3, dist))) * 1.6; M.cam.updateProjectionMatrix();
  M.face.visible = false;
  const prev = renderer.getRenderTarget(); renderer.setRenderTarget(M.rt); grassCull(false); renderer.render(scene, M.cam); grassCull(true); renderer.setRenderTarget(prev);
  M.face.visible = true;
}

// THE RAIN STOPS ON THE CAR: a map of the car's top surface (its highest point over every 8 cm square,
// from its own body), handed to the rain: a drop falling onto the car ends there, with a little crown
function carRainShape() {
  const car = carModel.car; if (rain.carTop && car.userData.rainMapFor === car.userData.f1) return;
  if (car.userData.bodyLoading && !car.userData.bodyShown2) return;
  const G = 0.08, X0 = -1.2, Z0 = -2.7, NX = 30, NZ = 68, top = new Float32Array(NX * NZ).fill(-9);
  car.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(car.matrixWorld).invert(), v = new THREE.Vector3(), M = new THREE.Matrix4();
  const skip = new Set([...(car.userData.f1?.helmet || []), ...(f1Cockpit?.driverParts || [])]);
  car.traverse((o) => { if (!o.isMesh || skip.has(o) || !o.visible || !o.geometry?.attributes?.position) return; M.multiplyMatrices(inv, o.matrixWorld);
    const P = o.geometry.attributes.position, step = P.count > 60000 ? 3 : 1;
    for (let k = 0; k < P.count; k += step) { v.fromBufferAttribute(P, k).applyMatrix4(M); const ix = Math.floor((v.x - X0) / G), iz = Math.floor((v.z - Z0) / G);
      if (ix >= 0 && ix < NX && iz >= 0 && iz < NZ && v.y < 1.6) top[iz * NX + ix] = Math.max(top[iz * NX + ix], v.y); } });
  car.userData.rainMapFor = car.userData.f1;
  const w = new THREE.Vector3();
  rain.carTop = (x, z) => {   // (world x, z: the car's top there, in world height, or null)
    const cx = car.position.x, cz = car.position.z; if ((x - cx) ** 2 + (z - cz) ** 2 > 9) return null;
    w.set(x, car.position.y + 0.5, z); car.worldToLocal(w); const ix = Math.floor((w.x - X0) / G), iz = Math.floor((w.z - Z0) / G);
    if (ix < 0 || ix >= NX || iz < 0 || iz >= NZ) return null; const h = top[iz * NX + ix]; if (h < -1) return null;
    w.set((ix + 0.5) * G + X0, h, (iz + 0.5) * G + Z0); car.localToWorld(w); return w.y; };
}

// the car's own mirror glass near a mirror's spot (its glass material), cut out as one piece with the
// picture mapped across it, square to the way it faces; the original hidden under it
function ownMirrorGlass(f, n) {
  const car = carModel.car, at = new THREE.Vector3(...f.at), pos = [], a = new THREE.Vector3(), M = new THREE.Matrix4();
  car.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(car.matrixWorld).invert();
  car.traverse((o) => { if (!o.isMesh || !o.material?.userData?.mirrorGlass || !o.geometry.index) return;
    M.multiplyMatrices(inv, o.matrixWorld); const P = o.geometry.attributes.position, I = o.geometry.index.array, tri = [];
    for (let k = 0; k < I.length; k += 3) { let cx = 0, cy = 0, cz = 0; tri.length = 0;
      for (let q = 0; q < 3; q++) { a.fromBufferAttribute(P, I[k + q]).applyMatrix4(M); tri.push(a.x, a.y, a.z); cx += a.x; cy += a.y; cz += a.z; }
      if ((cx / 3 - at.x) ** 2 + (cy / 3 - at.y) ** 2 + (cz / 3 - at.z) ** 2 < 0.15 * 0.15) pos.push(...tri); }
    o.userData.mirrorCovered = true; });
  if (pos.length < 9) return null;
  const right = new THREE.Vector3(0, 1, 0).cross(n).normalize(), up = n.clone().cross(right).normalize();
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; const U = [], V = [];
  for (let k = 0; k < pos.length; k += 3) { a.set(pos[k], pos[k + 1], pos[k + 2]).sub(at); const u = a.dot(right), v = a.dot(up); U.push(u); V.push(v); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  for (let k = 0; k < pos.length; k += 3) { pos[k] += n.x * 0.002; pos[k + 1] += n.y * 0.002; pos[k + 2] += n.z * 0.002; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U.flatMap((u, i) => [(u - u0) / (u1 - u0 || 1), (V[i] - v0) / (v1 - v0 || 1)]), 2));
  g.computeVertexNormals(); return g;
}

// HOW EACH PART GIVES IN A HEAD-ON HIT (the road cars): the bonnet isn't welded to the body: as the front's
// pushed in its back edge stays at its hinges while it buckles up into a peak, and its front edge rides up;
// the body under it folds down; the bumper's pushed in and bowed, its ends peeling outwards and its middle
// riding up; the pop-up units are shoved up and back out of their holes
function crushStyleOffset(style, x, y, z, out) {
  const c = Math.min(noseCrush, 1.2), k = Math.max(0, Math.min(1, (z - NOSE_BASE) / (NOSE_TIP - NOSE_BASE)));
  if (k <= 0) return;
  if (style === 'hood') { out.y += c * 0.42 * Math.sin(Math.PI * Math.min(1, k * 1.15)) * Math.min(1, c / 0.3) + c * 0.12 * k; out.z += c * 0.1 * k; }
  else if (style === 'bumper') { out.y += c * 0.1 * (1 - Math.min(1, Math.abs(x) / 0.6)); out.x += Math.sign(x) * c * 0.18 * Math.max(0, Math.abs(x) - 0.4); out.z -= c * 0.08; }
  else if (style === 'popup') { out.y += c * 0.22 * k; out.z += c * 0.06; }
  else if (y > 0.35) out.y -= c * 0.1 * k * Math.min(1, (y - 0.35) / 0.3);   // (the body: folding down under the bonnet)
}

// THE CUP OF WATER on the TTJ-85's dash: the water's surface a pendulum pushed by the car's own
// accelerations (braking, turning, the jolt of a gear); tip it far enough and some slops over the rim
let _cupT = 0, _cupVx = 0, _cupVy = 0, _cupAx = 0, _cupAy = 0;
const dtCup = () => { const n = performance.now() / 1000, d = _cupT ? Math.min(0.05, n - _cupT) : 0.016; _cupT = n; return d; };
function updateCup(c, dt) {
  if (dt <= 0) return;
  const ax = (physics.vx - _cupVx) / dt, ay = (physics.vy - _cupVy) / dt + physics.vx * (physics.yawRate || 0); _cupVx = physics.vx; _cupVy = physics.vy; _cupAx = ax; _cupAy = ay;
  // (the slosh: a spring toward where the accelerations push the surface, lightly damped)
  const k = 60, d = 3.2, gx = Math.max(-12, Math.min(12, ax)) / 9.81, gy = Math.max(-12, Math.min(12, ay)) / 9.81;
  c.vx += (-k * (c.tx - gx * 0.9) - d * c.vx) * dt; c.vz += (-k * (c.tz - gy * 0.9) - d * c.vz) * dt;
  c.tx += c.vx * dt; c.tz += c.vz * dt;
  const tilt = Math.hypot(c.tx, c.tz), room = 0.1 - c.level;   // (how much rim there is above the water)
  if (tilt * 0.034 > room + 0.004 && c.level > 0.002) c.level = Math.max(0, c.level - (tilt * 0.034 - room) * 0.08 * dt * 60);   // (over the rim: some lost)
  c.body.scale.y = Math.max(0.0001, c.level); c.body.visible = c.level > 0.002; c.surface.visible = c.body.visible;
  c.surface.position.y = c.level + 0.003;
  c.surface.rotation.set(Math.atan(c.tx) * 0.9, 0, -Math.atan(c.tz) * 0.9);
}
