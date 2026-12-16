export interface CityMetadata {
  name: string;
  insee: string;
  postalCode: string;
  deptCode: string;
  lat: number;
  lon: number;
  radius?: number;
}

export const DEFAULT_SCAN_RADIUS_KM = 25;

const IDF_DEPTS = new Set(["75", "92", "93", "94", "78", "91", "95", "77"]);

const LOWERCASE_FRENCH_WORDS = new Set([
  "de",
  "du",
  "des",
  "la",
  "le",
  "les",
  "l",
  "d",
  "en",
  "et",
  "sur",
  "sous",
  "aux",
  "au",
  "a",
  "à",
  "lès",
  "les",
  "lez"
]);

const STREET_PREFIX_REGEX =
  /^(\d+\b|rue\b|avenue\b|av\.?\b|boulevard\b|bd\.?\b|place\b|pl\.?\b|impasse\b|cours\b|quai\b|chemin\b|all[eé]e\b|route\b|za\b|z\.a\.|zac\b|parc\b|lot\b|bureau\b|immeuble\b|b[aâ]t\.?\b|cs\b|bp\b|esplanade\b|parvis\b|square\b|faubourg\b|passage\b)/i;

const GEO_CITY_CACHE = new Map<string, CityMetadata>();

export function normalizeCityKey(raw: string): string {
  return (raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’\-_/.,()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getDeptFromCode(codeOrPostal?: string | null): string {
  const clean = (codeOrPostal || "").trim().toUpperCase();
  if (!clean) return "";
  if (clean.startsWith("2A") || clean.startsWith("2B")) return clean.slice(0, 2);
  if (/^97[1-6]/.test(clean) || /^98[4-8]/.test(clean)) return clean.slice(0, 3);
  if (/^20\d{3}$/.test(clean)) {
    const num = parseInt(clean, 10);
    return num < 20200 ? "2A" : "2B";
  }
  const digits = clean.match(/^(\d{2})/)?.[1];
  return digits || "";
}

export function extractPostalCodeFromText(text?: string | null): string | null {
  if (!text) return null;
  const cleaned = text
    .replace(/\b(?:CS|BP|TSA|CEDEX)\s*\d{1,6}\b/gi, " ")
    .replace(/\bCEDEX\b/gi, " ");
  const matches = cleaned.match(/\b(\d{5})\b/g);
  if (!matches || matches.length === 0) return null;
  return matches[matches.length - 1];
}

export function extractDeptFromText(text?: string | null): string {
  if (!text) return "";
  const cp = extractPostalCodeFromText(text);
  if (cp) return getDeptFromCode(cp);
  const parenDept = text.match(/\((\d{2,3}|2[AB])\)/i)?.[1];
  if (parenDept) return parenDept.toUpperCase();
  const prefixDept = text.match(/^\s*(\d{2,3}|2[AB])\s*[-–]\s*/i)?.[1];
  if (prefixDept) return prefixDept.toUpperCase();
  return "";
}

function smartFrenchTitleCase(input: string): string {
  const isAllUpper = input === input.toUpperCase() && /[A-ZÀ-Ÿ]/.test(input);
  const isAllLower = input === input.toLowerCase() && /[a-zà-ÿ]/.test(input);
  if (!isAllUpper && !isAllLower) {
    return input.charAt(0).toUpperCase() + input.slice(1);
  }
  return input
    .toLowerCase()
    .split(/(\s+|-|'|’)/)
    .map((part, idx) => {
      if (!part || /^(\s+|-|'|’)$/.test(part)) return part;
      if (idx > 0 && LOWERCASE_FRENCH_WORDS.has(part)) return part;
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join("");
}

export function normalizeCityDisplayName(raw: string): string {
  let clean = (raw || "").trim();
  if (!clean) return "";

  // Supprime préfixe département "69 - Lyon" ou "2A - Ajaccio"
  clean = clean.replace(/^\s*(?:\d{2,3}|2[AB])\s*[-–]\s*/i, "");
  // Supprime parenthèses résiduelles
  clean = clean.replace(/\s*\([^)]*\)/g, "").trim();
  // Si format "Ville / Banlieue" ou "Paris / Remote", garde la ville principale
  if (clean.includes("/")) {
    clean = clean.split("/")[0].trim();
  }
  // Supprime CEDEX et arrondissements ("Lyon 3e", "Paris 15e Arrondissement", "Marseille 08")
  clean = clean
    .replace(/\bcedex(?:\s*\d+)?\b/gi, "")
    .replace(/\s+\d{1,2}(?:er|e|ème|eme)?(?:\s+arr(?:ondissement)?)?$/i, "")
    .replace(/\s+m[eé]tropole$/i, "")
    .replace(/\s+agglom[eé]ration$/i, "")
    .replace(/\s+agglo$/i, "")
    .replace(/\s+\d{2,5}$/, "")
    .replace(/[,;:\-–]+$/, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!clean || clean.length < 2) return "";
  return smartFrenchTitleCase(clean);
}

function extractCityAfterPostalCode(text?: string | null): string {
  if (!text) return "";
  const sanitized = text.replace(/\b(?:CS|BP|TSA)\s*\d{1,6}\b/gi, " ");
  const matches = Array.from(sanitized.matchAll(/\b\d{5}\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’\- ]{1,42})/g));
  if (matches.length === 0) return "";
  const lastCity = matches[matches.length - 1][1];
  return normalizeCityDisplayName(lastCity);
}

export function extractOfferCanonicalCities(offer: {
  location?: string | null;
  address?: string | null;
}): string[] {
  const rawLoc = (offer.location || "").trim();
  const rawAddr = (offer.address || "").trim();
  const results: string[] = [];
  const seenKeys = new Set<string>();

  const pushCity = (candidate: string) => {
    const clean = normalizeCityDisplayName(candidate);
    if (!clean) return;
    const key = normalizeCityKey(clean);
    if (!key || key === "france" || key === "remote" || key === "teletravail" || key === "toutes") return;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      results.push(clean);
    }
  };

  if (rawLoc) {
    const beforeParen = rawLoc.replace(/\s*\([^)]*\)/g, "").trim();

    if (beforeParen && !STREET_PREFIX_REGEX.test(beforeParen) && !/\b\d{5}\b/.test(beforeParen)) {
      if (beforeParen.includes("&")) {
        for (const part of beforeParen.split("&")) {
          pushCity(part);
        }
      } else {
        pushCity(beforeParen);
      }
    } else {
      const fromLocCp = extractCityAfterPostalCode(rawLoc);
      if (fromLocCp) {
        pushCity(fromLocCp);
      }
    }
  }

  if (results.length === 0 && rawAddr) {
    const fromAddrCp = extractCityAfterPostalCode(rawAddr);
    if (fromAddrCp) {
      pushCity(fromAddrCp);
    } else if (!STREET_PREFIX_REGEX.test(rawAddr)) {
      pushCity(rawAddr);
    }
  }

  return results;
}

export function getAllowedDeptsForCity(city: Pick<CityMetadata, "deptCode" | "name">): string[] {
  const normName = normalizeCityKey(city.name);
  const dept = (city.deptCode || "").toUpperCase();
  if (dept === "75" || normName === "paris") {
    return Array.from(IDF_DEPTS);
  }
  return dept ? [dept] : [];
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function doesOfferMatchDynamicLocation(
  offer: { location?: string | null; address?: string | null },
  filterLocation: string,
  cityMetaMap?: Record<string, CityMetadata>
): boolean {
  if (!filterLocation || filterLocation === "ALL") return true;

  const targetKey = normalizeCityKey(filterLocation);
  if (!targetKey) return true;

  // 1. Correspondance exacte sur les villes canoniques extraites de l'offre
  const offerCities = extractOfferCanonicalCities(offer);
  if (offerCities.some((c) => normalizeCityKey(c) === targetKey)) {
    return true;
  }

  // 2. Correspondance par mot complet dans location + address
  const fullNormalized = normalizeCityKey(`${offer.location || ""} ${offer.address || ""}`);
  if (fullNormalized) {
    const wordRe = new RegExp(`(?:^|\\s)${escapeRegExp(targetKey)}(?:\\s|$)`);
    if (wordRe.test(fullNormalized)) {
      return true;
    }
  }

  // 3. Correspondance par département / aire urbaine (ex: Paris ↔ IDF, ou banlieue du même département si non assignée à une autre ville épinglée)
  const offerDept = extractDeptFromText(offer.address) || extractDeptFromText(offer.location);
  if (targetKey === "paris" && offerDept && IDF_DEPTS.has(offerDept)) {
    return true;
  }

  const targetMeta = cityMetaMap?.[targetKey];
  if (targetMeta?.deptCode && offerDept) {
    const allowedDepts = getAllowedDeptsForCity(targetMeta);
    if (allowedDepts.includes(offerDept)) {
      // Évite qu'une ville explicitement différente et connue/épinglée dans le même département ne se mélange
      const hasOtherPinnedCity = offerCities.some((c) => {
        const ck = normalizeCityKey(c);
        return ck !== targetKey && Boolean(cityMetaMap?.[ck]);
      });
      if (!hasOtherPinnedCity) {
        return true;
      }
    }
  }

  return false;
}

export function formatScannedLocation(
  activeCity: Pick<CityMetadata, "name" | "postalCode" | "deptCode">,
  rawCommuneOrAddress?: string | null
): string {
  const detail = (rawCommuneOrAddress || "").trim();
  const cityName = normalizeCityDisplayName(activeCity.name) || activeCity.name;
  if (!detail) {
    return `${cityName} (${activeCity.postalCode || activeCity.deptCode})`;
  }
  const detailKey = normalizeCityKey(detail);
  const cityKey = normalizeCityKey(cityName);
  if (detailKey === cityKey) {
    return `${cityName} (${activeCity.postalCode || activeCity.deptCode})`;
  }
  // Si le détail commence déjà par "Ville ("
  if (normalizeCityKey(detail.split("(")[0] || "") === cityKey) {
    return detail;
  }
  return `${cityName} (${detail})`;
}

interface GeoApiCommuneRaw {
  nom?: string;
  code?: string;
  codesPostaux?: string[];
  centre?: {
    type?: string;
    coordinates?: [number, number];
  };
}

function mapGeoCommuneToCityMeta(item: GeoApiCommuneRaw): CityMetadata | null {
  const name = (item.nom || "").trim();
  const insee = (item.code || "").trim();
  const coords = item.centre?.coordinates;
  if (!name || !insee || !Array.isArray(coords) || coords.length < 2) return null;
  const postalCode = Array.isArray(item.codesPostaux) && item.codesPostaux[0] ? item.codesPostaux[0] : "";
  const deptCode = getDeptFromCode(insee) || getDeptFromCode(postalCode);
  return {
    name,
    insee,
    postalCode,
    deptCode,
    lon: Number(coords[0]),
    lat: Number(coords[1]),
    radius: DEFAULT_SCAN_RADIUS_KM
  };
}

interface BanFeatureRaw {
  properties?: {
    city?: string;
    name?: string;
    citycode?: string;
    postcode?: string;
    population?: number;
  };
  geometry?: {
    coordinates?: [number, number];
  };
}

function createTimedSignal(ms: number, externalSignal?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    }
  };
}

async function fetchCommunesFromGeoApi(
  trimmed: string,
  limit: number,
  externalSignal?: AbortSignal
): Promise<CityMetadata[]> {
  const isPostal = /^\d{4,5}$/.test(trimmed);
  const params = new URLSearchParams({
    fields: "nom,code,codesPostaux,centre",
    boost: "population",
    limit: String(limit)
  });
  if (isPostal) {
    params.set("codePostal", trimmed);
  } else {
    params.set("nom", trimmed);
  }

  const { signal, cleanup } = createTimedSignal(4500, externalSignal);
  try {
    const res = await fetch(`https://geo.api.gouv.fr/communes?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal
    });
    if (!res.ok) return [];
    const data = (await res.json()) as GeoApiCommuneRaw[];
    if (!Array.isArray(data)) return [];
    return data
      .map(mapGeoCommuneToCityMeta)
      .filter((c): c is CityMetadata => c !== null);
  } catch {
    return [];
  } finally {
    cleanup();
  }
}

async function fetchCommunesFromBanApi(
  trimmed: string,
  limit: number,
  externalSignal?: AbortSignal
): Promise<CityMetadata[]> {
  const isPostal = /^\d{5}$/.test(trimmed);
  const params = new URLSearchParams({
    q: trimmed,
    type: "municipality",
    limit: String(Math.max(limit * 3, 15))
  });
  if (isPostal) {
    params.set("postcode", trimmed);
  }

  const { signal, cleanup } = createTimedSignal(4500, externalSignal);
  try {
    const res = await fetch(`https://api-adresse.data.gouv.fr/search/?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { features?: BanFeatureRaw[] };
    const features = Array.isArray(json?.features) ? json.features : [];
    const wantsArrondissement = /arrondissement|\b\d{1,2}(?:er|e)\b/i.test(trimmed);

    const mapped: Array<CityMetadata & { pop: number }> = [];
    for (const f of features) {
      const p = f.properties;
      const coords = f.geometry?.coordinates;
      const rawName = (p?.city || p?.name || "").trim();
      const insee = (p?.citycode || "").trim();
      if (!rawName || !insee || !Array.isArray(coords) || coords.length < 2) continue;
      if (!isPostal && !wantsArrondissement && /\barrondissement\b/i.test(rawName)) {
        continue;
      }
      const postalCode = (p?.postcode || "").trim();
      const deptCode = getDeptFromCode(insee) || getDeptFromCode(postalCode);
      mapped.push({
        name: rawName,
        insee,
        postalCode,
        deptCode,
        lon: Number(coords[0]),
        lat: Number(coords[1]),
        radius: DEFAULT_SCAN_RADIUS_KM,
        pop: Number(p?.population || 0)
      });
    }

    const normQuery = normalizeCityKey(trimmed);
    mapped.sort((a, b) => {
      const aExact = normalizeCityKey(a.name) === normQuery ? 1 : 0;
      const bExact = normalizeCityKey(b.name) === normQuery ? 1 : 0;
      if (bExact !== aExact) return bExact - aExact;
      const aStarts = normalizeCityKey(a.name).startsWith(normQuery) ? 1 : 0;
      const bStarts = normalizeCityKey(b.name).startsWith(normQuery) ? 1 : 0;
      if (bStarts !== aStarts) return bStarts - aStarts;
      return b.pop - a.pop;
    });

    return mapped.slice(0, limit).map(({ pop: _pop, ...city }) => city);
  } catch {
    return [];
  } finally {
    cleanup();
  }
}

export async function searchFrenchCommunes(
  query: string,
  limit = 6,
  signal?: AbortSignal
): Promise<CityMetadata[]> {
  const trimmed = (query || "").trim();
  if (trimmed.length < 2) return [];

  const nonEmpty = (promise: Promise<CityMetadata[]>) =>
    promise.then((list) => {
      if (list.length === 0) throw new Error("empty");
      return list;
    });

  let rawResults: CityMetadata[] = [];
  try {
    // Course en parallèle entre geo.api.gouv.fr et api-adresse.data.gouv.fr (BAN officielle)
    // Si l'une est lente ou en timeout, l'autre répond en ~120ms sans jamais bloquer.
    rawResults = await Promise.any([
      nonEmpty(fetchCommunesFromGeoApi(trimmed, limit, signal)),
      nonEmpty(fetchCommunesFromBanApi(trimmed, limit, signal))
    ]);
  } catch {
    return [];
  }

  // Déduplique par code INSEE
  const seen = new Set<string>();
  const unique: CityMetadata[] = [];
  for (const c of rawResults) {
    if (seen.has(c.insee)) continue;
    seen.add(c.insee);
    unique.push(c);
    GEO_CITY_CACHE.set(normalizeCityKey(c.name), c);
  }
  return unique.slice(0, limit);
}

export async function resolveFrenchCityByName(name: string): Promise<CityMetadata | null> {
  const cleanName = normalizeCityDisplayName(name) || (name || "").trim();
  if (!cleanName) return null;

  const key = normalizeCityKey(cleanName);
  const cached = GEO_CITY_CACHE.get(key);
  if (cached) return cached;

  const suggestions = await searchFrenchCommunes(cleanName, 6);
  if (suggestions.length === 0) return null;

  const exact = suggestions.find((c) => normalizeCityKey(c.name) === key) || suggestions[0];
  GEO_CITY_CACHE.set(key, exact);
  return exact;
}
