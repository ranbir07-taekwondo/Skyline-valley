import { CONFIG, GROWTH_CONFIG, ROAD_TYPE_MAP } from "./config";
import { getStructuralFootprint } from "./buildings";
import { getRiverSignedDist, isPointOverWater } from "./terrain";

// Reusable scratch buffer for 9-point water sampling (zero GC churn on mobile touch drag)
const _samplePts = new Float32Array(18);
const _roadObb = { x: 0, z: 0, halfW: 0, halfD: 0, yaw: 0, radius: 0 };

// Strictly separated collision & clearance constants:
// - INNER_EPS shrinks hard overlap checks slightly so lots touching edge-to-edge NEVER falsely block.
// - Curb/AO margins are tracked separately and never silently inflate hard structural OBBs.
export const STRUCTURE_INNER_EPS = 0.06;
export const ROAD_INNER_EPS = 0.08;
export const ROAD_CURB_CLEARANCE = 0.35;
export const ROAD_ACCESS_CLEARANCE = GROWTH_CONFIG.ROAD_ACCESS_CLEARANCE;
export const WATER_BANK_CLEARANCE = 0.65;

export function requiresRoadAccess(def) {
  if (!def) return false;
  // Utility generators, waste facilities, river piers & roundabouts operate independently; pure nature parks don't need curb frontage.
  if (def.powerMW || def.waterCap || def.requireRiver) return false;
  if (def.id === 'roundabout' || def.id === 'recycling_center') return false;
  if (def.cat === 'parks' && def.id !== 'sports_stadium') return false;
  return Boolean(
    def.pop || def.jobs || def.edu || def.health || def.police || def.fire || def.culture || def.vipBonus || def.isTransit || def.id === 'sports_stadium'
  );
}

export function getCollisionFootprint(def) {
  return getStructuralFootprint(def);
}

export function getRoadHardHalfWidth(rt) {
  if (!rt) return 3.5;
  // roadWidth already encloses lanes + raised curb/sidewalk deck in RoadMeshBuilder
  return rt.roadWidth * 0.5;
}

export function getRoadCurbClearance(rt) {
  if (!rt) return ROAD_CURB_CLEARANCE;
  return rt.hasCurb ? 0.35 : 0.25;
}

export function getRotatedAabbExtents(halfW, halfD, yaw) {
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  return {
    extX: c * halfW + s * halfD,
    extZ: s * halfW + c * halfD,
  };
}

function projectAxisOverlap(a, b, ax, az, aUx, aUz, aVx, aVz, bUx, bUz, bVx, bVz, dx, dz, delta) {
  const ra = a.halfW * Math.abs(ax * aUx + az * aUz) + a.halfD * Math.abs(ax * aVx + az * aVz);
  const rb = b.halfW * Math.abs(ax * bUx + az * bUz) + b.halfD * Math.abs(ax * bVx + az * bVz);
  const d = Math.abs(dx * ax + dz * az);
  // Positive delta expands hard bounds; negative delta applies inner touching epsilon.
  return d < ra + rb + delta;
}

function closestPointDistSqOnSegment(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

export class SpatialRegistry {
  constructor(graph) {
    this.graph = graph;
    this.entries = new Map(); // id -> { id, kind, x, z, halfW, halfD, yaw, radius, aoMargin, ref }
    this.nextId = 1;
  }

  getCollisionHalfExtents(def) {
    const fp = getCollisionFootprint(def);
    return {
      halfW: fp.w * 0.5,
      halfD: fp.d * 0.5,
      w: fp.w,
      d: fp.d,
      aoMargin: fp.aoMargin ?? 3.0,
    };
  }

  register(entry) {
    const id = entry.id || this.nextId++;
    const rec = {
      ...entry,
      id,
      aoMargin: entry.aoMargin ?? 3.0,
      radius: Math.hypot(entry.halfW, entry.halfD),
    };
    this.entries.set(id, rec);
    return rec;
  }

  update(id, x, z, yaw, halfW = null, halfD = null, aoMargin = null) {
    const rec = this.entries.get(id);
    if (!rec) return;
    rec.x = x;
    rec.z = z;
    rec.yaw = yaw;
    if (halfW !== null) rec.halfW = halfW;
    if (halfD !== null) rec.halfD = halfD;
    if (aoMargin !== null) rec.aoMargin = aoMargin;
    rec.radius = Math.hypot(rec.halfW, rec.halfD);
  }

  has(id) {
    return this.entries.has(id);
  }

  remove(id) {
    this.entries.delete(id);
  }

  clear() {
    this.entries.clear();
  }

  // Zero-allocation 2D SAT Oriented Bounding Box vs OBB overlap check.
  // `delta` defaults to -STRUCTURE_INNER_EPS so adjacent lots touching edge-to-edge do NOT collide.
  obbOverlap(a, b, delta = -STRUCTURE_INNER_EPS) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const maxR = a.radius + b.radius + Math.max(0, delta);
    if (dx * dx + dz * dz > maxR * maxR) return false;

    const aUx = Math.cos(a.yaw);
    const aUz = -Math.sin(a.yaw);
    const aVx = Math.sin(a.yaw);
    const aVz = Math.cos(a.yaw);
    const bUx = Math.cos(b.yaw);
    const bUz = -Math.sin(b.yaw);
    const bVx = Math.sin(b.yaw);
    const bVz = Math.cos(b.yaw);

    if (!projectAxisOverlap(a, b, aUx, aUz, aUx, aUz, aVx, aVz, bUx, bUz, bVx, bVz, dx, dz, delta)) return false;
    if (!projectAxisOverlap(a, b, aVx, aVz, aUx, aUz, aVx, aVz, bUx, bUz, bVx, bVz, dx, dz, delta)) return false;
    if (!projectAxisOverlap(a, b, bUx, bUz, aUx, aUz, aVx, aVz, bUx, bUz, bVx, bVz, dx, dz, delta)) return false;
    if (!projectAxisOverlap(a, b, bVx, bVz, aUx, aUz, aVx, aVz, bUx, bUz, bVx, bVz, dx, dz, delta)) return false;
    return true;
  }

  // Exact point-to-OBB signed clearance check for circular intersection discs & rounded corners.
  circleOverlapsObb(cx, cz, radius, obb, delta = -ROAD_INNER_EPS) {
    const dx = cx - obb.x;
    const dz = cz - obb.z;
    const maxR = obb.radius + radius + Math.max(0, delta);
    if (dx * dx + dz * dz > maxR * maxR) return false;

    const c = Math.cos(obb.yaw);
    const s = Math.sin(obb.yaw);
    // Transform world delta into OBB local frame matching Three.js rotation.y = yaw
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;

    const clampedX = Math.max(-obb.halfW, Math.min(obb.halfW, lx));
    const clampedZ = Math.max(-obb.halfD, Math.min(obb.halfD, lz));
    const ex = lx - clampedX;
    const ez = lz - clampedZ;
    const rEff = Math.max(0, radius + delta);
    return ex * ex + ez * ez < rEff * rEff;
  }

  // Checks if an oriented building footprint sits within ROAD_ACCESS_CLEARANCE of a zoneable road edge.
  getRoadAccess(x, z, halfW, halfD, yaw, options = {}) {
    const maxDist = options.maxDist ?? ROAD_ACCESS_CLEARANCE;
    const allowHighway = Boolean(options.allowHighway);
    const test = { x, z, halfW, halfD, yaw, radius: Math.hypot(halfW, halfD) };

    for (const seg of this.graph.segments.values()) {
      const rt = ROAD_TYPE_MAP.get(seg.typeId);
      if (!rt || (!allowHighway && !rt.zoneable)) continue;
      const na = this.graph.nodes.get(seg.startNodeId);
      const nb = this.graph.nodes.get(seg.endNodeId);
      if (!na || !nb) continue;
      const abx = nb.x - na.x;
      const abz = nb.z - na.z;
      const lenSq = abx * abx + abz * abz;
      if (lenSq < 0.01) continue;

      const roadHalf = getRoadHardHalfWidth(rt);
      const segHalfLen = seg.length * 0.5;
      _roadObb.x = (na.x + nb.x) * 0.5;
      _roadObb.z = (na.z + nb.z) * 0.5;
      _roadObb.halfW = roadHalf;
      _roadObb.halfD = segHalfLen;
      _roadObb.yaw = Math.atan2(abx, abz);
      _roadObb.radius = Math.hypot(roadHalf, segHalfLen);

      if (this.obbOverlap(test, _roadObb, maxDist)) {
        return { connected: true, nearestSegId: seg.id };
      }
    }

    for (const node of this.graph.nodes.values()) {
      if (node.connectedSegmentIds.length < 2) continue;
      let maxHalf = 0;
      for (const sid of node.connectedSegmentIds) {
        const seg = this.graph.segments.get(sid);
        if (!seg) continue;
        const rt = ROAD_TYPE_MAP.get(seg.typeId);
        if (rt && (allowHighway || rt.zoneable)) {
          maxHalf = Math.max(maxHalf, getRoadHardHalfWidth(rt));
        }
      }
      if (maxHalf > 0 && this.circleOverlapsObb(node.x, node.z, maxHalf, test, maxDist)) {
        return { connected: true, nearestSegId: null };
      }
    }

    return { connected: false, nearestSegId: null };
  }

  checkPlacement(x, z, halfW, halfD, yaw, options = {}) {
    const ignoreId = options.ignoreId ?? null;
    const allowNearWater = Boolean(options.requireRiver);
    // Negative delta = inner touching epsilon; strictly separate from visual AO / curb clearance
    const structDelta = options.delta ?? -STRUCTURE_INNER_EPS;
    const roadDelta = options.roadDelta ?? -ROAD_INNER_EPS;
    const test = { x, z, halfW, halfD, yaw, radius: Math.hypot(halfW, halfD) };

    const clearance = {
      aoMargin: options.aoMargin ?? 0,
      curbMargin: ROAD_CURB_CLEARANCE,
      nearRoad: false,
    };

    // 1. Playable map boundary across exact rotated AABB extents
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const { extX, extZ } = getRotatedAabbExtents(halfW, halfD, yaw);
    const maxBound = CONFIG.PLAYABLE_HALF - 10;
    if (Math.abs(x) + extX > maxBound || Math.abs(z) + extZ > maxBound) {
      return { blocked: true, reason: 'Blocked: Edge', code: 'bounds', clearance };
    }

    // 2. River / Water Check across exact rotated footprint (center + 4 corners + 4 edge midpoints)
    const hw = Math.max(0.1, halfW - STRUCTURE_INNER_EPS);
    const hd = Math.max(0.1, halfD - STRUCTURE_INNER_EPS);
    _samplePts[0] = 0;   _samplePts[1] = 0;
    _samplePts[2] = hw;  _samplePts[3] = hd;
    _samplePts[4] = -hw; _samplePts[5] = hd;
    _samplePts[6] = hw;  _samplePts[7] = -hd;
    _samplePts[8] = -hw; _samplePts[9] = -hd;
    _samplePts[10] = 0;  _samplePts[11] = hd;
    _samplePts[12] = 0;  _samplePts[13] = -hd;
    _samplePts[14] = hw; _samplePts[15] = 0;
    _samplePts[16] = -hw; _samplePts[17] = 0;

    let minRiverDist = Infinity;
    let centerOverWater = false;
    for (let i = 0; i < 18; i += 2) {
      const lx = _samplePts[i];
      const lz = _samplePts[i + 1];
      const wx = x + lx * c + lz * s;
      const wz = z - lx * s + lz * c;
      const rd = getRiverSignedDist(wx, wz);
      if (rd < minRiverDist) minRiverDist = rd;
      if (i === 0 && isPointOverWater(wx, wz)) centerOverWater = true;
    }

    if (allowNearWater) {
      if (centerOverWater || minRiverDist < -2.2) {
        return { blocked: true, reason: 'Blocked: Water', code: 'water', clearance };
      }
      if (getRiverSignedDist(x, z) > 28) {
        return { blocked: true, reason: 'Needs River', code: 'river_far', clearance };
      }
    } else if (centerOverWater || minRiverDist < WATER_BANK_CLEARANCE) {
      return { blocked: true, reason: 'Blocked: Water', code: 'water', clearance };
    }

    // 3. Hard road segment collision (exact deck half-width, NO inflated AO/sidewalk buffer)
    for (const seg of this.graph.segments.values()) {
      const na = this.graph.nodes.get(seg.startNodeId);
      const nb = this.graph.nodes.get(seg.endNodeId);
      if (!na || !nb) continue;
      const abx = nb.x - na.x;
      const abz = nb.z - na.z;
      const lenSq = abx * abx + abz * abz;
      if (lenSq < 0.01) continue;
      const rt = ROAD_TYPE_MAP.get(seg.typeId);
      if (!rt) continue;

      const roadHalf = getRoadHardHalfWidth(rt);
      const segHalfLen = seg.length * 0.5;
      _roadObb.x = (na.x + nb.x) * 0.5;
      _roadObb.z = (na.z + nb.z) * 0.5;
      _roadObb.halfW = roadHalf;
      _roadObb.halfD = segHalfLen;
      _roadObb.yaw = Math.atan2(abx, abz);
      _roadObb.radius = Math.hypot(roadHalf, segHalfLen);

      if (this.obbOverlap(test, _roadObb, roadDelta)) {
        return { blocked: true, reason: 'Blocked: Road', code: 'road', clearance };
      }
      if (!clearance.nearRoad && this.obbOverlap(test, _roadObb, getRoadCurbClearance(rt))) {
        clearance.nearRoad = true;
      }
    }

    // 3b. Hard intersection disc check (keeps rotated buildings off rounded junction corners)
    for (const node of this.graph.nodes.values()) {
      if (node.connectedSegmentIds.length < 2) continue;
      let maxHalf = 0;
      for (const sid of node.connectedSegmentIds) {
        const seg = this.graph.segments.get(sid);
        if (!seg) continue;
        const rt = ROAD_TYPE_MAP.get(seg.typeId);
        if (rt) maxHalf = Math.max(maxHalf, getRoadHardHalfWidth(rt));
      }
      if (maxHalf > 0 && this.circleOverlapsObb(node.x, node.z, maxHalf, test, roadDelta)) {
        return { blocked: true, reason: 'Blocked: Road', code: 'road', clearance };
      }
    }

    // 4. Existing buildings / services / utilities exact OBB-vs-OBB check (with tiny inner epsilon)
    for (const rec of this.entries.values()) {
      if (rec.id === ignoreId) continue;
      if (this.obbOverlap(test, rec, structDelta)) {
        return { blocked: true, reason: 'Blocked: Building', code: 'building', clearance };
      }
    }

    return { blocked: false, reason: null, code: null, clearance };
  }

  // Validates a proposed road segment against map bounds, stacked duplicate road overlap, and buildings.
  // Clean T-junctions and X-crossings over roads & bridges over the river are intentionally permitted.
  checkRoadSegment(ax, az, bx, bz, typeId, options = {}) {
    const rt = ROAD_TYPE_MAP.get(typeId);
    if (!rt) return { blocked: true, reason: 'Blocked: Invalid', code: 'invalid' };
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) return { blocked: false, reason: null, code: null };

    const bound = CONFIG.PLAYABLE_HALF - 4;
    if (Math.abs(ax) > bound || Math.abs(az) > bound || Math.abs(bx) > bound || Math.abs(bz) > bound) {
      return { blocked: true, reason: 'Blocked: Edge', code: 'bounds' };
    }

    const ux = dx / len;
    const uz = dz / len;
    const newHalf = getRoadHardHalfWidth(rt);

    // Prevent double-stacked duplicate or nearly collinear overlapping road segments
    if (!options.skipRoadOverlap) {
      for (const seg of this.graph.segments.values()) {
        const na = this.graph.nodes.get(seg.startNodeId);
        const nb = this.graph.nodes.get(seg.endNodeId);
        if (!na || !nb) continue;
        const sdx = nb.x - na.x;
        const sdz = nb.z - na.z;
        const sLen = Math.hypot(sdx, sdz);
        if (sLen < 0.5) continue;
        const dot = Math.abs((ux * sdx + uz * sdz) / sLen);
        // Only treat nearly parallel segments (< ~18° apart) as potential stacked overlaps
        if (dot < 0.95) continue;

        const exRt = ROAD_TYPE_MAP.get(seg.typeId);
        const minSep = Math.max(2.0, (newHalf + getRoadHardHalfWidth(exRt)) * 0.62);
        // Project endpoints onto the existing segment to verify longitudinal overlap length
        const tA = ((ax - na.x) * sdx + (az - na.z) * sdz) / (sLen * sLen);
        const tB = ((bx - na.x) * sdx + (bz - na.z) * sdz) / (sLen * sLen);
        const o0 = Math.max(0, Math.min(tA, tB));
        const o1 = Math.min(1, Math.max(tA, tB));
        const overlapLen = (o1 - o0) * sLen;
        if (overlapLen < Math.min(len, sLen) * 0.35 && overlapLen < 6.0) continue;

        // Check lateral distance at the midpoint of the longitudinal overlap
        const oMid = (o0 + o1) * 0.5;
        const mx = na.x + sdx * oMid;
        const mz = na.z + sdz * oMid;
        const dSq = closestPointDistSqOnSegment(mx, mz, ax, az, bx, bz);
        if (dSq < minSep * minSep) {
          return { blocked: true, reason: 'Blocked: Overlap', code: 'road_overlap' };
        }
      }
    }

    // Exact road deck vs placed building OBB check (tiny inner epsilon, zero inflated AO margin)
    const roadDelta = options.delta ?? -ROAD_INNER_EPS;
    const roadHalfLen = Math.max(0.5, len * 0.5 - ROAD_INNER_EPS);
    _roadObb.x = (ax + bx) * 0.5;
    _roadObb.z = (az + bz) * 0.5;
    _roadObb.halfW = newHalf;
    _roadObb.halfD = roadHalfLen;
    _roadObb.yaw = Math.atan2(dx, dz);
    _roadObb.radius = Math.hypot(newHalf, roadHalfLen);

    for (const rec of this.entries.values()) {
      if (this.obbOverlap(_roadObb, rec, roadDelta)) {
        return { blocked: true, reason: 'Blocked: Building', code: 'building' };
      }
    }

    return { blocked: false, reason: null, code: null };
  }
}
