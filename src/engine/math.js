import * as THREE from 'three';

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const dampAngle = (a, b, lambda, dt) => a + angleDelta(a, b) * (1 - Math.exp(-lambda * dt));
export const smoothstep = (min, max, v) => { const x = clamp((v - min) / (max - min), 0, 1); return x * x * (3 - 2 * x); };

export function seededRandom(seed = 1337) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const fract = (v) => v - Math.floor(v);
const hash = (x, z) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453);
export function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smoothstep(0, 1, x - ix), fz = smoothstep(0, 1, z - iz);
  const a = lerp(hash(ix, iz), hash(ix + 1, iz), fx);
  const b = lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), fx);
  return lerp(a, b, fz) * 2 - 1;
}

export function terrainHeight(x, z) {
  const distance = Math.hypot(x, z);
  const hills = valueNoise(x * .045, z * .045) * 1.45 + valueNoise(x * .105, z * .105) * .42;
  const clearing = smoothstep(8, 28, distance);
  const road = 1 - smoothstep(1.8, 7, Math.abs(x + 9));
  return hills * clearing * (1 - road * .72) - road * .18;
}

export const vec3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export function distanceXZ(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
export function forwardFromYaw(yaw, out = new THREE.Vector3()) { return out.set(Math.sin(yaw), 0, Math.cos(yaw)); }
export function formatTime(minutes) {
  const normalized = ((Math.floor(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
}
