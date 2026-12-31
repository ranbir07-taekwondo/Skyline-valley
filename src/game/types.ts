export type AppMode =
  | 'camera'
  | 'select'
  | 'build'
  | 'homes'
  | 'work'
  | 'utilities'
  | 'services'
  | 'zone'
  | 'bulldoze';

export type DayMode = 'day' | 'dusk' | 'cycle';
export type GraphicsPreset = 'low' | 'balanced' | 'high';
export type ServiceCategory = 'edu' | 'health' | 'safety' | 'parks' | 'civic' | 'transit' | 'culture';
export type ZoneType = 'R' | 'C' | 'I' | 'NONE';

export interface RoadTypeDef {
  id: string;
  name: string;
  lanes: number;
  roadWidth: number;
  sidewalkWidth: number;
  medianWidth: number;
  medianStyle: string;
  hasCurb: boolean;
  hasGuardrail: boolean;
  hasCrosswalk: boolean;
  lampStyle: string;
  lampSpacing: number;
  deckHeight: number;
  bridgeHeight: number;
  speedKmh: number;
  speedMs: number;
  costPerMeter: number;
  upkeepPer100m: number;
  zoneable: boolean;
  textureKind: string;
  roughness: number;
}

export interface MilestoneDef {
  level: number;
  name: string;
  reqPop: number;
  reqXp: number;
  reward: number;
}

export interface TransitItemDef {
  id: string;
  name: string;
  unlockLevel: number;
  cost: number;
  upkeep: number;
  meta: string;
}

export interface GlbSlotDef {
  slot: string;
  label: string;
  kind: string;
  targetHeight: number;
}

export interface CatalogItemDef {
  id: string;
  name: string;
  category: 'homes' | 'work' | 'utilities' | 'services';
  cat?: ServiceCategory;
  isTransit?: boolean;
  unlockLevel?: number;
  cost: number;
  upkeep: number;
  w: number;
  d: number;
  radius: number;
  color: number;
  meta: string;
  pop?: number;
  jobs?: number;
  occBase?: number;
  bizBase?: number;
  marketingBase?: number;
  isVipHome?: boolean;
  vipBonus?: number;
  powerMW?: number;
  waterCap?: number;
  requireRiver?: boolean;
  pollution?: number;
  pollutionOffset?: number;
  happyBoost?: number;
  edu?: number;
  health?: number;
  police?: number;
  fire?: number;
  culture?: number;
  tech?: number;
  upgradeTo?: string;
  upgradeCost?: number;
}

export interface TaxRates {
  occ: number;
  biz: number;
  mkt: number;
}

export interface CityPreferences {
  audioEnabled: boolean;
  audioVolume?: number;
  gfxPreset: GraphicsPreset;
  dayMode: DayMode;
}

export type LetterKind =
  | 'add_park'
  | 'add_forest'
  | 'add_garden'
  | 'add_school'
  | 'add_library'
  | 'add_stadium'
  | 'add_bridge'
  | 'add_power'
  | 'add_water'
  | 'remove_pollution';

export interface CitizenLetter {
  id: string;
  sender: string;
  district: string;
  subject: string;
  body: string;
  reply: string;
  kind: LetterKind;
  status: 'pending' | 'resolved' | 'dismissed';
  read: boolean;
  happyReward: number;
  trustReward?: number;
  trustPenalty?: number;
  createdAt: string;
  resolvedAt?: string;
  dismissedAt?: string;
  baselineCount?: number;
}

export interface SavedRoadSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  typeId: string;
}

export interface SavedPlacedItem {
  defId: string;
  x: number;
  z: number;
  yaw: number;
}

export interface SavedMailboxSnapshot {
  letters: CitizenLetter[];
  bonusHappiness: number;
  civicTrust: number;
}

export interface SavedCityState {
  schemaVersion?: number;
  version: 1;
  savedAt: string;
  budget: number;
  xp: number;
  unlockedLevel: number;
  literacy?: number;
  civicTrust?: number;
  taxRates: TaxRates;
  preferences?: CityPreferences;
  mail?: SavedMailboxSnapshot;
  roads: SavedRoadSegment[];
  items: SavedPlacedItem[];
}

export type SaveLoadStatus =
  | 'ok'
  | 'migrated'
  | 'recovered_backup'
  | 'recovered_starter'
  | 'none';

export interface SaveLoadResult {
  state: SavedCityState | null;
  status: SaveLoadStatus;
  message?: string;
}
