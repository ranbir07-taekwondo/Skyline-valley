import * as THREE from "three";
import type { CatalogItemDef, GlbSlotDef, RoadTypeDef } from "./types";

export const CONFIG = {
  STARTING_BUDGET: 65000,
  REFUND_RATIO: 0.5,
  SNAP_RADIUS: 9.0,
  ROAD_GRID_SIZE: 2.0,
  ROAD_SPLIT_MIN_DIST: 5.5,
  MIN_ROAD_LENGTH: 6.0,
  EDGE_PAN_MARGIN: 0.15,
  EDGE_PAN_SPEED: 135,
  WATER_Y: -1.35,
  TERRAIN_SIZE: 1200,
  PLAYABLE_HALF: 255,
  TERRAIN_SEGMENTS: 156,
  MAX_VEHICLES: 48,
  MAX_PEDESTRIANS: 56,
  SHADOW_BOUND: 220,
  ZONE_COST: { R: 25, C: 35, I: 40, NONE: 0 } as Record<string, number>,
};

export const SIM_CONFIG = {
  MAX_FRAME_DT: 0.05,        // Clamp raw frame dt so tab resumes never spike sim
  MAX_SIM_STEP_DT: 0.05,     // Sub-step cap for zoning & traffic at 2x/3x speed
  FIXED_ECON_STEP: 2.0,      // Fixed economy interval in simulation seconds
  HUD_MIN_INTERVAL_MS: 250,  // Throttle passive HUD DOM pushes (~4 Hz max on mobile)
  DEFAULT_CIVIC_TRUST: 65,
};

export const GROWTH_CONFIG = {
  ROAD_ACCESS_CLEARANCE: 10.5, // Max edge-to-road-edge distance (m) for road frontage
  STAGE0_DEMAND_MIN: 0.25,     // Minimum R/C/I demand to start developing an empty lot
  STAGE0_HAPPY_MIN: 42,        // Minimum happiness to start building
  STAGE0_SUSTAIN_SEC: 18,      // Sustained seconds at Stage 0 before construction starts
  STAGE0_JITTER_SEC: 14,       // Per-lot organic stagger
  BUILD_DURATION_SEC: 14,      // Visible scaffolding duration before Stage 1 completes
  START_COOLDOWN_SEC: 4.5,     // Min gap between starting new constructions citywide
  STAGE1_POP_MIN: 75,          // Minimum city pop for Mid-Rise evolution
  STAGE1_DEMAND_MIN: 0.42,     // Minimum demand for Stage 1 -> Stage 2
  STAGE1_HAPPY_MIN: 58,        // Minimum happiness for Stage 1 -> Stage 2
  STAGE1_SUSTAIN_SEC: 65,      // Sustained seconds before Mid-Rise upgrade
  STAGE1_JITTER_SEC: 25,
  STAGE2_POP_MIN: 200,         // Minimum city pop for High-Rise towers
  STAGE2_DEMAND_MIN: 0.56,     // Minimum demand for Stage 2 -> Stage 3
  STAGE2_HAPPY_MIN: 68,        // Minimum happiness for Stage 2 -> Stage 3
  STAGE2_LITERACY_MIN: 42,     // Literacy or VIP pull threshold for High-Rise towers
  STAGE2_VIP_MIN: 28,
  STAGE2_SUSTAIN_SEC: 130,     // Sustained seconds before High-Rise upgrade
  STAGE2_JITTER_SEC: 40,
  DECAY_RATE: 0.35,            // Gentle timer decay when thresholds dip
  UNSERVED_FACTOR: 0.15,       // Stalled low occupancy / tax factor when missing road/power/water
};

export const MILESTONES = [
  { level: 1, name: 'Hamlet', reqPop: 0, reqXp: 0, reward: 0 },
  { level: 2, name: 'Bus Transit', reqPop: 65, reqXp: 140, reward: 14000 },
  { level: 3, name: 'Tram Network', reqPop: 190, reqXp: 360, reward: 28000 },
  { level: 4, name: 'Rail Hub', reqPop: 380, reqXp: 700, reward: 52000 },
];

export const TRANSIT_ITEMS = [
  { id: 'bus_stop', name: 'Bus Stop', unlockLevel: 2, cost: 1800, upkeep: 45, meta: 'Spawns 3D City Bus' },
  { id: 'tram_stop', name: 'Tram Stop', unlockLevel: 3, cost: 4200, upkeep: 95, meta: 'Spawns 3D Tram' },
  { id: 'train_station', name: 'Train Station', unlockLevel: 4, cost: 14000, upkeep: 260, meta: 'Passenger Rail Line' },
];

export const IS_SOFTWARE_GL = (() => {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
})();

// Reusable math helpers (zero per-frame GC allocation)
export const _v3a = new THREE.Vector3();
export const _v3b = new THREE.Vector3();
export const _v3c = new THREE.Vector3();
export const _quat = new THREE.Quaternion();
export const _mat4 = new THREE.Matrix4();
export const _color = new THREE.Color();
export const _yAxis = new THREE.Vector3(0, 1, 0);

/* =========================================================================
   2. ALL 7 ROAD TYPES (Multi-Layer PBR + Upkeep + Crosswalks/Signals)
   ========================================================================= */
export const ROAD_TYPES = [
  { id: 'mud', name: 'Mud Road', lanes: 2, roadWidth: 7.0, sidewalkWidth: 0, medianWidth: 0, medianStyle: 'none', hasCurb: false, hasGuardrail: false, hasCrosswalk: false, lampStyle: 'none', lampSpacing: 0, deckHeight: 0.08, bridgeHeight: 2.3, speedKmh: 30, speedMs: 8.3, costPerMeter: 18, upkeepPer100m: 8, zoneable: true, textureKind: 'mud', roughness: 0.96 },
  { id: 'asphalt', name: 'Pitch / Asphalt', lanes: 2, roadWidth: 8.6, sidewalkWidth: 0, medianWidth: 0, medianStyle: 'none', hasCurb: false, hasGuardrail: false, hasCrosswalk: true, lampStyle: 'none', lampSpacing: 0, deckHeight: 0.10, bridgeHeight: 2.5, speedKmh: 50, speedMs: 13.9, costPerMeter: 35, upkeepPer100m: 16, zoneable: true, textureKind: 'asphalt2', roughness: 0.85 },
  { id: 'concrete', name: 'Concrete Road', lanes: 2, roadWidth: 10.2, sidewalkWidth: 1.5, medianWidth: 0, medianStyle: 'none', hasCurb: true, hasGuardrail: false, hasCrosswalk: true, lampStyle: 'none', lampSpacing: 0, deckHeight: 0.12, bridgeHeight: 2.6, speedKmh: 50, speedMs: 13.9, costPerMeter: 50, upkeepPer100m: 24, zoneable: true, textureKind: 'concrete2', roughness: 0.80 },
  { id: 'four_lane', name: 'Four-Lane', lanes: 4, roadWidth: 15.2, sidewalkWidth: 2.0, medianWidth: 0, medianStyle: 'none', hasCurb: true, hasGuardrail: false, hasCrosswalk: true, lampStyle: 'alternating', lampSpacing: 22, deckHeight: 0.13, bridgeHeight: 2.8, speedKmh: 65, speedMs: 18.1, costPerMeter: 85, upkeepPer100m: 36, zoneable: true, textureKind: 'four_lane', roughness: 0.82 },
  { id: 'six_lane', name: 'Six-Lane', lanes: 6, roadWidth: 22.0, sidewalkWidth: 2.2, medianWidth: 2.4, medianStyle: 'grass', hasCurb: true, hasGuardrail: false, hasCrosswalk: true, lampStyle: 'both', lampSpacing: 24, deckHeight: 0.15, bridgeHeight: 3.0, speedKmh: 75, speedMs: 20.8, costPerMeter: 130, upkeepPer100m: 52, zoneable: true, textureKind: 'six_lane', roughness: 0.82 },
  { id: 'eight_lane', name: '8-Lane Avenue', lanes: 8, roadWidth: 29.6, sidewalkWidth: 2.5, medianWidth: 4.0, medianStyle: 'boulevard', hasCurb: true, hasGuardrail: false, hasCrosswalk: true, lampStyle: 'double', lampSpacing: 24, deckHeight: 0.16, bridgeHeight: 3.2, speedKmh: 85, speedMs: 23.6, costPerMeter: 185, upkeepPer100m: 76, zoneable: true, textureKind: 'eight_lane', roughness: 0.80 },
  { id: 'highway', name: 'Highway', lanes: 6, roadWidth: 26.0, sidewalkWidth: 0, medianWidth: 1.6, medianStyle: 'barrier', hasCurb: false, hasGuardrail: true, hasCrosswalk: false, lampStyle: 'median', lampSpacing: 32, deckHeight: 0.58, bridgeHeight: 3.8, speedKmh: 110, speedMs: 30.6, costPerMeter: 220, upkeepPer100m: 85, zoneable: false, textureKind: 'highway', roughness: 0.78 },
  { id: 'train_track', name: 'Train Track', lanes: 2, roadWidth: 5.2, sidewalkWidth: 0, medianWidth: 0, medianStyle: 'none', hasCurb: false, hasGuardrail: false, hasCrosswalk: false, lampStyle: 'none', lampSpacing: 0, deckHeight: 0.24, bridgeHeight: 3.1, speedKmh: 120, speedMs: 33.3, costPerMeter: 65, upkeepPer100m: 20, zoneable: false, textureKind: 'concrete2', roughness: 0.92 },
];
export const ROAD_TYPE_MAP = new Map(ROAD_TYPES.map((t) => [t.id, t]));

export const GLB_SLOTS: GlbSlotDef[] = [
  { slot: 'car', label: 'Car (Sedan / SUV)', targetHeight: 1.55, kind: 'vehicle' },
  { slot: 'bus', label: 'City Bus', targetHeight: 3.1, kind: 'vehicle' },
  { slot: 'hut', label: 'Hut / Shack', targetHeight: 4.0, kind: 'building' },
  { slot: 'house', label: 'Small House', targetHeight: 6.2, kind: 'building' },
  { slot: 'apartment', label: 'Mid-Rise Apartment', targetHeight: 14.0, kind: 'building' },
  { slot: 'villa', label: 'Luxury Villa', targetHeight: 8.5, kind: 'building' },
  { slot: 'skyscraper', label: 'Skyline High-Rise Tower', targetHeight: 32.0, kind: 'building' },
  { slot: 'small_shop', label: 'Small Shop', targetHeight: 6.2, kind: 'building' },
  { slot: 'office_block', label: 'Office Block', targetHeight: 17.5, kind: 'building' },
  { slot: 'shopping_mall', label: 'Shopping Mall', targetHeight: 11.5, kind: 'building' },
  { slot: 'factory', label: 'Factory / Industrial', targetHeight: 9.5, kind: 'building' },
  { slot: 'power_plant', label: 'Coal Power Plant', targetHeight: 18.0, kind: 'building' },
  { slot: 'solar_plant', label: 'Solar Power Plant', targetHeight: 4.8, kind: 'building' },
  { slot: 'water_tower', label: 'Water Tower', targetHeight: 16.5, kind: 'building' },
  { slot: 'major_hospital', label: 'Major Hospital', targetHeight: 19.0, kind: 'building' },
  { slot: 'police_station', label: 'Police Station', targetHeight: 9.0, kind: 'building' },
  { slot: 'tourist_spot', label: 'Tourist Spot / Landmark', targetHeight: 18.0, kind: 'building' },
];

export const BUILD_CATALOG: CatalogItemDef[] = [
  // HOMES (Low -> Townhouse -> Mid-Rise -> Mixed-Use -> Villa -> High-Rise)
  { id: 'hut', name: 'Hut / Shack', category: 'homes', cost: 650, upkeep: 6, w: 8.6, d: 8.6, radius: 0, color: 0xcf8a68, pop: 6, occBase: 45, upgradeTo: 'house', upgradeCost: 1100, meta: '6 Workers · Low Cost' },
  { id: 'house', name: 'Small House', category: 'homes', cost: 1600, upkeep: 12, w: 10.6, d: 10.6, radius: 0, color: 0x7ea888, pop: 14, occBase: 110, upgradeTo: 'townhouse', upgradeCost: 1600, meta: '14 Pop · Suburban' },
  { id: 'townhouse', name: 'Townhouse', category: 'homes', cost: 2800, upkeep: 20, w: 11.4, d: 10.6, radius: 0, color: 0x8db396, pop: 24, occBase: 195, upgradeTo: 'apartment', upgradeCost: 2400, meta: '24 Pop · Rowhomes' },
  { id: 'apartment', name: 'Mid-Rise Apt', category: 'homes', cost: 4800, upkeep: 34, w: 12.2, d: 11.4, radius: 0, color: 0x6c9677, pop: 38, occBase: 320, upgradeTo: 'skyscraper', upgradeCost: 19500, meta: '38 Pop · Med Density' },
  { id: 'mixed_use_plaza', name: 'Mixed Plaza', category: 'homes', cost: 6800, upkeep: 64, w: 13.4, d: 12.6, radius: 48, color: 0x72a197, pop: 26, jobs: 18, occBase: 230, bizBase: 220, culture: 10, meta: '26 Pop · 18 Jobs' },
  { id: 'villa', name: 'Luxury Villa', category: 'homes', cost: 9500, upkeep: 58, w: 15.6, d: 14.0, radius: 0, color: 0xc293a6, pop: 12, occBase: 440, isVipHome: true, culture: 8, meta: '12 VIPs · High Tax' },
  { id: 'skyscraper', name: 'Skyline Tower', category: 'homes', cost: 24000, upkeep: 145, w: 14.0, d: 14.0, radius: 0, color: 0x5f8f72, pop: 110, occBase: 1100, meta: '110 Pop · High-Rise' },

  // WORK & SHOPS (Retail, Office, Mall, Workshop, Factory, Clean Tech)
  { id: 'small_shop', name: 'Small Shop', category: 'work', cost: 2200, upkeep: 24, w: 11.2, d: 11.0, radius: 0, color: 0x84a2bc, jobs: 10, bizBase: 145, upgradeTo: 'office_block', upgradeCost: 5800, meta: '10 Jobs · Retail' },
  { id: 'office_block', name: 'Office Block', category: 'work', cost: 7800, upkeep: 90, w: 14.0, d: 13.0, radius: 0, color: 0x6f8ea8, jobs: 34, bizBase: 390, upgradeTo: 'shopping_mall', upgradeCost: 8000, meta: '34 Jobs · Glass Tower' },
  { id: 'shopping_mall', name: 'Shopping Mall', category: 'work', cost: 14000, upkeep: 240, w: 24.0, d: 20.0, radius: 95, color: 0xc58e9b, jobs: 48, bizBase: 440, culture: 45, vipBonus: 48, marketingBase: 220, meta: '+VIP · +Mkt Tax' },
  { id: 'workshop', name: 'Workshop', category: 'work', cost: 3600, upkeep: 36, w: 12.0, d: 11.0, radius: 0, color: 0xd6ac6a, jobs: 18, bizBase: 210, pollution: 6, upgradeTo: 'factory', upgradeCost: 3400, meta: '18 Jobs · Light Ind.' },
  { id: 'factory', name: 'Factory', category: 'work', cost: 6200, upkeep: 62, w: 14.0, d: 12.2, radius: 0, color: 0xc99c58, jobs: 28, bizBase: 320, pollution: 18, upgradeTo: 'clean_tech_factory', upgradeCost: 7200, meta: '28 Jobs · Industrial' },
  { id: 'clean_tech_factory', name: 'Clean Tech', category: 'work', cost: 12800, upkeep: 125, w: 16.0, d: 13.6, radius: 60, color: 0x739eb0, jobs: 44, bizBase: 480, tech: 35, pollution: 3, meta: '44 Jobs · Low Smoke' },

  // UTILITIES (Power, Water & Waste/Recycling)
  { id: 'wind_turbine', name: 'Wind Turbine', category: 'utilities', cost: 3200, upkeep: 32, w: 8.4, d: 8.4, radius: 120, color: 0x8eaac0, powerMW: 45, pollution: 0, meta: '+45 MW · Clean Wind' },
  { id: 'solar_plant', name: 'Solar Farm', category: 'utilities', cost: 7200, upkeep: 85, w: 19.0, d: 15.0, radius: 160, color: 0xdfb074, powerMW: 80, pollution: 0, meta: '+80 MW · Clean' },
  { id: 'power_plant', name: 'Coal Power', category: 'utilities', cost: 8500, upkeep: 175, w: 24.0, d: 20.0, radius: 130, color: 0xcf9b5e, powerMW: 150, pollution: 30, meta: '+150 MW · 130m Grid' },
  { id: 'water_tower', name: 'Water Tower', category: 'utilities', cost: 4200, upkeep: 50, w: 10.0, d: 10.0, radius: 115, color: 0x84a2bc, waterCap: 95, meta: '+95 kL · 115m Pipe' },
  { id: 'water_pump', name: 'Water Pump', category: 'utilities', cost: 5800, upkeep: 78, w: 13.0, d: 11.0, radius: 150, color: 0x6e90ac, waterCap: 200, requireRiver: true, meta: '+200 kL · Near River' },
  { id: 'recycling_center', name: 'Recycling Ctr', category: 'utilities', cost: 5200, upkeep: 78, w: 15.0, d: 12.5, radius: 115, color: 0x7ea888, pollutionOffset: 22, tech: 18, meta: '-22 Poll. · Waste Care' },
  { id: 'tech_depot', name: 'Tech Depot', category: 'utilities', cost: 4500, upkeep: 95, w: 16.0, d: 13.0, radius: 100, color: 0xa892b8, tech: 65, meta: 'Repair & Grid Guard' },

  // EDUCATION (Feeds Literacy % + Reach)
  { id: 'primary_school', name: 'Primary School', category: 'services', cat: 'edu', cost: 3500, upkeep: 105, w: 16.0, d: 13.0, radius: 65, color: 0x7ea888, edu: 25, upgradeTo: 'high_school', upgradeCost: 3000, meta: '+Edu · +Literacy' },
  { id: 'high_school', name: 'High School', category: 'services', cat: 'edu', cost: 6200, upkeep: 165, w: 18.0, d: 14.5, radius: 85, color: 0x6c9677, edu: 42, upgradeTo: 'college', upgradeCost: 3800, meta: '+Edu · +Literacy' },
  { id: 'college', name: 'College', category: 'services', cat: 'edu', cost: 8500, upkeep: 220, w: 20.0, d: 16.0, radius: 85, color: 0x608a6d, edu: 50, vipBonus: 12, upgradeTo: 'university', upgradeCost: 11000, meta: '+Edu · +Middle' },
  { id: 'university', name: 'University', category: 'services', cat: 'edu', cost: 18500, upkeep: 420, w: 26.0, d: 20.0, radius: 125, color: 0x547f63, edu: 85, vipBonus: 36, culture: 20, meta: '+VIP · High-Rise' },
  { id: 'library', name: 'Public Library', category: 'services', cat: 'edu', cost: 4800, upkeep: 115, w: 16.0, d: 14.0, radius: 75, color: 0xa290b5, edu: 24, culture: 32, meta: '+Literacy · +Culture' },

  // HEALTH
  { id: 'clinic', name: 'Clinic', category: 'services', cat: 'health', cost: 4000, upkeep: 115, w: 14.0, d: 12.0, radius: 65, color: 0x84a2bc, health: 35, upgradeTo: 'major_hospital', upgradeCost: 12500, meta: '+Health · +Happy' },
  { id: 'major_hospital', name: 'Major Hospital', category: 'services', cat: 'health', cost: 16000, upkeep: 380, w: 24.0, d: 19.0, radius: 115, color: 0x708fa8, health: 85, vipBonus: 20, meta: 'Citywide Care' },

  // SAFETY
  { id: 'police_kiosk', name: 'Police Kiosk', category: 'services', cat: 'safety', cost: 1650, upkeep: 48, w: 7.2, d: 7.2, radius: 52, color: 0x8aa4bc, police: 18, upgradeTo: 'police_station', upgradeCost: 2400, meta: 'Compact Patrol' },
  { id: 'police_station', name: 'Police Station', category: 'services', cat: 'safety', cost: 3800, upkeep: 105, w: 14.0, d: 12.0, radius: 75, color: 0x7490aa, police: 40, upgradeTo: 'police_hq', upgradeCost: 9000, meta: 'Lowers Crime' },
  { id: 'police_hq', name: 'Police HQ', category: 'services', cat: 'safety', cost: 12500, upkeep: 285, w: 20.0, d: 16.0, radius: 120, color: 0x617d96, police: 90, meta: 'HQ Safety Shield' },
  { id: 'fire_station', name: 'Fire Station', category: 'services', cat: 'safety', cost: 3800, upkeep: 105, w: 14.0, d: 12.0, radius: 75, color: 0xcc7e7b, fire: 45, upgradeTo: 'fire_hq', upgradeCost: 8500, meta: 'Stops Fire Risk' },
  { id: 'fire_hq', name: 'Major Fire HQ', category: 'services', cat: 'safety', cost: 12000, upkeep: 280, w: 20.0, d: 16.0, radius: 120, color: 0xb86d6a, fire: 95, meta: 'Citywide Fire HQ' },

  // PARKS, GREENERY & RECREATION
  { id: 'forest_cluster', name: 'Forest Cluster', category: 'services', cat: 'parks', cost: 900, upkeep: 14, w: 12.0, d: 12.0, radius: 68, color: 0x5c8466, pollutionOffset: 10, happyBoost: 3, culture: 6, meta: 'Absorbs Pollution' },
  { id: 'garden', name: 'Garden', category: 'services', cat: 'parks', cost: 1450, upkeep: 32, w: 12.0, d: 12.0, radius: 62, color: 0x8db396, pollutionOffset: 6, happyBoost: 5, culture: 14, meta: '+Happy · Calm' },
  { id: 'city_park', name: 'City Park', category: 'services', cat: 'parks', cost: 3600, upkeep: 85, w: 18.0, d: 16.0, radius: 92, color: 0x709e7d, pollutionOffset: 16, happyBoost: 8, culture: 28, vipBonus: 14, meta: '+Happy · -Pollution' },
  { id: 'sports_stadium', name: 'Sports Stadium', category: 'services', cat: 'parks', cost: 22000, upkeep: 520, w: 34.0, d: 26.0, radius: 140, color: 0x7ea888, happyBoost: 14, culture: 72, vipBonus: 54, marketingBase: 340, meta: '+Happy · +VIP · Arena' },

  // CIVIC & LANDMARKS
  { id: 'city_hall', name: 'City Hall', category: 'services', cat: 'civic', cost: 14500, upkeep: 260, w: 22.0, d: 18.0, radius: 130, color: 0xdfb074, happyBoost: 6, culture: 48, edu: 10, police: 15, vipBonus: 26, meta: 'Civic HQ · +Trust' },
  { id: 'clock_tower_plaza', name: 'Clock Tower', category: 'services', cat: 'civic', cost: 7600, upkeep: 95, w: 14.0, d: 14.0, radius: 95, color: 0xcf8a68, happyBoost: 5, culture: 36, vipBonus: 22, meta: 'Landmark Plaza' },
  { id: 'tourist_spot', name: 'Tourist Spot', category: 'services', cat: 'civic', cost: 16500, upkeep: 310, w: 22.0, d: 22.0, radius: 115, color: 0xb98da0, culture: 62, vipBonus: 68, marketingBase: 320, meta: 'Attracts VIPs' },
  { id: 'riverfront_pier', name: 'River Pier', category: 'services', cat: 'civic', cost: 5400, upkeep: 68, w: 14.0, d: 16.0, radius: 90, color: 0x7e9fb5, happyBoost: 6, culture: 28, vipBonus: 18, marketingBase: 140, requireRiver: true, meta: 'Boardwalk · River' },

  // TRANSIT HUBS & ROUNDABOUT
  { id: 'roundabout', name: 'Roundabout', category: 'services', cat: 'transit', cost: 2400, upkeep: 18, w: 19.0, d: 19.0, radius: 55, color: 0x9aa0aa, happyBoost: 2, culture: 6, meta: 'Traffic Plaza' },
  { id: 'bus_stop', name: 'Bus Stop', category: 'services', cat: 'transit', isTransit: true, unlockLevel: 1, cost: 1800, upkeep: 65, w: 5.5, d: 3.5, radius: 55, color: 0x84a2bc, meta: 'Spawns 3D City Bus' },
  { id: 'bus_depot', name: 'Bus Depot', category: 'services', cat: 'transit', isTransit: true, unlockLevel: 1, cost: 6400, upkeep: 145, w: 18.0, d: 14.0, radius: 95, color: 0x6f8ea8, jobs: 14, bizBase: 80, meta: 'Spawns 2 City Buses' },
  { id: 'tram_stop', name: 'Tram Stop', category: 'services', cat: 'transit', isTransit: true, unlockLevel: 2, cost: 4200, upkeep: 135, w: 9.5, d: 3.8, radius: 70, color: 0x729e94, meta: 'Spawns 3D Tram' },
  { id: 'train_station', name: 'Train Station', category: 'services', cat: 'transit', isTransit: true, unlockLevel: 3, cost: 14000, upkeep: 350, w: 24.0, d: 18.0, radius: 120, color: 0x8f94b3, meta: 'Passenger Rail Hub' },
];
export const CATALOG_MAP = new Map(BUILD_CATALOG.map((item) => [item.id, item]));

export const LITERACY_CONFIG = {
  BASELINE: 16,
  EDU_PER_CAPITA_TARGET: 0.72, // edu points per citizen needed for near-100% literacy
  POP_FLOOR: 35,
  LIBRARY_BONUS: 12,
};
