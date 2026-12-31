import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  BUILD_CATALOG,
  CATALOG_MAP,
  CONFIG,
  GLB_SLOTS,
  IS_SOFTWARE_GL,
  LITERACY_CONFIG,
  MILESTONES,
  ROAD_TYPES,
  ROAD_TYPE_MAP,
  SIM_CONFIG,
  _v3a,
  _v3b,
  _v3c,
  _yAxis,
} from "./config";
import { getRiverSignedDist, getTerrainHeight } from "./terrain";
import { ProceduralTextures } from "./textures";
import { AudioEngine } from "./audio";
import { EnvironmentBuilder, LightingRig, createSkyEnvironmentMap } from "./environment";
import { AssetManager, UtilityIconFactory } from "./assets";
import { SpatialRegistry, requiresRoadAccess } from "./spatial";
import { BuildingFactory, computeLotSeed, getStructureUpkeep } from "./buildings";
import { RoadGraph, RoadMeshBuilder } from "./roads";
import { ZoningSystem } from "./zoning";
import { TrafficAndCitizens } from "./traffic";
import { buildingSVG, roadSVG } from "./citySvg";
import {
  CURRENT_SCHEMA_VERSION,
  loadCitizenMail,
  loadCityPreferences,
  loadSavedCityWithRecovery,
  parseImportedSaveJson,
  saveCitizenMail,
  saveCityPreferences,
  saveCitySnapshot,
} from "./storage";

export class CityBuilderApp {
  constructor() {
    this.budget = CONFIG.STARTING_BUDGET;
    this.xp = 0;
    this.unlockedLevel = 1;
    this.mode = 'camera'; // 'camera' | 'select' | 'build' | 'homes' | 'work' | 'utilities' | 'services' | 'zone' | 'bulldoze'
    this.selectedRoadId = 'four_lane';
    this.selectedZone = 'R';
    this.selectedItemId = {
      homes: 'house',
      work: 'small_shop',
      utilities: 'solar_plant',
      services: 'primary_school',
    };
    this.serviceCatFilter = 'edu';
    this.ghostYaw = 0;
    this.simSpeed = 1;
    this.orbitMode = false;
    this.hudCollapsed = false;
    const savedPrefs = loadCityPreferences(IS_SOFTWARE_GL ? 'low' : 'balanced');
    this.gfxPreset = IS_SOFTWARE_GL ? 'low' : savedPrefs.gfxPreset;
    this.audio = new AudioEngine();
    this.audio.setVolume(savedPrefs.audioVolume ?? 0.8);
    this.audio.setEnabled(savedPrefs.audioEnabled);
    this.dayMode = savedPrefs.dayMode;
    this._disposed = false;
    this._listeners = [];
    this._onWindowResize = null;
    this._onWindowKeyDown = null;
    this._onUnlockAudio = null;
    this.duskVal = 0;
    this.duskTarget = this.dayMode === 'dusk' ? 1 : 0;
    this.duskPhase = 0;
    this._lastAppliedDusk = -1;
    this._lastChimeAt = 0;

    this.taxRates = { occ: 8, biz: 9, mkt: 10 };
    const savedMail = loadCitizenMail();
    this.letters = savedMail.letters;
    this.cityState = {
      migrationOffset: 0,
      mailHappinessBonus: savedMail.bonusHappiness,
      civicTrust: Number.isFinite(savedMail.civicTrust) ? savedMail.civicTrust : SIM_CONFIG.DEFAULT_CIVIC_TRUST,
    };
    this.pulseFeed = [{ text: 'Starter power & water online. Build freely!', cls: 'good' }];
    this.placedItems = []; // { id, def, x, y, z, yaw, mesh, spatialId, hasPower, hasWater, badgeSprite, badgeKind }
    this.nextItemId = 1;

    this.selectedTarget = null; // { kind: 'item'|'plot', ref }
    this.movingTarget = null;   // { kind: 'item'|'plot', ref, yaw }

    this.pendingA = null;
    this.pendingB = null;
    this.snapTarget = null;
    this.activePointers = new Map();
    this.isDrawingRoad = false;
    this.isPaintingZone = false;
    this.lastPointerScreen = null;
    this.pointerDownScreen = null;
    this.pointerMoved = false;
    this.camResetAnim = null;
    this.toastTimer = 0;
    this._hudCache = {};
    this._lastHudPushAt = 0;
    this._lastHudResult = null;
    this._lastDeficitPulseAt = 0;
    this._pendingMoveRaf = 0;
    this._pendingMoveEvt = null;
    this._hadMultiTouch = false;
    this._thermalLevel = 0;
    this._emaFrameMs = 16.7;
    this._thermalSlowSec = 0;
    this._thermalFastSec = 0;
    this._thermalCooldownSec = 0;
    this._shadowFrameTick = 0;
    this._isPageHidden = false;
    this._onVisibilityChange = null;
    this._autosaveTimer = 0;
    this._isCoarsePointer = typeof window !== 'undefined' && Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

    this.initRenderer();
    this.initScene();
    this.initControls();
    this.initVisualHelpers();

    const loadRes = loadSavedCityWithRecovery(this.gfxPreset);
    if (loadRes.state) {
      const ok = this.applyCitySnapshot(loadRes.state, true);
      if (!ok) {
        this.buildStarterWorld();
      }
    } else {
      this.buildStarterWorld();
    }

    this.applyGraphicsPreset(this.gfxPreset, true);
    this.applyDusk(this.duskTarget);
    this.duskVal = this.duskTarget;
    this.bindUI();
    this.syncPrefIcons();
    this.initCitizenMail();
    this.bindPointers();
    this.refreshUtilityBadges();
    this.updateHUD(true);
    if (loadRes.message) {
      this.showToast(
        loadRes.message,
        loadRes.status === 'recovered_starter' ? 'warn' : 'ok',
        3200
      );
    }
    this.startLoop();
  }

  fmtMoney(v) {
    const n = Math.round(v);
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1000000) return `${sign}$${(abs / 1000000).toFixed(abs >= 10000000 ? 1 : 2)}M`;
    if (abs >= 100000) return `${sign}$${Math.round(abs / 1000)}k`;
    if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    return `${sign}$${abs}`;
  }

  applyDusk(k) {
    const c = Math.max(0, Math.min(1, k));
    this._lastAppliedDusk = c;
    if (this.scene && this._envDay && this._envDusk) {
      this.scene.environment = c > 0.55 ? this._envDusk : this._envDay;
    }
    if (this.renderer) {
      this.renderer.toneMappingExposure = 1.06 + c * 0.12;
    }
    if (this.lighting && this.lighting.setDusk) this.lighting.setDusk(c);
    if (this.env && this.env.setDusk) this.env.setDusk(c);
    if (this.buildings && this.buildings.setDusk) this.buildings.setDusk(c);
    if (this.roadBuilder && this.roadBuilder.setDusk) this.roadBuilder.setDusk(c);
    if (this.traffic && this.traffic.vFactory && this.traffic.vFactory.setDusk) this.traffic.vFactory.setDusk(c);
  }

  // Dirty-checked DOM updater (anti-lag: never touches DOM unless value actually changed!)
  setText(id, val) {
    if (this._hudCache[`t:${id}`] === val) return;
    this._hudCache[`t:${id}`] = val;
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  }
  setClass(id, cls) {
    if (this._hudCache[`c:${id}`] === cls) return;
    this._hudCache[`c:${id}`] = cls;
    const el = document.getElementById(id);
    if (el) el.className = cls;
  }
  setStyle(id, prop, val) {
    const k = `s:${id}:${prop}`;
    if (this._hudCache[k] === val) return;
    this._hudCache[k] = val;
    const el = document.getElementById(id);
    if (el) el.style[prop] = val;
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: !IS_SOFTWARE_GL, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(IS_SOFTWARE_GL ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = !IS_SOFTWARE_GL;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    const host = document.getElementById('canvas-host');
    if (host) {
      host.innerHTML = '';
      host.appendChild(this.renderer.domElement);
    }

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); cancelAnimationFrame(this.frameId); clearTimeout(this.frameId);
      document.getElementById('gl-fallback').classList.add('show');
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      document.getElementById('gl-fallback').classList.remove('show');
      this.startLoop();
    });
  }

  applyGraphicsPreset(preset, silent = false) {
    this.gfxPreset = preset;
    this._thermalLevel = 0;
    this._thermalSlowSec = 0;
    this._thermalFastSec = 0;
    this._thermalCooldownSec = 0;
    this._applyEffectiveQuality();
    this.setText('gfx-label', preset === 'high' ? 'HIGH' : preset === 'balanced' ? 'BAL' : 'LOW');
    if (!silent) this.showToast(`Graphics: ${preset.toUpperCase()}`, 'ok', 1500);
  }

  _applyEffectiveQuality() {
    if (!this.renderer) return;
    const preset = this.gfxPreset;
    const level = this._thermalLevel || 0;
    const mobileCap = this._isCoarsePointer ? 1.35 : 1.5;
    let dprCap = preset === 'high' ? mobileCap : preset === 'balanced' ? Math.min(mobileCap, 1.2) : 0.9;
    if (level === 1) dprCap = Math.min(dprCap, 1.0);
    if (level >= 2) dprCap = Math.min(dprCap, 0.8);
    const nextDpr = IS_SOFTWARE_GL ? 1 : Math.min(window.devicePixelRatio || 1, dprCap);
    if (Math.abs(this.renderer.getPixelRatio() - nextDpr) > 0.02) {
      this.renderer.setPixelRatio(nextDpr);
    }

    const wantShadows = !IS_SOFTWARE_GL && preset !== 'low' && level < 2;
    this.renderer.shadowMap.enabled = wantShadows;
    this.renderer.shadowMap.autoUpdate = wantShadows && level === 0;
    if (wantShadows && level > 0) this.renderer.shadowMap.needsUpdate = true;

    const shadowSize = preset === 'high' && level === 0 ? 2048 : 1024;
    const shadowRadius = level === 0 ? (preset === 'high' ? 2.4 : 1.8) : 1.1;
    if (this.lighting && this.lighting.setShadowQuality) {
      this.lighting.setShadowQuality(shadowSize, shadowRadius, wantShadows);
    } else if (this.lighting && this.lighting.sunLight) {
      this.lighting.sunLight.castShadow = wantShadows;
    }

    this._maxParticles = IS_SOFTWARE_GL ? 42 : level >= 2 ? 32 : level === 1 ? 68 : (preset === 'high' ? 120 : 88);
    if (this.traffic) {
      const baseCars = preset === 'high' ? 48 : preset === 'balanced' ? 32 : 18;
      const basePeds = preset === 'high' ? 52 : preset === 'balanced' ? 28 : 14;
      const scale = level >= 2 ? 0.55 : level === 1 ? 0.78 : 1;
      this.traffic.maxCars = Math.max(8, Math.round(baseCars * scale));
      this.traffic.maxPeds = Math.max(8, Math.round(basePeds * scale));
    }
  }

  initScene() {
    this.scene = new THREE.Scene();
    this._envDay = createSkyEnvironmentMap(this.renderer, 0);
    this._envDusk = createSkyEnvironmentMap(this.renderer, 1);
    this.scene.environment = this.duskTarget > 0.55 ? this._envDusk : this._envDay;

    this.camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.8, 1850);
    this.defaultCamPos = new THREE.Vector3(118, 86, 132);
    this.defaultCamTarget = new THREE.Vector3(12, 0, -4);
    this.camera.position.copy(this.defaultCamPos);

    this.assets = new AssetManager();
    this.iconFactory = new UtilityIconFactory();
    this.textures = new ProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.lighting = new LightingRig(this.scene);
    this.env = new EnvironmentBuilder(this.scene, this.textures, this.lighting.sunDir);
    this.buildings = new BuildingFactory(this.textures, this.assets, this.env.windUniforms);
    this.graph = new RoadGraph();
    this.spatial = new SpatialRegistry(this.graph);
    this.roadBuilder = new RoadMeshBuilder(this.scene, this.graph, this.textures);
    this.zoning = new ZoningSystem(this.scene, this.graph, this.buildings, this.spatial, this.iconFactory);
    this.traffic = new TrafficAndCitizens(this.scene, this.graph, this.assets, this.textures);

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  }

  initControls() {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !IS_SOFTWARE_GL;
    this.controls.dampingFactor = 0.068;
    this.controls.rotateSpeed = 0.68;
    this.controls.panSpeed = 0.85;
    this.controls.zoomSpeed = 0.85;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 28;
    this.controls.maxDistance = 305;
    this.controls.minPolarAngle = 0.28;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.14;
    this.controls.target.copy(this.defaultCamTarget);
    this.applyTouchConfig();
    this.controls.addEventListener('start', () => { this.camResetAnim = null; });
    this.controls.update();
    this.clampCameraBounds();
  }

  clampCameraBounds() {
    if (!this.controls || !this.camera) return;
    const bound = Math.max(80, CONFIG.PLAYABLE_HALF - 18);
    const tx = this.controls.target.x;
    const ty = this.controls.target.y;
    const tz = this.controls.target.z;
    const cx = Math.max(-bound, Math.min(bound, tx));
    const cz = Math.max(-bound, Math.min(bound, tz));
    const cy = Math.max(-2, Math.min(24, ty));
    if (cx !== tx || cz !== tz || cy !== ty) {
      const dx = cx - tx;
      const dy = cy - ty;
      const dz = cz - tz;
      this.controls.target.set(cx, cy, cz);
      this.camera.position.x += dx;
      this.camera.position.y += dy;
      this.camera.position.z += dz;
    }
    const minCamY = Math.max(getTerrainHeight(this.camera.position.x, this.camera.position.z), CONFIG.WATER_Y) + 8.5;
    if (this.camera.position.y < minCamY) {
      this.camera.position.y = minCamY;
    }
  }

  applyTouchConfig() {
    if (this.orbitMode) {
      this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
      this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    } else {
      this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
      this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    }
  }

  initVisualHelpers() {
    const ringGeo = new THREE.RingGeometry(2.3, 3.8, 32); ringGeo.rotateX(-Math.PI / 2);
    this.anchorRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.94, depthTest: false }));
    this.anchorRing.visible = false; this.anchorRing.renderOrder = 22; this.scene.add(this.anchorRing);

    const cGeo = new THREE.RingGeometry(2.0, 3.2, 28); cGeo.rotateX(-Math.PI / 2);
    this.cursorRing = new THREE.Mesh(cGeo, new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: false }));
    this.cursorRing.visible = false; this.cursorRing.renderOrder = 21; this.scene.add(this.cursorRing);

    this.ghostGroup = new THREE.Group(); this.ghostGroup.visible = false;
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.56, side: THREE.DoubleSide, depthWrite: false });
    this.ghostDeck = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.ghostMat);
    this.ghostDeck.rotation.x = -Math.PI / 2;
    this.ghostLine = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false }));
    this.ghostLine.rotation.x = -Math.PI / 2; this.ghostLine.position.y = 0.08;
    this.ghostGroup.add(this.ghostDeck, this.ghostLine); this.ghostGroup.renderOrder = 16; this.scene.add(this.ghostGroup);

    // Placement Ghost Box (OBB Footprint + Strict Green/Red Collision Feedback!)
    this.placeGhostMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.42, depthWrite: false });
    this.placeGhostEdgeMat = new THREE.LineBasicMaterial({ color: 0x86efac });
    const boxUnit = new THREE.BoxGeometry(1, 1, 1);
    this.placeGhostBox = new THREE.Mesh(boxUnit, this.placeGhostMat);
    this.placeGhostEdge = new THREE.LineSegments(new THREE.EdgesGeometry(boxUnit), this.placeGhostEdgeMat);
    this.placeGhostGroup = new THREE.Group();
    this.placeGhostGroup.add(this.placeGhostBox, this.placeGhostEdge);
    this.placeGhostGroup.visible = false;
    this.placeGhostGroup.renderOrder = 20;
    this.scene.add(this.placeGhostGroup);

    // Selected Building Highlight Box
    this.selectRing = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({ color: 0x38bdf8 })
    );
    this.selectRing.visible = false;
    this.selectRing.renderOrder = 23;
    this.scene.add(this.selectRing);

    // Utility / Service Coverage Radius Ring
    this.serviceRadiusRing = new THREE.Mesh(
      new THREE.RingGeometry(0.96, 1.0, 48),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false })
    );
    this.serviceRadiusFill = new THREE.Mesh(
      new THREE.CircleGeometry(1.0, 48),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.12, depthWrite: false })
    );
    this.serviceRadiusGroup = new THREE.Group();
    this.serviceRadiusRing.rotation.x = -Math.PI / 2;
    this.serviceRadiusFill.rotation.x = -Math.PI / 2;
    this.serviceRadiusGroup.add(this.serviceRadiusRing, this.serviceRadiusFill);
    this.serviceRadiusGroup.visible = false;
    this.serviceRadiusGroup.renderOrder = 14;
    this.scene.add(this.serviceRadiusGroup);

    this.bulldozeHighlight = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1.0, 1),
      new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.5, depthWrite: false })
    );
    this.bulldozeHighlight.visible = false; this.bulldozeHighlight.renderOrder = 18; this.scene.add(this.bulldozeHighlight);
    this.initVfx();
  }

  initVfx() {
    this.vfxLayer = new THREE.Group();
    this.vfxLayer.renderOrder = 19;
    this.scene.add(this.vfxLayer);
    this.bounceAnims = [];
    this.crumbleAnims = [];
    this.particles = [];
    this.smokeTimer = 0;
    this._maxParticles = IS_SOFTWARE_GL ? 42 : 120;
    this._smokeTex = this.textures.getSmokePuffTexture();
    this._debrisGeo = new THREE.BoxGeometry(0.46, 0.32, 0.46);
    this._debrisMat = new THREE.MeshStandardMaterial({ color: 0x918a81, roughness: 0.92, metalness: 0.04 });
  }

  _evictOldestParticle() {
    if (this.particles.length < this._maxParticles) return;
    const old = this.particles.shift();
    if (!old) return;
    this.vfxLayer.remove(old.obj);
    if (!old.isDebris && old.obj.material) old.obj.material.dispose();
  }

  triggerBounce(mesh, targetY = null) {
    if (!mesh) return;
    const baseY = targetY === null ? mesh.position.y : targetY;
    for (let i = 0; i < this.bounceAnims.length; i++) {
      if (this.bounceAnims[i].mesh === mesh) {
        this.bounceAnims[i].t = 0;
        this.bounceAnims[i].dur = 0.46;
        this.bounceAnims[i].targetY = baseY;
        return;
      }
    }
    this.bounceAnims.push({ mesh, t: 0, dur: 0.46, targetY: baseY });
  }

  queueCrumble(mesh, startY = null) {
    if (!mesh) return;
    for (let i = this.bounceAnims.length - 1; i >= 0; i--) {
      if (this.bounceAnims[i].mesh === mesh) this.bounceAnims.splice(i, 1);
    }
    delete mesh.userData.selectKind;
    delete mesh.userData.selectId;
    const sy = startY === null ? mesh.position.y : startY;
    if (mesh.parent) mesh.parent.remove(mesh);
    mesh.position.y = sy;
    this.vfxLayer.add(mesh);
    this.crumbleAnims.push({
      mesh,
      t: 0,
      dur: 0.46,
      startY: sy,
      tiltX: (Math.random() - 0.5) * 0.42,
      tiltZ: (Math.random() - 0.5) * 0.42,
    });
  }

  emitDustBurst(x, y, z, radius = 6, count = 8, isBulldoze = false) {
    if (!this.vfxLayer) return;
    const tint = isBulldoze ? 0xc2b29f : 0xead8c0;
    for (let i = 0; i < count; i++) {
      this._evictOldestParticle();
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const dist = radius * (0.28 + Math.random() * 0.62);
      const spd = isBulldoze ? (3.5 + Math.random() * 5.2) : (1.8 + Math.random() * 2.8);
      const mat = new THREE.SpriteMaterial({
        map: this._smokeTex,
        color: tint,
        transparent: true,
        opacity: isBulldoze ? 0.62 : 0.48,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const s0 = isBulldoze ? (2.2 + Math.random() * 1.4) : (1.5 + Math.random() * 1.0);
      sp.position.set(x + Math.cos(ang) * dist, y + 0.6 + Math.random() * 1.1, z + Math.sin(ang) * dist);
      sp.scale.set(s0, s0, 1);
      this.vfxLayer.add(sp);
      this.particles.push({
        obj: sp,
        vx: Math.cos(ang) * spd,
        vy: isBulldoze ? (2.8 + Math.random() * 3.8) : (1.2 + Math.random() * 1.8),
        vz: Math.sin(ang) * spd,
        t: 0,
        dur: isBulldoze ? (0.95 + Math.random() * 0.55) : (0.65 + Math.random() * 0.35),
        s0,
        s1: s0 * (isBulldoze ? 3.1 : 2.5),
        op0: isBulldoze ? 0.62 : 0.48,
        gravity: isBulldoze ? 1.8 : 0.4,
        isDebris: false,
      });
    }
    if (isBulldoze) {
      const debrisCount = IS_SOFTWARE_GL ? 3 : 6;
      for (let i = 0; i < debrisCount; i++) {
        this._evictOldestParticle();
        const ang = Math.random() * Math.PI * 2;
        const spd = 4.2 + Math.random() * 5.5;
        const chunk = new THREE.Mesh(this._debrisGeo, this._debrisMat);
        chunk.position.set(x + (Math.random() - 0.5) * radius * 0.6, y + 1.2 + Math.random() * 2.2, z + (Math.random() - 0.5) * radius * 0.6);
        const sc = 0.7 + Math.random() * 0.9;
        chunk.scale.setScalar(sc);
        this.vfxLayer.add(chunk);
        this.particles.push({
          obj: chunk,
          vx: Math.cos(ang) * spd,
          vy: 5.5 + Math.random() * 5.2,
          vz: Math.sin(ang) * spd,
          t: 0,
          dur: 0.78 + Math.random() * 0.38,
          s0: sc,
          s1: sc * 0.2,
          op0: 1,
          gravity: 19.5,
          isDebris: true,
          floorY: y + 0.16,
          rx: (Math.random() - 0.5) * 9,
          ry: (Math.random() - 0.5) * 9,
          rz: (Math.random() - 0.5) * 9,
        });
      }
    }
  }

  emitRoadDust(ax, az, bx, bz, y, count = 6, isBulldoze = false) {
    for (let i = 0; i < count; i++) {
      const u = count <= 1 ? 0.5 : (i + 0.5) / count;
      this.emitDustBurst(ax + (bx - ax) * u, y, az + (bz - az) * u, 2.2, isBulldoze ? 2 : 1, false);
    }
  }

  emitSmokePuff(x, y, z, isSteam = false) {
    if (!this.vfxLayer || this.particles.length >= this._maxParticles) return;
    const mat = new THREE.SpriteMaterial({
      map: this._smokeTex,
      color: isSteam ? 0xf6f3ef : 0xcfc9c0,
      transparent: true,
      opacity: isSteam ? 0.34 : 0.38,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    const s0 = isSteam ? (2.1 + Math.random() * 0.8) : (1.3 + Math.random() * 0.6);
    sp.position.set(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6);
    sp.scale.set(s0, s0, 1);
    this.vfxLayer.add(sp);
    this.particles.push({
      obj: sp,
      vx: 1.9 + Math.random() * 1.1,
      vy: isSteam ? (4.0 + Math.random() * 1.2) : (3.1 + Math.random() * 1.1),
      vz: 0.7 + Math.random() * 0.8,
      t: 0,
      dur: isSteam ? (4.4 + Math.random() * 1.1) : (3.9 + Math.random() * 1.0),
      s0,
      s1: isSteam ? (9.8 + Math.random() * 2.5) : (6.8 + Math.random() * 2.0),
      op0: isSteam ? 0.34 : 0.38,
      gravity: 0,
      isDebris: false,
      isSmoke: true,
    });
  }

  updateVfx(dt) {
    if (!this.vfxLayer) return;

    // 1. Placement / Upgrade bounce-in springs
    for (let i = this.bounceAnims.length - 1; i >= 0; i--) {
      const a = this.bounceAnims[i];
      a.t += dt;
      const u = Math.min(1, a.t / a.dur);
      if (!a.mesh.parent) { this.bounceAnims.splice(i, 1); continue; }
      if (u >= 1) {
        a.mesh.scale.set(1, 1, 1);
        a.mesh.position.y = a.targetY;
        this.bounceAnims.splice(i, 1);
        continue;
      }
      const sy = Math.max(0.18, 1 - Math.exp(-6.2 * u) * Math.cos(u * Math.PI * 2.8));
      const sxz = 1 + (1 - sy) * 0.22;
      a.mesh.scale.set(sxz, sy, sxz);
      a.mesh.position.y = a.targetY;
    }

    // 2. Bulldoze crumble, tilt & sink before safe disposal
    for (let i = this.crumbleAnims.length - 1; i >= 0; i--) {
      const c = this.crumbleAnims[i];
      c.t += dt;
      const u = Math.min(1, c.t / c.dur);
      if (u >= 1) {
        this.vfxLayer.remove(c.mesh);
        this.buildings.disposeStructureMesh(c.mesh);
        this.crumbleAnims.splice(i, 1);
        continue;
      }
      const ease = u * u;
      c.mesh.position.y = c.startY - ease * 3.6;
      c.mesh.rotation.x = c.tiltX * u;
      c.mesh.rotation.z = c.tiltZ * u;
      const xz = Math.max(0.12, 1 - u * 0.24);
      const sy = Math.max(0.08, 1 - ease * 0.86);
      c.mesh.scale.set(xz, sy, xz);
    }

    // 3. Dust puffs, concrete debris & smoke plumes
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.t += dt;
      if (p.t >= p.dur) {
        this.vfxLayer.remove(p.obj);
        if (!p.isDebris && p.obj.material) p.obj.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const u = p.t / p.dur;
      p.vy -= p.gravity * dt;
      if (!p.isDebris && !p.isSmoke) {
        const drag = Math.max(0, 1 - 2.6 * dt);
        p.vx *= drag; p.vz *= drag;
      }
      p.obj.position.x += p.vx * dt;
      p.obj.position.y += p.vy * dt;
      p.obj.position.z += p.vz * dt;
      if (p.isDebris) {
        if (p.obj.position.y < p.floorY) {
          p.obj.position.y = p.floorY;
          p.vy *= -0.34;
          p.vx *= 0.6; p.vz *= 0.6;
        }
        p.obj.rotation.x += p.rx * dt;
        p.obj.rotation.y += p.ry * dt;
        p.obj.rotation.z += p.rz * dt;
        const sc = p.s0 + (p.s1 - p.s0) * (u * u);
        p.obj.scale.setScalar(sc);
      } else {
        const sc = p.s0 + (p.s1 - p.s0) * Math.pow(u, 0.72);
        p.obj.scale.set(sc, sc, 1);
        if (p.isSmoke) {
          const fadeIn = Math.min(1, u / 0.16);
          const fadeOut = 1 - Math.pow(u, 1.35);
          p.obj.material.opacity = p.op0 * fadeIn * fadeOut;
        } else {
          p.obj.material.opacity = p.op0 * (1 - u * u);
        }
      }
    }

    // 4. Slow rising smoke/steam plumes from power plants & industrial smokestacks
    if (this.simSpeed > 0) {
      this.smokeTimer += dt * this.simSpeed;
      const interval = IS_SOFTWARE_GL ? 0.95 : 0.44;
      if (this.smokeTimer >= interval) {
        this.smokeTimer = 0;
        for (const it of this.placedItems) {
          const anchors = it.mesh && it.mesh.userData ? it.mesh.userData.smokeAnchors : null;
          if (!anchors || !anchors.length) continue;
          const cosY = Math.cos(it.yaw), sinY = Math.sin(it.yaw);
          const isSteam = it.def.id === 'power_plant';
          for (let j = 0; j < anchors.length; j++) {
            const [ax, ay, az] = anchors[j];
            if (isSteam && j > 0 && Math.random() < 0.42) continue;
            const wx = it.x + ax * cosY + az * sinY;
            const wy = it.y + ay;
            const wz = it.z - ax * sinY + az * cosY;
            this.emitSmokePuff(wx, wy, wz, isSteam && j === 0);
          }
        }
        for (const pl of this.zoning.plots.values()) {
          if (pl.state !== 'built' || !pl.buildingMesh) continue;
          const anchors = pl.buildingMesh.userData ? pl.buildingMesh.userData.smokeAnchors : null;
          if (!anchors || !anchors.length) continue;
          const cosY = Math.cos(pl.yaw), sinY = Math.sin(pl.yaw);
          for (let j = 0; j < anchors.length; j++) {
            if (Math.random() < 0.35) continue;
            const [ax, ay, az] = anchors[j];
            this.emitSmokePuff(
              pl.x + ax * cosY + az * sinY,
              (pl.y - 0.18) + ay,
              pl.z - ax * sinY + az * cosY,
              false
            );
          }
        }
      }
    }
  }

  spawnPlacedItem(def, x, z, yaw = 0, free = false) {
    const y = getTerrainHeight(x, z);
    const mesh = this.buildings.createStructureMesh(def.id, computeLotSeed(x, z, def.id));
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    const itemId = this.nextItemId++;
    mesh.userData.selectKind = 'item';
    mesh.userData.selectId = itemId;
    this.scene.add(mesh);

    const ext = this.spatial.getCollisionHalfExtents(def);
    const rec = this.spatial.register({ kind: 'item', x, z, halfW: ext.halfW, halfD: ext.halfD, aoMargin: ext.aoMargin, yaw, ref: null });
    const item = {
      id: itemId, def, x, y, z, yaw, mesh, spatialId: rec.id,
      hasRoad: true, hasPower: true, hasWater: true, badgeSprite: null, badgeKind: null,
    };
    rec.ref = item;
    this.placedItems.push(item);

    if (!free) {
      this.budget -= def.cost;
      this.xp += 14;
      this.triggerBounce(mesh, y);
      this.emitDustBurst(x, y, z, Math.max(4, Math.min(def.w, def.d) * 0.55), 9, false);
      if (def.id === 'bus_stop') {
        const seg = this.findNearestCityRoad(x, z);
        if (seg) this.traffic.spawnVehicle(seg.id, 'bus');
      } else if (def.id === 'bus_depot') {
        const seg = this.findNearestCityRoad(x, z);
        if (seg) {
          this.traffic.spawnVehicle(seg.id, 'bus');
          this.traffic.spawnVehicle(seg.id, 'bus');
        }
      } else if (def.id === 'tram_stop') {
        const seg = this.findNearestCityRoad(x, z);
        if (seg) this.traffic.spawnVehicle(seg.id, 'tram');
      } else if (def.id === 'train_station') {
        this.traffic.spawnExpressTrain(x, y, z, yaw);
      }
    }
    return item;
  }

  findNearestCityRoad(x, z) {
    let best = null, bestD = Infinity;
    for (const s of this.graph.segments.values()) {
      if (s.typeId === 'highway' || s.typeId === 'train_track') continue;
      const a = this.graph.nodes.get(s.startNodeId), b = this.graph.nodes.get(s.endNodeId);
      const d = Math.hypot((a.x + b.x) * 0.5 - x, (a.z + b.z) * 0.5 - z);
      if (d < bestD) { bestD = d; best = s; }
    }
    return best;
  }

  getUtilityCoverageAt(x, z) {
    let power = false, water = false;
    for (const s of this.placedItems) {
      if (!s.def.radius) continue;
      const dist = Math.hypot(x - s.x, z - s.z);
      if (s.def.powerMW && dist <= s.def.radius) power = true;
      if (s.def.waterCap && dist <= s.def.radius) water = true;
      if (power && water) break;
    }
    return { power, water };
  }

  getAccessAt(x, z, yaw = 0, halfW = 5.4, halfD = 5.4) {
    const util = this.getUtilityCoverageAt(x, z);
    const road = this.spatial.getRoadAccess(x, z, halfW, halfD, yaw).connected;
    return { road, power: util.power, water: util.water };
  }

  refreshUtilityBadges() {
    for (const s of this.placedItems) {
      const needsAccess = requiresRoadAccess(s.def);
      if (!needsAccess) {
        s.hasRoad = true;
        s.hasPower = true;
        s.hasWater = true;
        if (s.badgeSprite) {
          s.mesh.remove(s.badgeSprite);
          s.badgeSprite = null;
          s.badgeKind = null;
        }
        continue;
      }
      const ext = this.spatial.getCollisionHalfExtents(s.def);
      const roadOk = this.spatial.getRoadAccess(s.x, s.z, ext.halfW, ext.halfD, s.yaw).connected;
      const cov = this.getUtilityCoverageAt(s.x, s.z);
      s.hasRoad = roadOk;
      s.hasPower = cov.power;
      s.hasWater = cov.water;
      // Single crisp muted icon priority: Road > Power > Water
      const want = !s.hasRoad ? 'road' : !s.hasPower ? 'power' : !s.hasWater ? 'water' : null;
      if (want === s.badgeKind) continue;
      if (s.badgeSprite) s.mesh.remove(s.badgeSprite);
      s.badgeSprite = null;
      s.badgeKind = want;
      if (want) {
        const box = new THREE.Box3().setFromObject(s.mesh);
        const h = Math.max(5.5, box.max.y - s.y + 2.8);
        const sp = this.iconFactory.createSprite(want, h);
        s.mesh.add(sp);
        s.badgeSprite = sp;
      }
    }
    for (const p of this.zoning.plots.values()) {
      if (p.zone || p.state === 'built' || p.state === 'constructing') {
        const roadOk = this.spatial.getRoadAccess(p.x, p.z, 5.4, 5.4, p.yaw).connected;
        const cov = this.getUtilityCoverageAt(p.x, p.z);
        this.zoning.refreshBadge(p, cov.power, cov.water, roadOk);
      } else if (p.badgeSprite) {
        this.zoning.removeBadge(p);
      }
    }
  }

  buildStarterWorld() {
    const starter = [
      [72, -118, 72, 0, 'highway'],
      [72, 0, 72, 118, 'highway'],
      [72, -62, -18, -62, 'six_lane'],
      [72, 62, -18, 62, 'six_lane'],
      [-18, -62, -18, 62, 'eight_lane'],
      [-18, 0, 72, 0, 'four_lane'],
      [-18, 12, -172, 12, 'concrete'],
      [-172, 12, -196, -64, 'mud'],
      [-172, 12, -172, 68, 'asphalt'],
    ];
    for (const [ax, az, bx, bz, tid] of starter) {
      const seg = this.graph.addSegment(ax, az, bx, bz, tid, 10.5);
      if (seg) { this.roadBuilder.buildSegmentMesh(seg); this.zoning.generatePlotsForSegment(seg); }
    }
    this.roadBuilder.rebuildIntersections();
    this.zoning.setPlotVisibility(false);

    // Place starter Solar Power & Water Tower cleanly inside valley (outside roads & river!)
    this.spawnPlacedItem(CATALOG_MAP.get('solar_plant'), 28, -90, 0, true);
    this.spawnPlacedItem(CATALOG_MAP.get('water_tower'), 32, 34, 0, true);

    let rCnt = 0, cCnt = 0, iCnt = 0;
    for (const p of this.zoning.plots.values()) {
      if (this.spatial.checkPlacement(p.x, p.z, 5.2, 5.2, p.yaw).blocked) continue;
      if (p.x > -2 && p.x < 54 && p.z > -44 && p.z < -8 && rCnt < 3) {
        this.zoning.paintPlot(p, 'R', true); rCnt++;
      } else if (p.x > -46 && p.x < -22 && p.z > -48 && p.z < 48 && cCnt < 2) {
        this.zoning.paintPlot(p, 'C', true); cCnt++;
      } else if (p.x > 16 && p.x < 54 && p.z > 14 && p.z < 48 && iCnt < 1) {
        this.zoning.paintPlot(p, 'I', true); iCnt++;
      }
    }
    this.xp = 24;

    const sIds = Array.from(this.graph.segments.keys());
    for (let i = 0; i < 14; i++) this.traffic.spawnVehicle(sIds[i % sIds.length]);
    for (let i = 0; i < 10; i++) this.traffic.spawnPedestrian();
  }

  clearCityWorld() {
    this.clearSelection();
    this.clearPendingRoad();
    this.movingTarget = null;
    this.hidePlacementGhost();

    for (const seg of Array.from(this.graph.segments.values())) {
      this.roadBuilder.removeSegmentMesh(seg);
      this.zoning.removePlotsForSegment(seg.id);
      this.traffic.removeOnSegment(seg.id);
      this.graph.removeSegment(seg.id);
    }
    this.graph.nodes.clear();
    this.graph.segments.clear();
    this.graph.nextNodeId = 1;
    this.graph.nextSegId = 1;
    this.roadBuilder.rebuildIntersections();

    for (const it of this.placedItems) {
      this.scene.remove(it.mesh);
      this.buildings.disposeStructureMesh(it.mesh);
      this.spatial.remove(it.spatialId);
    }
    this.placedItems = [];
    this.nextItemId = 1;
  }

  applyCitySnapshot(snapshot, isStartup = false) {
    if (!snapshot || !Array.isArray(snapshot.roads) || !Array.isArray(snapshot.items)) {
      return false;
    }
    try {
      this.clearCityWorld();

      let builtRoads = 0;
      for (const r of snapshot.roads) {
        const type = ROAD_TYPE_MAP.get(r.typeId) ? r.typeId : 'four_lane';
        const seg = this.graph.addSegment(r.ax, r.az, r.bx, r.bz, type, 10.5);
        if (seg) {
          this.roadBuilder.buildSegmentMesh(seg);
          this.zoning.generatePlotsForSegment(seg);
          builtRoads++;
        }
      }
      this.roadBuilder.rebuildIntersections();
      this.zoning.setPlotVisibility(this.mode === 'zone');

      let builtItems = 0;
      for (const it of snapshot.items) {
        const def = CATALOG_MAP.get(it.defId);
        if (!def) continue;
        this.spawnPlacedItem(def, it.x, it.z, Number.isFinite(it.yaw) ? it.yaw : 0, true);
        builtItems++;
      }

      if (builtRoads === 0 && builtItems === 0 && (snapshot.roads.length > 0 || snapshot.items.length > 0)) {
        return false;
      }

      this.budget = Number.isFinite(snapshot.budget) ? Math.max(0, Math.round(snapshot.budget)) : CONFIG.STARTING_BUDGET;
      this.xp = Number.isFinite(snapshot.xp) ? Math.max(0, Math.round(snapshot.xp)) : 0;
      this.unlockedLevel = Number.isFinite(snapshot.unlockedLevel) ? Math.max(1, Math.min(4, Math.round(snapshot.unlockedLevel))) : 1;
      if (Number.isFinite(snapshot.literacy)) {
        this._lastLiteracy = Math.max(0, Math.min(100, Math.round(snapshot.literacy)));
      }
      if (snapshot.taxRates) {
        this.taxRates = {
          occ: Math.max(0, Math.min(25, Math.round(snapshot.taxRates.occ ?? 8))),
          biz: Math.max(0, Math.min(25, Math.round(snapshot.taxRates.biz ?? 9))),
          mkt: Math.max(0, Math.min(25, Math.round(snapshot.taxRates.mkt ?? 10))),
        };
      }
      if (snapshot.mail && Array.isArray(snapshot.mail.letters)) {
        this.letters = snapshot.mail.letters;
        this.cityState.mailHappinessBonus = Number.isFinite(snapshot.mail.bonusHappiness) ? snapshot.mail.bonusHappiness : 0;
        this.cityState.civicTrust = Number.isFinite(snapshot.mail.civicTrust) ? snapshot.mail.civicTrust : SIM_CONFIG.DEFAULT_CIVIC_TRUST;
        saveCitizenMail(this.letters, this.cityState.mailHappinessBonus, this.cityState.civicTrust);
      } else if (Number.isFinite(snapshot.civicTrust)) {
        this.cityState.civicTrust = Math.max(0, Math.min(100, Math.round(snapshot.civicTrust)));
      }
      if (snapshot.preferences) {
        const p = snapshot.preferences;
        if (!IS_SOFTWARE_GL && (p.gfxPreset === 'low' || p.gfxPreset === 'balanced' || p.gfxPreset === 'high')) {
          this.gfxPreset = p.gfxPreset;
        }
        if (p.dayMode === 'day' || p.dayMode === 'dusk' || p.dayMode === 'cycle') {
          this.dayMode = p.dayMode;
          this.duskTarget = p.dayMode === 'dusk' ? 1 : 0;
        }
        if (this.audio) {
          if (typeof p.audioVolume === 'number' && Number.isFinite(p.audioVolume)) this.audio.setVolume(p.audioVolume);
          if (typeof p.audioEnabled === 'boolean') this.audio.setEnabled(p.audioEnabled);
        }
        this.persistPrefs();
      }

      const sIds = Array.from(this.graph.segments.keys());
      if (sIds.length > 0) {
        const carCount = Math.min(14, Math.max(4, sIds.length));
        for (let i = 0; i < carCount; i++) this.traffic.spawnVehicle(sIds[i % sIds.length]);
        for (let i = 0; i < 8; i++) this.traffic.spawnPedestrian();
      }

      if (!isStartup) {
        ['occ', 'biz', 'mkt'].forEach((k) => {
          const sl = document.getElementById(`tax-${k}`);
          if (sl) sl.value = String(this.taxRates[k]);
          this.setText(`tax-${k}-val`, `${this.taxRates[k]}%`);
        });
        this.applyGraphicsPreset(this.gfxPreset, true);
        this.applyDusk(this.duskTarget);
        this.syncPrefIcons();
        this.renderMailInbox();
        this.refreshUtilityBadges();
        this.updateHUD(true);
      }
      return true;
    } catch {
      return false;
    }
  }

  scheduleAutosave() {
    if (this._disposed) return;
    clearTimeout(this._autosaveTimer);
    this._autosaveTimer = window.setTimeout(() => {
      if (this._disposed) return;
      saveCitySnapshot(this.serializeCity());
    }, 1500);
  }

  /* ---------------- UI Builders ---------------- */
  renderCategoryStrip(mode, stripId, cls) {
    let items = BUILD_CATALOG.filter((x) => x.category === mode);
    if (mode === 'services') items = items.filter((x) => x.cat === this.serviceCatFilter);
    const strip = document.getElementById(stripId);
    const curId = this.selectedItemId[mode];
    strip.innerHTML = items.map((s) => {
      const locked = s.isTransit && this.unlockedLevel < s.unlockLevel;
      const hex = `#${s.color.toString(16).padStart(6, '0')}`;
      const shortName = s.name.replace(' / Shack', '').replace(' Station', '').replace('Major ', '');
      return `<button class="build-card ${cls} ${locked ? 'locked' : ''} ${s.id === curId && !locked ? 'active' : ''}" data-item="${s.id}" data-catmode="${mode}" title="${s.name} · ${s.meta}">
        <div class="build-thumb">${buildingSVG(s.id, hex)}</div>
        <span class="b-name">${shortName}</span>
        <span class="b-cost">${locked ? `Lv ${s.unlockLevel}` : this.fmtMoney(s.cost)}</span>
      </button>`;
    }).join('');
    this.refreshDockScrollFades();
  }

  renderAssetList() {
    const host = document.getElementById('asset-list');
    host.innerHTML = GLB_SLOTS.map((s) => {
      const fname = this.assets.getFileName(s.slot);
      return `<div class="asset-row">
        <div class="asset-info">
          <span class="asset-slot">${s.label}</span>
          <span class="asset-file ${fname ? 'custom' : ''}">${fname ? `Loaded: ${fname}` : 'Default procedural mesh'}</span>
        </div>
        <div class="asset-actions">
          <label class="asset-upload-btn">
            Upload .GLB
            <input type="file" accept=".glb,.gltf" data-slot="${s.slot}" data-height="${s.targetHeight}" />
          </label>
          <button class="asset-reset-btn" data-reset-slot="${s.slot}" ${fname ? '' : 'disabled'}>Reset</button>
        </div>
      </div>`;
    }).join('');
  }

  bindUI() {
    // Unlock Web Audio on first user interaction anywhere in window
    this._onUnlockAudio = () => this.audio.unlock();
    window.addEventListener('pointerdown', this._onUnlockAudio, { once: true, passive: true });

    const rStrip = document.getElementById('road-strip');
    rStrip.innerHTML = ROAD_TYPES.map((t) => {
      const shortName = t.id === 'train_track'
        ? 'Rail Track'
        : t.name.replace(' Avenue', '').replace(' Road', '');
      const bridgeNote = ' · Auto-Bridge over river';
      return `<button class="road-card ${t.id === this.selectedRoadId ? 'active' : ''}" data-road="${t.id}" title="${t.name} · ${t.lanes}L · ${t.speedKmh} km/h${bridgeNote}">
        <div class="card-top">${roadSVG(t)}</div>
        <span class="card-name">${shortName}</span>
        <span class="b-cost">$${t.costPerMeter}/m</span>
      </button>`;
    }).join('');
    rStrip.addEventListener('click', (e) => {
      const b = e.target.closest('.road-card'); if (!b) return;
      this.selectedRoadId = b.dataset.road;
      rStrip.querySelectorAll('.road-card').forEach((c) => c.classList.toggle('active', c === b));
      this.audio.playClick();
      this.updateRoadPreviewVisuals();
    });

    this.renderCategoryStrip('homes', 'homes-strip', 'cat-home');
    this.renderCategoryStrip('work', 'work-strip', 'cat-work');
    this.renderCategoryStrip('utilities', 'utilities-strip', 'cat-util');
    this.renderCategoryStrip('services', 'services-strip', 'cat-svc');

    const bindCatClick = (stripId, mode, cls) => {
      document.getElementById(stripId).addEventListener('click', (e) => {
        const b = e.target.closest('.build-card'); if (!b) return;
        const def = CATALOG_MAP.get(b.dataset.item);
        if (!def) return;
        if (def.isTransit && this.unlockedLevel < def.unlockLevel) {
          this.audio.playBlocked();
          this.showToast(`Reach Level ${def.unlockLevel} to unlock ${def.name}`, 'warn'); return;
        }
        this.selectedItemId[mode] = def.id;
        this.audio.playClick();
        this.renderCategoryStrip(mode, stripId, cls);
      });
    };
    bindCatClick('homes-strip', 'homes', 'cat-home');
    bindCatClick('work-strip', 'work', 'cat-work');
    bindCatClick('utilities-strip', 'utilities', 'cat-util');
    bindCatClick('services-strip', 'services', 'cat-svc');

    // Subtle hover tick on desktop pointers only (zero touch overhead)
    const dockEl = document.getElementById('dock-shell');
    if (dockEl) {
      dockEl.addEventListener('pointerover', (e) => {
        if (e.pointerType !== 'mouse') return;
        if (e.target.closest('button')) this.audio.playHover();
      });
    }

    document.getElementById('svc-cats').addEventListener('click', (e) => {
      const b = e.target.closest('.svc-cat-btn'); if (!b) return;
      this.serviceCatFilter = b.dataset.cat;
      document.querySelectorAll('.svc-cat-btn').forEach((x) => x.classList.toggle('active', x === b));
      const first = BUILD_CATALOG.find((x) => x.category === 'services' && x.cat === this.serviceCatFilter);
      if (first) this.selectedItemId.services = first.id;
      this.audio.playClick();
      this.renderCategoryStrip('services', 'services-strip', 'cat-svc');
    });

    document.getElementById('zone-strip').addEventListener('click', (e) => {
      const b = e.target.closest('.zone-card'); if (!b) return;
      this.selectedZone = b.dataset.zone;
      document.querySelectorAll('.zone-card').forEach((c) => c.classList.toggle('active', c === b));
      this.audio.playClick();
    });

    // Select / Move / Rotate / Upgrade / Demolish Pill Actions
    document.getElementById('btn-sel-move').addEventListener('click', () => { this.audio.playClick(); this.startMovingSelected(); });
    document.getElementById('btn-sel-rotate').addEventListener('click', () => this.rotateSelected());
    document.getElementById('btn-sel-upgrade').addEventListener('click', () => this.upgradeSelected());
    document.getElementById('btn-sel-demolish').addEventListener('click', () => this.demolishSelected());
    document.getElementById('btn-sel-close').addEventListener('click', () => { this.audio.playClick(); this.clearSelection(); });

    document.getElementById('btn-rotate-ghost').addEventListener('click', () => {
      this.ghostYaw = (this.ghostYaw + Math.PI / 2) % (Math.PI * 2);
      if (this.movingTarget) this.movingTarget.yaw = this.ghostYaw;
      this.audio.playRotate();
      if (this.lastPointerScreen && (this.isPlacementMode() || this.movingTarget)) {
        this.updatePlacementGhost(this.lastPointerScreen.x, this.lastPointerScreen.y);
      }
    });

    // Top Drawers (Overflow Menu, Mail Inbox, Health & Taxes)
    const toggleDrawer = (id, btnId) => {
      const el = document.getElementById(id);
      if (!el) return;
      const opening = !el.classList.contains('open');
      document.querySelectorAll('.hud-drawer').forEach((d) => d.classList.remove('open'));
      const moreBtn = document.getElementById('btn-more-toggle');
      const mailBtn = document.getElementById('btn-mail-toggle');
      const taxBtn = document.getElementById('btn-tax-toggle');
      const healthBtn = document.getElementById('btn-health-toggle');
      if (moreBtn) { moreBtn.classList.remove('active'); moreBtn.setAttribute('aria-expanded', 'false'); }
      if (mailBtn) mailBtn.classList.remove('active');
      if (taxBtn) taxBtn.classList.remove('active');
      if (healthBtn) healthBtn.classList.remove('active');
      if (opening) {
        el.classList.add('open');
        const activeBtn = document.getElementById(btnId);
        if (activeBtn) activeBtn.classList.add('active');
        if (btnId === 'btn-more-toggle' && moreBtn) moreBtn.setAttribute('aria-expanded', 'true');
        if (id === 'mail-drawer') this.markAllMailRead();
        this.updateHUD(true);
      }
      this.audio.playClick();
    };
    const moreToggleBtn = document.getElementById('btn-more-toggle');
    if (moreToggleBtn) moreToggleBtn.addEventListener('click', () => toggleDrawer('more-drawer', 'btn-more-toggle'));
    const mailToggleBtn = document.getElementById('btn-mail-toggle');
    if (mailToggleBtn) mailToggleBtn.addEventListener('click', () => toggleDrawer('mail-drawer', 'btn-mail-toggle'));
    const mailListEl = document.getElementById('mail-list');
    if (mailListEl) {
      mailListEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.mail-dismiss-btn[data-dismiss-id]');
        if (!btn) return;
        this.dismissLetter(btn.dataset.dismissId);
      });
    }
    document.getElementById('btn-tax-toggle').addEventListener('click', () => toggleDrawer('tax-drawer', 'btn-tax-toggle'));
    document.getElementById('btn-health-toggle').addEventListener('click', () => toggleDrawer('health-drawer', 'btn-health-toggle'));
    document.querySelectorAll('.drawer-close[data-close]').forEach((b) => b.addEventListener('click', () => {
      document.getElementById(b.dataset.close)?.classList.remove('open');
      const mb = document.getElementById('btn-more-toggle');
      if (mb) { mb.classList.remove('active'); mb.setAttribute('aria-expanded', 'false'); }
      document.getElementById('btn-mail-toggle')?.classList.remove('active');
      document.getElementById('btn-tax-toggle')?.classList.remove('active');
      document.getElementById('btn-health-toggle')?.classList.remove('active');
      this.audio.playClick();
    }));

    const volSlider = document.getElementById('audio-volume');
    if (volSlider) {
      volSlider.addEventListener('input', () => {
        const pct = Number(volSlider.value);
        this.audio.unlock();
        this.audio.setVolume(pct / 100);
        this.setText('audio-vol-val', `${pct}%`);
        this.persistPrefs();
      });
    }

    ['occ', 'biz', 'mkt'].forEach((key) => {
      const slider = document.getElementById(`tax-${key}`);
      slider.addEventListener('input', () => {
        this.taxRates[key] = Number(slider.value);
        this.setText(`tax-${key}-val`, `${this.taxRates[key]}%`);
        this.updateHUD(true);
      });
    });

    // Custom .glb Asset Loader Modal
    const modal = document.getElementById('assets-modal');
    document.getElementById('btn-assets-toggle').addEventListener('click', () => {
      this.renderAssetList();
      modal.classList.add('open');
    });
    document.getElementById('btn-assets-close').addEventListener('click', () => modal.classList.remove('open'));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('open'); });
    document.getElementById('asset-list').addEventListener('change', async (e) => {
      const input = e.target;
      if (!input.matches('input[type="file"]') || !input.files || !input.files[0]) return;
      const slot = input.dataset.slot;
      const h = Number(input.dataset.height) || 8;
      try {
        await this.assets.loadFile(slot, input.files[0], h);
        this.hotSwapAssetSlot(slot);
        this.renderAssetList();
        this.showToast(`Loaded custom ${slot} model!`, 'ok');
      } catch {
        this.showToast('Failed to load .glb/.gltf file', 'err');
      }
      input.value = '';
    });
    document.getElementById('asset-list').addEventListener('click', (e) => {
      const btn = e.target.closest('.asset-reset-btn');
      if (!btn || btn.disabled) return;
      const slot = btn.dataset.resetSlot;
      this.assets.clear(slot);
      this.hotSwapAssetSlot(slot);
      this.renderAssetList();
      this.showToast(`Reset ${slot} to default mesh`, 'ok');
    });

    // Day / Dusk / Auto-Cycle Toggle
    document.getElementById('btn-day-toggle').addEventListener('click', () => {
      const order = ['day', 'dusk', 'cycle'];
      this.dayMode = order[(order.indexOf(this.dayMode) + 1) % order.length];
      const btn = document.getElementById('btn-day-toggle');
      const sunIcon = document.getElementById('icon-day-sun');
      const moonIcon = document.getElementById('icon-day-moon');
      if (this.dayMode === 'day') {
        this.duskTarget = 0;
        btn.classList.remove('dusk', 'active');
        sunIcon.style.display = 'block';
        moonIcon.style.display = 'none';
        this.setText('day-mode-label', 'Lighting · Day');
        this.showToast('Lighting: Golden Day', 'ok', 1400);
      } else if (this.dayMode === 'dusk') {
        this.duskTarget = 1;
        btn.classList.add('dusk');
        btn.classList.remove('active');
        sunIcon.style.display = 'none';
        moonIcon.style.display = 'block';
        this.setText('day-mode-label', 'Lighting · Dusk');
        this.showToast('Lighting: Dusk & Lights', 'ok', 1400);
      } else {
        btn.classList.add('active');
        btn.classList.remove('dusk');
        sunIcon.style.display = 'block';
        moonIcon.style.display = 'none';
        this.setText('day-mode-label', 'Lighting · Cycle');
        this.showToast('Lighting: Auto Day/Dusk Cycle', 'ok', 1600);
      }
      this.persistPrefs();
      this.audio.playClick();
    });

    // Spatial Audio Mute Toggle
    document.getElementById('btn-audio-toggle').addEventListener('click', () => {
      this.audio.unlock();
      const next = !this.audio.enabled;
      this.audio.setEnabled(next);
      const btn = document.getElementById('btn-audio-toggle');
      btn.classList.toggle('active', next);
      btn.classList.toggle('muted', !next);
      document.getElementById('icon-audio-on').style.display = next ? 'block' : 'none';
      document.getElementById('icon-audio-off').style.display = next ? 'none' : 'block';
      this.persistPrefs();
      if (next) this.audio.playClick();
    });

    // Graphics Preset / FPS Toggle
    document.getElementById('btn-gfx-preset').addEventListener('click', () => {
      const order = ['low', 'balanced', 'high'];
      const next = order[(order.indexOf(this.gfxPreset) + 1) % order.length];
      this.applyGraphicsPreset(next);
      this.persistPrefs();
      this.audio.playClick();
    });

    document.querySelectorAll('.mode-btn').forEach((b) => b.addEventListener('click', () => {
      this.audio.playClick();
      this.setMode(b.dataset.mode);
    }));
    document.querySelectorAll('.speed-btn').forEach((b) => b.addEventListener('click', () => {
      this.simSpeed = Number(b.dataset.speed);
      document.querySelectorAll('.speed-btn').forEach((x) => x.classList.toggle('active', x === b));
      this.audio.playClick();
    }));

    document.getElementById('btn-orbit-toggle').addEventListener('click', () => {
      this.orbitMode = !this.orbitMode;
      this.applyTouchConfig();
      document.getElementById('btn-orbit-toggle').classList.toggle('active', this.orbitMode);
      document.getElementById('btn-orbit-toggle').textContent = this.orbitMode ? 'Pan' : 'Orbit';
      this.audio.playClick();
    });

    document.getElementById('btn-reset-cam').addEventListener('click', () => {
      this.audio.playClick();
      this.camResetAnim = { p: this.defaultCamPos.clone(), t: this.defaultCamTarget.clone() };
    });

    document.getElementById('btn-road-cancel').addEventListener('click', () => {
      this.audio.playClick();
      this.clearPendingRoad();
    });
    document.getElementById('btn-road-confirm').addEventListener('click', () => this.commitPendingRoad());

    document.getElementById('btn-dock-toggle').addEventListener('click', () => {
      this.hudCollapsed = !this.hudCollapsed;
      document.getElementById('dock-shell').classList.toggle('collapsed', this.hudCollapsed);
      this.setText('dock-toggle-label', this.hudCollapsed ? 'Tools' : 'Build');
      document.getElementById('btn-dock-toggle').setAttribute('aria-expanded', String(!this.hudCollapsed));
      this.audio.playClick();
    });

    document.getElementById('btn-download').addEventListener('click', () => {
      try {
        const snapshot = this.serializeCity();
        const saved = saveCitySnapshot(snapshot);
        const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `skyline-valley-v${CURRENT_SCHEMA_VERSION}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        this.audio.playChime(false);
        this.showToast(saved ? `Saved & exported v${CURRENT_SCHEMA_VERSION} JSON` : 'Exported JSON (storage full)', saved ? 'ok' : 'warn', 2400);
      } catch {
        this.showToast('Could not export city', 'err', 2600);
      }
    });

    const importInput = document.getElementById('input-import-save');
    if (importInput) {
      importInput.addEventListener('change', async (e) => {
        const input = e.target;
        const file = input.files && input.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          const parsed = parseImportedSaveJson(text, this.gfxPreset);
          if (!parsed) {
            this.audio.playBlocked();
            this.showToast('Invalid save file format', 'err', 2600);
            return;
          }
          const ok = this.applyCitySnapshot(parsed, false);
          if (!ok) {
            this.audio.playBlocked();
            this.showToast('Could not restore save data', 'err', 2600);
            return;
          }
          saveCitySnapshot(this.serializeCity());
          this.audio.playChime(true);
          this.showToast('Restored city from JSON', 'ok', 2600);
          document.getElementById('more-drawer')?.classList.remove('open');
          document.getElementById('btn-more-toggle')?.classList.remove('active');
          document.getElementById('btn-more-toggle')?.setAttribute('aria-expanded', 'false');
        } catch {
          this.audio.playBlocked();
          this.showToast('Failed to read save file', 'err', 2600);
        } finally {
          input.value = '';
        }
      });
    }

    this._onWindowResize = () => {
      if (this._disposed) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this._applyEffectiveQuality();
      this.refreshDockScrollFades();
    };
    window.addEventListener('resize', this._onWindowResize);

    this._onVisibilityChange = () => {
      this._isPageHidden = document.hidden;
    };
    document.addEventListener('visibilitychange', this._onVisibilityChange);

    // Subtle edge-fade hints for horizontally scrollable dock rows
    this._dockScrollEls = Array.from(document.querySelectorAll('.mode-row, .sub-strip'));
    this._dockScrollEls.forEach((el) => {
      el.addEventListener('scroll', () => this.updateScrollFade(el), { passive: true });
    });
    this.refreshDockScrollFades();

    this._onWindowKeyDown = (e) => {
      if (this._disposed) return;
      if (e.key === 'r' || e.key === 'R') {
        this.ghostYaw = (this.ghostYaw + Math.PI / 2) % (Math.PI * 2);
        this.audio.playRotate();
        if (this.movingTarget) this.movingTarget.yaw = this.ghostYaw;
        else if (this.selectedTarget) this.rotateSelected();
      } else if (e.key === 'Escape') {
        if (this.movingTarget) {
          this.movingTarget = null;
          this.hidePlacementGhost();
          this.syncRotateGhostBtn();
          this.updateSelectHighlight();
        } else {
          this.clearSelection();
        }
      }
    };
    window.addEventListener('keydown', this._onWindowKeyDown);
  }

  hotSwapAssetSlot(slot) {
    if (slot === 'car' || slot === 'bus') {
      this.traffic.rebuildVehicleSlot(slot);
      return;
    }
    this.zoning.rebuildSlotMeshes(slot);
    for (const item of this.placedItems) {
      if (item.def.id !== slot) continue;
      this.scene.remove(item.mesh);
      this.buildings.disposeStructureMesh(item.mesh);
      const mesh = this.buildings.createStructureMesh(item.def.id, computeLotSeed(item.x, item.z, item.def.id));
      mesh.position.set(item.x, item.y, item.z);
      mesh.rotation.y = item.yaw;
      mesh.userData.selectKind = 'item';
      mesh.userData.selectId = item.id;
      item.mesh = mesh;
      item.badgeSprite = null;
      item.badgeKind = null;
      this.scene.add(mesh);
    }
    this.refreshUtilityBadges();
  }

  pushPulse(text, cls = 'good') {
    if (this.pulseFeed[0] && this.pulseFeed[0].text === text) return;
    this.pulseFeed.unshift({ text, cls });
    if (this.pulseFeed.length > 4) this.pulseFeed.pop();
    const el = document.getElementById('pulse-feed');
    if (el) el.innerHTML = this.pulseFeed.map((p) => `<div class="pulse-item ${p.cls}">${p.text}</div>`).join('');
  }

  updateScrollFade(el) {
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 4) {
      el.classList.remove('fade-left', 'fade-right');
      return;
    }
    el.classList.toggle('fade-left', el.scrollLeft > 4);
    el.classList.toggle('fade-right', el.scrollLeft < max - 4);
  }

  refreshDockScrollFades() {
    if (!this._dockScrollEls) return;
    requestAnimationFrame(() => {
      for (const el of this._dockScrollEls) this.updateScrollFade(el);
    });
  }

  hidePlacementGhost() {
    this.placeGhostGroup.visible = false;
    this.serviceRadiusGroup.visible = false;
    this.setStyle('placement-badge', 'display', 'none');
  }

  isPlacementMode() {
    return this.mode === 'homes' || this.mode === 'work' || this.mode === 'utilities' || this.mode === 'services';
  }

  getActiveBuildDef() {
    if (this.movingTarget) {
      if (this.movingTarget.kind === 'item') return this.movingTarget.ref.def;
      return { name: 'Zoned Building', w: 10.6, d: 10.6, radius: 0, color: 0x38bdf8, cost: 0 };
    }
    if (!this.isPlacementMode()) return null;
    return CATALOG_MAP.get(this.selectedItemId[this.mode]) || null;
  }

  syncRotateGhostBtn() {
    this.setStyle('btn-rotate-ghost', 'display', (this.isPlacementMode() || Boolean(this.movingTarget)) ? 'inline-flex' : 'none');
  }

  updatePlacementGhost(clientX, clientY) {
    const def = this.getActiveBuildDef();
    if (!def) { this.hidePlacementGhost(); return null; }
    const p = this.raycastGround(clientX, clientY);
    if (!p) { this.hidePlacementGhost(); return null; }
    const yaw = this.movingTarget ? this.movingTarget.yaw : this.ghostYaw;
    const ignoreId = this.movingTarget ? this.movingTarget.ref.spatialId : null;
    const isMoving = Boolean(this.movingTarget);
    const ext = this.spatial.getCollisionHalfExtents(def);
    let check = this.spatial.checkPlacement(p.x, p.z, ext.halfW, ext.halfD, yaw, {
      ignoreId,
      aoMargin: ext.aoMargin,
      requireRiver: Boolean(def.requireRiver),
    });
    if (!check.blocked && !isMoving && this.budget < (def.cost || 0)) {
      check = { blocked: true, reason: 'Too Expensive', code: 'funds', clearance: check.clearance };
    }
    const needsRoad = isMoving
      ? (this.movingTarget.kind === 'plot' || requiresRoadAccess(def))
      : requiresRoadAccess(def);
    const roadAccess = (!check.blocked && needsRoad)
      ? this.spatial.getRoadAccess(p.x, p.z, ext.halfW, ext.halfD, yaw)
      : { connected: true, nearestSegId: null };
    const warnNoRoad = !check.blocked && needsRoad && !roadAccess.connected;
    const y = Math.max(getTerrainHeight(p.x, p.z), CONFIG.WATER_Y + 0.5);

    this.placeGhostGroup.visible = true;
    this.placeGhostGroup.position.set(p.x, y + 3.2, p.z);
    this.placeGhostGroup.rotation.y = yaw;
    this.placeGhostGroup.scale.set(ext.w, 6.4, ext.d);
    if (check.blocked) {
      this.placeGhostMat.color.setHex(0xef4444);
      this.placeGhostEdgeMat.color.setHex(0xfca5a5);
    } else if (warnNoRoad) {
      this.placeGhostMat.color.setHex(0xd97706);
      this.placeGhostEdgeMat.color.setHex(0xfcd34d);
    } else if (isMoving) {
      this.placeGhostMat.color.setHex(0x38bdf8);
      this.placeGhostEdgeMat.color.setHex(0xbae6fd);
    } else {
      this.placeGhostMat.color.setHex(0x22c55e);
      this.placeGhostEdgeMat.color.setHex(0x86efac);
    }

    if (def.radius > 0) {
      this.serviceRadiusGroup.visible = true;
      this.serviceRadiusGroup.position.set(p.x, y + 0.5, p.z);
      this.serviceRadiusRing.scale.setScalar(def.radius);
      this.serviceRadiusFill.scale.setScalar(def.radius);
      const col = check.blocked ? 0xef4444 : warnNoRoad ? 0xd97706 : isMoving ? 0x38bdf8 : def.color;
      this.serviceRadiusRing.material.color.setHex(col);
      this.serviceRadiusFill.material.color.setHex(col);
    } else {
      this.serviceRadiusGroup.visible = false;
    }

    // Strict single placement indicator: hide measure-tag and dismiss stale toast while active
    this.setStyle('measure-tag', 'display', 'none');
    if (check.blocked || warnNoRoad) this.clearToast();
    _v3c.set(p.x, y + 7.2, p.z).project(this.camera);
    if (_v3c.z < 1) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const bx = Math.round(Math.max(58, Math.min(vw - 58, ((_v3c.x + 1) / 2) * vw)));
      const by = Math.round(Math.max(56, Math.min(vh - 154, ((-_v3c.y + 1) / 2) * vh)));
      this.setStyle('placement-badge', 'display', 'block');
      this.setStyle('placement-badge', 'left', `${bx}px`);
      this.setStyle('placement-badge', 'top', `${by}px`);
      const badgeText = check.blocked
        ? check.reason
        : warnNoRoad
          ? 'Needs Road'
          : (isMoving ? 'Tap to Move' : `${def.name} · OK`);
      this.setText('placement-badge', badgeText);
      this.setClass('placement-badge', check.blocked ? 'blocked' : warnNoRoad ? 'warn' : (isMoving ? 'moving' : ''));
    } else {
      this.setStyle('placement-badge', 'display', 'none');
    }
    return { p, yaw, check, def, warnNoRoad };
  }

  pulseWarningBadge(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  handleStructurePlace(clientX, clientY) {
    const res = this.updatePlacementGhost(clientX, clientY);
    if (!res) return;
    if (res.check.blocked) {
      this.audio.playBlocked();
      this.pulseWarningBadge('placement-badge');
      return;
    }

    // Moving an existing building/service!
    if (this.movingTarget) {
      const t = this.movingTarget;
      if (t.kind === 'item') {
        const it = t.ref;
        it.x = res.p.x; it.z = res.p.z; it.y = getTerrainHeight(res.p.x, res.p.z); it.yaw = res.yaw;
        it.mesh.position.set(it.x, it.y, it.z);
        it.mesh.rotation.y = it.yaw;
        this.spatial.update(it.spatialId, it.x, it.z, it.yaw);
        this.triggerBounce(it.mesh, it.y);
        this.emitDustBurst(it.x, it.y, it.z, Math.max(4, Math.min(it.def.w, it.def.d) * 0.5), 7, false);
        this.showToast(`Moved ${it.def.name}`, 'ok');
      } else {
        const pl = t.ref;
        pl.x = res.p.x; pl.z = res.p.z; pl.y = getTerrainHeight(res.p.x, res.p.z) + 0.25; pl.yaw = res.yaw;
        pl.tileMesh.position.set(pl.x, pl.y, pl.z);
        if (pl.buildingMesh) {
          pl.buildingMesh.position.set(pl.x, pl.y - 0.18, pl.z);
          pl.buildingMesh.rotation.y = pl.yaw;
          this.triggerBounce(pl.buildingMesh, pl.y - 0.18);
        }
        this.spatial.update(pl.spatialId, pl.x, pl.z, pl.yaw);
        this.emitDustBurst(pl.x, pl.y - 0.18, pl.z, 5.2, 7, false);
        this.showToast('Moved building', 'ok');
      }
      this.movingTarget = null;
      this.hidePlacementGhost();
      this.syncRotateGhostBtn();
      this.audio.playPlace();
      this.refreshUtilityBadges();
      this.updateSelectHighlight();
      this.updateHUD(true);
      return;
    }

    const def = res.def;
    if (def.isTransit && this.unlockedLevel < def.unlockLevel) {
      this.audio.playBlocked();
      this.showToast(`Unlock Lv ${def.unlockLevel}`, 'warn'); return;
    }
    if (this.budget < def.cost) {
      this.audio.playBlocked();
      this.pulseWarningBadge('placement-badge');
      return;
    }
    const item = this.spawnPlacedItem(def, res.p.x, res.p.z, res.yaw, false);
    this.audio.playPlace();
    this.refreshUtilityBadges();
    this.hidePlacementGhost();
    if (requiresRoadAccess(def) && !item.hasRoad) {
      this.showToast(`Placed ${def.name} · Needs Road`, 'warn', 2600);
    } else if (requiresRoadAccess(def) && !item.hasPower) {
      this.showToast(`Placed ${def.name} · Needs Power`, 'warn', 2600);
    } else if (requiresRoadAccess(def) && !item.hasWater) {
      this.showToast(`Placed ${def.name} · Needs Water`, 'warn', 2600);
    } else {
      this.showToast(`Built ${def.name} · -${this.fmtMoney(def.cost)}`, 'ok');
    }
    this.pushPulse(
      def.powerMW ? `${def.name} online (+${def.powerMW} MW grid).`
        : def.waterCap ? `${def.name} online (+${def.waterCap} kL water).`
        : def.vipBonus ? `New ${def.name} is attracting VIPs!`
        : `Built ${def.name}.`,
      def.vipBonus ? 'vip' : 'good'
    );
    const mAfter = this.zoning.getMetrics(this.taxRates, this.placedItems, this.cityState);
    this.evaluateCitizenMail(mAfter);
    this.updateHUD(true);
    this.scheduleAutosave();
  }

  /* ---------------- Select / Move / Rotate / Upgrade / Demolish ---------------- */
  raycastSelectable(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const candidates = [
      ...this.placedItems.map((it) => it.mesh),
      ...Array.from(this.zoning.plots.values()).filter((p) => p.state === 'built' && p.buildingMesh).map((p) => p.buildingMesh),
    ];
    const hits = this.raycaster.intersectObjects(candidates, true);
    if (!hits.length) return null;
    let obj = hits[0].object;
    while (obj && !obj.userData.selectKind) obj = obj.parent;
    if (!obj) return null;
    if (obj.userData.selectKind === 'item') {
      const it = this.placedItems.find((x) => x.id === obj.userData.selectId);
      return it ? { kind: 'item', ref: it } : null;
    }
    const pl = this.zoning.plots.get(obj.userData.selectId);
    return pl ? { kind: 'plot', ref: pl } : null;
  }

  selectTarget(target) {
    this.selectedTarget = target;
    this.movingTarget = null;
    this.hidePlacementGhost();
    this.updateSelectHighlight();
  }

  clearSelection() {
    this.selectedTarget = null;
    this.movingTarget = null;
    this.selectRing.visible = false;
    document.getElementById('select-action-bar').classList.remove('visible');
    this.hidePlacementGhost();
    this.syncRotateGhostBtn();
  }

  updateSelectHighlight() {
    const bar = document.getElementById('select-action-bar');
    if (!this.selectedTarget) {
      this.selectRing.visible = false;
      bar.classList.remove('visible');
      return;
    }
    const t = this.selectedTarget;
    let name, sub, bad = false, canUpgrade = false, upLabel = 'Max', refundAmt = 0, w, d, h, x, y, z, yaw;
    if (t.kind === 'item') {
      const it = t.ref;
      name = it.def.name;
      x = it.x; y = it.y; z = it.z; yaw = it.yaw;
      const ext = this.spatial.getCollisionHalfExtents(it.def);
      w = ext.w + 0.35; d = ext.d + 0.35;
      h = this.buildings.getStructureHeight(it.mesh, it.y, 10) + 0.8;
      refundAmt = Math.round(it.def.cost * CONFIG.REFUND_RATIO);
      if (it.hasRoad === false) { sub = 'No Road'; bad = true; }
      else if (!it.hasPower) { sub = 'No Power'; bad = true; }
      else if (!it.hasWater) { sub = 'No Water'; bad = true; }
      else sub = it.def.powerMW ? `+${it.def.powerMW}MW` : it.def.waterCap ? `+${it.def.waterCap}kL` : 'OK';
      if (it.def.upgradeTo) {
        canUpgrade = true;
        upLabel = this.fmtMoney(it.def.upgradeCost);
      }
    } else {
      const pl = t.ref;
      name = `${pl.zone === 'R' ? 'Home' : pl.zone === 'C' ? 'Shop' : 'Factory'} Lv ${pl.level}`;
      x = pl.x; y = pl.y - 0.2; z = pl.z; yaw = pl.yaw; w = 11.4; d = 11.4;
      h = this.buildings.getStructureHeight(pl.buildingMesh, pl.y - 0.2, pl.level * 7.5 + 3) + 0.8;
      refundAmt = Math.round(pl.level * 800 * CONFIG.REFUND_RATIO);
      if (pl.hasRoad === false) { sub = 'No Road'; bad = true; }
      else if (!pl.hasPower) { sub = 'No Power'; bad = true; }
      else if (!pl.hasWater) { sub = 'No Water'; bad = true; }
      else sub = 'OK';
      if (pl.level < 3) { canUpgrade = true; upLabel = this.fmtMoney(pl.level * 2200); }
    }
    const isMoving = Boolean(this.movingTarget);
    this.selectRing.visible = true;
    this.selectRing.position.set(x, y + h * 0.5, z);
    this.selectRing.rotation.y = yaw;
    this.selectRing.scale.set(w, h, d);
    this.selectRing.material.color.setHex(isMoving ? 0xf59e0b : 0x38bdf8);
    bar.classList.add('visible');
    this.setText('sel-name', name);
    this.setText('sel-sub', isMoving ? 'Relocating' : sub);
    this.setClass('sel-sub', bad && !isMoving ? 'sel-sub bad' : 'sel-sub');
    const moveBtn = document.getElementById('btn-sel-move');
    if (moveBtn) {
      moveBtn.classList.toggle('active', isMoving);
      moveBtn.setAttribute('aria-pressed', isMoving ? 'true' : 'false');
    }
    this.setText('sel-move-label', isMoving ? 'Cancel' : 'Move');
    const upBtn = document.getElementById('btn-sel-upgrade');
    if (upBtn) upBtn.disabled = !canUpgrade;
    this.setText('sel-up-label', upLabel);
    this.setText('sel-refund', `+${this.fmtMoney(refundAmt)}`);
  }

  startMovingSelected() {
    if (!this.selectedTarget) return;
    if (this.movingTarget) {
      this.movingTarget = null;
      this.hidePlacementGhost();
      this.syncRotateGhostBtn();
      this.updateSelectHighlight();
      return;
    }
    this.movingTarget = { kind: this.selectedTarget.kind, ref: this.selectedTarget.ref, yaw: this.selectedTarget.ref.yaw };
    this.ghostYaw = this.movingTarget.yaw;
    this.syncRotateGhostBtn();
    this.updateSelectHighlight();
    this.showToast('Tap valid land to relocate', 'ok', 2000);
  }

  rotateSelected() {
    if (!this.selectedTarget) return;
    const t = this.selectedTarget;
    const nextYaw = (t.ref.yaw + Math.PI / 2) % (Math.PI * 2);
    const ext = t.kind === 'item' ? this.spatial.getCollisionHalfExtents(t.ref.def) : { halfW: 5.4, halfD: 5.4 };
    const chk = this.spatial.checkPlacement(t.ref.x, t.ref.z, ext.halfW, ext.halfD, nextYaw, {
      ignoreId: t.ref.spatialId,
      requireRiver: t.kind === 'item' && Boolean(t.ref.def.requireRiver),
    });
    if (chk.blocked) {
      this.audio.playBlocked();
      this.showToast(chk.reason, 'err', 1400);
      return;
    }
    t.ref.yaw = nextYaw;
    if (this.movingTarget) this.movingTarget.yaw = nextYaw;
    if (t.kind === 'item') t.ref.mesh.rotation.y = nextYaw;
    else if (t.ref.buildingMesh) t.ref.buildingMesh.rotation.y = nextYaw;
    this.spatial.update(t.ref.spatialId, t.ref.x, t.ref.z, nextYaw);
    this.audio.playRotate();
    this.updateSelectHighlight();
  }

  upgradeSelected() {
    if (!this.selectedTarget) return;
    const t = this.selectedTarget;
    if (t.kind === 'item') {
      const it = t.ref;
      if (!it.def.upgradeTo) return;
      const nextDef = CATALOG_MAP.get(it.def.upgradeTo);
      if (!nextDef || this.budget < it.def.upgradeCost) {
        this.audio.playBlocked();
        this.showToast('Too Expensive', 'err', 1400); return;
      }
      const nextExt = this.spatial.getCollisionHalfExtents(nextDef);
      const chk = this.spatial.checkPlacement(it.x, it.z, nextExt.halfW, nextExt.halfD, it.yaw, {
        ignoreId: it.spatialId,
        aoMargin: nextExt.aoMargin,
        requireRiver: Boolean(nextDef.requireRiver || it.def.requireRiver),
      });
      if (chk.blocked) {
        this.audio.playBlocked();
        this.showToast(chk.reason, 'err', 1400); return;
      }
      this.budget -= it.def.upgradeCost;
      this.scene.remove(it.mesh);
      this.buildings.disposeStructureMesh(it.mesh);
      it.def = nextDef;
      const mesh = this.buildings.createStructureMesh(nextDef.id, computeLotSeed(it.x, it.z, nextDef.id));
      mesh.position.set(it.x, it.y, it.z);
      mesh.rotation.y = it.yaw;
      mesh.userData.selectKind = 'item';
      mesh.userData.selectId = it.id;
      it.mesh = mesh;
      it.badgeSprite = null; it.badgeKind = null;
      this.scene.add(mesh);
      this.spatial.update(it.spatialId, it.x, it.z, it.yaw, nextExt.halfW, nextExt.halfD, nextExt.aoMargin);
      this.triggerBounce(mesh, it.y);
      this.emitDustBurst(it.x, it.y, it.z, Math.max(4.5, Math.min(nextDef.w, nextDef.d) * 0.55), 8, false);
      this.showToast(`Upgraded to ${nextDef.name}!`, 'ok');
    } else {
      const pl = t.ref;
      if (pl.level >= 3) return;
      const cost = pl.level * 2200;
      if (this.budget < cost) {
        this.audio.playBlocked();
        this.showToast('Too Expensive', 'err', 1400); return;
      }
      this.budget -= cost;
      this.zoning.finishConstruction(pl, pl.level + 1);
      if (pl.buildingMesh) this.triggerBounce(pl.buildingMesh, pl.y - 0.18);
      this.emitDustBurst(pl.x, pl.y - 0.18, pl.z, 5.5, 8, false);
      this.showToast(`Upgraded building to Lv ${pl.level}!`, 'ok');
    }
    this.audio.playUpgrade();
    this.refreshUtilityBadges();
    this.updateSelectHighlight();
    this.updateHUD();
  }

  demolishTarget(t) {
    if (t.kind === 'item') {
      const it = t.ref;
      const refund = Math.round(it.def.cost * CONFIG.REFUND_RATIO);
      this.queueCrumble(it.mesh, it.y);
      this.emitDustBurst(it.x, it.y, it.z, Math.max(4.5, Math.min(it.def.w, it.def.d) * 0.58), 11, true);
      this.spatial.remove(it.spatialId);
      this.placedItems = this.placedItems.filter((x) => x !== it);
      this.budget += refund;
      this.showToast(`Bulldozed ${it.def.name} · +${this.fmtMoney(refund)}`, 'warn');
    } else {
      const pl = t.ref;
      const refund = Math.round(pl.level * 800 * CONFIG.REFUND_RATIO);
      const oldMesh = pl.buildingMesh;
      this.zoning.clearBuilding(pl, true);
      if (oldMesh) this.queueCrumble(oldMesh, pl.y - 0.18);
      this.emitDustBurst(pl.x, pl.y - 0.18, pl.z, 5.5, 11, true);
      this.budget += refund;
      this.showToast(`Bulldozed · +${this.fmtMoney(refund)}`, 'warn');
    }
    this.audio.playBulldoze();
    this.clearSelection();
    this.refreshUtilityBadges();
    const mAfter = this.zoning.getMetrics(this.taxRates, this.placedItems, this.cityState);
    this.evaluateCitizenMail(mAfter);
    this.updateHUD(true);
    this.scheduleAutosave();
  }

  demolishSelected() {
    if (this.selectedTarget) this.demolishTarget(this.selectedTarget);
  }

  setMode(m) {
    this.mode = m;
    this.movingTarget = null;
    document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
    document.getElementById('road-strip').classList.toggle('visible', m === 'build');
    document.getElementById('homes-strip').classList.toggle('visible', m === 'homes');
    document.getElementById('work-strip').classList.toggle('visible', m === 'work');
    document.getElementById('utilities-strip').classList.toggle('visible', m === 'utilities');
    document.getElementById('services-wrap').style.display = m === 'services' ? 'flex' : 'none';
    document.getElementById('zone-strip').classList.toggle('visible', m === 'zone');
    this.syncRotateGhostBtn();
    this.zoning.setPlotVisibility(m === 'zone');

    if (m !== 'build') { this.clearPendingRoad(); this.cursorRing.visible = false; }
    if (!this.isPlacementMode()) this.hidePlacementGhost();
    if (m !== 'select') this.clearSelection();
    if (m !== 'bulldoze') this.bulldozeHighlight.visible = false;

    this.controls.enabled = true;
    this.applyTouchConfig();
    this.refreshDockScrollFades();

    const hints = {
      camera: 'Drag pan · Pinch zoom',
      select: 'Tap building to edit',
      build: 'Drag road · Edge auto-pan',
      homes: 'Tap land · 90° rotate',
      work: 'Shops, offices & factories',
      utilities: 'Power & water coverage',
      services: 'Services & transit stops',
      zone: 'Drag roadside R/C/I plots',
      bulldoze: 'Tap road or building',
    };
    this.setText('context-hint', hints[m] || '');
  }

  clearPendingRoad() {
    this.pendingA = null;
    this.pendingB = null;
    this.isDrawingRoad = false;
    this.audio.resetSnap();
    this.anchorRing.visible = false;
    this.ghostGroup.visible = false;
    this.setStyle('measure-tag', 'display', 'none');
    document.getElementById('road-confirm-bar').classList.remove('visible');
    document.getElementById('edge-pan-indicator').classList.remove('active');
    this.controls.enabled = true;
  }

  commitPendingRoad() {
    if (!this.pendingA || !this.pendingB) return;
    const len = Math.hypot(this.pendingB.x - this.pendingA.x, this.pendingB.z - this.pendingA.z);
    const type = ROAD_TYPE_MAP.get(this.selectedRoadId);
    const cost = Math.round(len * type.costPerMeter);
    if (len < CONFIG.MIN_ROAD_LENGTH) {
      this.audio.playBlocked();
      this.pulseWarningBadge('measure-tag');
      return;
    }
    if (cost > this.budget) {
      this.audio.playBlocked();
      this.pulseWarningBadge('measure-tag');
      return;
    }
    const roadChk = this.spatial.checkRoadSegment(this.pendingA.x, this.pendingA.z, this.pendingB.x, this.pendingB.z, type.id);
    if (roadChk.blocked) {
      this.audio.playBlocked();
      this.pulseWarningBadge('measure-tag');
      return;
    }

    const res = this.graph.addSegmentWithTopology(this.pendingA.x, this.pendingA.z, this.pendingB.x, this.pendingB.z, type.id);
    if (!res.primary) {
      this.audio.playBlocked();
      this.setText('measure-tag', res.duplicate ? 'Blocked: Overlap' : 'Too Short');
      this.setClass('measure-tag', 'invalid');
      this.setStyle('measure-tag', 'display', 'block');
      this.pulseWarningBadge('measure-tag');
      return;
    }

    // Safely tear down replaced segments from T/X-intersection splits
    for (const oldSeg of res.removed) {
      this.roadBuilder.removeSegmentMesh(oldSeg);
      this.zoning.removePlotsForSegment(oldSeg.id);
      this.traffic.removeOnSegment(oldSeg.id);
    }
    for (const newSeg of res.added) {
      this.roadBuilder.buildSegmentMesh(newSeg);
      this.zoning.generatePlotsForSegment(newSeg);
    }
    this.roadBuilder.rebuildIntersections();

    const seg = res.primary;
    this.budget -= cost;
    this.xp += 10;
    this.traffic.spawnVehicle(seg.id);
    this.emitRoadDust(this.pendingA.x, this.pendingA.z, this.pendingB.x, this.pendingB.z, this.graph.getSegmentElevation(seg, 0.5), Math.min(8, Math.max(3, Math.round(len / 18))), false);
    this.audio.playPlace();
    this.showToast(`${type.name} ${Math.round(len)}m · -${this.fmtMoney(cost)}`, 'ok');
    this.clearPendingRoad();
    this.refreshUtilityBadges();
    const mAfter = this.zoning.getMetrics(this.taxRates, this.placedItems, this.cityState);
    this.evaluateCitizenMail(mAfter);
    this.updateHUD(true);
    this.scheduleAutosave();
  }

  clearToast() {
    clearTimeout(this.toastTimer);
    const el = document.getElementById('toast');
    if (el) el.classList.remove('show');
  }

  showToast(msg, tone = 'ok', ms = 2400) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = `show ${tone}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  /* ---------------- Raycasting ---------------- */
  raycastGround(clientX, clientY, out = _v3a) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, out);
    if (!hit) return null;
    out.x = Math.max(-CONFIG.PLAYABLE_HALF, Math.min(CONFIG.PLAYABLE_HALF, out.x));
    out.z = Math.max(-CONFIG.PLAYABLE_HALF, Math.min(CONFIG.PLAYABLE_HALF, out.z));
    return out;
  }

  raycastRoad(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.roadBuilder.hitProxies, false);
    return hits.length ? this.graph.segments.get(hits[0].object.userData.segmentId) : null;
  }

  raycastPlot(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.zoning.plotProxies, false);
    return hits.length ? this.zoning.plots.get(hits[0].object.userData.plotId) : null;
  }

  updateRoadPreviewVisuals() {
    if (!this.pendingA || !this.pendingB) return;
    const ax = this.pendingA.x, az = this.pendingA.z;
    const bx = this.pendingB.x, bz = this.pendingB.z;
    const len = Math.hypot(bx - ax, bz - az);
    if (this.isDrawingRoad && len >= CONFIG.MIN_ROAD_LENGTH) {
      this.audio.playRoadDragTick(len);
    }
    const type = ROAD_TYPE_MAP.get(this.selectedRoadId);
    const cost = Math.round(len * type.costPerMeter);
    const roadChk = len >= CONFIG.MIN_ROAD_LENGTH
      ? this.spatial.checkRoadSegment(ax, az, bx, bz, type.id)
      : { blocked: false, reason: null, code: null };
    const tooShort = len < CONFIG.MIN_ROAD_LENGTH;
    const tooExpensive = !tooShort && cost > this.budget;
    const valid = !tooShort && !tooExpensive && !roadChk.blocked;
    const y = Math.max(getTerrainHeight(ax, az), getTerrainHeight(bx, bz), CONFIG.WATER_Y + 1) + 0.65;

    this.ghostGroup.visible = true;
    this.ghostDeck.scale.set(type.roadWidth, Math.max(0.8, len), 1);
    this.ghostLine.scale.set(1, Math.max(0.8, len), 1);
    this.ghostGroup.position.set((ax + bx) / 2, y, (az + bz) / 2);
    this.ghostGroup.rotation.y = Math.atan2(bx - ax, bz - az);
    const isSnapped = Boolean(this.snapTarget && (this.snapTarget.kind === 'node' || this.snapTarget.kind === 'segment'));
    this.ghostMat.color.setHex(valid ? (isSnapped ? 0xf59e0b : 0x22c55e) : 0xef4444);

    // Confirm bar shows neutral numeric summary ONLY (never duplicates the blocked warning!)
    const bar = document.getElementById('road-confirm-bar');
    bar.classList.add('visible');
    bar.classList.toggle('invalid', !valid);
    this.setText('confirm-dist', `${Math.round(len)}m · ${this.fmtMoney(cost)}`);
    this.setText('confirm-sub', valid ? (isSnapped ? 'Snapped' : 'Ready') : '');
    document.getElementById('btn-road-confirm').disabled = !valid;

    // Strict single placement indicator: hide placement-badge & clear toast while showing warning
    this.setStyle('placement-badge', 'display', 'none');
    if (!valid) this.clearToast();
    const warningText = tooShort
      ? 'Too Short'
      : roadChk.blocked
        ? roadChk.reason
        : tooExpensive
          ? 'Too Expensive'
          : null;

    _v3c.set((ax + bx) / 2, y + 1.8, (az + bz) / 2).project(this.camera);
    if (_v3c.z < 1) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const tx = Math.round(Math.max(58, Math.min(vw - 58, ((_v3c.x + 1) / 2) * vw)));
      const ty = Math.round(Math.max(76, Math.min(vh - 196, ((-_v3c.y + 1) / 2) * vh)));
      this.setStyle('measure-tag', 'left', `${tx}px`);
      this.setStyle('measure-tag', 'top', `${ty}px`);
      this.setStyle('measure-tag', 'display', 'block');
      const label = warningText || `${Math.round(len)}m · ${this.fmtMoney(cost)}${isSnapped ? ' · Snap' : ''}`;
      this.setText('measure-tag', label);
      this.setClass('measure-tag', !valid ? 'invalid' : isSnapped ? 'snapped' : '');
    } else {
      this.setStyle('measure-tag', 'display', 'none');
    }
  }

  handleZonePaint(clientX, clientY) {
    const plot = this.raycastPlot(clientX, clientY);
    if (!plot) return;
    const cost = CONFIG.ZONE_COST[this.selectedZone] || 0;
    if (this.selectedZone !== 'NONE' && plot.zone !== this.selectedZone && cost > this.budget) {
      this.showToast('Not enough funds to zone', 'err'); return;
    }
    if (this.zoning.paintPlot(plot, this.selectedZone)) {
      this.budget -= cost;
      if (this.selectedZone !== 'NONE') {
        this.xp += 3;
        const roadOk = this.spatial.getRoadAccess(plot.x, plot.z, 5.4, 5.4, plot.yaw).connected;
        const cov = this.getUtilityCoverageAt(plot.x, plot.z);
        this.zoning.refreshBadge(plot, cov.power, cov.water, roadOk);
      } else {
        this.zoning.removeBadge(plot);
      }
      this.updateHUD(true);
    }
  }

  bindPointers() {
    const dom = this.renderer.domElement;

    const releaseCap = (id) => {
      try {
        if (dom.hasPointerCapture && dom.hasPointerCapture(id)) dom.releasePointerCapture(id);
      } catch {
        // Ignore stale pointer IDs
      }
    };

    dom.addEventListener('pointerdown', (e) => {
      try { dom.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType || 'touch' });
      this.lastPointerScreen = { x: e.clientX, y: e.clientY };

      // Two-finger pinch/orbit always wins and never cancels zoom or triggers accidental placement
      if (this.activePointers.size >= 2) {
        this._hadMultiTouch = true;
        this.pointerMoved = true;
        this.isDrawingRoad = false;
        this.isPaintingZone = false;
        this.controls.enabled = true;
        this.setStyle('placement-badge', 'display', 'none');
        document.getElementById('edge-pan-indicator')?.classList.remove('active');
        return;
      }

      this._hadMultiTouch = false;
      this.pointerDownScreen = { x: e.clientX, y: e.clientY };
      this.pointerMoved = false;

      if (this.mode === 'build') {
        this.controls.enabled = false;
        const p = this.raycastGround(e.clientX, e.clientY);
        if (!p) return;
        const snap = this.graph.findSnapTarget(p.x, p.z);
        const isJunction = snap.kind === 'node' || snap.kind === 'segment';
        if (isJunction) this.audio.playSnap(snap.id);
        else this.audio.resetSnap();
        const tx = snap.x, tz = snap.z;
        if (!this.pendingA) {
          this.pendingA = { x: tx, z: tz };
          this.pendingB = { x: tx, z: tz };
          this.snapTarget = snap;
          this.anchorRing.position.set(tx, getTerrainHeight(tx, tz) + 0.55, tz);
          this.anchorRing.visible = true;
          this.isDrawingRoad = true;
        } else {
          this.pendingB = { x: tx, z: tz };
          this.snapTarget = snap;
          this.isDrawingRoad = true;
        }
        this.updateRoadPreviewVisuals();
      } else if (this.mode === 'zone') {
        this.controls.enabled = false;
        this.isPaintingZone = true;
        this.handleZonePaint(e.clientX, e.clientY);
      } else {
        this.controls.enabled = true;
      }
    });

    const flushPointerMove = () => {
      this._pendingMoveRaf = 0;
      const evt = this._pendingMoveEvt;
      this._pendingMoveEvt = null;
      if (!evt || this._disposed || this.activePointers.size >= 2 || this._hadMultiTouch) return;

      if (this.mode === 'build') {
        const p = this.raycastGround(evt.x, evt.y);
        if (p) {
          const snap = this.graph.findSnapTarget(p.x, p.z);
          const isJunction = snap.kind === 'node' || snap.kind === 'segment';
          if (isJunction) this.audio.playSnap(snap.id);
          else this.audio.resetSnap();
          this.snapTarget = snap;
          const bx = snap.x, bz = snap.z;
          this.cursorRing.position.set(bx, Math.max(getTerrainHeight(bx, bz), CONFIG.WATER_Y + 0.5) + 0.45, bz);
          this.cursorRing.visible = true;
          if (this.isDrawingRoad || (this.pendingA && evt.pointerType === 'mouse')) {
            this.pendingB = { x: bx, z: bz };
            this.updateRoadPreviewVisuals();
          }
        }
      } else if (this.mode === 'zone' && this.isPaintingZone) {
        this.handleZonePaint(evt.x, evt.y);
      } else if (this.isPlacementMode() || this.movingTarget) {
        // Avoid dragging ghost boxes under the thumb while panning the camera on touchscreens
        if (evt.pointerType === 'mouse' || !this.pointerMoved) {
          this.updatePlacementGhost(evt.x, evt.y);
        }
      } else if (this.mode === 'bulldoze' && !this.pointerMoved) {
        const s = this.raycastRoad(evt.x, evt.y);
        if (s) {
          const a = this.graph.nodes.get(s.startNodeId), b = this.graph.nodes.get(s.endNodeId);
          this.bulldozeHighlight.scale.set(ROAD_TYPE_MAP.get(s.typeId).roadWidth + 1.2, 1.0, s.length + 0.6);
          this.bulldozeHighlight.position.set((a.x + b.x) / 2, this.graph.getSegmentElevation(s, 0.5) + 0.45, (a.z + b.z) / 2);
          this.bulldozeHighlight.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
          this.bulldozeHighlight.visible = true;
        } else this.bulldozeHighlight.visible = false;
      }
    };

    dom.addEventListener('pointermove', (e) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType || 'touch' });
      }
      this.lastPointerScreen = { x: e.clientX, y: e.clientY };
      const moveThresh = e.pointerType === 'touch' ? 12 : 8;
      if (this.pointerDownScreen && Math.hypot(e.clientX - this.pointerDownScreen.x, e.clientY - this.pointerDownScreen.y) > moveThresh) {
        this.pointerMoved = true;
      }
      if (this.activePointers.size >= 2 || this._hadMultiTouch) return;
      this._pendingMoveEvt = { x: e.clientX, y: e.clientY, pointerType: e.pointerType };
      if (!this._pendingMoveRaf) {
        this._pendingMoveRaf = requestAnimationFrame(flushPointerMove);
      }
    });

    const endPtr = (e) => {
      releaseCap(e.pointerId);
      const isCancelled = e.type === 'pointercancel' || e.type === 'lostpointercapture';
      this.activePointers.delete(e.pointerId);
      document.getElementById('edge-pan-indicator')?.classList.remove('active');

      const allReleased = this.activePointers.size === 0;
      const wasMulti = this._hadMultiTouch;
      if (allReleased) this._hadMultiTouch = false;

      if (this.mode === 'build' && allReleased) {
        this.isDrawingRoad = false;
        if (!isCancelled && !wasMulti && e.pointerType === 'mouse' && this.pendingA && this.pendingB && !this.pointerMoved) {
          const d = Math.hypot(this.pendingB.x - this.pendingA.x, this.pendingB.z - this.pendingA.z);
          if (d >= CONFIG.MIN_ROAD_LENGTH) this.commitPendingRoad();
        }
        this.controls.enabled = true;
      }
      if (this.mode === 'zone' && allReleased) {
        this.isPaintingZone = false;
        this.controls.enabled = true;
      }

      if (!isCancelled && !wasMulti && !this.pointerMoved && allReleased) {
        if (this.movingTarget) {
          this.handleStructurePlace(e.clientX, e.clientY);
        } else if (this.isPlacementMode()) {
          this.handleStructurePlace(e.clientX, e.clientY);
        } else if (this.mode === 'select') {
          const hit = this.raycastSelectable(e.clientX, e.clientY);
          this.selectTarget(hit);
        } else if (this.mode === 'bulldoze') {
          const bHit = this.raycastSelectable(e.clientX, e.clientY);
          if (bHit) {
            this.demolishTarget(bHit);
          } else {
            const seg = this.raycastRoad(e.clientX, e.clientY);
            if (seg) {
              const na = this.graph.nodes.get(seg.startNodeId);
              const nb = this.graph.nodes.get(seg.endNodeId);
              const segAx = na ? na.x : 0, segAz = na ? na.z : 0;
              const segBx = nb ? nb.x : segAx, segBz = nb ? nb.z : segAz;
              const segY = this.graph.getSegmentElevation(seg, 0.5);
              const rem = this.graph.removeSegment(seg.id);
              if (rem) {
                this.roadBuilder.removeSegmentMesh(rem);
                this.zoning.removePlotsForSegment(rem.id);
                this.traffic.removeOnSegment(rem.id);
                this.roadBuilder.rebuildIntersections();
                this.emitRoadDust(segAx, segAz, segBx, segBz, segY, Math.min(9, Math.max(4, Math.round(rem.length / 15))), true);
                const ref = Math.round(rem.cost * CONFIG.REFUND_RATIO);
                this.budget += ref;
                this.bulldozeHighlight.visible = false;
                this.audio.playBulldoze();
                this.showToast(`Bulldozed road · +${this.fmtMoney(ref)}`, 'warn');
                this.refreshUtilityBadges();
                this.updateHUD(true);
              }
            }
          }
        }
      }
      if (allReleased) {
        this.pointerDownScreen = null;
        this.pointerMoved = false;
      }
    };
    dom.addEventListener('pointerup', endPtr);
    dom.addEventListener('pointercancel', endPtr);
    dom.addEventListener('lostpointercapture', endPtr);
  }

  applyEdgePan(dt) {
    const edgeInd = document.getElementById('edge-pan-indicator');
    if (!this.isDrawingRoad || !this.lastPointerScreen || this.activePointers.size !== 1 || this._hadMultiTouch) {
      edgeInd.classList.remove('active');
      return;
    }
    const w = window.innerWidth, h = window.innerHeight;
    const m = CONFIG.EDGE_PAN_MARGIN;
    const nx = this.lastPointerScreen.x / w;
    const ny = this.lastPointerScreen.y / h;
    let panX = 0, panY = 0;
    if (nx < m) panX = -(1 - nx / m);
    else if (nx > 1 - m) panX = (nx - (1 - m)) / m;
    if (ny < m) panY = -(1 - ny / m);
    else if (ny > 1 - m) panY = (ny - (1 - m)) / m;

    if (panX === 0 && panY === 0) { edgeInd.classList.remove('active'); return; }
    edgeInd.classList.add('active');

    _v3a.subVectors(this.controls.target, this.camera.position);
    _v3a.y = 0; _v3a.normalize();
    _v3b.crossVectors(_v3a, _yAxis).normalize();
    const spd = CONFIG.EDGE_PAN_SPEED * dt;
    _v3c.set(0, 0, 0).addScaledVector(_v3b, panX * spd).addScaledVector(_v3a, -panY * spd);
    this.camera.position.add(_v3c);
    this.controls.target.add(_v3c);
    this.clampCameraBounds();
    this.controls.update();

    const p = this.raycastGround(this.lastPointerScreen.x, this.lastPointerScreen.y);
    if (p) {
      const snap = this.graph.findSnapTarget(p.x, p.z);
      this.snapTarget = snap;
      this.pendingB = { x: snap.x, z: snap.z };
      this.updateRoadPreviewVisuals();
    }
  }

  checkMilestones(pop) {
    for (const ms of MILESTONES) {
      if (ms.level > this.unlockedLevel && (pop >= ms.reqPop || this.xp >= ms.reqXp)) {
        this.unlockedLevel = ms.level;
        this.budget += ms.reward;
        if (this.mode === 'services') this.renderCategoryStrip('services', 'services-strip', 'cat-svc');
        this.audio.playChime(true);
        this.showToast(`Lv ${ms.level}: ${ms.name}! +${this.fmtMoney(ms.reward)}`, 'milestone', 4200);
      }
    }
  }

  updateHUD(force = false) {
    const now = performance.now();
    if (!force && this._lastHudResult && now - this._lastHudPushAt < SIM_CONFIG.HUD_MIN_INTERVAL_MS) {
      return this._lastHudResult;
    }
    this._lastHudPushAt = now;

    const m = this.zoning.getMetrics(this.taxRates, this.placedItems, this.cityState);
    const demand = this.zoning.getDemand(m, this.cityState);
    const rtUpkeep = Math.round(this.graph.getMonthlyUpkeep());
    const svcUpkeep = Math.round(this.placedItems.reduce((s, t) => s + getStructureUpkeep(t.def), 0));
    const netFlow = Math.round(m.taxPerMin - rtUpkeep - svcUpkeep);

    this.setText('stat-budget', this.fmtMoney(this.budget));
    this.setClass('stat-budget', `tb-val ${this.budget < 15000 ? 'warn' : 'pos'}`);
    this.setText('stat-flow', `${netFlow >= 0 ? '+' : ''}${this.fmtMoney(netFlow)}`);
    this.setClass('stat-flow', `val ${netFlow >= 0 ? 'pos' : 'neg'}`);
    this.setText('stat-pop', String(m.pop));
    this.setStyle('bar-r', 'height', `${Math.round(demand.R * 100)}%`);
    this.setStyle('bar-c', 'height', `${Math.round(demand.C * 100)}%`);
    this.setStyle('bar-i', 'height', `${Math.round(demand.I * 100)}%`);

    // Top-bar power & water mini-meters
    const pwrPct = Math.min(100, Math.round(m.powerRatio * 100));
    const watPct = Math.min(100, Math.round(m.waterRatio * 100));
    this.setStyle('hf-top-power', 'width', `${pwrPct}%`);
    this.setStyle('hf-top-power', 'background', m.powerRatio >= 1 ? '#dfb074' : '#cc7e7b');
    this.setStyle('hf-top-water', 'width', `${watPct}%`);
    this.setStyle('hf-top-water', 'background', m.waterRatio >= 1 ? '#84a2bc' : '#cc7e7b');

    // Happiness face SVG expression + tint
    const happyCol = m.happiness >= 70 ? '#9ec7a7' : m.happiness >= 45 ? '#ecd2a4' : '#e2a29f';
    const happyPath = m.happiness >= 70 ? 'M8.5 14.5Q12 17.5 15.5 14.5' : m.happiness >= 45 ? 'M8.5 15.2Q12 15.2 15.5 15.2' : 'M8.5 16.5Q12 13.5 15.5 16.5';
    this.setText('top-happy-val', `${m.happiness}%`);
    this.setStyle('top-happy-val', 'color', happyCol);
    if (this._hudCache['happyFace'] !== happyCol) {
      this._hudCache['happyFace'] = happyCol;
      const svg = document.getElementById('top-happy-svg');
      if (svg) {
        svg.setAttribute('stroke', happyCol);
        svg.querySelectorAll('circle[fill]').forEach((dot) => dot.setAttribute('fill', happyCol));
      }
      const mouth = document.getElementById('top-happy-mouth');
      if (mouth) mouth.setAttribute('d', happyPath);
    }

    this.setText('rev-occ', `+${this.fmtMoney(m.occRev)}/m`);
    this.setText('rev-biz', `+${this.fmtMoney(m.bizRev)}/m`);
    this.setText('rev-mkt', `+${this.fmtMoney(m.mktRev)}/m`);
    this.setText('tax-mood-impact', `${m.taxPenalty <= 0 ? `+${Math.abs(m.taxPenalty)}` : `-${m.taxPenalty}`}%`);
    this.setStyle('tax-mood-impact', 'color', m.taxPenalty <= 0 ? '#9ec7a7' : '#e2a29f');
    this.setText('econ-upkeep-rt', `-${this.fmtMoney(rtUpkeep)}/m`);
    this.setText('econ-upkeep-svc', `-${this.fmtMoney(svcUpkeep)}/m`);
    this.setText('econ-net', `${netFlow >= 0 ? '+' : ''}${this.fmtMoney(netFlow)}/m`);
    this.setStyle('econ-net', 'color', netFlow >= 0 ? '#9ec7a7' : '#e2a29f');

    this.setText('hl-happy', `${m.happiness}%`);
    this.setStyle('hf-happy', 'width', `${m.happiness}%`);
    this.setStyle('hf-happy', 'background', m.happiness >= 70 ? '#7ea888' : m.happiness >= 45 ? '#d6ac6a' : '#cc7e7b');
    this.setText('hl-poll', `${m.pollution}%`);
    this.setStyle('hf-poll', 'width', `${m.pollution}%`);
    this.setText('hl-crime', `${m.crime}%`);
    this.setStyle('hf-crime', 'width', `${m.crime}%`);
    this.setText('hl-power', `${m.powerNeed} / ${m.powerGen} MW`);
    this.setStyle('hf-power', 'width', `${pwrPct}%`);
    this.setStyle('hf-power', 'background', m.powerRatio >= 1 ? '#dfb074' : '#cc7e7b');
    this.setText('hl-water', `${m.waterNeed} / ${m.waterGen} kL`);
    this.setStyle('hf-water', 'width', `${watPct}%`);
    this.setStyle('hf-water', 'background', m.waterRatio >= 1 ? '#84a2bc' : '#cc7e7b');
    this._lastLiteracy = m.literacy;
    const litCol = m.literacy >= 70 ? '#9ec7a7' : m.literacy >= 40 ? '#ecd2a4' : '#cf8a68';
    this.setText('hl-literacy', `${m.literacy}%`);
    this.setStyle('hf-literacy', 'width', `${m.literacy}%`);
    this.setStyle('hf-literacy', 'background', litCol);
    this.setText('more-literacy-val', `${m.literacy}%`);
    this.setStyle('more-literacy-val', 'color', litCol);
    this.setStyle('more-literacy-fill', 'width', `${m.literacy}%`);
    this.setStyle('more-literacy-fill', 'background', litCol);
    this.setText('hl-tech', `${m.tech}%`);
    this.setStyle('hf-tech', 'width', `${m.tech}%`);

    const trust = Math.max(0, Math.min(100, Math.round(m.civicTrust ?? SIM_CONFIG.DEFAULT_CIVIC_TRUST)));
    const trustCol = trust >= 70 ? '#9ec7a7' : trust >= 45 ? '#dfb074' : '#cc7e7b';
    this.setText('mail-trust-val', `${trust}%`);
    this.setStyle('mail-trust-val', 'color', trustCol);
    this.setStyle('mail-trust-fill', 'width', `${trust}%`);
    this.setStyle('mail-trust-fill', 'background', trustCol);

    this.setText('wt-workers', String(m.wealth.workers));
    this.setText('wt-middle', String(m.wealth.middle));
    this.setText('wt-pro', String(m.wealth.pro));
    this.setText('wt-vip', String(m.wealth.vip));

    const curMs = MILESTONES[this.unlockedLevel - 1];
    const nextMs = MILESTONES[this.unlockedLevel];
    if (nextMs) {
      this.setText('ms-label', `Lv ${curMs.level}`);
      this.setText('ms-progress', `${m.pop}/${nextMs.reqPop}`);
      this.setStyle('ms-fill', 'width', `${Math.min(100, Math.round((m.pop / nextMs.reqPop) * 100))}%`);
    } else {
      this.setText('ms-label', 'Lv 4');
      this.setText('ms-progress', 'MAX');
      this.setStyle('ms-fill', 'width', '100%');
    }
    this._lastHudResult = { m, demand, netFlow };
    return this._lastHudResult;
  }

  afterDraw(cb) {
    const gl = this.renderer.getContext();
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) { this.frameId = window.setTimeout(cb, 80); return; }
    gl.flush();
    const poll = () => {
      const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (st === gl.UNSIGNALED) this.frameId = window.setTimeout(poll, 5);
      else { gl.deleteSync(sync); this.frameId = window.setTimeout(cb, 80); }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  startLoop() {
    if (!IS_SOFTWARE_GL) this.renderer.compile(this.scene, this.camera);
    let last = performance.now();
    let econAccum = 0;
    let fpsAccum = 0, fpsFrames = 0;
    let cachedM = this.zoning.getMetrics(this.taxRates, this.placedItems, this.cityState);
    let cachedDemand = this.zoning.getDemand(cachedM, this.cityState);
    const getUtilBound = (x, z) => this.getUtilityCoverageAt(x, z);

    const tick = () => {
      if (this._disposed) return;
      if (this._isPageHidden) {
        last = performance.now();
        this.frameId = requestAnimationFrame(tick);
        return;
      }
      const now = performance.now();
      const rawFrameMs = now - last;
      const dt = Math.min(Math.max(0, rawFrameMs / 1000), SIM_CONFIG.MAX_FRAME_DT);
      last = now;

      // Adaptive thermal & frame-pacing governor (only steps down under sustained load, hysteresis prevents flicker)
      if (!IS_SOFTWARE_GL && rawFrameMs > 2 && rawFrameMs < 250) {
        this._emaFrameMs = this._emaFrameMs * 0.9 + rawFrameMs * 0.1;
        this._thermalCooldownSec = Math.max(0, this._thermalCooldownSec - dt);
        if (this._emaFrameMs > (this._thermalLevel === 0 ? 28 : 40)) {
          this._thermalSlowSec += dt;
          this._thermalFastSec = 0;
          if (this._thermalLevel < 2 && this._thermalSlowSec > 2.4 && this._thermalCooldownSec <= 0) {
            this._thermalLevel++;
            this._thermalSlowSec = 0;
            this._thermalCooldownSec = 4.0;
            this._applyEffectiveQuality();
          }
        } else if (this._emaFrameMs < 19) {
          this._thermalFastSec += dt;
          this._thermalSlowSec = 0;
          if (this._thermalLevel > 0 && this._thermalFastSec > 6.0 && this._thermalCooldownSec <= 0) {
            this._thermalLevel--;
            this._thermalFastSec = 0;
            this._thermalCooldownSec = 5.0;
            this._applyEffectiveQuality();
          }
        } else {
          this._thermalSlowSec = Math.max(0, this._thermalSlowSec - dt * 0.5);
          this._thermalFastSec = Math.max(0, this._thermalFastSec - dt * 0.5);
        }
      }

      // Throttled 1-second FPS readout (dirty-checked!)
      fpsAccum += dt; fpsFrames++;
      if (fpsAccum >= 1.0) {
        this.setText('fps-counter', `${Math.round(fpsFrames / fpsAccum)}f`);
        fpsAccum = 0; fpsFrames = 0;
      }

      this.applyEdgePan(dt);

      if (this.camResetAnim) {
        const k = 1 - Math.exp(-5.5 * dt);
        this.camera.position.lerp(this.camResetAnim.p, k);
        this.controls.target.lerp(this.camResetAnim.t, k);
        if (this.camera.position.distanceTo(this.camResetAnim.p) < 0.4) this.camResetAnim = null;
      }

      this.controls.update();
      this.clampCameraBounds();
      this.env.update(dt);
      this.roadBuilder.updateSignals(now * 0.001);
      for (let i = 0; i < this.placedItems.length; i++) {
        const r = this.placedItems[i].mesh?.userData?.rotor;
        if (r) r.rotation.z -= dt * (this.placedItems[i].mesh.userData.rotorSpeed || 1.6);
      }

      // Smooth Day / Dusk / Auto-Cycle Lighting
      if (this.dayMode === 'cycle') {
        this.duskPhase += dt * 0.055;
        this.duskTarget = 0.5 - 0.5 * Math.cos(this.duskPhase);
        const moonVis = this.duskTarget > 0.55;
        this.setStyle('icon-day-sun', 'display', moonVis ? 'none' : 'block');
        this.setStyle('icon-day-moon', 'display', moonVis ? 'block' : 'none');
      }
      const dk = 1 - Math.exp(-2.2 * dt);
      this.duskVal += (this.duskTarget - this.duskVal) * dk;
      if (Math.abs(this.duskVal - this._lastAppliedDusk) > 0.002) {
        this.applyDusk(this.duskVal);
      }

      const speed = Math.max(0, Math.min(3, this.simSpeed || 0));
      if (speed > 0) {
        const totalSimDt = dt * speed;
        const zoneSteps = Math.max(1, Math.ceil(totalSimDt / SIM_CONFIG.MAX_SIM_STEP_DT));
        const zoneSubDt = totalSimDt / zoneSteps;
        const getZoneAccess = (x, z) => {
          const u = getUtilBound(x, z);
          return { road: undefined, power: u.power, water: u.water };
        };
        for (let s = 0; s < zoneSteps; s++) {
          this.zoning.update(zoneSubDt, cachedDemand, cachedM.pop, cachedM.vipPull, cachedM.happiness, cachedM.literacy, getZoneAccess, (builtPlot) => {
            this.xp += 12;
            if (builtPlot && builtPlot.buildingMesh) {
              this.triggerBounce(builtPlot.buildingMesh, builtPlot.y - 0.18);
              this.emitDustBurst(builtPlot.x, builtPlot.y - 0.18, builtPlot.z, 5.0, 6, false);
            }
            this.refreshUtilityBadges();
            if (now - this._lastChimeAt > 1800) {
              this._lastChimeAt = now;
              this.audio.playChime(false);
            }
          });
        }

        // Fixed-step economy tick avoids income spikes when switching 1x/2x/3x
        econAccum = Math.min(econAccum + totalSimDt, SIM_CONFIG.FIXED_ECON_STEP * 1.5);
        if (econAccum >= SIM_CONFIG.FIXED_ECON_STEP) {
          const step = SIM_CONFIG.FIXED_ECON_STEP;
          econAccum -= step;
          this.refreshUtilityBadges();
          cachedM = this.zoning.getMetrics(this.taxRates, this.placedItems, this.cityState);
          cachedDemand = this.zoning.getDemand(cachedM, this.cityState);

          // Deterministic population migration tied to real utilities, green spaces, schools, and civic trust
          if (cachedM.basePop > 0) {
            const utilOk = cachedM.powerRatio >= 1 && cachedM.waterRatio >= 1;
            const attract =
              (cachedM.happiness - 55) * 0.012 +
              ((cachedM.greenReachPct || 0) / 100) * 0.14 +
              ((cachedM.eduReachPct || 0) / 100) * 0.12 +
              (((cachedM.civicTrust ?? 65) - 65) / 100) * 0.12 -
              (utilOk ? 0 : 0.25);
            const targetOffset = Math.round(
              Math.max(-Math.round(cachedM.basePop * 0.25), Math.min(Math.round(cachedM.basePop * 0.45), cachedM.basePop * attract))
            );
            const prevOffset = this.cityState.migrationOffset;
            if (this.cityState.migrationOffset < targetOffset) this.cityState.migrationOffset += 1;
            else if (this.cityState.migrationOffset > targetOffset) this.cityState.migrationOffset -= 1;

            if (this.cityState.migrationOffset < prevOffset && cachedM.happiness < 45 && cachedM.pop > 12) {
              const reason = cachedM.waterRatio < 1 ? 'water shortages' : cachedM.powerRatio < 1 ? 'power shortages' : cachedM.missingUtilCount > 0 ? 'disconnected roads or utilities' : cachedM.taxPenalty > 8 ? 'high taxes' : 'air pollution';
              this.pushPulse(`Citizens moving out due to ${reason}.`, 'bad');
            }
          }

          const info = this.updateHUD(false);
          this.budget += (info.netFlow / 60) * step;
          if (info.netFlow < 0 && now - this._lastDeficitPulseAt > 18000) {
            this._lastDeficitPulseAt = now;
            this.pushPulse(`Budget deficit (${this.fmtMoney(info.netFlow)}/m) — trim upkeep or grow tax base.`, 'bad');
          }
          this.evaluateCitizenMail(info.m);
          this.checkMilestones(info.m.pop);
        }
      }

      // 3D Proximity Spatial Audio Mixer (road hum, city murmur, construction, river, wind)
      if (this.audio.unlocked && this.audio.enabled) {
        const camT = this.controls.target;
        let roadDist = 180, bldDist = 180, constructing = false;
        for (const s of this.graph.segments.values()) {
          const a = this.graph.nodes.get(s.startNodeId), b = this.graph.nodes.get(s.endNodeId);
          if (!a || !b) continue;
          const abx = b.x - a.x, abz = b.z - a.z;
          const ab2 = abx * abx + abz * abz || 1;
          const u = Math.max(0, Math.min(1, ((camT.x - a.x) * abx + (camT.z - a.z) * abz) / ab2));
          const d = Math.hypot(camT.x - (a.x + abx * u), camT.z - (a.z + abz * u));
          if (d < roadDist) roadDist = d;
        }
        for (const it of this.placedItems) {
          const d = Math.hypot(camT.x - it.x, camT.z - it.z);
          if (d < bldDist) bldDist = d;
        }
        for (const p of this.zoning.plots.values()) {
          if (p.state === 'built' || p.state === 'constructing') {
            const d = Math.hypot(camT.x - p.x, camT.z - p.z);
            if (d < bldDist) bldDist = d;
            if (p.state === 'constructing' && d < 95) constructing = true;
          }
        }
        const riverDist = Math.max(0, getRiverSignedDist(camT.x, camT.z));
        this.audio.update(dt, {
          alt: this.camera.position.y,
          roadDist,
          bldDist,
          riverDist,
          constructing,
          speed: this.simSpeed,
        });
      }

      this.updateVfx(dt);
      this.traffic.update(dt, this.simSpeed, cachedM.pop);
      if (this.renderer.shadowMap.enabled && this._thermalLevel === 1) {
        this._shadowFrameTick = (this._shadowFrameTick + 1) & 1;
        if (this._shadowFrameTick === 0) this.renderer.shadowMap.needsUpdate = true;
      }
      this.renderer.render(this.scene, this.camera);

      if (IS_SOFTWARE_GL) this.afterDraw(tick);
      else this.frameId = requestAnimationFrame(tick);
    };
    tick();
  }

  /* ---------------- Citizen Mail / Letters Inbox ---------------- */
  escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  countRiverBridges() {
    let n = 0;
    for (const s of this.graph.segments.values()) {
      if (s.crossesRiver) n++;
    }
    return n;
  }

  countPolluters() {
    let n = 0;
    for (const it of this.placedItems) {
      if (it.def.pollution && it.def.pollution > 0) n++;
    }
    for (const p of this.zoning.plots.values()) {
      if (p.state === 'built' && p.zone === 'I') n++;
    }
    return n;
  }

  persistMailState() {
    saveCitizenMail(
      this.letters,
      this.cityState.mailHappinessBonus || 0,
      this.cityState.civicTrust ?? SIM_CONFIG.DEFAULT_CIVIC_TRUST
    );
  }

  getResidentialPositions() {
    const out = [];
    for (const it of this.placedItems) {
      if (it.def.pop && it.hasPower && it.hasWater) out.push({ x: it.x, z: it.z });
    }
    for (const p of this.zoning.plots.values()) {
      if (p.state === 'built' && p.zone === 'R') out.push({ x: p.x, z: p.z });
    }
    return out;
  }

  hasDefNearHomes(ids, homes) {
    const candidates = this.placedItems.filter((it) => ids.includes(it.def.id));
    if (!candidates.length) return false;
    if (!homes.length) return true;
    return candidates.some((it) => {
      const r = it.def.radius || 90;
      return homes.some((h) => Math.hypot(h.x - it.x, h.z - it.z) <= r);
    });
  }

  hasForestOrParkNearPolluter() {
    const buffers = this.placedItems.filter((it) => it.def.id === 'forest_cluster' || it.def.id === 'city_park');
    if (!buffers.length) return false;
    const polluters = [];
    for (const it of this.placedItems) {
      if (it.def.pollution && it.def.pollution > 0) polluters.push({ x: it.x, z: it.z });
    }
    for (const p of this.zoning.plots.values()) {
      if (p.state === 'built' && p.zone === 'I') polluters.push({ x: p.x, z: p.z });
    }
    if (!polluters.length) return true;
    return buffers.some((b) => polluters.some((src) => Math.hypot(src.x - b.x, src.z - b.z) <= 95));
  }

  initCitizenMail() {
    if (!Array.isArray(this.letters)) this.letters = [];
    if (this.letters.length === 0) {
      const bridgeBase = this.countRiverBridges();
      const pollBase = this.countPolluters();
      const nowIso = new Date().toISOString();
      this.letters = [
        {
          id: 'ltr_park_1',
          sender: 'Elena Alvarez',
          district: 'Maple Ave · East Valley',
          subject: 'Need a quiet green space nearby',
          body: 'Families on our block only see concrete. Place a City Park near homes so kids can play outdoors.',
          reply: 'Thank you, Mayor! The new park brought birds and neighbors out every evening.',
          kind: 'add_park',
          status: 'pending',
          read: false,
          happyReward: 3,
          trustReward: 8,
          trustPenalty: 8,
          createdAt: nowIso,
        },
        {
          id: 'ltr_school_1',
          sender: 'David Okafor',
          district: 'Riverbend District',
          subject: 'A neighborhood school for our kids',
          body: 'Parents are commuting across town for classes. Place a Primary School within reach of homes to raise literacy.',
          reply: 'Classes started today! Parents are thrilled to see literacy climbing.',
          kind: 'add_school',
          status: 'pending',
          read: false,
          happyReward: 4,
          trustReward: 10,
          trustPenalty: 10,
          createdAt: nowIso,
        },
        {
          id: 'ltr_poll_1',
          sender: 'Priya Nair',
          district: 'Foundry Row',
          subject: 'Clean up the air near our street',
          body: 'Exhaust from local industry lingers at dusk. Remove a polluter or plant a Forest Cluster within 95m of industry.',
          reply: 'What a relief—the air smells fresh again along Foundry Row!',
          kind: 'remove_pollution',
          status: 'pending',
          read: false,
          happyReward: 3,
          trustReward: 8,
          trustPenalty: 8,
          createdAt: nowIso,
          baselineCount: pollBase,
        },
        {
          id: 'ltr_bridge_1',
          sender: 'Tomoko Sato',
          district: 'Westbank Crossing',
          subject: 'Build another bridge over the river',
          body: 'Morning traffic bottlenecks on one crossing. A second road bridge across the river will help commuters.',
          reply: 'Traffic flows so much smoother now—great engineering!',
          kind: 'add_bridge',
          status: 'pending',
          read: false,
          happyReward: 3,
          trustReward: 8,
          trustPenalty: 7,
          createdAt: nowIso,
          baselineCount: bridgeBase,
        },
      ];
      this.persistMailState();
    }
    this.renderMailInbox();
  }

  maybeUnlockFollowupMail(metrics) {
    const pop = Number.isFinite(metrics?.pop) ? metrics.pop : 0;
    const hasId = (id) => this.letters.some((l) => l.id === id);
    const hasPendingKind = (kind) => this.letters.some((l) => l.kind === kind && l.status === 'pending');
    const nowIso = new Date().toISOString();
    let added = false;

    if (metrics && metrics.powerRatio < 1 && !hasPendingKind('add_power')) {
      this.letters.unshift({
        id: `ltr_power_${Date.now()}`,
        sender: 'Grid Watch Committee',
        district: 'Citywide Power Grid',
        subject: 'Rolling blackouts reported',
        body: 'Power demand has outgrown generation. Add a power plant or solar array to restore steady electricity.',
        reply: 'Lights are back on across every block! Thank you for acting fast.',
        kind: 'add_power',
        status: 'pending',
        read: false,
        happyReward: 3,
        trustReward: 10,
        trustPenalty: 12,
        createdAt: nowIso,
      });
      added = true;
    }
    if (metrics && metrics.waterRatio < 1 && !hasPendingKind('add_water')) {
      this.letters.unshift({
        id: `ltr_water_${Date.now()}`,
        sender: 'Waterfront Residents',
        district: 'Citywide Water Main',
        subject: 'Low water pressure in faucets',
        body: 'Homes and shops are running short of water. Build another Water Tower or pump to meet demand.',
        reply: 'Water pressure is completely restored—everyone is relieved!',
        kind: 'add_water',
        status: 'pending',
        read: false,
        happyReward: 3,
        trustReward: 10,
        trustPenalty: 12,
        createdAt: nowIso,
      });
      added = true;
    }
    if (pop >= 45 && !hasId('ltr_garden_2')) {
      this.letters.unshift({
        id: 'ltr_garden_2',
        sender: 'Marco Bellini',
        district: 'Central Plaza',
        subject: 'A small Garden by the shops',
        body: 'Shoppers would love a calm courtyard Garden with flowers and a fountain to relax during lunch.',
        reply: 'The fountain garden looks gorgeous—foot traffic doubled!',
        kind: 'add_garden',
        status: 'pending',
        read: false,
        happyReward: 2,
        trustReward: 7,
        trustPenalty: 6,
        createdAt: nowIso,
      });
      added = true;
    }
    if (pop >= 70 && !hasId('ltr_library_2')) {
      this.letters.unshift({
        id: 'ltr_library_2',
        sender: 'Hannah Lindqvist',
        district: 'Civic Square',
        subject: 'Open a Public Library',
        body: 'Readers and students keep asking for a quiet Public Library near homes to push literacy higher.',
        reply: 'Every study table is full! Thank you for investing in reading.',
        kind: 'add_library',
        status: 'pending',
        read: false,
        happyReward: 3,
        trustReward: 9,
        trustPenalty: 8,
        createdAt: nowIso,
      });
      added = true;
    }
    if (pop >= 110 && !hasId('ltr_stadium_2')) {
      this.letters.unshift({
        id: 'ltr_stadium_2',
        sender: 'Coach Ben Rivera',
        district: 'South Meadows',
        subject: 'Time for a Sports Stadium',
        body: 'Our city is big enough for weekend matches! A Sports Stadium will thrill fans and draw VIPs.',
        reply: 'Opening night packed every seat under the floodlights!',
        kind: 'add_stadium',
        status: 'pending',
        read: false,
        happyReward: 4,
        trustReward: 10,
        trustPenalty: 8,
        createdAt: nowIso,
      });
      added = true;
    }
    if (added) {
      this.audio.playChime(false);
      this.showToast('New citizen letter in Mail', 'ok', 2200);
      this.persistMailState();
      this.renderMailInbox();
    }
  }

  evaluateCitizenMail(metrics = null) {
    if (!this.letters || !this.letters.length) return;
    const m = metrics || this.zoning.getMetrics(this.taxRates, this.placedItems, this.cityState);
    const hasDef = (ids) => this.placedItems.some((it) => ids.includes(it.def.id));
    const homes = this.getResidentialPositions();
    const bridges = this.countRiverBridges();
    const polluters = this.countPolluters();
    let changed = false;

    for (const ltr of this.letters) {
      if (ltr.status !== 'pending') continue;
      let done = false;
      if (ltr.kind === 'add_park') done = this.hasDefNearHomes(['city_park'], homes);
      else if (ltr.kind === 'add_garden') done = hasDef(['garden']);
      else if (ltr.kind === 'add_forest') done = hasDef(['forest_cluster']);
      else if (ltr.kind === 'add_school') done = homes.length > 0 ? (m.eduReachPct > 0 && hasDef(['primary_school', 'college', 'university'])) : hasDef(['primary_school', 'college', 'university']);
      else if (ltr.kind === 'add_library') done = this.hasDefNearHomes(['library'], homes);
      else if (ltr.kind === 'add_stadium') done = hasDef(['sports_stadium']);
      else if (ltr.kind === 'add_bridge') done = bridges > (ltr.baselineCount ?? 1);
      else if (ltr.kind === 'add_power') done = m.powerRatio >= 1;
      else if (ltr.kind === 'add_water') done = m.waterRatio >= 1;
      else if (ltr.kind === 'remove_pollution') {
        done = polluters < (ltr.baselineCount ?? 1) || this.hasForestOrParkNearPolluter();
      }
      if (done) {
        ltr.status = 'resolved';
        ltr.read = true;
        ltr.resolvedAt = new Date().toISOString();
        const happyGain = Number(ltr.happyReward) || 2;
        const trustGain = Number(ltr.trustReward) || 8;
        this.cityState.mailHappinessBonus = Math.max(-15, Math.min(25, (this.cityState.mailHappinessBonus || 0) + happyGain));
        this.cityState.civicTrust = Math.max(0, Math.min(100, (this.cityState.civicTrust ?? SIM_CONFIG.DEFAULT_CIVIC_TRUST) + trustGain));
        this.xp += 18;
        this.audio.playChime(true);
        this.pushPulse(`Mail resolved: ${ltr.sender} (+${happyGain}% happy, +${trustGain} trust).`, 'good');
        this.showToast(`Resolved: ${ltr.subject} · +${trustGain} Trust`, 'ok', 2800);
        changed = true;
      }
    }

    this.maybeUnlockFollowupMail(m);

    if (changed) {
      this.persistMailState();
      this.renderMailInbox();
      this.updateHUD(true);
    }
  }

  dismissLetter(id) {
    const ltr = this.letters.find((l) => l.id === id);
    if (!ltr || ltr.status !== 'pending') return;
    ltr.status = 'dismissed';
    ltr.read = true;
    ltr.dismissedAt = new Date().toISOString();
    const trustLoss = Number(ltr.trustPenalty) || 8;
    this.cityState.civicTrust = Math.max(0, Math.min(100, (this.cityState.civicTrust ?? SIM_CONFIG.DEFAULT_CIVIC_TRUST) - trustLoss));
    this.cityState.mailHappinessBonus = Math.max(-15, Math.min(25, (this.cityState.mailHappinessBonus || 0) - 1));
    this.audio.playBlocked();
    this.pushPulse(`Dismissed request from ${ltr.sender} (-${trustLoss} civic trust).`, 'bad');
    this.showToast(`Dismissed · -${trustLoss} Civic Trust`, 'warn', 2400);
    this.persistMailState();
    this.renderMailInbox();
    this.updateHUD(true);
  }

  markAllMailRead() {
    let changed = false;
    for (const ltr of this.letters) {
      if (!ltr.read) { ltr.read = true; changed = true; }
    }
    if (changed) this.persistMailState();
    this.renderMailInbox();
  }

  renderMailInbox() {
    const unread = this.letters.filter((l) => !l.read).length;
    const pending = this.letters.filter((l) => l.status === 'pending').length;
    const trust = Math.max(0, Math.min(100, Math.round(this.cityState.civicTrust ?? SIM_CONFIG.DEFAULT_CIVIC_TRUST)));
    const trustCol = trust >= 70 ? '#9ec7a7' : trust >= 45 ? '#dfb074' : '#cc7e7b';

    const badge = document.getElementById('mail-unread-badge');
    if (badge) {
      badge.textContent = String(unread);
      badge.classList.toggle('show', unread > 0);
    }
    const dot = document.getElementById('more-unread-dot');
    if (dot) dot.classList.toggle('show', unread > 0);

    this.setText('mail-head-meta', pending > 0 ? `${pending} pending` : 'Inbox clear');
    this.setText('mail-trust-val', `${trust}%`);
    this.setStyle('mail-trust-val', 'color', trustCol);
    this.setStyle('mail-trust-fill', 'width', `${trust}%`);
    this.setStyle('mail-trust-fill', 'background', trustCol);

    const host = document.getElementById('mail-list');
    if (!host) return;
    if (!this.letters.length) {
      host.innerHTML = '<div class="mail-empty">No letters yet. Citizens will write as your city grows.</div>';
      return;
    }

    host.innerHTML = this.letters.map((ltr) => {
      const resolved = ltr.status === 'resolved';
      const dismissed = ltr.status === 'dismissed';
      const cls = `mail-card${resolved ? ' resolved' : ''}${dismissed ? ' dismissed' : ''}${!ltr.read ? ' unread' : ''}`;
      const statusLbl = resolved ? 'Resolved' : dismissed ? 'Dismissed' : 'Pending';
      const trustGain = Number(ltr.trustReward) || 8;
      const trustLoss = Number(ltr.trustPenalty) || 8;
      const footLeft = resolved ? 'Completed' : dismissed ? 'Closed' : 'Impact';
      const footRight = dismissed
        ? `<span class="mail-reward neg">-${trustLoss} Trust</span>`
        : `<span class="mail-reward">+${Number(ltr.happyReward) || 2}% · +${trustGain}T</span>`;
      const actions = !resolved && !dismissed
        ? `<div class="mail-actions"><button class="mail-dismiss-btn" type="button" data-dismiss-id="${this.escapeHtml(ltr.id)}">Dismiss</button></div>`
        : '';
      const replyBlock = resolved
        ? `<div class="mail-reply">“${this.escapeHtml(ltr.reply)}”</div>`
        : dismissed
          ? '<div class="mail-reply">Request dismissed. Citizens noted this decision.</div>'
          : '';
      return `<article class="${cls}">
        <div class="mail-card-top">
          <span class="mail-sender">${this.escapeHtml(ltr.sender)}</span>
          <span class="mail-status">${statusLbl}</span>
        </div>
        <div class="mail-district">${this.escapeHtml(ltr.district)}</div>
        <div class="mail-subject">${this.escapeHtml(ltr.subject)}</div>
        <div class="mail-body">${this.escapeHtml(ltr.body)}</div>
        <div class="mail-foot">
          <span>${footLeft}</span>
          ${footRight}
        </div>
        ${actions}
        ${replyBlock}
      </article>`;
    }).join('');
  }

  persistPrefs() {
    saveCityPreferences({
      audioEnabled: Boolean(this.audio && this.audio.enabled),
      audioVolume: this.audio ? this.audio.volume : 0.8,
      gfxPreset: this.gfxPreset,
      dayMode: this.dayMode,
    });
  }

  syncPrefIcons() {
    const dayBtn = document.getElementById('btn-day-toggle');
    const sunIcon = document.getElementById('icon-day-sun');
    const moonIcon = document.getElementById('icon-day-moon');
    if (dayBtn && sunIcon && moonIcon) {
      dayBtn.classList.toggle('dusk', this.dayMode === 'dusk');
      dayBtn.classList.toggle('active', this.dayMode === 'cycle');
      sunIcon.style.display = this.dayMode === 'dusk' ? 'none' : 'block';
      moonIcon.style.display = this.dayMode === 'dusk' ? 'block' : 'none';
      const lbl = this.dayMode === 'dusk' ? 'Lighting · Dusk' : this.dayMode === 'cycle' ? 'Lighting · Cycle' : 'Lighting · Day';
      this.setText('day-mode-label', lbl);
    }
    const audioBtn = document.getElementById('btn-audio-toggle');
    const audioOn = document.getElementById('icon-audio-on');
    const audioOff = document.getElementById('icon-audio-off');
    if (audioBtn && audioOn && audioOff) {
      const enabled = Boolean(this.audio && this.audio.enabled);
      audioBtn.classList.toggle('active', enabled);
      audioBtn.classList.toggle('muted', !enabled);
      audioOn.style.display = enabled ? 'block' : 'none';
      audioOff.style.display = enabled ? 'none' : 'block';
    }
    const volSlider = document.getElementById('audio-volume');
    if (volSlider && this.audio) {
      const pct = Math.round(this.audio.volume * 100);
      volSlider.value = String(pct);
      this.setText('audio-vol-val', `${pct}%`);
    }
  }

  serializeCity() {
    const roads = [];
    for (const seg of this.graph.segments.values()) {
      const a = this.graph.nodes.get(seg.startNodeId);
      const b = this.graph.nodes.get(seg.endNodeId);
      if (!a || !b) continue;
      roads.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, typeId: seg.typeId });
    }
    const items = this.placedItems.map((it) => ({
      defId: it.def.id,
      x: it.x,
      z: it.z,
      yaw: it.yaw,
    }));
    const safeTrust = Number.isFinite(this.cityState?.civicTrust)
      ? Math.max(0, Math.min(100, Math.round(this.cityState.civicTrust)))
      : SIM_CONFIG.DEFAULT_CIVIC_TRUST;
    const safeBonus = Number.isFinite(this.cityState?.mailHappinessBonus)
      ? Math.max(-15, Math.min(25, this.cityState.mailHappinessBonus))
      : 0;
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      version: 1,
      savedAt: new Date().toISOString(),
      budget: Number.isFinite(this.budget) ? Math.max(0, Math.round(this.budget)) : CONFIG.STARTING_BUDGET,
      xp: Number.isFinite(this.xp) ? Math.max(0, Math.round(this.xp)) : 0,
      unlockedLevel: Number.isFinite(this.unlockedLevel) ? Math.max(1, Math.min(4, Math.round(this.unlockedLevel))) : 1,
      literacy: Number.isFinite(this._lastLiteracy) ? Math.max(0, Math.min(100, Math.round(this._lastLiteracy))) : LITERACY_CONFIG.BASELINE,
      civicTrust: safeTrust,
      taxRates: { ...this.taxRates },
      preferences: {
        audioEnabled: Boolean(this.audio && this.audio.enabled),
        audioVolume: this.audio ? this.audio.volume : 0.8,
        gfxPreset: this.gfxPreset,
        dayMode: this.dayMode,
      },
      mail: {
        letters: Array.isArray(this.letters) ? this.letters.slice(0, 24) : [],
        bonusHappiness: safeBonus,
        civicTrust: safeTrust,
      },
      roads,
      items,
    };
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    cancelAnimationFrame(this.frameId);
    if (this._pendingMoveRaf) cancelAnimationFrame(this._pendingMoveRaf);
    this._pendingMoveRaf = 0;
    clearTimeout(this.frameId);
    clearTimeout(this.toastTimer);
    clearTimeout(this._autosaveTimer);
    if (this._onUnlockAudio) window.removeEventListener('pointerdown', this._onUnlockAudio);
    if (this._onWindowResize) window.removeEventListener('resize', this._onWindowResize);
    if (this._onWindowKeyDown) window.removeEventListener('keydown', this._onWindowKeyDown);
    if (this._onVisibilityChange) document.removeEventListener('visibilitychange', this._onVisibilityChange);
    if (this.crumbleAnims) {
      for (const c of this.crumbleAnims) {
        if (this.vfxLayer) this.vfxLayer.remove(c.mesh);
        if (this.buildings) this.buildings.disposeStructureMesh(c.mesh);
      }
      this.crumbleAnims.length = 0;
    }
    if (this.particles) {
      for (const p of this.particles) {
        if (this.vfxLayer) this.vfxLayer.remove(p.obj);
        if (!p.isDebris && p.obj.material) p.obj.material.dispose();
      }
      this.particles.length = 0;
    }
    if (this._debrisGeo) this._debrisGeo.dispose();
    if (this._debrisMat) this._debrisMat.dispose();
    if (this.roadBuilder && this.roadBuilder.disposeProps) this.roadBuilder.disposeProps();
    if (this._envDay) { this._envDay.dispose(); this._envDay = null; }
    if (this._envDusk) { this._envDusk.dispose(); this._envDusk = null; }
    if (this.controls) this.controls.dispose();
    if (this.audio && this.audio.ctx) {
      this.audio.ctx.close().catch(() => {});
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement?.remove();
    }
  }
}
