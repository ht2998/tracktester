// =====================================================================
// WAKE: the air a car drags along with it. Behind a moving car the air is
// pulled along after it (the slipstream), strongest close behind and fading
// over a distance that grows with speed; beside and just in front of it the
// air is shoved outwards. Grass, long grass and ferns bend in it (see
// grass.js), and smoke, dust and sparks are carried by it (smoke.js,
// debris.js). Up to four cars at once: yours and the nearest computer cars.
// =====================================================================

import * as THREE from 'three';

// Version stamp: goes up by one every time this file changes, so the game
// can tell if your browser loaded an old saved copy (see updates.js)
export const BUILD = 1;

export const MAX_WAKE_CARS = 4;
// (the grass reads these: each car's position and velocity; a car standing still stirs nothing)
export const wakeUniforms = {
  uCarP: { value: Array.from({ length: MAX_WAKE_CARS }, () => new THREE.Vector3(0, -1e4, 0)) },
  uCarV: { value: Array.from({ length: MAX_WAKE_CARS }, () => new THREE.Vector3()) },
};
const cars = [];

// Every frame: the cars stirring the air, as [{ x, y, z, vx, vz }] (closest to the camera first)
export function setWakeCars(list) {
  cars.length = 0;
  for (let k = 0; k < MAX_WAKE_CARS; k++) {
    const c = list[k];
    if (c) { cars.push(c); wakeUniforms.uCarP.value[k].set(c.x, c.y, c.z); wakeUniforms.uCarV.value[k].set(c.vx, 0, c.vz); }
    else { wakeUniforms.uCarP.value[k].set(0, -1e4, 0); wakeUniforms.uCarV.value[k].set(0, 0, 0); }
  }
}

// The air's velocity at (x, y, z), written into out (a Vector3)
export function airAt(x, y, z, out) {
  out.set(0, 0, 0);
  for (const c of cars) {
    const s = Math.hypot(c.vx, c.vz);
    if (s < 2) continue;
    const dx = c.vx / s, dz = c.vz / s;
    const rx = x - c.x, rz = z - c.z, ry = y - c.y;
    if (ry > 4 || ry < -1.5) continue;
    const along = rx * dx + rz * dz, side = rx * -dz + rz * dx;
    const up = Math.max(0, 1 - Math.max(0, ry) / 4);
    // the slipstream: pulled along behind it, over a few car lengths (further the faster)
    if (along < 2) {
      const behind = Math.max(0, -along), reach = 4 + s * 0.3, w = 1.1 + behind * 0.12;
      const k = Math.exp(-behind / reach) * Math.exp(-(side * side) / (w * w)) * up;
      out.x += dx * s * 0.55 * k; out.z += dz * s * 0.55 * k;
    }
    // shoved outwards beside it and just ahead of it
    if (along > -3 && along < 3.5 && Math.abs(side) < 3.5) {
      const k = Math.exp(-(along * along) / 6) * Math.exp(-((Math.abs(side) - 1) ** 2) / 1.5) * up * Math.sign(side || 1);
      out.x += -dz * s * 0.18 * k; out.z += dx * s * 0.18 * k;
    }
  }
  return out;
}

// GLSL: the same, for the grass. Adds to `bend` (xz) how far a blade at `p` is pushed, scaled by
// how tall it stands (hgt); the roots stay put
export const WAKE_GLSL = /* glsl */`
uniform vec3 uCarP[${MAX_WAKE_CARS}]; uniform vec3 uCarV[${MAX_WAKE_CARS}];
vec2 wakeBend(vec3 p, float hgt) {
  vec2 b = vec2(0.0);
  for (int i = 0; i < ${MAX_WAKE_CARS}; i++) {
    vec2 v = uCarV[i].xz; float s = length(v);
    if (s < 2.0) continue;
    vec2 d = v / s, n = vec2(-d.y, d.x);
    vec3 r = p - uCarP[i];
    if (r.y > 3.0 || r.y < -2.0) continue;
    float along = dot(r.xz, d), side = dot(r.xz, n);
    float behind = max(0.0, -along), reach = 4.0 + s * 0.3, w = 1.3 + behind * 0.12;
    float drag = along < 2.0 ? exp(-behind / reach) * exp(-(side * side) / (w * w)) : 0.0;
    float push = exp(-(along * along) / 6.0) * exp(-pow(abs(side) - 1.0, 2.0) / 2.0) * sign(side + 1e-4);
    float k = min(s / 35.0, 1.6) * hgt;
    b += (d * drag * 0.55 + n * push * 0.45) * k;
  }
  return b;
}
`;
