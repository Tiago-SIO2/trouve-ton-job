import { isSchoolOrTrainingOffer, NON_WEB_AGENCY_REGEX } from "./email-verifier";
import { getSectorConfig, SectorId } from "./sectors";
import {
  CityMetadata,
  DEFAULT_SCAN_RADIUS_KM,
  formatScannedLocation,
  normalizeCityKey
} from "./cities";
import { BORDEAUX_METRO_CITY, isOfferInBordeauxMetropole } from "./stage-bordeaux";

export interface LiveFeedOffer extends Pick<import("./types").Offer,"mission"|"publishedAt"|"checkedAt"|"listingState"|"validThrough"|"sourceContract"> {
  id: string;
  board: "France Travail" | "HelloWork" | "Indeed" | "La Bonne Alternance" | "Adzuna" | "Partenaire";
  title: string;
  company: string;
  location: string;
  address?: string;
  cityKey: string;
  cityName: string;
  partnerUrl: string;
}

export function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&amp;/g, "&")
    .replace(/&apos;/g, "'")
    .replace(/&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

const STUDENT_EXCLUSION_REGEX =
  /(pas d[' ]?[eé]tudiant|temps plein|cadre|senior|infirmier|aide-soignant|m[eé]decin|pharmacien|comptable|soudeur|chauffeur pl|cariste|ma[cç]on)/i;
const TECH_EXCLUSION_REGEX =
  /(pas d[' ]?alternance|stage uniquement|commercial|t[eé]l[eé]conseiller|aide[- ]?soignant|infirmier|cariste|m[eé]canicien|coiffeur|boulanger|responsable technique|directeur technique|tech lead|lead\s+d[eé]veloppeur|\blead\b|architecte|senior|confirm[eé]|freelance|ind[eé]pendant|cdi\b)/i;

const STAGE_EXCLUSION_REGEX =
  /(pas de stage|commercial|t[eé]l[eé]conseiller|aide[- ]?soignant|infirmier|cariste|m[eé]canicien|coiffeur|boulanger|responsable technique|directeur technique|tech lead|lead\s+d[eé]veloppeur|\blead\b|architecte|senior|confirm[eé]|freelance|ind[eé]pendant|cdi\b|int[eé]rim|vendeur|magasinier|comptable|rh\b|recruteur)/i;

const DEV_WEB_TITLE_REGEX =
  /(d[eé]velopp|web|full.?stack|front.?end|back.?end|symfony|php|react|node|javascript|typescript|python|software|logiciel|wordpress|data|ia\b|informatique|appl?icatif)/i;

const NON_ALTERNANCE_CONTRACT_REGEX =
  /\b(cdi|profession\s+lib[eé]rale|profession\s+commerciale|int[eé]rim|franchise|freelance|ind[eé]pendant)\b/i;

const EXPLICIT_ALTERNANCE_REGEX =
  /\b(alternan\w*|apprenti\w*|professionnalisation|contrat\s+pro\w*)\b/i;

const EXPLICIT_STAGE_REGEX = /\b(stage|stagiaire|intern|internship)\b/i;

// Cache mémoire court pour le jeton OAuth2 France Travail API v2
let ftTokenCache: { token: string; expiresAt: number } | null = null;

async function getFranceTravailApiV2Token(): Promise<string | null> {
  const clientId = (process.env.FRANCE_TRAVAIL_CLIENT_ID || "").trim();
  const clientSecret = (process.env.FRANCE_TRAVAIL_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) return null;

  if (ftTokenCache && ftTokenCache.expiresAt > Date.now() + 30000) {
    return ftTokenCache.token;
  }

  try {
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: clientId,
      client_secret: clientSecret,
      scope: "api_offresdemploiv2 o2dsoffre"
    });
    const res = await fetch(
      "https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=%2Fpartenaire",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        signal: AbortSignal.timeout(2800)
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.access_token) return null;
    const ttlMs = (typeof data.expires_in === "number" ? data.expires_in : 1200) * 1000;
    ftTokenCache = { token: data.access_token, expiresAt: Date.now() + ttlMs };
    return data.access_token;
  } catch {
    return null;
  }
}

/**
 * France Travail API v2 officielle — ciblée strictement sur département 33 / commune 33063 (Bordeaux)
 * avec les mots-clés "stage développeur" et "stage web".
 */
export async function fetchFranceTravailApiV2StageBordeaux(): Promise<LiveFeedOffer[]> {
  const token = await getFranceTravailApiV2Token();
  if (!token) return [];

  const queries = [
    new URLSearchParams({
      commune: "33063",
      distance: "15",
      motsCles: "stage développeur",
      range: "0-19"
    }),
    new URLSearchParams({
      departement: "33",
      motsCles: "stage web",
      range: "0-19"
    })
  ];

  const results: LiveFeedOffer[] = [];
  const seenIds = new Set<string>();

  await Promise.all(
    queries.map(async (params) => {
      try {
        const res = await fetch(
          `https://api.francetravail.io/partenaire/offresdemploi/v2/offres/search?${params.toString()}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/json"
            },
            signal: AbortSignal.timeout(2800)
          }
        );
        if (!res.ok) return;
        const data = await res.json();
        const items: Array<Record<string, unknown>> = data?.resultats || [];

        for (const item of items) {
          const id = String(item.id || "").trim();
          const title = String(item.intitule || "").trim();
          if (!id || !title || seenIds.has(id)) continue;

          const entreprise = (item.entreprise as Record<string, unknown> | undefined) || {};
          const lieu = (item.lieuTravail as Record<string, unknown> | undefined) || {};
          const origine = (item.origineOffre as Record<string, unknown> | undefined) || {};
          const company = String(entreprise.nom || "Entreprise Bordeaux").trim();
          const rawPlace = String(lieu.libelle || lieu.codePostal || "33000 Bordeaux").trim();
          const codePostal = String(lieu.codePostal || "").trim();
          const address = codePostal && !rawPlace.includes(codePostal) ? `${rawPlace} (${codePostal})` : rawPlace;

          const typeContrat = String(item.typeContrat || item.typeContratLibelle || "");
          const desc = String(item.description || "").slice(0, 300);

          if (!EXPLICIT_STAGE_REGEX.test(`${title} ${typeContrat}`)) continue;
          if (STAGE_EXCLUSION_REGEX.test(title)) continue;
          if (!DEV_WEB_TITLE_REGEX.test(title)) continue;
          if (isSchoolOrTrainingOffer(`${company} ${title}`) || NON_WEB_AGENCY_REGEX.test(company)) continue;

          const formattedLoc = formatScannedLocation(BORDEAUX_METRO_CITY, address);
          if (!isOfferInBordeauxMetropole({ location: formattedLoc, address })) continue;

          seenIds.add(id);
          const partnerUrl =
            typeof origine.urlOrigine === "string" && origine.urlOrigine.startsWith("http")
              ? origine.urlOrigine
              : `https://candidat.francetravail.fr/offres/recherche/detail/${id}`;

          results.push({
            id: `ft-stage-${id}`, sourceContract: "STAGE",
            mission: String(item.description || "").slice(0,1500),
            publishedAt: typeof item.dateCreation === "string" ? item.dateCreation : undefined,
            board: "France Travail",
            title,
            company,
            location: formattedLoc,
            address,
            cityKey: "bordeaux",
            cityName: "Bordeaux",
            partnerUrl
          });
        }
      } catch {
        // Ignore transient timeout
      }
    })
  );

  return results;
}

/**
 * Adzuna API — requête ciblée what="stage developpeur web" & where="Bordeaux".
 * Active automatiquement lorsque ADZUNA_APP_ID et ADZUNA_APP_KEY sont configurées.
 */
export async function fetchAdzunaStageBordeaux(): Promise<LiveFeedOffer[]> {
  const appId = (process.env.ADZUNA_APP_ID || "").trim();
  const appKey = (process.env.ADZUNA_APP_KEY || "").trim();
  if (!appId || !appKey) return [];

  try {
    const params = new URLSearchParams({
      app_id: appId,
      app_key: appKey,
      what: "stage developpeur web",
      where: "Bordeaux",
      distance: "15",
      results_per_page: "20"
    });
    const res = await fetch(
      `https://api.adzuna.com/v1/api/jobs/fr/search/1?${params.toString()}`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(2800)
      }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const items: Array<Record<string, unknown>> = data?.results || [];
    const results: LiveFeedOffer[] = [];
    const seen = new Set<string>();

    for (const item of items) {
      const id = String(item.id || "").trim();
      const title = decodeHtmlEntities(String(item.title || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
      const compObj = (item.company as Record<string, unknown> | undefined) || {};
      const locObj = (item.location as Record<string, unknown> | undefined) || {};
      const company = decodeHtmlEntities(String(compObj.display_name || "").trim());
      const rawPlace = String(locObj.display_name || "Bordeaux 33000").trim();
      const redirectUrl = String(item.redirect_url || "").trim();

      if (!id || !title || !company || !redirectUrl.startsWith("http") || seen.has(id)) continue;
      if (!EXPLICIT_STAGE_REGEX.test(title)) continue;
      if (STAGE_EXCLUSION_REGEX.test(title)) continue;
      if (!DEV_WEB_TITLE_REGEX.test(title)) continue;
      if (isSchoolOrTrainingOffer(`${company} ${title}`) || NON_WEB_AGENCY_REGEX.test(company)) continue;

      const formattedLoc = formatScannedLocation(BORDEAUX_METRO_CITY, rawPlace);
      if (!isOfferInBordeauxMetropole({ location: formattedLoc, address: rawPlace })) continue;

      seen.add(id);
      results.push({
        id: `adzuna-stage-${id}`, sourceContract: "STAGE",
        mission: String(item.description || "").slice(0,1500),
        publishedAt: typeof item.created === "string" ? item.created : undefined,
        board: "Adzuna",
        title,
        company,
        location: formattedLoc,
        address: rawPlace,
        cityKey: "bordeaux",
        cityName: "Bordeaux",
        partnerUrl: redirectUrl
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function fetchLiveFranceTravailOffers(
  city: CityMetadata,
  keywords: string,
  mode: "STUDENT_JOB" | "TECH" | "STAGE",
  sectorId?: SectorId
): Promise<LiveFeedOffer[]> {
  const isCustomSector = Boolean(sectorId && sectorId !== "tech");
  const sectorCfg = isCustomSector ? getSectorConfig(sectorId) : null;
  const sectorTitleRegex = sectorCfg ? new RegExp(sectorCfg.titleIncludePattern, "i") : null;
  const effectiveCity = city;
  if (!effectiveCity?.insee) return [];

  const baseKw =
    keywords.replace(/\b(alternance|apprentissage|stage)\b/gi, "").trim() ||
    (sectorCfg ? sectorCfg.boardKeywords[0] : "developpeur web");
  const cleanKw =
    mode === "STAGE"
      ? `stage ${baseKw}`
      : mode === "TECH"
      ? `alternance ${baseKw}`
      : keywords;
  const radius =
    mode === "STAGE" && !isCustomSector && normalizeCityKey(city.name) === "bordeaux"
      ? 15
      : Math.min(Math.max(Math.round(effectiveCity.radius || DEFAULT_SCAN_RADIUS_KM), 5), 100);
  const url = `https://candidat.francetravail.fr/offres/recherche?lieux=${encodeURIComponent(effectiveCity.insee)}&rayon=${radius}&motsCles=${encodeURIComponent(cleanKw)}&offresPartenaires=true&tri=0`;
  const cityKey = normalizeCityKey(effectiveCity.name);

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html"
      },
      signal: AbortSignal.timeout(4500)
    });
    if (!res.ok) return [];
    const html = await res.text();
    const blocks = html.split(/<li[^>]+data-id-offre="/).slice(1);
    const results: LiveFeedOffer[] = [];

    for (const b of blocks.slice(0, 18)) {
      const id = b.split('"')[0]?.trim();
      const rawTitle = b.match(/class="media-heading-title">([^<]+)</)?.[1] || "";
      const subtextRaw = b.match(/class="subtext">([\s\S]*?)<\/p>/)?.[1] || "";
      const subtext = decodeHtmlEntities(subtextRaw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
      const contratRaw = b.match(/class="contrat">([\s\S]*?)<\/p>/)?.[1] || "";
      const contrat = decodeHtmlEntities(contratRaw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
      const originRaw = b.match(/Origine de l'offre\s*:\s*([^"]+)"/)?.[1]?.trim() || "France Travail";

      const title = decodeHtmlEntities(rawTitle);
      if (!id || !title) continue;
      if (mode === "STUDENT_JOB" && STUDENT_EXCLUSION_REGEX.test(title)) continue;

      const upperOrig = originRaw.toUpperCase();
      const board: LiveFeedOffer["board"] = upperOrig.includes("BONNE ALTERNANCE")
        ? "La Bonne Alternance"
        : upperOrig.includes("HELLOWORK")
        ? "HelloWork"
        : upperOrig.includes("INDEED")
        ? "Indeed"
        : "France Travail";

      if (mode === "TECH") {
        if (NON_ALTERNANCE_CONTRACT_REGEX.test(contrat)) continue;
        const isExplicitAlternance =
          board === "La Bonne Alternance" ||
          EXPLICIT_ALTERNANCE_REGEX.test(title) ||
          EXPLICIT_ALTERNANCE_REGEX.test(contrat);
        if (!isExplicitAlternance) continue;
        if (isSchoolOrTrainingOffer(`${title} ${subtext}`)) continue;
        if (isCustomSector && sectorTitleRegex) {
          if (/\b(senior|directeur|freelance|ind[eé]pendant|cdi)\b/i.test(title)) continue;
          if (!sectorTitleRegex.test(title)) continue;
        } else if (
          TECH_EXCLUSION_REGEX.test(title) ||
          !/(d[eé]velopp|web|full.?stack|symfony|php|react|software|logiciel)/i.test(title)
        ) {
          continue;
        }
      } else if (mode === "STAGE") {
        if (board === "La Bonne Alternance") continue;
        const isExplicitStage = EXPLICIT_STAGE_REGEX.test(title) || EXPLICIT_STAGE_REGEX.test(contrat);
        if (!isExplicitStage) continue;
        if (isSchoolOrTrainingOffer(`${title} ${subtext}`)) continue;
        if (isCustomSector && sectorTitleRegex) {
          if (/\b(senior|directeur|freelance|cdi|int[eé]rim)\b/i.test(title)) continue;
          if (!sectorTitleRegex.test(title)) continue;
        } else if (STAGE_EXCLUSION_REGEX.test(title) || !DEV_WEB_TITLE_REGEX.test(title)) {
          continue;
        }
      }

      // Extraction "Entreprise - 69 - Lyon" ou "Entreprise - 2A - Ajaccio"
      const parts = subtext.split(/\s+-\s+/);
      let company = mode === "STAGE" && !isCustomSector && normalizeCityKey(city.name) === "bordeaux" ? "Entreprise Bordeaux" : "Entreprise Recruteur";
      let rawPlace = "";
      if (parts.length >= 3 && /^(?:\d{2,3}|2[AB])$/i.test(parts[parts.length - 2]?.trim() || "")) {
        company = parts.slice(0, -2).join(" - ").trim() || company;
        rawPlace = `${parts[parts.length - 1].trim()} - ${parts[parts.length - 2].trim()}`;
      } else if (parts.length === 2 && /^(?:\d{2,3}|2[AB])$/i.test(parts[0]?.trim() || "")) {
        rawPlace = `${parts[1].trim()} - ${parts[0].trim()}`;
      }

      const location = rawPlace;

      if (
        (mode === "TECH" || mode === "STAGE") &&
        (isSchoolOrTrainingOffer(company) || (!isCustomSector && NON_WEB_AGENCY_REGEX.test(company)))
      ) {
        continue;
      }
      if (mode === "STAGE" && !isCustomSector && normalizeCityKey(city.name) === "bordeaux" && !isOfferInBordeauxMetropole({ location, address: rawPlace })) {
        continue;
      }

      results.push({
        id: mode === "STAGE" ? `ft-stage-${sectorId || "tech"}-${id}` : `ft-${sectorId || "tech"}-${id}`,
        board,
        sourceContract: mode === "STUDENT_JOB" ? undefined : mode,
        title,
        company,
        location,
        address: rawPlace,
        cityKey,
        cityName: effectiveCity.name,
        partnerUrl: `https://candidat.francetravail.fr/offres/recherche/detail/${id}`
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function fetchLiveHelloWorkOffers(
  city: CityMetadata,
  keywords: string,
  mode: "STUDENT_JOB" | "TECH" | "STAGE",
  sectorId?: SectorId
): Promise<LiveFeedOffer[]> {
  const isCustomSector = Boolean(sectorId && sectorId !== "tech");
  const sectorCfg = isCustomSector ? getSectorConfig(sectorId) : null;
  const sectorTitleRegex = sectorCfg ? new RegExp(sectorCfg.titleIncludePattern, "i") : null;
  const effectiveCity = city;
  if (!effectiveCity?.name) return [];
  const radius =
    mode === "STAGE" && !isCustomSector && normalizeCityKey(city.name) === "bordeaux"
      ? 20
      : Math.min(Math.max(Math.round(effectiveCity.radius || DEFAULT_SCAN_RADIUS_KM), 5), 100);
  const hwRay = radius <= 20 ? 20 : 30;
  const cleanKw =
    mode === "STAGE"
      ? keywords.replace(/\b(stage|stagiaire|alternance|apprentissage)\b/gi, "").trim() ||
        (sectorCfg ? sectorCfg.boardKeywords[0] : "developpeur web")
      : mode === "TECH"
      ? keywords.replace(/\b(alternance|apprentissage)\b/gi, "").trim() ||
        (sectorCfg ? sectorCfg.boardKeywords[0] : "developpeur web")
      : keywords.trim() || "job etudiant";
  const contractParam = mode === "STAGE" ? "&c=Stage" : mode === "TECH" ? "&c=Alternance" : "";
  const url = `https://www.hellowork.com/fr-fr/emploi/recherche.html?k=${encodeURIComponent(cleanKw)}&l=${encodeURIComponent(effectiveCity.name)}&ray=${hwRay}${contractParam}`;
  const cityKey = normalizeCityKey(effectiveCity.name);

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html"
      },
      signal: AbortSignal.timeout(4500)
    });
    if (!res.ok) return [];
    const html = await res.text();
    const cards = Array.from(html.matchAll(/<a\b(?=[^>]*\bhref=["'](\/fr-fr\/emplois\/(\d+)\.html)(?:\?[^"']*)?["'])(?=[^>]*\btitle="([^"]+)")[^>]*>/gi));
    const results: LiveFeedOffer[] = [];
    const seen = new Set<string>();

    for (const m of cards) {
      const href = m[1];
      const hwId = m[2];
      const fullTitle = decodeHtmlEntities(m[3]);
      if (!hwId || seen.has(hwId)) continue;
      seen.add(hwId);

      const parts = fullTitle.split(" - ");
      const company = parts.length > 1 ? parts[parts.length - 1].trim() : `Entreprise ${effectiveCity.name}`;
      const title = parts.length > 1 ? parts.slice(0, -1).join(" - ").trim() : fullTitle;

      if (mode === "STUDENT_JOB" && STUDENT_EXCLUSION_REGEX.test(title)) continue;
      if (mode === "TECH") {
        if (isSchoolOrTrainingOffer(`${title} ${company}`)) continue;
        if (isCustomSector && sectorTitleRegex) {
          if (/\b(senior|directeur|freelance|cdi)\b/i.test(title) || !sectorTitleRegex.test(title)) continue;
        } else if (
          TECH_EXCLUSION_REGEX.test(title) ||
          NON_WEB_AGENCY_REGEX.test(company) ||
          !/(d[eé]velopp|web|full.?stack|symfony|php|react|software|logiciel)/i.test(title)
        ) {
          continue;
        }
      }
      if (mode === "STAGE") {
        if (isSchoolOrTrainingOffer(`${title} ${company}`)) continue;
        if (isCustomSector && sectorTitleRegex) {
          if (/\b(senior|directeur|freelance|cdi|int[eé]rim)\b/i.test(title) || !sectorTitleRegex.test(title)) continue;
        } else if (
          STAGE_EXCLUSION_REGEX.test(title) ||
          NON_WEB_AGENCY_REGEX.test(company) ||
          !DEV_WEB_TITLE_REGEX.test(title)
        ) {
          continue;
        }
      }

      // La ville saisie est le centre de recherche, pas l’adresse de l’annonce.
      const rawPlace = "";
      const location = "";
      results.push({
        id: mode === "STAGE" ? `hw-stage-${sectorId || "tech"}-${hwId}` : `hw-${sectorId || "tech"}-${hwId}`,
        board: "HelloWork",
        title,
        company,
        location,
        address: rawPlace,
        cityKey,
        cityName: effectiveCity.name,
        partnerUrl: `https://www.hellowork.com${href}`
      });
      if (results.length >= 14) break;
    }
    return results;
  } catch {
    return [];
  }
}
