import * as THREE from "three";
import { IS_SOFTWARE_GL } from "./config";
import { hash2 } from "./terrain";

export class ProceduralTextures {
  constructor(maxAniso) {
    this.maxAniso = maxAniso;
    this.cache = new Map();
  }

  cfg(tex, { isColor = true, rx = 1, ry = 1 } = {}) {
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = this.maxAniso;
    tex.needsUpdate = true;
    return tex;
  }

  addGrain(ctx, w, h, amt = 0.06, seed = 1) {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    let s = seed * 7919 + 13;
    for (let i = 0; i < d.length; i += 4) {
      s = (s * 16807) % 2147483647;
      const n = ((s & 255) / 255 - 0.5) * 2 * amt * 255;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
  }

  getTerrainTextures() {
    if (this.cache.has('terrain')) return this.cache.get('terrain');
    const S = 512;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    // Muted earthy olive-ochre meadow base (zero toy-block neon green!)
    ctx.fillStyle = '#bab5a0'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 680; i++) {
      const x = hash2(i, 1.3) * S;
      const y = hash2(i, 7.9) * S;
      const r = 6 + hash2(i, 3.7) * 32;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      if (i % 3 === 0) {
        g.addColorStop(0, 'rgba(182,175,134,0.20)'); g.addColorStop(1, 'rgba(182,175,134,0)');
      } else if (i % 3 === 1) {
        g.addColorStop(0, 'rgba(116,112,82,0.18)'); g.addColorStop(1, 'rgba(116,112,82,0)');
      } else {
        g.addColorStop(0, 'rgba(154,132,96,0.14)'); g.addColorStop(1, 'rgba(154,132,96,0)');
      }
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    this.addGrain(ctx, S, S, 0.068, 7);

    const r = document.createElement('canvas'); r.width = S; r.height = S;
    const rctx = r.getContext('2d');
    rctx.fillStyle = '#ececec'; rctx.fillRect(0, 0, S, S);
    this.addGrain(rctx, S, S, 0.045, 15);

    const b = document.createElement('canvas'); b.width = S; b.height = S;
    const bctx = b.getContext('2d');
    bctx.fillStyle = '#808080'; bctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 420; i++) {
      const x = hash2(i, 9.1) * S;
      const y = hash2(i, 4.7) * S;
      const rad = 4 + hash2(i, 2.3) * 18;
      const g = bctx.createRadialGradient(x, y, 0, x, y, rad);
      if (i % 2 === 0) {
        g.addColorStop(0, 'rgba(215,215,215,0.22)'); g.addColorStop(1, 'rgba(215,215,215,0)');
      } else {
        g.addColorStop(0, 'rgba(45,45,45,0.22)'); g.addColorStop(1, 'rgba(45,45,45,0)');
      }
      bctx.fillStyle = g; bctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    this.addGrain(bctx, S, S, 0.14, 29);

    const out = {
      map: this.cfg(new THREE.CanvasTexture(c), { isColor: true, rx: 32, ry: 32 }),
      roughnessMap: this.cfg(new THREE.CanvasTexture(r), { isColor: false, rx: 32, ry: 32 }),
      bumpMap: this.cfg(new THREE.CanvasTexture(b), { isColor: false, rx: 32, ry: 32 }),
    };
    this.cache.set('terrain', out);
    return out;
  }

  getConcreteTextures() {
    if (this.cache.has('concrete')) return this.cache.get('concrete');
    const S = 256;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const r = document.createElement('canvas'); r.width = S; r.height = S;
    const rctx = r.getContext('2d');
    const b = document.createElement('canvas'); b.width = S; b.height = S;
    const bctx = b.getContext('2d');

    ctx.fillStyle = '#e0e3e6'; ctx.fillRect(0, 0, S, S);
    rctx.fillStyle = '#dcdcdc'; rctx.fillRect(0, 0, S, S);
    bctx.fillStyle = '#808080'; bctx.fillRect(0, 0, S, S);

    // Subtle poured slab grid & expansion joints
    for (let i = 0; i < 4; i++) {
      const p = i * 64;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.045)';
      ctx.fillRect(0, p, S, 64);
      ctx.fillStyle = 'rgba(40,46,52,0.22)';
      ctx.fillRect(0, p, S, 2);
      ctx.fillRect(p, 0, 2, S);
      bctx.fillStyle = '#484848';
      bctx.fillRect(0, p, S, 3);
      bctx.fillRect(p, 0, 3, S);
    }
    // Weathering mottling
    for (let i = 0; i < 90; i++) {
      const x = hash2(i, 3.1) * S;
      const y = hash2(i, 8.7) * S;
      const rad = 8 + hash2(i, 5.4) * 24;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(52,58,64,0.12)' : 'rgba(255,255,255,0.08)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      rctx.fillStyle = i % 2 === 0 ? 'rgba(180,180,180,0.28)' : 'rgba(240,240,240,0.22)';
      rctx.beginPath(); rctx.arc(x, y, rad * 0.6, 0, Math.PI * 2); rctx.fill();
    }
    this.addGrain(ctx, S, S, 0.045, 37);
    this.addGrain(rctx, S, S, 0.055, 41);
    this.addGrain(bctx, S, S, 0.14, 43);

    const out = {
      map: this.cfg(new THREE.CanvasTexture(c), { isColor: true }),
      roughnessMap: this.cfg(new THREE.CanvasTexture(r), { isColor: false }),
      bumpMap: this.cfg(new THREE.CanvasTexture(b), { isColor: false }),
    };
    this.cache.set('concrete', out);
    return out;
  }

  getRoofTextures(kind = 'membrane') {
    const key = `roof_${kind}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const S = 256;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const r = document.createElement('canvas'); r.width = S; r.height = S;
    const rctx = r.getContext('2d');
    const b = document.createElement('canvas'); b.width = S; b.height = S;
    const bctx = b.getContext('2d');

    ctx.fillStyle = '#e2e4e6'; ctx.fillRect(0, 0, S, S);
    rctx.fillStyle = '#e2e2e2'; rctx.fillRect(0, 0, S, S);
    bctx.fillStyle = '#808080'; bctx.fillRect(0, 0, S, S);

    if (kind === 'shingle') {
      const rows = 12, rowH = S / rows, colW = 32;
      for (let row = 0; row < rows; row++) {
        const y = row * rowH;
        const off = (row % 2) * (colW * 0.5);
        for (let x = -colW; x < S + colW; x += colW) {
          const shade = 0.88 + hash2(x + row * 7, row * 13) * 0.22;
          const v = Math.round(215 * shade);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x + off, y, colW - 1, rowH - 2);
          const bv = Math.round(115 + (shade - 0.88) * 260);
          bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
          bctx.fillRect(x + off, y, colW - 1, rowH - 2);
        }
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(0, y + rowH - 2, S, 2);
        bctx.fillStyle = '#3c3c3c';
        bctx.fillRect(0, y + rowH - 2, S, 2);
      }
      this.addGrain(ctx, S, S, 0.055, 61);
      this.addGrain(bctx, S, S, 0.14, 63);
    } else if (kind === 'terracotta') {
      const cols = 12, colW = S / cols;
      for (let i = 0; i < cols; i++) {
        const x = i * colW;
        const g = ctx.createLinearGradient(x, 0, x + colW, 0);
        g.addColorStop(0, '#c0c0c0'); g.addColorStop(0.5, '#f8f8f8'); g.addColorStop(1, '#aeaeae');
        ctx.fillStyle = g; ctx.fillRect(x, 0, colW, S);
        const bg = bctx.createLinearGradient(x, 0, x + colW, 0);
        bg.addColorStop(0, '#444444'); bg.addColorStop(0.5, '#dcdcdc'); bg.addColorStop(1, '#444444');
        bctx.fillStyle = bg; bctx.fillRect(x, 0, colW, S);
      }
      for (let y = 0; y < S; y += 32) {
        ctx.fillStyle = 'rgba(0,0,0,0.20)'; ctx.fillRect(0, y, S, 2);
        bctx.fillStyle = '#404040'; bctx.fillRect(0, y, S, 2);
      }
      this.addGrain(ctx, S, S, 0.04, 71);
      rctx.fillStyle = '#d4d4d4'; rctx.fillRect(0, 0, S, S);
    } else {
      // Flat tar/gravel membrane with seam strips & damp sheen patches
      for (let y = 0; y < S; y += 64) {
        ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(0, y, S, 3);
        bctx.fillStyle = '#555555'; bctx.fillRect(0, y, S, 4);
      }
      for (let i = 0; i < 24; i++) {
        const x = hash2(i, 12.4) * S;
        const y = hash2(i, 6.2) * S;
        const rad = 10 + hash2(i, 2.8) * 26;
        rctx.fillStyle = 'rgba(130,130,130,0.34)';
        rctx.beginPath(); rctx.arc(x, y, rad, 0, Math.PI * 2); rctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.06)';
        ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
      }
      this.addGrain(ctx, S, S, 0.068, 83);
      this.addGrain(bctx, S, S, 0.18, 85);
    }

    const out = {
      map: this.cfg(new THREE.CanvasTexture(c), { isColor: true }),
      roughnessMap: this.cfg(new THREE.CanvasTexture(r), { isColor: false }),
      bumpMap: this.cfg(new THREE.CanvasTexture(b), { isColor: false }),
    };
    this.cache.set(key, out);
    return out;
  }

  getContactShadowTexture() {
    if (this.cache.has('ao_skirt')) return this.cache.get('ao_skirt');
    const S = 128;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.14, S / 2, S / 2, S * 0.5);
    g.addColorStop(0, 'rgba(6,8,10,0.82)');
    g.addColorStop(0.54, 'rgba(8,10,12,0.48)');
    g.addColorStop(0.8, 'rgba(10,12,14,0.18)');
    g.addColorStop(1, 'rgba(10,12,14,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    this.cache.set('ao_skirt', tex);
    return tex;
  }

  getSmokePuffTexture() {
    if (this.cache.has('smoke_puff')) return this.cache.get('smoke_puff');
    const S = 96;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const blobs = [
      [S * 0.5, S * 0.5, S * 0.42, 0.72],
      [S * 0.36, S * 0.44, S * 0.28, 0.48],
      [S * 0.64, S * 0.48, S * 0.27, 0.45],
      [S * 0.52, S * 0.62, S * 0.26, 0.42],
    ];
    for (const [bx, by, br, alpha] of blobs) {
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      g.addColorStop(0, `rgba(255,255,255,${alpha})`);
      g.addColorStop(0.55, `rgba(242,240,236,${alpha * 0.45})`);
      g.addColorStop(1, 'rgba(235,235,235,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.cache.set('smoke_puff', tex);
    return tex;
  }

  getLampPoolTexture() {
    if (this.cache.has('lamp_pool')) return this.cache.get('lamp_pool');
    const S = 128;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.48);
    g.addColorStop(0, 'rgba(255,216,138,0.92)');
    g.addColorStop(0.45, 'rgba(255,190,104,0.38)');
    g.addColorStop(1, 'rgba(255,180,90,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.cache.set('lamp_pool', tex);
    return tex;
  }

  getPorchGlowTexture() {
    if (this.cache.has('porch_glow')) return this.cache.get('porch_glow');
    const S = 96;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.48);
    g.addColorStop(0, 'rgba(255,226,168,0.92)');
    g.addColorStop(0.4, 'rgba(255,188,108,0.42)');
    g.addColorStop(1, 'rgba(255,160,72,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.cache.set('porch_glow', tex);
    return tex;
  }

  getPoolGlowTexture() {
    if (this.cache.has('pool_glow')) return this.cache.get('pool_glow');
    const S = 96;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.5);
    g.addColorStop(0, 'rgba(110,235,255,0.95)');
    g.addColorStop(0.48, 'rgba(34,200,245,0.48)');
    g.addColorStop(1, 'rgba(14,165,233,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.cache.set('pool_glow', tex);
    return tex;
  }

  getWaterNormalMap() {
    if (this.cache.has('water_n')) return this.cache.get('water_n');
    const S = 256;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    const h = new Float32Array(S * S);
    // Multi-directional non-harmonic ripples + tileable organic noise avoid diagonal sunset striping
    const wave = (u, v, fu, fv, amp, ph) =>
      Math.sin(u * fu + v * fv + ph) * amp;
    const tileNoise = (gx, gy, freq, seed) => {
      const fx = gx * freq;
      const fy = gy * freq;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = fx - ix;
      const ty = fy - iy;
      const ux = tx * tx * (3 - 2 * tx);
      const uy = ty * ty * (3 - 2 * ty);
      const wrap = (n) => ((n % freq) + freq) % freq;
      const a = hash2(wrap(ix) + seed, wrap(iy) + seed * 1.7);
      const b = hash2(wrap(ix + 1) + seed, wrap(iy) + seed * 1.7);
      const c = hash2(wrap(ix) + seed, wrap(iy + 1) + seed * 1.7);
      const d = hash2(wrap(ix + 1) + seed, wrap(iy + 1) + seed * 1.7);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };
    for (let y = 0; y < S; y++) {
      const ny = y / S;
      const v = ny * Math.PI * 2;
      for (let x = 0; x < S; x++) {
        const nx = x / S;
        const u = nx * Math.PI * 2;
        h[y * S + x] =
          (tileNoise(nx, ny, 8, 13.7) - 0.5) * 0.42 +
          (tileNoise(nx, ny, 16, 41.2) - 0.5) * 0.26 +
          (tileNoise(nx, ny, 32, 79.5) - 0.5) * 0.12 +
          wave(u, v, 2, -1, 0.12, 0.4) +
          wave(u, v, -3, 2, 0.10, 1.9) +
          wave(u, v, 1, 4, 0.08, 3.1) +
          wave(u, v, 5, -4, 0.06, 0.8) +
          wave(u, v, -6, -3, 0.05, 2.5);
      }
    }
    const str = 1.65;
    for (let y = 0; y < S; y++) {
      const yp = (y + 1) % S; const ym = (y - 1 + S) % S;
      for (let x = 0; x < S; x++) {
        const xp = (x + 1) % S; const xm = (x - 1 + S) % S;
        const dx = (h[y * S + xp] - h[y * S + xm]) * str;
        const dy = (h[yp * S + x] - h[ym * S + x]) * str;
        const len = Math.hypot(dx, dy, 1);
        const i = (y * S + x) * 4;
        img.data[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
        img.data[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
        img.data[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = this.cfg(new THREE.CanvasTexture(c), { isColor: false, rx: 1, ry: 1 });
    this.cache.set('water_n', tex);
    return tex;
  }

  getRoadTextures(type) {
    const key = `rd_${type.id}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const W = 512, H = 512;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const rc = document.createElement('canvas'); rc.width = W; rc.height = H;
    const rctx = rc.getContext('2d');
    const bc = document.createElement('canvas'); bc.width = W; bc.height = H;
    const bctx = bc.getContext('2d');

    rctx.fillStyle = '#dadada'; rctx.fillRect(0, 0, W, H);
    bctx.fillStyle = '#808080'; bctx.fillRect(0, 0, W, H);

    const dash = (x, w, col, d = 60, g = 60) => {
      ctx.fillStyle = col;
      for (let y = 0; y < H; y += d + g) ctx.fillRect(x - w / 2, y, w, d);
    };
    const solid = (x, w, col) => {
      ctx.fillStyle = col; ctx.fillRect(x - w / 2, 0, w, H);
    };
    const asphaltBase = (baseCol, seed) => {
      ctx.fillStyle = baseCol; ctx.fillRect(0, 0, W, H);
      // Aggregate stone grain & tire polish oil stains
      for (let i = 0; i < 240; i++) {
        const x = hash2(i, seed) * W;
        const w = 3 + hash2(i, seed + 3) * 16;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.065)';
        ctx.fillRect(x, 0, w, H);
      }
      // Oil drips / tar patches
      for (let i = 0; i < 18; i++) {
        const x = 40 + hash2(i, seed + 17) * (W - 80);
        const y = hash2(i, seed + 23) * H;
        const rad = 8 + hash2(i, seed + 29) * 16;
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, 'rgba(12,14,18,0.28)'); g.addColorStop(1, 'rgba(12,14,18,0)');
        ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        rctx.fillStyle = 'rgba(155,155,155,0.35)';
        rctx.beginPath(); rctx.arc(x, y, rad * 0.65, 0, Math.PI * 2); rctx.fill();
      }
      // Subtle sealed tar cracks for lived-in weathered asphalt
      ctx.strokeStyle = 'rgba(10,12,15,0.34)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 6; i++) {
        let cx = 48 + hash2(i, seed + 41) * (W - 96);
        let cy = hash2(i, seed + 47) * H;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let s = 0; s < 5; s++) {
          cx += (hash2(i * 11 + s, seed + 53) - 0.5) * 28;
          cy += 16 + hash2(i * 13 + s, seed + 59) * 22;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
      // Subtle aggregate bump texture
      this.addGrain(bctx, W, H, 0.16, seed + 5);
    };
    const sidewalk = (x0, sw) => {
      ctx.fillStyle = '#c2c5c7'; ctx.fillRect(x0, 0, sw, H);
      ctx.fillStyle = '#90979e'; ctx.fillRect(x0 === 0 ? sw - 6 : x0, 0, 6, H);
      ctx.fillStyle = 'rgba(65,70,76,0.38)';
      bctx.fillStyle = '#555555';
      for (let y = 0; y < H; y += 64) {
        ctx.fillRect(x0, y, sw, 2);
        bctx.fillRect(x0, y, sw, 3);
      }
      rctx.fillStyle = '#ececec'; rctx.fillRect(x0, 0, sw, H);
    };

    const swPx = (type.sidewalkWidth / type.roadWidth) * W;
    const medPx = (type.medianWidth / type.roadWidth) * W;

    if (type.textureKind === 'mud') {
      ctx.fillStyle = '#8b623f'; ctx.fillRect(0, 0, W, H);
      [0.24, 0.34, 0.66, 0.76].forEach((f) => {
        const x = W * f;
        const g = ctx.createLinearGradient(x - 16, 0, x + 16, 0);
        g.addColorStop(0, 'rgba(64,40,22,0)'); g.addColorStop(0.5, 'rgba(58,34,18,0.48)'); g.addColorStop(1, 'rgba(64,40,22,0)');
        ctx.fillStyle = g; ctx.fillRect(x - 16, 0, 32, H);
        bctx.fillStyle = '#4f4f4f'; bctx.fillRect(x - 10, 0, 20, H);
        rctx.fillStyle = '#aeaeae'; rctx.fillRect(x - 10, 0, 20, H);
      });
      for (let i = 0; i < 420; i++) {
        const x = hash2(i, 41) * W; const y = hash2(i, 73) * H;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(176,142,108,0.48)' : 'rgba(64,42,24,0.36)';
        ctx.beginPath(); ctx.arc(x, y, 1.5 + hash2(i, 19) * 3.2, 0, Math.PI * 2); ctx.fill();
      }
      this.addGrain(ctx, W, H, 0.08, 11); this.addGrain(bctx, W, H, 0.16, 12);
    } else if (type.textureKind === 'asphalt2') {
      asphaltBase('#2c3138', 2);
      ctx.fillStyle = '#4f5450'; ctx.fillRect(0, 0, 24, H); ctx.fillRect(W - 24, 0, 24, H);
      solid(34, 6.5, '#f1f5f9'); solid(W - 34, 6.5, '#f1f5f9'); dash(W / 2, 8.5, '#f8fafc', 58, 70);
      rctx.fillStyle = '#c4c4c4'; rctx.fillRect(24, 0, W - 48, H);
      this.addGrain(ctx, W, H, 0.06, 22);
    } else if (type.textureKind === 'concrete2') {
      ctx.fillStyle = '#9aa1a8'; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
        ctx.fillRect(swPx, i * 128, W - swPx * 2, 128);
        ctx.fillStyle = 'rgba(42,48,56,0.52)'; ctx.fillRect(swPx, i * 128, W - swPx * 2, 3);
        bctx.fillStyle = '#404040'; bctx.fillRect(swPx, i * 128, W - swPx * 2, 4);
      }
      solid(swPx + 14, 6.5, '#f8fafc'); solid(W - swPx - 14, 6.5, '#f8fafc'); dash(W / 2, 7.5, '#f8fafc', 64, 64);
      sidewalk(0, swPx); sidewalk(W - swPx, swPx);
      this.addGrain(ctx, W, H, 0.052, 33);
    } else if (type.textureKind === 'four_lane') {
      asphaltBase('#262b32', 4);
      const span = W - swPx * 2;
      solid(swPx + 10, 5.5, '#f1f5f9'); solid(W - swPx - 10, 5.5, '#f1f5f9');
      dash(swPx + span * 0.25, 5.5, '#f8fafc', 56, 72); dash(swPx + span * 0.75, 5.5, '#f8fafc', 56, 72);
      solid(W / 2 - 6, 5.5, '#f59e0b'); solid(W / 2 + 6, 5.5, '#f59e0b');
      [0.125, 0.375, 0.625, 0.875].forEach((f) => { rctx.fillStyle = '#a8a8a8'; rctx.fillRect(swPx + span * f - 18, 0, 36, H); });
      sidewalk(0, swPx); sidewalk(W - swPx, swPx);
      this.addGrain(ctx, W, H, 0.055, 44);
    } else if (type.textureKind === 'six_lane') {
      asphaltBase('#23282f', 6);
      const span = (W - swPx * 2 - medPx) / 2;
      const lm = swPx + span, rs = lm + medPx;
      solid(swPx + 8, 4.5, '#f1f5f9'); dash(swPx + span / 3, 4.5, '#f8fafc', 56, 72); dash(swPx + span * 2 / 3, 4.5, '#f8fafc', 56, 72); solid(lm - 6, 4.5, '#f59e0b');
      solid(rs + 6, 4.5, '#f59e0b'); dash(rs + span / 3, 4.5, '#f8fafc', 56, 72); dash(rs + span * 2 / 3, 4.5, '#f8fafc', 56, 72); solid(W - swPx - 8, 4.5, '#f1f5f9');
      ctx.fillStyle = '#5c7244'; ctx.fillRect(lm, 0, medPx, H);
      sidewalk(0, swPx); sidewalk(W - swPx, swPx);
      this.addGrain(ctx, W, H, 0.052, 55);
    } else if (type.textureKind === 'eight_lane') {
      asphaltBase('#20252c', 8);
      const span = (W - swPx * 2 - medPx) / 2;
      const lm = swPx + span, rs = lm + medPx;
      solid(swPx + 6, 4, '#f1f5f9'); dash(swPx + span * 0.25, 4, '#f8fafc', 54, 74); dash(swPx + span * 0.5, 4, '#f8fafc', 54, 74); solid(swPx + span * 0.75, 4, '#f8fafc'); solid(lm - 5, 4.5, '#f59e0b');
      solid(rs + 5, 4.5, '#f59e0b'); solid(rs + span * 0.25, 4, '#f8fafc'); dash(rs + span * 0.5, 4, '#f8fafc', 54, 74); dash(rs + span * 0.75, 4, '#f8fafc', 54, 74); solid(W - swPx - 6, 4, '#f1f5f9');
      ctx.fillStyle = '#52693e'; ctx.fillRect(lm, 0, medPx, H);
      sidewalk(0, swPx); sidewalk(W - swPx, swPx);
      this.addGrain(ctx, W, H, 0.048, 66);
    } else {
      asphaltBase('#1b1f26', 9);
      const sh = 24, span = (W - sh * 2 - medPx) / 2, lm = sh + span, rs = lm + medPx;
      ctx.fillStyle = '#2a2f37'; ctx.fillRect(0, 0, sh, H); ctx.fillRect(W - sh, 0, sh, H);
      solid(sh + 5, 5.5, '#f8fafc'); solid(lm - 5, 5.5, '#f59e0b'); solid(rs + 5, 5.5, '#f59e0b'); solid(W - sh - 5, 5.5, '#f8fafc');
      dash(sh + span / 3, 5, '#f8fafc', 76, 52); dash(sh + span * 2 / 3, 5, '#f8fafc', 76, 52);
      dash(rs + span / 3, 5, '#f8fafc', 76, 52); dash(rs + span * 2 / 3, 5, '#f8fafc', 76, 52);
      ctx.fillStyle = '#8b929a'; ctx.fillRect(lm, 0, medPx, H);
      rctx.fillStyle = '#a4a4a4'; rctx.fillRect(sh, 0, W - sh * 2, H);
      this.addGrain(ctx, W, H, 0.044, 77);
    }

    const out = {
      map: this.cfg(new THREE.CanvasTexture(c), { isColor: true }),
      roughnessMap: this.cfg(new THREE.CanvasTexture(rc), { isColor: false }),
      bumpMap: this.cfg(new THREE.CanvasTexture(bc), { isColor: false }),
    };
    this.cache.set(key, out);
    return out;
  }

  getCrosswalkTexture() {
    if (this.cache.has('xwalk')) return this.cache.get('xwalk');
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 64);
    ctx.fillStyle = 'rgba(245, 247, 250, 0.9)';
    for (let x = 6; x < 122; x += 16) ctx.fillRect(x, 8, 9, 48);
    const tex = this.cfg(new THREE.CanvasTexture(c), { isColor: true });
    this.cache.set('xwalk', tex);
    return tex;
  }

  getFacadeTextures(kind, baseHex, cols = 4, rows = 4, seedVariant = 0) {
    const sv = Math.abs(seedVariant | 0) % 4;
    const key = `fac_${kind}_${baseHex}_${cols}_${rows}_${sv}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const W = 256, H = 256;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const m = document.createElement('canvas'); m.width = W; m.height = H;
    const mctx = m.getContext('2d');
    const r = document.createElement('canvas'); r.width = W; r.height = H;
    const rctx = r.getContext('2d');
    const em = document.createElement('canvas'); em.width = W; em.height = H;
    const ectx = em.getContext('2d');
    const bp = document.createElement('canvas'); bp.width = W; bp.height = H;
    const bctx = bp.getContext('2d');

    ctx.fillStyle = baseHex; ctx.fillRect(0, 0, W, H);
    mctx.fillStyle = '#080808'; mctx.fillRect(0, 0, W, H); // low metalness walls
    rctx.fillStyle = '#dcdcdc'; rctx.fillRect(0, 0, W, H); // matte masonry/stucco
    ectx.fillStyle = '#000000'; ectx.fillRect(0, 0, W, H); // pure black walls at night
    bctx.fillStyle = '#808080'; bctx.fillRect(0, 0, W, H); // neutral bump base

    // Plaster/stucco mottling & masonry courses before windows so glass stays crisp
    if (kind === 'house' || kind === 'brick') {
      const mottleCount = kind === 'house' ? 120 : 85;
      for (let i = 0; i < mottleCount; i++) {
        const px = hash2(i * 3.1, sv * 17 + baseHex.charCodeAt(1)) * W;
        const py = hash2(i * 5.7, cols * 11 + sv * 23) * H;
        const pr = 10 + hash2(i, 71 + sv) * 26;
        const mg = ctx.createRadialGradient(px, py, 0, px, py, pr);
        const light = i % 2 === 0;
        mg.addColorStop(0, light ? 'rgba(255,250,242,0.065)' : 'rgba(28,24,20,0.065)');
        mg.addColorStop(1, light ? 'rgba(255,250,242,0)' : 'rgba(28,24,20,0)');
        ctx.fillStyle = mg;
        ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);

        rctx.fillStyle = light ? 'rgba(232,232,232,0.22)' : 'rgba(196,196,196,0.22)';
        rctx.beginPath();
        rctx.arc(px, py, pr * 0.75, 0, Math.PI * 2);
        rctx.fill();
      }
      ctx.fillStyle = kind === 'brick' ? 'rgba(0,0,0,0.085)' : 'rgba(0,0,0,0.032)';
      bctx.fillStyle = kind === 'brick' ? '#666666' : '#747474';
      const stepY = kind === 'brick' ? 10 : 16;
      for (let y = 0; y < H; y += stepY) {
        ctx.fillRect(0, y, W, 1);
        bctx.fillRect(0, y, W, 1);
      }
      if (kind === 'brick') {
        for (let y = 0; y < H; y += stepY) {
          const off = (Math.floor(y / stepY) % 2) * 12;
          for (let x = off; x < W; x += 24) {
            ctx.fillRect(x, y, 1, stepY);
          }
        }
      }
      // Subtle stucco plaster grain on wall background
      this.addGrain(ctx, W, H, kind === 'house' ? 0.058 : 0.048, cols * 17 + rows * 7 + sv);
      this.addGrain(bctx, W, H, kind === 'house' ? 0.14 : 0.12, cols * 29 + rows + sv);
    } else if (kind === 'industrial') {
      for (let x = 0; x < W; x += 8) {
        ctx.fillStyle = x % 16 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.10)';
        ctx.fillRect(x, 0, 4, H);
        bctx.fillStyle = x % 16 === 0 ? '#969696' : '#6c6c6c';
        bctx.fillRect(x, 0, 4, H);
      }
      mctx.fillStyle = '#686868'; mctx.fillRect(0, 0, W, H);
      rctx.fillStyle = '#969696'; rctx.fillRect(0, 0, W, H);
      this.addGrain(ctx, W, H, 0.036, cols * 11 + sv);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      for (let row = 0; row < rows; row++) {
        const y = (row / rows) * H;
        ctx.fillRect(0, y, W, 5);
        bctx.fillStyle = '#6c6c6c';
        bctx.fillRect(0, y, W, 4);
      }
      this.addGrain(ctx, W, H, 0.022, cols * 7 + rows + sv);
    }

    const cellW = W / cols;
    const cellH = H / rows;
    const padX = kind === 'glass' ? cellW * 0.08 : cellW * 0.22;
    const padY = kind === 'glass' ? cellH * 0.12 : cellH * 0.24;

    for (let row = 0; row < rows; row++) {
      // Cluster bias so adjacent windows on the same floor often share occupancy state
      const floorBias = hash2(row * 19 + sv * 31, cols + baseHex.charCodeAt(1)) * 0.24 - 0.10;
      for (let col = 0; col < cols; col++) {
        if (kind === 'industrial' && row < rows - 1) continue;
        const wx = col * cellW + padX;
        const wy = row * cellH + padY;
        const ww = cellW - padX * 2;
        const wh = cellH - padY * 2;

        // Muted architectural window trim + stone sill + subtle inner reveal (no flat black holes)
        ctx.fillStyle = kind === 'glass' ? 'rgba(66, 74, 84, 0.72)' : 'rgba(92, 92, 90, 0.58)';
        ctx.fillRect(wx - 2.5, wy - 2.5, ww + 5, wh + 4.5);
        // Lighter protruding bottom sill & subtle drop shadow under sill
        ctx.fillStyle = 'rgba(20, 22, 26, 0.28)';
        ctx.fillRect(wx - 3, wy + wh + 2, ww + 6, 2.5);
        ctx.fillStyle = kind === 'glass' ? 'rgba(176, 184, 192, 0.55)' : 'rgba(218, 212, 200, 0.80)';
        ctx.fillRect(wx - 3.5, wy + wh + 0.5, ww + 7, 2.5);
        // Thin recessed reveal shadow around glass edge
        ctx.fillStyle = 'rgba(20, 24, 30, 0.42)';
        ctx.fillRect(wx - 1, wy - 1, ww + 2, wh + 2);
        bctx.fillStyle = '#585858';
        bctx.fillRect(wx - 1, wy - 1, ww + 2, wh + 2);

        const hVal = hash2(
          col * 7 + row * 17 + sv * 43 + baseHex.charCodeAt(1),
          cols * 5 + rows * 11 + sv * 13
        );
        const hTone = hash2(col * 13 + sv * 7, row * 23 + baseHex.charCodeAt(2 % baseHex.length));
        const litProb = kind === 'glass' ? 0.40 : 0.46;
        const lit = hVal + floorBias > litProb;

        const wg = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        if (lit && hTone > 0.34) {
          wg.addColorStop(0, '#5a6f82');
          wg.addColorStop(0.58, '#b5a07d');
          wg.addColorStop(1, '#2b3949');
        } else {
          wg.addColorStop(0, '#58748f');
          wg.addColorStop(0.5, '#33485e');
          wg.addColorStop(1, '#1e2c3d');
        }
        ctx.fillStyle = wg;
        ctx.fillRect(wx, wy, ww, wh);

        // Soft top curtain / sash shade inside unlit daylight glass
        if (!lit && hTone > 0.62) {
          ctx.fillStyle = 'rgba(218, 212, 202, 0.14)';
          ctx.fillRect(wx, wy, ww, wh * 0.32);
        }

        // Mullion divider & subtle horizontal transom
        ctx.fillStyle = 'rgba(222,224,224,0.40)';
        ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
        if (kind !== 'glass' && wh > 18) {
          ctx.fillStyle = 'rgba(222,224,224,0.28)';
          ctx.fillRect(wx, wy + wh * 0.48, ww, 1.5);
        }

        // Moderate-high metalness & low roughness for natural sky reflections
        mctx.fillStyle = '#c8c8c8';
        mctx.fillRect(wx, wy, ww, wh);
        rctx.fillStyle = '#2d2d2d';
        rctx.fillRect(wx, wy, ww, wh);

        // Soft natural night window glow: warm domestic cream/amber, occasional muted cool office light
        if (lit) {
          const eg = ectx.createLinearGradient(wx, wy, wx, wy + wh);
          if (kind === 'glass' && hTone < 0.24) {
            eg.addColorStop(0, '#b5cce0');
            eg.addColorStop(0.65, '#7294b3');
            eg.addColorStop(1, '#314459');
          } else if (hTone > 0.72) {
            eg.addColorStop(0, '#eeddb8');
            eg.addColorStop(0.62, '#ccad78');
            eg.addColorStop(1, '#6f552e');
          } else if (hTone > 0.45) {
            eg.addColorStop(0, '#e5c690');
            eg.addColorStop(0.65, '#b8894c');
            eg.addColorStop(1, '#5d3f1e');
          } else {
            // Subtle dim bedside / hallway glow for realism
            eg.addColorStop(0, '#b39568');
            eg.addColorStop(0.7, '#755a34');
            eg.addColorStop(1, '#362714');
          }
          ectx.fillStyle = eg;
          ectx.fillRect(wx + 1, wy + 1, Math.max(1, ww - 2), Math.max(1, wh - 2));
          // Occasional half-drawn blind shadow for authentic lived-in rooms
          if (hTone > 0.36 && hTone < 0.60) {
            ectx.fillStyle = 'rgba(0,0,0,0.52)';
            ectx.fillRect(wx + 1, wy + 1, Math.max(1, ww - 2), Math.max(1, wh * (0.28 + (hVal * 0.2))));
          }
          ectx.fillStyle = '#000000';
          ectx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
          if (kind !== 'glass' && wh > 18) {
            ectx.fillRect(wx, wy + wh * 0.48, ww, 1.5);
          }
        }
      }
    }

    // Stronger soft AO vertical gradient near base of walls + top parapet overhang shadow
    const baseAo = ctx.createLinearGradient(0, H * 0.68, 0, H);
    baseAo.addColorStop(0, 'rgba(8,10,14,0)');
    baseAo.addColorStop(0.55, 'rgba(8,10,14,0.22)');
    baseAo.addColorStop(1, 'rgba(6,8,12,0.56)');
    ctx.fillStyle = baseAo;
    ctx.fillRect(0, H * 0.68, W, H * 0.32);

    const topAo = ctx.createLinearGradient(0, 0, 0, H * 0.10);
    topAo.addColorStop(0, 'rgba(6,8,12,0.24)');
    topAo.addColorStop(1, 'rgba(8,10,14,0)');
    ctx.fillStyle = topAo;
    ctx.fillRect(0, 0, W, H * 0.10);

    const out = {
      map: this.cfg(new THREE.CanvasTexture(c), { isColor: true }),
      metalnessMap: this.cfg(new THREE.CanvasTexture(m), { isColor: false }),
      roughnessMap: this.cfg(new THREE.CanvasTexture(r), { isColor: false }),
      emissiveMap: this.cfg(new THREE.CanvasTexture(em), { isColor: true }),
      bumpMap: this.cfg(new THREE.CanvasTexture(bp), { isColor: false }),
    };
    this.cache.set(key, out);
    return out;
  }

  getIntersectionTexture(type) {
    const key = `int_${type.id}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const S = 128;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    const r = document.createElement('canvas'); r.width = S; r.height = S;
    const rctx = r.getContext('2d');
    const b = document.createElement('canvas'); b.width = S; b.height = S;
    const bctx = b.getContext('2d');
    const fills = { mud: '#7f5737', asphalt: '#2c3138', concrete: '#9aa1a8', four_lane: '#262b32', six_lane: '#23282f', eight_lane: '#20252c', highway: '#1b1f26' };
    ctx.fillStyle = fills[type.id] || '#262b32';
    ctx.fillRect(0, 0, S, S);
    rctx.fillStyle = '#cfcfcf'; rctx.fillRect(0, 0, S, S);
    bctx.fillStyle = '#808080'; bctx.fillRect(0, 0, S, S);
    const wear = ctx.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S * 0.45);
    wear.addColorStop(0, 'rgba(10,12,16,0.22)'); wear.addColorStop(1, 'rgba(10,12,16,0)');
    ctx.fillStyle = wear; ctx.fillRect(0, 0, S, S);
    const rWear = rctx.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S * 0.42);
    rWear.addColorStop(0, 'rgba(150,150,150,0.45)'); rWear.addColorStop(1, 'rgba(207,207,207,0)');
    rctx.fillStyle = rWear; rctx.fillRect(0, 0, S, S);
    this.addGrain(ctx, S, S, 0.055, 91);
    this.addGrain(bctx, S, S, 0.16, 97);
    const out = {
      map: this.cfg(new THREE.CanvasTexture(c), { isColor: true }),
      roughnessMap: this.cfg(new THREE.CanvasTexture(r), { isColor: false }),
      bumpMap: this.cfg(new THREE.CanvasTexture(b), { isColor: false }),
    };
    this.cache.set(key, out);
    return out;
  }
}
