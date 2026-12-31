import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { IS_SOFTWARE_GL } from "./config";

export class AssetManager {
  constructor() {
    this.loader = new GLTFLoader();
    this.overrides = new Map(); // slot -> { template, fileName, targetHeight }
  }

  has(slot) { return this.overrides.has(slot); }

  getFileName(slot) {
    const entry = this.overrides.get(slot);
    return entry ? entry.fileName : null;
  }

  normalizeModel(rawScene, targetHeight, targetFootprint = null) {
    const wrapper = new THREE.Group();
    const model = rawScene.clone(true);
    wrapper.add(model);

    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(0.001, size.y);
    let scale = targetHeight / maxDim;
    if (targetFootprint && Math.max(size.x, size.z) * scale > targetFootprint * 1.15) {
      scale = (targetFootprint * 1.15) / Math.max(0.001, Math.max(size.x, size.z));
    }

    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = !IS_SOFTWARE_GL;
        obj.receiveShadow = true;
        obj.userData.isSharedAsset = true;
      }
    });
    return wrapper;
  }

  loadFile(slot, file, targetHeight) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      this.loader.load(
        url,
        (gltf) => {
          URL.revokeObjectURL(url);
          const normalized = this.normalizeModel(gltf.scene, targetHeight);
          this.overrides.set(slot, { template: normalized, fileName: file.name, targetHeight });
          resolve(this.overrides.get(slot));
        },
        undefined,
        (err) => {
          URL.revokeObjectURL(url);
          reject(err || new Error('Failed to parse GLB/GLTF'));
        }
      );
    });
  }

  clone(slot, targetFootprint = null) {
    const entry = this.overrides.get(slot);
    if (!entry) return null;
    const c = entry.template.clone(true);
    if (targetFootprint) {
      const b = new THREE.Box3().setFromObject(c);
      const sz = new THREE.Vector3(); b.getSize(sz);
      const fp = Math.max(sz.x, sz.z);
      if (fp > targetFootprint * 1.15) {
        const s = (targetFootprint * 1.05) / fp;
        c.scale.multiplyScalar(s);
      }
    }
    return c;
  }

  clear(slot) {
    this.overrides.delete(slot);
  }
}

export class UtilityIconFactory {
  constructor() {
    this.mats = {
      road: new THREE.SpriteMaterial({ map: this.makeTex('road'), depthTest: false, transparent: true, opacity: 0.92 }),
      power: new THREE.SpriteMaterial({ map: this.makeTex('power'), depthTest: false, transparent: true, opacity: 0.92 }),
      water: new THREE.SpriteMaterial({ map: this.makeTex('water'), depthTest: false, transparent: true, opacity: 0.92 }),
    };
  }

  makeTex(kind) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);

    // Muted dark-slate circular indicator with subtle hairline ring
    ctx.beginPath(); ctx.arc(64, 64, 48, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)'; ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = kind === 'road' ? 'rgba(203, 213, 225, 0.58)'
      : kind === 'power' ? 'rgba(214, 177, 114, 0.62)'
        : 'rgba(137, 184, 204, 0.62)';
    ctx.stroke();

    if (kind === 'road') {
      // Minimal perspective road trapezoid + dashed center line + subtle slash
      ctx.beginPath();
      ctx.moveTo(49, 40);
      ctx.lineTo(79, 40);
      ctx.lineTo(90, 90);
      ctx.lineTo(38, 90);
      ctx.closePath();
      ctx.fillStyle = 'rgba(148, 163, 184, 0.34)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.72)';
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(226, 232, 240, 0.82)';
      ctx.lineWidth = 4;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(64, 46);
      ctx.lineTo(64, 86);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = 'rgba(217, 119, 6, 0.82)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(39, 89);
      ctx.lineTo(89, 39);
      ctx.stroke();
    } else if (kind === 'power') {
      const s = 1.05;
      ctx.beginPath();
      ctx.moveTo(64 + 6 * s, 64 - 28 * s);
      ctx.lineTo(64 - 16 * s, 64 + 4 * s);
      ctx.lineTo(64 - 1 * s, 64 + 4 * s);
      ctx.lineTo(64 - 8 * s, 64 + 28 * s);
      ctx.lineTo(64 + 16 * s, 64 - 4 * s);
      ctx.lineTo(64 + 1 * s, 64 - 4 * s);
      ctx.closePath();
      ctx.fillStyle = '#d6b172';
      ctx.fill();
    } else {
      const s = 1.05;
      ctx.beginPath();
      ctx.moveTo(64, 64 - 26 * s);
      ctx.bezierCurveTo(64 + 20 * s, 64 - 2 * s, 64 + 22 * s, 64 + 24 * s, 64, 64 + 26 * s);
      ctx.bezierCurveTo(64 - 22 * s, 64 + 24 * s, 64 - 20 * s, 64 - 2 * s, 64, 64 - 26 * s);
      ctx.closePath();
      ctx.fillStyle = '#89b8cc';
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  createSprite(kind, yHeight) {
    const mat = this.mats[kind] || this.mats.power;
    const sp = new THREE.Sprite(mat);
    sp.scale.set(4.1, 4.1, 1);
    sp.position.set(0, yHeight, 0);
    sp.renderOrder = 30;
    sp.userData.isUtilityBadge = true;
    return sp;
  }
}
