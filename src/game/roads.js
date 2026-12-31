import * as THREE from "three";
import { CONFIG, IS_SOFTWARE_GL, ROAD_TYPE_MAP, _mat4, _quat, _v3a, _v3b, _yAxis } from "./config";
import { getTerrainHeight, isPointOverWater } from "./terrain";

export class RoadGraph {
  constructor() {
    this.nodes = new Map();
    this.segments = new Map();
    this.nextNodeId = 1;
    this.nextSegId = 1;
  }

  snapToGrid(x, z, grid = CONFIG.ROAD_GRID_SIZE) {
    if (!grid || grid <= 0) return { x, z };
    return {
      x: Math.round(x / grid) * grid,
      z: Math.round(z / grid) * grid,
    };
  }

  findSnapNode(x, z, radius = CONFIG.SNAP_RADIUS) {
    let best = null, bestD = radius;
    for (const n of this.nodes.values()) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  // Unified snap target: existing node > mid-segment T-junction > clean grid coordinate.
  findSnapTarget(x, z, radius = CONFIG.SNAP_RADIUS) {
    const node = this.findSnapNode(x, z, radius);
    if (node) {
      return { kind: 'node', id: node.id, node, x: node.x, z: node.z, dist: Math.hypot(node.x - x, node.z - z) };
    }

    const segRadius = radius * 0.85;
    let bestSeg = null;
    let bestD = segRadius;
    let bestX = x, bestZ = z, bestT = 0;
    const minSplit = CONFIG.ROAD_SPLIT_MIN_DIST || 5.5;

    for (const s of this.segments.values()) {
      const a = this.nodes.get(s.startNodeId);
      const b = this.nodes.get(s.endNodeId);
      if (!a || !b) continue;
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz;
      if (lenSq < 1) continue;
      const len = Math.sqrt(lenSq);
      const tRaw = ((x - a.x) * abx + (z - a.z) * abz) / lenSq;
      const t = Math.max(0, Math.min(1, tRaw));
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d >= bestD) continue;

      // Clamp near segment ends directly onto the endpoint node to avoid orphan slivers
      if (t * len < minSplit) {
        return { kind: 'node', id: a.id, node: a, x: a.x, z: a.z, dist: Math.hypot(a.x - x, a.z - z) };
      }
      if ((1 - t) * len < minSplit) {
        return { kind: 'node', id: b.id, node: b, x: b.x, z: b.z, dist: Math.hypot(b.x - x, b.z - z) };
      }

      bestD = d;
      bestSeg = s;
      bestX = px;
      bestZ = pz;
      bestT = t;
    }

    if (bestSeg) {
      return { kind: 'segment', id: `seg:${bestSeg.id}`, seg: bestSeg, x: bestX, z: bestZ, t: bestT, dist: bestD };
    }

    const g = this.snapToGrid(x, z);
    return { kind: 'grid', id: null, node: null, x: g.x, z: g.z, dist: 0 };
  }

  getOrCreateNode(x, z, snapRadius = CONFIG.SNAP_RADIUS) {
    const s = this.findSnapNode(x, z, snapRadius);
    if (s) return s;
    const id = this.nextNodeId++;
    const node = { id, x, z, connectedSegmentIds: [] };
    this.nodes.set(id, node);
    return node;
  }

  _computeCrossesRiver(ax, az, bx, bz, length) {
    const steps = Math.max(4, Math.ceil(length / 8));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (isPointOverWater(ax + (bx - ax) * t, az + (bz - az) * t)) return true;
    }
    return false;
  }

  _createSegmentRecord(a, b, typeId) {
    if (a.id === b.id) return null;
    for (const s of this.segments.values()) {
      if ((s.startNodeId === a.id && s.endNodeId === b.id) || (s.startNodeId === b.id && s.endNodeId === a.id)) return null;
    }
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 0.5) return null;
    const type = ROAD_TYPE_MAP.get(typeId);
    const seg = {
      id: this.nextSegId++, startNodeId: a.id, endNodeId: b.id, typeId,
      length, cost: Math.round(length * type.costPerMeter),
      crossesRiver: this._computeCrossesRiver(a.x, a.z, b.x, b.z, length),
      meshGroup: null, hitProxy: null,
    };
    this.segments.set(seg.id, seg);
    a.connectedSegmentIds.push(seg.id);
    b.connectedSegmentIds.push(seg.id);
    return seg;
  }

  addSegment(ax, az, bx, bz, typeId, snapRadius = CONFIG.SNAP_RADIUS) {
    const a = this.getOrCreateNode(ax, az, snapRadius);
    const b = this.getOrCreateNode(bx, bz, snapRadius);
    return this._createSegmentRecord(a, b, typeId);
  }

  // Splits an existing segment at (x, z), returning removed & created records sharing the junction node.
  splitSegmentAt(segId, x, z) {
    const seg = this.segments.get(segId);
    if (!seg) return null;
    const a = this.nodes.get(seg.startNodeId);
    const b = this.nodes.get(seg.endNodeId);
    if (!a || !b) return null;

    const minSplit = CONFIG.ROAD_SPLIT_MIN_DIST || 5.5;
    if (Math.hypot(x - a.x, z - a.z) < minSplit) return { node: a, removedSeg: null, createdSegs: [] };
    if (Math.hypot(x - b.x, z - b.z) < minSplit) return { node: b, removedSeg: null, createdSegs: [] };

    const typeId = seg.typeId;
    const removedSeg = this.removeSegment(segId);
    const mid = { id: this.nextNodeId++, x, z, connectedSegmentIds: [] };
    this.nodes.set(mid.id, mid);
    const s1 = this._createSegmentRecord(a, mid, typeId);
    const s2 = this._createSegmentRecord(mid, b, typeId);
    return { node: mid, removedSeg, createdSegs: [s1, s2].filter(Boolean) };
  }

  // Exact 2D segment-segment intersection helper for clean X-junction splitting.
  _segmentIntersection(ax, az, bx, bz, cx, cz, dx, dz) {
    const rX = bx - ax, rZ = bz - az;
    const sX = dx - cx, sZ = dz - cz;
    const denom = rX * sZ - rZ * sX;
    if (Math.abs(denom) < 1e-5) return null; // parallel or collinear
    const qpx = cx - ax, qpz = cz - az;
    const t = (qpx * sZ - qpz * sX) / denom;
    const u = (qpx * rZ - qpz * rX) / denom;
    if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) {
      return { t, u, x: ax + rX * t, z: az + rZ * t };
    }
    return null;
  }

  // Topology-aware road placement: snaps to nodes/segments, splits T- and X-intersections cleanly,
  // and prevents duplicate/overlapping sub-segments or orphan micro-gaps.
  addSegmentWithTopology(ax, az, bx, bz, typeId, snapRadius = CONFIG.SNAP_RADIUS) {
    const initialSegIds = new Set(this.segments.keys());
    const added = [];
    const removed = [];
    const minSplit = CONFIG.ROAD_SPLIT_MIN_DIST || 5.5;

    const startSnap = this.findSnapTarget(ax, az, snapRadius);
    const endSnap = this.findSnapTarget(bx, bz, snapRadius);
    if (startSnap.kind === 'node' && endSnap.kind === 'node') {
      if (startSnap.node.id === endSnap.node.id) {
        return { added, removed, primary: null, duplicate: false };
      }
      for (const s of this.segments.values()) {
        if ((s.startNodeId === startSnap.node.id && s.endNodeId === endSnap.node.id) ||
            (s.startNodeId === endSnap.node.id && s.endNodeId === startSnap.node.id)) {
          return { added, removed, primary: null, duplicate: true };
        }
      }
    }
    if (Math.hypot(endSnap.x - startSnap.x, endSnap.z - startSnap.z) < 0.5) {
      return { added, removed, primary: null, duplicate: false };
    }

    const resolveEndpoint = (snap) => {
      if (snap.kind === 'node') return snap.node;
      if (snap.kind === 'segment' && this.segments.has(snap.seg.id)) {
        const split = this.splitSegmentAt(snap.seg.id, snap.x, snap.z);
        if (split) {
          if (split.removedSeg && initialSegIds.has(split.removedSeg.id)) removed.push(split.removedSeg);
          for (const cs of split.createdSegs) added.push(cs);
          return split.node;
        }
      }
      const g = this.snapToGrid(snap.x, snap.z);
      return this.getOrCreateNode(g.x, g.z, Math.min(snapRadius, 2.5));
    };

    const startNode = resolveEndpoint(startSnap);
    const endNode = resolveEndpoint(endSnap);
    if (startNode.id === endNode.id) {
      return { added: added.filter((s) => this.segments.has(s.id)), removed, primary: null, duplicate: false };
    }

    // Check exact duplicate segment after resolving split nodes
    for (const s of this.segments.values()) {
      if ((s.startNodeId === startNode.id && s.endNodeId === endNode.id) ||
          (s.startNodeId === endNode.id && s.endNodeId === startNode.id)) {
        return { added: added.filter((x) => this.segments.has(x.id)), removed, primary: null, duplicate: true };
      }
    }

    // Detect clean X-intersections along existing segments (skip segments already touching start/end nodes)
    const crossings = [];
    for (const s of this.segments.values()) {
      if (s.startNodeId === startNode.id || s.endNodeId === startNode.id ||
          s.startNodeId === endNode.id || s.endNodeId === endNode.id) continue;
      const ca = this.nodes.get(s.startNodeId);
      const cb = this.nodes.get(s.endNodeId);
      if (!ca || !cb) continue;
      const hit = this._segmentIntersection(startNode.x, startNode.z, endNode.x, endNode.z, ca.x, ca.z, cb.x, cb.z);
      if (!hit) continue;
      if (Math.hypot(hit.x - startNode.x, hit.z - startNode.z) < minSplit ||
          Math.hypot(hit.x - endNode.x, hit.z - endNode.z) < minSplit) continue;
      crossings.push({ segId: s.id, t: hit.t, x: hit.x, z: hit.z });
    }
    crossings.sort((u, v) => u.t - v.t);

    const chainNodes = [startNode];
    for (const cr of crossings) {
      if (!this.segments.has(cr.segId)) continue;
      const split = this.splitSegmentAt(cr.segId, cr.x, cr.z);
      if (!split || !split.node) continue;
      if (split.removedSeg && initialSegIds.has(split.removedSeg.id)) removed.push(split.removedSeg);
      for (const cs of split.createdSegs) added.push(cs);
      const prev = chainNodes[chainNodes.length - 1];
      if (prev.id !== split.node.id && Math.hypot(split.node.x - prev.x, split.node.z - prev.z) >= 1.5) {
        chainNodes.push(split.node);
      }
    }
    if (chainNodes[chainNodes.length - 1].id !== endNode.id) {
      chainNodes.push(endNode);
    }

    let primary = null;
    for (let i = 0; i < chainNodes.length - 1; i++) {
      const seg = this._createSegmentRecord(chainNodes[i], chainNodes[i + 1], typeId);
      if (seg) {
        added.push(seg);
        if (!primary) primary = seg;
      }
    }

    const liveAdded = added.filter((s) => this.segments.has(s.id));
    return { added: liveAdded, removed, primary, duplicate: !primary && removed.length === 0 };
  }

  removeSegment(id) {
    const seg = this.segments.get(id);
    if (!seg) return null;
    for (const nid of [seg.startNodeId, seg.endNodeId]) {
      const n = this.nodes.get(nid);
      if (n) {
        n.connectedSegmentIds = n.connectedSegmentIds.filter((x) => x !== id);
        if (n.connectedSegmentIds.length === 0) this.nodes.delete(nid);
      }
    }
    this.segments.delete(id);
    return seg;
  }

  getSegmentElevation(seg, t) {
    const type = ROAD_TYPE_MAP.get(seg.typeId);
    const a = this.nodes.get(seg.startNodeId);
    const b = this.nodes.get(seg.endNodeId);
    if (!a || !b) return type.deckHeight;
    const ya = Math.max(CONFIG.WATER_Y + 0.8, getTerrainHeight(a.x, a.z));
    const yb = Math.max(CONFIG.WATER_Y + 0.8, getTerrainHeight(b.x, b.z));
    let baseY = ya + (yb - ya) * t + type.deckHeight;
    if (seg.crossesRiver) {
      baseY = Math.max(baseY, Math.max(ya, yb) + type.deckHeight) + Math.sin(t * Math.PI) * type.bridgeHeight;
    }
    return baseY;
  }

  getTotalLength() {
    let s = 0; for (const seg of this.segments.values()) s += seg.length; return s;
  }

  getMonthlyUpkeep() {
    let u = 0;
    for (const seg of this.segments.values()) {
      u += (seg.length / 100) * ROAD_TYPE_MAP.get(seg.typeId).upkeepPer100m;
    }
    return u;
  }
}

export class RoadMeshBuilder {
  constructor(scene, graph, textures) {
    this.scene = scene;
    this.graph = graph;
    this.textures = textures;
    this.roadLayer = new THREE.Group();
    this.nodeLayer = new THREE.Group();
    this.propLayer = new THREE.Group();
    this.scene.add(this.roadLayer, this.nodeLayer, this.propLayer);
    this.hitProxies = [];
    this.signalMeshes = [];
    this.duskFactor = 0;

    const concTex = this.textures.getConcreteTextures();
    this.curbMat = new THREE.MeshStandardMaterial({
      color: 0xadb3b8, map: concTex.map, roughnessMap: concTex.roughnessMap, bumpMap: concTex.bumpMap,
      bumpScale: 0.06, roughness: 1.0, metalness: 0.05,
    });
    this.barrierMat = new THREE.MeshStandardMaterial({
      color: 0xb7bdc2, map: concTex.map, roughnessMap: concTex.roughnessMap, bumpMap: concTex.bumpMap,
      bumpScale: 0.05, roughness: 1.0, metalness: 0.08,
    });
    this.medianGrassMat = new THREE.MeshStandardMaterial({ color: 0x5c7c40, roughness: 0.94 });
    this.poleMat = new THREE.MeshStandardMaterial({ color: 0x404952, roughness: 0.36, metalness: 0.82 });
    this.lampGlowMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffc864, emissiveIntensity: 0.62, roughness: 0.2 });
    this.lampPoolMat = new THREE.MeshBasicMaterial({
      map: this.textures.getLampPoolTexture(),
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.lampPoolGeo = new THREE.PlaneGeometry(11.5, 11.5);
    this.lampPoolGeo.rotateX(-Math.PI / 2);
    this.treeAoGeo = new THREE.PlaneGeometry(1, 1);
    this.treeAoGeo.rotateX(-Math.PI / 2);
    this.treeAoMat = new THREE.MeshBasicMaterial({
      map: this.textures.getContactShadowTexture(),
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.roadAoMat = new THREE.MeshBasicMaterial({
      color: 0x0b0d0f,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    this.pierMat = new THREE.MeshStandardMaterial({
      color: 0x9aa0a6, map: concTex.map, roughnessMap: concTex.roughnessMap, bumpMap: concTex.bumpMap,
      bumpScale: 0.08, roughness: 1.0,
    });
    this.shrubMat = new THREE.MeshStandardMaterial({ color: 0x467335, roughness: 0.88, flatShading: true });
    this.trunkMat = new THREE.MeshStandardMaterial({ color: 0x61472f, roughness: 0.95 });
    this.hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.xwalkMat = new THREE.MeshStandardMaterial({ map: this.textures.getCrosswalkTexture(), emissive: 0xdce6f2, emissiveIntensity: 0.06, transparent: true, roughness: 0.78, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });

    this.poleGeo = new THREE.CylinderGeometry(0.08, 0.13, 6.2, 6); this.poleGeo.translate(0, 3.1, 0);
    this.armGeo = new THREE.BoxGeometry(1.7, 0.09, 0.09);
    this.headGeo = new THREE.BoxGeometry(0.55, 0.14, 0.28);
    this.lensGeo = new THREE.BoxGeometry(0.45, 0.05, 0.22);
    this.medTrunk = new THREE.CylinderGeometry(0.14, 0.2, 2.1, 6); this.medTrunk.translate(0, 1.05, 0);
    this.medCrown = new THREE.DodecahedronGeometry(1.32, 0); this.medCrown.translate(0, 2.85, 0);

    this.railBallastMat = new THREE.MeshStandardMaterial({ color: 0x5c5b59, roughness: 0.96, metalness: 0.04 });
    this.railSleeperMat = new THREE.MeshStandardMaterial({ color: 0x543c2a, roughness: 0.92 });
    this.railSteelMat = new THREE.MeshStandardMaterial({ color: 0xbfc7d0, roughness: 0.30, metalness: 0.85 });
    this.sleeperGeo = new THREE.BoxGeometry(3.2, 0.16, 0.42);

    // Per-road-class instanced micro-props (zero real PointLights)
    this.streetPoleGeo = new THREE.CylinderGeometry(0.06, 0.1, 4.1, 6); this.streetPoleGeo.translate(0, 2.05, 0);
    this.streetGlobeGeo = new THREE.SphereGeometry(0.24, 7, 5);
    this.streetLampPoolGeo = new THREE.PlaneGeometry(7.8, 7.8); this.streetLampPoolGeo.rotateX(-Math.PI / 2);
    this.streetLampGlowMat = new THREE.MeshStandardMaterial({ color: 0xffe8b0, emissive: 0xffb347, emissiveIntensity: 0.55, roughness: 0.25 });
    this.streetLampPoolMat = new THREE.MeshBasicMaterial({
      map: this.textures.getPorchGlowTexture(), transparent: true, opacity: 0.0,
      depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });

    this.parkedCarBodyGeo = new THREE.BoxGeometry(1.65, 0.56, 3.5);
    this.parkedCarCabGeo = new THREE.BoxGeometry(1.42, 0.48, 1.85);
    this.parkedCarMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.36, metalness: 0.42 });
    this.parkedCarGlassMat = new THREE.MeshStandardMaterial({ color: 0x2d4a66, roughness: 0.14, metalness: 0.82 });

    this.planterBoxGeo = new THREE.BoxGeometry(0.92, 0.42, 0.92);
    this.planterShrubGeo = new THREE.DodecahedronGeometry(0.46, 0);
    this.mailboxGeo = new THREE.BoxGeometry(0.4, 0.95, 0.38);
    this.mailboxMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.48, metalness: 0.35 });
    this.planterMat = new THREE.MeshStandardMaterial({ color: 0xa6896d, roughness: 0.88 });

    this.medShrubGeo = new THREE.DodecahedronGeometry(0.68, 0);
    this.medShrubMat = new THREE.MeshStandardMaterial({ color: 0x3b6e35, roughness: 0.9, flatShading: true });

    this.shelterPostGeo = new THREE.BoxGeometry(0.12, 2.35, 0.12);
    this.shelterBackGeo = new THREE.BoxGeometry(0.1, 2.0, 3.4);
    this.shelterRoofGeo = new THREE.BoxGeometry(1.55, 0.16, 3.8);
    this.shelterBenchGeo = new THREE.BoxGeometry(0.48, 0.36, 2.6);
    this.shelterGlassMat = new THREE.MeshStandardMaterial({ color: 0x89b4cf, roughness: 0.16, metalness: 0.55, transparent: true, opacity: 0.68 });
    this.shelterRoofMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.45, metalness: 0.3 });

    this.reflectorGeo = new THREE.BoxGeometry(0.18, 0.08, 0.46);
    this.reflectorMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.12, roughness: 0.28 });
    this.gantryPostGeo = new THREE.CylinderGeometry(0.18, 0.22, 6.8, 6); this.gantryPostGeo.translate(0, 3.4, 0);
    this.gantryBeamGeo = new THREE.BoxGeometry(1.0, 0.42, 0.42);
    this.gantrySignGeo = new THREE.BoxGeometry(5.6, 1.35, 0.2);
    this.gantrySignMat = new THREE.MeshStandardMaterial({ color: 0x15803d, emissive: 0x14532d, emissiveIntensity: 0.08, roughness: 0.4 });
    this.hwyLampGlowMat = new THREE.MeshStandardMaterial({ color: 0xe6f2ff, emissive: 0xbae6fd, emissiveIntensity: 0.48, roughness: 0.2 });
    this.hwyLampPoolMat = new THREE.MeshBasicMaterial({
      map: this.textures.getLampPoolTexture(), color: 0xdbeafe, transparent: true, opacity: 0.08,
      depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });

    this.bridgeBeaconGeo = new THREE.SphereGeometry(0.28, 7, 5);
    this.bridgeBeaconMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.25, roughness: 0.22 });
    this.bridgeBeaconPoolGeo = new THREE.PlaneGeometry(6.4, 6.4); this.bridgeBeaconPoolGeo.rotateX(-Math.PI / 2);
    this.bridgeBeaconPoolMat = new THREE.MeshBasicMaterial({
      map: this.textures.getPorchGlowTexture(), color: 0xfcd34d, transparent: true, opacity: 0.0,
      depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });

    this.railPoleGeo = new THREE.CylinderGeometry(0.08, 0.12, 5.4, 5); this.railPoleGeo.translate(0, 2.7, 0);
    this.railArmGeo = new THREE.BoxGeometry(1.5, 0.12, 0.12);
    this.railSignalGeo = new THREE.BoxGeometry(0.32, 0.72, 0.28);
    this.railSignalMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 0.25, roughness: 0.24 });

    // Track shared road geometries & materials so segment/intersection disposal never frees shared assets
    this._sharedGeos = new Set([
      this.lampPoolGeo, this.treeAoGeo, this.poleGeo, this.armGeo, this.headGeo, this.lensGeo, this.medTrunk, this.medCrown, this.sleeperGeo,
      this.streetPoleGeo, this.streetGlobeGeo, this.streetLampPoolGeo, this.parkedCarBodyGeo, this.parkedCarCabGeo,
      this.planterBoxGeo, this.planterShrubGeo, this.mailboxGeo, this.medShrubGeo,
      this.shelterPostGeo, this.shelterBackGeo, this.shelterRoofGeo, this.shelterBenchGeo,
      this.reflectorGeo, this.gantryPostGeo, this.gantryBeamGeo, this.gantrySignGeo,
      this.bridgeBeaconGeo, this.bridgeBeaconPoolGeo, this.railPoleGeo, this.railArmGeo, this.railSignalGeo,
    ]);
    this._sharedMats = new Set([
      this.curbMat, this.barrierMat, this.medianGrassMat, this.poleMat, this.lampGlowMat,
      this.lampPoolMat, this.treeAoMat, this.roadAoMat, this.pierMat, this.shrubMat, this.trunkMat, this.hitMat, this.xwalkMat,
      this.railBallastMat, this.railSleeperMat, this.railSteelMat,
      this.streetLampGlowMat, this.streetLampPoolMat, this.parkedCarMat, this.parkedCarGlassMat,
      this.mailboxMat, this.planterMat, this.medShrubMat, this.shelterGlassMat, this.shelterRoofMat,
      this.reflectorMat, this.gantrySignMat, this.hwyLampGlowMat, this.hwyLampPoolMat,
      this.bridgeBeaconMat, this.bridgeBeaconPoolMat, this.railSignalMat,
    ]);
  }

  disposeGroup(group) {
    if (!group) return;
    const freedGeos = new Set();
    const freedMats = new Set();
    group.traverse((obj) => {
      if (obj.geometry && !this._sharedGeos.has(obj.geometry) && !freedGeos.has(obj.geometry)) {
        obj.geometry.dispose();
        freedGeos.add(obj.geometry);
      }
      if (!obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || this._sharedMats.has(m) || freedMats.has(m)) continue;
        m.dispose();
        freedMats.add(m);
      }
    });
  }

  setDusk(k) {
    this.duskFactor = k;
    this.lampGlowMat.emissiveIntensity = 0.62 + k * 2.55;
    this.lampPoolMat.opacity = 0.14 + k * 0.38;
    this.xwalkMat.emissiveIntensity = 0.06 + k * 0.36;
    this.streetLampGlowMat.emissiveIntensity = 0.55 + k * 2.4;
    this.streetLampPoolMat.opacity = k * 0.42;
    this.hwyLampGlowMat.emissiveIntensity = 0.48 + k * 2.8;
    this.hwyLampPoolMat.opacity = 0.08 + k * 0.38;
    this.reflectorMat.emissiveIntensity = 0.12 + k * 2.2;
    this.gantrySignMat.emissiveIntensity = 0.08 + k * 0.55;
    this.bridgeBeaconMat.emissiveIntensity = 0.25 + k * 2.35;
    this.bridgeBeaconPoolMat.opacity = k * 0.44;
    this.railSignalMat.emissiveIntensity = 0.25 + k * 2.1;
  }

  createLamp(armDirX) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(this.poleGeo, this.poleMat); pole.castShadow = !IS_SOFTWARE_GL; g.add(pole);
    const arm = new THREE.Mesh(this.armGeo, this.poleMat); arm.position.set(armDirX * 0.78, 6.1, 0); g.add(arm);
    const head = new THREE.Mesh(this.headGeo, this.poleMat); head.position.set(armDirX * 1.48, 6.08, 0); g.add(head);
    const lens = new THREE.Mesh(this.lensGeo, this.lampGlowMat); lens.position.set(armDirX * 1.48, 6.0, 0); g.add(lens);
    const pool = new THREE.Mesh(this.lampPoolGeo, this.lampPoolMat); pool.position.set(armDirX * 1.48, 0.08, 0); g.add(pool);
    return g;
  }

  createTrafficLight(phaseOffset = 0) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 5.2, 6), this.poleMat);
    pole.position.y = 2.6; pole.castShadow = !IS_SOFTWARE_GL; g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.11, 0.11), this.poleMat);
    arm.position.set(1.25, 5.1, 0); g.add(arm);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.15, 0.34), new THREE.MeshStandardMaterial({ color: 0x1f2429, roughness: 0.5 }));
    box.position.set(2.2, 4.75, 0); g.add(box);
    const red = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.2, roughness: 0.2 }));
    const amb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0x000000, emissiveIntensity: 0.0, roughness: 0.2 }));
    const grn = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.2, roughness: 0.2 }));
    red.position.set(2.2, 5.08, 0.16); amb.position.set(2.2, 4.75, 0.16); grn.position.set(2.2, 4.42, 0.16);
    g.add(red, amb, grn);
    this.signalMeshes.push({ red, amb, grn, phase: phaseOffset });
    return g;
  }

  buildSegmentMesh(seg) {
    const type = ROAD_TYPE_MAP.get(seg.typeId);
    const start = this.graph.nodes.get(seg.startNodeId);
    const end = this.graph.nodes.get(seg.endNodeId);
    const group = new THREE.Group();
    const len = seg.length;
    const steps = Math.max(seg.crossesRiver ? 14 : 6, Math.ceil(len / 8));
    const hw = type.roadWidth / 2;
    const dx = (end.x - start.x) / len, dz = (end.z - start.z) / len;
    const rx = -dz, rz = dx;
    const yaw = Math.atan2(dx, dz);

    if (type.id === 'train_track') {
      // Gravel ballast bed following terrain/bridge curve
      const bp = [], bi = [];
      const bHw = hw * 0.86;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const cx = start.x + (end.x - start.x) * t;
        const cz = start.z + (end.z - start.z) * t;
        const cy = this.graph.getSegmentElevation(seg, t);
        bp.push(cx - rx * bHw, cy, cz - rz * bHw, cx + rx * bHw, cy, cz + rz * bHw);
      }
      for (let i = 0; i < steps; i++) {
        const a = i * 2;
        bi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const bGeo = new THREE.BufferGeometry();
      bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
      bGeo.setIndex(bi);
      bGeo.computeVertexNormals();
      const ballast = new THREE.Mesh(bGeo, this.railBallastMat);
      ballast.receiveShadow = true;
      group.add(ballast);

      // Solid ballast skirt into ground / bridge deck
      const skirtD = seg.crossesRiver ? 0.65 : 1.05;
      const sp = [], si = [];
      for (const side of [-1, 1]) {
        const base = sp.length / 3;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const cx = start.x + (end.x - start.x) * t, cz = start.z + (end.z - start.z) * t;
          const cy = this.graph.getSegmentElevation(seg, t);
          sp.push(cx + rx * bHw * side, cy, cz + rz * bHw * side, cx + rx * bHw * side, cy - skirtD, cz + rz * bHw * side);
        }
        for (let i = 0; i < steps; i++) {
          const a = base + i * 2;
          if (side === 1) si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          else si.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
      sGeo.setIndex(si);
      sGeo.computeVertexNormals();
      group.add(new THREE.Mesh(sGeo, this.railBallastMat));

      // Instanced wooden sleepers (1 draw call per track segment!)
      const scnt = Math.max(2, Math.floor(len / 1.85));
      const sleepers = new THREE.InstancedMesh(this.sleeperGeo, this.railSleeperMat, scnt + 1);
      _quat.setFromAxisAngle(_yAxis, yaw);
      _v3b.set(1, 1, 1);
      for (let i = 0; i <= scnt; i++) {
        const t = i / scnt;
        const cx = start.x + (end.x - start.x) * t;
        const cz = start.z + (end.z - start.z) * t;
        const cy = this.graph.getSegmentElevation(seg, t) + 0.09;
        _v3a.set(cx, cy, cz);
        _mat4.compose(_v3a, _quat, _v3b);
        sleepers.setMatrixAt(i, _mat4);
      }
      sleepers.computeBoundingSphere();
      group.add(sleepers);

      // Twin steel rails following segment slope
      const rp = [], ri = [];
      for (const railSide of [-0.95, 0.95]) {
        const base = rp.length / 3;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const cx = start.x + (end.x - start.x) * t + rx * railSide;
          const cz = start.z + (end.z - start.z) * t + rz * railSide;
          const cy = this.graph.getSegmentElevation(seg, t) + 0.22;
          rp.push(cx - rx * 0.12, cy, cz - rz * 0.12, cx + rx * 0.12, cy, cz + rz * 0.12);
        }
        for (let i = 0; i < steps; i++) {
          const a = base + i * 2;
          ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
      rGeo.setIndex(ri);
      rGeo.computeVertexNormals();
      group.add(new THREE.Mesh(rGeo, this.railSteelMat));

      // Bridge piers when crossing river
      if (seg.crossesRiver) {
        const cnt = Math.max(2, Math.floor(len / 22));
        for (let i = 1; i < cnt; i++) {
          const t = i / cnt;
          const px = start.x + (end.x - start.x) * t, pz = start.z + (end.z - start.z) * t;
          const py = this.graph.getSegmentElevation(seg, t);
          const gy = getTerrainHeight(px, pz);
          if (gy < py - 0.8) {
            const ph = py - gy + 1.5;
            const pier = new THREE.Mesh(new THREE.BoxGeometry(3.8, ph, 1.8), this.pierMat);
            pier.position.set(px, gy - 0.8 + ph / 2 - 0.2, pz);
            pier.rotation.y = yaw; pier.castShadow = !IS_SOFTWARE_GL; group.add(pier);
          }
        }
      }

      seg.lampAnchors = [];
      seg.streetLampAnchors = [];
      seg.hwyLampAnchors = [];
      seg.medTreeAnchors = null;
      seg.medShrubAnchors = [];
      seg.parkedCarAnchors = [];
      seg.planterAnchors = [];
      seg.shelterAnchors = [];
      seg.reflectorAnchors = [];
      seg.gantryAnchors = [];
      seg.bridgeBeaconAnchors = [];
      seg.railSignalAnchors = [];
      // Trackside signal/catenary poles every ~26m
      if (len >= 16) {
        const rCnt = Math.max(1, Math.floor(len / 26));
        for (let i = 0; i <= rCnt; i++) {
          const t = (i + 0.5) / (rCnt + 1);
          const side = i % 2 === 0 ? 1 : -1;
          const cx = start.x + (end.x - start.x) * t;
          const cz = start.z + (end.z - start.z) * t;
          const cy = this.graph.getSegmentElevation(seg, t);
          seg.railSignalAnchors.push({ x: cx + rx * side * 2.15, y: cy, z: cz + rz * side * 2.15, yaw, side });
        }
      }
      if (seg.crossesRiver) {
        for (const t of [0.06, 0.94]) {
          const cx = start.x + (end.x - start.x) * t;
          const cz = start.z + (end.z - start.z) * t;
          const cy = this.graph.getSegmentElevation(seg, t);
          seg.bridgeBeaconAnchors.push({ x: cx + rx * 2.05, y: cy + 0.95, z: cz + rz * 2.05 });
          seg.bridgeBeaconAnchors.push({ x: cx - rx * 2.05, y: cy + 0.95, z: cz - rz * 2.05 });
        }
      }
      const proxy = new THREE.Mesh(new THREE.BoxGeometry(type.roadWidth + 2.4, 2.5, len), this.hitMat);
      proxy.position.set((start.x + end.x) / 2, this.graph.getSegmentElevation(seg, 0.5) + 0.8, (start.z + end.z) / 2);
      proxy.rotation.y = yaw; proxy.userData.segmentId = seg.id;
      group.add(proxy);
      seg.hitProxy = proxy;
      seg.meshGroup = group;
      this.roadLayer.add(group);
      this.hitProxies.push(proxy);
      return;
    }

    // 1. Road Ribbon (UPWARD +Y winding, with tiny end-tuck into junction nodes to prevent diagonal hairline gaps!)
    const pos = [], uvs = [], idx = [];
    const vRep = Math.max(1, len / 16);
    const tuckA = start.connectedSegmentIds.length >= 2 ? 0.16 : 0;
    const tuckB = end.connectedSegmentIds.length >= 2 ? 0.16 : 0;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ext = i === 0 ? -tuckA : i === steps ? tuckB : 0;
      const cx = start.x + (end.x - start.x) * t + dx * ext;
      const cz = start.z + (end.z - start.z) * t + dz * ext;
      const cy = this.graph.getSegmentElevation(seg, t);
      pos.push(cx - rx * hw, cy, cz - rz * hw, cx + rx * hw, cy, cz + rz * hw);
      uvs.push(0, t * vRep, 1, t * vRep);
    }
    for (let i = 0; i < steps; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    const tex = this.textures.getRoadTextures(type);
    const surface = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      map: tex.map, roughnessMap: tex.roughnessMap, bumpMap: tex.bumpMap, bumpScale: 0.09,
      roughness: type.roughness, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }));
    surface.receiveShadow = true;
    group.add(surface);

    // 2. Solid roadbed skirt embedded cleanly into undulating terrain
    const skirtD = seg.crossesRiver ? 0.78 : Math.max(1.2, type.deckHeight + 0.9);
    const sp = [], su = [], si = [];
    for (const side of [-1, 1]) {
      const base = sp.length / 3;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const cx = start.x + (end.x - start.x) * t, cz = start.z + (end.z - start.z) * t;
        const cy = this.graph.getSegmentElevation(seg, t);
        sp.push(cx + rx * hw * side, cy, cz + rz * hw * side, cx + rx * hw * side, cy - skirtD, cz + rz * hw * side);
        su.push(t * vRep, 0, t * vRep, 1);
      }
      for (let i = 0; i < steps; i++) {
        const a = base + i * 2;
        if (side === 1) si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        else si.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    sGeo.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2));
    sGeo.setIndex(si); sGeo.computeVertexNormals();
    const skirt = new THREE.Mesh(sGeo, this.curbMat);
    skirt.castShadow = !IS_SOFTWARE_GL && (seg.crossesRiver || type.id === 'highway');
    skirt.receiveShadow = true;
    group.add(skirt);

    // 2b. Grounded AO contact pad underneath roadbed so roads hug terrain seamlessly
    if (!seg.crossesRiver) {
      const aoHw = hw + 1.15;
      const ap = [];
      const ai = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const cx = start.x + (end.x - start.x) * t;
        const cz = start.z + (end.z - start.z) * t;
        const cy = Math.max(CONFIG.WATER_Y + 0.25, getTerrainHeight(cx, cz)) + 0.06;
        ap.push(cx - rx * aoHw, cy, cz - rz * aoHw, cx + rx * aoHw, cy, cz + rz * aoHw);
      }
      for (let i = 0; i < steps; i++) {
        const a = i * 2;
        ai.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const aoGeo = new THREE.BufferGeometry();
      aoGeo.setAttribute('position', new THREE.Float32BufferAttribute(ap, 3));
      aoGeo.setIndex(ai);
      const aoPad = new THREE.Mesh(aoGeo, this.roadAoMat);
      aoPad.renderOrder = 1;
      group.add(aoPad);
    }

    const place = (obj, t, lat, yOff = 0) => {
      const cx = start.x + (end.x - start.x) * t;
      const cz = start.z + (end.z - start.z) * t;
      const cy = this.graph.getSegmentElevation(seg, t);
      obj.position.set(cx + rx * lat, cy + yOff, cz + rz * lat);
      obj.rotation.y = yaw;
      group.add(obj);
    };

    // 3. Raised medians & boulevard trees
    if (type.medianWidth > 0 && len > 10) {
      const inset = Math.min(4.2, len * 0.16);
      const span = len - inset * 2;
      const pieces = Math.max(seg.crossesRiver ? 6 : 2, Math.ceil(span / 12));
      for (let i = 0; i < pieces; i++) {
        const t0 = (inset + (i / pieces) * span) / len;
        const t1 = (inset + ((i + 1) / pieces) * span) / len;
        const y0 = this.graph.getSegmentElevation(seg, t0);
        const y1 = this.graph.getSegmentElevation(seg, t1);
        const pLen = Math.hypot((t1 - t0) * len, y1 - y0);
        const pitch = -Math.atan2(y1 - y0, (t1 - t0) * len);
        if (type.medianStyle === 'barrier') {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.92, pLen + 0.15), this.barrierMat);
          bar.castShadow = !IS_SOFTWARE_GL; place(bar, (t0 + t1) / 2, 0, 0.46); bar.rotation.x = pitch;
        } else {
          const mw = type.medianWidth * 0.85;
          const curb = new THREE.Mesh(new THREE.BoxGeometry(mw, 0.28, pLen + 0.12), this.curbMat);
          const grs = new THREE.Mesh(new THREE.BoxGeometry(mw - 0.34, 0.32, Math.max(0.4, pLen - 0.1)), this.medianGrassMat);
          place(curb, (t0 + t1) / 2, 0, 0.14); curb.rotation.x = pitch;
          place(grs, (t0 + t1) / 2, 0, 0.16); grs.rotation.x = pitch;
        }
      }
      if (type.medianStyle === 'boulevard' && !seg.crossesRiver) {
        seg.medTreeAnchors = [];
        const cnt = Math.floor(span / 17);
        for (let i = 0; i <= cnt; i++) {
          const t = (inset + (span / Math.max(1, cnt)) * i) / len;
          seg.medTreeAnchors.push({
            x: start.x + (end.x - start.x) * t,
            y: this.graph.getSegmentElevation(seg, t) + 0.26,
            z: start.z + (end.z - start.z) * t,
            yaw,
          });
        }
      } else {
        seg.medTreeAnchors = null;
      }
    } else {
      seg.medTreeAnchors = null;
    }

    // 4. Guardrails & bridge parapets
    if (type.hasGuardrail || seg.crossesRiver) {
      const inset = 0.5, span = len - inset * 2;
      const pieces = Math.max(seg.crossesRiver ? 8 : 2, Math.ceil(span / 9));
      for (const side of [-1, 1]) {
        for (let i = 0; i < pieces; i++) {
          const t0 = (inset + (i / pieces) * span) / len;
          const t1 = (inset + ((i + 1) / pieces) * span) / len;
          const y0 = this.graph.getSegmentElevation(seg, t0);
          const y1 = this.graph.getSegmentElevation(seg, t1);
          const pLen = Math.hypot((t1 - t0) * len, y1 - y0);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.96, pLen + 0.15), this.barrierMat);
          rail.castShadow = !IS_SOFTWARE_GL;
          place(rail, (t0 + t1) / 2, side * (hw - 0.24), 0.48);
          rail.rotation.x = -Math.atan2(y1 - y0, (t1 - t0) * len);
        }
      }
    }

    // 5. Bridge piers
    if (seg.crossesRiver) {
      const cnt = Math.max(2, Math.floor(len / 22));
      for (let i = 1; i < cnt; i++) {
        const t = i / cnt;
        const px = start.x + (end.x - start.x) * t, pz = start.z + (end.z - start.z) * t;
        const py = this.graph.getSegmentElevation(seg, t);
        const gy = getTerrainHeight(px, pz);
        if (gy < py - 0.8) {
          const ph = py - gy + 1.5;
          const pier = new THREE.Mesh(new THREE.BoxGeometry(type.roadWidth * 0.72, ph, 1.8), this.pierMat);
          pier.position.set(px, gy - 0.8 + ph / 2 - 0.2, pz);
          pier.rotation.y = yaw; pier.castShadow = !IS_SOFTWARE_GL; group.add(pier);
        }
      }
    }

    // 6. Distinct Per-Road-Type Instanced Furniture (recorded as lightweight anchors)
    seg.lampAnchors = [];
    seg.streetLampAnchors = [];
    seg.hwyLampAnchors = [];
    seg.medShrubAnchors = [];
    seg.parkedCarAnchors = [];
    seg.planterAnchors = [];
    seg.shelterAnchors = [];
    seg.reflectorAnchors = [];
    seg.gantryAnchors = [];
    seg.bridgeBeaconAnchors = [];
    seg.railSignalAnchors = [];

    const isStreet = type.id === 'asphalt' || type.id === 'concrete';
    const isAvenue = type.id === 'four_lane' || type.id === 'six_lane' || type.id === 'eight_lane';
    const isHighway = type.id === 'highway';
    const segHash = (seg.id * 2654435761) >>> 0;

    if (type.lampStyle !== 'none' && len > 16) {
      const cnt = Math.floor((len - 10) / type.lampSpacing);
      const targetList = isStreet ? seg.streetLampAnchors : isHighway ? seg.hwyLampAnchors : seg.lampAnchors;
      const pushLamp = (armDirX, t, lat, yOff = 0) => {
        const cx = start.x + (end.x - start.x) * t;
        const cz = start.z + (end.z - start.z) * t;
        const cy = this.graph.getSegmentElevation(seg, t);
        targetList.push({ x: cx + rx * lat, y: cy + yOff, z: cz + rz * lat, yaw, armDirX });
      };
      for (let i = 0; i <= cnt; i++) {
        const d = 6 + (cnt === 0 ? (len - 12) / 2 : (i / cnt) * (len - 12));
        const t = d / len;
        if (type.lampStyle === 'alternating') {
          const s = i % 2 === 0 ? -1 : 1;
          pushLamp(s, t, s * (hw - 0.55), 0);
        } else if (type.lampStyle === 'both') {
          pushLamp(-1, t, -(hw - 0.55), 0);
          pushLamp(1, t, hw - 0.55, 0);
        } else {
          const yo = type.lampStyle === 'median' ? 0.85 : 0.25;
          pushLamp(1, t, 0, yo);
          pushLamp(-1, t, 0, yo);
        }
      }
    }

    // Street extras: occasional curbside parked cars & sidewalk planters/mailboxes
    if (isStreet && !seg.crossesRiver && len >= 24) {
      const slots = Math.floor((len - 14) / 14);
      for (let i = 0; i < slots; i++) {
        const t = (8 + i * 14 + 3.5) / len;
        if (t > 0.9) break;
        const h = ((segHash + i * 101) >>> 0) % 10;
        const cx = start.x + (end.x - start.x) * t;
        const cz = start.z + (end.z - start.z) * t;
        const cy = this.graph.getSegmentElevation(seg, t);
        if (h < 4) {
          const side = i % 2 === 0 ? 1 : -1;
          seg.parkedCarAnchors.push({
            x: cx + rx * side * (hw - 1.35),
            y: cy + 0.08,
            z: cz + rz * side * (hw - 1.35),
            yaw: side === 1 ? yaw : yaw + Math.PI,
            colorIdx: (segHash + i) % 6,
          });
        } else if (h < 8) {
          const side = i % 2 === 0 ? -1 : 1;
          seg.planterAnchors.push({
            x: cx + rx * side * (hw - 0.58),
            y: cy + 0.04,
            z: cz + rz * side * (hw - 0.58),
            yaw,
            isMailbox: h === 7,
          });
        }
      }
    }

    // Avenue extras: low median shrubs between boulevard trees + occasional bus-stop shelters
    if (isAvenue && !seg.crossesRiver) {
      if (seg.medTreeAnchors && seg.medTreeAnchors.length >= 2) {
        for (let i = 0; i < seg.medTreeAnchors.length - 1; i++) {
          const a0 = seg.medTreeAnchors[i];
          const a1 = seg.medTreeAnchors[i + 1];
          seg.medShrubAnchors.push({
            x: (a0.x + a1.x) * 0.5,
            y: (a0.y + a1.y) * 0.5 + 0.2,
            z: (a0.z + a1.z) * 0.5,
            yaw: a0.yaw,
          });
        }
      }
      if (len >= 34 && (segHash % 3 !== 0)) {
        const t = 0.5;
        const side = (segHash & 1) ? 1 : -1;
        const cx = start.x + (end.x - start.x) * t;
        const cz = start.z + (end.z - start.z) * t;
        const cy = this.graph.getSegmentElevation(seg, t);
        seg.shelterAnchors.push({
          x: cx + rx * side * (hw - 0.9),
          y: cy + 0.05,
          z: cz + rz * side * (hw - 0.9),
          yaw: side === 1 ? yaw : yaw + Math.PI,
        });
      }
    }

    // Highway extras: shoulder lane reflectors fading in at dusk + overhead green gantry signage
    if (isHighway && len >= 18) {
      const rCnt = Math.max(2, Math.floor(len / 9));
      for (let i = 0; i <= rCnt; i++) {
        const t = 0.05 + (i / rCnt) * 0.9;
        const cx = start.x + (end.x - start.x) * t;
        const cz = start.z + (end.z - start.z) * t;
        const cy = this.graph.getSegmentElevation(seg, t) + 0.05;
        seg.reflectorAnchors.push({ x: cx - rx * (hw - 0.9), y: cy, z: cz - rz * (hw - 0.9), yaw });
        seg.reflectorAnchors.push({ x: cx + rx * (hw - 0.9), y: cy, z: cz + rz * (hw - 0.9), yaw });
      }
      if (len >= 46) {
        const t = 0.5;
        const cx = start.x + (end.x - start.x) * t;
        const cz = start.z + (end.z - start.z) * t;
        const cy = this.graph.getSegmentElevation(seg, t);
        seg.gantryAnchors.push({ x: cx, y: cy, z: cz, yaw, hw: hw - 0.35 });
      }
    }

    // Bridge abutment/pier beacon lights (glow warmly amber at dusk)
    if (seg.crossesRiver) {
      for (const t of [0.06, 0.5, 0.94]) {
        const cx = start.x + (end.x - start.x) * t;
        const cz = start.z + (end.z - start.z) * t;
        const cy = this.graph.getSegmentElevation(seg, t);
        seg.bridgeBeaconAnchors.push({ x: cx + rx * (hw - 0.24), y: cy + 1.05, z: cz + rz * (hw - 0.24) });
        seg.bridgeBeaconAnchors.push({ x: cx - rx * (hw - 0.24), y: cy + 1.05, z: cz - rz * (hw - 0.24) });
      }
    }

    // 7. Hit Proxy for Bulldoze
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(type.roadWidth + 2.4, 2.5, len), this.hitMat);
    proxy.position.set((start.x + end.x) / 2, this.graph.getSegmentElevation(seg, 0.5) + 0.8, (start.z + end.z) / 2);
    proxy.rotation.y = yaw; proxy.userData.segmentId = seg.id;
    group.add(proxy);
    seg.hitProxy = proxy;
    seg.meshGroup = group;
    this.roadLayer.add(group);
    this.hitProxies.push(proxy);
  }

  removeSegmentMesh(seg) {
    if (!seg) return;
    if (seg.hitProxy) {
      this.hitProxies = this.hitProxies.filter((p) => p !== seg.hitProxy);
      seg.hitProxy = null;
    }
    if (seg.meshGroup) {
      this.roadLayer.remove(seg.meshGroup);
      this.disposeGroup(seg.meshGroup);
      seg.meshGroup = null;
    }
    seg.lampAnchors = null;
    seg.streetLampAnchors = null;
    seg.hwyLampAnchors = null;
    seg.medTreeAnchors = null;
    seg.medShrubAnchors = null;
    seg.parkedCarAnchors = null;
    seg.planterAnchors = null;
    seg.shelterAnchors = null;
    seg.reflectorAnchors = null;
    seg.gantryAnchors = null;
    seg.bridgeBeaconAnchors = null;
    seg.railSignalAnchors = null;
  }

  disposeProps() {
    while (this.propLayer.children.length > 0) {
      const child = this.propLayer.children.pop();
      this.propLayer.remove(child);
      if (child.dispose) child.dispose();
    }
  }

  rebuildInstancedProps() {
    this.disposeProps();
    const lamps = [];
    const streetLamps = [];
    const hwyLamps = [];
    const trees = [];
    const medShrubs = [];
    const parkedCars = [];
    const planters = [];
    const mailboxes = [];
    const shelters = [];
    const reflectors = [];
    const gantries = [];
    const bridgeBeacons = [];
    const railSignals = [];

    for (const seg of this.graph.segments.values()) {
      if (seg.lampAnchors) for (let i = 0; i < seg.lampAnchors.length; i++) lamps.push(seg.lampAnchors[i]);
      if (seg.streetLampAnchors) for (let i = 0; i < seg.streetLampAnchors.length; i++) streetLamps.push(seg.streetLampAnchors[i]);
      if (seg.hwyLampAnchors) for (let i = 0; i < seg.hwyLampAnchors.length; i++) hwyLamps.push(seg.hwyLampAnchors[i]);
      if (seg.medTreeAnchors) for (let i = 0; i < seg.medTreeAnchors.length; i++) trees.push(seg.medTreeAnchors[i]);
      if (seg.medShrubAnchors) for (let i = 0; i < seg.medShrubAnchors.length; i++) medShrubs.push(seg.medShrubAnchors[i]);
      if (seg.parkedCarAnchors) for (let i = 0; i < seg.parkedCarAnchors.length; i++) parkedCars.push(seg.parkedCarAnchors[i]);
      if (seg.planterAnchors) {
        for (let i = 0; i < seg.planterAnchors.length; i++) {
          if (seg.planterAnchors[i].isMailbox) mailboxes.push(seg.planterAnchors[i]);
          else planters.push(seg.planterAnchors[i]);
        }
      }
      if (seg.shelterAnchors) for (let i = 0; i < seg.shelterAnchors.length; i++) shelters.push(seg.shelterAnchors[i]);
      if (seg.reflectorAnchors) for (let i = 0; i < seg.reflectorAnchors.length; i++) reflectors.push(seg.reflectorAnchors[i]);
      if (seg.gantryAnchors) for (let i = 0; i < seg.gantryAnchors.length; i++) gantries.push(seg.gantryAnchors[i]);
      if (seg.bridgeBeaconAnchors) for (let i = 0; i < seg.bridgeBeaconAnchors.length; i++) bridgeBeacons.push(seg.bridgeBeaconAnchors[i]);
      if (seg.railSignalAnchors) for (let i = 0; i < seg.railSignalAnchors.length; i++) railSignals.push(seg.railSignalAnchors[i]);
    }

    const addLampBatch = (list, glowMat, poolMat) => {
      if (list.length === 0) return;
      const lc = list.length;
      const poles = new THREE.InstancedMesh(this.poleGeo, this.poleMat, lc);
      const arms = new THREE.InstancedMesh(this.armGeo, this.poleMat, lc);
      const heads = new THREE.InstancedMesh(this.headGeo, this.poleMat, lc);
      const lenses = new THREE.InstancedMesh(this.lensGeo, glowMat, lc);
      const pools = new THREE.InstancedMesh(this.lampPoolGeo, poolMat, lc);
      poles.castShadow = !IS_SOFTWARE_GL;
      _v3b.set(1, 1, 1);

      for (let i = 0; i < lc; i++) {
        const l = list[i];
        const sinY = Math.sin(l.yaw);
        const cosY = Math.cos(l.yaw);
        _quat.setFromAxisAngle(_yAxis, l.yaw);

        _v3a.set(l.x, l.y, l.z);
        _mat4.compose(_v3a, _quat, _v3b);
        poles.setMatrixAt(i, _mat4);

        const armX = l.armDirX * 0.78;
        _v3a.set(l.x + cosY * armX, l.y + 6.1, l.z - sinY * armX);
        _mat4.compose(_v3a, _quat, _v3b);
        arms.setMatrixAt(i, _mat4);

        const hdX = l.armDirX * 1.48;
        _v3a.set(l.x + cosY * hdX, l.y + 6.08, l.z - sinY * hdX);
        _mat4.compose(_v3a, _quat, _v3b);
        heads.setMatrixAt(i, _mat4);

        _v3a.set(l.x + cosY * hdX, l.y + 6.0, l.z - sinY * hdX);
        _mat4.compose(_v3a, _quat, _v3b);
        lenses.setMatrixAt(i, _mat4);

        _v3a.set(l.x + cosY * hdX, l.y + 0.08, l.z - sinY * hdX);
        _mat4.compose(_v3a, _quat, _v3b);
        pools.setMatrixAt(i, _mat4);
      }
      poles.computeBoundingSphere(); arms.computeBoundingSphere(); heads.computeBoundingSphere();
      lenses.computeBoundingSphere(); pools.computeBoundingSphere();
      pools.renderOrder = 2;
      this.propLayer.add(poles, arms, heads, lenses, pools);
    };

    // Avenue warm arched lamps & Highway cooler LED cobra-head lamps
    addLampBatch(lamps, this.lampGlowMat, this.lampPoolMat);
    addLampBatch(hwyLamps, this.hwyLampGlowMat, this.hwyLampPoolMat);

    // Street cozy pedestrian-scale lamps
    if (streetLamps.length > 0) {
      const sc = streetLamps.length;
      const poles = new THREE.InstancedMesh(this.streetPoleGeo, this.poleMat, sc);
      const globes = new THREE.InstancedMesh(this.streetGlobeGeo, this.streetLampGlowMat, sc);
      const pools = new THREE.InstancedMesh(this.streetLampPoolGeo, this.streetLampPoolMat, sc);
      _quat.identity(); _v3b.set(1, 1, 1);
      for (let i = 0; i < sc; i++) {
        const l = streetLamps[i];
        _v3a.set(l.x, l.y, l.z); _mat4.compose(_v3a, _quat, _v3b); poles.setMatrixAt(i, _mat4);
        _v3a.set(l.x, l.y + 4.18, l.z); _mat4.compose(_v3a, _quat, _v3b); globes.setMatrixAt(i, _mat4);
        _v3a.set(l.x, l.y + 0.08, l.z); _mat4.compose(_v3a, _quat, _v3b); pools.setMatrixAt(i, _mat4);
      }
      poles.computeBoundingSphere(); globes.computeBoundingSphere(); pools.computeBoundingSphere();
      pools.renderOrder = 2;
      this.propLayer.add(poles, globes, pools);
    }

    // Curbside parked cars on streets (instanced with varied paint colors!)
    if (parkedCars.length > 0) {
      const pc = parkedCars.length;
      const bodies = new THREE.InstancedMesh(this.parkedCarBodyGeo, this.parkedCarMat, pc);
      const cabs = new THREE.InstancedMesh(this.parkedCarCabGeo, this.parkedCarGlassMat, pc);
      const palette = [0xdde3ea, 0x364a63, 0x9b2c2c, 0x2f6a4b, 0x374151, 0xc2a36b];
      const clr = new THREE.Color();
      _v3b.set(1, 1, 1);
      for (let i = 0; i < pc; i++) {
        const c = parkedCars[i];
        _quat.setFromAxisAngle(_yAxis, c.yaw);
        _v3a.set(c.x, c.y + 0.34, c.z); _mat4.compose(_v3a, _quat, _v3b); bodies.setMatrixAt(i, _mat4);
        clr.setHex(palette[c.colorIdx % palette.length]);
        bodies.setColorAt(i, clr);
        _v3a.set(c.x, c.y + 0.82, c.z); _mat4.compose(_v3a, _quat, _v3b); cabs.setMatrixAt(i, _mat4);
      }
      bodies.instanceColor.needsUpdate = true;
      bodies.computeBoundingSphere(); cabs.computeBoundingSphere();
      this.propLayer.add(bodies, cabs);
    }

    // Street planters & mailboxes
    if (planters.length > 0) {
      const pn = planters.length;
      const boxes = new THREE.InstancedMesh(this.planterBoxGeo, this.planterMat, pn);
      const shrubs = new THREE.InstancedMesh(this.planterShrubGeo, this.medShrubMat, pn);
      _v3b.set(1, 1, 1);
      for (let i = 0; i < pn; i++) {
        const p = planters[i];
        _quat.setFromAxisAngle(_yAxis, p.yaw);
        _v3a.set(p.x, p.y + 0.21, p.z); _mat4.compose(_v3a, _quat, _v3b); boxes.setMatrixAt(i, _mat4);
        _v3a.set(p.x, p.y + 0.62, p.z); _mat4.compose(_v3a, _quat, _v3b); shrubs.setMatrixAt(i, _mat4);
      }
      boxes.computeBoundingSphere(); shrubs.computeBoundingSphere();
      this.propLayer.add(boxes, shrubs);
    }
    if (mailboxes.length > 0) {
      const mn = mailboxes.length;
      const mb = new THREE.InstancedMesh(this.mailboxGeo, this.mailboxMat, mn);
      _v3b.set(1, 1, 1);
      for (let i = 0; i < mn; i++) {
        const m = mailboxes[i];
        _quat.setFromAxisAngle(_yAxis, m.yaw);
        _v3a.set(m.x, m.y + 0.475, m.z); _mat4.compose(_v3a, _quat, _v3b); mb.setMatrixAt(i, _mat4);
      }
      mb.computeBoundingSphere();
      this.propLayer.add(mb);
    }

    // Avenue median trees + low shrubs
    if (trees.length > 0) {
      const tc = trees.length;
      const trunks = new THREE.InstancedMesh(this.medTrunk, this.trunkMat, tc);
      const crowns = new THREE.InstancedMesh(this.medCrown, this.shrubMat, tc);
      const shadows = new THREE.InstancedMesh(this.treeAoGeo, this.treeAoMat, tc);
      crowns.castShadow = !IS_SOFTWARE_GL;
      crowns.receiveShadow = true;

      for (let i = 0; i < tc; i++) {
        const tr = trees[i];
        _quat.setFromAxisAngle(_yAxis, tr.yaw);
        _v3a.set(tr.x, tr.y, tr.z);
        _v3b.set(1, 1, 1);
        _mat4.compose(_v3a, _quat, _v3b);
        trunks.setMatrixAt(i, _mat4);
        crowns.setMatrixAt(i, _mat4);

        _quat.identity();
        _v3a.set(tr.x, tr.y + 0.09, tr.z);
        _v3b.set(3.2, 1, 3.2);
        _mat4.compose(_v3a, _quat, _v3b);
        shadows.setMatrixAt(i, _mat4);
      }
      trunks.computeBoundingSphere(); crowns.computeBoundingSphere(); shadows.computeBoundingSphere();
      shadows.renderOrder = 1;
      this.propLayer.add(trunks, crowns, shadows);
    }
    if (medShrubs.length > 0) {
      const ms = medShrubs.length;
      const inst = new THREE.InstancedMesh(this.medShrubGeo, this.medShrubMat, ms);
      _v3b.set(1.15, 0.72, 1.35);
      for (let i = 0; i < ms; i++) {
        const s = medShrubs[i];
        _quat.setFromAxisAngle(_yAxis, s.yaw);
        _v3a.set(s.x, s.y + 0.25, s.z); _mat4.compose(_v3a, _quat, _v3b); inst.setMatrixAt(i, _mat4);
      }
      inst.computeBoundingSphere();
      this.propLayer.add(inst);
    }

    // Avenue bus-stop shelters
    if (shelters.length > 0) {
      const shc = shelters.length;
      const backs = new THREE.InstancedMesh(this.shelterBackGeo, this.shelterGlassMat, shc);
      const roofs = new THREE.InstancedMesh(this.shelterRoofGeo, this.shelterRoofMat, shc);
      const benches = new THREE.InstancedMesh(this.shelterBenchGeo, this.trunkMat, shc);
      const posts = new THREE.InstancedMesh(this.shelterPostGeo, this.poleMat, shc * 2);
      _v3b.set(1, 1, 1);
      for (let i = 0; i < shc; i++) {
        const s = shelters[i];
        const cosY = Math.cos(s.yaw), sinY = Math.sin(s.yaw);
        _quat.setFromAxisAngle(_yAxis, s.yaw);
        _v3a.set(s.x + cosY * 0.55, s.y + 1.15, s.z - sinY * 0.55); _mat4.compose(_v3a, _quat, _v3b); backs.setMatrixAt(i, _mat4);
        _v3a.set(s.x, s.y + 2.38, s.z); _mat4.compose(_v3a, _quat, _v3b); roofs.setMatrixAt(i, _mat4);
        _v3a.set(s.x + cosY * 0.16, s.y + 0.42, s.z - sinY * 0.16); _mat4.compose(_v3a, _quat, _v3b); benches.setMatrixAt(i, _mat4);
        for (let p = 0; p < 2; p++) {
          const dz = p === 0 ? -1.55 : 1.55;
          _v3a.set(s.x + cosY * 0.52 + sinY * dz, s.y + 1.18, s.z - sinY * 0.52 + cosY * dz);
          _mat4.compose(_v3a, _quat, _v3b);
          posts.setMatrixAt(i * 2 + p, _mat4);
        }
      }
      backs.computeBoundingSphere(); roofs.computeBoundingSphere(); benches.computeBoundingSphere(); posts.computeBoundingSphere();
      this.propLayer.add(backs, roofs, benches, posts);
    }

    // Highway shoulder reflectors & overhead green gantries
    if (reflectors.length > 0) {
      const rc = reflectors.length;
      const inst = new THREE.InstancedMesh(this.reflectorGeo, this.reflectorMat, rc);
      _v3b.set(1, 1, 1);
      for (let i = 0; i < rc; i++) {
        const r = reflectors[i];
        _quat.setFromAxisAngle(_yAxis, r.yaw);
        _v3a.set(r.x, r.y, r.z); _mat4.compose(_v3a, _quat, _v3b); inst.setMatrixAt(i, _mat4);
      }
      inst.computeBoundingSphere();
      this.propLayer.add(inst);
    }
    if (gantries.length > 0) {
      const gc = gantries.length;
      const posts = new THREE.InstancedMesh(this.gantryPostGeo, this.poleMat, gc * 2);
      const beams = new THREE.InstancedMesh(this.gantryBeamGeo, this.poleMat, gc);
      const signs = new THREE.InstancedMesh(this.gantrySignGeo, this.gantrySignMat, gc);
      for (let i = 0; i < gc; i++) {
        const g = gantries[i];
        const cosY = Math.cos(g.yaw), sinY = Math.sin(g.yaw);
        _quat.setFromAxisAngle(_yAxis, g.yaw);
        _v3b.set(1, 1, 1);
        _v3a.set(g.x - cosY * g.hw, g.y, g.z + sinY * g.hw); _mat4.compose(_v3a, _quat, _v3b); posts.setMatrixAt(i * 2, _mat4);
        _v3a.set(g.x + cosY * g.hw, g.y, g.z - sinY * g.hw); _mat4.compose(_v3a, _quat, _v3b); posts.setMatrixAt(i * 2 + 1, _mat4);
        _v3b.set(g.hw * 2, 1, 1);
        _v3a.set(g.x, g.y + 6.55, g.z); _mat4.compose(_v3a, _quat, _v3b); beams.setMatrixAt(i, _mat4);
        _v3b.set(1, 1, 1);
        _v3a.set(g.x, g.y + 6.65, g.z); _mat4.compose(_v3a, _quat, _v3b); signs.setMatrixAt(i, _mat4);
      }
      posts.computeBoundingSphere(); beams.computeBoundingSphere(); signs.computeBoundingSphere();
      this.propLayer.add(posts, beams, signs);
    }

    // Bridge abutment/pier beacons
    if (bridgeBeacons.length > 0) {
      const bc = bridgeBeacons.length;
      const bulbs = new THREE.InstancedMesh(this.bridgeBeaconGeo, this.bridgeBeaconMat, bc);
      const pools = new THREE.InstancedMesh(this.bridgeBeaconPoolGeo, this.bridgeBeaconPoolMat, bc);
      _quat.identity(); _v3b.set(1, 1, 1);
      for (let i = 0; i < bc; i++) {
        const b = bridgeBeacons[i];
        _v3a.set(b.x, b.y, b.z); _mat4.compose(_v3a, _quat, _v3b); bulbs.setMatrixAt(i, _mat4);
        _v3a.set(b.x, b.y - 0.92, b.z); _mat4.compose(_v3a, _quat, _v3b); pools.setMatrixAt(i, _mat4);
      }
      bulbs.computeBoundingSphere(); pools.computeBoundingSphere();
      pools.renderOrder = 2;
      this.propLayer.add(bulbs, pools);
    }

    // Rail trackside signal/catenary poles
    if (railSignals.length > 0) {
      const rsc = railSignals.length;
      const poles = new THREE.InstancedMesh(this.railPoleGeo, this.poleMat, rsc);
      const arms = new THREE.InstancedMesh(this.railArmGeo, this.poleMat, rsc);
      const heads = new THREE.InstancedMesh(this.railSignalGeo, this.railSignalMat, rsc);
      _v3b.set(1, 1, 1);
      for (let i = 0; i < rsc; i++) {
        const rs = railSignals[i];
        const cosY = Math.cos(rs.yaw), sinY = Math.sin(rs.yaw);
        _quat.setFromAxisAngle(_yAxis, rs.yaw);
        _v3a.set(rs.x, rs.y, rs.z); _mat4.compose(_v3a, _quat, _v3b); poles.setMatrixAt(i, _mat4);
        const ax = -rs.side * 0.72;
        _v3a.set(rs.x + cosY * ax, rs.y + 5.15, rs.z - sinY * ax); _mat4.compose(_v3a, _quat, _v3b); arms.setMatrixAt(i, _mat4);
        _v3a.set(rs.x + cosY * ax * 1.65, rs.y + 4.82, rs.z - sinY * ax * 1.65); _mat4.compose(_v3a, _quat, _v3b); heads.setMatrixAt(i, _mat4);
      }
      poles.computeBoundingSphere(); arms.computeBoundingSphere(); heads.computeBoundingSphere();
      this.propLayer.add(poles, arms, heads);
    }
  }

  rebuildIntersections() {
    while (this.nodeLayer.children.length > 0) {
      const child = this.nodeLayer.children.pop();
      this.nodeLayer.remove(child);
      this.disposeGroup(child);
    }
    this.signalMeshes = [];

    for (const node of this.graph.nodes.values()) {
      if (node.connectedSegmentIds.length === 0) continue;
      let maxType = null, maxW = 0, hasSw = false, baseY = 0;
      let hasRoad = false;
      for (const sid of node.connectedSegmentIds) {
        const s = this.graph.segments.get(sid);
        if (!s || s.typeId === 'train_track') continue;
        hasRoad = true;
        const t = ROAD_TYPE_MAP.get(s.typeId);
        if (t.roadWidth > maxW) { maxW = t.roadWidth; maxType = t; }
        if (t.hasCurb) hasSw = true;
        const ny = this.graph.getSegmentElevation(s, s.startNodeId === node.id ? 0 : 1);
        baseY = Math.max(baseY, ny);
      }
      if (!hasRoad || !maxType) continue;

      const r = maxW * 0.51;
      const iTex = this.textures.getIntersectionTexture(maxType);
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r + 0.2, 1.4, 24),
        new THREE.MeshStandardMaterial({
          map: iTex.map, roughnessMap: iTex.roughnessMap, bumpMap: iTex.bumpMap, bumpScale: 0.08,
          roughness: maxType.roughness, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        })
      );
      disc.position.set(node.x, baseY - 0.682, node.z);
      disc.receiveShadow = true;
      this.nodeLayer.add(disc);

      // Avoid double-stacked curb rings across collinear split straight segments of matching width
      let needsCurbRim = hasSw && node.connectedSegmentIds.length >= 3;
      if (hasSw && node.connectedSegmentIds.length === 2) {
        const s0 = this.graph.segments.get(node.connectedSegmentIds[0]);
        const s1 = this.graph.segments.get(node.connectedSegmentIds[1]);
        if (s0 && s1) {
          const w0 = ROAD_TYPE_MAP.get(s0.typeId)?.roadWidth ?? 0;
          const w1 = ROAD_TYPE_MAP.get(s1.typeId)?.roadWidth ?? 0;
          const n0 = this.graph.nodes.get(s0.startNodeId === node.id ? s0.endNodeId : s0.startNodeId);
          const n1 = this.graph.nodes.get(s1.startNodeId === node.id ? s1.endNodeId : s1.startNodeId);
          if (n0 && n1) {
            const v0x = n0.x - node.x, v0z = n0.z - node.z;
            const v1x = n1.x - node.x, v1z = n1.z - node.z;
            const d0 = Math.hypot(v0x, v0z) || 1;
            const d1 = Math.hypot(v1x, v1z) || 1;
            const cosAng = (v0x * v1x + v0z * v1z) / (d0 * d1);
            // Only add curb corner collar on bends (> ~15°) or width transitions
            needsCurbRim = cosAng > -0.96 || Math.abs(w0 - w1) > 0.5;
          }
        }
      }

      if (needsCurbRim) {
        const rim = new THREE.Mesh(new THREE.RingGeometry(r - 0.14, r + 0.55, 24), this.curbMat);
        rim.rotation.x = -Math.PI / 2;
        rim.position.set(node.x, baseY + 0.025, node.z);
        this.nodeLayer.add(rim);
      }

      // Add crisp crosswalks + working traffic lights at multi-way intersections!
      if (node.connectedSegmentIds.length >= 3 && maxType.hasCrosswalk) {
        node.connectedSegmentIds.forEach((sid, idx) => {
          const s = this.graph.segments.get(sid);
          if (!s) return;
          const st = ROAD_TYPE_MAP.get(s.typeId);
          if (!st.hasCrosswalk || s.length < 18) return;
          const otherId = s.startNodeId === node.id ? s.endNodeId : s.startNodeId;
          const other = this.graph.nodes.get(otherId);
          const dx = (other.x - node.x) / s.length, dz = (other.z - node.z) / s.length;
          const yaw = Math.atan2(dx, dz);
          const xw = new THREE.Mesh(new THREE.PlaneGeometry(st.roadWidth - st.sidewalkWidth * 1.4, 3.2), this.xwalkMat);
          xw.rotation.x = -Math.PI / 2; xw.rotation.z = -yaw;
          xw.position.set(node.x + dx * (r + 1.8), baseY + 0.04, node.z + dz * (r + 1.8));
          this.nodeLayer.add(xw);

          // Place signal gantry on two opposing corners
          if (idx < 2) {
            const rx = -dz, rz = dx;
            const tl = this.createTrafficLight(idx % 2);
            tl.position.set(node.x + dx * (r + 0.4) + rx * (st.roadWidth * 0.52), baseY, node.z + dz * (r + 0.4) + rz * (st.roadWidth * 0.52));
            tl.rotation.y = yaw;
            this.nodeLayer.add(tl);
          }
        });
      }
    }
    this.rebuildInstancedProps();
  }

  updateSignals(timeSec) {
    const cycle = (timeSec % 10) / 10;
    const glow = 0.85 + (this.duskFactor || 0) * 1.95;
    for (const sig of this.signalMeshes) {
      const p = (cycle + sig.phase * 0.5) % 1;
      const isG = p < 0.42;
      const isA = p >= 0.42 && p < 0.52;
      const isR = p >= 0.52;
      sig.grn.material.color.setHex(isG ? 0x22c55e : 0x1a261f);
      sig.grn.material.emissive.setHex(isG ? 0x22c55e : 0x000000);
      sig.grn.material.emissiveIntensity = isG ? glow : 0;
      sig.amb.material.color.setHex(isA ? 0xf59e0b : 0x2a2417);
      sig.amb.material.emissive.setHex(isA ? 0xf59e0b : 0x000000);
      sig.amb.material.emissiveIntensity = isA ? glow : 0;
      sig.red.material.color.setHex(isR ? 0xef4444 : 0x2b1b1b);
      sig.red.material.emissive.setHex(isR ? 0xef4444 : 0x000000);
      sig.red.material.emissiveIntensity = isR ? glow : 0;
    }
  }
}
