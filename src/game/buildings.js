import * as THREE from "three";
import { IS_SOFTWARE_GL, _mat4, _quat, _v3a, _v3b, _yAxis } from "./config";
import { seededRng } from "./terrain";

// Exact structural solid footprint bounds synced directly with 3D mesh foundations/aprons.
// Visual AO shadow skirts (aoMargin) are strictly separated from hard collision extents.
export const STRUCTURE_FOOTPRINTS = {
  hut:                { w: 8.6,  d: 8.6,  aoMargin: 2.8 },
  house:              { w: 10.6, d: 10.6, aoMargin: 3.0 },
  townhouse:          { w: 11.4, d: 10.6, aoMargin: 3.0 },
  apartment:          { w: 12.2, d: 11.4, aoMargin: 3.2 },
  mixed_use_plaza:    { w: 13.4, d: 12.6, aoMargin: 3.2 },
  villa:              { w: 15.6, d: 14.0, aoMargin: 3.2 },
  skyscraper:         { w: 14.0, d: 14.0, aoMargin: 3.2 },
  small_shop:         { w: 11.2, d: 11.0, aoMargin: 3.0 },
  office_block:       { w: 14.0, d: 13.0, aoMargin: 3.2 },
  shopping_mall:      { w: 24.0, d: 20.0, aoMargin: 3.4 },
  workshop:           { w: 12.0, d: 11.0, aoMargin: 3.0 },
  factory:            { w: 14.0, d: 12.2, aoMargin: 3.2 },
  clean_tech_factory: { w: 16.0, d: 13.6, aoMargin: 3.2 },
  wind_turbine:       { w: 7.6,  d: 7.6,  aoMargin: 2.6 },
  power_plant:        { w: 24.0, d: 20.0, aoMargin: 3.4 },
  solar_plant:        { w: 18.6, d: 14.6, aoMargin: 3.0 },
  water_tower:        { w: 7.2,  d: 7.2,  aoMargin: 2.4 }, // elevated tank dia 7.2m (steel legs span 4.64m)
  water_pump:         { w: 12.6, d: 11.0, aoMargin: 3.0 }, // pump hall + intake pipes extent
  recycling_center:   { w: 15.0, d: 12.5, aoMargin: 3.0 },
  tech_depot:         { w: 16.0, d: 13.0, aoMargin: 3.2 },
  primary_school:     { w: 16.0, d: 13.0, aoMargin: 3.2 },
  high_school:        { w: 18.0, d: 14.5, aoMargin: 3.2 },
  college:            { w: 20.0, d: 16.0, aoMargin: 3.2 },
  university:         { w: 26.0, d: 20.0, aoMargin: 3.4 },
  clinic:             { w: 14.0, d: 12.0, aoMargin: 3.0 },
  major_hospital:     { w: 24.0, d: 19.0, aoMargin: 3.4 },
  police_kiosk:       { w: 7.0,  d: 7.0,  aoMargin: 1.8 },
  police_station:     { w: 14.0, d: 12.0, aoMargin: 3.0 },
  police_hq:          { w: 20.0, d: 16.0, aoMargin: 3.2 },
  fire_station:       { w: 14.0, d: 12.0, aoMargin: 3.0 },
  fire_hq:            { w: 20.0, d: 16.0, aoMargin: 3.2 },
  library:            { w: 16.0, d: 14.0, aoMargin: 3.2 },
  city_hall:          { w: 22.0, d: 18.0, aoMargin: 3.4 },
  clock_tower_plaza:  { w: 14.0, d: 14.0, aoMargin: 3.0 },
  riverfront_pier:    { w: 14.0, d: 16.0, aoMargin: 2.6 },
  tourist_spot:       { w: 21.2, d: 21.2, aoMargin: 3.2 }, // circular plaza dia 21.2m
  roundabout:         { w: 19.0, d: 19.0, aoMargin: 2.2 },
  bus_stop:           { w: 5.0,  d: 2.3,  aoMargin: 0.8 },
  bus_depot:          { w: 18.0, d: 14.0, aoMargin: 3.2 },
  tram_stop:          { w: 9.0,  d: 2.6,  aoMargin: 1.0 },
  train_station:      { w: 24.0, d: 18.0, aoMargin: 3.4 },
  forest_cluster:     { w: 11.0, d: 11.0, aoMargin: 2.2 },
  garden:             { w: 11.4, d: 11.4, aoMargin: 2.2 },
  city_park:          { w: 17.4, d: 15.4, aoMargin: 2.4 },
  sports_stadium:     { w: 33.2, d: 25.2, aoMargin: 3.2 }, // stone apron 33.2x25.2m enclosing outer bowl (32.65x23.41m)
};

export function getStructuralFootprint(def) {
  if (!def) return { w: 10, d: 10, aoMargin: 3.0 };
  const spec = def.id ? STRUCTURE_FOOTPRINTS[def.id] : null;
  if (spec) return spec;
  return { w: def.w ?? 10, d: def.d ?? 10, aoMargin: 3.0 };
}

export function getStructureUpkeep(def) {
  if (!def) return 0;
  const base = Number.isFinite(def.upkeep) ? def.upkeep : 0;
  // Mild maintenance surcharge on large recreational/civic venues so overbuilding strains cashflow
  if (def.id === 'sports_stadium') return Math.round(base);
  return Math.max(0, Math.round(base));
}

// Deterministic hash seed derived from rounded grid coordinates + structure/zone ID
// so every lot gets unique micro-detail combinations that persist identically on reload.
export function computeLotSeed(x, z, idStr = '') {
  const gx = Math.round((Number(x) || 0) * 2) | 0;
  const gz = Math.round((Number(z) || 0) * 2) | 0;
  let h = (Math.imul(gx, 374761393) + Math.imul(gz, 668265263)) | 0;
  const s = String(idStr || '');
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 1274126177);
  }
  h = (h ^ (h >>> 16)) >>> 0;
  return (h % 999983) + 1;
}

export class BuildingVariantFactory {
  constructor(textures, assetManager = null, windUniforms = null) {
    this.textures = textures;
    this.assets = assetManager;
    this.windUniforms = windUniforms;
    this._geoCache = new Map();
    this._facadeCache = new Map();
    this._emissiveMats = [];
    this._floodMats = [];
    this.duskFactor = 0;

    this.aoMat = new THREE.MeshBasicMaterial({
      map: this.textures.getContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.68,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.aoDiscGeo = new THREE.PlaneGeometry(1, 1);
    this.aoDiscGeo.rotateX(-Math.PI / 2);

    const concreteTex = this.textures.getConcreteTextures();
    const membraneTex = this.textures.getRoofTextures('membrane');
    const terracottaTex = this.textures.getRoofTextures('terracotta');
    const shingleTex = this.textures.getRoofTextures('shingle');

    this.plinthMat = new THREE.MeshStandardMaterial({
      color: 0x868b90, map: concreteTex.map, roughnessMap: concreteTex.roughnessMap, bumpMap: concreteTex.bumpMap,
      bumpScale: 0.09, roughness: 1.0, metalness: 0.04,
    });
    this.roofDarkMat = new THREE.MeshStandardMaterial({
      color: 0x363d46, map: membraneTex.map, roughnessMap: membraneTex.roughnessMap, bumpMap: membraneTex.bumpMap,
      bumpScale: 0.06, roughness: 1.0, metalness: 0.12,
    });
    this.roofTerracotta = new THREE.MeshStandardMaterial({
      color: 0x8d4f38, map: terracottaTex.map, roughnessMap: terracottaTex.roughnessMap, bumpMap: terracottaTex.bumpMap,
      bumpScale: 0.10, roughness: 1.0,
    });
    this.shingleMatA = new THREE.MeshStandardMaterial({
      color: 0x6b4536, map: shingleTex.map, roughnessMap: shingleTex.roughnessMap, bumpMap: shingleTex.bumpMap,
      bumpScale: 0.08, roughness: 1.0,
    });
    this.shingleMatB = new THREE.MeshStandardMaterial({
      color: 0x414b55, map: shingleTex.map, roughnessMap: shingleTex.roughnessMap, bumpMap: shingleTex.bumpMap,
      bumpScale: 0.08, roughness: 1.0,
    });
    this.shingleMatC = new THREE.MeshStandardMaterial({
      color: 0x5c5247, map: shingleTex.map, roughnessMap: shingleTex.roughnessMap, bumpMap: shingleTex.bumpMap,
      bumpScale: 0.08, roughness: 1.0,
    });
    this.steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.34, metalness: 0.78, envMapIntensity: 1.18 });
    this.tinMat = new THREE.MeshStandardMaterial({ color: 0x7c868e, roughness: 0.48, metalness: 0.62, envMapIntensity: 1.08 });
    this.awnMats = [0x2563eb, 0xd97706, 0x059669, 0xb91c1c, 0x7c3aed, 0x0f766e]
      .map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.65 }));
    this.carMats = [0xdde3ea, 0x364a63, 0x8e2f2f, 0x2f5a44, 0x2b3038, 0xb59c6a]
      .map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.35, metalness: 0.42 }));
    this.dockDoorMat = new THREE.MeshStandardMaterial({ color: 0xcbd1d8, roughness: 0.55, metalness: 0.32 });
    this.scaffoldMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5, metalness: 0.6 });
    this.hedgeMat = new THREE.MeshStandardMaterial({ color: 0x425c35, roughness: 0.92, flatShading: true });
    this.leafMats = [0x3d5c32, 0x4d6c3a, 0x5e7640]
      .map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.88, flatShading: true }));
    if (this.windUniforms && this.windUniforms.uWindTime) {
      for (let i = 0; i < this.leafMats.length; i++) {
        const amp = 0.16 + (i % 3) * 0.04;
        const m = this.leafMats[i];
        m.onBeforeCompile = (shader) => {
          shader.uniforms.uWindTime = this.windUniforms.uWindTime;
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uWindTime;')
            .replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
              float swayMask = smoothstep(-0.9, 1.2, transformed.y);
              vec4 wRef = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
              #ifdef USE_INSTANCING
                vec3 iRef = instanceMatrix[3].xyz;
                wRef.x += iRef.x;
                wRef.z += iRef.z;
              #endif
              transformed.x += sin(uWindTime * 1.5 + wRef.x * 0.14 + wRef.z * 0.11) * ${amp.toFixed(2)} * swayMask;
              transformed.z += cos(uWindTime * 1.15 + wRef.z * 0.15 + wRef.x * 0.07) * ${(amp * 0.55).toFixed(2)} * swayMask;`
            );
        };
      }
    }
    this.yardMat = new THREE.MeshStandardMaterial({ color: 0x55643b, roughness: 0.96 });
    this.turfMatA = new THREE.MeshStandardMaterial({ color: 0x2d7a3e, roughness: 0.94 });
    this.turfMatB = new THREE.MeshStandardMaterial({ color: 0x388e47, roughness: 0.94 });
    this.flowerMats = [0xf472b6, 0xfacc15, 0xc084fc, 0xfb7185]
      .map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.84, flatShading: true }));
    this.pathStoneMat = new THREE.MeshStandardMaterial({ color: 0xc2b9a7, roughness: 0.92 });
    this.seatTierMatA = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.72 });
    this.seatTierMatB = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.78 });
    this.floodLampMat = new THREE.MeshStandardMaterial({
      color: 0xfefce8,
      emissive: new THREE.Color(0xfff1c2),
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    this._floodMats.push(this.floodLampMat);
    this.parkGlowMat = new THREE.MeshBasicMaterial({
      map: this.textures.getLampPoolTexture(),
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.stadiumGlowMat = new THREE.MeshBasicMaterial({
      map: this.textures.getLampPoolTexture(),
      color: 0xfff4d4,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.forestTrunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 2.2, 5);
    this.forestTrunkGeo.translate(0, 1.1, 0);
    this.forestPineLoGeo = new THREE.ConeGeometry(1.7, 2.8, 6);
    this.forestPineLoGeo.translate(0, 2.8, 0);
    this.forestPineHiGeo = new THREE.ConeGeometry(1.22, 2.3, 6);
    this.forestPineHiGeo.translate(0, 4.3, 0);
    this.forestDecGeo = new THREE.DodecahedronGeometry(1.52, 0);
    this.forestDecGeo.translate(0, 3.25, 0);
    this.fenceMat = new THREE.MeshStandardMaterial({ color: 0xc9c1b4, roughness: 0.9 });
    this.glassMat = new THREE.MeshStandardMaterial({ color: 0x3c6991, roughness: 0.12, metalness: 0.88, envMapIntensity: 1.5 });
    this.whiteMat = new THREE.MeshStandardMaterial({ color: 0xd6d2c9, roughness: 0.86, metalness: 0.02 });
    this.creamMat = new THREE.MeshStandardMaterial({ color: 0xe1d6c1, roughness: 0.86 });
    this.sageMat = new THREE.MeshStandardMaterial({ color: 0x9eb09e, roughness: 0.86 });
    this.slateMat = new THREE.MeshStandardMaterial({ color: 0x626b75, roughness: 0.8 });
    this.redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
    this.blueMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45, metalness: 0.25 });
    this.amberMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5, metalness: 0.3 });
    this.purpleMat = new THREE.MeshStandardMaterial({ color: 0x9333ea, roughness: 0.42, metalness: 0.3 });
    this.goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.3, metalness: 0.75 });
    this.greenMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85 });
    this.woodMat = new THREE.MeshStandardMaterial({ color: 0x765036, roughness: 0.92 });
    this.rustMat = new THREE.MeshStandardMaterial({ color: 0x875542, roughness: 0.88, metalness: 0.2 });
    this.solarMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.20, metalness: 0.76, envMapIntensity: 1.4 });
    this.waterTankMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.32, metalness: 0.42, envMapIntensity: 1.2 });
    this.heliYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.65 });

    // Dusk-aware glow & architectural micro-detail shared materials (zero real PointLights)
    this.porchGlowMat = new THREE.MeshBasicMaterial({
      map: this.textures.getPorchGlowTexture(),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.poolGlowMat = new THREE.MeshBasicMaterial({
      map: this.textures.getPoolGlowTexture(),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.poolWaterMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      roughness: 0.08,
      metalness: 0.28,
      emissive: new THREE.Color(0x06b6d4),
      emissiveIntensity: 0.0,
      envMapIntensity: 1.5,
    });
    this.beaconGlowMat = new THREE.MeshStandardMaterial({
      color: 0xff5555,
      emissive: new THREE.Color(0xff3b30),
      emissiveIntensity: 0.15,
      roughness: 0.25,
    });
    this.bollardMat = new THREE.MeshStandardMaterial({ color: 0x3b424b, roughness: 0.42, metalness: 0.72 });
    this.balconyRailMat = new THREE.MeshStandardMaterial({
      color: 0x8db4ce, roughness: 0.14, metalness: 0.65, transparent: true, opacity: 0.72, envMapIntensity: 1.3,
    });
    this.hedgeTrimMat = new THREE.MeshStandardMaterial({ color: 0x3c6332, roughness: 0.9, flatShading: true });
    this.trimPalette = [0xd8d0c3, 0x8f9aa6, 0x9e8c72, 0xe6e9ec]
      .map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.68, metalness: 0.12 }));

    this.picketPostGeo = new THREE.BoxGeometry(0.14, 0.72, 0.14);
    this.balconySlabGeo = new THREE.BoxGeometry(2.35, 0.2, 0.96);
    this.balconyRailGeo = new THREE.BoxGeometry(2.35, 0.56, 0.09);
    this.bollardGeo = new THREE.CylinderGeometry(0.1, 0.12, 0.85, 6);
    this.bollardGeo.translate(0, 0.425, 0);
    this.beaconBulbGeo = new THREE.SphereGeometry(0.24, 6, 5);
    this.acUnitGeo = new THREE.BoxGeometry(0.76, 0.42, 0.62);

    // Track factory-owned shared resources so disposal of individual buildings never frees shared caches
    this._sharedGeos = new Set([
      this.aoDiscGeo, this.forestTrunkGeo, this.forestPineLoGeo, this.forestPineHiGeo, this.forestDecGeo,
      this.picketPostGeo, this.balconySlabGeo, this.balconyRailGeo, this.bollardGeo, this.beaconBulbGeo, this.acUnitGeo,
    ]);
    this._sharedMats = new Set();
    for (const val of Object.values(this)) {
      if (val && val.isMaterial) this._sharedMats.add(val);
      else if (Array.isArray(val)) {
        for (const item of val) {
          if (item && item.isMaterial) this._sharedMats.add(item);
        }
      }
    }
    this._measureBox = new THREE.Box3();
  }

  setDusk(k) {
    this.duskFactor = k;
    const ei = k * 0.66;
    for (const m of this._emissiveMats) m.emissiveIntensity = ei;
    const fi = 0.22 + k * 1.35;
    for (const m of this._floodMats) m.emissiveIntensity = fi;
    this.parkGlowMat.opacity = 0.08 + k * 0.36;
    this.stadiumGlowMat.opacity = k * 0.48;
    this.porchGlowMat.opacity = k * 0.40;
    this.poolGlowMat.opacity = k * 0.42;
    this.poolWaterMat.emissiveIntensity = k * 0.45;
    this.beaconGlowMat.emissiveIntensity = 0.15 + k * 1.35;
  }

  boxGeo(w, h, d) {
    const k = `b:${w.toFixed(2)}:${h.toFixed(2)}:${d.toFixed(2)}`;
    if (!this._geoCache.has(k)) {
      const geo = new THREE.BoxGeometry(w, h, d);
      this._geoCache.set(k, geo);
      this._sharedGeos.add(geo);
    }
    return this._geoCache.get(k);
  }

  cylGeo(rt, rb, h, seg = 10) {
    const k = `c:${rt.toFixed(2)}:${rb.toFixed(2)}:${h.toFixed(2)}:${seg}`;
    if (!this._geoCache.has(k)) {
      const geo = new THREE.CylinderGeometry(rt, rb, h, seg);
      this._geoCache.set(k, geo);
      this._sharedGeos.add(geo);
    }
    return this._geoCache.get(k);
  }

  coneGeo(r, h, seg = 4) {
    const k = `cn:${r.toFixed(2)}:${h.toFixed(2)}:${seg}`;
    if (!this._geoCache.has(k)) {
      const geo = new THREE.ConeGeometry(r, h, seg);
      this._geoCache.set(k, geo);
      this._sharedGeos.add(geo);
    }
    return this._geoCache.get(k);
  }

  facadeMat(kind, hex, cols, rows, seedVariant = 0) {
    const sv = Math.abs(seedVariant | 0) % 4;
    const k = `${kind}:${hex}:${cols}:${rows}:${sv}`;
    if (this._facadeCache.has(k)) return this._facadeCache.get(k);
    const tex = this.textures.getFacadeTextures(kind, hex, cols, rows, sv);
    const mat = new THREE.MeshStandardMaterial({
      map: tex.map,
      metalnessMap: tex.metalnessMap,
      roughnessMap: tex.roughnessMap,
      bumpMap: tex.bumpMap,
      bumpScale: kind === 'glass' ? 0.015 : 0.045,
      emissive: new THREE.Color(0xffdfa8),
      emissiveMap: tex.emissiveMap,
      emissiveIntensity: this.duskFactor * 0.66,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.15,
    });
    this._facadeCache.set(k, mat);
    this._sharedMats.add(mat);
    this._emissiveMats.push(mat);
    return mat;
  }

  getZoneSlot(zone, level) {
    if (zone === 'R') return level === 1 ? 'house' : level === 2 ? 'apartment' : 'skyscraper';
    if (zone === 'C') return level === 1 ? 'small_shop' : level === 2 ? 'office_block' : 'skyscraper';
    return 'factory';
  }

  createScaffolding(w, d, h) {
    const g = new THREE.Group();
    this.addFoundation(g, w, d);
    const postGeo = this.boxGeo(0.28, h, 0.28);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = new THREE.Mesh(postGeo, this.scaffoldMat);
        p.position.set(sx * (w * 0.42), h / 2, sz * (d * 0.42));
        p.castShadow = !IS_SOFTWARE_GL;
        g.add(p);
      }
    }
    const deck = new THREE.Mesh(this.boxGeo(w * 0.88, 0.25, d * 0.88), this.scaffoldMat);
    deck.position.y = h * 0.45;
    g.add(deck);
    const core = new THREE.Mesh(this.boxGeo(w * 0.65, h * 0.72, d * 0.65), this.plinthMat);
    core.position.y = h * 0.36;
    core.castShadow = !IS_SOFTWARE_GL;
    g.add(core);
    return g;
  }

  // Flat soft radial contact-shadow disc (reuses single shared geometry + material)
  addContactPad(g, x, z, radius, y = 0.055) {
    const pad = new THREE.Mesh(this.aoDiscGeo, this.aoMat);
    pad.position.set(x, y, z);
    pad.scale.set(radius * 2, 1, radius * 2);
    g.add(pad);
  }

  // Soft rectangular ground-contact AO skirt placed just above the yard/plaza surface
  addBaseAO(g, x, z, bw, bd, y = 0.175, margin = 1.65) {
    const skirt = new THREE.Mesh(this.aoDiscGeo, this.aoMat);
    skirt.position.set(x, y, z);
    skirt.scale.set(bw + margin, 1, bd + margin);
    g.add(skirt);
  }

  // Grounded concrete pad + curb lip + soft radial AO contact shadow plane
  addFoundation(g, w, d, aoMargin = 3.2) {
    const f = new THREE.Mesh(this.boxGeo(w, 4.2, d), this.plinthMat);
    f.position.y = -2.0;
    f.receiveShadow = true;
    g.add(f);
    const lip = new THREE.Mesh(this.boxGeo(w + 0.35, 0.22, d + 0.35), this.roofDarkMat);
    lip.position.y = 0.04;
    lip.receiveShadow = true;
    g.add(lip);
    const ao = new THREE.Mesh(this.aoDiscGeo, this.aoMat);
    ao.position.y = 0.052;
    ao.scale.set(w + aoMargin, 1, d + aoMargin);
    g.add(ao);
  }

  addRooftopDetails(g, w, d, yTop, seed) {
    const rng = seededRng(seed + 19);
    // Tight stepped parapet cornice rim + dark roof membrane inset
    const rim = new THREE.Mesh(this.boxGeo(w + 0.36, 0.36, d + 0.36), this.slateMat);
    rim.position.y = yTop + 0.16;
    rim.castShadow = !IS_SOFTWARE_GL;
    g.add(rim);
    const cap = new THREE.Mesh(this.boxGeo(w + 0.48, 0.11, d + 0.48), this.roofDarkMat);
    cap.position.y = yTop + 0.36;
    g.add(cap);
    const pad = new THREE.Mesh(this.boxGeo(Math.max(1, w - 0.55), 0.1, Math.max(1, d - 0.55)), this.roofDarkMat);
    pad.position.y = yTop + 0.32;
    pad.receiveShadow = true;
    g.add(pad);

    const acCount = 1 + Math.floor(rng() * 2);
    for (let i = 0; i < acCount; i++) {
      const aw = 0.52 + rng() * 0.36;
      const ah = 0.30 + rng() * 0.16;
      const ad = 0.46 + rng() * 0.26;
      const ac = new THREE.Mesh(this.boxGeo(aw, ah, ad), this.slateMat);
      ac.position.set((rng() - 0.5) * w * 0.42, yTop + 0.36 + ah * 0.5, (rng() - 0.5) * d * 0.42);
      ac.castShadow = !IS_SOFTWARE_GL;
      g.add(ac);
    }
    const flip = rng() > 0.5 ? 1 : -1;
    if (rng() > 0.34 && w >= 9.0 && d >= 7.5) {
      const mw = Math.min(w * 0.22, 2.2);
      const md = Math.min(d * 0.20, 1.9);
      const mh = 0.78;
      const mech = new THREE.Mesh(this.boxGeo(mw, mh, md), this.slateMat);
      mech.position.set(flip * (rng() - 0.5) * w * 0.18, yTop + 0.36 + mh * 0.5, -d * 0.16);
      mech.castShadow = !IS_SOFTWARE_GL;
      const mCap = new THREE.Mesh(this.boxGeo(mw + 0.12, 0.1, md + 0.12), this.roofDarkMat);
      mCap.position.set(mech.position.x, yTop + 0.36 + mh + 0.04, mech.position.z);
      g.add(mech, mCap);
    }
    if (rng() > 0.48 && w >= 8.2 && d >= 7.0) {
      const tx = flip * w * 0.22;
      const tz = -d * 0.20;
      const tank = new THREE.Mesh(this.cylGeo(0.38, 0.42, 0.85, 10), this.woodMat);
      tank.position.set(tx, yTop + 0.36 + 0.425, tz);
      const tCap = new THREE.Mesh(this.coneGeo(0.48, 0.28, 10), this.roofDarkMat);
      tCap.position.set(tx, yTop + 0.36 + 0.99, tz);
      g.add(tank, tCap);
    }
    if (rng() > 0.52) {
      const sw = Math.min(2.2, w * 0.32);
      const sd = Math.min(1.35, d * 0.24);
      const sp = new THREE.Mesh(this.boxGeo(sw, 0.1, sd), this.solarMat);
      sp.position.set(-flip * w * 0.20, yTop + 0.58, d * 0.14);
      sp.rotation.x = 0.24;
      g.add(sp);
    }
    if (rng() > 0.64 && w >= 8.5 && d >= 6.5) {
      const sky = new THREE.Mesh(this.boxGeo(w * 0.20, 0.24, d * 0.20), this.glassMat);
      sky.position.set(-flip * w * 0.12, yTop + 0.48, 0);
      g.add(sky);
    }
  }

  addYardTree(g, x, z, s = 1, seed = 1, padY = 0.19) {
    this.addContactPad(g, x, z, 1.55 * s, padY);
    const trunk = new THREE.Mesh(this.cylGeo(0.14 * s, 0.22 * s, 1.8 * s, 5), this.woodMat);
    trunk.position.set(x, 0.9 * s, z);
    const crown = new THREE.Mesh(
      this.cylGeo(0.05 * s, 1.15 * s, 2.5 * s, 6),
      this.leafMats[Math.abs(seed) % this.leafMats.length]
    );
    crown.position.set(x, 2.75 * s, z);
    crown.castShadow = !IS_SOFTWARE_GL;
    g.add(trunk, crown);
  }

  addParkedCar(g, x, z, yaw, seed) {
    const cg = new THREE.Group();
    const pm = this.carMats[Math.abs(seed) % this.carMats.length];
    const hull = new THREE.Mesh(this.boxGeo(1.5, 0.5, 3.2), pm);
    hull.position.y = 0.4; hull.castShadow = !IS_SOFTWARE_GL;
    const cab = new THREE.Mesh(this.boxGeo(1.3, 0.45, 1.55), this.glassMat);
    cab.position.set(0, 0.82, -0.15);
    cg.add(hull, cab);
    cg.position.set(x, 0.1, z);
    cg.rotation.y = yaw;
    g.add(cg);
  }

  addYardFence(g, w, d) {
    const fw = w - 0.5, fd = d - 0.5;
    const back = new THREE.Mesh(this.boxGeo(fw, 0.55, 0.16), this.fenceMat);
    back.position.set(0, 0.35, -fd / 2);
    const sideL = new THREE.Mesh(this.boxGeo(0.16, 0.55, fd), this.fenceMat);
    sideL.position.set(-fw / 2, 0.35, 0);
    const sideR = new THREE.Mesh(this.boxGeo(0.16, 0.55, fd), this.fenceMat);
    sideR.position.set(fw / 2, 0.35, 0);
    g.add(back, sideL, sideR);
  }

  // Batched perimeter fence posts (single InstancedMesh) OR low manicured hedges
  addHedgeOrFence(g, w, d, style = 'fence', padY = 0.17) {
    const fw = w - 0.48;
    const fd = d - 0.48;
    if (style === 'hedge') {
      const b = new THREE.Mesh(this.boxGeo(fw, 0.62, 0.46), this.hedgeTrimMat);
      b.position.set(0, padY + 0.3, -fd / 2);
      const l = new THREE.Mesh(this.boxGeo(0.46, 0.62, fd), this.hedgeTrimMat);
      l.position.set(-fw / 2, padY + 0.3, 0);
      const r = new THREE.Mesh(this.boxGeo(0.46, 0.62, fd), this.hedgeTrimMat);
      r.position.set(fw / 2, padY + 0.3, 0);
      g.add(b, l, r);
      return;
    }
    this.addYardFence(g, w, d);
    const step = 1.65;
    const posts = [];
    const nX = Math.max(2, Math.floor(fw / step));
    const nZ = Math.max(2, Math.floor(fd / step));
    for (let i = 0; i <= nX; i++) posts.push([-fw / 2 + (i / nX) * fw, -fd / 2]);
    for (let i = 1; i <= nZ; i++) {
      posts.push([-fw / 2, -fd / 2 + (i / nZ) * fd]);
      posts.push([fw / 2, -fd / 2 + (i / nZ) * fd]);
    }
    const inst = new THREE.InstancedMesh(this.picketPostGeo, this.whiteMat, posts.length);
    _quat.identity();
    _v3b.set(1, 1, 1);
    for (let i = 0; i < posts.length; i++) {
      _v3a.set(posts[i][0], padY + 0.34, posts[i][1]);
      _mat4.compose(_v3a, _quat, _v3b);
      inst.setMatrixAt(i, _mat4);
    }
    inst.computeBoundingSphere();
    g.add(inst);
  }

  // Reflective backyard/villa swimming pool with stone coping & dusk underwater cyan glow
  addBackyardPool(g, x, z, w = 3.8, d = 2.3, padY = 0.17) {
    const patio = new THREE.Mesh(this.boxGeo(w + 0.72, 0.1, d + 0.72), this.pathStoneMat);
    patio.position.set(x, padY, z);
    patio.receiveShadow = true;
    const water = new THREE.Mesh(this.boxGeo(w, 0.11, d), this.poolWaterMat);
    water.position.set(x, padY + 0.03, z);
    const glow = new THREE.Mesh(this.aoDiscGeo, this.poolGlowMat);
    glow.position.set(x, padY + 0.12, z);
    glow.scale.set(w * 1.45, 1, d * 1.45);
    g.add(patio, water, glow);
  }

  // Front porch steps, gate piers, warm doorway glow pool (no real PointLight)
  addPorchAndGate(g, x, z, width = 1.9, padY = 0.17, glowScale = 3.2) {
    const step1 = new THREE.Mesh(this.boxGeo(width, 0.18, 0.85), this.pathStoneMat);
    step1.position.set(x, padY + 0.05, z);
    const postL = new THREE.Mesh(this.boxGeo(0.24, 0.92, 0.24), this.whiteMat);
    postL.position.set(x - width * 0.56, padY + 0.44, z + 0.45);
    const postR = new THREE.Mesh(this.boxGeo(0.24, 0.92, 0.24), this.whiteMat);
    postR.position.set(x + width * 0.56, padY + 0.44, z + 0.45);
    const glow = new THREE.Mesh(this.aoDiscGeo, this.porchGlowMat);
    glow.position.set(x, padY + 0.09, z + 0.2);
    glow.scale.set(glowScale, 1, glowScale);
    g.add(step1, postL, postR, glow);
  }

  // Batched extruded 3D balconies + glass balustrades (2 draw calls total per building)
  addBalconyGrid(g, floors, cols, zFace, faceW, yStart, yStep, dirZ = 1) {
    const total = floors * cols;
    if (total <= 0) return;
    const slabs = new THREE.InstancedMesh(this.balconySlabGeo, this.plinthMat, total);
    const rails = new THREE.InstancedMesh(this.balconyRailGeo, this.balconyRailMat, total);
    _quat.identity();
    _v3b.set(1, 1, 1);
    let idx = 0;
    for (let fl = 0; fl < floors; fl++) {
      const y = yStart + fl * yStep;
      for (let c = 0; c < cols; c++) {
        const bx = cols === 1 ? 0 : ((c / (cols - 1)) - 0.5) * (faceW - 3.0);
        _v3a.set(bx, y, zFace + dirZ * 0.46);
        _mat4.compose(_v3a, _quat, _v3b);
        slabs.setMatrixAt(idx, _mat4);
        _v3a.set(bx, y + 0.34, zFace + dirZ * 0.89);
        _mat4.compose(_v3a, _quat, _v3b);
        rails.setMatrixAt(idx, _mat4);
        idx++;
      }
    }
    slabs.computeBoundingSphere();
    rails.computeBoundingSphere();
    g.add(slabs, rails);
  }

  // Crisp alternating striped shopfront awning
  addStripedAwning(g, x, y, z, width, depth, matA, matB, rotY = 0) {
    const ag = new THREE.Group();
    const stripes = Math.max(4, Math.round(width / 1.15));
    const sw = width / stripes;
    for (let i = 0; i < stripes; i++) {
      const s = new THREE.Mesh(this.boxGeo(sw + 0.01, 0.22, depth), i % 2 === 0 ? matA : matB);
      s.position.set(-width / 2 + sw * (i + 0.5), 0, 0);
      ag.add(s);
    }
    ag.position.set(x, y, z);
    ag.rotation.y = rotY;
    ag.rotation.x = 0.22;
    g.add(ag);
  }

  // Plaza entrance bollards batched via a single InstancedMesh
  addBollardRow(g, positions, y = 0.16) {
    if (!positions || positions.length === 0) return;
    const inst = new THREE.InstancedMesh(this.bollardGeo, this.bollardMat, positions.length);
    _quat.identity();
    _v3b.set(1, 1, 1);
    for (let i = 0; i < positions.length; i++) {
      _v3a.set(positions[i][0], y, positions[i][1]);
      _mat4.compose(_v3a, _quat, _v3b);
      inst.setMatrixAt(i, _mat4);
    }
    inst.computeBoundingSphere();
    g.add(inst);
  }

  // Small rooftop aviation warning beacon (glows warmly red at dusk)
  addAviationBeacon(g, x, y, z) {
    const bulb = new THREE.Mesh(this.beaconBulbGeo, this.beaconGlowMat);
    bulb.position.set(x, y, z);
    g.add(bulb);
  }

  addHelipad(g, x, y, z) {
    const pad = new THREE.Mesh(this.cylGeo(2.8, 2.8, 0.22, 14), this.roofDarkMat);
    pad.position.set(x, y, z);
    const h1 = new THREE.Mesh(this.boxGeo(0.32, 0.08, 1.9), this.heliYellow);
    h1.position.set(x - 0.65, y + 0.14, z);
    const h2 = new THREE.Mesh(this.boxGeo(0.32, 0.08, 1.9), this.heliYellow);
    h2.position.set(x + 0.65, y + 0.14, z);
    const h3 = new THREE.Mesh(this.boxGeo(1.5, 0.08, 0.3), this.heliYellow);
    h3.position.set(x, y + 0.14, z);
    g.add(pad, h1, h2, h3);
  }

  createBuilding(zone, level, seed = 1) {
    const slot = this.getZoneSlot(zone, level);
    if (this.assets && this.assets.has(slot)) {
      const g = new THREE.Group();
      this.addFoundation(g, 10.8, 10.8);
      g.add(this.assets.clone(slot, 10.6));
      return g;
    }
    if (zone === 'R') {
      if (level === 1) return this.createStructureMesh(Math.abs(seed) % 3 === 0 ? 'townhouse' : 'house', seed);
      if (level === 2) return this.createStructureMesh(Math.abs(seed) % 4 === 0 ? 'townhouse' : 'apartment', seed);
      return this.createStructureMesh('skyscraper', seed);
    }
    if (zone === 'C') {
      if (level === 1) return this.createStructureMesh('small_shop', seed);
      if (level === 2) return this.createStructureMesh(Math.abs(seed) % 3 === 0 ? 'mixed_use_plaza' : 'office_block', seed);
      return this.createStructureMesh('skyscraper', seed + 1);
    }
    if (level === 1 && Math.abs(seed) % 2 === 0) return this.createStructureMesh('workshop', seed, level);
    if (level >= 3 && Math.abs(seed) % 2 === 0) return this.createStructureMesh('clean_tech_factory', seed, level);
    return this.createStructureMesh('factory', seed, level);
  }

  createStructureMesh(id, seed = 1, levelOverride = 1) {
    if (this.assets && this.assets.has(id)) {
      const g = new THREE.Group();
      this.addFoundation(g, 10.5, 10.5);
      g.add(this.assets.clone(id));
      return g;
    }
    if (id === 'bus_stop' || id === 'tram_stop' || id === 'train_station') {
      return this.createTransitStop(id);
    }

    const g = new THREE.Group();
    const rng = seededRng(seed * 31 + id.length * 17 + levelOverride * 7);
    const v = Math.floor(rng() * 100);
    const sv = Math.abs(v) % 4;
    const origFacadeMat = this.facadeMat.bind(this);
    const facadeMat = (kind, hex, cols, rows) => origFacadeMat(kind, hex, cols, rows, sv);
    const trimMat = this.trimPalette[v % this.trimPalette.length];
    const { whiteMat, creamMat, sageMat, slateMat, redMat, blueMat, amberMat, purpleMat, goldMat, greenMat, woodMat, rustMat, tinMat, solarMat, waterTankMat } = this;

    if (id === 'hut') {
      // 4 Variants: Tin Shed / Clay Cottage / Stilt Shack / Plastered Bungalow
      this.addFoundation(g, 8.6, 8.6);
      const yard = new THREE.Mesh(this.boxGeo(8.6, 0.14, 8.6), this.yardMat);
      yard.position.y = 0.07; yard.receiveShadow = true; g.add(yard);
      const variant = v % 4;
      if (variant === 0) {
        const body = new THREE.Mesh(this.boxGeo(5.0, 2.7, 4.4), woodMat);
        body.position.set(0, 1.4, -0.4); body.castShadow = !IS_SOFTWARE_GL; g.add(body);
        const roof = new THREE.Mesh(this.boxGeo(5.8, 0.22, 5.2), rustMat);
        roof.position.set(0, 2.95, -0.4); roof.rotation.x = 0.18; g.add(roof);
      } else if (variant === 1) {
        const body = new THREE.Mesh(this.boxGeo(5.4, 2.8, 4.8), creamMat);
        body.position.set(0, 1.45, -0.3); body.castShadow = !IS_SOFTWARE_GL; g.add(body);
        const roof = new THREE.Mesh(this.coneGeo(4.1, 1.85, 4), this.roofTerracotta);
        roof.rotation.y = Math.PI / 4; roof.position.set(0, 3.7, -0.3); roof.castShadow = !IS_SOFTWARE_GL; g.add(roof);
      } else if (variant === 2) {
        // Stilt shack
        for (const sx of [-1.8, 1.8]) for (const sz of [-1.6, 1.0]) {
          const p = new THREE.Mesh(this.cylGeo(0.14, 0.16, 1.4, 5), woodMat);
          p.position.set(sx, 0.7, sz); g.add(p);
        }
        const body = new THREE.Mesh(this.boxGeo(4.8, 2.6, 4.0), sageMat);
        body.position.set(0, 2.65, -0.3); body.castShadow = !IS_SOFTWARE_GL; g.add(body);
        const roof = new THREE.Mesh(this.boxGeo(5.6, 0.22, 4.8), tinMat);
        roof.position.set(0, 4.1, -0.3); roof.rotation.z = -0.14; g.add(roof);
      } else {
        const body = new THREE.Mesh(this.boxGeo(5.8, 2.8, 4.2), whiteMat);
        body.position.set(0, 1.45, -0.8); body.castShadow = !IS_SOFTWARE_GL; g.add(body);
        const porch = new THREE.Mesh(this.boxGeo(5.6, 0.2, 1.8), woodMat);
        porch.position.set(0, 0.2, 2.0); g.add(porch);
        const roof = new THREE.Mesh(this.boxGeo(6.4, 0.22, 6.2), this.shingleMatA);
        roof.position.set(0, 3.05, 0.1); roof.rotation.x = 0.08; g.add(roof);
      }
      const door = new THREE.Mesh(this.boxGeo(0.95, 1.85, 0.12), this.roofDarkMat);
      door.position.set(-0.6, variant === 2 ? 2.25 : 0.95, 1.85); g.add(door);
      const win = new THREE.Mesh(this.boxGeo(1.0, 0.85, 0.12), this.glassMat);
      win.position.set(1.2, variant === 2 ? 2.65 : 1.55, 1.85); g.add(win);
      this.addBaseAO(g, 0, -0.35, 5.4, 4.2, 0.165, 1.2);
      this.addPorchAndGate(g, -0.6, 2.55, 1.5, 0.15, 2.8);
      if (rng() > 0.35) this.addYardTree(g, -2.9, 2.6, 0.72, seed);
      if (rng() > 0.5) {
        const planter = new THREE.Mesh(this.boxGeo(1.1, 0.38, 0.55), woodMat);
        planter.position.set(1.6, 0.32, 2.35);
        const shrub = new THREE.Mesh(this.boxGeo(0.92, 0.3, 0.42), this.hedgeTrimMat);
        shrub.position.set(1.6, 0.6, 2.35);
        g.add(planter, shrub);
      }

    } else if (id === 'house') {
      // 5 Variants with deterministic X-offset mirroring (never negative scale!), pitched vs flat roofs & wider palettes
      this.addFoundation(g, 10.6, 10.6);
      const yard = new THREE.Mesh(this.boxGeo(10.6, 0.16, 10.6), this.yardMat);
      yard.position.y = 0.08; yard.receiveShadow = true; g.add(yard);
      const mx = (v >> 1) % 2 === 0 ? 1 : -1;
      const wallPal = ['#e5dcc9', '#d6dde2', '#d2b89e', '#b9c6b8', '#cbbdb5', '#d9d3c7', '#c7d3dc', '#dfd0c2'];
      const mat = facadeMat('house', wallPal[v % wallPal.length], 2 + (v % 2), 1 + (v % 2));
      const roofMat = [this.shingleMatA, this.shingleMatB, this.shingleMatC, this.roofTerracotta][v % 4];
      const variant = v % 5;

      if (variant === 0) {
        // Gabled suburban
        const body = new THREE.Mesh(this.boxGeo(6.4, 3.8, 5.6), mat);
        body.position.set(mx * -0.4, 2.0, -0.9); body.castShadow = !IS_SOFTWARE_GL; g.add(body);
        this.addBaseAO(g, mx * -0.4, -0.9, 6.4, 5.6, 0.175);
        const roof = new THREE.Mesh(this.coneGeo(4.8, 2.5, 4), roofMat);
        roof.rotation.y = Math.PI / 4; roof.scale.set(1.08, 1, 0.96); roof.position.set(mx * -0.4, 5.1, -0.9); roof.castShadow = !IS_SOFTWARE_GL; g.add(roof);
        const chim = new THREE.Mesh(this.boxGeo(0.58, 1.7, 0.58), this.shingleMatA); chim.position.set(mx * 1.4, 5.2, -1.6); g.add(chim);
      } else if (variant === 1) {
        // Flat-roof modern stacked box (textured stucco upper floor, optional low solar panel)
        const b1 = new THREE.Mesh(this.boxGeo(7.6, 3.2, 6.2), mat);
        b1.position.set(0, 1.7, -0.6); b1.castShadow = !IS_SOFTWARE_GL; g.add(b1);
        this.addBaseAO(g, 0, -0.6, 7.6, 6.2, 0.175);
        const upperPal = ['#cbc4b8', '#b8c0c4', '#b9ae9e', '#aeb7af'];
        const b2 = new THREE.Mesh(this.boxGeo(5.0, 2.9, 4.8), facadeMat('house', upperPal[v % upperPal.length], 2, 1));
        b2.position.set(mx * -1.1, 4.65, -0.9); b2.castShadow = !IS_SOFTWARE_GL; g.add(b2);
        const slab = new THREE.Mesh(this.boxGeo(8.0, 0.22, 6.6), this.roofDarkMat);
        slab.position.set(0, 3.32, -0.6); g.add(slab);
        const cap = new THREE.Mesh(this.boxGeo(5.24, 0.16, 5.04), this.roofDarkMat);
        cap.position.set(mx * -1.1, 6.16, -0.9); g.add(cap);
        if (rng() > 0.45) {
          const sp = new THREE.Mesh(this.boxGeo(2.0, 0.1, 1.25), solarMat);
          sp.position.set(mx * -1.1, 6.32, -0.9); sp.rotation.x = 0.22; g.add(sp);
        } else if (rng() > 0.45) {
          const tank = new THREE.Mesh(this.cylGeo(0.30, 0.30, 0.52, 8), this.slateMat);
          tank.position.set(mx * -2.2, 6.50, -1.8); g.add(tank);
        }
      } else if (variant === 2) {
        // L-shaped duplex
        const main = new THREE.Mesh(this.boxGeo(7.6, 4.1, 4.6), mat);
        main.position.set(0, 2.15, -1.8); main.castShadow = !IS_SOFTWARE_GL; g.add(main);
        const wing = new THREE.Mesh(this.boxGeo(3.8, 3.6, 4.2), mat);
        wing.position.set(mx * -1.9, 1.9, 1.6); wing.castShadow = !IS_SOFTWARE_GL; g.add(wing);
        this.addBaseAO(g, 0, -1.8, 7.6, 4.6, 0.175);
        this.addBaseAO(g, mx * -1.9, 1.6, 3.8, 4.2, 0.175);
        const r1 = new THREE.Mesh(this.boxGeo(8.0, 0.42, 5.0), roofMat); r1.position.set(0, 4.32, -1.8);
        const r2 = new THREE.Mesh(this.boxGeo(4.2, 0.36, 4.6), roofMat); r2.position.set(mx * -1.9, 3.82, 1.6);
        g.add(r1, r2);
        if (rng() > 0.55) {
          const tank = new THREE.Mesh(this.cylGeo(0.28, 0.28, 0.48, 8), this.slateMat);
          tank.position.set(mx * -2.4, 4.24, 1.1); g.add(tank);
        }
      } else if (variant === 3) {
        // Two-story craftsman hip roof
        const b = new THREE.Mesh(this.boxGeo(6.8, 5.6, 5.8), mat);
        b.position.set(0, 2.9, -0.8); b.castShadow = !IS_SOFTWARE_GL; g.add(b);
        this.addBaseAO(g, 0, -0.8, 6.8, 5.8, 0.175);
        const r = new THREE.Mesh(this.coneGeo(5.1, 2.2, 4), roofMat);
        r.rotation.y = Math.PI / 4; r.position.set(0, 6.8, -0.8); r.castShadow = !IS_SOFTWARE_GL; g.add(r);
        const porch = new THREE.Mesh(this.boxGeo(3.8, 0.22, 1.8), this.plinthMat); porch.position.set(mx * 0.4, 2.4, 2.6); g.add(porch);
      } else {
        // Courtyard house
        const back = new THREE.Mesh(this.boxGeo(8.2, 3.6, 3.2), mat); back.position.set(0, 1.9, -2.5); back.castShadow = !IS_SOFTWARE_GL;
        const sL = new THREE.Mesh(this.boxGeo(2.4, 3.2, 4.6), mat); sL.position.set(-2.9, 1.7, 0.8); sL.castShadow = !IS_SOFTWARE_GL;
        const sR = new THREE.Mesh(this.boxGeo(2.4, 3.2, 4.6), mat); sR.position.set(2.9, 1.7, 0.8); sR.castShadow = !IS_SOFTWARE_GL;
        const pat = new THREE.Mesh(this.boxGeo(3.6, 0.14, 3.6), this.plinthMat); pat.position.set(0, 0.16, 1.0);
        this.addBaseAO(g, 0, -0.8, 8.6, 7.2, 0.175);
        g.add(back, sL, sR, pat);
      }
      const drive = new THREE.Mesh(this.boxGeo(2.6, 0.14, 3.4), this.plinthMat); drive.position.set(mx * 2.8, 0.12, 3.3); g.add(drive);
      this.addPorchAndGate(g, mx * -0.6, 2.9, 1.85, 0.16, 3.2);
      if (rng() > 0.25) this.addHedgeOrFence(g, 10.2, 10.2, v % 2 === 0 ? 'fence' : 'hedge', 0.16);
      if (rng() > 0.32) this.addYardTree(g, mx * -3.4, 3.2, 0.8 + rng() * 0.3, seed);
      if (rng() > 0.45) this.addParkedCar(g, mx * 2.8, 3.2, 0, seed + 3);
      if (rng() > 0.56) {
        this.addBackyardPool(g, mx * -2.2, -3.5, 3.4, 1.85, 0.17);
      }

    } else if (id === 'townhouse') {
      // Attached row of 3 narrow townhomes with varied palettes, roof styles & front stoops
      this.addFoundation(g, 11.4, 10.6);
      const yard = new THREE.Mesh(this.boxGeo(11.4, 0.16, 10.6), this.yardMat);
      yard.position.y = 0.08; yard.receiveShadow = true; g.add(yard);
      const pal = ['#d6c5b3', '#b9c6d2', '#c89b87', '#c2cebf', '#d9d3c7', '#b5b8c9'];
      const roofs = [this.shingleMatA, this.shingleMatB, this.roofTerracotta, this.roofDarkMat];
      const pitched = v % 2 === 0;
      for (let i = -1; i <= 1; i++) {
        const uw = 3.2;
        const uh = 6.2 + ((v + i + 3) % 3) * 1.15;
        const ux = i * 3.35;
        const um = facadeMat(i === 0 ? 'brick' : 'house', pal[(v + i + 6) % pal.length], 2, 3);
        const unit = new THREE.Mesh(this.boxGeo(uw, uh, 6.4), um);
        unit.position.set(ux, uh / 2, -0.8);
        unit.castShadow = !IS_SOFTWARE_GL; unit.receiveShadow = true; g.add(unit);
        if (pitched) {
          const rf = new THREE.Mesh(this.coneGeo(2.45, 1.8, 4), roofs[(v + i + 4) % roofs.length]);
          rf.rotation.y = Math.PI / 4; rf.scale.set(1.0, 1.0, 1.9);
          rf.position.set(ux, uh + 0.9, -0.8); rf.castShadow = !IS_SOFTWARE_GL; g.add(rf);
        } else {
          const par = new THREE.Mesh(this.boxGeo(uw + 0.16, 0.48, 6.6), roofs[(v + i + 4) % roofs.length]);
          par.position.set(ux, uh + 0.24, -0.8); g.add(par);
        }
        const stoop = new THREE.Mesh(this.boxGeo(1.4, 0.52, 1.2), this.plinthMat);
        stoop.position.set(ux, 0.34, 2.95); g.add(stoop);
        this.addStripedAwning(g, ux, 2.25, 2.85, 1.75, 0.95, this.awnMats[(v + i + 6) % this.awnMats.length], whiteMat);
        const pGlow = new THREE.Mesh(this.aoDiscGeo, this.porchGlowMat);
        pGlow.position.set(ux, 0.21, 3.35); pGlow.scale.set(2.4, 1, 2.4); g.add(pGlow);
      }
      const walk = new THREE.Mesh(this.boxGeo(10.6, 0.14, 2.2), this.pathStoneMat);
      walk.position.set(0, 0.12, 4.0); g.add(walk);
      this.addBaseAO(g, 0, -0.8, 10.2, 6.4, 0.175);
      if (rng() > 0.35) this.addYardTree(g, (v % 2 === 0 ? -1 : 1) * 4.4, 3.8, 0.72, seed);

    } else if (id === 'mixed_use_plaza') {
      // Corner retail ground floor with dual awnings + residential upper tower + terrace planters
      this.addFoundation(g, 13.4, 12.6);
      const plaza = new THREE.Mesh(this.boxGeo(13.2, 0.2, 12.4), this.pathStoneMat);
      plaza.position.y = 0.1; plaza.receiveShadow = true; g.add(plaza);
      const mx = (v % 2 === 0 ? 1 : -1);
      const base = new THREE.Mesh(this.boxGeo(10.8, 3.6, 9.6), facadeMat('glass', '#dce4ec', 4, 1));
      base.position.set(mx * -0.4, 1.9, -0.6); base.castShadow = !IS_SOFTWARE_GL; base.receiveShadow = true; g.add(base);
      this.addBaseAO(g, mx * -0.4, -0.6, 10.8, 9.6, 0.215);
      const awnA = this.awnMats[v % this.awnMats.length];
      const awnB = this.awnMats[(v + 3) % this.awnMats.length];
      this.addStripedAwning(g, mx * -0.4, 2.95, 4.8, 9.4, 1.45, awnA, whiteMat);
      this.addStripedAwning(g, mx * 5.65, 2.95, -0.6, 7.2, 1.45, awnB, whiteMat, Math.PI / 2);
      const upperPal = ['#dfd4c4', '#c2d0da', '#d4b8a6', '#c5d1c7'];
      const upperH = 9.2 + (v % 3) * 2.2;
      const upper = new THREE.Mesh(this.boxGeo(8.8, upperH, 7.8), facadeMat('brick', upperPal[v % upperPal.length], 4, 4));
      upper.position.set(mx * -1.0, 3.6 + upperH / 2, -1.0); upper.castShadow = !IS_SOFTWARE_GL; g.add(upper);
      const deck = new THREE.Mesh(this.boxGeo(10.8, 0.28, 9.6), trimMat);
      deck.position.set(mx * -0.4, 3.74, -0.6); g.add(deck);
      this.addBalconyGrid(g, 2 + (v % 2), 2, 2.9, 8.2, 5.6, 2.9, 1);
      const lobbyGlow = new THREE.Mesh(this.aoDiscGeo, this.porchGlowMat);
      lobbyGlow.position.set(mx * -0.4, 0.24, 4.9); lobbyGlow.scale.set(4.8, 1, 3.4); g.add(lobbyGlow);
      this.addRooftopDetails(g, 8.8, 7.8, 3.6 + upperH, seed);
      // Courtyard seating & trees
      this.addYardTree(g, mx * 4.8, 4.5, 0.78, seed + 1, 0.21);
      this.addYardTree(g, mx * -5.2, 4.6, 0.7, seed + 2, 0.21);
      const bench = new THREE.Mesh(this.boxGeo(1.9, 0.35, 0.52), woodMat);
      bench.position.set(mx * 2.2, 0.38, 4.9); g.add(bench);

    } else if (id === 'villa') {
      // 4 Variants: Glass Hillside / Pool Courtyard / Mediterranean Arched / Cantilevered
      this.addFoundation(g, 15.6, 14.0);
      const lawn = new THREE.Mesh(this.boxGeo(15.2, 0.18, 13.6), this.yardMat);
      lawn.position.y = 0.09; lawn.receiveShadow = true; g.add(lawn);
      const variant = v % 4;
      const lowerMat = facadeMat('glass', variant === 2 ? '#e8dfd1' : '#e6edf2', 3, 1);
      if (variant === 0) {
        const lower = new THREE.Mesh(this.boxGeo(11.0, 3.8, 7.6), lowerMat); lower.position.set(-1.0, 1.9, -1.8); lower.castShadow = !IS_SOFTWARE_GL;
        const upper = new THREE.Mesh(this.boxGeo(8.2, 3.4, 6.2), facadeMat('house', '#d6d1c8', 3, 1)); upper.position.set(-0.2, 5.5, -1.8); upper.castShadow = !IS_SOFTWARE_GL;
        const deck = new THREE.Mesh(this.boxGeo(11.8, 0.35, 8.4), trimMat); deck.position.set(-1.0, 3.85, -1.8);
        this.addBaseAO(g, -1.0, -1.8, 11.0, 7.6, 0.195);
        g.add(lower, upper, deck);
      } else if (variant === 1) {
        const main = new THREE.Mesh(this.boxGeo(12.2, 4.2, 5.2), lowerMat); main.position.set(0, 2.1, -3.0); main.castShadow = !IS_SOFTWARE_GL;
        const wL = new THREE.Mesh(this.boxGeo(3.6, 3.6, 6.2), creamMat); wL.position.set(-4.3, 1.8, 1.0);
        const wR = new THREE.Mesh(this.boxGeo(3.6, 3.6, 6.2), creamMat); wR.position.set(4.3, 1.8, 1.0);
        this.addBaseAO(g, 0, -0.8, 12.2, 9.6, 0.195);
        g.add(main, wL, wR);
      } else if (variant === 2) {
        const b = new THREE.Mesh(this.boxGeo(11.4, 6.4, 7.8), facadeMat('house', '#e2d7c8', 4, 2));
        b.position.set(0, 3.2, -1.4); b.castShadow = !IS_SOFTWARE_GL;
        this.addBaseAO(g, 0, -1.4, 11.4, 7.8, 0.195);
        const r = new THREE.Mesh(this.coneGeo(8.4, 2.6, 4), this.roofTerracotta);
        r.rotation.y = Math.PI / 4; r.scale.set(1.06, 1, 0.8); r.position.set(0, 7.7, -1.4);
        g.add(b, r);
      } else {
        const core = new THREE.Mesh(this.boxGeo(8.4, 4.2, 6.8), slateMat); core.position.set(-1.8, 2.1, -1.8); core.castShadow = !IS_SOFTWARE_GL;
        const top = new THREE.Mesh(this.boxGeo(12.8, 3.2, 6.2), facadeMat('house', '#d4d0c7', 4, 1)); top.position.set(0.4, 5.6, -1.2); top.castShadow = !IS_SOFTWARE_GL;
        this.addBaseAO(g, -1.8, -1.8, 8.4, 6.8, 0.195);
        g.add(core, top);
      }
      this.addBackyardPool(g, 0.4, 3.5, 6.2, 3.4, 0.19);
      this.addPorchAndGate(g, -4.2, 5.9, 2.2, 0.19, 3.6);
      const wall = new THREE.Mesh(this.boxGeo(14.8, 0.85, 0.35), whiteMat);
      wall.position.set(0, 0.5, 6.3); g.add(wall);
      this.addYardTree(g, -5.6, 4.2, 1.05, seed);
      this.addYardTree(g, 5.8, -3.5, 0.9, seed + 2);
      if (rng() > 0.3) this.addParkedCar(g, 5.2, 2.8, Math.PI / 2, seed + 4);

    } else if (id === 'apartment') {
      // 4 Variants: Brick Mid-Rise / Stepped Terrace / Balcony Slab / Twin-Wing Complex
      this.addFoundation(g, 12.2, 11.4);
      const pal = ['#c8bfb0', '#b2bcc6', '#b98f7c', '#cfd4d8', '#b8b09c', '#9da8a1'];
      const mat = facadeMat(v % 2 === 0 ? 'brick' : 'glass', pal[v % pal.length], 4 + (v % 2), 4 + (v % 2));
      const variant = v % 4;
      const h = 11.8 + (v % 4) * 2.1;

      if (variant === 0) {
        const body = new THREE.Mesh(this.boxGeo(9.6, h, 8.6), mat);
        body.position.y = h / 2; body.castShadow = !IS_SOFTWARE_GL; body.receiveShadow = true; g.add(body);
        this.addBalconyGrid(g, 3, 2, 4.3, 8.8, h * 0.26, h * 0.24, 1);
        this.addRooftopDetails(g, 9.6, 8.6, h, seed);
      } else if (variant === 1) {
        const b1 = new THREE.Mesh(this.boxGeo(10.6, h * 0.48, 9.2), mat); b1.position.y = h * 0.24; b1.castShadow = !IS_SOFTWARE_GL;
        const b2 = new THREE.Mesh(this.boxGeo(8.2, h * 0.35, 7.2), mat); b2.position.set(-0.6, h * 0.65, -0.5); b2.castShadow = !IS_SOFTWARE_GL;
        const b3 = new THREE.Mesh(this.boxGeo(5.6, h * 0.25, 5.2), mat); b3.position.set(-1.1, h * 0.94, -1.0); b3.castShadow = !IS_SOFTWARE_GL;
        g.add(b1, b2, b3);
        const cornice = new THREE.Mesh(this.boxGeo(10.9, 0.26, 9.5), trimMat); cornice.position.y = h * 0.48; g.add(cornice);
        this.addRooftopDetails(g, 5.6, 5.2, h * 1.06, seed);
      } else if (variant === 2) {
        const body = new THREE.Mesh(this.boxGeo(10.2, h + 2.2, 6.8), mat);
        body.position.y = (h + 2.2) / 2; body.castShadow = !IS_SOFTWARE_GL; g.add(body);
        for (let fl = 1; fl <= 4; fl++) {
          const band = new THREE.Mesh(this.boxGeo(10.5, 0.24, 7.5), trimMat);
          band.position.y = fl * ((h + 2.2) / 5); g.add(band);
        }
        this.addBalconyGrid(g, 3, 2, 3.4, 9.2, 3.4, (h + 2.2) / 4.2, 1);
        this.addRooftopDetails(g, 10.2, 6.8, h + 2.2, seed);
      } else {
        const t1 = new THREE.Mesh(this.boxGeo(4.6, h, 8.4), mat); t1.position.set(-2.7, h / 2, 0); t1.castShadow = !IS_SOFTWARE_GL;
        const t2 = new THREE.Mesh(this.boxGeo(4.6, h * 0.84, 8.4), mat); t2.position.set(2.7, h * 0.42, 0); t2.castShadow = !IS_SOFTWARE_GL;
        const bridge = new THREE.Mesh(this.boxGeo(2.8, 3.2, 4.2), this.glassMat); bridge.position.set(0, h * 0.52, -0.5);
        g.add(t1, t2, bridge);
        this.addRooftopDetails(g, 4.6, 8.4, h, seed);
      }
      const canopy = new THREE.Mesh(this.boxGeo(4.2, 0.26, 1.5), trimMat);
      canopy.position.set(0, 2.7, 5.0); g.add(canopy);
      const lGlow = new THREE.Mesh(this.aoDiscGeo, this.porchGlowMat);
      lGlow.position.set(0, 0.19, 5.1); lGlow.scale.set(4.5, 1, 3.2); g.add(lGlow);

    } else if (id === 'skyscraper') {
      // 5 Variants: Curtain Wall / Tapered Setback / Brutalist / Hexagonal / Twin-Spire HQ
      this.addFoundation(g, 14.0, 14.0);
      const tints = ['#7b99b5', '#8fa298', '#9e8f7b', '#5d6b78', '#b8cbd9', '#5a827d'];
      const mat = facadeMat('glass', tints[v % tints.length], 6, 8 + (v % 3) * 2);
      const w = 10.8, h = 28 + (v % 5) * 4.5, d = 10.2;
      const variant = v % 5;

      const base = new THREE.Mesh(this.boxGeo(w + 1.4, 3.8, d + 1.4), trimMat);
      base.position.y = 1.9; base.receiveShadow = true; g.add(base);
      const lobbyGlow = new THREE.Mesh(this.aoDiscGeo, this.porchGlowMat);
      lobbyGlow.position.set(0, 0.2, d / 2 + 1.2); lobbyGlow.scale.set(6.5, 1, 3.8); g.add(lobbyGlow);
      this.addBollardRow(g, [[-4.2, d / 2 + 1.15], [-2.1, d / 2 + 1.15], [2.1, d / 2 + 1.15], [4.2, d / 2 + 1.15]], 0.14);

      if (variant === 0) {
        const body = new THREE.Mesh(this.boxGeo(w, h, d), mat); body.position.y = 3.8 + h / 2; body.castShadow = !IS_SOFTWARE_GL; g.add(body);
        for (const fx of [-w * 0.3, 0, w * 0.3]) {
          const fin = new THREE.Mesh(this.boxGeo(0.32, h, d + 0.38), this.steelMat);
          fin.position.set(fx, 3.8 + h / 2, 0); g.add(fin);
        }
        const crown = new THREE.Mesh(this.boxGeo(w * 0.72, 3.8, d * 0.72), mat); crown.position.y = 3.8 + h + 1.9; g.add(crown);
        const spire = new THREE.Mesh(this.cylGeo(0.08, 0.28, 8.2, 6), this.steelMat); spire.position.y = 3.8 + h + 7.6; g.add(spire);
        this.addAviationBeacon(g, 0, 3.8 + h + 11.75, 0);
      } else if (variant === 1) {
        const s1 = new THREE.Mesh(this.boxGeo(w, h * 0.48, d), mat); s1.position.y = 3.8 + h * 0.24; s1.castShadow = !IS_SOFTWARE_GL;
        const s2 = new THREE.Mesh(this.boxGeo(w * 0.78, h * 0.34, d * 0.78), mat); s2.position.y = 3.8 + h * 0.65; s2.castShadow = !IS_SOFTWARE_GL;
        const s3 = new THREE.Mesh(this.boxGeo(w * 0.56, h * 0.22, d * 0.56), mat); s3.position.y = 3.8 + h * 0.93; s3.castShadow = !IS_SOFTWARE_GL;
        g.add(s1, s2, s3);
        this.addHelipad(g, 0, 3.8 + h * 1.05, 0);
        this.addAviationBeacon(g, w * 0.26, 3.8 + h * 1.08, -d * 0.24);
      } else if (variant === 2) {
        const conc = facadeMat('brick', '#9ca2a8', 5, 10);
        const body = new THREE.Mesh(this.boxGeo(w * 0.95, h, d * 0.95), conc); body.position.y = 3.8 + h / 2; body.castShadow = !IS_SOFTWARE_GL; g.add(body);
        for (const sx of [-1, 1]) {
          const pier = new THREE.Mesh(this.boxGeo(1.4, h + 1.5, d * 0.98), trimMat);
          pier.position.set(sx * (w * 0.46), 3.8 + (h + 1.5) / 2, 0); g.add(pier);
        }
        this.addRooftopDetails(g, w * 0.95, d * 0.95, 3.8 + h, seed);
        this.addAviationBeacon(g, w * 0.44, 3.8 + h + 1.75, 0);
      } else if (variant === 3) {
        // Hexagonal chamfered tower
        const body = new THREE.Mesh(this.cylGeo(5.0, 5.9, h, 6), mat);
        body.position.y = 3.8 + h / 2; body.castShadow = !IS_SOFTWARE_GL; g.add(body);
        const cap = new THREE.Mesh(this.cylGeo(3.6, 5.0, 3.8, 6), this.steelMat);
        cap.position.y = 3.8 + h + 1.9; g.add(cap);
        const spire = new THREE.Mesh(this.cylGeo(0.08, 0.24, 7.0, 6), this.steelMat); spire.position.y = 3.8 + h + 7.2; g.add(spire);
        this.addAviationBeacon(g, 0, 3.8 + h + 10.75, 0);
      } else {
        // Twin-spire Corporate HQ
        const t1 = new THREE.Mesh(this.boxGeo(4.8, h, 9.2), mat); t1.position.set(-2.9, 3.8 + h / 2, 0); t1.castShadow = !IS_SOFTWARE_GL;
        const t2 = new THREE.Mesh(this.boxGeo(4.8, h * 0.88, 9.2), mat); t2.position.set(2.9, 3.8 + h * 0.44, 0); t2.castShadow = !IS_SOFTWARE_GL;
        const sp1 = new THREE.Mesh(this.cylGeo(0.08, 0.22, 9.5, 6), this.steelMat); sp1.position.set(-2.9, 3.8 + h + 4.75, 0);
        const sp2 = new THREE.Mesh(this.cylGeo(0.08, 0.2, 6.2, 6), this.steelMat); sp2.position.set(2.9, 3.8 + h * 0.88 + 3.1, 0);
        const sky = new THREE.Mesh(this.boxGeo(2.8, 2.2, 4.4), this.glassMat); sky.position.set(0, 3.8 + h * 0.62, 0);
        g.add(t1, t2, sp1, sp2, sky);
        this.addAviationBeacon(g, -2.9, 3.8 + h + 9.55, 0);
        this.addAviationBeacon(g, 2.9, 3.8 + h * 0.88 + 6.25, 0);
      }

    } else if (id === 'small_shop') {
      // 5 Variants: Corner Entry / Dual-Awning Cafe / Drive-Through / Brick Market / Boutique Sign
      this.addFoundation(g, 11.2, 11.0);
      const pal = ['#d9dfe6', '#e0d6c7', '#ccd5dc', '#d5c0ad', '#c8d6cc'];
      const mat = facadeMat(v % 3 === 0 ? 'glass' : 'brick', pal[v % pal.length], 3, 2);
      const awnA = this.awnMats[v % this.awnMats.length];
      const awnB = this.awnMats[(v + 2) % this.awnMats.length];
      const variant = v % 5;
      const h = variant === 3 ? 6.4 : 5.2 + (v % 2) * 1.1;

      const body = new THREE.Mesh(this.boxGeo(9.6, h, 8.2), mat);
      body.position.set(0, h / 2, -0.4); body.castShadow = !IS_SOFTWARE_GL; body.receiveShadow = true; g.add(body);
      const sf = new THREE.Mesh(this.boxGeo(8.2, 2.3, 0.25), this.glassMat);
      sf.position.set(0, 1.3, 3.72); g.add(sf);

      if (variant === 0 || variant === 1) {
        this.addStripedAwning(g, 0, 2.72, 4.35, 8.8, 1.6, awnA, whiteMat);
        if (variant === 1) {
          this.addStripedAwning(g, 5.3, 2.72, 0.2, 6.2, 1.5, awnB, whiteMat, Math.PI / 2);
        }
      } else if (variant === 2) {
        const canopy = new THREE.Mesh(this.boxGeo(10.6, 0.35, 3.4), awnA);
        canopy.position.set(0, 3.4, 4.2); g.add(canopy);
        const sign = new THREE.Mesh(this.boxGeo(4.2, 0.9, 0.35), awnB); sign.position.set(0, h + 0.55, 3.5); g.add(sign);
      } else if (variant === 3) {
        const arch = new THREE.Mesh(this.boxGeo(4.2, 1.4, 0.6), awnA); arch.position.set(0, h + 0.5, 3.7); g.add(arch);
        this.addStripedAwning(g, 0, 2.7, 4.25, 8.8, 1.4, awnB, whiteMat);
      } else {
        const bar = new THREE.Mesh(this.boxGeo(9.8, 0.85, 0.35), awnA); bar.position.set(0, h - 0.5, 3.85); g.add(bar);
      }
      const shopGlow = new THREE.Mesh(this.aoDiscGeo, this.porchGlowMat);
      shopGlow.position.set(0, 0.19, 4.5); shopGlow.scale.set(5.2, 1, 3.2); g.add(shopGlow);
      if (rng() > 0.45) this.addYardTree(g, -4.6, 4.2, 0.68, seed);
      this.addRooftopDetails(g, 9.6, 8.2, h, seed);

    } else if (id === 'office_block') {
      // 4 Variants: Glass Box / Setback Corporate / Brutalist Ribbed / Cantilever Atrium
      this.addFoundation(g, 14.0, 13.0);
      const tints = ['#8fa7be', '#96a2ae', '#94a69b', '#a89a8a'];
      const mat = facadeMat(v % 4 === 2 ? 'brick' : 'glass', tints[v % tints.length], 5, 5 + (v % 2));
      const variant = v % 4;
      const h = 16.0 + (v % 3) * 3.0;

      if (variant === 0) {
        const body = new THREE.Mesh(this.boxGeo(11.4, h, 10.2), mat); body.position.y = h / 2; body.castShadow = !IS_SOFTWARE_GL; g.add(body);
        const can = new THREE.Mesh(this.boxGeo(6.4, 0.36, 2.0), trimMat); can.position.set(0, 3.2, 5.9); g.add(can);
        this.addRooftopDetails(g, 11.4, 10.2, h, seed);
      } else if (variant === 1) {
        const b1 = new THREE.Mesh(this.boxGeo(12.2, h * 0.55, 10.6), mat); b1.position.y = h * 0.275; b1.castShadow = !IS_SOFTWARE_GL;
        const b2 = new THREE.Mesh(this.boxGeo(9.2, h * 0.52, 8.2), mat); b2.position.y = h * 0.78; b2.castShadow = !IS_SOFTWARE_GL;
        const corn = new THREE.Mesh(this.boxGeo(12.6, 0.32, 11.0), trimMat); corn.position.y = h * 0.55;
        g.add(b1, b2, corn);
        this.addRooftopDetails(g, 9.2, 8.2, h * 1.04, seed);
      } else if (variant === 2) {
        const body = new THREE.Mesh(this.boxGeo(11.2, h, 9.8), mat); body.position.y = h / 2; body.castShadow = !IS_SOFTWARE_GL; g.add(body);
        for (const fx of [-4.2, -1.4, 1.4, 4.2]) {
          const rib = new THREE.Mesh(this.boxGeo(0.45, h, 10.3), trimMat); rib.position.set(fx, h / 2, 0); g.add(rib);
        }
        this.addRooftopDetails(g, 11.2, 9.8, h, seed);
      } else {
        const low = new THREE.Mesh(this.boxGeo(9.0, 6.2, 9.2), this.glassMat); low.position.set(-1.2, 3.1, 0); low.castShadow = !IS_SOFTWARE_GL;
        const top = new THREE.Mesh(this.boxGeo(12.4, h - 5.2, 10.4), mat); top.position.set(0.4, 6.2 + (h - 5.2) / 2, 0); top.castShadow = !IS_SOFTWARE_GL;
        g.add(low, top);
        this.addHelipad(g, 2.2, h + 1.15, 0);
      }
      this.addBollardRow(g, [[-4.0, 6.0], [-2.0, 6.0], [2.0, 6.0], [4.0, 6.0]], 0.14);
      const offGlow = new THREE.Mesh(this.aoDiscGeo, this.porchGlowMat);
      offGlow.position.set(0, 0.2, 5.9); offGlow.scale.set(5.4, 1, 3.2); g.add(offGlow);
      if (h >= 19) this.addAviationBeacon(g, 4.4, h + 1.0, -3.6);

    } else if (id === 'factory') {
      // 4 Variants: Sawtooth Mill / Twin Silo / Wide Warehouse / Smokestack Plant
      this.addFoundation(g, 14.0, 12.2);
      const pal = ['#a8adb2', '#9fa5a8', '#b5aa99', '#8c949c'];
      const mat = facadeMat('industrial', pal[v % pal.length], 4, 2);
      const variant = v % 4;
      const w = 11.8, h = levelOverride === 1 ? 5.4 : levelOverride === 2 ? 7.2 : 9.2, d = 9.0;
      const hall = new THREE.Mesh(this.boxGeo(w, h, d), mat);
      hall.position.set(0, h / 2, -0.6); hall.castShadow = !IS_SOFTWARE_GL; hall.receiveShadow = true; g.add(hall);
      const dock = new THREE.Mesh(this.boxGeo(w * 0.86, 0.9, 1.5), this.plinthMat); dock.position.set(0, 0.45, d / 2 + 0.1); g.add(dock);
      for (const bx of [-2.6, 2.6]) {
        const door = new THREE.Mesh(this.boxGeo(2.8, 2.6, 0.18), this.dockDoorMat); door.position.set(bx, 1.9, d / 2 - 0.56);
        const visor = new THREE.Mesh(this.boxGeo(3.2, 0.22, 1.3), this.roofDarkMat); visor.position.set(bx, 3.35, d / 2 + 0.02);
        g.add(door, visor);
      }
      if (variant === 0) {
        for (const rx of [-3.4, 0, 3.4]) {
          const tooth = new THREE.Mesh(this.boxGeo(2.8, 1.5, d - 0.4), this.roofDarkMat);
          tooth.position.set(rx, h + 0.65, -0.6); tooth.rotation.z = 0.28; g.add(tooth);
        }
      } else if (variant === 1) {
        for (const sx of [-4.2, -1.2]) {
          const silo = new THREE.Mesh(this.cylGeo(1.3, 1.3, h + 4.4, 12), this.steelMat);
          silo.position.set(sx, (h + 4.4) / 2, -d * 0.34); silo.castShadow = !IS_SOFTWARE_GL; g.add(silo);
        }
      } else {
        const stack = new THREE.Mesh(this.cylGeo(0.42, 0.62, h + 5.6, 8), this.plinthMat);
        stack.position.set(w * 0.36, (h + 5.6) / 2, -d * 0.32); stack.castShadow = !IS_SOFTWARE_GL; g.add(stack);
        const stripe = new THREE.Mesh(this.cylGeo(0.48, 0.5, 0.8, 8), redMat); stripe.position.set(w * 0.36, h + 4.4, -d * 0.32); g.add(stripe);
        g.userData.smokeAnchors = [[w * 0.36, h + 6.0, -d * 0.32]];
      }
      const roofGroup = new THREE.Group();
      roofGroup.position.set(0, 0, -0.6);
      this.addRooftopDetails(roofGroup, w, d, h, seed);
      g.add(roofGroup);

    } else if (id === 'workshop') {
      // Mid-density artisan brick & timber workshop with skylight clerestory & bay door
      this.addFoundation(g, 12.0, 11.0);
      const pal = ['#b8876d', '#c5b8a4', '#9aa6b2', '#b09a82'];
      const hall = new THREE.Mesh(this.boxGeo(9.6, 4.8, 7.6), facadeMat('brick', pal[v % pal.length], 3, 2));
      hall.position.set(0, 2.4, -0.6); hall.castShadow = !IS_SOFTWARE_GL; hall.receiveShadow = true; g.add(hall);
      const mx = v % 2 === 0 ? 1 : -1;
      const roof = new THREE.Mesh(this.coneGeo(6.4, 2.2, 4), this.shingleMatB);
      roof.rotation.y = Math.PI / 4; roof.scale.set(1.12, 1, 0.9); roof.position.set(0, 5.9, -0.6); g.add(roof);
      const sky = new THREE.Mesh(this.boxGeo(4.8, 1.0, 1.8), this.glassMat);
      sky.position.set(0, 5.4, -0.6); g.add(sky);
      const bay = new THREE.Mesh(this.boxGeo(3.2, 2.8, 0.2), this.dockDoorMat);
      bay.position.set(mx * -2.2, 1.5, 3.28); g.add(bay);
      const awn = new THREE.Mesh(this.boxGeo(4.2, 0.2, 1.2), this.awnMats[(v + 1) % this.awnMats.length]);
      awn.position.set(mx * 2.2, 2.75, 3.7); awn.rotation.x = 0.2; g.add(awn);
      const crate = new THREE.Mesh(this.boxGeo(1.4, 0.95, 1.1), woodMat);
      crate.position.set(mx * 3.8, 0.55, 3.8); g.add(crate);
      this.addYardTree(g, mx * -4.6, 4.0, 0.72, seed);

    } else if (id === 'clean_tech_factory') {
      // Sleek white/teal clean-tech manufacturing campus with solar array & glass atrium
      this.addFoundation(g, 16.0, 13.6);
      const pad = new THREE.Mesh(this.boxGeo(15.6, 0.2, 13.2), this.pathStoneMat);
      pad.position.y = 0.1; pad.receiveShadow = true; g.add(pad);
      const mx = v % 2 === 0 ? 1 : -1;
      const body = new THREE.Mesh(this.boxGeo(12.6, 6.4, 9.2), facadeMat('glass', '#dce8ee', 5, 2));
      body.position.set(mx * -0.5, 3.2, -0.8); body.castShadow = !IS_SOFTWARE_GL; g.add(body);
      const stripe = new THREE.Mesh(this.boxGeo(12.8, 0.55, 9.4), this.waterTankMat);
      stripe.position.set(mx * -0.5, 5.9, -0.8); g.add(stripe);
      const lobby = new THREE.Mesh(this.boxGeo(4.2, 4.4, 3.4), facadeMat('glass', '#c9d4db', 2, 1));
      lobby.position.set(mx * 3.8, 2.2, 3.8); lobby.castShadow = !IS_SOFTWARE_GL; g.add(lobby);
      this.addBaseAO(g, mx * -0.5, -0.8, 12.6, 9.2, 0.215);
      for (let i = -1; i <= 1; i++) {
        const sp = new THREE.Mesh(this.boxGeo(3.2, 0.14, 2.6), solarMat);
        sp.position.set(mx * -0.5 + i * 3.6, 6.75, -0.8); sp.rotation.x = 0.26; g.add(sp);
      }
      const pod = new THREE.Mesh(this.cylGeo(1.15, 1.15, 4.2, 12), this.steelMat);
      pod.position.set(mx * -6.0, 2.1, 3.2); g.add(pod);
      this.addYardTree(g, mx * -6.2, -4.6, 0.82, seed + 2, 0.21);
      this.addYardTree(g, mx * 6.4, 4.4, 0.78, seed + 4, 0.21);

    } else if (id === 'wind_turbine') {
      // Modern 3-blade wind turbine; rotor stored in g.userData.rotor for smooth rotation in cityApp.js
      this.addFoundation(g, 7.2, 7.2, 2.6);
      const base = new THREE.Mesh(this.cylGeo(1.75, 2.15, 0.65, 12), this.plinthMat);
      base.position.y = 0.35; base.receiveShadow = true; g.add(base);
      const mast = new THREE.Mesh(this.cylGeo(0.36, 0.78, 17.5, 12), whiteMat);
      mast.position.y = 9.0; mast.castShadow = !IS_SOFTWARE_GL; g.add(mast);
      const nacelle = new THREE.Mesh(this.boxGeo(1.45, 1.25, 2.6), whiteMat);
      nacelle.position.set(0, 17.8, 0.2); nacelle.castShadow = !IS_SOFTWARE_GL; g.add(nacelle);
      const rotor = new THREE.Group();
      rotor.position.set(0, 17.8, 1.55);
      const hub = new THREE.Mesh(this.coneGeo(0.55, 1.15, 10), this.waterTankMat);
      hub.rotation.x = Math.PI / 2; hub.position.z = 0.35; rotor.add(hub);
      for (let i = 0; i < 3; i++) {
        const arm = new THREE.Group();
        arm.rotation.z = (i / 3) * Math.PI * 2;
        const blade = new THREE.Mesh(this.boxGeo(0.55, 7.4, 0.14), whiteMat);
        blade.position.y = 3.7;
        blade.rotation.y = 0.18;
        blade.castShadow = !IS_SOFTWARE_GL;
        arm.add(blade);
        rotor.add(arm);
      }
      rotor.rotation.z = rng() * Math.PI * 2;
      g.add(rotor);
      g.userData.rotor = rotor;
      g.userData.rotorSpeed = 1.45 + rng() * 0.65;

    } else if (id === 'recycling_center') {
      // Eco waste & recycling facility with sorting hall, color-coded silos & green perimeter
      this.addFoundation(g, 15.0, 12.5);
      const pad = new THREE.Mesh(this.boxGeo(14.8, 0.2, 12.2), this.pathStoneMat);
      pad.position.y = 0.1; pad.receiveShadow = true; g.add(pad);
      const hall = new THREE.Mesh(this.boxGeo(9.4, 5.0, 7.2), facadeMat('industrial', '#d0dfd6', 4, 2));
      hall.position.set(-2.0, 2.5, -1.2); hall.castShadow = !IS_SOFTWARE_GL; g.add(hall);
      const roofBand = new THREE.Mesh(this.boxGeo(9.6, 0.55, 7.4), greenMat);
      roofBand.position.set(-2.0, 4.9, -1.2); g.add(roofBand);
      const binMats = [greenMat, blueMat, amberMat];
      for (let i = 0; i < 3; i++) {
        const silo = new THREE.Mesh(this.cylGeo(1.05, 1.05, 3.8 + (i % 2) * 0.8, 10), binMats[i]);
        silo.position.set(4.8, 1.9 + (i % 2) * 0.4, -3.2 + i * 2.8); silo.castShadow = !IS_SOFTWARE_GL; g.add(silo);
      }
      const canopy = new THREE.Mesh(this.boxGeo(7.6, 0.28, 2.8), this.steelMat);
      canopy.position.set(-2.0, 3.1, 3.6); g.add(canopy);
      this.addYardTree(g, -6.0, 4.6, 0.78, seed, 0.21);

    } else if (id === 'high_school') {
      // Twin-wing brick high school with clock gable & basketball court
      this.addFoundation(g, 18.0, 14.5);
      const main = new THREE.Mesh(this.boxGeo(15.0, 6.8, 8.8), facadeMat('brick', v % 2 === 0 ? '#b77f6a' : '#c6b69d', 5, 3));
      main.position.set(0, 3.4, -1.6); main.castShadow = !IS_SOFTWARE_GL; g.add(main);
      const roof = new THREE.Mesh(this.boxGeo(15.6, 0.58, 9.4), this.roofDarkMat);
      roof.position.set(0, 7.0, -1.6); g.add(roof);
      const mx = v % 2 === 0 ? 1 : -1;
      const wing = new THREE.Mesh(this.boxGeo(5.0, 5.4, 5.2), facadeMat('glass', '#bfd0dc', 3, 2));
      wing.position.set(mx * -5.2, 2.7, 3.0); wing.castShadow = !IS_SOFTWARE_GL; g.add(wing);
      const gable = new THREE.Mesh(this.boxGeo(2.6, 1.25, 2.0), this.plinthMat);
      gable.position.set(0, 7.5, -1.6);
      const gableCap = new THREE.Mesh(this.coneGeo(2.0, 0.9, 4), this.roofDarkMat);
      gableCap.rotation.y = Math.PI / 4; gableCap.position.set(0, 8.55, -1.6);
      g.add(gable, gableCap);
      const court = new THREE.Mesh(this.boxGeo(8.2, 0.14, 4.2), this.turfMatA);
      court.position.set(mx * 2.6, 0.1, 4.4); g.add(court);
      const line = new THREE.Mesh(this.boxGeo(0.16, 0.18, 3.8), whiteMat);
      line.position.set(mx * 2.6, 0.12, 4.4); g.add(line);

    } else if (id === 'police_kiosk') {
      // Compact neighborhood police kiosk with blue roof band & beacon lamp
      this.addFoundation(g, 7.0, 7.0, 1.8);
      const pad = new THREE.Mesh(this.boxGeo(6.8, 0.18, 6.8), this.pathStoneMat);
      pad.position.y = 0.09; g.add(pad);
      const booth = new THREE.Mesh(this.boxGeo(4.0, 3.2, 4.0), whiteMat);
      booth.position.y = 1.7; booth.castShadow = !IS_SOFTWARE_GL; g.add(booth);
      const win = new THREE.Mesh(this.boxGeo(4.12, 1.25, 3.0), this.glassMat);
      win.position.y = 2.0; g.add(win);
      const roof = new THREE.Mesh(this.boxGeo(4.7, 0.55, 4.7), blueMat);
      roof.position.y = 3.5; roof.castShadow = !IS_SOFTWARE_GL; g.add(roof);
      const beacon = new THREE.Mesh(this.cylGeo(0.32, 0.36, 0.42, 8), this.floodLampMat);
      beacon.position.y = 3.98; g.add(beacon);

    } else if (id === 'roundabout') {
      // Placeable circular roundabout plaza with asphalt ring, stone curb & landscaped centerpiece
      this.addFoundation(g, 19.0, 19.0, 2.2);
      const apron = new THREE.Mesh(this.boxGeo(19.0, 0.2, 19.0), this.yardMat);
      apron.position.y = 0.1; apron.receiveShadow = true; g.add(apron);
      const roadRing = new THREE.Mesh(this.cylGeo(9.2, 9.4, 0.32, 28), this.roofDarkMat);
      roadRing.position.y = 0.18; roadRing.receiveShadow = true; g.add(roadRing);
      const curbOuter = new THREE.Mesh(new THREE.RingGeometry(8.8, 9.5, 28), this.plinthMat);
      curbOuter.rotation.x = -Math.PI / 2; curbOuter.position.y = 0.35; g.add(curbOuter);
      const curbInner = new THREE.Mesh(this.cylGeo(4.6, 4.8, 0.48, 24), this.pathStoneMat);
      curbInner.position.y = 0.28; curbInner.receiveShadow = true; g.add(curbInner);
      const island = new THREE.Mesh(this.cylGeo(4.1, 4.1, 0.56, 24), this.turfMatB);
      island.position.y = 0.3; g.add(island);
      if (v % 2 === 0) {
        // Ornamental fountain centerpiece
        const fBase = new THREE.Mesh(this.cylGeo(1.75, 1.55, 0.6, 14), whiteMat);
        fBase.position.y = 0.85; g.add(fBase);
        const fWater = new THREE.Mesh(this.cylGeo(1.45, 1.45, 0.16, 14), waterTankMat);
        fWater.position.y = 1.15; g.add(fWater);
        const spire = new THREE.Mesh(this.cylGeo(0.28, 0.48, 1.6, 10), whiteMat);
        spire.position.y = 1.65; g.add(spire);
      } else {
        this.addYardTree(g, 0, 0, 1.25, seed, 0.59);
      }
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const fl = new THREE.Mesh(this.coneGeo(0.45, 0.5, 5), this.flowerMats[(i + seed) % this.flowerMats.length]);
        fl.position.set(Math.cos(ang) * 2.9, 0.78, Math.sin(ang) * 2.9); g.add(fl);
      }

    } else if (id === 'bus_depot') {
      // Multi-bay city bus depot garage with parked miniature bus & dispatch office
      this.addFoundation(g, 18.0, 14.0);
      const lot = new THREE.Mesh(this.boxGeo(17.8, 0.2, 13.8), this.roofDarkMat);
      lot.position.y = 0.1; lot.receiveShadow = true; g.add(lot);
      const garage = new THREE.Mesh(this.boxGeo(13.2, 5.4, 8.2), facadeMat('industrial', '#ced8e2', 4, 2));
      garage.position.set(-1.6, 2.7, -2.0); garage.castShadow = !IS_SOFTWARE_GL; g.add(garage);
      const stripe = new THREE.Mesh(this.boxGeo(13.4, 0.55, 8.4), blueMat);
      stripe.position.set(-1.6, 4.9, -2.0); g.add(stripe);
      for (let i = -1; i <= 1; i++) {
        const bay = new THREE.Mesh(this.boxGeo(3.2, 3.6, 0.2), this.dockDoorMat);
        bay.position.set(-1.6 + i * 3.9, 1.9, 2.15); g.add(bay);
      }
      const office = new THREE.Mesh(this.boxGeo(3.8, 4.4, 6.2), facadeMat('brick', '#cbc4b8', 2, 2));
      office.position.set(6.4, 2.2, -1.2); office.castShadow = !IS_SOFTWARE_GL; g.add(office);
      this.addBaseAO(g, -1.6, -2.0, 13.2, 8.2, 0.215);
      // Parked city bus out front
      const busHull = new THREE.Mesh(this.boxGeo(2.3, 1.9, 6.2), blueMat);
      busHull.position.set(-1.8, 1.25, 4.6); busHull.rotation.y = Math.PI / 2; busHull.castShadow = !IS_SOFTWARE_GL; g.add(busHull);
      const busWin = new THREE.Mesh(this.boxGeo(2.36, 0.72, 5.4), this.glassMat);
      busWin.position.set(-1.8, 1.65, 4.6); busWin.rotation.y = Math.PI / 2; g.add(busWin);

    } else if (id === 'city_hall') {
      // Grand neoclassical civic headquarters with colonnade, wings & golden dome
      this.addFoundation(g, 22.0, 18.0, 3.4);
      const plaza = new THREE.Mesh(this.boxGeo(21.8, 0.28, 17.8), this.pathStoneMat);
      plaza.position.y = 0.14; plaza.receiveShadow = true; g.add(plaza);
      const steps = new THREE.Mesh(this.boxGeo(12.0, 0.7, 3.6), whiteMat);
      steps.position.set(0, 0.45, 5.4); g.add(steps);
      const main = new THREE.Mesh(this.boxGeo(18.0, 8.6, 9.6), facadeMat('brick', '#e8dfd1', 6, 3));
      main.position.set(0, 4.5, -1.2); main.castShadow = !IS_SOFTWARE_GL; g.add(main);
      for (let i = -3; i <= 3; i++) {
        const col = new THREE.Mesh(this.cylGeo(0.28, 0.34, 7.6, 8), whiteMat);
        col.position.set(i * 1.9, 4.2, 4.15); g.add(col);
      }
      const ped = new THREE.Mesh(this.boxGeo(14.2, 1.1, 2.2), whiteMat);
      ped.position.set(0, 8.4, 3.8); g.add(ped);
      const drum = new THREE.Mesh(this.cylGeo(3.6, 3.9, 3.6, 16), whiteMat);
      drum.position.set(0, 10.4, -1.2); drum.castShadow = !IS_SOFTWARE_GL; g.add(drum);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(3.55, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), goldMat);
      dome.position.set(0, 12.1, -1.2); g.add(dome);
      const finial = new THREE.Mesh(this.cylGeo(0.08, 0.18, 3.4, 6), goldMat);
      finial.position.set(0, 16.8, -1.2); g.add(finial);
      this.addBollardRow(g, [[-7.2, 7.8], [-4.8, 7.8], [-2.4, 7.8], [2.4, 7.8], [4.8, 7.8], [7.2, 7.8]], 0.28);
      const chGlow = new THREE.Mesh(this.aoDiscGeo, this.porchGlowMat);
      chGlow.position.set(0, 0.34, 6.2); chGlow.scale.set(9.2, 1, 5.2); g.add(chGlow);
      this.addAviationBeacon(g, 0, 18.6, -1.2);
      this.addYardTree(g, -8.8, 6.2, 0.9, seed, 0.29);
      this.addYardTree(g, 8.8, 6.2, 0.9, seed + 2, 0.29);

    } else if (id === 'clock_tower_plaza') {
      // Landmark stone square with tall clock tower, 4 glowing clock dials & spire
      this.addFoundation(g, 14.0, 14.0);
      const plaza = new THREE.Mesh(this.boxGeo(13.8, 0.26, 13.8), this.pathStoneMat);
      plaza.position.y = 0.13; plaza.receiveShadow = true; g.add(plaza);
      const base = new THREE.Mesh(this.boxGeo(5.6, 3.2, 5.6), this.plinthMat);
      base.position.y = 1.6; base.castShadow = !IS_SOFTWARE_GL; g.add(base);
      const shaft = new THREE.Mesh(this.boxGeo(4.2, 13.5, 4.2), facadeMat('brick', '#ceb49a', 2, 5));
      shaft.position.y = 9.95; shaft.castShadow = !IS_SOFTWARE_GL; g.add(shaft);
      const belfry = new THREE.Mesh(this.boxGeo(4.6, 3.6, 4.6), whiteMat);
      belfry.position.y = 18.2; g.add(belfry);
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2;
        const face = new THREE.Mesh(this.cylGeo(1.15, 1.15, 0.18, 16), this.floodLampMat);
        face.rotation.x = Math.PI / 2;
        face.rotation.z = ang;
        face.position.set(Math.sin(ang) * 2.34, 18.2, Math.cos(ang) * 2.34);
        g.add(face);
      }
      const spire = new THREE.Mesh(this.coneGeo(3.2, 6.2, 4), this.roofTerracotta);
      spire.rotation.y = Math.PI / 4; spire.position.y = 23.0; spire.castShadow = !IS_SOFTWARE_GL; g.add(spire);
      this.addAviationBeacon(g, 0, 26.25, 0);
      this.addBollardRow(g, [[-2.6, 5.8], [2.6, 5.8], [-5.8, 2.6], [5.8, 2.6]], 0.26);
      const ctGlow = new THREE.Mesh(this.aoDiscGeo, this.porchGlowMat);
      ctGlow.position.set(0, 0.3, 0); ctGlow.scale.set(9.6, 1, 9.6); g.add(ctGlow);
      for (const sx of [-4.6, 4.6]) {
        for (const sz of [-4.6, 4.6]) {
          this.addYardTree(g, sx, sz, 0.72, seed + Math.round(sx + sz), 0.27);
        }
      }

    } else if (id === 'riverfront_pier') {
      // Timber boardwalk extending outward with wooden pilings, pergola & moored boat
      this.addFoundation(g, 13.4, 8.2, 2.2);
      const bank = new THREE.Mesh(this.boxGeo(13.6, 0.36, 7.8), this.pathStoneMat);
      bank.position.set(0, 0.18, -3.2); bank.receiveShadow = true; g.add(bank);
      const deck = new THREE.Mesh(this.boxGeo(8.2, 0.34, 10.6), woodMat);
      deck.position.set(0, 0.36, 3.2); deck.castShadow = !IS_SOFTWARE_GL; deck.receiveShadow = true; g.add(deck);
      for (const px of [-3.4, 3.4]) {
        for (const pz of [-0.6, 3.2, 7.2]) {
          const piling = new THREE.Mesh(this.cylGeo(0.28, 0.32, 4.8, 8), woodMat);
          piling.position.set(px, -1.3, pz); g.add(piling);
          const bollard = new THREE.Mesh(this.cylGeo(0.16, 0.18, 1.35, 6), this.roofDarkMat);
          bollard.position.set(px, 1.1, pz); g.add(bollard);
          if (pz === 7.2) {
            const lamp = new THREE.Mesh(this.boxGeo(0.32, 0.32, 0.32), this.floodLampMat);
            lamp.position.set(px, 1.9, pz); g.add(lamp);
          }
        }
      }
      const pergola = new THREE.Mesh(this.boxGeo(6.8, 0.22, 3.8), this.awnMats[0]);
      pergola.position.set(0, 3.1, -2.6); pergola.castShadow = !IS_SOFTWARE_GL; g.add(pergola);
      // Small moored rowboat alongside pier
      const boat = new THREE.Mesh(this.boxGeo(1.75, 0.52, 3.8), whiteMat);
      boat.position.set(5.4, -0.7, 4.2); boat.rotation.y = 0.14; g.add(boat);
      const seat = new THREE.Mesh(this.boxGeo(1.4, 0.18, 0.65), woodMat);
      seat.position.set(5.4, -0.35, 4.2); g.add(seat);

    } else if (id === 'solar_plant') {
      this.addFoundation(g, 19.0, 15.0);
      const pad = new THREE.Mesh(this.boxGeo(18.6, 0.22, 14.6), this.plinthMat);
      pad.position.y = 0.11; pad.receiveShadow = true; g.add(pad);
      for (let r = -1; r <= 1; r++) {
        for (let c = -1; c <= 1; c++) {
          const panel = new THREE.Mesh(this.boxGeo(4.8, 0.18, 3.1), solarMat);
          panel.position.set(c * 5.6, 1.45, r * 4.2);
          panel.rotation.x = 0.32 + (v % 2) * 0.12; panel.castShadow = !IS_SOFTWARE_GL; g.add(panel);
          const post = new THREE.Mesh(this.cylGeo(0.14, 0.18, 1.4, 6), this.steelMat);
          post.position.set(c * 5.6, 0.7, r * 4.2); g.add(post);
        }
      }
      const inv = new THREE.Mesh(this.boxGeo(2.8, 2.2, 2.0), v % 2 === 0 ? whiteMat : amberMat);
      inv.position.set(7.4, 1.1, 5.2); g.add(inv);

    } else if (id === 'water_tower') {
      this.addFoundation(g, 6.8, 6.8, 2.4);
      for (const sx of [-2.0, 2.0]) for (const sz of [-2.0, 2.0]) {
        this.addContactPad(g, sx, sz, 1.25, 0.16);
        const leg = new THREE.Mesh(this.cylGeo(0.22, 0.32, 10.5, 6), this.steelMat);
        leg.position.set(sx, 5.25, sz); leg.castShadow = !IS_SOFTWARE_GL; g.add(leg);
      }
      this.addContactPad(g, 0, 0, 1.35, 0.16);
      const brace = new THREE.Mesh(this.boxGeo(4.2, 0.25, 4.2), this.steelMat); brace.position.y = 5.4; g.add(brace);
      const tank = new THREE.Mesh(this.cylGeo(3.6, 3.6, 5.2, 16), v % 2 === 0 ? waterTankMat : whiteMat);
      tank.position.y = 12.6; tank.castShadow = !IS_SOFTWARE_GL; g.add(tank);
      const cap = new THREE.Mesh(this.coneGeo(3.9, 2.2, 16), v % 2 === 0 ? whiteMat : waterTankMat);
      cap.position.y = 16.3; g.add(cap);
      const pipe = new THREE.Mesh(this.cylGeo(0.45, 0.45, 10.2, 8), this.steelMat); pipe.position.y = 5.1; g.add(pipe);

    } else if (id === 'water_pump') {
      this.addFoundation(g, 13.0, 11.0);
      const hall = new THREE.Mesh(this.boxGeo(10.6, 4.8, 7.6), facadeMat('brick', '#cbd8e6', 3, 1));
      hall.position.set(0, 2.4, -0.8); hall.castShadow = !IS_SOFTWARE_GL; g.add(hall);
      const roof = new THREE.Mesh(this.boxGeo(11.0, 0.55, 8.2), waterTankMat); roof.position.set(0, 5.0, -0.8); g.add(roof);
      for (const px of [-2.8, 2.8]) {
        const p = new THREE.Mesh(this.cylGeo(0.55, 0.55, 4.8, 10), waterTankMat);
        p.rotation.x = Math.PI / 2; p.position.set(px, 1.3, 4.0); g.add(p);
      }
      const tank = new THREE.Mesh(this.cylGeo(2.0, 2.0, 5.6, 12), this.steelMat); tank.position.set(v % 2 === 0 ? 3.2 : -3.2, 2.8, -1.6); g.add(tank);

    } else if (id === 'primary_school') {
      this.addFoundation(g, 16, 13);
      const body = new THREE.Mesh(this.boxGeo(13.5, 5.2, 8.2), facadeMat('brick', v % 2 === 0 ? '#b87d68' : '#c9b38f', 4, 2));
      body.position.set(0, 2.6, -1.2); body.castShadow = !IS_SOFTWARE_GL; g.add(body);
      const roof = new THREE.Mesh(this.boxGeo(14.0, 0.6, 8.8), v % 2 === 0 ? this.roofDarkMat : this.roofTerracotta); roof.position.set(0, 5.5, -1.2); g.add(roof);
      const bell = new THREE.Mesh(this.boxGeo(1.4, 1.3, 1.4), this.plinthMat); bell.position.set(v % 2 === 0 ? 0 : -4.2, 6.45, -1.2);
      const bellCap = new THREE.Mesh(this.coneGeo(1.18, 0.85, 4), this.roofDarkMat);
      bellCap.rotation.y = Math.PI / 4; bellCap.position.set(bell.position.x, 7.52, -1.2);
      g.add(bell, bellCap);
      const court = new THREE.Mesh(this.boxGeo(10, 0.14, 3.6), greenMat); court.position.set(0, 0.08, 4.4); g.add(court);

    } else if (id === 'college') {
      this.addFoundation(g, 20, 16);
      const main = new THREE.Mesh(this.boxGeo(16, 8.2, 10), facadeMat('brick', v % 2 === 0 ? '#cbb9a6' : '#bfc8d1', 5, 3));
      main.position.set(0, 4.1, -1.0); main.castShadow = !IS_SOFTWARE_GL; g.add(main);
      const wing = new THREE.Mesh(this.boxGeo(6.5, 6.0, 6.5), facadeMat('glass', '#9eb8cf', 5, 4));
      wing.position.set(v % 2 === 0 ? -5.0 : 5.0, 3.0, 3.4); wing.castShadow = !IS_SOFTWARE_GL; g.add(wing);
      const quad = new THREE.Mesh(this.boxGeo(8, 0.18, 4.6), this.yardMat); quad.position.set(v % 2 === 0 ? 3.2 : -3.2, 0.09, 4.6); g.add(quad);
      this.addRooftopDetails(g, 16, 10, 8.2, seed);

    } else if (id === 'university') {
      this.addFoundation(g, 26, 20);
      const campus = new THREE.Mesh(this.boxGeo(25, 0.2, 19), this.yardMat); campus.position.y = 0.1; g.add(campus);
      const hall = new THREE.Mesh(this.boxGeo(19, 10.5, 11.5), facadeMat('brick', v % 2 === 0 ? '#dfd5c6' : '#d6c9b8', 6, 4));
      hall.position.set(0, 5.25, -2.0); hall.castShadow = !IS_SOFTWARE_GL; g.add(hall);
      const tower = new THREE.Mesh(this.boxGeo(3.8, 18.5, 3.8), whiteMat); tower.position.set(v % 2 === 0 ? 0 : 6.2, 9.25, 3.2); tower.castShadow = !IS_SOFTWARE_GL; g.add(tower);
      const spire = new THREE.Mesh(this.coneGeo(2.6, 5.0, 4), goldMat); spire.rotation.y = Math.PI / 4; spire.position.set(tower.position.x, 21.0, 3.2); g.add(spire);
      this.addAviationBeacon(g, tower.position.x, 23.6, 3.2);
      this.addBollardRow(g, [[-6.5, 8.2], [-3.2, 8.2], [3.2, 8.2], [6.5, 8.2]], 0.2);
      const uniGlow = new THREE.Mesh(this.aoDiscGeo, this.porchGlowMat);
      uniGlow.position.set(0, 0.26, 6.5); uniGlow.scale.set(8.5, 1, 5.0); g.add(uniGlow);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(3.8, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.glassMat);
      dome.position.set(-5.6, 10.5, -2.0); g.add(dome);

    } else if (id === 'clinic') {
      this.addFoundation(g, 14, 12);
      const body = new THREE.Mesh(this.boxGeo(11.5, 5.6, 8.5), facadeMat('glass', '#e5edf2', 3, 2));
      body.position.y = 2.8; body.castShadow = !IS_SOFTWARE_GL; g.add(body);
      const c1 = new THREE.Mesh(this.boxGeo(2.2, 0.55, 0.25), redMat);
      const c2 = new THREE.Mesh(this.boxGeo(0.55, 2.2, 0.25), redMat);
      c1.position.set(0, 4.4, 4.35); c2.position.set(0, 4.4, 4.35); g.add(c1, c2);
      this.addRooftopDetails(g, 11.5, 8.5, 5.6, seed);

    } else if (id === 'major_hospital') {
      this.addFoundation(g, 24, 19);
      const base = new THREE.Mesh(this.boxGeo(21, 5.8, 14.5), whiteMat); base.position.y = 2.9; base.castShadow = !IS_SOFTWARE_GL; g.add(base);
      const tx = v % 2 === 0 ? -2.5 : 2.5;
      const tower = new THREE.Mesh(this.boxGeo(13.5, 16.5, 9.5), facadeMat('glass', '#9eb8cf', 5, 4));
      tower.position.set(tx, 11.2, -1.0); tower.castShadow = !IS_SOFTWARE_GL; g.add(tower);
      this.addHelipad(g, -tx * 2.4, 6.0, 2.2);
      const c1 = new THREE.Mesh(this.boxGeo(3.4, 0.85, 0.3), redMat);
      const c2 = new THREE.Mesh(this.boxGeo(0.85, 3.4, 0.3), redMat);
      c1.position.set(tx, 16.0, 3.85); c2.position.set(tx, 16.0, 3.85); g.add(c1, c2);
      this.addBollardRow(g, [[-7.0, 8.2], [-3.5, 8.2], [3.5, 8.2], [7.0, 8.2]], 0.14);
      const hGlow = new THREE.Mesh(this.aoDiscGeo, this.porchGlowMat);
      hGlow.position.set(0, 0.2, 8.0); hGlow.scale.set(7.4, 1, 4.2); g.add(hGlow);
      this.addAviationBeacon(g, tx, 20.0, -1.0);

    } else if (id === 'police_station' || id === 'police_hq') {
      const isHQ = id === 'police_hq';
      this.addFoundation(g, isHQ ? 20 : 14, isHQ ? 16 : 12);
      const w = isHQ ? 16.5 : 11.2, h = isHQ ? 12.2 : 6.0, d = isHQ ? 11.5 : 8.5;
      const body = new THREE.Mesh(this.boxGeo(w, h, d), isHQ ? facadeMat('glass', '#9eb8cf', 5, 4) : facadeMat('brick', '#cfd8e3', 4, 2));
      body.position.y = h / 2; body.castShadow = !IS_SOFTWARE_GL; g.add(body);
      const band = new THREE.Mesh(this.boxGeo(w + 0.35, 0.85, d + 0.35), blueMat); band.position.y = h - 0.8; g.add(band);
      const ant = new THREE.Mesh(this.cylGeo(0.08, 0.18, isHQ ? 8 : 4.2, 6), this.steelMat);
      ant.position.set(v % 2 === 0 ? w * 0.25 : -w * 0.25, h + (isHQ ? 4 : 2.1), -d * 0.2); g.add(ant);
      this.addRooftopDetails(g, w, d, h, seed);

    } else if (id === 'fire_station' || id === 'fire_hq') {
      const isHQ = id === 'fire_hq';
      this.addFoundation(g, isHQ ? 20 : 14, isHQ ? 16 : 12);
      const w = isHQ ? 17 : 11.5, h = isHQ ? 8.6 : 5.8, d = isHQ ? 11.5 : 8.5;
      const body = new THREE.Mesh(this.boxGeo(w, h, d), facadeMat('brick', '#b87d68', 4, 2));
      body.position.y = h / 2; body.castShadow = !IS_SOFTWARE_GL; g.add(body);
      const bays = isHQ ? 3 : 2;
      for (let i = 0; i < bays; i++) {
        const door = new THREE.Mesh(this.boxGeo(3.2, 3.2, 0.25), redMat);
        door.position.set((i - (bays - 1) / 2) * 4.2, 1.65, d / 2 + 0.08); g.add(door);
      }
      const hoseTower = new THREE.Mesh(this.boxGeo(2.6, isHQ ? 14 : 9.2, 2.6), whiteMat);
      hoseTower.position.set(v % 2 === 0 ? -w * 0.36 : w * 0.36, isHQ ? 7 : 4.6, -d * 0.25); hoseTower.castShadow = !IS_SOFTWARE_GL; g.add(hoseTower);
      this.addRooftopDetails(g, w, d, h, seed);

    } else if (id === 'power_plant') {
      this.addFoundation(g, 24, 20);
      const hallGroup = new THREE.Group();
      hallGroup.position.set(-2.5, 0, -1.5);
      const hall = new THREE.Mesh(this.boxGeo(15.5, 7.6, 11.5), facadeMat('industrial', v % 2 === 0 ? '#7c828a' : '#8a7e72', 4, 2));
      hall.position.set(0, 3.8, 0); hall.castShadow = !IS_SOFTWARE_GL; hall.receiveShadow = true; hallGroup.add(hall);
      this.addRooftopDetails(hallGroup, 15.5, 11.5, 7.6, seed);
      g.add(hallGroup);
      for (const tz of [-4.2, 3.2]) {
        const tower = new THREE.Mesh(this.cylGeo(2.4, 3.6, 13.5, 14), this.plinthMat);
        tower.position.set(6.2, 6.75, tz); tower.castShadow = !IS_SOFTWARE_GL; g.add(tower);
        const rim = new THREE.Mesh(this.cylGeo(2.55, 2.4, 0.65, 14), this.roofDarkMat);
        rim.position.set(6.2, 13.5, tz); g.add(rim);
      }
      const stack = new THREE.Mesh(this.cylGeo(0.65, 1.0, 21.0, 10), whiteMat);
      stack.position.set(-7.5, 10.5, -5.2); stack.castShadow = !IS_SOFTWARE_GL; g.add(stack);
      const stripe = new THREE.Mesh(this.cylGeo(0.76, 0.8, 1.6, 10), redMat); stripe.position.set(-7.5, 18.2, -5.2); g.add(stripe);
      g.userData.smokeAnchors = [
        [-7.5, 21.4, -5.2],
        [6.2, 14.0, -4.2],
        [6.2, 14.0, 3.2],
      ];

    } else if (id === 'tech_depot') {
      this.addFoundation(g, 16, 13);
      const hall = new THREE.Mesh(this.boxGeo(12.2, 5.2, 8.2), facadeMat('industrial', '#cfd6dc', 3, 2));
      hall.position.set(-1, 2.6, -1.0); hall.castShadow = !IS_SOFTWARE_GL; g.add(hall);
      const band = new THREE.Mesh(this.boxGeo(12.4, 0.6, 8.4), v % 2 === 0 ? amberMat : purpleMat); band.position.set(-1, 4.6, -1.0); g.add(band);
      const dish = new THREE.Mesh(this.cylGeo(0.15, 0.2, 3.6, 6), this.steelMat); dish.position.set(4.8, 1.8, 2.6); g.add(dish);
      const box = new THREE.Mesh(this.boxGeo(2.2, 2.2, 1.8), this.steelMat); box.position.set(4.8, 1.1, -2.0); g.add(box);

    } else if (id === 'library') {
      this.addFoundation(g, 16, 14);
      const body = new THREE.Mesh(this.boxGeo(13, 6.2, 10), facadeMat('brick', v % 2 === 0 ? '#e2d7c5' : '#cfc9bf', 4, 2));
      body.position.y = 3.1; body.castShadow = !IS_SOFTWARE_GL; g.add(body);
      for (let i = -2; i <= 2; i++) {
        const col = new THREE.Mesh(this.cylGeo(0.28, 0.32, 5.4, 8), whiteMat); col.position.set(i * 2.3, 2.7, 5.35); g.add(col);
      }
      const pediment = new THREE.Mesh(this.boxGeo(13.6, 0.95, 11.4), whiteMat); pediment.position.set(0, 6.2, 0.4); g.add(pediment);
      this.addBollardRow(g, [[-4.8, 6.2], [-2.4, 6.2], [2.4, 6.2], [4.8, 6.2]], 0.14);
      const libGlow = new THREE.Mesh(this.aoDiscGeo, this.porchGlowMat);
      libGlow.position.set(0, 0.2, 5.8); libGlow.scale.set(6.8, 1, 3.6); g.add(libGlow);

    } else if (id === 'shopping_mall') {
      this.addFoundation(g, 24, 20);
      const base = new THREE.Mesh(this.boxGeo(21.5, 7.6, 16.5), facadeMat('glass', v % 2 === 0 ? '#dce4ec' : '#dfd4c6', 6, 3));
      base.position.y = 3.8; base.castShadow = !IS_SOFTWARE_GL; g.add(base);
      const atrium = new THREE.Mesh(new THREE.SphereGeometry(5.6, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.glassMat);
      atrium.scale.set(1.3, 0.65, 1.0); atrium.position.y = 7.6; g.add(atrium);
      const sign = new THREE.Mesh(this.boxGeo(8.5, 1.4, 0.4), v % 2 === 0 ? purpleMat : this.awnMats[1]);
      sign.position.set(0, 6.4, 8.45); g.add(sign);
      this.addRooftopDetails(g, 21.5, 16.5, 7.6, seed);

    } else if (id === 'forest_cluster') {
      // Dense grove of swaying pine & deciduous trees batched via InstancedMesh (5 draw calls total!)
      this.addFoundation(g, 10.6, 10.6, 2.2);
      const turf = new THREE.Mesh(this.boxGeo(11.0, 0.26, 11.0), this.yardMat);
      turf.position.y = 0.12; turf.receiveShadow = true; g.add(turf);
      const mound = new THREE.Mesh(this.cylGeo(3.6, 5.1, 0.65, 10), this.hedgeMat);
      mound.position.y = 0.35; mound.receiveShadow = true; g.add(mound);
      const spots = [
        [-3.4, -3.1, 1.08, true], [2.9, -2.9, 1.02, false], [-3.6, 2.2, 0.94, false],
        [3.1, 2.7, 1.16, true], [0.0, -0.3, 1.38, true], [-0.4, 3.6, 0.88, true],
        [0.4, -3.8, 0.92, false], [-1.9, -0.5, 1.0, false], [1.8, 0.3, 1.05, true],
        [-2.0, -2.2, 0.82, true], [2.1, -1.3, 0.86, false], [1.2, 2.1, 0.9, false],
        [-1.7, 2.5, 0.84, true], [3.7, -0.2, 0.78, true],
      ];
      const pines = spots.filter((s) => s[3]);
      const decs = spots.filter((s) => !s[3]);
      const tInst = new THREE.InstancedMesh(this.forestTrunkGeo, woodMat, spots.length);
      const aoInst = new THREE.InstancedMesh(this.aoDiscGeo, this.aoMat, spots.length);
      const pLoInst = new THREE.InstancedMesh(this.forestPineLoGeo, this.leafMats[seed % this.leafMats.length], pines.length);
      const pHiInst = new THREE.InstancedMesh(this.forestPineHiGeo, this.leafMats[(seed + 1) % this.leafMats.length], pines.length);
      const dInst = new THREE.InstancedMesh(this.forestDecGeo, this.leafMats[(seed + 2) % this.leafMats.length], decs.length);
      pLoInst.castShadow = !IS_SOFTWARE_GL;
      pHiInst.castShadow = !IS_SOFTWARE_GL;
      dInst.castShadow = !IS_SOFTWARE_GL;
      let pi = 0, di = 0;
      spots.forEach(([tx, tz, sc, isPine], idx) => {
        const yBase = 0.32 + Math.max(0, 1 - Math.hypot(tx, tz) / 5.2) * 0.28;
        _quat.setFromAxisAngle(_yAxis, (idx * 2.17 + seed) % (Math.PI * 2));
        _v3a.set(tx, yBase, tz);
        _v3b.set(sc, sc * (0.94 + ((idx + seed) % 3) * 0.08), sc);
        _mat4.compose(_v3a, _quat, _v3b);
        tInst.setMatrixAt(idx, _mat4);
        if (isPine) {
          pLoInst.setMatrixAt(pi, _mat4);
          pHiInst.setMatrixAt(pi, _mat4);
          pi++;
        } else {
          dInst.setMatrixAt(di++, _mat4);
        }
        _quat.identity();
        _v3a.set(tx, yBase + 0.36, tz);
        _v3b.set(3.2 * sc, 1, 3.2 * sc);
        _mat4.compose(_v3a, _quat, _v3b);
        aoInst.setMatrixAt(idx, _mat4);
      });
      tInst.computeBoundingSphere(); aoInst.computeBoundingSphere();
      pLoInst.computeBoundingSphere(); pHiInst.computeBoundingSphere(); dInst.computeBoundingSphere();
      g.add(aoInst, tInst, pLoInst, pHiInst, dInst);
      // River stones accent
      const rock = new THREE.Mesh(this.boxGeo(1.3, 0.65, 1.0), this.slateMat);
      rock.position.set(3.4, 0.4, -0.2); rock.rotation.y = 0.6; g.add(rock);

    } else if (id === 'garden') {
      // Formal botanical garden: stone cross paths, flowerbeds, trimmed hedges & central fountain
      this.addFoundation(g, 11.0, 11.0, 2.2);
      const lawn = new THREE.Mesh(this.boxGeo(11.4, 0.22, 11.4), this.turfMatB);
      lawn.position.y = 0.11; lawn.receiveShadow = true; g.add(lawn);
      const pNS = new THREE.Mesh(this.boxGeo(2.0, 0.26, 11.2), this.pathStoneMat);
      const pEW = new THREE.Mesh(this.boxGeo(11.2, 0.26, 2.0), this.pathStoneMat);
      pNS.position.y = 0.13; pEW.position.y = 0.13; g.add(pNS, pEW);
      const plaza = new THREE.Mesh(this.cylGeo(2.7, 2.8, 0.28, 16), this.pathStoneMat);
      plaza.position.y = 0.14; plaza.receiveShadow = true; g.add(plaza);
      // Central fountain basin & spout
      const basin = new THREE.Mesh(this.cylGeo(1.65, 1.5, 0.65, 14), whiteMat);
      basin.position.y = 0.55; g.add(basin);
      const pool = new THREE.Mesh(this.cylGeo(1.35, 1.35, 0.16, 14), waterTankMat);
      pool.position.y = 0.85; g.add(pool);
      const tier = new THREE.Mesh(this.cylGeo(0.45, 0.25, 1.25, 10), whiteMat);
      tier.position.y = 1.2; g.add(tier);
      // 4 symmetrical flower beds + corner hedges
      let fi = 0;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const bed = new THREE.Mesh(this.boxGeo(3.2, 0.28, 3.2), this.hedgeMat);
          bed.position.set(sx * 3.3, 0.24, sz * 3.3); g.add(bed);
          for (const fx of [-0.8, 0.8]) {
            for (const fz of [-0.8, 0.8]) {
              const fl = new THREE.Mesh(this.coneGeo(0.48, 0.52, 5), this.flowerMats[(fi + seed) % this.flowerMats.length]);
              fl.position.set(sx * 3.3 + fx, 0.58, sz * 3.3 + fz); g.add(fl);
              fi++;
            }
          }
          // Low warm lantern post near path corners
          const post = new THREE.Mesh(this.cylGeo(0.08, 0.1, 1.9, 6), this.roofDarkMat);
          post.position.set(sx * 1.4, 1.0, sz * 4.4);
          const bulb = new THREE.Mesh(this.boxGeo(0.28, 0.28, 0.28), this.floodLampMat);
          bulb.position.set(sx * 1.4, 2.02, sz * 4.4);
          g.add(post, bulb);
        }
      }
      // Corner benches
      for (const bx of [-2.2, 2.2]) {
        const bench = new THREE.Mesh(this.boxGeo(1.25, 0.35, 0.45), woodMat);
        bench.position.set(bx, 0.36, -1.65); g.add(bench);
      }

    } else if (id === 'city_park') {
      // Community park with walking loop, pavilion gazebo, duck pond, shade trees & warm lamps
      this.addFoundation(g, 16.8, 14.8, 2.4);
      const lawn = new THREE.Mesh(this.boxGeo(17.4, 0.24, 15.4), this.turfMatB);
      lawn.position.y = 0.12; lawn.receiveShadow = true; g.add(lawn);
      const ringPath = new THREE.Mesh(this.cylGeo(6.4, 6.4, 0.28, 20), this.pathStoneMat);
      ringPath.scale.set(1.12, 1, 0.92); ringPath.position.y = 0.14; ringPath.receiveShadow = true; g.add(ringPath);
      const innerLawn = new THREE.Mesh(this.cylGeo(4.8, 4.8, 0.3, 20), this.turfMatA);
      innerLawn.scale.set(1.12, 1, 0.92); innerLawn.position.y = 0.15; innerLawn.receiveShadow = true; g.add(innerLawn);
      // Small pond
      const pond = new THREE.Mesh(this.cylGeo(2.8, 2.8, 0.18, 16), waterTankMat);
      pond.scale.set(1.2, 1, 0.85); pond.position.set(-1.7, 0.28, 1.0); g.add(pond);
      // Gazebo pavilion
      const gzX = 2.1, gzZ = -0.7;
      this.addContactPad(g, gzX, gzZ, 3.1, 0.27);
      const deck = new THREE.Mesh(this.cylGeo(2.2, 2.4, 0.45, 8), this.pathStoneMat);
      deck.position.set(gzX, 0.32, gzZ); g.add(deck);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const p = new THREE.Mesh(this.cylGeo(0.11, 0.12, 2.6, 6), whiteMat);
        p.position.set(gzX + Math.cos(ang) * 1.75, 1.65, gzZ + Math.sin(ang) * 1.75); g.add(p);
      }
      const gRoof = new THREE.Mesh(this.coneGeo(2.7, 1.75, 8), this.roofTerracotta);
      gRoof.position.set(gzX, 3.8, gzZ); gRoof.castShadow = !IS_SOFTWARE_GL; g.add(gRoof);
      // Perimeter shade trees, benches & warm glowing lamp pools
      const parkTrees = [[-6.5, -4.8, 1.05], [6.4, -4.6, 0.95], [-6.8, 4.6, 1.15], [6.5, 4.8, 1.0], [-4.8, -5.6, 0.78], [4.2, 5.2, 0.86]];
      parkTrees.forEach(([tx, tz, sc], idx) => this.addYardTree(g, tx, tz, sc, seed + idx, 0.27));
      const benches = [[0, 4.6, 0], [0, -4.6, 0], [-6.1, 0, Math.PI / 2], [6.1, 0, Math.PI / 2]];
      for (const [bx, bz, byaw] of benches) {
        const seat = new THREE.Mesh(this.boxGeo(1.75, 0.24, 0.55), woodMat);
        seat.position.set(bx, 0.48, bz); seat.rotation.y = byaw; seat.castShadow = !IS_SOFTWARE_GL;
        const back = new THREE.Mesh(this.boxGeo(1.75, 0.42, 0.14), woodMat);
        back.position.set(bx + Math.sin(byaw) * 0.22, 0.74, bz + Math.cos(byaw) * 0.22);
        back.rotation.y = byaw;
        g.add(seat, back);
      }
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const lx = Math.cos(ang) * 6.0;
        const lz = Math.sin(ang) * 4.8;
        const lp = new THREE.Mesh(this.cylGeo(0.08, 0.11, 3.1, 6), this.roofDarkMat);
        lp.position.set(lx, 1.65, lz);
        const globe = new THREE.Mesh(this.boxGeo(0.36, 0.36, 0.36), this.floodLampMat);
        globe.position.set(lx, 3.3, lz);
        const poolGlow = new THREE.Mesh(this.aoDiscGeo, this.parkGlowMat);
        poolGlow.position.set(lx, 0.31, lz);
        poolGlow.scale.set(5.4, 1, 5.4);
        g.add(lp, globe, poolGlow);
      }

    } else if (id === 'sports_stadium') {
      // Procedural seated oval stadium with striped turf pitch, corner canopy arches & 4 floodlight towers
      this.addFoundation(g, 32.0, 24.0, 3.2);
      const apron = new THREE.Mesh(this.boxGeo(33.2, 0.3, 25.2), this.pathStoneMat);
      apron.position.y = 0.15; apron.receiveShadow = true; g.add(apron);

      // Outer bowl shell (tiered oval)
      const outerWall = new THREE.Mesh(this.cylGeo(14.6, 15.4, 5.4, 28), this.whiteMat);
      outerWall.scale.set(1.06, 1, 0.76);
      outerWall.position.y = 2.7; outerWall.castShadow = !IS_SOFTWARE_GL; outerWall.receiveShadow = true; g.add(outerWall);

      // Tiered spectator seating rings (blue & pale accents around recessed oval)
      const rim = new THREE.Mesh(new THREE.TorusGeometry(13.1, 1.7, 8, 28), this.seatTierMatB);
      rim.rotation.x = Math.PI / 2; rim.scale.set(1.06, 0.75, 0.72); rim.position.y = 5.45; rim.castShadow = !IS_SOFTWARE_GL; g.add(rim);
      const upperDeck = new THREE.Mesh(new THREE.TorusGeometry(12.2, 1.25, 6, 28), this.seatTierMatA);
      upperDeck.rotation.x = Math.PI / 2; upperDeck.scale.set(1.05, 0.74, 0.85); upperDeck.position.y = 4.25; g.add(upperDeck);
      const lowerDeck = new THREE.Mesh(new THREE.TorusGeometry(10.8, 1.0, 6, 28), this.seatTierMatB);
      lowerDeck.rotation.x = Math.PI / 2; lowerDeck.scale.set(1.04, 0.73, 0.7); lowerDeck.position.y = 2.75; g.add(lowerDeck);

      // Dark inner base floor + striped turf football pitch
      const pitchBase = new THREE.Mesh(this.cylGeo(10.6, 10.6, 1.8, 24), this.turfMatA);
      pitchBase.scale.set(1.02, 1, 0.7); pitchBase.position.y = 1.0; pitchBase.receiveShadow = true; g.add(pitchBase);
      for (let i = -3; i <= 3; i++) {
        const stripe = new THREE.Mesh(this.boxGeo(2.05, 0.08, 10.4), i % 2 === 0 ? this.turfMatB : this.turfMatA);
        stripe.position.set(i * 2.05, 1.92, 0); stripe.receiveShadow = true; g.add(stripe);
      }
      // Pitch markings (touchlines, halfway line, center circle, goals)
      const lineGeo = this.boxGeo(14.8, 0.06, 0.16);
      const tTop = new THREE.Mesh(lineGeo, whiteMat); tTop.position.set(0, 1.96, -4.9);
      const tBot = new THREE.Mesh(lineGeo, whiteMat); tBot.position.set(0, 1.96, 4.9);
      const halfLine = new THREE.Mesh(this.boxGeo(0.16, 0.06, 9.9), whiteMat); halfLine.position.set(0, 1.96, 0);
      const centerRing = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.07, 6, 18), whiteMat);
      centerRing.rotation.x = Math.PI / 2; centerRing.position.set(0, 1.98, 0);
      g.add(tTop, tBot, halfLine, centerRing);
      for (const gx of [-7.35, 7.35]) {
        const goal = new THREE.Mesh(this.boxGeo(0.45, 0.95, 2.5), whiteMat);
        goal.position.set(gx, 2.38, 0); g.add(goal);
      }

      // Twin curved roof canopy eaves along North & South grandstands
      for (const sz of [-1, 1]) {
        const canopy = new THREE.Mesh(this.boxGeo(19.5, 0.42, 3.8), this.steelMat);
        canopy.position.set(0, 7.25, sz * 9.8);
        canopy.rotation.x = sz * 0.12;
        canopy.castShadow = !IS_SOFTWARE_GL;
        g.add(canopy);
      }

      // 4 tall corner floodlight towers with dusk-glowing light banks
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const lx = sx * 13.6;
          const lz = sz * 9.6;
          this.addContactPad(g, lx, lz, 2.1, 0.32);
          const mast = new THREE.Mesh(this.cylGeo(0.24, 0.42, 16.5, 6), this.steelMat);
          mast.position.set(lx, 8.25, lz);
          mast.castShadow = !IS_SOFTWARE_GL;
          g.add(mast);
          const head = new THREE.Mesh(this.boxGeo(2.8, 1.5, 0.55), this.roofDarkMat);
          head.position.set(lx, 16.6, lz);
          head.lookAt(0, 2, 0);
          g.add(head);
          const panel = new THREE.Mesh(this.boxGeo(2.45, 1.15, 0.16), this.floodLampMat);
          panel.position.set(lx, 16.6, lz);
          panel.lookAt(0, 2, 0);
          panel.translateZ(0.26);
          g.add(panel);
        }
      }
      // Soft dusk/night pitch wash lit by the 4 floodlight towers
      const pitchGlow = new THREE.Mesh(this.aoDiscGeo, this.stadiumGlowMat);
      pitchGlow.position.set(0, 2.04, 0);
      pitchGlow.scale.set(20.5, 1, 13.5);
      g.add(pitchGlow);

    } else {
      this.addFoundation(g, 22, 22);
      const plaza = new THREE.Mesh(this.cylGeo(10.2, 10.6, 0.4, 20), whiteMat); plaza.position.y = 0.2; plaza.receiveShadow = true; g.add(plaza);
      const pool = new THREE.Mesh(this.cylGeo(6.4, 6.4, 0.16, 16), waterTankMat); pool.position.y = 0.42; g.add(pool);
      const mon = new THREE.Mesh(this.cylGeo(0.65, 1.9, 17.5, 8), this.steelMat); mon.position.y = 9.0; mon.castShadow = !IS_SOFTWARE_GL; g.add(mon);
      const crown = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.36, 10, 20), goldMat); crown.position.y = 13.5; crown.rotation.y = Math.PI / 4; g.add(crown);
    }
    return g;
  }

  createTransitStop(kind) {
    const g = new THREE.Group();
    if (kind === 'bus_stop') {
      const base = new THREE.Mesh(this.boxGeo(4.8, 0.28, 2.2), this.plinthMat); base.position.y = 0.14; g.add(base);
      const back = new THREE.Mesh(this.boxGeo(3.8, 2.2, 0.12), this.glassMat); back.position.set(0, 1.35, -0.78); g.add(back);
      const roof = new THREE.Mesh(this.boxGeo(4.2, 0.16, 1.8), this.awnMats[0]); roof.position.set(0, 2.48, -0.05); roof.castShadow = !IS_SOFTWARE_GL; g.add(roof);
      for (const sx of [-1.8, 1.8]) {
        const p = new THREE.Mesh(this.cylGeo(0.08, 0.08, 2.4, 6), this.steelMat); p.position.set(sx, 1.25, -0.72); g.add(p);
      }
      const sign = new THREE.Mesh(this.cylGeo(0.06, 0.06, 3.2, 6), this.steelMat); sign.position.set(2.15, 1.6, 0.65); g.add(sign);
      const plate = new THREE.Mesh(this.boxGeo(0.55, 0.55, 0.08), this.awnMats[0]); plate.position.set(2.15, 3.1, 0.65); g.add(plate);
    } else if (kind === 'tram_stop') {
      const plat = new THREE.Mesh(this.boxGeo(9.0, 0.42, 2.6), this.plinthMat); plat.position.y = 0.21; g.add(plat);
      const shelter = new THREE.Mesh(this.boxGeo(5.6, 0.18, 2.0), this.greenMat); shelter.position.set(0, 2.75, 0); shelter.castShadow = !IS_SOFTWARE_GL; g.add(shelter);
      const glass = new THREE.Mesh(this.boxGeo(5.2, 2.3, 0.12), this.glassMat); glass.position.set(0, 1.5, -0.82); g.add(glass);
      const pole = new THREE.Mesh(this.cylGeo(0.11, 0.13, 6.2, 6), this.steelMat); pole.position.set(-4.0, 3.1, -0.9); g.add(pole);
      const wireArm = new THREE.Mesh(this.boxGeo(0.12, 0.12, 3.8), this.steelMat); wireArm.position.set(-4.0, 5.9, 0.9); g.add(wireArm);
    } else {
      this.addFoundation(g, 24, 18);
      const plat = new THREE.Mesh(this.boxGeo(24, 0.65, 16), this.plinthMat); plat.position.y = 0.32; plat.receiveShadow = true; g.add(plat);
      const hall = new THREE.Mesh(this.boxGeo(16, 6.2, 8.2), this.facadeMat('glass', '#c8d6e3', 6, 3));
      hall.position.set(0, 3.4, -2.5); hall.castShadow = !IS_SOFTWARE_GL; g.add(hall);
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 17.2, 14, 1, false, 0, Math.PI), this.steelMat);
      arch.rotation.z = Math.PI / 2; arch.rotation.x = Math.PI / 2;
      arch.scale.set(1, 0.55, 1); arch.position.set(0, 6.2, -2.5); arch.castShadow = !IS_SOFTWARE_GL; g.add(arch);
      const canopy = new THREE.Mesh(this.boxGeo(22, 0.3, 4.2), this.roofDarkMat); canopy.position.set(0, 4.2, 3.6); canopy.castShadow = !IS_SOFTWARE_GL; g.add(canopy);
      for (const rz of [4.2, 5.6]) {
        const rail = new THREE.Mesh(this.boxGeo(120, 0.2, 0.16), this.steelMat); rail.position.set(0, 0.72, rz); g.add(rail);
      }
      const ballast = new THREE.Mesh(this.boxGeo(120, 0.3, 3.0), this.roofDarkMat); ballast.position.set(0, 0.45, 4.9); g.add(ballast);
    }
    return g;
  }

  // Returns visible vertical height above the building's base Y (ignores underground plinth skirt)
  getStructureHeight(mesh, baseY = 0, fallback = 10) {
    if (!mesh) return fallback;
    mesh.updateMatrixWorld(true);
    this._measureBox.setFromObject(mesh);
    if (!Number.isFinite(this._measureBox.max.y)) return fallback;
    return Math.max(4, this._measureBox.max.y - baseY);
  }

  // Safely disposes non-shared geometries/materials on a removed building or custom asset clone
  disposeStructureMesh(root) {
    if (!root) return;
    const disposedGeos = new Set();
    const disposedMats = new Set();
    root.traverse((obj) => {
      if (obj.userData && obj.userData.isSharedAsset) return;
      if (obj.isInstancedMesh && obj.dispose) obj.dispose();
      if (obj.geometry && !this._sharedGeos.has(obj.geometry) && !disposedGeos.has(obj.geometry)) {
        // Double-check against cache values in case a geometry was inserted externally
        let cached = false;
        for (const v of this._geoCache.values()) {
          if (v === obj.geometry) { cached = true; break; }
        }
        if (!cached) {
          obj.geometry.dispose();
          disposedGeos.add(obj.geometry);
        }
      }
      if (!obj.material || obj.isSprite) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || this._sharedMats.has(m) || disposedMats.has(m)) continue;
        let cached = false;
        for (const v of this._facadeCache.values()) {
          if (v === m) { cached = true; break; }
        }
        if (!cached) {
          m.dispose();
          disposedMats.add(m);
        }
      }
    });
  }
}
export const BuildingFactory = BuildingVariantFactory;
