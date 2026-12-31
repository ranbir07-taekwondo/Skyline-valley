import { CONFIG } from './config';

export function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm(x: number, y: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function riverCenterX(z: number): number {
  return -96 + Math.sin(z * 0.0115) * 26 + Math.cos(z * 0.0052) * 14;
}

export function riverHalfWidth(z: number): number {
  return 27 + Math.sin(z * 0.017 + 1.1) * 4.5;
}

export function getRiverSignedDist(x: number, z: number): number {
  return Math.abs(x - riverCenterX(z)) - riverHalfWidth(z);
}

export function isPointOverWater(x: number, z: number): boolean {
  return getRiverSignedDist(x, z) < 1.8;
}

export function getTerrainHeight(x: number, z: number): number {
  const dFromCenter = Math.hypot(x - 10, z);
  const valleyFlat = 1 - smoothstep(140, 290, dFromCenter);
  const hills =
    (fbm(x * 0.0042 + 4.1, z * 0.0042 - 2.3, 4) - 0.35) * 38 * (1 - valleyFlat * 0.85) +
    (fbm(x * 0.012, z * 0.012, 2) - 0.5) * 2.8 * (1 - valleyFlat * 0.72);
  const outerRidge = smoothstep(235, 520, dFromCenter) * (28 + fbm(x * 0.007, z * 0.007, 3) * 48);
  let h = hills + outerRidge;

  const rd = getRiverSignedDist(x, z);
  if (rd < 22) {
    // Crisp submerged bank shelf below WATER_Y avoids shallow grazing z-fighting stripes
    const bankBlend = smoothstep(-4, 19, rd);
    const bedDepth = -5.4 - (1 - bankBlend) * 1.1;
    h = bedDepth + (h - bedDepth) * bankBlend;
  }
  return Math.max(CONFIG.WATER_Y - 5.2, h);
}

export function seededRng(seed: number): () => number {
  let s = (Math.floor(seed) || 1) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
