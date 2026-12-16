import { CityMetadata, Offer } from "@/lib/types";
import { extractOfferCanonicalCities, normalizeCityKey } from "@/lib/cities";

export interface GeoPoint {
  lat: number;
  lon: number;
  cityLabel: string;
}

// Registre GPS intégré (0 € d'API, chargement instantané) : grandes métropoles + communes Bordeaux Métropole & IDF
export const FRENCH_CITY_COORDS: Record<string, { lat: number; lon: number; label: string }> = {
  // Bordeaux & Bordeaux Métropole
  bordeaux: { lat: 44.8378, lon: -0.5792, label: "Bordeaux" },
  merignac: { lat: 44.8386, lon: -0.6436, label: "Mérignac" },
  pessac: { lat: 44.8067, lon: -0.6311, label: "Pessac" },
  talence: { lat: 44.8026, lon: -0.5881, label: "Talence" },
  begles: { lat: 44.8086, lon: -0.5489, label: "Bègles" },
  bruges: { lat: 44.8836, lon: -0.6119, label: "Bruges" },
  cenon: { lat: 44.8572, lon: -0.5314, label: "Cenon" },
  "le bouscat": { lat: 44.8644, lon: -0.5989, label: "Le Bouscat" },
  eysines: { lat: 44.8856, lon: -0.6503, label: "Eysines" },
  gradignan: { lat: 44.7725, lon: -0.6156, label: "Gradignan" },
  lormont: { lat: 44.8789, lon: -0.5219, label: "Lormont" },
  "villenave d ornon": { lat: 44.7794, lon: -0.5664, label: "Villenave-d'Ornon" },
  floirac: { lat: 44.8369, lon: -0.5264, label: "Floirac" },
  blanquefort: { lat: 44.9106, lon: -0.6383, label: "Blanquefort" },
  "le haillan": { lat: 44.8722, lon: -0.6775, label: "Le Haillan" },
  "saint medard en jalles": { lat: 44.8958, lon: -0.7178, label: "Saint-Médard-en-Jalles" },
  bassens: { lat: 44.9017, lon: -0.5172, label: "Bassens" },
  "artigues pres bordeaux": { lat: 44.8617, lon: -0.4919, label: "Artigues-près-Bordeaux" },
  "carbon blanc": { lat: 44.8964, lon: -0.5061, label: "Carbon-Blanc" },
  "ambares et lagrave": { lat: 44.9258, lon: -0.4864, label: "Ambarès-et-Lagrave" },
  "saint jean d illac": { lat: 44.8375, lon: -0.7836, label: "Saint-Jean-d'Illac" },
  cestas: { lat: 44.7453, lon: -0.6828, label: "Cestas" },
  arcachon: { lat: 44.6614, lon: -1.1681, label: "Arcachon" },
  libourne: { lat: 44.9153, lon: -0.2419, label: "Libourne" },

  // Paris & Île-de-France
  paris: { lat: 48.8566, lon: 2.3522, label: "Paris" },
  "la defense": { lat: 48.8919, lon: 2.2383, label: "La Défense" },
  courbevoie: { lat: 48.8967, lon: 2.2567, label: "Courbevoie" },
  puteaux: { lat: 48.8842, lon: 2.2397, label: "Puteaux" },
  nanterre: { lat: 48.8924, lon: 2.2069, label: "Nanterre" },
  "boulogne billancourt": { lat: 48.8397, lon: 2.2399, label: "Boulogne-Billancourt" },
  "levallois perret": { lat: 48.8932, lon: 2.2879, label: "Levallois-Perret" },
  "neuilly sur seine": { lat: 48.8848, lon: 2.2697, label: "Neuilly-sur-Seine" },
  "issy les moulineaux": { lat: 48.8245, lon: 2.2743, label: "Issy-les-Moulineaux" },
  clichy: { lat: 48.9044, lon: 2.3064, label: "Clichy" },
  montreuil: { lat: 48.8638, lon: 2.4485, label: "Montreuil" },
  "saint denis": { lat: 48.9362, lon: 2.3574, label: "Saint-Denis" },
  "saint ouen": { lat: 48.9119, lon: 2.3342, label: "Saint-Ouen" },
  vincennes: { lat: 48.8473, lon: 2.4395, label: "Vincennes" },
  versailles: { lat: 48.8049, lon: 2.1204, label: "Versailles" },
  massy: { lat: 48.7308, lon: 2.2713, label: "Massy" },
  creteil: { lat: 48.7904, lon: 2.4556, label: "Créteil" },

  // Grandes métropoles françaises
  lyon: { lat: 45.764, lon: 4.8357, label: "Lyon" },
  villeurbanne: { lat: 45.7719, lon: 4.8902, label: "Villeurbanne" },
  marseille: { lat: 43.2965, lon: 5.3698, label: "Marseille" },
  "aix en provence": { lat: 43.5297, lon: 5.4474, label: "Aix-en-Provence" },
  toulouse: { lat: 43.6047, lon: 1.4442, label: "Toulouse" },
  blagnac: { lat: 43.6358, lon: 1.3911, label: "Blagnac" },
  labege: { lat: 43.5289, lon: 1.5311, label: "Labège" },
  lille: { lat: 50.6292, lon: 3.0573, label: "Lille" },
  "villeneuve d ascq": { lat: 50.6233, lon: 3.1443, label: "Villeneuve-d'Ascq" },
  roubaix: { lat: 50.6927, lon: 3.1778, label: "Roubaix" },
  nantes: { lat: 47.2184, lon: -1.5536, label: "Nantes" },
  "saint herblain": { lat: 47.2111, lon: -1.6514, label: "Saint-Herblain" },
  strasbourg: { lat: 48.5734, lon: 7.7521, label: "Strasbourg" },
  montpellier: { lat: 43.6108, lon: 3.8767, label: "Montpellier" },
  nice: { lat: 43.7102, lon: 7.262, label: "Nice" },
  "sophia antipolis": { lat: 43.6163, lon: 7.0552, label: "Sophia Antipolis" },
  antibes: { lat: 43.5804, lon: 7.1251, label: "Antibes" },
  rennes: { lat: 48.1173, lon: -1.6778, label: "Rennes" },
  "cesson sevigne": { lat: 48.1211, lon: -1.6039, label: "Cesson-Sévigné" },
  grenoble: { lat: 45.1885, lon: 5.7245, label: "Grenoble" },
  pau: { lat: 43.2951, lon: -0.3708, label: "Pau" },
  bayonne: { lat: 43.4929, lon: -1.4748, label: "Bayonne" },
  biarritz: { lat: 43.4832, lon: -1.5586, label: "Biarritz" },
  anglet: { lat: 43.485, lon: -1.5183, label: "Anglet" },
  "la rochelle": { lat: 46.1603, lon: -1.1511, label: "La Rochelle" },
  poitiers: { lat: 46.5802, lon: 0.3404, label: "Poitiers" },
  limoges: { lat: 45.8336, lon: 1.2611, label: "Limoges" },
  tours: { lat: 47.3941, lon: 0.6848, label: "Tours" },
  angers: { lat: 47.4784, lon: -0.5632, label: "Angers" },
  dijon: { lat: 47.322, lon: 5.0415, label: "Dijon" },
  rouen: { lat: 49.4432, lon: 1.0999, label: "Rouen" },
  caen: { lat: 49.1829, lon: -0.3707, label: "Caen" },
  "clermont ferrand": { lat: 45.7772, lon: 3.087, label: "Clermont-Ferrand" },
  nancy: { lat: 48.6921, lon: 6.1844, label: "Nancy" },
  metz: { lat: 49.1193, lon: 6.1757, label: "Metz" },
  reims: { lat: 49.2583, lon: 4.0317, label: "Reims" },
  annecy: { lat: 45.8992, lon: 6.1294, label: "Annecy" },
  toulon: { lat: 43.1242, lon: 5.928, label: "Toulon" },
  perpignan: { lat: 42.6887, lon: 2.8948, label: "Perpignan" },
  brest: { lat: 48.3904, lon: -4.4861, label: "Brest" },
  orleans: { lat: 47.9029, lon: 1.9093, label: "Orléans" },
  "le mans": { lat: 48.0061, lon: 0.1996, label: "Le Mans" },
  amiens: { lat: 49.8941, lon: 2.2958, label: "Amiens" },
  besancon: { lat: 47.2378, lon: 6.0241, label: "Besançon" },
  mulhouse: { lat: 47.7508, lon: 7.3359, label: "Mulhouse" },
  nimes: { lat: 43.8367, lon: 4.3601, label: "Nîmes" },
  avignon: { lat: 43.9493, lon: 4.8055, label: "Avignon" },
  valence: { lat: 44.9334, lon: 4.8924, label: "Valence" }
};

// Repli départemental pour ne jamais perdre une PME de France sur la carte
const DEPT_FALLBACK_COORDS: Record<string, { lat: number; lon: number; label: string }> = {
  "33": { lat: 44.8378, lon: -0.5792, label: "Gironde (33)" },
  "75": { lat: 48.8566, lon: 2.3522, label: "Paris (75)" },
  "92": { lat: 48.865, lon: 2.24, label: "Hauts-de-Seine (92)" },
  "93": { lat: 48.91, lon: 2.45, label: "Seine-Saint-Denis (93)" },
  "94": { lat: 48.79, lon: 2.46, label: "Val-de-Marne (94)" },
  "78": { lat: 48.805, lon: 2.12, label: "Yvelines (78)" },
  "91": { lat: 48.63, lon: 2.44, label: "Essonne (91)" },
  "95": { lat: 49.03, lon: 2.08, label: "Val-d'Oise (95)" },
  "69": { lat: 45.764, lon: 4.8357, label: "Rhône (69)" },
  "13": { lat: 43.2965, lon: 5.3698, label: "Bouches-du-Rhône (13)" },
  "31": { lat: 43.6047, lon: 1.4442, label: "Haute-Garonne (31)" },
  "59": { lat: 50.6292, lon: 3.0573, label: "Nord (59)" },
  "44": { lat: 47.2184, lon: -1.5536, label: "Loire-Atlantique (44)" },
  "67": { lat: 48.5734, lon: 7.7521, label: "Bas-Rhin (67)" },
  "34": { lat: 43.6108, lon: 3.8767, label: "Hérault (34)" },
  "06": { lat: 43.7102, lon: 7.262, label: "Alpes-Maritimes (06)" },
  "35": { lat: 48.1173, lon: -1.6778, label: "Ille-et-Vilaine (35)" },
  "38": { lat: 45.1885, lon: 5.7245, label: "Isère (38)" },
  "64": { lat: 43.35, lon: -0.95, label: "Pyrénées-Atlantiques (64)" }
};

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function resolveCityCenter(
  cityName: string,
  cityMetaCache?: Record<string, CityMetadata>
): GeoPoint | null {
  const key = normalizeCityKey(cityName);
  if (!key || key === "all" || key === "france") return null;

  const cached = cityMetaCache?.[key];
  if (cached && Number.isFinite(cached.lat) && Number.isFinite(cached.lon)) {
    return { lat: cached.lat, lon: cached.lon, cityLabel: cached.name };
  }

  const direct = FRENCH_CITY_COORDS[key];
  if (direct) return { lat: direct.lat, lon: direct.lon, cityLabel: direct.label };

  // Match partiel si "Bordeaux Centre" ou "Lyon 3e"
  for (const [k, v] of Object.entries(FRENCH_CITY_COORDS)) {
    if (key.includes(k) || k.includes(key)) {
      return { lat: v.lat, lon: v.lon, cityLabel: v.label };
    }
  }
  return null;
}

export function resolveOfferGeoPoint(
  offer: Offer,
  cityMetaCache?: Record<string, CityMetadata>
): GeoPoint | null {
  const fullText = `${offer.location || ""} ${offer.address || ""}`;
  const fullNorm = normalizeCityKey(fullText);

  let base: GeoPoint | null = null;
  let spreadKm = 2.6;

  // 1. D'abord cherche une commune précise mentionnée (ex: "Mérignac", "Pessac", "Talence", "Villeurbanne")
  for (const [k, v] of Object.entries(FRENCH_CITY_COORDS)) {
    if (k.length < 4) continue;
    const re = new RegExp(`(?:^|\\s)${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`);
    if (re.test(fullNorm)) {
      // Préfère une commune plus spécifique que "bordeaux" ou "paris" si les deux apparaissent ("Bordeaux (Mérignac)")
      if (!base || (base.cityLabel === "Bordeaux" && v.label !== "Bordeaux") || (base.cityLabel === "Paris" && v.label !== "Paris")) {
        base = { lat: v.lat, lon: v.lon, cityLabel: v.label };
        spreadKm = v.label === "Bordeaux" || v.label === "Paris" ? 2.8 : 1.4;
      }
    }
  }

  // 2. Sinon via les villes canoniques extraites + cache geo.api.gouv.fr
  if (!base) {
    const cities = extractOfferCanonicalCities(offer);
    for (const c of cities) {
      const found = resolveCityCenter(c, cityMetaCache);
      if (found) {
        base = found;
        break;
      }
    }
  }

  // 3. Repli par code postal / département
  if (!base) {
    const cpMatch = fullText.match(/\b(\d{2})\d{3}\b/) || fullText.match(/\((\d{2})\)/);
    if (cpMatch && DEPT_FALLBACK_COORDS[cpMatch[1]]) {
      const d = DEPT_FALLBACK_COORDS[cpMatch[1]];
      base = { lat: d.lat, lon: d.lon, cityLabel: d.label };
      spreadKm = 3.5;
    }
  }

  if (!base) return null;

  // Micro-dispersion déterministe (anneau concentrique) basée sur l'ID + nom de l'entreprise
  // pour que 20 PME d'une même ville soient toutes lisibles et cliquables sans jamais bouger
  const h1 = deterministicHash(`${offer.id}-${offer.company}-lat`);
  const h2 = deterministicHash(`${offer.company}-${offer.domain}-lon`);
  const angle = ((h1 % 3600) / 3600) * Math.PI * 2;
  const distFraction = 0.18 + ((h2 % 1000) / 1000) * 0.82;
  const distKm = distFraction * spreadKm;

  const dLat = (distKm / 111) * Math.cos(angle);
  const dLon = (distKm / (111 * Math.cos((base.lat * Math.PI) / 180))) * Math.sin(angle);

  return {
    lat: base.lat + dLat,
    lon: base.lon + dLon,
    cityLabel: base.cityLabel
  };
}
