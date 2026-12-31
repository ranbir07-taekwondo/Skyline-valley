import * as THREE from "three";
import { CONFIG, GROWTH_CONFIG, LITERACY_CONFIG, ROAD_TYPE_MAP } from "./config";
import { getRiverSignedDist, getTerrainHeight, isPointOverWater } from "./terrain";
import { computeLotSeed } from "./buildings";

export class ZoningSystem {
  constructor(scene, graph, buildingFactory, spatial, iconFactory) {
    this.scene = scene;
    this.graph = graph;
    this.factory = buildingFactory;
    this.spatial = spatial;
    this.iconFactory = iconFactory;
    this.plots = new Map(); // id -> plot
    this.nextPlotId = 1;
    this.startCooldown = 0;
    this.plotLayer = new THREE.Group();
    this.buildingLayer = new THREE.Group();
    this.scene.add(this.plotLayer, this.buildingLayer);
    this.plotProxies = [];

    this.matEmpty = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
    this.matR = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
    this.matC = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
    this.matI = new THREE.MeshBasicMaterial({ color: 0xeab308, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
    this.plotGeo = new THREE.PlaneGeometry(11.4, 11.4);
    this.borderGeo = new THREE.EdgesGeometry(this.plotGeo);
    this.borderMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 });
  }

  generatePlotsForSegment(seg) {
    const type = ROAD_TYPE_MAP.get(seg.typeId);
    if (!type.zoneable || seg.crossesRiver || seg.length < 28) return;
    const a = this.graph.nodes.get(seg.startNodeId);
    const b = this.graph.nodes.get(seg.endNodeId);
    const dx = (b.x - a.x) / seg.length, dz = (b.z - a.z) / seg.length;
    const rx = -dz, rz = dx;
    const yaw = Math.atan2(dx, dz);

    const padEnd = Math.min(18, seg.length * 0.24);
    const usable = seg.length - padEnd * 2;
    const slotLen = 13.5;
    const count = Math.floor(usable / slotLen);
    if (count <= 0) return;
    const offsetLat = type.roadWidth / 2 + 6.8;

    for (let i = 0; i < count; i++) {
      const dist = padEnd + (i + 0.5) * (usable / count);
      const t = dist / seg.length;
      const bx = a.x + (b.x - a.x) * t;
      const bz = a.z + (b.z - a.z) * t;

      for (const side of [-1, 1]) {
        const px = bx + rx * offsetLat * side;
        const pz = bz + rz * offsetLat * side;
        if (getRiverSignedDist(px, pz) < 6) continue;
        let overlap = false;
        for (const ex of this.plots.values()) {
          if (Math.hypot(ex.x - px, ex.z - pz) < 10.5) { overlap = true; break; }
        }
        if (overlap) continue;
        let onRoad = false;
        for (const rs of this.graph.segments.values()) {
          const na = this.graph.nodes.get(rs.startNodeId), nb = this.graph.nodes.get(rs.endNodeId);
          if (!na || !nb) continue;
          const abx = nb.x - na.x, abz = nb.z - na.z;
          const proj = Math.max(0, Math.min(1, ((px - na.x) * abx + (pz - na.z) * abz) / (abx * abx + abz * abz)));
          const cx = na.x + abx * proj, cz = na.z + abz * proj;
          if (Math.hypot(px - cx, pz - cz) < ROAD_TYPE_MAP.get(rs.typeId).roadWidth * 0.55 + 4.0) {
            onRoad = true; break;
          }
        }
        if (onRoad) continue;

        const py = getTerrainHeight(px, pz) + 0.25;
        const id = this.nextPlotId++;
        const tile = new THREE.Mesh(this.plotGeo, this.matEmpty);
        tile.rotation.x = -Math.PI / 2;
        tile.rotation.z = -yaw;
        tile.position.set(px, py, pz);
        tile.userData.plotId = id;
        const border = new THREE.LineSegments(this.borderGeo, this.borderMat);
        tile.add(border);
        this.plotLayer.add(tile);
        this.plotProxies.push(tile);

        const facingYaw = Math.atan2(bx - px, bz - pz);
        this.plots.set(id, {
          id, segmentId: seg.id, x: px, y: py, z: pz, yaw: facingYaw,
          zone: null, state: 'empty', buildTimer: 0, upgradeTimer: 0,
          level: 1, tileMesh: tile, buildingMesh: null, spatialId: null,
          hasRoad: true, hasPower: true, hasWater: true, badgeSprite: null, badgeKind: null,
          seed: computeLotSeed(px, pz, `plot_${id}`),
        });
      }
    }
  }

  removePlotsForSegment(segmentId) {
    for (const [id, p] of Array.from(this.plots.entries())) {
      if (p.segmentId === segmentId) {
        this.clearBuilding(p);
        this.plotLayer.remove(p.tileMesh);
        this.plotProxies = this.plotProxies.filter((m) => m !== p.tileMesh);
        this.plots.delete(id);
      }
    }
  }

  setPlotVisibility(showEmpty) {
    for (const p of this.plots.values()) {
      p.tileMesh.visible = showEmpty ? (p.state !== 'built') : false;
    }
  }

  removeBadge(plot) {
    if (plot.badgeSprite) {
      if (plot.badgeSprite.parent) plot.badgeSprite.parent.remove(plot.badgeSprite);
      plot.badgeSprite = null;
    }
    plot.badgeKind = null;
  }

  clearBuilding(plot, keepMesh = false) {
    this.removeBadge(plot);
    if (plot.buildingMesh) {
      this.buildingLayer.remove(plot.buildingMesh);
      if (!keepMesh && this.factory && this.factory.disposeStructureMesh) {
        this.factory.disposeStructureMesh(plot.buildingMesh);
      }
      plot.buildingMesh = null;
    }
    if (plot.spatialId && this.spatial) {
      this.spatial.remove(plot.spatialId);
      plot.spatialId = null;
    }
    plot.state = 'empty';
    plot.buildTimer = 0;
    plot.upgradeTimer = 0;
    plot.level = 1;
  }

  paintPlot(plot, zoneType, instant = false) {
    if (zoneType === 'NONE') {
      this.clearBuilding(plot);
      plot.zone = null;
      plot.tileMesh.material = this.matEmpty;
      return true;
    }
    if (plot.zone === zoneType) return false;
    if (!instant && this.spatial) {
      const chk = this.spatial.checkPlacement(plot.x, plot.z, 5.2, 5.2, plot.yaw);
      if (chk.blocked && chk.code === 'building') return false;
    }
    this.clearBuilding(plot);
    plot.zone = zoneType;
    plot.tileMesh.material = zoneType === 'R' ? this.matR : zoneType === 'C' ? this.matC : this.matI;
    if (instant) {
      this.finishConstruction(plot, 1);
    }
    return true;
  }

  startConstruction(plot) {
    plot.state = 'constructing';
    plot.buildTimer = 0;
    const h = plot.zone === 'I' ? 5.2 : 6.2;
    const scaff = this.factory.createScaffolding(10.0, 10.0, h);
    scaff.position.set(plot.x, plot.y - 0.15, plot.z);
    scaff.rotation.y = plot.yaw;
    plot.buildingMesh = scaff;
    this.buildingLayer.add(scaff);
  }

  finishConstruction(plot, level = 1) {
    if (plot.buildingMesh) this.buildingLayer.remove(plot.buildingMesh);
    plot.state = 'built';
    plot.level = level;
    plot.upgradeTimer = 0;
    const b = this.factory.createBuilding(plot.zone, level, plot.seed);
    b.position.set(plot.x, plot.y - 0.18, plot.z);
    b.rotation.y = plot.yaw;
    b.userData.selectKind = 'plot';
    b.userData.selectId = plot.id;
    plot.buildingMesh = b;
    plot.badgeSprite = null;
    plot.badgeKind = null;
    plot.tileMesh.visible = false;
    this.buildingLayer.add(b);
    if (this.spatial) {
      if (plot.spatialId) this.spatial.remove(plot.spatialId);
      const rec = this.spatial.register({ kind: 'plot', x: plot.x, z: plot.z, halfW: 5.4, halfD: 5.4, yaw: plot.yaw, ref: plot });
      plot.spatialId = rec.id;
    }
  }

  refreshBadge(plot, hasPower, hasWater, hasRoad = true) {
    plot.hasRoad = hasRoad;
    plot.hasPower = hasPower;
    plot.hasWater = hasWater;
    const isActivePlot = Boolean(plot.zone) || plot.state === 'built' || plot.state === 'constructing';
    // Single crisp muted icon priority: Road > Power > Water
    const want = !isActivePlot ? null : !hasRoad ? 'road' : !hasPower ? 'power' : !hasWater ? 'water' : null;
    const yH = plot.state === 'empty'
      ? 3.2
      : plot.state === 'constructing'
        ? 7.2
        : (plot.level === 1 ? 8.4 : plot.level === 2 ? 16.5 : 31);
    if (want === plot.badgeKind) {
      if (plot.badgeSprite) {
        plot.badgeSprite.position.set(plot.x, plot.y + yH, plot.z);
      }
      return;
    }
    this.removeBadge(plot);
    plot.badgeKind = want;
    if (want && this.iconFactory) {
      const sp = this.iconFactory.createSprite(want, plot.y + yH);
      sp.position.set(plot.x, plot.y + yH, plot.z);
      this.buildingLayer.add(sp);
      plot.badgeSprite = sp;
    }
  }

  rebuildSlotMeshes(slot) {
    for (const p of this.plots.values()) {
      if (p.state !== 'built') continue;
      if (this.factory.getZoneSlot(p.zone, p.level) === slot) {
        const oldKind = p.badgeKind;
        const b = this.factory.createBuilding(p.zone, p.level, p.seed);
        b.position.set(p.x, p.y - 0.18, p.z);
        b.rotation.y = p.yaw;
        b.userData.selectKind = 'plot';
        b.userData.selectId = p.id;
        if (p.buildingMesh) this.buildingLayer.remove(p.buildingMesh);
        p.buildingMesh = b;
        p.badgeSprite = null;
        p.badgeKind = null;
        this.buildingLayer.add(b);
        if (oldKind) this.refreshBadge(p, p.hasPower, p.hasWater, p.hasRoad !== false);
      }
    }
  }

  getMetrics(taxRates = { occ: 8, biz: 9, mkt: 10 }, placedItems = [], cityState = null) {
    let pop = 0, jobsC = 0, jobsI = 0, builtR = 0, builtC = 0, builtI = 0;
    let occBase = 0, bizBase = 0, mktBase = 0;
    let eduCov = 0, healthCov = 0, policeCov = 0, fireCov = 0, techCov = 0, cultCov = 0, vipPull = 0;
    let powerGen = 0, waterGen = 0, pollution = 0;
    let happyBoostTotal = 0, greenOffsetGlobal = 0;
    let missingUtilCount = 0;
    let vipDirect = 0;
    const polluters = [];
    const greenBuffers = [];

    const unservedF = GROWTH_CONFIG.UNSERVED_FACTOR;

    for (const s of placedItems) {
      const def = s.def;
      const isUtilityOrNature = Boolean(
        def.powerMW || def.waterCap || def.requireRiver ||
        def.id === 'roundabout' || def.id === 'recycling_center' ||
        (def.cat === 'parks' && def.id !== 'sports_stadium')
      );
      const hasRoad = s.hasRoad !== false;
      const hasPower = s.hasPower !== false;
      const hasWater = s.hasWater !== false;
      const served = isUtilityOrNature ? true : (hasRoad && hasPower && hasWater);
      const eff = served ? 1 : unservedF;

      if (!served) missingUtilCount++;

      eduCov += (def.edu || 0) * eff;
      healthCov += (def.health || 0) * eff;
      policeCov += (def.police || 0) * eff;
      fireCov += (def.fire || 0) * eff;
      techCov += (def.tech || 0) * eff;
      cultCov += (def.culture || 0) * eff;
      vipPull += (def.vipBonus || 0) * eff;
      powerGen += def.powerMW || 0;
      waterGen += def.waterCap || 0;
      happyBoostTotal += (def.happyBoost || 0) * eff;
      if (def.pollution) {
        pollution += def.pollution * eff;
        polluters.push({ x: s.x, z: s.z, amount: def.pollution * eff });
      }
      if (def.pollutionOffset) {
        greenOffsetGlobal += def.pollutionOffset;
        greenBuffers.push({ x: s.x, z: s.z, radius: def.radius || 75, power: def.pollutionOffset });
      }
      mktBase += (def.marketingBase || 0) * eff;

      if (def.pop) {
        pop += Math.round(def.pop * eff);
        builtR++;
        occBase += (def.occBase || def.pop * 10) * eff;
        if (def.isVipHome && served) vipDirect += def.pop;
      }
      if (def.jobs) {
        if (def.id === 'factory' || def.id === 'workshop' || def.id === 'clean_tech_factory') {
          jobsI += Math.round(def.jobs * eff); builtI++; bizBase += (def.bizBase || 200) * eff;
        } else {
          jobsC += Math.round(def.jobs * eff); builtC++; bizBase += (def.bizBase || 150) * eff;
        }
      }
    }

    for (const p of this.plots.values()) {
      if (p.state !== 'built') continue;
      const mult = p.level === 1 ? 1 : p.level === 2 ? 2.2 : 4.2;
      const served = p.hasRoad !== false && p.hasPower !== false && p.hasWater !== false;
      if (!served) missingUtilCount++;
      const factor = served ? 1 : unservedF;
      if (p.zone === 'R') { builtR++; pop += Math.round(12 * mult * factor); occBase += 95 * mult * factor; }
      if (p.zone === 'C') { builtC++; jobsC += Math.round(10 * mult * factor); bizBase += 115 * mult * factor; mktBase += (p.level >= 2 ? 85 * mult : 30) * factor; }
      if (p.zone === 'I') {
        builtI++;
        jobsI += Math.round(14 * mult * factor);
        bizBase += 140 * mult * factor;
        const pAmt = 7 * mult * factor;
        pollution += pAmt;
        polluters.push({ x: p.x, z: p.z, amount: pAmt });
      }
    }

    // Extra proximity bonus when parks/forests sit close to factories or power plants
    let localPollutionAbsorbed = 0;
    for (let i = 0; i < polluters.length; i++) {
      const src = polluters[i];
      let cut = 0;
      for (let j = 0; j < greenBuffers.length; j++) {
        const gb = greenBuffers[j];
        const dist = Math.hypot(src.x - gb.x, src.z - gb.z);
        if (dist <= gb.radius) {
          cut += (1 - dist / gb.radius) * Math.min(src.amount, gb.power * 0.7);
        }
      }
      localPollutionAbsorbed += Math.min(src.amount * 0.65, cut);
    }

    // Collect residential homes once for spatial green-space and school/library reach checks
    const homes = [];
    for (const s of placedItems) {
      if (s.def.pop && s.hasPower && s.hasWater) homes.push({ x: s.x, z: s.z });
    }
    for (const p of this.plots.values()) {
      if (p.state === 'built' && p.zone === 'R') homes.push({ x: p.x, z: p.z });
    }

    // Extra local happiness synergy when parks/gardens/forests/stadiums sit near residential homes
    const greenHappySources = [];
    const eduSources = [];
    for (const s of placedItems) {
      if (s.def.happyBoost && s.def.happyBoost > 0) {
        greenHappySources.push({ x: s.x, z: s.z, radius: s.def.radius || 75, boost: s.def.happyBoost });
      }
      if (
        s.def.id === 'primary_school' ||
        s.def.id === 'high_school' ||
        s.def.id === 'college' ||
        s.def.id === 'university' ||
        s.def.id === 'library'
      ) {
        eduSources.push({ id: s.def.id, x: s.x, z: s.z, radius: s.def.radius || 95 });
      }
    }
    let localHappyBonus = 0;
    let greenReachPct = 0;
    if (greenHappySources.length > 0 && homes.length > 0) {
      let coveredHomes = 0;
      for (let i = 0; i < homes.length; i++) {
        const h = homes[i];
        let best = 0;
        for (let j = 0; j < greenHappySources.length; j++) {
          const gh = greenHappySources[j];
          const d = Math.hypot(h.x - gh.x, h.z - gh.z);
          if (d <= gh.radius) best = Math.max(best, (1 - d / gh.radius) * Math.max(0.5, gh.boost / 10));
        }
        coveredHomes += Math.min(1, best);
      }
      greenReachPct = Math.round((coveredHomes / homes.length) * 100);
      localHappyBonus = Math.min(12, Math.round((coveredHomes / homes.length) * 12));
    }

    let eduReachRatio = 0;
    let hasLibraryNearHome = false;
    if (eduSources.length > 0) {
      if (homes.length > 0) {
        let eduCovered = 0;
        for (let i = 0; i < homes.length; i++) {
          const h = homes[i];
          let best = 0;
          for (let j = 0; j < eduSources.length; j++) {
            const es = eduSources[j];
            const d = Math.hypot(h.x - es.x, h.z - es.z);
            if (d <= es.radius) {
              best = Math.max(best, Math.max(0.35, 1 - d / (es.radius * 1.15)));
              if (es.id === 'library') hasLibraryNearHome = true;
            }
          }
          eduCovered += Math.min(1, best);
        }
        eduReachRatio = Math.min(1, eduCovered / homes.length);
      } else {
        eduReachRatio = 0.6;
        hasLibraryNearHome = eduSources.some((es) => es.id === 'library');
      }
    }
    const eduReachPct = Math.round(eduReachRatio * 100);

    const adjustedPop = Math.max(0, Math.round(pop + (cityState ? cityState.migrationOffset : 0)));
    const powerNeed = Math.max(8, Math.round(adjustedPop * 0.2 + builtC * 3 + builtI * 4.5));
    const waterNeed = Math.max(8, Math.round(adjustedPop * 0.22 + builtC * 2.5 + builtI * 3.5));
    const powerRatio = Math.min(1.5, powerGen / powerNeed);
    const waterRatio = Math.min(1.5, waterGen / waterNeed);

    // Literacy rate driven by real School / College / University / Library capacity AND spatial reach to homes
    const eduTarget = Math.max(LITERACY_CONFIG.POP_FLOOR, adjustedPop) * LITERACY_CONFIG.EDU_PER_CAPITA_TARGET;
    const eduRatio = Math.min(1, eduCov / Math.max(1, eduTarget));
    const effEdu = homes.length > 0 ? (eduRatio * 0.45 + eduReachRatio * 0.55) : eduRatio * 0.7;
    const literacy = Math.max(
      LITERACY_CONFIG.BASELINE,
      Math.min(100, Math.round(LITERACY_CONFIG.BASELINE + effEdu * 74 + (hasLibraryNearHome ? LITERACY_CONFIG.LIBRARY_BONUS : 0)))
    );

    const vipShare = Math.min(0.32, (vipPull * 0.0022) + (cultCov * 0.001));
    const proShare = Math.min(0.32, (eduCov * 0.0032) + (cultCov * 0.0018));
    const midShare = Math.min(0.45, 0.18 + eduCov * 0.003 + healthCov * 0.002);
    const wShare = Math.max(0.15, 1 - vipShare - proShare - midShare);
    const sumS = wShare + midShare + proShare + vipShare;

    const wWorkers = Math.round((adjustedPop - vipDirect) * (wShare / sumS));
    const wMiddle = Math.round((adjustedPop - vipDirect) * (midShare / sumS));
    const wPro = Math.round((adjustedPop - vipDirect) * (proShare / sumS));
    const wVip = Math.max(0, adjustedPop - wWorkers - wMiddle - wPro);

    const wealthMult = (wWorkers * 1.0 + wMiddle * 1.45 + wPro * 2.2 + wVip * 4.5) / Math.max(1, adjustedPop);
    const occRev = Math.round((occBase * wealthMult) * (taxRates.occ / 8));
    const bizRev = Math.round(bizBase * (taxRates.biz / 9));
    const mktRev = Math.round((mktBase * (1 + vipShare * 1.6)) * (taxRates.mkt / 10));

    const serviceScore = Math.min(48, eduCov * 0.25 + healthCov * 0.25 + policeCov * 0.2 + fireCov * 0.15 + cultCov * 0.22 + techCov * 0.15);
    const greenHappyBonus = Math.min(16, happyBoostTotal * 0.5) + localHappyBonus;
    const mailHappyBonus = cityState && Number.isFinite(cityState.mailHappinessBonus)
      ? Math.max(-15, Math.min(25, cityState.mailHappinessBonus))
      : 0;
    const civicTrust = cityState && Number.isFinite(cityState.civicTrust)
      ? Math.max(0, Math.min(100, Math.round(cityState.civicTrust)))
      : 65;
    const trustHappyShift = (civicTrust - 65) * 0.14;
    const avgTax = (taxRates.occ + taxRates.biz + taxRates.mkt) / 3;
    const taxPenalty = Math.round((avgTax - (9 + serviceScore * 0.12)) * 2.4);
    const pollLevel = Math.max(0, Math.min(100, Math.round(pollution - techCov * 0.15 - greenOffsetGlobal * 0.45 - localPollutionAbsorbed)));
    const crimeRate = Math.max(2, Math.min(100, Math.round(18 + adjustedPop * 0.06 - policeCov * 0.65)));
    const techLevel = Math.max(15, Math.min(100, Math.round(35 + techCov * 0.9 - builtI * 2)));
    const powerPenalty = powerRatio < 1 ? (1 - powerRatio) * 32 : 0;
    const waterPenalty = waterRatio < 1 ? (1 - waterRatio) * 30 : 0;
    const utilPenalty = Math.min(28, missingUtilCount * 5);

    const happiness = Math.max(5, Math.min(100, Math.round(
      68 + serviceScore * 0.5 + greenHappyBonus + mailHappyBonus + trustHappyShift
      - Math.max(0, taxPenalty) + Math.min(12, -taxPenalty)
      - pollLevel * 0.4 - crimeRate * 0.25 - powerPenalty - waterPenalty - utilPenalty
    )));

    return {
      pop: adjustedPop, basePop: pop, jobsC, jobsI, builtR, builtC, builtI,
      wealth: { workers: wWorkers, middle: wMiddle, pro: wPro, vip: wVip },
      occRev, bizRev, mktRev, taxPerMin: occRev + bizRev + mktRev,
      taxPenalty, happiness, pollution: pollLevel, crime: crimeRate,
      powerGen, powerNeed, powerRatio, waterGen, waterNeed, waterRatio,
      tech: techLevel, literacy, eduCov, eduReachPct, greenReachPct,
      civicTrust, vipPull, serviceBonus: serviceScore, missingUtilCount,
    };
  }

  getDemand(metrics, cityState = null) {
    const trust = Number.isFinite(metrics.civicTrust)
      ? metrics.civicTrust
      : (cityState && Number.isFinite(cityState.civicTrust) ? cityState.civicTrust : 65);
    const moodBias = (metrics.happiness - 52) * 0.009;
    const trustBias = (trust - 65) * 0.003;
    const utilShortage =
      (metrics.powerRatio < 1 ? (1 - metrics.powerRatio) * 0.55 : 0) +
      (metrics.waterRatio < 1 ? (1 - metrics.waterRatio) * 0.55 : 0) +
      Math.min(0.28, (metrics.missingUtilCount || 0) * 0.06);
    const taxDrag = metrics.taxPenalty > 0 ? Math.min(0.32, metrics.taxPenalty * 0.015) : Math.max(-0.08, metrics.taxPenalty * 0.008);
    const greenPull = ((metrics.greenReachPct || 0) / 100) * 0.14;
    const eduPull = ((metrics.eduReachPct || 0) / 100) * 0.12;
    const litPull = ((metrics.literacy || 0) - 35) * 0.0022;
    const totalJobs = metrics.jobsC + metrics.jobsI;

    const r = Math.max(0.04, Math.min(1.0,
      0.66 + (totalJobs - metrics.pop * 0.85) * 0.015 + moodBias + trustBias + greenPull + eduPull - utilShortage - taxDrag
    ));
    const c = Math.max(0.04, Math.min(1.0,
      0.52 + (metrics.pop * 0.55 - metrics.jobsC) * 0.02 + moodBias * 0.8 + trustBias * 0.8 + litPull - utilShortage * 0.85 - taxDrag * 1.15
    ));
    const i = Math.max(0.04, Math.min(1.0,
      0.58 + (metrics.pop * 0.45 - metrics.jobsI) * 0.018 + moodBias * 0.4 + trustBias * 0.35 - utilShortage * 0.9 - taxDrag * 0.95
    ));
    return { R: r, C: c, I: i };
  }

  update(dt, demand, cityPop, vipPull, happiness, literacy, getAccessAt, onBuiltCallback) {
    this.startCooldown = Math.max(0, (this.startCooldown || 0) - dt);
    const buildDur = GROWTH_CONFIG.BUILD_DURATION_SEC;
    const decay = GROWTH_CONFIG.DECAY_RATE;

    for (const p of this.plots.values()) {
      if (!p.zone) continue;
      const cov = getAccessAt(p.x, p.z, p.yaw);
      const hasRoad = cov.road !== undefined ? Boolean(cov.road) : (p.hasRoad !== false);
      const hasPower = Boolean(cov.power);
      const hasWater = Boolean(cov.water);
      const connected = hasRoad && hasPower && hasWater;
      this.refreshBadge(p, hasPower, hasWater, hasRoad);

      if (p.state === 'empty') {
        const canStart = connected &&
          demand[p.zone] >= GROWTH_CONFIG.STAGE0_DEMAND_MIN &&
          happiness >= GROWTH_CONFIG.STAGE0_HAPPY_MIN;
        if (!canStart) {
          p.upgradeTimer = Math.max(0, p.upgradeTimer - dt * decay);
          continue;
        }
        p.upgradeTimer += dt;
        const reqSec = GROWTH_CONFIG.STAGE0_SUSTAIN_SEC + (p.seed % GROWTH_CONFIG.STAGE0_JITTER_SEC);
        if (p.upgradeTimer >= reqSec && this.startCooldown <= 0) {
          if (this.spatial && this.spatial.checkPlacement(p.x, p.z, 5.0, 5.0, p.yaw).blocked) continue;
          p.upgradeTimer = 0;
          this.startCooldown = GROWTH_CONFIG.START_COOLDOWN_SEC;
          this.startConstruction(p);
        }
      } else if (p.state === 'constructing') {
        if (!connected) continue; // Pause construction without road, power & water
        p.buildTimer += dt;
        if (p.buildingMesh) {
          const s = Math.min(1, 0.25 + (p.buildTimer / buildDur) * 0.75);
          p.buildingMesh.scale.set(1, s, 1);
        }
        if (p.buildTimer >= buildDur) {
          this.finishConstruction(p, 1);
          this.refreshBadge(p, hasPower, hasWater, hasRoad);
          if (onBuiltCallback) onBuiltCallback(p);
        }
      } else if (p.state === 'built') {
        if (!connected) {
          p.upgradeTimer = Math.max(0, p.upgradeTimer - dt * decay);
          continue;
        }
        const canLv2 = p.level === 1 &&
          cityPop >= GROWTH_CONFIG.STAGE1_POP_MIN &&
          happiness >= GROWTH_CONFIG.STAGE1_HAPPY_MIN &&
          demand[p.zone] >= GROWTH_CONFIG.STAGE1_DEMAND_MIN;
        const canLv3 = p.level === 2 &&
          cityPop >= GROWTH_CONFIG.STAGE2_POP_MIN &&
          happiness >= GROWTH_CONFIG.STAGE2_HAPPY_MIN &&
          demand[p.zone] >= GROWTH_CONFIG.STAGE2_DEMAND_MIN &&
          (literacy >= GROWTH_CONFIG.STAGE2_LITERACY_MIN || vipPull >= GROWTH_CONFIG.STAGE2_VIP_MIN);
        if (canLv2 || canLv3) {
          p.upgradeTimer += dt;
          const reqSec = p.level === 1
            ? GROWTH_CONFIG.STAGE1_SUSTAIN_SEC + (p.seed % GROWTH_CONFIG.STAGE1_JITTER_SEC)
            : GROWTH_CONFIG.STAGE2_SUSTAIN_SEC + (p.seed % GROWTH_CONFIG.STAGE2_JITTER_SEC);
          if (p.upgradeTimer >= reqSec) {
            this.finishConstruction(p, p.level + 1);
            this.refreshBadge(p, hasPower, hasWater, hasRoad);
            if (onBuiltCallback) onBuiltCallback(p);
          }
        } else {
          p.upgradeTimer = Math.max(0, p.upgradeTimer - dt * decay);
        }
      }
    }
  }
}
