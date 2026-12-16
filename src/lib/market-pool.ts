import fs from "fs";
import path from "path";
import { Offer, SectorId } from "@/lib/types";
import { normalizeCompanyName } from "@/lib/stage-bordeaux";
import { normalizeCityKey } from "@/lib/cities";

export interface ScanZoneRecord {
  zoneKey: string;
  sectorId: SectorId;
  category: "TECH" | "STAGE";
  cityKey: string;
  cityName: string;
  currentWave: number;
  totalOffers: number;
  hitCount: number;
  lastScannedAt: string;
}

export interface ApplicationLogRecord {
  companyNorm: string;
  domain?: string;
  userKey: string;
  createdAt: string;
}

interface MarketPoolStore {
  offers: Offer[];
  zones: Record<string, ScanZoneRecord>;
  applicationsLog: ApplicationLogRecord[];
  optOutCompanies: string[];
  updatedAt: string;
}

const POOL_FILE_PATH = path.join(process.cwd(), "data", "market-pool.json");
export const MAX_APPS_PER_COMPANY_30D = 4;
const ZONE_COOLDOWN_MS = 90_000; // 90 secondes anti-double-scan simultané sur une même (ville + secteur)

let memoryPoolCache: MarketPoolStore | null = null;

function createEmptyStore(): MarketPoolStore {
  return {
    offers: [],
    zones: {},
    applicationsLog: [],
    optOutCompanies: [],
    updatedAt: new Date().toISOString()
  };
}

function readPoolStore(): MarketPoolStore {
  if (memoryPoolCache) return memoryPoolCache;
  try {
    if (fs.existsSync(POOL_FILE_PATH)) {
      const raw = fs.readFileSync(POOL_FILE_PATH, "utf8");
      const parsed = JSON.parse(raw) as Partial<MarketPoolStore>;
      memoryPoolCache = {
        offers: Array.isArray(parsed.offers) ? parsed.offers : [],
        zones: parsed.zones && typeof parsed.zones === "object" ? parsed.zones : {},
        applicationsLog: Array.isArray(parsed.applicationsLog) ? parsed.applicationsLog : [],
        optOutCompanies: Array.isArray(parsed.optOutCompanies) ? parsed.optOutCompanies : [],
        updatedAt: parsed.updatedAt || new Date().toISOString()
      };
      return memoryPoolCache;
    }
  } catch {
    // Fallback memory store
  }
  memoryPoolCache = createEmptyStore();
  return memoryPoolCache;
}

function writePoolStore(store: MarketPoolStore): void {
  store.updatedAt = new Date().toISOString();
  memoryPoolCache = store;
  try {
    const dir = path.dirname(POOL_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(POOL_FILE_PATH, JSON.stringify(store, null, 2), "utf8");
  } catch {
    // Serverless read-only filesystem safe fallback (memory + Supabase)
  }
}

export function buildZoneKey(sectorId: SectorId, category: "TECH" | "STAGE", cityName?: string): string {
  const cKey = normalizeCityKey(cityName || "all") || "all";
  return `${sectorId}::${category}::${cKey}`;
}

export function getCompanyRecentApplicationsCount(companyName: string): number {
  const store = readPoolStore();
  const cNorm = normalizeCompanyName(companyName);
  if (!cNorm) return 0;
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  return store.applicationsLog.filter(
    (entry) => entry.companyNorm === cNorm && Date.parse(entry.createdAt) >= cutoff
  ).length;
}

export function isCompanySaturated(companyName: string): boolean {
  const store = readPoolStore();
  const cNorm = normalizeCompanyName(companyName);
  if (!cNorm) return false;
  if (store.optOutCompanies.includes(cNorm)) return true;
  return getCompanyRecentApplicationsCount(companyName) >= MAX_APPS_PER_COMPANY_30D;
}

export function recordGlobalCompanyApplication(companyName: string, domain: string | undefined, userKey: string): {
  count30d: number;
  isNowSaturated: boolean;
} {
  const store = readPoolStore();
  const cNorm = normalizeCompanyName(companyName);
  if (!cNorm) return { count30d: 0, isNowSaturated: false };

  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  store.applicationsLog = store.applicationsLog.filter((e) => Date.parse(e.createdAt) >= cutoff);

  // Évite de compter deux fois le même utilisateur pour la même PME
  const alreadyLogged = store.applicationsLog.some(
    (e) => e.companyNorm === cNorm && e.userKey === userKey
  );
  if (!alreadyLogged) {
    store.applicationsLog.push({
      companyNorm: cNorm,
      domain,
      userKey,
      createdAt: new Date().toISOString()
    });
    writePoolStore(store);
  }

  const count30d = store.applicationsLog.filter((e) => e.companyNorm === cNorm).length;
  return { count30d, isNowSaturated: count30d >= MAX_APPS_PER_COMPANY_30D };
}

export function checkZoneCooldown(sectorId: SectorId, category: "TECH" | "STAGE", cityName?: string): {
  zoneKey: string;
  zone: ScanZoneRecord | null;
  onCooldown: boolean;
  secondsRemaining: number;
  suggestedWave: number;
} {
  const store = readPoolStore();
  const zoneKey = buildZoneKey(sectorId, category, cityName);
  const zone = store.zones[zoneKey] || null;
  if (!zone) {
    return { zoneKey, zone: null, onCooldown: false, secondsRemaining: 0, suggestedWave: 0 };
  }
  const elapsed = Date.now() - Date.parse(zone.lastScannedAt);
  const onCooldown = elapsed < ZONE_COOLDOWN_MS && zone.totalOffers >= 6;
  const secondsRemaining = onCooldown ? Math.max(1, Math.ceil((ZONE_COOLDOWN_MS - elapsed) / 1000)) : 0;
  return {
    zoneKey,
    zone,
    onCooldown,
    secondsRemaining,
    suggestedWave: zone.currentWave
  };
}

export function getSharedMarketOffers(options: {
  sectorId?: SectorId;
  category?: "TECH" | "STAGE";
  cityName?: string;
  excludeSaturated?: boolean;
}): {
  offers: Offer[];
  saturatedCount: number;
  zone: ScanZoneRecord | null;
} {
  const store = readPoolStore();
  const cKeyFilter = options.cityName ? normalizeCityKey(options.cityName) : "";
  let saturatedCount = 0;

  const filtered = store.offers.filter((o) => {
    if (options.sectorId && (o.sectorId || "tech") !== options.sectorId) return false;
    if (options.category) {
      const cat = o.category === "STAGE" ? "STAGE" : "TECH";
      if (cat !== options.category) return false;
    }
    if (cKeyFilter && cKeyFilter !== "all") {
      const locNorm = normalizeCityKey(`${o.location || ""} ${o.address || ""}`);
      if (!locNorm.includes(cKeyFilter)) return false;
    }
    if (options.excludeSaturated !== false && isCompanySaturated(o.company)) {
      saturatedCount++;
      return false;
    }
    return true;
  });

  // Anti-saturation douce : place les PME avec 0 candidature récente avant celles déjà sollicitées (1-3 fois)
  const ranked = [...filtered].sort((a, b) => {
    const appsA = getCompanyRecentApplicationsCount(a.company);
    const appsB = getCompanyRecentApplicationsCount(b.company);
    if (appsA !== appsB) return appsA - appsB;
    const directA = a.selectedEmail?.includes("@") ? 1 : 0;
    const directB = b.selectedEmail?.includes("@") ? 1 : 0;
    return directB - directA;
  });

  const zone =
    options.sectorId && options.category
      ? store.zones[buildZoneKey(options.sectorId, options.category, options.cityName)] || null
      : null;

  return { offers: ranked, saturatedCount, zone };
}

export function upsertSharedMarketOffers(params: {
  sectorId: SectorId;
  category: "TECH" | "STAGE";
  cityName: string;
  newOffers: Offer[];
  waveIndex: number;
}): { storedCount: number; zone: ScanZoneRecord } {
  const store = readPoolStore();
  const existingIds = new Set(store.offers.map((o) => o.id));
  const existingCompKey = new Set(
    store.offers.map((o) => `${o.sectorId || "tech"}::${o.category || "TECH"}::${normalizeCompanyName(o.company)}`)
  );

  let storedCount = 0;
  for (const offer of params.newOffers) {
    const compKey = `${offer.sectorId || params.sectorId}::${offer.category || params.category}::${normalizeCompanyName(offer.company)}`;
    if (existingIds.has(offer.id) || existingCompKey.has(compKey)) continue;
    existingIds.add(offer.id);
    existingCompKey.add(compKey);
    store.offers.unshift({
      ...offer,
      sectorId: offer.sectorId || params.sectorId,
      category: offer.category || params.category
    });
    storedCount++;
  }

  // Limite saine de la taille locale du vivier partagé (2 500 offres)
  if (store.offers.length > 2500) {
    store.offers = store.offers.slice(0, 2500);
  }

  const cityKey = normalizeCityKey(params.cityName) || "all";
  const zoneKey = buildZoneKey(params.sectorId, params.category, params.cityName);
  const prevZone = store.zones[zoneKey];
  const zoneOffersCount = store.offers.filter(
    (o) =>
      (o.sectorId || "tech") === params.sectorId &&
      (o.category === "STAGE" ? "STAGE" : "TECH") === params.category &&
      (cityKey === "all" || normalizeCityKey(`${o.location} ${o.address || ""}`).includes(cityKey))
  ).length;

  const zone: ScanZoneRecord = {
    zoneKey,
    sectorId: params.sectorId,
    category: params.category,
    cityKey,
    cityName: params.cityName,
    currentWave: Math.max((prevZone?.currentWave || 0), params.waveIndex + 1),
    totalOffers: zoneOffersCount,
    hitCount: (prevZone?.hitCount || 0) + 1,
    lastScannedAt: new Date().toISOString()
  };
  store.zones[zoneKey] = zone;

  writePoolStore(store);
  return { storedCount, zone };
}

export function getPoolHealthStats(): {
  totalPooledOffers: number;
  totalZones: number;
  topZones: ScanZoneRecord[];
  applications30d: number;
  maxAppsPerCompany30d: number;
} {
  const store = readPoolStore();
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recentApps = store.applicationsLog.filter((e) => Date.parse(e.createdAt) >= cutoff);
  const topZones = Object.values(store.zones)
    .sort((a, b) => b.hitCount - a.hitCount || b.totalOffers - a.totalOffers)
    .slice(0, 10);

  return {
    totalPooledOffers: store.offers.length,
    totalZones: Object.keys(store.zones).length,
    topZones,
    applications30d: recentApps.length,
    maxAppsPerCompany30d: MAX_APPS_PER_COMPANY_30D
  };
}
