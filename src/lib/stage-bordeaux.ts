import { CityMetadata, Offer } from "./types";

export const BORDEAUX_METRO_CITY: CityMetadata = {
  name: "Bordeaux",
  insee: "33063",
  postalCode: "33000",
  deptCode: "33",
  lat: 44.837789,
  lon: -0.57918,
  radius: 15
};

export type StageBordeauxZone =
  | "ALL"
  | "BORDEAUX_CENTRE"
  | "MERIGNAC_PESSAC"
  | "BEGLES_RIVE_DROITE"
  | "AGENCES_PME";

export const STAGE_BORDEAUX_ZONES: Array<{ id: StageBordeauxZone; label: string }> = [
  { id: "ALL", label: "Toutes (Bordeaux)" },
  { id: "BORDEAUX_CENTRE", label: "Bordeaux Centre" },
  { id: "MERIGNAC_PESSAC", label: "Mérignac / Pessac" },
  { id: "BEGLES_RIVE_DROITE", label: "Bègles / Rive Droite" },
  { id: "AGENCES_PME", label: "Agences & PME" }
];

const LEGAL_FORMS_REGEX =
  /\b(sasu|sas|sarlu|sarl|eurl|sa|snc|sci|scop|selarl|selas|eirl|ei|gie|holding|societe|ets|etablissements|cie|inc|ltd|llc|gmbh|ag)\b/gi;

/**
 * Normalise un nom d'entreprise pour une déduplication croisée stricte :
 * - minuscules
 * - suppression des accents
 * - suppression du texte entre parenthèses ex: "Acme (Agence Web)" -> "acme"
 * - suppression des formes juridiques (SAS, SARL, EURL, SASU, SA, etc.)
 * - suppression de la ponctuation et des espaces superflus
 */
export function normalizeCompanyName(name?: string | null): string {
  if (!name || typeof name !== "string") return "";
  const withoutParens = name.replace(/\([^)]*\)/g, " ");
  const cleaned = withoutParens
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(LEGAL_FORMS_REGEX, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Si tout le nom était une forme juridique (rare), retomber sur le texte sans accents
  if (!cleaned) {
    return withoutParens
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .trim();
  }
  return cleaned;
}

export function normalizeEmailForDedupe(email?: string | null): string {
  if (!email || typeof email !== "string") return "";
  const trimmed = email.trim().toLowerCase();
  if (!trimmed.includes("@") || /\s/.test(trimmed)) return "";
  return trimmed;
}

export const BORDEAUX_METRO_POSTAL_CODES = new Set([
  "33000",
  "33100",
  "33110",
  "33130",
  "33140",
  "33150",
  "33170",
  "33185",
  "33200",
  "33270",
  "33290",
  "33300",
  "33310",
  "33320",
  "33370",
  "33400",
  "33520",
  "33530",
  "33600",
  "33700",
  "33800"
]);

export const BORDEAUX_METRO_COMMUNES_REGEX =
  /\b(bordeaux|merignac|pessac|talence|begles|villenave[\s-]*d[\s']*ornon|villenave|bruges|le\s+bouscat|bouscat|cenon|lormont|floirac|gradignan|eysines|blanquefort|le\s+haillan|haillan|artigues[\s-]*pres[\s-]*bordeaux|bassens|cauderan|chartrons|bacalan|bastide|euratlantique)\b/i;

const NON_BORDEAUX_CITY_REGEX =
  /\b(paris|toulouse|pau|lyon|nantes|lille|marseille|montpellier|rennes|strasbourg|nice|grenoble|rouen|tours|angers|dijon|reims|nancy|metz|clermont|orleans|caen|brest|limoges|poitiers|la\s+rochelle|bayonne|biarritz|anglet|dax|agen|perigueux|arcachon|libourne|langon|blaye|niort|le\s+mans|annecy|chambery|aix[\s-]*en[\s-]*provence|avignon|toulon|perpignan|besancon|mulhouse|levallois|boulogne[\s-]*billancourt|neuilly|courbevoie|puteaux|issy|montreuil|nanterre|clichy|saint[\s-]*denis|vincennes|blagnac|lab[eè]ge|colomiers)\b/i;

function stripAccentsLower(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Verrouillage géographique strict 100 % Bordeaux Métropole & proche couronne.
 * Accepte uniquement Bordeaux, Mérignac, Pessac, Talence, Bègles, Villenave-d'Ornon,
 * Bruges, Le Bouscat, Cenon, Lormont (+ communes métropolitaines limitrophes accessibles TBM).
 */
export function isOfferInBordeauxMetropole(offer: {
  location?: string;
  address?: string;
}): boolean {
  const combined = stripAccentsLower(`${offer.location || ""} ${offer.address || ""}`).trim();
  if (!combined) return false;

  const postalCodes = combined.match(/\b(\d{5})\b/g) || [];
  const hasBordeauxMetroZip = postalCodes.some((cp) => BORDEAUX_METRO_POSTAL_CODES.has(cp));
  const hasForeignZip = postalCodes.some((cp) => !BORDEAUX_METRO_POSTAL_CODES.has(cp));

  const hasBordeauxCommune = BORDEAUX_METRO_COMMUNES_REGEX.test(combined);
  const hasForeignCity = NON_BORDEAUX_CITY_REGEX.test(combined);

  // Rejeter toute offre explicitement située hors Bordeaux Métropole (même multi-sites "Paris & Bordeaux" si siège hors 33)
  if (hasForeignZip && !hasBordeauxMetroZip) return false;
  if (hasForeignCity && !hasBordeauxMetroZip) return false;

  return hasBordeauxMetroZip || hasBordeauxCommune;
}

export function doesStageOfferMatchBordeauxZone(
  offer: {
    company?: string;
    title?: string;
    location?: string;
    address?: string;
    tags?: string[];
    selectedEmail?: string;
    type?: string;
  },
  zone: StageBordeauxZone
): boolean {
  if (zone === "ALL") return true;

  const locBlob = stripAccentsLower(`${offer.location || ""} ${offer.address || ""}`);

  if (zone === "MERIGNAC_PESSAC") {
    return /\b(merignac|pessac|talence|gradignan|eysines|haillan|blanquefort|33700|33600|33400|33170|33320|33185|33290)\b/.test(
      locBlob
    );
  }

  if (zone === "BEGLES_RIVE_DROITE") {
    return /\b(begles|villenave|cenon|lormont|floirac|bastide|bassens|artigues|33130|33140|33150|33310|33270|33100|33530|33370)\b/.test(
      locBlob
    );
  }

  if (zone === "BORDEAUX_CENTRE") {
    const isMerignacPessac = /\b(merignac|pessac|talence|gradignan|eysines|haillan|blanquefort|33700|33600|33400|33170|33320|33185|33290)\b/.test(
      locBlob
    );
    const isBeglesRiveDroite = /\b(begles|villenave|cenon|lormont|floirac|bastide|bassens|artigues|33130|33140|33150|33310|33270|33100|33530|33370)\b/.test(
      locBlob
    );
    const hasCentreSignal = /\b(33000|33200|33300|33800|33110|33520|bouscat|bruges|chartrons|bacalan|euratlantique|cauderan|victoire|quinconces|intendance)\b/.test(
      locBlob
    );
    if (hasCentreSignal) return true;
    return /\bbordeaux\b/.test(locBlob) && !isMerignacPessac && !isBeglesRiveDroite;
  }

  if (zone === "AGENCES_PME") {
    const metaBlob = stripAccentsLower(
      `${offer.company || ""} ${offer.title || ""} ${(offer.tags || []).join(" ")} ${offer.type || ""}`
    );
    const hasDirectMail = Boolean(offer.selectedEmail && offer.selectedEmail.includes("@"));
    return (
      hasDirectMail ||
      /\b(agence|studio|pme|digital|wordpress|symfony|prestashop|e-commerce|ecommerce|web|vivier|direct)\b/.test(
        metaBlob
      )
    );
  }

  return true;
}

export interface StageExcludedIndex {
  companies: Set<string>;
  emails: Set<string>;
}

export interface DeletedCompanyRecord {
  companyNorm?: string;
  emailNorm?: string;
}

/**
 * Construit l'index global anti-doublon / anti-harcèlement pour l'onglet Stage :
 * agrège toutes les entreprises & e-mails issus de :
 * 1) Candidatures Envoyées (Alternance, Stage, Jobs)
 * 2) Relances (J+5, RELANCE_1, RELANCE_2)
 * 3) Offres Refusées / Sans suite / Supprimées / masquées
 */
export function buildStageExcludedIndex(params: {
  allOffers: Offer[];
  cloudMap?: Record<
    string,
    {
      company?: string;
      status?: string;
      followUpStatus?: string;
      lastFollowUpAt?: string;
      followUpCount?: number;
      customEmail?: string;
      offerSnapshot?: Partial<Offer>;
    }
  >;
  deletedCompanyRecords?: DeletedCompanyRecord[];
  localAppliedCompanyKeys?: string[];
}): StageExcludedIndex {
  const companies = new Set<string>();
  const emails = new Set<string>();

  const register = (company?: string | null, email?: string | null) => {
    const cNorm = normalizeCompanyName(company);
    if (cNorm) companies.add(cNorm);
    const eNorm = normalizeEmailForDedupe(email);
    if (eNorm) emails.add(eNorm);
  };

  for (const o of params.allOffers) {
    const isApplied = o.status === "Postulé";
    const isRelance =
      o.followUpStatus === "RELANCE_1" ||
      o.followUpStatus === "RELANCE_2" ||
      o.followUpStatus === "À relancer (J+5)" ||
      o.followUpStatus === "À relancer (J+7)" ||
      Boolean(o.lastFollowUpAt) ||
      (o.followUpCount || 0) > 0;
    const isRefused = o.followUpStatus === "Refus / Sans suite";

    if (isApplied || isRelance || isRefused) {
      register(o.company, o.selectedEmail);
    }
  }

  if (params.cloudMap) {
    for (const entry of Object.values(params.cloudMap)) {
      if (!entry) continue;
      const isBlockedCloud =
        entry.status === "Postulé" ||
        entry.status === "Supprimée" ||
        entry.followUpStatus === "Refus / Sans suite" ||
        entry.followUpStatus === "RELANCE_1" ||
        entry.followUpStatus === "RELANCE_2" ||
        entry.followUpStatus === "À relancer (J+5)" ||
        entry.followUpStatus === "À relancer (J+7)" ||
        Boolean(entry.lastFollowUpAt) ||
        (entry.followUpCount || 0) > 0;

      if (isBlockedCloud) {
        register(entry.company || entry.offerSnapshot?.company, entry.customEmail || entry.offerSnapshot?.selectedEmail);
      }
    }
  }

  if (params.deletedCompanyRecords) {
    for (const rec of params.deletedCompanyRecords) {
      if (rec.companyNorm) companies.add(rec.companyNorm);
      if (rec.emailNorm) emails.add(rec.emailNorm);
    }
  }

  if (params.localAppliedCompanyKeys) {
    for (const rawKey of params.localAppliedCompanyKeys) {
      const cleaned = rawKey.startsWith("comp:") ? rawKey.slice(5) : rawKey;
      const cNorm = normalizeCompanyName(cleaned);
      if (cNorm) companies.add(cNorm);
    }
  }

  return { companies, emails };
}

/**
 * Vérifie si une offre Stage doit être STRICTEMENT exclue (déjà contactée, relancée,
 * refusée ou supprimée en Alternance ou Job, par nom d'entreprise normalisé OU par e-mail).
 */
export function isOfferExcludedForStage(
  offer: { company?: string; selectedEmail?: string },
  excluded: StageExcludedIndex
): boolean {
  const cNorm = normalizeCompanyName(offer.company);
  if (cNorm && excluded.companies.has(cNorm)) {
    return true;
  }
  const eNorm = normalizeEmailForDedupe(offer.selectedEmail);
  if (eNorm && excluded.emails.has(eNorm)) {
    return true;
  }
  return false;
}
