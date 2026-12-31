import type {
  CitizenLetter,
  CityPreferences,
  DayMode,
  GraphicsPreset,
  LetterKind,
  SavedCityState,
  SavedMailboxSnapshot,
  SavedPlacedItem,
  SavedRoadSegment,
  SaveLoadResult,
  TaxRates,
} from './types';

export const CURRENT_SCHEMA_VERSION = 2;
export const PREFS_KEY = 'skyline_valley_prefs_v1';
export const CITY_SAVE_KEY = 'skyline_valley_save_v1';
export const CITY_BACKUP_KEY = 'skyline_valley_save_backup_v1';
export const CITIZEN_MAIL_KEY = 'skyline_valley_mail_v1';

export const DEFAULT_PREFS: CityPreferences = {
  audioEnabled: true,
  audioVolume: 0.8,
  gfxPreset: 'balanced',
  dayMode: 'day',
};

const VALID_LETTER_KINDS = new Set<LetterKind>([
  'add_park',
  'add_forest',
  'add_garden',
  'add_school',
  'add_library',
  'add_stadium',
  'add_bridge',
  'add_power',
  'add_water',
  'remove_pollution',
]);

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function sanitizePreferences(raw: unknown, fallbackPreset: GraphicsPreset = 'balanced'): CityPreferences {
  const src = raw && typeof raw === 'object' ? (raw as Partial<CityPreferences>) : {};
  const gfxPreset: GraphicsPreset =
    src.gfxPreset === 'low' || src.gfxPreset === 'balanced' || src.gfxPreset === 'high'
      ? src.gfxPreset
      : fallbackPreset;
  const dayMode: DayMode =
    src.dayMode === 'day' || src.dayMode === 'dusk' || src.dayMode === 'cycle'
      ? src.dayMode
      : 'day';
  return {
    audioEnabled: src.audioEnabled !== false,
    audioVolume: clampFinite(src.audioVolume, 0, 1, 0.8),
    gfxPreset,
    dayMode,
  };
}

function sanitizeTaxRates(raw: unknown): TaxRates {
  const src = raw && typeof raw === 'object' ? (raw as Partial<TaxRates>) : {};
  return {
    occ: Math.round(clampFinite(src.occ, 0, 25, 8)),
    biz: Math.round(clampFinite(src.biz, 0, 25, 9)),
    mkt: Math.round(clampFinite(src.mkt, 0, 25, 10)),
  };
}

function sanitizeLetters(raw: unknown): CitizenLetter[] {
  if (!Array.isArray(raw)) return [];
  const out: CitizenLetter[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const l = entry as Partial<CitizenLetter>;
    if (typeof l.id !== 'string' || !l.id.trim()) continue;
    if (typeof l.sender !== 'string' || typeof l.subject !== 'string') continue;
    if (typeof l.kind !== 'string' || !VALID_LETTER_KINDS.has(l.kind as LetterKind)) continue;
    const status =
      l.status === 'pending' || l.status === 'resolved' || l.status === 'dismissed'
        ? l.status
        : 'pending';
    out.push({
      id: l.id.slice(0, 80),
      sender: l.sender.slice(0, 80),
      district: typeof l.district === 'string' ? l.district.slice(0, 90) : 'Skyline Valley',
      subject: l.subject.slice(0, 120),
      body: typeof l.body === 'string' ? l.body.slice(0, 320) : '',
      reply: typeof l.reply === 'string' ? l.reply.slice(0, 240) : 'Thank you, Mayor!',
      kind: l.kind as LetterKind,
      status,
      read: Boolean(l.read),
      happyReward: Math.round(clampFinite(l.happyReward, 0, 15, 2)),
      trustReward: Math.round(clampFinite(l.trustReward, 0, 25, 8)),
      trustPenalty: Math.round(clampFinite(l.trustPenalty, 0, 25, 8)),
      createdAt: typeof l.createdAt === 'string' ? l.createdAt : new Date().toISOString(),
      ...(typeof l.resolvedAt === 'string' ? { resolvedAt: l.resolvedAt } : {}),
      ...(typeof l.dismissedAt === 'string' ? { dismissedAt: l.dismissedAt } : {}),
      ...(typeof l.baselineCount === 'number' && Number.isFinite(l.baselineCount)
        ? { baselineCount: Math.max(0, Math.round(l.baselineCount)) }
        : {}),
    });
    if (out.length >= 24) break;
  }
  return out;
}

function sanitizeMailbox(raw: unknown): SavedMailboxSnapshot {
  const src = raw && typeof raw === 'object' ? (raw as Partial<SavedMailboxSnapshot>) : {};
  return {
    letters: sanitizeLetters(src.letters),
    bonusHappiness: clampFinite(src.bonusHappiness, -15, 25, 0),
    civicTrust: Math.round(clampFinite(src.civicTrust, 0, 100, 65)),
  };
}

const KNOWN_ROAD_TYPE_IDS = new Set<string>([
  'mud', 'asphalt', 'concrete', 'four_lane', 'six_lane', 'eight_lane', 'highway', 'train_track',
]);

const KNOWN_BUILDING_IDS = new Set<string>([
  // Homes
  'hut', 'house', 'townhouse', 'apartment', 'mixed_use_plaza', 'villa', 'skyscraper',
  // Work & Industrial
  'small_shop', 'office_block', 'shopping_mall', 'workshop', 'factory', 'clean_tech_factory',
  // Utilities
  'wind_turbine', 'solar_plant', 'power_plant', 'water_tower', 'water_pump', 'recycling_center', 'tech_depot',
  // Education & Health
  'primary_school', 'high_school', 'college', 'university', 'library', 'clinic', 'major_hospital',
  // Safety
  'police_kiosk', 'police_station', 'police_hq', 'fire_station', 'fire_hq',
  // Parks & Recreation
  'forest_cluster', 'garden', 'city_park', 'sports_stadium',
  // Civic & Landmarks
  'city_hall', 'clock_tower_plaza', 'tourist_spot', 'riverfront_pier',
  // Transit
  'roundabout', 'bus_stop', 'bus_depot', 'tram_stop', 'train_station',
]);

const LEGACY_ROAD_ALIASES: Record<string, string> = {
  auto_bridge: 'four_lane',
  bridge: 'four_lane',
  avenue: 'six_lane',
  street: 'asphalt',
  rail: 'train_track',
};

const LEGACY_ITEM_ALIASES: Record<string, string> = {
  park: 'city_park',
  forest: 'forest_cluster',
  stadium: 'sports_stadium',
  school: 'primary_school',
  hospital: 'major_hospital',
  clock_tower: 'clock_tower_plaza',
  harbor_pier: 'riverfront_pier',
  waste_center: 'recycling_center',
};

function sanitizeRoads(raw: unknown): SavedRoadSegment[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedRoadSegment[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const r = entry as Partial<SavedRoadSegment>;
    if (typeof r.typeId !== 'string' || !r.typeId.trim()) continue;
    const ax = clampFinite(r.ax, -400, 400, NaN);
    const az = clampFinite(r.az, -400, 400, NaN);
    const bx = clampFinite(r.bx, -400, 400, NaN);
    const bz = clampFinite(r.bz, -400, 400, NaN);
    if (!Number.isFinite(ax) || !Number.isFinite(az) || !Number.isFinite(bx) || !Number.isFinite(bz)) continue;
    if (Math.hypot(bx - ax, bz - az) < 2) continue;
    const rawId = r.typeId.slice(0, 40).trim();
    const mapped = LEGACY_ROAD_ALIASES[rawId] ?? rawId;
    const safeTypeId = KNOWN_ROAD_TYPE_IDS.has(mapped) ? mapped : 'four_lane';
    out.push({ ax, az, bx, bz, typeId: safeTypeId });
    if (out.length >= 600) break;
  }
  return out;
}

function sanitizeItems(raw: unknown): SavedPlacedItem[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedPlacedItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const it = entry as Partial<SavedPlacedItem>;
    if (typeof it.defId !== 'string' || !it.defId.trim()) continue;
    const x = clampFinite(it.x, -320, 320, NaN);
    const z = clampFinite(it.z, -320, 320, NaN);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const yaw = clampFinite(it.yaw, -Math.PI * 8, Math.PI * 8, 0);
    const rawId = it.defId.slice(0, 50).trim();
    const mapped = LEGACY_ITEM_ALIASES[rawId] ?? rawId;
    if (!KNOWN_BUILDING_IDS.has(mapped)) continue;
    out.push({ defId: mapped, x, z, yaw });
    if (out.length >= 800) break;
  }
  return out;
}

/**
 * Validates and migrates any legacy (v1) or current (v2) save payload into a safe SavedCityState.
 * Returns null if the payload is malformed or missing core city arrays.
 */
export function migrateSaveData(
  raw: unknown,
  fallbackPreset: GraphicsPreset = 'balanced'
): SavedCityState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Partial<SavedCityState> & { mail?: unknown; preferences?: unknown };

  const hasKnownVersion =
    src.schemaVersion === 1 || src.schemaVersion === 2 || src.version === 1 ||
    (typeof src.schemaVersion === 'number' && Number.isFinite(src.schemaVersion) && src.schemaVersion >= 1);
  if (!hasKnownVersion) return null;
  if (!Array.isArray(src.roads) || !Array.isArray(src.items)) return null;

  const roads = sanitizeRoads(src.roads);
  const items = sanitizeItems(src.items);
  // Require at least one valid road or item if the payload claimed to contain data
  if (src.roads.length > 0 && roads.length === 0 && src.items.length > 0 && items.length === 0) {
    return null;
  }

  const mail = src.mail ? sanitizeMailbox(src.mail) : loadCitizenMail();
  const civicTrust = Math.round(
    clampFinite(src.civicTrust ?? mail.civicTrust, 0, 100, 65)
  );
  const preferences = src.preferences
    ? sanitizePreferences(src.preferences, fallbackPreset)
    : loadCityPreferences(fallbackPreset);

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    version: 1,
    savedAt: typeof src.savedAt === 'string' && src.savedAt.trim() ? src.savedAt : new Date().toISOString(),
    budget: Math.round(clampFinite(src.budget, 0, 999_999_999, 65_000)),
    xp: Math.round(clampFinite(src.xp, 0, 99_999_999, 0)),
    unlockedLevel: Math.round(clampFinite(src.unlockedLevel, 1, 4, 1)),
    literacy: Math.round(clampFinite(src.literacy, 0, 100, 16)),
    civicTrust,
    taxRates: sanitizeTaxRates(src.taxRates),
    preferences,
    mail: {
      letters: mail.letters,
      bonusHappiness: clampFinite(mail.bonusHappiness, -15, 25, 0),
      civicTrust,
    },
    roads,
    items,
  };
}

export function loadCityPreferences(fallbackPreset: GraphicsPreset = 'balanced'): CityPreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PREFS, gfxPreset: fallbackPreset };
  }
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS, gfxPreset: fallbackPreset };
    return sanitizePreferences(JSON.parse(raw), fallbackPreset);
  } catch {
    return { ...DEFAULT_PREFS, gfxPreset: fallbackPreset };
  }
}

export function saveCityPreferences(prefs: CityPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(sanitizePreferences(prefs)));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function tryReadAndMigrate(
  key: string,
  fallbackPreset: GraphicsPreset
): { state: SavedCityState | null; rawSchemaVersion: number; exists: boolean } {
  if (typeof window === 'undefined') return { state: null, rawSchemaVersion: 0, exists: false };
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { state: null, rawSchemaVersion: 0, exists: false };
    const parsed = JSON.parse(raw) as { schemaVersion?: unknown };
    const rawVer = typeof parsed?.schemaVersion === 'number' ? parsed.schemaVersion : 1;
    const migrated = migrateSaveData(parsed, fallbackPreset);
    return { state: migrated, rawSchemaVersion: rawVer, exists: true };
  } catch {
    return { state: null, rawSchemaVersion: 0, exists: true };
  }
}

export function loadSavedCityWithRecovery(fallbackPreset: GraphicsPreset = 'balanced'): SaveLoadResult {
  if (typeof window === 'undefined') return { state: null, status: 'none' };

  const primary = tryReadAndMigrate(CITY_SAVE_KEY, fallbackPreset);
  if (primary.state) {
    if (primary.rawSchemaVersion < CURRENT_SCHEMA_VERSION) {
      // Persist upgraded schema cleanly while backing up the original first
      saveCitySnapshot(primary.state);
      return { state: primary.state, status: 'migrated', message: 'Upgraded save to latest format' };
    }
    return { state: primary.state, status: 'ok' };
  }

  // Primary missing or corrupted — check lastGoodSave backup
  const backup = tryReadAndMigrate(CITY_BACKUP_KEY, fallbackPreset);
  if (backup.state) {
    try {
      window.localStorage.setItem(CITY_SAVE_KEY, JSON.stringify(backup.state));
    } catch {
      // Ignore quota errors on repair write
    }
    return {
      state: backup.state,
      status: 'recovered_backup',
      message: 'Recovered city from backup save',
    };
  }

  if (primary.exists || backup.exists) {
    return {
      state: null,
      status: 'recovered_starter',
      message: 'Save corrupted — loaded starter city',
    };
  }

  return { state: null, status: 'none' };
}

export function loadSavedCity(): SavedCityState | null {
  return loadSavedCityWithRecovery().state;
}

export function saveCitySnapshot(state: SavedCityState): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const validated = migrateSaveData(state);
    if (!validated) return false;

    // Preserve the current valid primary save into lastGoodSave before overwriting
    const existingRaw = window.localStorage.getItem(CITY_SAVE_KEY);
    if (existingRaw) {
      try {
        const existingParsed = JSON.parse(existingRaw);
        if (migrateSaveData(existingParsed)) {
          window.localStorage.setItem(CITY_BACKUP_KEY, existingRaw);
        }
      } catch {
        // Never overwrite lastGoodSave with corrupted JSON
      }
    }

    window.localStorage.setItem(CITY_SAVE_KEY, JSON.stringify(validated));
    return true;
  } catch {
    return false;
  }
}

export function parseImportedSaveJson(
  text: string,
  fallbackPreset: GraphicsPreset = 'balanced'
): SavedCityState | null {
  if (typeof text !== 'string' || !text.trim()) return null;
  try {
    return migrateSaveData(JSON.parse(text), fallbackPreset);
  } catch {
    return null;
  }
}

export function clearSavedCity(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CITY_SAVE_KEY);
    window.localStorage.removeItem(CITY_BACKUP_KEY);
  } catch {
    // Ignore storage failures
  }
}

export interface StoredMailbox {
  letters: CitizenLetter[];
  bonusHappiness: number;
  civicTrust: number;
}

export function loadCitizenMail(): StoredMailbox {
  if (typeof window === 'undefined') return { letters: [], bonusHappiness: 0, civicTrust: 65 };
  try {
    const raw = window.localStorage.getItem(CITIZEN_MAIL_KEY);
    if (!raw) return { letters: [], bonusHappiness: 0, civicTrust: 65 };
    return sanitizeMailbox(JSON.parse(raw));
  } catch {
    return { letters: [], bonusHappiness: 0, civicTrust: 65 };
  }
}

export function saveCitizenMail(letters: CitizenLetter[], bonusHappiness: number, civicTrust = 65): void {
  if (typeof window === 'undefined') return;
  try {
    const safeMail = sanitizeMailbox({ letters, bonusHappiness, civicTrust });
    window.localStorage.setItem(CITIZEN_MAIL_KEY, JSON.stringify(safeMail));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
