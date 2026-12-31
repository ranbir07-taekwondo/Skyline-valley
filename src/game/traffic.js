import * as THREE from "three";
import { CONFIG, IS_SOFTWARE_GL, ROAD_TYPE_MAP, _mat4, _quat, _v3a, _v3b } from "./config";
const _carShadowEuler = new THREE.Euler(0, 0, 0, 'YXZ');

export class VehicleFactory {
  constructor(assetManager = null) {
    this.assets = assetManager;
    this.paintMats = [0xe8edf2, 0xc8d0d8, 0x364a63, 0x8e2f2f, 0x2f5a44, 0x2b3038, 0xbfa36f, 0x3c6ea8, 0xd46a2c]
      .map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.32, metalness: 0.45 }));
    this.busMat = new THREE.MeshStandardMaterial({ color: 0x1d68c4, roughness: 0.3, metalness: 0.3 });
    this.tramMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.25, metalness: 0.5 });
    this.glass = new THREE.MeshStandardMaterial({ color: 0x1e2e40, roughness: 0.12, metalness: 0.82 });
    this.tire = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.92 });
    this.rim = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.85 });
    this.head = new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xffe49c, emissiveIntensity: 0.4 });
    this.tail = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xef4444, emissiveIntensity: 0.4 });
    this.headBeamMat = new THREE.MeshBasicMaterial({
      color: 0xffe8a6, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.beamGeo = new THREE.PlaneGeometry(1.9, 6.2);
    this.beamGeo.rotateX(-Math.PI / 2);
    this.boxW = new THREE.MeshStandardMaterial({ color: 0xe8eaed, roughness: 0.5, metalness: 0.1 });

    // Shared Geometries across ALL vehicles (huge mobile anti-lag win!)
    this.wGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 8); this.wGeo.rotateZ(Math.PI / 2);
    this.lGeo = new THREE.BoxGeometry(0.32, 0.18, 0.08);
    this.gSedanHull = new THREE.BoxGeometry(1.86, 0.62, 4.35);
    this.gSedanCab = new THREE.BoxGeometry(1.66, 0.56, 2.15);
    this.gSedanGlass = new THREE.BoxGeometry(1.7, 0.4, 1.98);
    this.gSuvHull = new THREE.BoxGeometry(1.94, 0.76, 4.55);
    this.gSuvCab = new THREE.BoxGeometry(1.78, 0.72, 2.95);
    this.gSuvGlass = new THREE.BoxGeometry(1.82, 0.46, 2.68);
    this.gTrkCab = new THREE.BoxGeometry(2.05, 1.85, 2.0);
    this.gTrkCargo = new THREE.BoxGeometry(2.2, 2.35, 4.3);
    this.gTrkWs = new THREE.BoxGeometry(1.88, 0.72, 0.14);
    this.gBusBody = new THREE.BoxGeometry(2.45, 2.55, 9.6);
    this.gBusWin = new THREE.BoxGeometry(2.5, 0.95, 8.6);
    this.gBusStripe = new THREE.BoxGeometry(2.52, 0.42, 9.65);
    this.gTramCar = new THREE.BoxGeometry(2.35, 2.75, 6.2);
    this.gTramWin = new THREE.BoxGeometry(2.4, 1.2, 5.4);
    this.gTramJoint = new THREE.BoxGeometry(1.9, 2.4, 1.1);
    this.gTramPanto = new THREE.BoxGeometry(0.15, 1.2, 0.9);
  }

  setDusk(k) {
    this.head.emissiveIntensity = 0.4 + k * 2.8;
    this.tail.emissiveIntensity = 0.4 + k * 2.2;
    this.headBeamMat.opacity = k * 0.24;
  }

  create(kindIndex = 0, forceType = null) {
    const type = forceType || (kindIndex % 4 === 3 ? 'truck' : kindIndex % 4 === 1 ? 'suv' : 'sedan');
    const slot = type === 'bus' ? 'bus' : (type === 'sedan' || type === 'suv') ? 'car' : null;
    if (slot && this.assets && this.assets.has(slot)) {
      return { mesh: this.assets.clone(slot, type === 'bus' ? 9.5 : 4.5), length: type === 'bus' ? 10.0 : 4.6, kind: type };
    }

    const g = new THREE.Group();
    const wheels = (hw, fz, rz, s = 1) => {
      for (const sx of [-1, 1]) {
        for (const zz of [fz, rz]) {
          const w = new THREE.Mesh(this.wGeo, this.tire);
          w.position.set(sx * hw, 0.36 * s, zz); w.scale.setScalar(s); g.add(w);
        }
      }
    };
    const lights = (hw, fz, rz, y) => {
      for (const sx of [-1, 1]) {
        const hl = new THREE.Mesh(this.lGeo, this.head); hl.position.set(sx * hw, y, fz);
        const tl = new THREE.Mesh(this.lGeo, this.tail); tl.position.set(sx * hw, y, rz);
        g.add(hl, tl);
      }
      const beam = new THREE.Mesh(this.beamGeo, this.headBeamMat);
      beam.position.set(0, 0.14, fz + 3.0);
      g.add(beam);
    };

    if (type === 'bus') {
      const body = new THREE.Mesh(this.gBusBody, this.busMat);
      body.position.y = 1.65; body.castShadow = !IS_SOFTWARE_GL; g.add(body);
      const win = new THREE.Mesh(this.gBusWin, this.glass); win.position.y = 2.15; g.add(win);
      const stripe = new THREE.Mesh(this.gBusStripe, this.boxW); stripe.position.y = 1.2; g.add(stripe);
      wheels(1.18, 3.1, -3.1, 1.25); lights(0.85, 4.82, -4.82, 0.85);
      return { mesh: g, length: 10.0, kind: 'bus' };
    }
    if (type === 'tram') {
      const car1 = new THREE.Mesh(this.gTramCar, this.tramMat); car1.position.set(0, 1.75, 3.4); car1.castShadow = !IS_SOFTWARE_GL;
      const car2 = new THREE.Mesh(this.gTramCar, this.tramMat); car2.position.set(0, 1.75, -3.4); car2.castShadow = !IS_SOFTWARE_GL;
      const win1 = new THREE.Mesh(this.gTramWin, this.glass); win1.position.set(0, 2.15, 3.4);
      const win2 = new THREE.Mesh(this.gTramWin, this.glass); win2.position.set(0, 2.15, -3.4);
      const joint = new THREE.Mesh(this.gTramJoint, this.tire); joint.position.set(0, 1.65, 0);
      const panto = new THREE.Mesh(this.gTramPanto, this.rim); panto.position.set(0, 3.5, 2.5);
      g.add(car1, car2, win1, win2, joint, panto);
      lights(0.75, 6.52, -6.52, 0.9);
      return { mesh: g, length: 13.4, kind: 'tram' };
    }

    const pMat = this.paintMats[kindIndex % this.paintMats.length];
    if (type === 'truck') {
      const cab = new THREE.Mesh(this.gTrkCab, pMat); cab.position.set(0, 1.38, 1.95); cab.castShadow = !IS_SOFTWARE_GL;
      const cargo = new THREE.Mesh(this.gTrkCargo, this.boxW); cargo.position.set(0, 1.72, -1.25); cargo.castShadow = !IS_SOFTWARE_GL;
      const ws = new THREE.Mesh(this.gTrkWs, this.glass); ws.position.set(0, 1.72, 2.94);
      g.add(cab, cargo, ws); wheels(1.02, 2.0, -2.1, 1.15); lights(0.76, 2.98, -3.42, 0.92);
      return { mesh: g, length: 6.8, kind: 'truck' };
    }
    if (type === 'suv') {
      const hull = new THREE.Mesh(this.gSuvHull, pMat); hull.position.y = 0.78; hull.castShadow = !IS_SOFTWARE_GL;
      const cab = new THREE.Mesh(this.gSuvCab, pMat); cab.position.set(0, 1.48, -0.28); cab.castShadow = !IS_SOFTWARE_GL;
      const gl = new THREE.Mesh(this.gSuvGlass, this.glass); gl.position.set(0, 1.45, -0.24);
      g.add(hull, cab, gl); wheels(0.96, 1.38, -1.38); lights(0.68, 2.28, -2.28, 0.84);
      return { mesh: g, length: 4.8, kind: 'suv' };
    }
    const hull = new THREE.Mesh(this.gSedanHull, pMat); hull.position.y = 0.66; hull.castShadow = !IS_SOFTWARE_GL;
    const cab = new THREE.Mesh(this.gSedanCab, pMat); cab.position.set(0, 1.24, -0.22); cab.castShadow = !IS_SOFTWARE_GL;
    const gl = new THREE.Mesh(this.gSedanGlass, this.glass); gl.position.set(0, 1.22, -0.22);
    g.add(hull, cab, gl); wheels(0.92, 1.34, -1.34); lights(0.66, 2.18, -2.18, 0.72);
    return { mesh: g, length: 4.5, kind: 'sedan' };
  }
}

export class TrafficAndCitizens {
  constructor(scene, graph, assetManager = null, textures = null) {
    this.scene = scene;
    this.graph = graph;
    this.vFactory = new VehicleFactory(assetManager);
    this.vehicles = [];
    this.pedestrians = [];
    this.trainGroup = null;
    this.trainT = 0;
    this.trainOrigin = null;
    this.vLayer = new THREE.Group();
    this.pLayer = new THREE.Group();
    this.scene.add(this.vLayer, this.pLayer);
    this.spawnTimer = 0;
    this.pedSpawnTimer = 0;
    this.vCounter = 0;
    this.maxCars = CONFIG.MAX_VEHICLES;
    this.maxPeds = CONFIG.MAX_PEDESTRIANS;

    // Single draw-call radial contact-shadow pads underneath ALL vehicles (grounded driving feel!)
    this.carShadowMesh = null;
    if (textures && textures.getContactShadowTexture) {
      const shCap = Math.max(64, this.maxCars + 16);
      const shGeo = new THREE.PlaneGeometry(1, 1);
      shGeo.rotateX(-Math.PI / 2);
      const shMat = new THREE.MeshBasicMaterial({
        map: textures.getContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.62,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      this.carShadowMesh = new THREE.InstancedMesh(shGeo, shMat, shCap);
      this.carShadowMesh.count = 0;
      this.carShadowMesh.frustumCulled = false;
      this.carShadowMesh.renderOrder = 2;
      this.scene.add(this.carShadowMesh);
    }

    // Shared pedestrian geometries & materials (mobile anti-lag!)
    this.pedTorsoGeo = new THREE.CylinderGeometry(0.16, 0.18, 0.72, 6);
    this.pedHeadGeo = new THREE.SphereGeometry(0.15, 6, 5);
    this.pedLegsGeo = new THREE.BoxGeometry(0.24, 0.58, 0.16);
    this.pedHeadMat = new THREE.MeshStandardMaterial({ color: 0xe6c3a5, roughness: 0.8 });
    this.pedLegsMat = new THREE.MeshStandardMaterial({ color: 0x26323d, roughness: 0.9 });
    this.pedShirtMats = [0xe11d48, 0x2563eb, 0x059669, 0xd97706, 0x7c3aed, 0xf8fafc, 0x334155]
      .map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85 }));
  }

  syncVehicleShadows() {
    if (!this.carShadowMesh) return;
    const cap = this.carShadowMesh.instanceMatrix.count;
    const n = Math.min(this.vehicles.length, cap);
    for (let i = 0; i < n; i++) {
      const v = this.vehicles[i];
      const w = v.kind === 'bus' || v.kind === 'tram' ? 3.4 : v.kind === 'truck' ? 3.1 : 2.65;
      const l = v.length + 1.1;
      _v3a.set(v.curX || 0, (v.curY || 0) + 0.065, v.curZ || 0);
      _carShadowEuler.set(-(v.curPitch || 0), v.curYaw || 0, 0);
      _quat.setFromEuler(_carShadowEuler);
      _v3b.set(w, 1, l);
      _mat4.compose(_v3a, _quat, _v3b);
      this.carShadowMesh.setMatrixAt(i, _mat4);
    }
    this.carShadowMesh.count = n;
    this.carShadowMesh.instanceMatrix.needsUpdate = true;
  }

  getLaneLat(type, laneIndex, direction) {
    const lpd = Math.max(1, type.lanes / 2);
    const usable = (type.roadWidth - type.sidewalkWidth * 2 - type.medianWidth) / 2;
    const off = type.medianWidth / 2 + (usable / lpd) * (laneIndex + 0.5);
    return direction === 1 ? off : -off;
  }

  rebuildVehicleSlot(slot) {
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const match = (slot === 'bus' && v.kind === 'bus') || (slot === 'car' && (v.kind === 'sedan' || v.kind === 'suv'));
      if (!match) continue;
      const built = this.vFactory.create(i, v.kind);
      this.vLayer.remove(v.mesh);
      v.mesh = built.mesh;
      v.length = built.length;
      this.vLayer.add(v.mesh);
      const seg = this.graph.segments.get(v.segmentId);
      if (seg) this.positionVehicle(v, seg);
    }
  }

  spawnVehicle(segId = null, forceType = null) {
    const segs = Array.from(this.graph.segments.values()).filter((s) => s.typeId !== 'train_track');
    if (!segs.length) return false;
    const seg = segId ? this.graph.segments.get(segId) : segs[Math.floor(Math.random() * segs.length)];
    if (!seg || seg.typeId === 'train_track' || seg.length < 12) return false;
    const type = ROAD_TYPE_MAP.get(seg.typeId);
    const dir = Math.random() < 0.5 ? 1 : -1;
    const lane = Math.floor(Math.random() * Math.max(1, type.lanes / 2));
    const t = 0.14 + Math.random() * 0.72;
    const built = this.vFactory.create(this.vCounter++, forceType);
    const v = {
      segmentId: seg.id, direction: dir, laneIndex: lane, t,
      speedFactor: 0.88 + Math.random() * 0.2, length: built.length, kind: built.kind, mesh: built.mesh,
      curYaw: null, curPitch: 0, curX: null, curY: null, curZ: null,
    };
    this.vehicles.push(v);
    this.vLayer.add(v.mesh);
    this.positionVehicle(v, seg, 1);
    return true;
  }

  spawnPedestrian() {
    const swSegs = Array.from(this.graph.segments.values()).filter((s) => ROAD_TYPE_MAP.get(s.typeId).sidewalkWidth > 0 && !s.crossesRiver);
    if (!swSegs.length) return;
    const seg = swSegs[Math.floor(Math.random() * swSegs.length)];
    const g = new THREE.Group();
    const torso = new THREE.Mesh(this.pedTorsoGeo, this.pedShirtMats[Math.floor(Math.random() * this.pedShirtMats.length)]);
    torso.position.y = 0.92;
    const head = new THREE.Mesh(this.pedHeadGeo, this.pedHeadMat);
    head.position.y = 1.44;
    const legs = new THREE.Mesh(this.pedLegsGeo, this.pedLegsMat);
    legs.position.y = 0.29;
    g.add(legs, torso, head);
    this.pLayer.add(g);
    this.pedestrians.push({
      segmentId: seg.id, side: Math.random() < 0.5 ? 1 : -1, dir: Math.random() < 0.5 ? 1 : -1,
      t: Math.random(), speed: 1.5 + Math.random() * 0.9, phase: Math.random() * Math.PI * 2, mesh: g,
    });
  }

  spawnExpressTrain(x, y, z, yaw) {
    if (this.trainGroup) this.scene.remove(this.trainGroup);
    this.trainOrigin = { x, y: y + 0.85, z, yaw };
    const tg = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.45 });
    const stripe = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.3 });
    const win = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15, metalness: 0.85 });
    for (let i = -1; i <= 1; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.5, 2.2), mat); c.position.set(i * 11.2, 1.35, 4.9); c.castShadow = !IS_SOFTWARE_GL;
      const st = new THREE.Mesh(new THREE.BoxGeometry(10.55, 0.35, 2.26), stripe); st.position.set(i * 11.2, 0.95, 4.9);
      const wn = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.72, 2.28), win); wn.position.set(i * 11.2, 1.72, 4.9);
      tg.add(c, st, wn);
    }
    this.trainGroup = tg;
    this.scene.add(tg);
  }

  positionVehicle(v, seg, dt = 1) {
    const type = ROAD_TYPE_MAP.get(seg.typeId);
    const a = this.graph.nodes.get(seg.startNodeId), b = this.graph.nodes.get(seg.endNodeId);
    if (!a || !b) return;
    const dx = (b.x - a.x) / seg.length, dz = (b.z - a.z) / seg.length;
    const rx = -dz, rz = dx;
    const lat = this.getLaneLat(type, v.laneIndex, v.direction);
    const tx = a.x + (b.x - a.x) * v.t + rx * lat;
    const tz = a.z + (b.z - a.z) * v.t + rz * lat;
    const ty = this.graph.getSegmentElevation(seg, v.t) + 0.01;
    const dtS = 0.025 * v.direction;
    const tN = Math.max(0, Math.min(1, v.t + dtS));
    const targetPitch = Math.abs(tN - v.t) * seg.length > 0.01 ? Math.atan2(this.graph.getSegmentElevation(seg, tN) - (ty - 0.01), Math.abs(tN - v.t) * seg.length) : 0;
    const targetYaw = Math.atan2(dx * v.direction, dz * v.direction);

    if (v.curYaw === null || dt >= 1) {
      v.curX = tx; v.curY = ty; v.curZ = tz;
      v.curYaw = targetYaw;
      v.curPitch = targetPitch;
    } else {
      const pK = 1 - Math.exp(-11.0 * dt);
      const yK = 1 - Math.exp(-9.5 * dt);
      v.curX += (tx - v.curX) * pK;
      v.curY += (ty - v.curY) * pK;
      v.curZ += (tz - v.curZ) * pK;
      let dYaw = targetYaw - v.curYaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      v.curYaw += dYaw * yK;
      v.curPitch += (targetPitch - v.curPitch) * yK;
    }

    v.mesh.position.set(v.curX, v.curY, v.curZ);
    v.mesh.rotation.order = 'YXZ';
    v.mesh.rotation.set(-v.curPitch, v.curYaw, 0);
  }

  removeOnSegment(segId) {
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      if (this.vehicles[i].segmentId === segId) { this.vLayer.remove(this.vehicles[i].mesh); this.vehicles.splice(i, 1); }
    }
    for (let i = this.pedestrians.length - 1; i >= 0; i--) {
      if (this.pedestrians[i].segmentId === segId) { this.pLayer.remove(this.pedestrians[i].mesh); this.pedestrians.splice(i, 1); }
    }
  }

  update(dt, simSpeed, cityPop) {
    const rawDt = Math.min(Math.max(0, dt || 0), 0.05);
    const speed = Math.max(0, Math.min(3, simSpeed || 0));
    if (speed === 0) {
      this.syncVehicleShadows();
      return;
    }

    const totalSimDt = rawDt * speed;
    const targetCars = Math.min(this.maxCars, Math.floor(this.graph.getTotalLength() / 42 + cityPop * 0.06));
    this.spawnTimer += totalSimDt;
    if (this.vehicles.length < targetCars && this.spawnTimer > 0.7) { this.spawnTimer = 0; this.spawnVehicle(); }

    const targetPeds = Math.min(this.maxPeds, Math.max(8, Math.floor(cityPop * 0.2)));
    this.pedSpawnTimer += totalSimDt;
    if (this.pedestrians.length < targetPeds && this.pedSpawnTimer > 0.6) { this.pedSpawnTimer = 0; this.spawnPedestrian(); }

    const maxStep = 0.05;
    const steps = Math.max(1, Math.ceil(totalSimDt / maxStep));
    const subDt = totalSimDt / steps;
    const nowBob = performance.now() * 0.008;

    for (let step = 0; step < steps; step++) {
      for (let i = this.vehicles.length - 1; i >= 0; i--) {
        const v = this.vehicles[i];
        let seg = this.graph.segments.get(v.segmentId);
        if (!seg) { this.vLayer.remove(v.mesh); this.vehicles.splice(i, 1); continue; }
        let spd = ROAD_TYPE_MAP.get(seg.typeId).speedMs * v.speedFactor;
        if (v.kind === 'bus' || v.kind === 'tram') spd *= 0.78;
        for (let j = 0; j < this.vehicles.length; j++) {
          if (i === j) continue;
          const o = this.vehicles[j];
          if (o.segmentId === v.segmentId && o.direction === v.direction && o.laneIndex === v.laneIndex) {
            const gap = (o.t - v.t) * v.direction * seg.length;
            const safe = (v.length + o.length) * 0.5 + 6.0;
            if (gap > 0 && gap < safe) spd *= Math.max(0.08, (gap - 2.0) / safe);
          }
        }
        v.t += ((spd * subDt) / seg.length) * v.direction;
        if (v.t >= 1 || v.t <= 0) {
          const nid = v.t >= 1 ? seg.endNodeId : seg.startNodeId;
          const node = this.graph.nodes.get(nid);
          const opts = node
            ? node.connectedSegmentIds.filter((x) => {
              if (x === seg.id) return false;
              const cand = this.graph.segments.get(x);
              return cand && cand.typeId !== 'train_track';
            })
            : [];
          const nextId = opts.length ? opts[Math.floor(Math.random() * opts.length)] : seg.id;
          const nextSeg = this.graph.segments.get(nextId) || seg;
          v.segmentId = nextSeg.id;
          v.laneIndex = Math.min(v.laneIndex, Math.max(1, ROAD_TYPE_MAP.get(nextSeg.typeId).lanes / 2) - 1);
          if (nextSeg.startNodeId === nid) { v.direction = 1; v.t = 0.02; } else { v.direction = -1; v.t = 0.98; }
          seg = nextSeg;
        }
        this.positionVehicle(v, seg, subDt);
      }

      for (let i = this.pedestrians.length - 1; i >= 0; i--) {
        const p = this.pedestrians[i];
        const seg = this.graph.segments.get(p.segmentId);
        if (!seg) { this.pLayer.remove(p.mesh); this.pedestrians.splice(i, 1); continue; }
        const type = ROAD_TYPE_MAP.get(seg.typeId);
        const a = this.graph.nodes.get(seg.startNodeId), b = this.graph.nodes.get(seg.endNodeId);
        p.t += (p.speed * subDt / seg.length) * p.dir;
        if (p.t >= 0.94 || p.t <= 0.06) p.dir *= -1;
        const dx = (b.x - a.x) / seg.length, dz = (b.z - a.z) / seg.length;
        const rx = -dz, rz = dx;
        const lat = (type.roadWidth / 2 - type.sidewalkWidth * 0.5) * p.side;
        const bob = Math.abs(Math.sin(nowBob + p.phase)) * 0.08;
        p.mesh.position.set(a.x + (b.x - a.x) * p.t + rx * lat, this.graph.getSegmentElevation(seg, p.t) + bob, a.z + (b.z - a.z) * p.t + rz * lat);
      }

      if (this.trainGroup && this.trainOrigin) {
        this.trainT = (this.trainT + subDt * 0.14) % 1;
        const offset = (this.trainT - 0.5) * 110;
        this.trainGroup.position.set(
          this.trainOrigin.x + Math.cos(-this.trainOrigin.yaw) * offset,
          this.trainOrigin.y,
          this.trainOrigin.z + Math.sin(-this.trainOrigin.yaw) * offset
        );
        this.trainGroup.rotation.y = this.trainOrigin.yaw;
      }
    }
    this.syncVehicleShadows();
  }
}
