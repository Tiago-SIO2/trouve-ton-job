import fs from "fs";
import path from "path";

import { ApplicationFollowUpStatus, Offer, OfferStatus } from "./types";
import { buildAuthenticCoverLetter, buildCompanySummary, buildInterviewPitch } from "./letter";

const FORBIDDEN_NON_TECH_DB_REGEX =
  /(financ|assurance|retraite|banque|immobilier|courtage|patrimoine|comptab|change|interchange|mensualit|valofi|aquifinance|adhap|commerce de gros|commerce de d[eé]tail|r[eé]paration d'ordinateurs|h[oô]pital|centre hospitalier|getir|circet|armatis|fm logistic|secr[eé]tariat|chauss[eé]a|caravane|chefferie.*sant|aubert.*duval|dalkia|black.*star|noza|\bcimpa\b|\bairbus\b|\bthales\b|\bsafran\b|\bdassault\b|\bspie\b|\balstom\b|\bsegula\b|\bassystem\b|\bexpleo\b|\bfiducial\b|\bcerfrance\b|\bkpmg\b|\bdeloitte\b|\bpwc\b|\bmazars\b|\bmanpower\b|\badecco\b|\brandstad\b|\bproman\b|\bsynergie\b)/i;

function isStrictTargetSector(offer: Offer): boolean {
  if (offer.status === "Postulé") return true;

  if (offer.category !== "STUDENT_JOB") {
    const text = ((offer.company || "") + " " + (offer.title || "")).toLowerCase();
    if (FORBIDDEN_NON_TECH_DB_REGEX.test(text)) {
      return false;
    }
  }

  return true;
}

const BUNDLED_DB_PATH = path.join(process.cwd(), "data", "offers.json");
const STUDENT_JOBS_DB_PATH = path.join(process.cwd(), "data", "student_jobs.json");
const TMP_DB_PATH = path.join(path.join(process.cwd(),"data","cache-v3"), "pulsehire_offers.json");
const APPLIED_REGISTRY_PATH = path.join(process.cwd(), "data", "applied_registry.json");
const TMP_APPLIED_REGISTRY_PATH = path.join(path.join(process.cwd(),"data","cache-v3"), "pulsehire_applied_registry.json");

interface AppliedEntry {
  status: OfferStatus;
  appliedAt?: string;
  followUpStatus?: ApplicationFollowUpStatus;
}

type AppliedRegistry = Record<string, AppliedEntry>;

let memoryCache: Offer[] | null = null;

function readJsonOffers(filePath: string): Offer[] {
  if (!fs.existsSync(filePath)) return [];
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Offer[]) : [];
  } catch {
    return [];
  }
}

function readAppliedRegistry(): AppliedRegistry {
  const reg: AppliedRegistry = {};
  for (const p of [APPLIED_REGISTRY_PATH, TMP_APPLIED_REGISTRY_PATH]) {
    if (fs.existsSync(p)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(p, "utf-8"));
        Object.assign(reg, parsed);
      } catch {
        // Ignore
      }
    }
  }
  return reg;
}

function writeAppliedRegistry(reg: AppliedRegistry): void {
  const payload = JSON.stringify(reg, null, 2);
  try {
    const dir = path.dirname(APPLIED_REGISTRY_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(APPLIED_REGISTRY_PATH, payload, "utf-8");
  } catch {
    // Ignore on read-only FS
  }
  try {
    fs.writeFileSync(TMP_APPLIED_REGISTRY_PATH, payload, "utf-8");
  } catch {
    // Ignore
  }
}

function getOfferKeys(offer: Offer): string[] {
  const keys = [`id:${offer.id}`];
  if (offer.domain) keys.push(`dom:${offer.domain.toLowerCase()}`);
  if (offer.company) keys.push(`comp:${offer.company.trim().toLowerCase()}`);
  if (offer.siret) keys.push(`siret:${offer.siret.trim()}`);
  return keys;
}

function enforceAppliedRegistry(offers: Offer[], registry: AppliedRegistry): Offer[] {
  return offers.map((offer) => {
    const keys = getOfferKeys(offer);
    for (const k of keys) {
      if (registry[k] && registry[k].status === "Postulé") {
        return {
          ...offer,
          status: "Postulé",
          appliedAt: registry[k].appliedAt || offer.appliedAt || new Date().toISOString(),
          followUpStatus: registry[k].followUpStatus || offer.followUpStatus || "Candidature envoyée"
        };
      }
    }
    return offer;
  });
}

export function getOffers(): Offer[] {
  const bundled = readJsonOffers(BUNDLED_DB_PATH);
  const studentJobs = readJsonOffers(STUDENT_JOBS_DB_PATH);
  const tmp = readJsonOffers(TMP_DB_PATH);
  const registry = readAppliedRegistry();

  // Enregistre aussi dans le registre toute offre déjà marquée "Postulé"
  let registryChanged = false;
  for (const list of [bundled, studentJobs, tmp, memoryCache || []]) {
    for (const o of list) {
      if (o && o.status === "Postulé") {
        for (const k of getOfferKeys(o)) {
          if (!registry[k]) {
            registry[k] = {
              status: "Postulé",
              appliedAt: o.appliedAt,
              followUpStatus: o.followUpStatus
            };
            registryChanged = true;
          }
        }
      }
    }
  }
  if (registryChanged) {
    writeAppliedRegistry(registry);
  }

  const mergedMap = new Map<string, Offer>();
  const sourceLists = [memoryCache || [], tmp, [...bundled, ...studentJobs]];
  for (const list of sourceLists) {
    for (const offer of list) {
      if (!offer || !offer.company) continue;

      if (!isStrictTargetSector(offer)) {
        continue;
      }

      if (offer.category === "STUDENT_JOB") {
        mergedMap.set(offer.id, offer);
        continue;
      }

      const isLbaOffer = !offer.selectedEmail || !offer.selectedEmail.includes("@");
      const needsLetterUpgrade =
        !offer.generatedLetter ||
        !offer.generatedLetter.trim().startsWith("Bonjour") ||
        offer.generatedLetter.includes("à partir de septembre 2026") ||
        (isLbaOffer && offer.generatedLetter.length > 980);

      const enrichedOffer: Offer = {
        ...offer,
        companySummary:
          offer.companySummary ||
          buildCompanySummary(
            offer.company,
            offer.title,
            offer.location,
            offer.tags || ["PHP", "Symfony", "JavaScript", "Python", "SQL"],
            undefined,
            offer.directorName
          ),
        interviewTips:
          offer.interviewTips ||
          buildInterviewPitch(
            offer.company,
            offer.tags || ["PHP", "Symfony", "JavaScript", "Python", "SQL"]
          ),
        generatedLetter: needsLetterUpgrade
          ? buildAuthenticCoverLetter(
              offer.company,
              offer.title,
              offer.location,
              offer.tags || ["PHP", "Symfony", "JavaScript", "Python", "SQL"],
              offer.directorName,
              offer.selectedEmail
            )
          : offer.generatedLetter
      };

      const key = (enrichedOffer.siret || enrichedOffer.domain || enrichedOffer.company).toLowerCase();
      const existing = mergedMap.get(key);
      if (!existing) {
        mergedMap.set(key, enrichedOffer);
      } else if (enrichedOffer.status === "Postulé" && existing.status !== "Postulé") {
        mergedMap.set(key, enrichedOffer);
      }
    }
  }

  const result = enforceAppliedRegistry(Array.from(mergedMap.values()), registry);
  memoryCache = result;
  return result;
}

export function saveOffers(offers: Offer[]): void {
  const registry = readAppliedRegistry();
  const enforced = enforceAppliedRegistry(offers, registry);
  memoryCache = enforced;
  const payload = JSON.stringify(enforced, null, 2);

  try {
    const dir = path.dirname(BUNDLED_DB_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(BUNDLED_DB_PATH, payload, "utf-8");
  } catch {
    // Sur Vercel read-only
  }

  try {
    fs.writeFileSync(TMP_DB_PATH, payload, "utf-8");
  } catch {
    // Ignore
  }
}

export function deleteOffer(id: string): boolean {
  const offers = getOffers();
  const target = offers.find((o) => o.id === id);
  if (!target) return false;

  const registry = readAppliedRegistry();
  for (const k of getOfferKeys(target)) {
    delete registry[k];
  }
  writeAppliedRegistry(registry);

  const filtered = offers.filter((o) => o.id !== id);
  memoryCache = filtered;

  const payload = JSON.stringify(filtered, null, 2);
  try {
    fs.writeFileSync(BUNDLED_DB_PATH, payload, "utf-8");
  } catch {
    // Ignore
  }
  try {
    fs.writeFileSync(TMP_DB_PATH, payload, "utf-8");
  } catch {
    // Ignore
  }

  return true;
}

export function updateOffer(id: string, partial: Partial<Offer>): Offer | null {
  const offers = getOffers();
  const idx = offers.findIndex((o) => o.id === id);
  if (idx === -1) return null;

  const updated: Offer = { ...offers[idx], ...partial };
  const registry = readAppliedRegistry();

  if (partial.status === "Postulé") {
    for (const k of getOfferKeys(updated)) {
      registry[k] = {
        status: "Postulé",
        appliedAt: updated.appliedAt || new Date().toISOString(),
        followUpStatus: updated.followUpStatus || "Candidature envoyée"
      };
    }
    writeAppliedRegistry(registry);
  } else if (partial.status) {
    for (const k of getOfferKeys(updated)) {
      delete registry[k];
    }
    writeAppliedRegistry(registry);
  }

  offers[idx] = updated;
  saveOffers(offers);
  return offers[idx];
}
