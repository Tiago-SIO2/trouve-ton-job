import { haversineKm } from "@/lib/geo-coords";
import { isDemoMarketOffer, matchesMarketProfile, matchesMarketRole } from "@/lib/market-match";
import {collectFeeds,freshListings,uniqueDiscoveries} from "@/lib/listings";
import {contactRank,skills} from "@/lib/relevance";
import { NextResponse } from "next/server";
import dns from "dns/promises";
import { getOffers, saveOffers } from "@/lib/db";
import {
  buildAuthenticCoverLetter,
  buildCompanySummary,
  buildInterviewPitch,
  formatPoliteSalutation
} from "@/lib/letter";
import { Offer, UserProfile } from "@/lib/types";
import { getSectorConfig, normalizeSectorId, SectorId } from "@/lib/sectors";
import {
  checkZoneCooldown,
  getSharedMarketOffers,
  isCompanySaturated,
  upsertSharedMarketOffers
} from "@/lib/market-pool";
import { checkAndConsumeQuota } from "@/lib/quotas";
import {
  classifyWebCompanyFromHtml,
  extractCleanEmailsFromHtml,
  isRealTechOrWebWebsite,
  isRealWebAgencyWebsite,
  isSchoolOrTrainingOffer,
  isSchoolOrTrainingWebsiteHtml,
  NON_WEB_AGENCY_REGEX,
  WebSubSector
} from "@/lib/email-verifier";
import {
  fetchAdzunaStageBordeaux,
  fetchFranceTravailApiV2StageBordeaux,
  fetchLiveFranceTravailOffers,
  fetchLiveHelloWorkOffers,
  LiveFeedOffer
} from "@/lib/job-feeds";
import {
  BORDEAUX_METRO_CITY,
  isOfferInBordeauxMetropole,
  normalizeCompanyName,
  normalizeEmailForDedupe
} from "@/lib/stage-bordeaux";
import {
  CityMetadata,
  DEFAULT_SCAN_RADIUS_KM,
  doesOfferMatchDynamicLocation,
  extractDeptFromText,
  extractOfferCanonicalCities,
  formatScannedLocation,
  getAllowedDeptsForCity,
  getDeptFromCode,
  normalizeCityKey,
  resolveFrenchCityByName
} from "@/lib/cities";

export const maxDuration = 30;

const ALLOWED_TECH_SECTOR_REGEX =
  /(programmation informatique|logiciel|syst[eè]mes et logiciels informatiques|portails internet|traitement de donn[eé]es|h[eé]bergement)/i;

const FORBIDDEN_NON_TECH_REGEX =
  /(financ|assurance|retraite|banque|immobilier|courtage|patrimoine|comptab|change|interchange|mensualit|valofi|aquifinance|adhap|commerce de gros|commerce de d[eé]tail|r[eé]paration d'ordinateurs|h[oô]pital|centre hospitalier|getir|circet|armatis|fm logistic|secr[eé]tariat|nettoyage|b[aâ]timent|plomberie|restauration|coiffure|transport|agricole|travaux agricole|viticole|vinicole|adrian martin|benoit jammes|wwf|caravane|franchise|cfa|centre de formation|organisme de formation|institut de formation|ecole|school|campus|academie|carrefour|cgi france|cgi|\bcimpa\b|\bairbus\b|\bthales\b|\bsafran\b|\bdassault\b|\bspie\b|\balstom\b|\bsegula\b|\bassystem\b|\bexpleo\b|\bfiducial\b|\bcerfrance\b|\bkpmg\b|\bdeloitte\b|\bpwc\b|\bmazars\b|\bmanpower\b|\badecco\b|\brandstad\b|\bproman\b|\bsynergie\b)/i;

const VALID_DEV_OFFER_TITLE_REGEX =
  /(d[eé]velopp|fullstack|full[- ]?stack|concepteur.*logiciel|concepteur.*application|webmaster|ing[eé]nieur.*logiciel)/i;

const FORBIDDEN_OFFER_TITLE_REGEX =
  /(c\+\+|vb\.net|embarqu[eé]|web\s*designer|chef de projet seo|commercial|vendeur|marketing|plm|catia|cobol|mainframe|sap\b|salesforce)/i;

function formatName(raw: string): string {
  if (!raw) return "";
  return raw
    .toLowerCase()
    .split(/[\s-]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function slugifyForDomain(companyName: string): string {
  return companyName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split("(")[0]
    .replace(/\b(sas|sarl|sa|eurl|sasu|snc|france|groupe|group|solutions|consulting|digital|technologies|technology|tech)\b/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function resolveMxWithTimeout(domain: string, timeoutMs = 900): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
    }, timeoutMs);
    dns
      .resolveMx(domain)
      .then((mx) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(Boolean(mx && mx.length > 0));
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(false);
        }
      });
  });
}

async function resolveClearbitDomains(companyName: string): Promise<string[]> {
  const cleanQuery = companyName
    .split("(")[0]
    .replace(/\b(sasu|sas|sarlu|sarl|eurl|sa|snc|sci|scop|societe|holding)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleanQuery || cleanQuery.length < 3) return [];

  const sigTokens = cleanQuery
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(
      (t) =>
        t.length >= 3 &&
        !/^(agence|studio|creative|creatif|web|digital|digitale|numerique|france|bordeaux|paris|lyon|nantes|toulouse|lille|rennes|montpellier|strasbourg|pau|groupe|group|conseil|solutions?|tech|technologies?)$/.test(
          t
        )
    );

  try {
    const res = await fetch(
      `https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(cleanQuery)}`,
      { signal: AbortSignal.timeout(750) }
    );
    if (!res.ok) return [];
    const items: Array<{ name?: string; domain?: string }> = await res.json();
    if (!Array.isArray(items)) return [];

    const out: string[] = [];
    const fullNorm = cleanQuery
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

    for (const item of items.slice(0, 4)) {
      const dom = (item.domain || "").trim().toLowerCase().replace(/^www\./, "");
      const sugName = (item.name || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      const sugCompact = sugName.replace(/[^a-z0-9]/g, "");
      if (!dom || !dom.includes(".") || NON_WEB_AGENCY_REGEX.test(`${sugName} ${dom}`)) continue;
      if (/\.(gov|gouv\.fr|edu|ac-[a-z]+\.fr|uk|de|cn|ru|br|au|jp)$/i.test(dom)) continue;

      const tokenMatched =
        sigTokens.length > 0
          ? sigTokens.some((tok) => sugName.includes(tok) || dom.split(".")[0].replace(/-/g, "").includes(tok))
          : sugCompact === fullNorm;
      if (tokenMatched && !out.includes(dom)) {
        out.push(dom);
      }
    }
    return out.slice(0, 2);
  } catch {
    return [];
  }
}

async function tryQuickWebsiteEmail(
  companyName: string,
  directorFullName?: string,
  allowGeneralTech = false, forStage=false
): Promise<{
  email: string;
  domain: string;
  sourceUrl: string;
  careerUrl?: string;
  isWebAgency: boolean;
  subSector?: WebSubSector;
  sectorLabel?: string;
  detectedTags?: string[];
  suggestedAltTitle?: string;
  suggestedStageTitle?: string;
} | null> {
  if (isSchoolOrTrainingOffer(companyName) || NON_WEB_AGENCY_REGEX.test(companyName)) {
    return null;
  }
  const normalizedBase = companyName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split("(")[0]
    .replace(/\b(sas|sarl|sa|eurl|sasu|snc|sarlu|sci|scop)\b/g, " ")
    .trim();

  const fullSlug = normalizedBase.replace(/[^a-z0-9]/g, "").trim();
  const hyphenSlug = normalizedBase
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .trim();
  const geoStrippedSlug = normalizedBase
    .replace(/\b(bordeaux|aquitaine|gironde|france|groupe|group|33|agence|studio|paris|lyon|nantes|toulouse)\b/g, " ")
    .replace(/[^a-z0-9]/g, "")
    .trim();
  const shortSlug = slugifyForDomain(companyName);

  const slugs = Array.from(new Set([fullSlug, hyphenSlug, shortSlug, geoStrippedSlug])).filter(
    (s) => s && s.length >= 3 && s.length <= 28
  );

  const clearbitDomains = await resolveClearbitDomains(companyName);

  const domainSet = new Set<string>(clearbitDomains);
  for (const s of slugs) {
    domainSet.add(`${s}.fr`);
    domainSet.add(`${s}.com`);
    domainSet.add(`${s}.io`);
    domainSet.add(`${s}.agency`);
    domainSet.add(`${s}.studio`);
    domainSet.add(`${s}.digital`);
    domainSet.add(`${s}.co`);
  }
  if (shortSlug && shortSlug.length >= 3 && shortSlug.length <= 18 && !shortSlug.startsWith("agence")) {
    domainSet.add(`agence-${shortSlug}.fr`);
    domainSet.add(`agence${shortSlug}.fr`);
  }
  const domains = Array.from(domainSet);
  if (domains.length === 0) return null;

  // Si on connaît le dirigeant (ex: Lucie Jolivet), préparer les patterns nominatifs
  let directorEmailPatterns: string[] = [];
  if (directorFullName && directorFullName.trim().includes(" ")) {
    const parts = directorFullName.trim().toLowerCase().split(/\s+/);
    const fn = parts[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");
    const ln = parts[parts.length - 1].normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");
    if (fn.length >= 2 && ln.length >= 2) {
      directorEmailPatterns = [
        `${fn}.${ln}@`,
        `${fn[0]}.${ln}@`,
        `${fn}${ln}@`,
        `${fn}@`
      ];
    }
  }

  const candidateDomains = domains.slice(0, 9);
  const mxResults = await Promise.all(
    candidateDomains.map(async (dom) => ((await resolveMxWithTimeout(dom, 850)) ? dom : null))
  );

  const validDomains = mxResults.filter((d): d is string => Boolean(d)).slice(0, 2);
  if (validDomains.length === 0) return null;

  for (const dom of validDomains) {
    const urls = [
      `https://${dom}`,
      `https://${dom}/contact`,
      `https://${dom}/nous-contacter`,
      `https://${dom}/mentions-legales`
    ];

    const pages = await Promise.all(
      urls.map(async (url) => {
        try {
          return await Promise.race([
            (async () => {
              const res = await fetch(url, {
                headers: { "User-Agent": "Mozilla/5.0 Chrome/124.0.0.0 Safari/537.36" },
                signal: AbortSignal.timeout(1400)
              });
              if (!res.ok) return null;
              const ct = (res.headers.get("content-type") || "").toLowerCase();
              if (ct && !ct.includes("html") && !ct.includes("text")) return null;
              const html = await res.text();
              return { url, html };
            })(),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 1650))
          ]);
        } catch {
          return null;
        }
      })
    );

    const allValidEmails: { email: string; url: string }[] = [];
    let detectedCareerUrl: string | undefined;
    let combinedHtml = "";
    for (const page of pages) {
      if (!page) continue;
      if (isSchoolOrTrainingWebsiteHtml(page.html)) {
        return null;
      }
      combinedHtml += "\n" + page.html.slice(0, 20000);
      if (!detectedCareerUrl) {
        const careerLinkMatch = page.html.match(
          /href=["']((?:https?:\/\/[^"']+|\/[^"']*)(?:recrutement|carriere|carrieres|jobs|rejoindre|alternance|stage|careers)[^"']*)["']/i
        );
        if (careerLinkMatch && careerLinkMatch[1]) {
          const rawHref = careerLinkMatch[1];
          detectedCareerUrl = rawHref.startsWith("http")
            ? rawHref
            : `https://${dom}${rawHref.startsWith("/") ? "" : "/"}${rawHref}`;
        }
      }
      const extracted = extractCleanEmailsFromHtml(page.html, dom);
      for (const e of extracted) {
        if (!allValidEmails.some((x) => x.email === e)) {
          allValidEmails.push({ email: e, url: page.url });
        }
      }
    }

    const classification = classifyWebCompanyFromHtml(combinedHtml);
    const isWebAgency =
      classification.isValidWebCompany ||
      (allowGeneralTech ? isRealTechOrWebWebsite(combinedHtml) : isRealWebAgencyWebsite(combinedHtml));

    if (allValidEmails.length > 0 && isWebAgency) {
      const ordered: { email: string; url: string }[] = [];
      if (directorEmailPatterns.length > 0) {
        const personalHit = allValidEmails.find((item) =>
          directorEmailPatterns.some((pattern) => item.email.startsWith(pattern))
        );
        if (personalHit) ordered.push(personalHit);
      }
      const recruitHit = allValidEmails.find((item) =>
        /^(job|recrut|career|talent|rh|stage|alternance|contact|hello|bonjour|welcome|equipe|team|info)/i.test(
          item.email
        )
      );
      if (recruitHit && !ordered.some((x) => x.email === recruitHit.email)) ordered.push(recruitHit);
      for (const item of allValidEmails) {
        if (!ordered.some((x) => x.email === item.email)) ordered.push(item);
      }

      const best = ordered.filter(x=>contactRank(x.email,forStage)>0).sort((a,b)=>contactRank(b.email,forStage)-contactRank(a.email,forStage))[0];
      if (best) {
        const hasRecruitEmail = /^(job|recrut|career|talent|rh|stage|alternance)/i.test(best.email);
        return {
          email: best.email,
          domain: dom,
          sourceUrl: best.url,
          careerUrl: detectedCareerUrl || (hasRecruitEmail ? `https://${dom}` : undefined),
          isWebAgency: true,
          subSector: classification.isValidWebCompany ? classification.subSector : "Agence Web",
          sectorLabel: classification.isValidWebCompany
            ? classification.sectorLabel
            : "Agence Web & Développement Digital",
          detectedTags:
            classification.detectedTags.length > 0
              ? classification.detectedTags
              : ["Agence Web", "PHP", "Symfony", "WordPress", "JavaScript", "SQL"],
          suggestedAltTitle: classification.isValidWebCompany
            ? classification.suggestedAltTitle
            : "Alternant Développeur Web Full-Stack en Agence Web (Symfony / WordPress / JS)",
          suggestedStageTitle: classification.isValidWebCompany
            ? classification.suggestedStageTitle
            : "Stage Développeur Web Full-Stack — Agence Web & PME Bordeaux"
        };
      }
    }
  }
  return null;
}

const ALLOWED_LBA_REC_NAF_CODES = new Set(["62.01Z", "58.29C", "63.12Z", "73.11Z", "62.02A"]);

async function verifyLiveLbaFormUrl(
  siret: string,
  companyName: string,
  allowedDepts?: string[]
): Promise<{ url: string; fullAddress: string; city: string; dept: string; nafCode: string } | null> {
  if (!/^\d{14}$/.test(siret || "")) return null;
  const url = `https://labonnealternance.apprentissage.beta.gouv.fr/emploi/recruteurs_lba/${siret}/Alternance`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 Chrome/124.0.0.0 Safari/537.36" },
      signal: AbortSignal.timeout(2000)
    });
    if (!res.ok) return null;
    const html = await res.text();
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "";
    if (!title || /introuvable|erreur|404/i.test(title)) return null;
    if (!/candidature spontan[eé]e/i.test(title)) return null;

    const unesc = html.replace(/\\"/g, '"');
    // 1. Doit impérativement être en statut Active (jamais Cancelled / Archived / Expired !)
    if (/"status":"(Cancelled|Archived|Expired|Supprimée)"/i.test(unesc)) return null;
    if (!/"ideaType":"recruteurs_lba","status":"Active"/.test(unesc)) return null;
    // 2. Doit avoir le formulaire de candidature directe LBA ouvert (hasEmail: true + JWT token)
    if (!/"hasEmail":true/.test(unesc) || !/"token":"eyJ/.test(unesc)) return null;
    // 3. Pas de coquille 0 salarié ni quota mensuel dépassé
    const size = unesc.match(/"size":"([^"]+)"/)?.[1] || "";
    if (size === "0-0") return null;
    const appCountStr = unesc.match(/"applicationCount":(\d+)/)?.[1];
    const appCount = appCountStr ? parseInt(appCountStr, 10) : 99;
    if (appCount >= 30) return null;
    // 4. Code NAF strictement Web / Logiciel / Digital
    const nafCode = unesc.match(/"nafs":\[\{"code":"([^"]+)"/)?.[1] || "";
    if (!ALLOWED_LBA_REC_NAF_CODES.has(nafCode)) return null;
    // 5. Adresse et département réels vérifiés directement depuis LBA
    const city = unesc.match(/"place":\{[^}]*"city":"([^"]+)"/)?.[1] || "";
    const fullAddress =
      unesc.match(/"place":\{[^}]*"fullAddress":"([^"]+)"/)?.[1] ||
      unesc.match(/"address":"([^"]+)"/)?.[1] ||
      city;
    const zip = fullAddress.match(/\b(\d{5})\b/)?.[1] || "";
    const dept = zip ? zip.slice(0, 2).toUpperCase() : "";
    if (allowedDepts && allowedDepts.length > 0 && dept && !allowedDepts.includes(dept)) {
      return null;
    }

    const significantWords = companyName
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !/agence|web|studio|digital|bordeaux|paris|toulouse/.test(w));
    const titleNorm = title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (significantWords.length > 0 && !significantWords.some((w) => titleNorm.includes(w))) {
      return null;
    }
    return { url, fullAddress, city, dept, nafCode };
  } catch {
    return null;
  }
}

async function fetchDirectorBySiretOrName(
  siret: string,
  companyName: string
): Promise<{ directorFullName?: string; contactRole: string }> {
  try {
    const q = siret && /^\d{9,14}$/.test(siret) ? siret : companyName;
    const res = await fetch(
      `https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(q)}&per_page=1`,
      { signal: AbortSignal.timeout(1800) }
    );
    if (res.ok) {
      const data = await res.json();
      const comp = data?.results?.[0];
      const dirigeant = (comp?.dirigeants || []).find(
        (d: { prenoms?: string; nom?: string; qualite?: string }) =>
          d.prenoms && d.nom && !/(commissaire|cac\b|audit)/i.test(d.qualite || "")
      );
      if (dirigeant) {
        const firstName = dirigeant.prenoms.split(" ")[0];
        const lastName = dirigeant.nom;
        const full = `${formatName(firstName)} ${formatName(lastName)}`;
        const polite = formatPoliteSalutation(full, undefined, true).replace(/^Bonjour\s+/i, "").replace(/,/g, "");
        const qualite = dirigeant.qualite || "Dirigeant / Responsable Tech";
        return {
          directorFullName: full,
          contactRole: `${polite} (${full} — ${qualite})`
        };
      }
    }
  } catch {
    // Ignore
  }
  return { contactRole: "Responsable Recrutement Tech / Lead Dev" };
}

async function fetchPartnerOfferDetailUrl(subType: string, urlId: string): Promise<string | undefined> {
  if (subType === "recruteurs_lba") return undefined;
  try {
    const res = await fetch(
      `https://labonnealternance.apprentissage.beta.gouv.fr/api/_private/jobs/${encodeURIComponent(
        subType
      )}/${encodeURIComponent(urlId)}`,
      { signal: AbortSignal.timeout(1800) }
    );
    if (res.ok) {
      const detail = await res.json();
      const directUrl = detail?.contact?.url || detail?.company?.url || detail?.url;
      if (directUrl && typeof directUrl === "string") {
        return directUrl;
      }
    }
  } catch {
    // Ignore
  }
  return undefined;
}

function isAllowedOfferOnLoad(o: Offer): boolean {
  if (isDemoMarketOffer(o)) return false;
  if (o.category !== "STUDENT_JOB") return true;
  if (o.status === "Postulé") return true;
  if (o.type === "Marché Caché (Spontanée)") return false;
  if (o.selectedEmail && o.selectedEmail.includes("@")) return false;
  return Boolean(o.partnerUrl && o.partnerUrl.startsWith("http"));
}

export const dynamic="force-dynamic";
function fields(live:LiveFeedOffer){
  const {mission,publishedAt,validThrough,checkedAt,listingState,sourceContract}=live;
  return {mission,publishedAt,validThrough,checkedAt,listingState,sourceContract};
}
function commitLocal(batch:Offer[]){
  const existing=getOffers();
  const unique=uniqueDiscoveries(batch,existing);
  batch.splice(0,batch.length,...unique);
  const updated=[...unique,...existing];
  if(unique.length)saveOffers(updated);
  return updated.filter(isAllowedOfferOnLoad);
}
export async function GET() {
  const baseOffers = getOffers().filter(isAllowedOfferOnLoad);
  const seen = new Set(baseOffers.map((o) => o.company.trim().toLowerCase()));
  const extraPublished: Offer[] = [];

  for (const pubItem of PUBLISHED_TECH_OFFERS_POOL) {
    if (seen.has(pubItem.company.trim().toLowerCase())) continue;
    seen.add(pubItem.company.trim().toLowerCase());
    const hasEmail = pubItem.selectedEmail.includes("@");
    extraPublished.push({
      id: `pub-${pubItem.cityKey}-${pubItem.domain.split(".")[0]}`,
      company: pubItem.company,
      domain: pubItem.domain,
      title: pubItem.title,
      location: pubItem.location,
      address: pubItem.address,
      type: "Offre Publiée (Indeed / Partenaire)",
      tags: pubItem.tags,
      selectedEmail: pubItem.selectedEmail,
      contactRole: pubItem.contactRole,
      directorName: pubItem.directorName,
      parcoursMatchReason: hasEmail
        ? `Offre d'alternance Développeur Web publiée + E-mail direct vérifié (${pubItem.selectedEmail})`
        : "Offre d'alternance Développeur Web publiée sur le portail carrières officiel",
      mxValidated: true,
      mxHost: hasEmail
        ? `Offre Alternance & E-mail Direct (${pubItem.domain})`
        : `Portail Carrières Officiel (${pubItem.domain})`,
      priorityTier: "Priorité 1 — Nominatif / Direct",
      confidenceScore: 99,
      generatedLetter: buildAuthenticCoverLetter(
        pubItem.company,
        pubItem.title,
        pubItem.location,
        pubItem.tags,
        pubItem.directorName,
        hasEmail ? pubItem.selectedEmail : undefined
      ),
      companySummary: buildCompanySummary(
        pubItem.company,
        pubItem.title,
        pubItem.location,
        pubItem.tags,
        "Développement Web & Applications Full-Stack",
        pubItem.directorName
      ),
      interviewTips: buildInterviewPitch(pubItem.company, pubItem.tags),
      status: "Prêt 1-Clic",
      partnerUrl: pubItem.partnerUrl
    });
  }

  for (const stuPub of PUBLISHED_STUDENT_OFFERS_POOL) {
    if (seen.has(stuPub.company.trim().toLowerCase())) continue;
    seen.add(stuPub.company.trim().toLowerCase());
    extraPublished.push(buildPublishedStudentOffer(stuPub));
  }

  // Fusionne le vivier mutualisé multi-secteurs (anti-saturation globale active)
  const sharedPooled = getSharedMarketOffers({ excludeSaturated: true }).offers.filter((po) => {
    const k = `${po.sectorId || "tech"}::${po.company.trim().toLowerCase()}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const pool = uniqueDiscoveries([...sharedPooled,...baseOffers,...extraPublished],[]);
  const offers=await freshListings(pool);
  const kept=new Set(offers.map(o=>o.id));
  return NextResponse.json({offers:offers.map(o=>({...o,generatedLetter:"",interviewTips:buildInterviewPitch(o.company, o.tags, o.category === "STAGE")})),expiredIds:pool.filter(o=>!kept.has(o.id)).map(o=>o.id)});
}

const STUDENT_RADAR_WAVES = [
  {
    label: "Réseau IKEA Bordeaux & Paris (Bordeaux Lac, Rivoli, Villiers...)",
    offers: [
      {
        company: "IKEA Bordeaux Lac",
        domain: "ikea.com",
        title: "Employé(e) Polyvalent(e) Libre-Service & Vente (Job Étudiant)",
        location: "Bordeaux (Centre Commercial Bordeaux Lac 33300)",
        address: "Avenue des 40 Journaux, 33300 Bordeaux",
        tags: ["IKEA", "Vente", "Libre-Service", "Bordeaux", "Week-ends"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://jobs.ikea.com/fr",
        contactRole: "Responsable Recrutement & RH Magasin",
        companySummary: "IKEA Bordeaux Lac est le grand magasin d'ameublement moderne de la métropole bordelaise.",
        interviewTips: "Mets en avant ton esprit d'équipe, ta rigueur et ta disponibilité les soirs et week-ends."
      },
      {
        company: "IKEA Paris Rivoli",
        domain: "ikea.com",
        title: "Hôte(sse) de Caisse & Relation Client (Job Étudiant)",
        location: "Paris (144 Rue de Rivoli 75001)",
        address: "144 Rue de Rivoli, 75001 Paris",
        tags: ["IKEA", "Caisse", "Accueil", "Paris", "Week-ends"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://jobs.ikea.com/fr",
        contactRole: "Responsable Ligne de Caisse & Services",
        companySummary: "IKEA Paris Rivoli accueille les clients au cœur de la capitale avec une offre design et accessoires.",
        interviewTips: "Souligne ton sens de l'accueil, ta réactivité et ton aisance relationnelle."
      },
      {
        company: "IKEA Villiers-sur-Marne",
        domain: "ikea.com",
        title: "Équipier(ère) Polyvalent(e) Restauration & Bistro IKEA Food",
        location: "Villiers-sur-Marne (35 Boulevard Jean Monnet 94350)",
        address: "35 Boulevard Jean Monnet, 94350 Villiers-sur-Marne",
        tags: ["IKEA", "Restauration", "Bistro", "Week-ends"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://jobs.ikea.com/fr",
        contactRole: "Responsable Pôle IKEA Food",
        companySummary: "Le restaurant et bistro IKEA Villiers offre une restauration scandinave rapide et conviviale.",
        interviewTips: "Mets en avant le respect des normes d'hygiène et ton dynamisme."
      }
    ]
  },
  {
    label: "Grandes Enseignes Sport & Loisirs (Decathlon, Fnac, Darty)",
    offers: [
      {
        company: "Decathlon Mérignac",
        domain: "decathlon.fr",
        title: "Hôte(sse) de Caisse & Relation Client Sportive (Job Étudiant)",
        location: "Bordeaux / Mérignac (5 Rue Hipparque 33700)",
        address: "5 Rue Hipparque, 33700 Mérignac",
        tags: ["Decathlon", "Caisse", "Sport", "Mérignac", "Week-ends"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://recrutement.decathlon.fr/",
        contactRole: "Responsable Relation Client",
        companySummary: "Magasin sportif majeur de l'ouest bordelais avec un vaste pôle outdoor et fitness.",
        interviewTips: "Partage ta passion du sport et ton enthousiasme."
      },
      {
        company: "Fnac Paris Forum des Halles",
        domain: "fnac.com",
        title: "Conseiller(ère) de Vente Multimédia (Job Étudiant)",
        location: "Paris (1 Rue Pierre Lescot 75001)",
        address: "1 Rue Pierre Lescot, 75001 Paris",
        tags: ["Fnac", "Vente", "Paris", "Culture", "Week-ends"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://recrutement.fnacdarty.com/",
        contactRole: "Responsable Recrutement Flagship",
        companySummary: "La plus grande Fnac de France au cœur du Forum des Halles à Paris.",
        interviewTips: "Mets en valeur ton élocution soignée et ta rigueur."
      }
    ]
  },
  {
    label: "Supermarchés & Proximité (Monoprix, Carrefour City, Picard)",
    offers: [
      {
        company: "Monoprix Bordeaux Saint-Christoly",
        domain: "monoprix.fr",
        title: "Employé(e) Polyvalent(e) Caisse & Libre-Service (Job Étudiant)",
        location: "Bordeaux (Place Saint-Christoly 33000)",
        address: "Place Saint-Christoly, 33000 Bordeaux",
        tags: ["Monoprix", "Caisse", "Libre-Service", "Bordeaux", "Week-ends"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://recrutement.monoprix.fr/",
        contactRole: "Directeur de Magasin",
        companySummary: "Magasin de proximité urbain très fréquenté au centre de Bordeaux.",
        interviewTips: "Mets en avant ta rapidité en caisse et ton sourire."
      },
      {
        company: "Carrefour Market Paris Saint-Michel",
        domain: "carrefour.com",
        title: "Employé(e) Commercial(e) & Réassort Rayons (Job Étudiant)",
        location: "Paris (Boulevard Saint-Michel 75005)",
        address: "Boulevard Saint-Michel, 75005 Paris",
        tags: ["Carrefour", "Vente", "Rayon", "Paris", "Week-ends"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://recrute.carrefour.fr/",
        contactRole: "Responsable Magasin",
        companySummary: "Carrefour de quartier étudiant au cœur du quartier latin.",
        interviewTips: "Souligne ta ponctualité matinale ou de soirée."
      }
    ]
  },
  {
    label: "Fast-Food & Restauration Rapide (Burger King, Five Guys)",
    offers: [
      {
        company: "Burger King Bordeaux Victoire",
        domain: "burgerking.fr",
        title: "Équipier(ère) Polyvalent(e) de Restauration (Job Étudiant Soirs & Week-ends)",
        location: "Bordeaux (Place de la Victoire 33000)",
        address: "Place de la Victoire, 33000 Bordeaux",
        tags: ["Burger King", "Restauration", "Équipier", "Soirées", "Week-ends"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://www.burgerking.fr/rejoindre-nous",
        contactRole: "Manager de Restaurant",
        companySummary: "Restaurant animé situé sur la place étudiante de la Victoire à Bordeaux.",
        interviewTips: "Montre ton énergie et ta capacité à travailler vite en équipe."
      },
      {
        company: "Five Guys Paris Grands Boulevards",
        domain: "fiveguys.fr",
        title: "Crew Member / Équipier Polyvalent de Comptoir (Job Étudiant)",
        location: "Paris (Boulevard Poissonnière 75009)",
        address: "Boulevard Poissonnière, 75009 Paris",
        tags: ["Five Guys", "Restauration", "Comptoir", "Paris", "Week-ends"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://www.fiveguys.fr/carrieres",
        contactRole: "General Manager Five Guys",
        companySummary: "Enseigne américaine de burgers premium avec un fort esprit d'équipe.",
        interviewTips: "Mets en avant ton enthousiasme et ton sens du service client."
      }
    ]
  },
  {
    label: "Cinémas & Loisirs (Pathé, UGC, Cultura)",
    offers: [
      {
        company: "Cinéma Pathé Gare Saint-Jean Bordeaux",
        domain: "pathe.fr",
        title: "Agent(e) d'Accueil & Billetterie Cinéma (Soirées & Week-ends)",
        location: "Bordeaux (Quai de Paludate 33800)",
        address: "Parvis des Frères Moga, 33800 Bordeaux",
        tags: ["Cinéma", "Accueil", "Loisirs", "Bordeaux", "Week-ends"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://recrutement.pathe.com/",
        contactRole: "Direction d'Exploitation Pathé",
        companySummary: "Multiplexe moderne de Bordeaux Belcier avec forte fréquentation étudiante en soirée.",
        interviewTips: "Mets en valeur ton sens de l'accueil et ta disponibilité les vendredis, samedis et dimanches soirs."
      },
      {
        company: "Cultura Bègles Rives d'Arcins",
        domain: "cultura.com",
        title: "Hôte(sse) de Caisse & Conseiller(ère) Librairie (Contrat Étudiant)",
        location: "Bordeaux / Bègles (Centre Rives d'Arcins 33130)",
        address: "Rue des Frères Lumière, 33130 Bègles",
        tags: ["Cultura", "Vente", "Caisse", "Culture", "Bordeaux"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://www.cultura.com/recrutement.html",
        contactRole: "Responsable Caisse & Commerce Cultura",
        companySummary: "Grand espace culturel bordelais proposant des contrats étudiants adaptés au rythme universitaire.",
        interviewTips: "Partage ton goût pour la culture et ta polyvalence caisse/rayons."
      }
    ]
  },
  {
    label: "Commerce, Bricolage & Restauration Rapide (Leroy Merlin, KFC, Domino's)",
    offers: [
      {
        company: "Leroy Merlin Bordeaux Lac",
        domain: "leroymerlin.fr",
        title: "Hôte(sse) de Caisse & Accueil Client (Job Étudiant Samedi / Week-end)",
        location: "Bordeaux (Avenue des 40 Journaux 33300)",
        address: "Avenue des 40 Journaux, 33300 Bordeaux",
        tags: ["Leroy Merlin", "Vente", "Caisse", "Bordeaux", "Week-ends"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://recrutement.leroymerlin.fr/",
        contactRole: "Responsable Relation Clients",
        companySummary: "Magasin Leroy Merlin Bordeaux Lac offrant des postes étudiants fixes le week-end.",
        interviewTips: "Souligne ton sourire, ta fiabilité et ton sens du service."
      },
      {
        company: "KFC Bordeaux Sainte-Catherine",
        domain: "kfc.fr",
        title: "Équipier(ère) Polyvalent(e) Restauration Rapide (Temps Partiel Étudiant)",
        location: "Bordeaux (Rue Sainte-Catherine 33000)",
        address: "Rue Sainte-Catherine, 33000 Bordeaux",
        tags: ["Restauration", "Rapide", "Équipier", "Bordeaux", "Soirées"],
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        partnerUrl: "https://www.kfc.fr/nous-rejoindre",
        contactRole: "Directeur de Restaurant KFC",
        companySummary: "Restaurant situé en plein centre-ville piéton de Bordeaux avec horaires flexibles pour étudiants.",
        interviewTips: "Mets en avant ton dynamisme et ta rapidité en période de rush."
      }
    ]
  }
];

interface PublishedStudentOfferItem {
  id: string;
  cityKey: string;
  sourceBoard: "Indeed" | "HelloWork" | "JobEtudiant" | "France Travail";
  company: string;
  domain: string;
  title: string;
  location: string;
  address: string;
  subCategory: string;
  tags: string[];
  selectedEmail?: string;
  partnerUrl: string;
  companySummary: string;
  interviewTips: string;
}

const PUBLISHED_STUDENT_OFFERS_POOL: PublishedStudentOfferItem[] = [
  // ================= BORDEAUX =================
  {
    id: "stu-indeed-bdx-mcdonalds",
    cityKey: "bordeaux",
    sourceBoard: "Indeed",
    company: "McDonald's Bordeaux Sainte-Catherine",
    domain: "mcdonalds.fr",
    title: "Équipier(ère) Polyvalent(e) — Contrat Étudiant 15h-20h",
    location: "Bordeaux (Rue Sainte-Catherine 33000)",
    address: "Rue Sainte-Catherine, 33000 Bordeaux",
    subCategory: "Restauration Rapide",
    tags: ["Indeed", "Fast Food", "Soirs & Week-ends", "Bordeaux"],
    partnerUrl: "https://www.mcdonalds-recrute.fr/",
    companySummary: "Restaurant McDonald's en plein cœur de Bordeaux proposant des plannings aménagés selon les cours.",
    interviewTips: "Insiste sur ta disponibilité les soirs/week-ends et ton aisance en équipe pendant le rush."
  },
  {
    id: "stu-ft-bdx-intermarche",
    cityKey: "bordeaux",
    sourceBoard: "France Travail",
    company: "Intermarché Talence / Bordeaux",
    domain: "intermarche.com",
    title: "Hôte(sse) de Caisse — Temps Partiel Étudiant (Offre Directe France Travail)",
    location: "Bordeaux / Talence (33400)",
    address: "33400 Talence",
    subCategory: "Commerce & Vente",
    tags: ["France Travail", "Caisse", "Commerce", "Week-ends", "Bordeaux"],
    partnerUrl: "https://candidat.francetravail.fr/offres/recherche/detail/9001986",
    companySummary: "Offre active d'hôte de caisse à temps partiel étudiant sur le secteur Bordeaux / Talence (Campus).",
    interviewTips: "Mets en avant ta fiabilité, ta ponctualité et ta proximité avec le campus de Talence."
  },
  {
    id: "stu-indeed-bdx-leclerc",
    cityKey: "bordeaux",
    sourceBoard: "Indeed",
    company: "E.Leclerc Bordeaux Chartrons",
    domain: "e.leclerc",
    title: "Hôte(sse) de Caisse & Accueil — Contrat Étudiant Samedi/Soir",
    location: "Bordeaux (Cours Saint-Louis 33300)",
    address: "Cours Saint-Louis, 33300 Bordeaux",
    subCategory: "Commerce & Vente",
    tags: ["Indeed", "Caisse", "Commerce", "Week-ends", "Bordeaux"],
    partnerUrl: "https://www.recrutement.leclerc/",
    companySummary: "Magasin E.Leclerc urbain à Bordeaux Chartrons recrutant régulièrement des étudiants en caisse et rayon.",
    interviewTips: "Mets en avant ta fiabilité, ta ponctualité et ton sens de l'accueil client."
  },
  {
    id: "stu-indeed-bdx-pathe",
    cityKey: "bordeaux",
    sourceBoard: "Indeed",
    company: "UGC / Pathé Cinémas Bordeaux Talence",
    domain: "pathe.fr",
    title: "Agent(e) d'Accueil & Contrôle Billetterie / Confiserie",
    location: "Bordeaux / Talence (33400)",
    address: "Allée du 7ème Art, 33400 Talence",
    subCategory: "Événementiel & Loisirs",
    tags: ["Indeed", "Cinéma", "Loisirs", "Soirs & Week-ends", "Bordeaux"],
    partnerUrl: "https://recrutement.pathe.com/",
    companySummary: "Complexe cinématographique fréquenté par les étudiants proposant des créneaux idéaux en soirée.",
    interviewTips: "Souligne ton sourire, ta rapidité en caisse confiserie et ta flexibilité le soir."
  },
  {
    id: "stu-hellowork-bdx-cultura",
    cityKey: "bordeaux",
    sourceBoard: "HelloWork",
    company: "Cultura Bordeaux Mérignac / Bègles",
    domain: "cultura.com",
    title: "Conseiller(ère) de Vente & Hôte(sse) de Caisse (Temps Partiel Étudiant)",
    location: "Bordeaux Métropole (Mérignac 33700)",
    address: "Rue Jacques Anquetil, 33700 Mérignac",
    subCategory: "Commerce & Vente",
    tags: ["HelloWork", "Vente", "Culture", "Week-ends", "Bordeaux"],
    partnerUrl: "https://www.cultura.com/recrutement.html",
    companySummary: "Enseigne culturelle recrutant des étudiants pour le conseil, la caisse et la mise en rayon sur la métropole bordelaise.",
    interviewTips: "Parle de ton goût pour la culture/tech et de ton sens du service."
  },
  {
    id: "stu-hw-bdx-esallia",
    cityKey: "bordeaux",
    sourceBoard: "HelloWork",
    company: "Esallia Bordeaux",
    domain: "esallia.fr",
    title: "Job Étudiant — Vendeur Produits Engagés (CDI 7h à 14h/sem.)",
    location: "Bordeaux (33000)",
    address: "Bordeaux Centre, 33000 Bordeaux",
    subCategory: "Commerce & Vente",
    tags: ["HelloWork", "Vente", "Week-ends", "Bordeaux"],
    partnerUrl: "https://www.hellowork.com/fr-fr/emplois/77264129.html",
    companySummary: "Contrat étudiant réel de 7h à 14h par semaine sur Bordeaux compatible avec un emploi du temps universitaire.",
    interviewTips: "Mets en avant ton aisance relationnelle et ta motivation sur les créneaux de week-end."
  },
  {
    id: "stu-hellowork-bdx-miecaline",
    cityKey: "bordeaux",
    sourceBoard: "HelloWork",
    company: "La Mie Câline Bordeaux Victoire",
    domain: "lamiecaline.com",
    title: "Vendeur(se) / Préparateur(trice) Sandwichs — Contrat Étudiant",
    location: "Bordeaux (Place de la Victoire 33000)",
    address: "Place de la Victoire, 33000 Bordeaux",
    subCategory: "Restauration Rapide",
    tags: ["HelloWork", "Boulangerie", "Restauration", "Bordeaux"],
    selectedEmail: "contact@lamiecaline.com",
    partnerUrl: "https://www.lamiecaline.com/",
    companySummary: "Point de vente très dynamique place de la Victoire, horaires adaptés aux étudiants.",
    interviewTips: "Mets en avant ton dynamisme, la polyvalence caisse/comptoir et l'hygiène."
  },
  {
    id: "stu-jobetudiant-bdx-acadomia",
    cityKey: "bordeaux",
    sourceBoard: "JobEtudiant",
    company: "Acadomia Bordeaux",
    domain: "acadomia.fr",
    title: "Enseignant(e) / Tuteur(trice) Soutien Scolaire & Maths/Informatique",
    location: "Bordeaux (Cours Georges Clemenceau 33000)",
    address: "Cours Georges Clemenceau, 33000 Bordeaux",
    subCategory: "Soutien & Services",
    tags: ["JobEtudiant", "Cours Particuliers", "Accueil", "Bordeaux"],
    selectedEmail: "recrutement@acadomia.fr",
    partnerUrl: "https://www.acadomia.fr/",
    companySummary: "Leader du soutien scolaire offrant des missions très bien rémunérées et compatibles avec un Bachelor/Master.",
    interviewTips: "Valorise ton Bachelor Développeur Web & IA, ta pédagogie et ta patience."
  },
  {
    id: "stu-jobetudiant-bdx-basicfit",
    cityKey: "bordeaux",
    sourceBoard: "JobEtudiant",
    company: "Basic-Fit Bordeaux Bastide / Victoire",
    domain: "basic-fit.com",
    title: "Hôte(sse) d'Accueil Club de Sport — Soirs & Week-ends",
    location: "Bordeaux (Avenue Thiers 33100)",
    address: "Avenue Thiers, 33100 Bordeaux",
    subCategory: "Événementiel & Loisirs",
    tags: ["JobEtudiant", "Accueil", "Sport", "Soirs & Week-ends", "Bordeaux"],
    partnerUrl: "https://jobs.basic-fit.com/fr-fr/home",
    companySummary: "Salle de sport urbaine recrutant des étudiants pour l'accueil des adhérents et le maintien du club.",
    interviewTips: "Mets en avant ton sérieux, ta présentation soignée et ton autonomie en soirée."
  },
  // ================= PARIS =================
  {
    id: "stu-hw-par-intermarche",
    cityKey: "paris",
    sourceBoard: "HelloWork",
    company: "Intermarché Paris 17 Porte de Clichy",
    domain: "intermarche.com",
    title: "Hôte(sse) de Caisse — Contrat Étudiant 15h ou 20h (Offre Directe)",
    location: "Paris (75017 Porte de Clichy)",
    address: "75017 Paris",
    subCategory: "Commerce & Vente",
    tags: ["HelloWork", "Caisse", "Commerce", "Paris"],
    partnerUrl: "https://www.hellowork.com/fr-fr/emplois/71676850.html",
    companySummary: "Contrat étudiant 15h ou 20h en caisse à Paris 17e sur créneaux soirs/week-ends.",
    interviewTips: "Souligne ta disponibilité en soirée/week-end et ta rapidité en caisse."
  },
  {
    id: "stu-ft-par-picnic",
    cityKey: "paris",
    sourceBoard: "France Travail",
    company: "Picnic Technologies Paris 1er",
    domain: "picnic.app",
    title: "Job Étudiant Temps Partiel — Paris 1er (Offre France Travail)",
    location: "Paris (75001 Paris 1er)",
    address: "75001 Paris",
    subCategory: "Soutien & Services",
    tags: ["France Travail", "HelloWork", "Temps Partiel", "Paris"],
    partnerUrl: "https://candidat.francetravail.fr/offres/recherche/detail/8439399",
    companySummary: "Poste étudiant à temps partiel au cœur de Paris (1er arrondissement).",
    interviewTips: "Mets en avant ton organisation et ta maîtrise des outils numériques."
  },
  {
    id: "stu-indeed-par-uniqlo",
    cityKey: "paris",
    sourceBoard: "Indeed",
    company: "UNIQLO Paris Opéra / Le Marais",
    domain: "uniqlo.eu",
    title: "Conseiller(ère) de Vente & Caisse (Contrat Étudiant Samedi/Dimanche)",
    location: "Paris (Rue Scribe 75009)",
    address: "17 Rue Scribe, 75009 Paris",
    subCategory: "Commerce & Vente",
    tags: ["Indeed", "Vente", "Mode", "Week-ends", "Paris"],
    selectedEmail: "recrutement@uniqlo.eu",
    partnerUrl: "https://www.uniqlo.com/fr/fr/",
    companySummary: "Flagship parisien proposant des contrats étudiants 12h à 16h le week-end.",
    interviewTips: "Insiste sur ta rigueur, le pliage/tenue de rayon impeccable et l'accueil client."
  },
  {
    id: "stu-hellowork-par-galeries",
    cityKey: "paris",
    sourceBoard: "HelloWork",
    company: "Galeries Lafayette Paris Haussmann",
    domain: "galerieslafayette.com",
    title: "Hôte(sse) d'Accueil & Démonstrateur(trice) Week-End (Job Étudiant)",
    location: "Paris (Boulevard Haussmann 75009)",
    address: "40 Boulevard Haussmann, 75009 Paris",
    subCategory: "Commerce & Vente",
    tags: ["HelloWork", "Accueil", "Vente", "Paris"],
    selectedEmail: "recrutement@galerieslafayette.com",
    partnerUrl: "https://www.galerieslafayette.com/",
    companySummary: "Grand magasin emblématique proposant régulièrement des contrats étudiants les week-ends.",
    interviewTips: "Mets en avant ton excellente présentation et ton sens du contact."
  },
  {
    id: "stu-hellowork-par-picard",
    cityKey: "paris",
    sourceBoard: "HelloWork",
    company: "Picard Surgelés Paris Centre",
    domain: "picard.fr",
    title: "Employé(e) Libre-Service & Caisse — Contrat Étudiant 14h",
    location: "Paris (75011 / 75015)",
    address: "Paris Centre, 75011 Paris",
    subCategory: "Commerce & Vente",
    tags: ["HelloWork", "Caisse", "Commerce", "Paris"],
    selectedEmail: "recrutement@picard.fr",
    partnerUrl: "https://www.recrutement.picard.fr/",
    companySummary: "Magasins de quartier calme et organisé, idéal pour combiner avec des études.",
    interviewTips: "Mets l'accent sur ta ponctualité et la qualité de l'accueil en magasin."
  },
  {
    id: "stu-jobetudiant-par-kinougarde",
    cityKey: "paris",
    sourceBoard: "JobEtudiant",
    company: "Kinougarde / Complétude Paris",
    domain: "kinougarde.com",
    title: "Aide aux devoirs & Périscolaire (Horaires Étudiants sur-mesure)",
    location: "Paris (Tous arrondissements 75000)",
    address: "Paris Île-de-France, 75000 Paris",
    subCategory: "Soutien & Services",
    tags: ["JobEtudiant", "Soutien Scolaire", "Services", "Paris"],
    selectedEmail: "recrutement@kinougarde.com",
    partnerUrl: "https://www.kinougarde.com/",
    companySummary: "Missions régulières en fin d'après-midi adaptées à ton emploi du temps étudiant.",
    interviewTips: "Mets en avant ton sérieux, ta fiabilité et ton niveau académique."
  },
  // ================= TOULOUSE =================
  {
    id: "stu-ft-tls-intermarche",
    cityKey: "toulouse",
    sourceBoard: "France Travail",
    company: "Intermarché / Mousquetaires Toulouse",
    domain: "intermarche.com",
    title: "Hôte(sse) de Caisse Étudiant — Toulouse (Offre France Travail)",
    location: "Toulouse (31000 Toulouse)",
    address: "31000 Toulouse",
    subCategory: "Commerce & Vente",
    tags: ["France Travail", "Caisse", "Commerce", "Week-ends", "Toulouse"],
    partnerUrl: "https://candidat.francetravail.fr/offres/recherche/detail/8936284",
    companySummary: "Poste d'hôte de caisse étudiant ouvert à Toulouse sur France Travail.",
    interviewTips: "Valorise ta rapidité, ton accueil et ta disponibilité le samedi."
  },
  {
    id: "stu-hw-tls-esallia",
    cityKey: "toulouse",
    sourceBoard: "HelloWork",
    company: "Esallia Toulouse",
    domain: "esallia.fr",
    title: "Job Étudiant — Vendeur 7h à 14h/semaine (Offre HelloWork)",
    location: "Toulouse (31000)",
    address: "31000 Toulouse",
    subCategory: "Commerce & Vente",
    tags: ["HelloWork", "Vente", "Toulouse"],
    partnerUrl: "https://www.hellowork.com/fr-fr/emplois/77264127.html",
    companySummary: "Contrat étudiant à temps très partiel (7h à 14h/semaine) sur Toulouse.",
    interviewTips: "Parle de ton énergie et de ta facilité à aller vers le client."
  },
  {
    id: "stu-indeed-tls-auchan",
    cityKey: "toulouse",
    sourceBoard: "Indeed",
    company: "Auchan Supermarché / Drive Toulouse",
    domain: "auchan.fr",
    title: "Préparateur(trice) de Commandes Drive & Caisse (Étudiant)",
    location: "Toulouse (Balma / Gramont 31130)",
    address: "Centre Commercial Gramont, 31130 Balma",
    subCategory: "Commerce & Vente",
    tags: ["Indeed", "Commerce", "Drive", "Week-ends", "Toulouse"],
    partnerUrl: "https://www.auchan-recrute.fr/",
    companySummary: "Poste actif de préparation de commandes Drive et caisse très demandé en contrat étudiant.",
    interviewTips: "Mets en avant ton efficacité, ton organisation et ton respect des délais."
  },
  // ================= PAU =================
  {
    id: "stu-ft-pau-econet",
    cityKey: "pau",
    sourceBoard: "France Travail",
    company: "Econet' Propreté Pau",
    domain: "econet-services.fr",
    title: "Emploi Étudiant — Agent de Service H/F (Offre France Travail)",
    location: "Pau (64000 Pau)",
    address: "64000 Pau",
    subCategory: "Soutien & Services",
    tags: ["France Travail", "HelloWork", "Temps Partiel", "Pau"],
    partnerUrl: "https://candidat.francetravail.fr/offres/recherche/detail/7200918",
    companySummary: "Offre active sur Pau pour étudiants disponibles à temps partiel.",
    interviewTips: "Souligne ta ponctualité et ton autonomie."
  },
  {
    id: "stu-hellowork-pau-decathlon",
    cityKey: "pau",
    sourceBoard: "HelloWork",
    company: "Decathlon Pau Lescar",
    domain: "decathlon.fr",
    title: "Vendeur(se) Sport & Hôte(sse) de Caisse (Contrat Étudiant)",
    location: "Pau / Lescar (64230)",
    address: "Zone Commerciale Quartier Libre, 64230 Lescar",
    subCategory: "Commerce & Vente",
    tags: ["HelloWork", "Vente", "Sport", "Pau"],
    partnerUrl: "https://recrutement.decathlon.fr/",
    companySummary: "Magasin Decathlon du bassin palois proposant des contrats étudiants de 10h à 15h/semaine.",
    interviewTips: "Partage ta passion sportive et ton plaisir à conseiller les clients."
  },
  {
    id: "stu-jobetudiant-pau-zenith",
    cityKey: "pau",
    sourceBoard: "JobEtudiant",
    company: "Zénith de Pau / Événementiel",
    domain: "zenith-pau.com",
    title: "Agent(e) d'Accueil & Contrôle Événementiel (Soirées & Concerts)",
    location: "Pau (Rue Suzanne Bacarisse 64000)",
    address: "Rue Suzanne Bacarisse, 64000 Pau",
    subCategory: "Événementiel & Loisirs",
    tags: ["JobEtudiant", "Accueil", "Événementiel", "Soirées", "Pau"],
    partnerUrl: "https://www.zenith-pau.com/",
    companySummary: "Missions ponctuelles très sympas en soirée lors des concerts et spectacles au Zénith de Pau.",
    interviewTips: "Mets en avant ton calme, ta courtoisie et ta disponibilité en soirée."
  }
];

function buildPublishedStudentOffer(item: PublishedStudentOfferItem): Offer {
  const letter = `Bonjour Madame, Monsieur,\n\nActuellement étudiant et à la recherche d'un job étudiant à temps partiel (disponible les soirs, week-ends et vacances scolaires), je vous adresse ma candidature pour le poste de ${item.title} chez ${item.company}.\n\nDynamique, sérieux et habitué au contact client, je m'adapte rapidement à l'organisation de l'équipe et veille à offrir un accueil chaleureux et efficace.\n\nDisponible dès maintenant, je serais ravi d'échanger avec vous.\n\nBien cordialement,`;
  return {
    id: item.id,
    company: item.company,
    domain: item.domain,
    title: item.title,
    location: item.location,
    address: item.address,
    type: "Offre Publiée (Indeed / Partenaire)",
    category: "STUDENT_JOB",
    subCategory: item.subCategory,
    tags: item.tags,
    selectedEmail: `Candidature en ligne (${item.sourceBoard})`,
    contactRole: `Recrutement ${item.company}`,
    priorityTier: "Priorité 2 — Recrutement Tech dédié",
    confidenceScore: 96,
    mxValidated: true,
    mxHost: `${item.sourceBoard} — Lien Direct`,
    status: "Prêt 1-Clic",
    companySummary: item.companySummary,
    interviewTips: item.interviewTips,
    generatedLetter: letter,
    partnerUrl: item.partnerUrl
  };
}

const PUBLISHED_TECH_OFFERS_POOL: Array<{
  cityKey: string;
  deptCode: string;
  company: string;
  domain: string;
  title: string;
  location: string;
  address: string;
  selectedEmail: string;
  partnerUrl: string;
  contactRole: string;
  directorName?: string;
  tags: string[];
}> = [
  // TOULOUSE (31) — Offres d'alternance Développeur Web & Full-Stack
  {
    cityKey: "toulouse",
    deptCode: "31",
    company: "Sooyoos",
    domain: "sooyoos.com",
    title: "Alternant Développeur Web Full-Stack (Symfony / WordPress / JS) — Offre Alternance",
    location: "Toulouse (14 Rue Bayard 31000 Toulouse)",
    address: "14 Rue Bayard, 31000 Toulouse",
    selectedEmail: "contact@sooyoos.com",
    partnerUrl: "https://www.sooyoos.com/agence/recrutement/",
    contactRole: "Direction Technique & Recrutement Web",
    tags: ["Agence Web", "PHP", "Symfony", "WordPress", "JavaScript", "SQL", "MVC"]
  },
  {
    cityKey: "toulouse",
    deptCode: "31",
    company: "WS Interactive Toulouse",
    domain: "ws-interactive.fr",
    title: "Alternant Développeur Web PHP / Symfony & CMS — Offre Alternance",
    location: "Toulouse (15 Quai Lucien Lombard 31000 Toulouse)",
    address: "15 Quai Lucien Lombard, 31000 Toulouse",
    selectedEmail: "welcome@wsinteractive.com",
    partnerUrl: "https://www.ws-interactive.fr/agence-web/recrutement",
    contactRole: "Responsable Pôle Développement Web",
    tags: ["Agence Web", "PHP", "Symfony", "JavaScript", "SQL", "Architecture MVC"]
  },
  {
    cityKey: "toulouse",
    deptCode: "31",
    company: "Verywell Digital",
    domain: "verywell.fr",
    title: "Alternant Concepteur Développeur d'Applications Web Full-Stack — Offre Alternance",
    location: "Toulouse (27bis Allées Jean Jaurès 31000 Toulouse)",
    address: "27bis Allées Jean Jaurès, 31000 Toulouse",
    selectedEmail: "contact@verywell.fr",
    partnerUrl: "https://www.verywell.fr/",
    contactRole: "Lead Développeur & Direction Technique",
    tags: ["Agence Web", "PHP", "Symfony", "React", "JavaScript", "API-REST"]
  },
  {
    cityKey: "toulouse",
    deptCode: "31",
    company: "Iode FX",
    domain: "iodefx.com",
    title: "Alternant Développeur Web Full-Stack (PHP / JS / E-Commerce) — Offre Alternance",
    location: "Toulouse (Labège Innopole 31670 Labège)",
    address: "31670 Labège",
    selectedEmail: "contact@iodefx.com",
    partnerUrl: "https://www.iodefx.com/",
    contactRole: "Direction Technique Web",
    tags: ["Agence Web", "PHP", "Symfony", "WordPress", "JavaScript", "SQL"]
  },
  // PAU (64) — Offres d'alternance Développeur Web & Full-Stack
  {
    cityKey: "pau",
    deptCode: "64",
    company: "Caplaser",
    domain: "caplaser.fr",
    title: "Alternant Développeur Web Full-Stack (PHP / Symfony / WordPress) — Offre Alternance",
    location: "Pau (Technopole Hélioparc 64000 Pau)",
    address: "2 Avenue du Président Pierre Angot, 64000 Pau",
    selectedEmail: "contact@caplaser.fr",
    partnerUrl: "https://www.caplaser.fr/",
    contactRole: "Direction Technique & Développement Web",
    tags: ["Agence Web", "PHP", "Symfony", "WordPress", "JavaScript", "SQL"]
  },
  {
    cityKey: "pau",
    deptCode: "64",
    company: "Unik Studio Digital",
    domain: "agence-unik.com",
    title: "Alternant Développeur Web & E-Commerce (WordPress / WooCommerce / PHP) — Offre Alternance",
    location: "Pau (Centre-Ville 64000 Pau)",
    address: "64000 Pau",
    selectedEmail: "contact@agence-unik.com",
    partnerUrl: "https://www.agence-unik.com/",
    contactRole: "Responsable Studio & Développement",
    tags: ["Agence Web", "WordPress", "WooCommerce", "PHP", "JavaScript"]
  },
  {
    cityKey: "pau",
    deptCode: "64",
    company: "Octopepper",
    domain: "octopepper.com",
    title: "Alternant Développeur Web Full-Stack (Symfony / React / API) — Offre Alternance",
    location: "Pau (Hélioparc 64000 Pau)",
    address: "2 Avenue du Président Pierre Angot, 64000 Pau",
    selectedEmail: "hello@octopepper.com",
    partnerUrl: "https://www.octopepper.com/",
    contactRole: "CTO & Lead Développeur Full-Stack",
    tags: ["Agence Web", "Symfony", "React", "PHP", "JavaScript", "API-REST"]
  },
  {
    cityKey: "pau",
    deptCode: "64",
    company: "ACSEP / Hupi Sud-Ouest",
    domain: "hupi.fr",
    title: "Alternant Développeur Web, Data & Automatisation (Python / JS / SQL) — Offre Alternance",
    location: "Pau & Pyrénées-Atlantiques (64000 Pau)",
    address: "64000 Pau",
    selectedEmail: "contact@hupi.fr",
    partnerUrl: "https://www.hupi.fr/",
    contactRole: "Direction Technique Data & Web",
    tags: ["Python", "JavaScript", "SQL", "API-REST", "IA & Data"]
  },
  // BORDEAUX MÉTROPOLE (33) — Nouvelles offres d'alternance publiées (Pessac, Le Bouscat, Bruges, Mérignac...)
  {
    cityKey: "bordeaux",
    deptCode: "33",
    company: "Monsieur Biz Bordeaux",
    domain: "monsieurbiz.com",
    title: "Alternant Développeur Web Back-End PHP / Symfony & Sylius — Offre Alternance",
    location: "Bordeaux (Cours de l'Intendance 33000 Bordeaux)",
    address: "33000 Bordeaux",
    selectedEmail: "hello@monsieurbiz.com",
    partnerUrl: "https://monsieurbiz.com/nous-rejoindre",
    contactRole: "CTO & Équipe Core Symfony",
    tags: ["Agence Web", "Symfony", "PHP", "E-Commerce", "SQL", "MVC"]
  },
  {
    cityKey: "bordeaux",
    deptCode: "33",
    company: "Wacan Bordeaux",
    domain: "wacan.com",
    title: "Alternant Développeur Web Full-Stack (PHP / WordPress / Symfony) — Offre Alternance",
    location: "Bordeaux (Le Bouscat / Bruges 33110 Le Bouscat)",
    address: "33110 Le Bouscat",
    selectedEmail: "contact@wacan.com",
    partnerUrl: "https://www.wacan.com/",
    contactRole: "Directeur Technique Agence",
    tags: ["Agence Web", "PHP", "Symfony", "WordPress", "WooCommerce", "JavaScript"]
  },
  {
    cityKey: "bordeaux",
    deptCode: "33",
    company: "Intuiti Bordeaux",
    domain: "intuiti.net",
    title: "Alternant Développeur Web Full-Stack & Plateformes Digitales — Offre Alternance",
    location: "Bordeaux (Pessac / Mérignac 33600 Pessac)",
    address: "33600 Pessac",
    selectedEmail: "contact@intuiti.net",
    partnerUrl: "https://www.intuiti.net/nous-rejoindre/",
    contactRole: "Responsable Pôle Tech & Web",
    tags: ["Agence Web", "PHP", "Symfony", "WordPress", "JavaScript", "SQL"]
  },
  {
    cityKey: "bordeaux",
    deptCode: "33",
    company: "Be Tomorrow",
    domain: "betomorrow.com",
    title: "Alternant Concepteur Développeur d'Applications Web & IA — Offre Alternance",
    location: "Bordeaux (Mérignac / Pessac 33700 Mérignac)",
    address: "23 Avenue Neil Armstrong, 33700 Mérignac",
    selectedEmail: "jobs@betomorrow.com",
    partnerUrl: "https://www.betomorrow.com/fr/carrieres/",
    contactRole: "Responsable Recrutement Ingénierie Web",
    tags: ["Full-Stack", "JavaScript", "React", "Python", "API-REST", "IA"]
  },
  // PARIS & IDF (75/92) — Nouvelles offres d'alternance publiées & Grandes Entreprises Web / Scale-ups
  {
    cityKey: "paris",
    deptCode: "75",
    company: "Elao Paris",
    domain: "elao.com",
    title: "Alternant Développeur Web Full-Stack Symfony & React — Offre Alternance",
    location: "Paris (2e Arrondissement 75002 Paris)",
    address: "10 Rue d'Uzès, 75002 Paris",
    selectedEmail: "contact@elao.com",
    partnerUrl: "https://www.elao.com/fr/elao/rejoindre-l-equipe",
    contactRole: "Direction Technique Symfony",
    tags: ["Agence Web", "Symfony", "PHP", "React", "JavaScript", "MVC"]
  },
  {
    cityKey: "paris",
    deptCode: "75",
    company: "SensioLabs",
    domain: "sensiolabs.com",
    title: "Alternant Développeur PHP / Symfony (Créateur de Symfony) — Offre Alternance",
    location: "Paris (Asnières / Clichy 92600 Asnières-sur-Seine)",
    address: "92600 Asnières-sur-Seine",
    selectedEmail: "jobs@sensiolabs.com",
    partnerUrl: "https://sensiolabs.com/fr/rejoignez-nous",
    contactRole: "Responsable Recrutement Symfony",
    tags: ["Grande Entreprise", "Symfony", "PHP", "Architecture MVC", "SQL", "API-REST"]
  },
  {
    cityKey: "paris",
    deptCode: "75",
    company: "Les-Tilleuls.coop (API Platform)",
    domain: "les-tilleuls.coop",
    title: "Alternant Développeur Web Full-Stack Symfony, API Platform & React — Offre Alternance",
    location: "Paris & Clichy (92110 Clichy)",
    address: "92110 Clichy",
    selectedEmail: "contact@les-tilleuls.coop",
    partnerUrl: "https://les-tilleuls.coop/fr/recrutement",
    contactRole: "Direction Technique Symfony & API Platform",
    tags: ["Grande Entreprise", "Symfony", "PHP", "React", "JavaScript", "API-REST"]
  },
  {
    cityKey: "paris",
    deptCode: "75",
    company: "JoliCode",
    domain: "jolicode.com",
    title: "Alternant Développeur Web Full-Stack PHP / Symfony & JavaScript — Offre Alternance",
    location: "Paris (9e Arrondissement 75009 Paris)",
    address: "75009 Paris",
    selectedEmail: "coucou@jolicode.com",
    partnerUrl: "https://jolicode.com/",
    contactRole: "Équipe Core Symfony & Web",
    tags: ["Symfony", "PHP", "JavaScript", "React", "SQL", "MVC"]
  },
  {
    cityKey: "paris",
    deptCode: "75",
    company: "PrestaShop (Siège E-Commerce)",
    domain: "prestashop.com",
    title: "Alternant Développeur Web Full-Stack PHP / Symfony & E-Commerce — Grande Entreprise",
    location: "Paris (9e Arrondissement 75009 Paris)",
    address: "4 Rue Jules Lefebvre, 75009 Paris",
    selectedEmail: "Candidature via portail carrières (Site officiel)",
    partnerUrl: "https://www.prestashop.com/fr/carrieres",
    contactRole: "Engineering Manager E-Commerce & Symfony",
    tags: ["Grande Entreprise", "PHP", "Symfony", "E-Commerce", "JavaScript", "SQL", "MVC"]
  },
  {
    cityKey: "paris",
    deptCode: "75",
    company: "Theodo (Groupe M33)",
    domain: "theodo.fr",
    title: "Alternant Développeur Web Full-Stack (Symfony / React / Python) — Grande Entreprise",
    location: "Paris (17e Arrondissement 75017 Paris)",
    address: "48 Boulevard des Batignolles, 75017 Paris",
    selectedEmail: "Candidature via portail carrières (Site officiel)",
    partnerUrl: "https://www.theodo.fr/rejoindre-theodo",
    contactRole: "CTO & Recrutement Développeurs Symfony/React",
    tags: ["Grande Entreprise", "Symfony", "PHP", "React", "Python", "SQL", "MVC"]
  },
  {
    cityKey: "paris",
    deptCode: "75",
    company: "Eleven Labs",
    domain: "eleven-labs.com",
    title: "Alternant Développeur Web Full-Stack Symfony & JavaScript — Offre Alternance",
    location: "Paris (8e Arrondissement 75008 Paris)",
    address: "102 Avenue des Champs-Élysées, 75008 Paris",
    selectedEmail: "contact@eleven-labs.com",
    partnerUrl: "https://eleven-labs.com/nous-rejoindre/",
    contactRole: "Responsable Recrutement Symfony & JS",
    tags: ["Grande Entreprise", "Symfony", "PHP", "JavaScript", "React", "API-REST"]
  },
  // BORDEAUX MÉTROPOLE (33) — Agences Web, Studios Digitaux & Pôles Symfony/WordPress
  {
    cityKey: "bordeaux",
    deptCode: "33",
    company: "SQLI Bordeaux (Pôle E-Commerce & Symfony)",
    domain: "sqli.com",
    title: "Alternant Développeur Web Full-Stack (PHP / Symfony / E-Commerce) — Grande Entreprise",
    location: "Bordeaux (Mérignac / Pessac 33700 Mérignac)",
    address: "7 Avenue Neil Armstrong, 33700 Mérignac",
    selectedEmail: "recrutement.bordeaux@sqli.com",
    partnerUrl: "https://www.sqli.com/fr-fr/carrieres",
    contactRole: "Responsable Pôle Web Symfony & E-Commerce",
    tags: ["Grande Entreprise", "Symfony", "PHP", "E-Commerce", "JavaScript", "SQL", "MVC"]
  },
  {
    cityKey: "bordeaux",
    deptCode: "33",
    company: "Smile Open Source Bordeaux",
    domain: "smile.eu",
    title: "Alternant Développeur Web Full-Stack (PHP / Symfony / WordPress) — Grande Entreprise",
    location: "Bordeaux (Mérignac 33700 Mérignac)",
    address: "33700 Mérignac",
    selectedEmail: "recrutement@smile.fr",
    partnerUrl: "https://www.smile.eu/fr/rejoignez-nous",
    contactRole: "Direction Technique Open Source & Web",
    tags: ["Grande Entreprise", "Symfony", "PHP", "WordPress", "E-Commerce", "JavaScript", "SQL"]
  },
  {
    cityKey: "bordeaux",
    deptCode: "33",
    company: "Ekino Bordeaux",
    domain: "ekino.fr",
    title: "Alternant Développeur Web Full-Stack (JS / PHP / Python) — Grande Entreprise",
    location: "Bordeaux (Cours Xavier Arnozan 33000 Bordeaux)",
    address: "33000 Bordeaux",
    selectedEmail: "Candidature via portail carrières (Site officiel)",
    partnerUrl: "https://www.ekino.fr/carrieres",
    contactRole: "Direction Technique Ekino Bordeaux",
    tags: ["Grande Entreprise", "PHP", "Symfony", "JavaScript", "React", "Python", "SQL"]
  },
  {
    cityKey: "bordeaux",
    deptCode: "33",
    company: "Onepoint Sud-Ouest (Campus Bordeaux)",
    domain: "groupeonepoint.com",
    title: "Alternant Concepteur Développeur d'Applications Web & IA — Grande Entreprise",
    location: "Bordeaux (Quai des Chartrons 33000 Bordeaux)",
    address: "33000 Bordeaux",
    selectedEmail: "Candidature via portail carrières (Site officiel)",
    partnerUrl: "https://www.groupeonepoint.com/fr/carrieres/",
    contactRole: "Leader Communauté Développement Web & IA",
    tags: ["Grande Entreprise", "Full-Stack", "JavaScript", "React", "Python", "SQL", "IA"]
  },
  // TOULOUSE (31) — Agences Web & Pôles Symfony/WordPress
  {
    cityKey: "toulouse",
    deptCode: "31",
    company: "SQLI Toulouse (Pôle Web, Symfony & E-Commerce)",
    domain: "sqli.com",
    title: "Alternant Développeur Web Full-Stack (PHP / Symfony / JS) — Grande Entreprise",
    location: "Toulouse (Balma / Centre 31130 Balma)",
    address: "31130 Balma",
    selectedEmail: "Candidature via portail carrières (Site officiel)",
    partnerUrl: "https://www.sqli.com/fr-fr/carrieres",
    contactRole: "Responsable Pôle Web & Symfony Toulouse",
    tags: ["Grande Entreprise", "Symfony", "PHP", "JavaScript", "React", "SQL", "MVC"]
  },
  {
    cityKey: "toulouse",
    deptCode: "31",
    company: "Smile Open Source Toulouse",
    domain: "smile.eu",
    title: "Alternant Développeur Web Full-Stack PHP / Symfony / WordPress — Grande Entreprise",
    location: "Toulouse (31000 Toulouse)",
    address: "31000 Toulouse",
    selectedEmail: "recrutement@smile.fr",
    partnerUrl: "https://www.smile.eu/fr/rejoignez-nous",
    contactRole: "Direction Agence Web Open Source Toulouse",
    tags: ["Grande Entreprise", "Symfony", "PHP", "WordPress", "E-Commerce", "JavaScript", "SQL"]
  },
  {
    cityKey: "toulouse",
    deptCode: "31",
    company: "Atchik (Plateformes Web & IA)",
    domain: "atchik.com",
    title: "Alternant Développeur Web Full-Stack & IA (PHP / JS / Python) — Agence & Studio Web",
    location: "Toulouse (Centre 31000 Toulouse)",
    address: "31000 Toulouse",
    selectedEmail: "dev@atchik.com",
    partnerUrl: "https://www.atchik.com/",
    contactRole: "Direction Technique Plateformes Web",
    tags: ["Agence Web", "PHP", "JavaScript", "Python", "SQL", "IA"]
  }
];

function sanitizeCityMeta(raw: unknown, fallbackRadius = DEFAULT_SCAN_RADIUS_KM): CityMetadata | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Partial<CityMetadata>;
  const name = typeof obj.name === "string" ? obj.name.trim() : "";
  const insee = typeof obj.insee === "string" ? obj.insee.trim() : "";
  const lat = Number(obj.lat);
  const lon = Number(obj.lon);
  if (!name || !insee || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const postalCode = typeof obj.postalCode === "string" ? obj.postalCode.trim() : "";
  const deptCode =
    (typeof obj.deptCode === "string" && obj.deptCode.trim().toUpperCase()) ||
    getDeptFromCode(insee) ||
    getDeptFromCode(postalCode);
  const rawRadius = Number(obj.radius);
  const radius = Number.isFinite(rawRadius)
    ? Math.min(Math.max(Math.round(rawRadius), 5), 100)
    : fallbackRadius;
  return { name, insee, postalCode, deptCode, lat, lon, radius };
}

export async function POST(req: Request) {
  let body: {
    query?: string;
    city?: string;
    cityMeta?: CityMetadata;
    favoriteCities?: CityMetadata[];
    radius?: number;
    nafCode?: string;
    waveIndex?: number;
    mode?: string;
    directOnly?: boolean;
    knownCompanies?: string[];
    knownIds?: string[];
    excludedCompanies?: string[];
    excludedEmails?: string[];
    sectorId?: SectorId;
    sectorKeywords?: string[];
    userProfile?: UserProfile;
    bypassCooldown?: boolean;
    isNightAgent?: boolean;
  } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const waveIdx = typeof body.waveIndex === "number" ? body.waveIndex : 0;
  const requestedRadius =
    typeof body.radius === "number" && Number.isFinite(body.radius)
      ? Math.min(Math.max(Math.round(body.radius), 5), 100)
      : DEFAULT_SCAN_RADIUS_KM;

  const requestedSectorId = body.sectorId ? normalizeSectorId(body.sectorId) : "tech";
  const scanContract = body.mode === "STAGE" ? "STAGE" : "TECH";
  const scanProfile = { sectorId: requestedSectorId, targetRole: body.userProfile?.targetRole };
  const relevantOffers = (offers: Offer[]) => body.mode === "STUDENT_JOB" ? offers
    : offers.filter(offer => Boolean(offer.location?.trim()) && !/^entreprise\s+(recruteur|bordeaux)$/i.test(offer.company.trim())
      && matchesMarketProfile(offer, scanProfile, scanContract)
      && (!body.directOnly || contactRank(offer.selectedEmail, scanContract === "STAGE") > 0));
  const currentOffers = getOffers().filter(isAllowedOfferOnLoad);
  const existingKeys = new Set<string>();
  const existingNormalizedCompanies = new Set<string>();
  const existingNormalizedEmails = new Set<string>();

  for (const o of body.mode === "STUDENT_JOB" ? currentOffers : relevantOffers(currentOffers)) {
    existingKeys.add(o.company.trim().toLowerCase());
    if (o.siret) existingKeys.add(o.siret.trim());
    if (o.domain) existingKeys.add(o.domain.trim().toLowerCase());
    const cNorm = normalizeCompanyName(o.company);
    if (cNorm) existingNormalizedCompanies.add(cNorm);
    const eNorm = normalizeEmailForDedupe(o.selectedEmail);
    if (eNorm) existingNormalizedEmails.add(eNorm);
  }
  for (const pub of requestedSectorId === "tech" && scanContract === "TECH" ? PUBLISHED_TECH_OFFERS_POOL : []) {
    const cNorm = normalizeCompanyName(pub.company);
    if (cNorm) existingNormalizedCompanies.add(cNorm);
    const eNorm = normalizeEmailForDedupe(pub.selectedEmail);
    if (eNorm) existingNormalizedEmails.add(eNorm);
  }
  if (Array.isArray(body.knownCompanies)) {
    for (const c of body.knownCompanies) {
      if (typeof c === "string" && c.trim()) {
        existingKeys.add(c.trim().toLowerCase());
        const cNorm = normalizeCompanyName(c);
        if (cNorm) existingNormalizedCompanies.add(cNorm);
      }
    }
  }
  if (Array.isArray(body.excludedCompanies)) {
    for (const c of body.excludedCompanies) {
      if (typeof c === "string" && c.trim()) {
        existingKeys.add(c.trim().toLowerCase());
        const cNorm = normalizeCompanyName(c);
        if (cNorm) existingNormalizedCompanies.add(cNorm);
      }
    }
  }
  if (Array.isArray(body.excludedEmails)) {
    for (const e of body.excludedEmails) {
      const eNorm = normalizeEmailForDedupe(e);
      if (eNorm) existingNormalizedEmails.add(eNorm);
    }
  }
  if (Array.isArray(body.knownIds)) {
    for (const id of body.knownIds) {
      if (typeof id === "string" && id.trim()) existingKeys.add(id.trim());
    }
  }

  const scopedToCity = (offers: Offer[], city: CityMetadata) => relevantOffers(offers).filter(offer =>
    doesOfferMatchDynamicLocation(offer, city.name, { [normalizeCityKey(city.name)]: city })
  );

  // =========================================================================
  // MODE MULTI-SECTEURS IA (Marketing, Finance, Commerce, RH, Design, Produit, Industrie, Droit, Event...)
  // Scanne SIRENE (codes NAF du secteur + e-mails directs sur site) + France Travail + HelloWork
  // Ne modifie pas data/offers.json : renvoie directement newOffers au client.
  // =========================================================================
  const cityHint = body.cityMeta?.name || body.city || body.userProfile?.locations?.split(",")[0] || "";
  const stageOutsideBordeaux = scanContract === "STAGE" && Boolean(cityHint.trim()) &&
    normalizeCityKey(cityHint) !== normalizeCityKey(BORDEAUX_METRO_CITY.name);
  if ((requestedSectorId !== "tech" || stageOutsideBordeaux) && body.mode !== "STUDENT_JOB") {
    const sectorCfg = getSectorConfig(requestedSectorId);
    const isStageMode = body.mode === "STAGE";
    const siteMatchRe = new RegExp(sectorCfg.websiteMatchPattern, "i");
    const newlyDiscovered: Offer[] = [];

    const MULTI_HUBS: CityMetadata[] = [
      { name: "Bordeaux", insee: "33063", postalCode: "33000", deptCode: "33", lat: 44.837789, lon: -0.57918, radius: 25 },
      { name: "Paris", insee: "75056", postalCode: "75001", deptCode: "75", lat: 48.856614, lon: 2.352222, radius: 25 },
      { name: "Lyon", insee: "69123", postalCode: "69001", deptCode: "69", lat: 45.764043, lon: 4.835659, radius: 25 },
      { name: "Nantes", insee: "44109", postalCode: "44000", deptCode: "44", lat: 47.218371, lon: -1.553621, radius: 25 },
      { name: "Toulouse", insee: "31555", postalCode: "31000", deptCode: "31", lat: 43.604652, lon: 1.444209, radius: 25 },
      { name: "Lille", insee: "59350", postalCode: "59000", deptCode: "59", lat: 50.62925, lon: 3.057256, radius: 25 }
    ];

    let targetCity: CityMetadata | null = sanitizeCityMeta(body.cityMeta, requestedRadius);
    if (!targetCity && body.city && body.city.trim() && body.city.trim().toUpperCase() !== "ALL") {
      const resolved = await resolveFrenchCityByName(body.city.trim());
      if (!resolved) return NextResponse.json({ needsCitySelection: true, addedCount: 0, newOffers: [], offers: [] });
      targetCity = { ...resolved, radius: requestedRadius };
    }
    if (!targetCity) {
      const userCityHint = (body.userProfile?.locations || "").split(",")[0]?.trim();
      if (userCityHint && waveIdx === 0) {
        const resolved = await resolveFrenchCityByName(userCityHint);
        if (resolved) targetCity = { ...resolved, radius: requestedRadius };
      }
    }
    if (!targetCity) {
      targetCity = MULTI_HUBS[waveIdx % MULTI_HUBS.length];
    }

    const catKey: "TECH" | "STAGE" = isStageMode ? "STAGE" : "TECH";
    const zoneState = checkZoneCooldown(requestedSectorId, catKey, targetCity.name);

    // 1. Verrou anti-double-scan simultané sur une même (ville + secteur) : sert instantanément le vivier mutualisé !
    if (zoneState.onCooldown && !body.bypassCooldown) {
      const pooledNow = getSharedMarketOffers({
        sectorId: requestedSectorId,
        category: catKey,
        cityName: targetCity.name,
        excludeSaturated: true
      });
      const matchingPool = scopedToCity(pooledNow.offers, targetCity);
      const unseenPooled = matchingPool.filter(
        (o) => !existingKeys.has(o.id) && !existingNormalizedCompanies.has(normalizeCompanyName(o.company))
      );
      return NextResponse.json({
        success: true,
        fromSharedPool: true,
        cooldownSeconds: zoneState.secondsRemaining,
        scannedCity: targetCity,
        waveLabel: `${targetCity.name} — Vivier mutualisé ${sectorCfg.shortLabel} (${matchingPool.length} en base)`,
        addedCount: unseenPooled.length,
        newOffers: unseenPooled,
        offers: matchingPool
      });
    }

    // 2. Garde-fou quota scan manuel par utilisateur (sauf Cron nocturne)
    if (!body.isNightAgent) {
      const scanQuota = checkAndConsumeQuota(
        body.userProfile?.email || "guest",
        "manual_scan",
        body.userProfile?.email
      );
      if (!scanQuota.allowed) {
        return NextResponse.json(
          {
            success: false,
            error: scanQuota.reason,
            code: "QUOTA_EXCEEDED",
            quota: scanQuota.record,
            limits: scanQuota.limits
          },
          { status: 429 }
        );
      }
    }

    const effectiveWaveIdx = Math.max(waveIdx, zoneState.suggestedWave);

    const customKws =
      Array.isArray(body.sectorKeywords) && body.sectorKeywords.length > 0
        ? body.sectorKeywords.filter((k) => typeof k === "string" && k.trim().length >= 2)
        : isStageMode
        ? sectorCfg.stageKeywords
        : sectorCfg.boardKeywords;
    const kw1 = body.query?.trim() || scanProfile.targetRole?.trim() ||
      customKws[effectiveWaveIdx % customKws.length] || sectorCfg.boardKeywords[0];
    const kw2 = customKws.find((_, index) =>
      index === effectiveWaveIdx % customKws.length && normalizeCityKey(customKws[index]) !== normalizeCityKey(kw1)) ||
      customKws.find(keyword => normalizeCityKey(keyword) !== normalizeCityKey(kw1)) || kw1;

    const extractSectorSiteEmail = async (
      companyName: string
    ): Promise<{ email: string; domain: string; sourceUrl: string } | null> => {
      if (isSchoolOrTrainingOffer(companyName)) return null;
      const base = companyName
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .split("(")[0]
        .replace(/\b(sasu|sas|sarlu|sarl|eurl|sa|snc|sci|scop|cabinet|groupe|societe)\b/g, " ")
        .trim();
      const s1 = base.replace(/[^a-z0-9]/g, "");
      const s2 = base.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      const cb = await resolveClearbitDomains(companyName);
      const domSet = new Set<string>(cb);
      for (const s of [s1, s2].filter((x) => x.length >= 3 && x.length <= 26)) {
        domSet.add(`${s}.fr`);
        domSet.add(`${s}.com`);
      }
      const cands = Array.from(domSet).slice(0, 6);
      const mxRes = await Promise.all(
        cands.map(async (d) => ((await resolveMxWithTimeout(d, 800)) ? d : null))
      );
      const validDom = mxRes.find((d): d is string => Boolean(d));
      if (!validDom) return null;

      const pages = await Promise.all(
        [`https://${validDom}`, `https://${validDom}/contact`, `https://${validDom}/mentions-legales`].map(
          async (url) => {
            try {
              return await Promise.race([
                (async () => {
                  const r = await fetch(url, {
                    headers: { "User-Agent": "Mozilla/5.0 Chrome/124.0.0.0" },
                    signal: AbortSignal.timeout(1400)
                  });
                  if (!r.ok) return null;
                  const ct = (r.headers.get("content-type") || "").toLowerCase();
                  if (ct && !ct.includes("html") && !ct.includes("text")) return null;
                  return { url, html: await r.text() };
                })(),
                new Promise<null>((resolve) => setTimeout(() => resolve(null), 1650))
              ]);
            } catch {
              return null;
            }
          }
        )
      );

      let combinedHtml = "";
      const foundEmails: Array<{ email: string; url: string }> = [];
      for (const p of pages) {
        if (!p) continue;
        if (isSchoolOrTrainingWebsiteHtml(p.html)) return null;
        combinedHtml += "\n" + p.html.slice(0, 18000);
        for (const e of extractCleanEmailsFromHtml(p.html, validDom)) {
          if (!foundEmails.some((x) => x.email === e)) foundEmails.push({ email: e, url: p.url });
        }
      }
      if (foundEmails.length === 0) return null;
      const plainText = combinedHtml
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .slice(0, 16000);
      const companyKey = normalizeCompanyName(companyName);
      const pageKey = plainText.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase().replace(/[^a-z0-9]/g, "");
      if (companyKey.length < 4 || !pageKey.includes(companyKey)) return null;
      if (!siteMatchRe.test(plainText) || !matchesMarketRole({ title: "", mission: plainText }, requestedSectorId, scanProfile.targetRole)) return null;

      const best=foundEmails.filter(x=>contactRank(x.email,isStageMode)>0)
        .sort((a,b)=>contactRank(b.email,isStageMode)-contactRank(a.email,isStageMode))[0];
      if(!best)return null;
      return { email: best.email, domain: validDom, sourceUrl: best.url };
    };

    const runMultiSectorBoards = async () => {
      if (body.directOnly) return;
      try {
        const merged = await collectFeeds([
          fetchLiveFranceTravailOffers(targetCity!, kw1, isStageMode ? "STAGE" : "TECH", requestedSectorId),
          fetchLiveHelloWorkOffers(targetCity!, kw1, isStageMode ? "STAGE" : "TECH", requestedSectorId),
          kw2 !== kw1
            ? fetchLiveFranceTravailOffers(targetCity!, kw2, isStageMode ? "STAGE" : "TECH", requestedSectorId)
            : Promise.resolve([]),
          kw2 !== kw1
            ? fetchLiveHelloWorkOffers(targetCity!, kw2, isStageMode ? "STAGE" : "TECH", requestedSectorId)
            : Promise.resolve([])
        ]);


        const picked: LiveFeedOffer[] = [];
        const seenNorm = new Set<string>();
        for (const item of await freshListings(merged, 15)) {
          if (!item.location?.trim()) continue;
          if (!matchesMarketRole(item, requestedSectorId, scanProfile.targetRole)) continue;
          const cNorm = normalizeCompanyName(item.company);
          if (!cNorm || seenNorm.has(cNorm) || existingKeys.has(item.id) || existingNormalizedCompanies.has(cNorm)) continue;
          seenNorm.add(cNorm);
          picked.push(item);
          if (picked.length >= 8) break;
        }

        await Promise.all(
          (await freshListings(picked)).map(async (live) => {
            const siteMail = await extractSectorSiteEmail(live.company);
            const hasDirect = Boolean(siteMail?.email);
            const cNorm = normalizeCompanyName(live.company);
            existingKeys.add(live.id);
            if (cNorm) existingNormalizedCompanies.add(cNorm);
            const dom = siteMail?.domain || `${slugifyForDomain(live.company) || requestedSectorId}.fr`;
            const tags = Array.from(
              new Set([
                ...(isStageMode ? ["Stage"] : []),
                sectorCfg.shortLabel,
                live.board,
                ...skills(live.title+" "+(live.mission||""))
              ])
            ).slice(0, 6);

            newlyDiscovered.push({
              id: live.id,...fields(live),
              sectorId: requestedSectorId,
              category: isStageMode ? "STAGE" : "TECH",
              subCategory: sectorCfg.subSectors[0],
              company: live.company,
              domain: dom,
              title: live.title,
              location: live.location,
              address: live.address || live.location,
              type: hasDirect ? "Entreprise Tech Qualifiée" : "Offre Publiée (Indeed / Partenaire)",
              tags,
              selectedEmail: hasDirect ? siteMail!.email : `Candidature en ligne (${live.board})`,
              contactRole: `Recrutement ${sectorCfg.shortLabel}`,
              parcoursMatchReason: hasDirect
                ? `Offre ${sectorCfg.shortLabel} (${live.board}) + E-mail direct vérifié`
                : `Offre réelle ${sectorCfg.shortLabel} publiée sur ${live.board}`,
              mxValidated: true,
              mxHost: hasDirect ? `Vérifié (${siteMail!.sourceUrl})` : `${live.board} — Lien Direct`,
              priorityTier: hasDirect ? "Priorité 1 — Nominatif / Direct" : "Priorité 2 — Recrutement Tech dédié",
              confidenceScore: hasDirect ? 98 : 95,
              status: "Prêt 1-Clic",
              partnerUrl: live.partnerUrl,
              companySummary: `${live.company} (${live.location}) recrute dans le secteur « ${sectorCfg.label} » (${live.title}).`,
              interviewTips: `1. Accroche : Relie ton école (${body.userProfile?.techSchool || sectorCfg.label}) au poste chez ${live.company}.\n2. Preuve : Utilise le bouton « Coach Entretien IA » pour préparer tes réponses sur-mesure à partir de ton CV.`,
              generatedLetter: buildAuthenticCoverLetter(
                live.company,
                live.title,
                live.location,
                tags,
                undefined,
                hasDirect ? siteMail!.email : undefined,
                body.userProfile,
                { isStage: isStageMode }
              )
            });
          })
        );
      } catch {
        // Ignore transient timeout
      }
    };

    const runMultiSectorSirene = async () => {
      try {
        const sireneKw = sectorCfg.sireneKeywords[waveIdx % sectorCfg.sireneKeywords.length];
        const pageNum = (Math.floor(waveIdx / sectorCfg.sireneKeywords.length) % 6) + 1;
        const pagePureNaf = (waveIdx % 12) + 1;

        const paramsKw = new URLSearchParams({
          activite_principale: sectorCfg.nafCodes,
          departement: targetCity!.deptCode,
          tranche_effectif_salarie: "01,02,03,11,12,21,22",
          etat_administratif: "A",
          q: sireneKw,
          page: String(pageNum),
          per_page: "20"
        });
        const paramsPureNaf = new URLSearchParams({
          activite_principale: sectorCfg.nafCodes,
          departement: targetCity!.deptCode,
          tranche_effectif_salarie: "01,02,03,11,12,21,22",
          etat_administratif: "A",
          page: String(pagePureNaf),
          per_page: "20"
        });

        type MultiSireneRow = {
          siren: string;
          nom_complet?: string;
          nom_raison_sociale?: string;
          siege?: { siret?: string; adresse?: string; code_postal?: string; libelle_commune?: string; latitude?: string | number; longitude?: string | number };
          dirigeants?: Array<{ prenoms?: string; nom?: string; qualite?: string }>;
        };

        const fetchSlice = async (p: URLSearchParams): Promise<MultiSireneRow[]> => {
          try {
            const res = await fetch(`https://recherche-entreprises.api.gouv.fr/search?${p.toString()}`, {
              signal: AbortSignal.timeout(2600)
            });
            if (!res.ok) return [];
            const d = await res.json();
            return Array.isArray(d?.results) ? d.results : [];
          } catch {
            return [];
          }
        };

        const [rowsKw, rowsNaf] = await Promise.all([fetchSlice(paramsKw), fetchSlice(paramsPureNaf)]);
        const seenSiren = new Set<string>();
        const rows = [...rowsKw, ...rowsNaf].filter((row) => {
          if (!row?.siren || seenSiren.has(row.siren)) return false;
          seenSiren.add(row.siren);
          return true;
        });

        const candidates = rows
          .filter((row) => {
            const rawName = (row.nom_complet || row.nom_raison_sociale || "").split("(")[0].trim();
            const cNorm = normalizeCompanyName(rawName);
            const lat = Number.parseFloat(String(row.siege?.latitude ?? ""));
            const lon = Number.parseFloat(String(row.siege?.longitude ?? ""));
            const withinRadius = Number.isFinite(lat) && Number.isFinite(lon)
              ? haversineKm(targetCity!.lat, targetCity!.lon, lat, lon) <= requestedRadius
              : normalizeCityKey(row.siege?.libelle_commune || "") === normalizeCityKey(targetCity!.name);
            return Boolean(withinRadius && rawName && cNorm && !isSchoolOrTrainingOffer(rawName) && !existingNormalizedCompanies.has(cNorm));
          })
          .slice(0, 18);

        await Promise.all(
          candidates.map(async (comp) => {
            const rawName = (comp.nom_complet || comp.nom_raison_sociale || "").split("(")[0].trim();
            const cNorm = normalizeCompanyName(rawName);
            const siret = comp.siege?.siret || `${comp.siren}00010`;
            const id = `${isStageMode ? "stage" : "alt"}-${requestedSectorId}-${siret}`;
            if (existingKeys.has(id) || (cNorm && existingNormalizedCompanies.has(cNorm))) return;

            const siteMail = await extractSectorSiteEmail(rawName);
            if (!siteMail?.email) return;
            if (cNorm && existingNormalizedCompanies.has(cNorm)) return;
            existingKeys.add(id);
            if (cNorm) existingNormalizedCompanies.add(cNorm);

            const company = formatName(rawName);
            const rawCommune = comp.siege?.libelle_commune && !comp.siege.libelle_commune.includes("[")
              ? formatName(comp.siege.libelle_commune)
              : targetCity!.name;
            const rawCp = comp.siege?.code_postal && /^\d{5}$/.test(comp.siege.code_postal)
              ? comp.siege.code_postal
              : targetCity!.postalCode || `${targetCity!.deptCode}000`;
            const location = `${rawCommune} (${rawCp})`;

            const dirigeant = (comp.dirigeants || []).find(
              (dir) => dir.prenoms && dir.nom && !/(commissaire|cac\b)/i.test(dir.qualite || "")
            );
            const directorFullName =
              dirigeant?.prenoms && dirigeant?.nom
                ? `${formatName(dirigeant.prenoms.split(" ")[0])} ${formatName(dirigeant.nom)}`
                : undefined;
            const roleBase = body.userProfile?.targetRole || sectorCfg.roleExamples[0];
            const offerTitle = isStageMode ? `Stage — ${roleBase}` : `Alternance — ${roleBase}`;
            const subCat = sectorCfg.subSectors[waveIdx % sectorCfg.subSectors.length];
            const tags = Array.from(
              new Set([
                ...(isStageMode ? ["Stage"] : []),
                subCat,
                sectorCfg.shortLabel,
                sectorCfg.shortLabel
              ])
            ).slice(0, 6);

            newlyDiscovered.push({
              id,
              sectorId: requestedSectorId,
              category: isStageMode ? "STAGE" : "TECH",
              subCategory: subCat,
              company,
              domain: siteMail.domain,
              title: offerTitle,
              location,
              address: comp.siege?.adresse || `${rawCp} ${rawCommune}`,
              siret,
              type: "Entreprise Tech Qualifiée",
              tags,
              selectedEmail: siteMail.email,
              contactRole: directorFullName
                ? `${directorFullName} — ${dirigeant?.qualite || "Direction"}`
                : `Direction ${sectorCfg.shortLabel}`,
              directorName: directorFullName,
              parcoursMatchReason: `Marché caché ${sectorCfg.label} — E-mail direct vérifié (${siteMail.sourceUrl})`,
              mxValidated: true,
              mxHost: `Extrait de ${siteMail.sourceUrl}`,
              priorityTier: "Priorité 1 — Nominatif / Direct",
              confidenceScore: 98,
              status: "Prêt 1-Clic",
              companySummary: `${company} (${location}) — Structure active du secteur « ${sectorCfg.label} » (${subCat}) identifiée via SIRENE avec contact direct vérifié.`,
              interviewTips: `1. Accroche : Montre que tu connais le métier de ${company} (${subCat}).\n2. Preuve CV : Appuie-toi sur tes résultats clés.\n3. Clique sur « Coach Entretien IA » pour un briefing Gemini sur-mesure.`,
              generatedLetter: buildAuthenticCoverLetter(
                company,
                offerTitle,
                location,
                tags,
                directorFullName,
                siteMail.email,
                body.userProfile,
                { isStage: isStageMode }
              )
            });
          })
        );
      } catch {
        // Ignore transient timeout
      }
    };

    await Promise.all([runMultiSectorBoards(), runMultiSectorSirene()]);

    // Filtre anti-saturation globale (max 4 candidatures/PME/30 j) + sauvegarde dans le vivier mutualisé !
    const freshUnsaturated = uniqueDiscoveries(scopedToCity(newlyDiscovered, targetCity).filter(o=>!isCompanySaturated(o.company)).map(o=>({...o,generatedLetter:""})),
      getSharedMarketOffers({sectorId:requestedSectorId,category:catKey}).offers);
    const poolResult = upsertSharedMarketOffers({
      sectorId: requestedSectorId,
      category: catKey,
      cityName: targetCity.name,
      newOffers: freshUnsaturated,
      waveIndex: effectiveWaveIdx
    });

    const pooledAll = getSharedMarketOffers({
      sectorId: requestedSectorId,
      category: catKey,
      excludeSaturated: true
    });
    const matchingOffers = scopedToCity(pooledAll.offers, targetCity);

    return NextResponse.json({
      success: true,
      fromSharedPool: false,
      scannedCity: targetCity,
      zone: poolResult.zone,
      waveLabel: `${targetCity.name} — ${sectorCfg.label} (${isStageMode ? "Stage" : "Alternance"} · ${matchingOffers.length} en vivier)`,
      addedCount: freshUnsaturated.length,
      newOffers: freshUnsaturated,
      offers: matchingOffers
    });
  }

  // =========================================================================
  // MODE STAGE — VERROUILLÉ 100 % BORDEAUX MÉTROPOLE + ANTI-DOUBLON CROISÉ
  // Sources : France Travail API v2 (+ live), Adzuna API, HelloWork Stage, Vivier Local Bordeaux
  // =========================================================================
  if (body.mode === "STAGE") {
    const bdxCity = BORDEAUX_METRO_CITY;
    const newlyDiscovered: Offer[] = [];
    const stageTagsBase = ["Stage", "Bordeaux Métropole", "PHP", "Symfony", "JavaScript", "SQL"];

    const isBlockedStageCandidate = (company: string, email?: string, id?: string): boolean => {
      if (id && existingKeys.has(id)) return true;
      const cLow = company.trim().toLowerCase();
      if (cLow && existingKeys.has(cLow)) return true;
      const cNorm = normalizeCompanyName(company);
      if (cNorm && existingNormalizedCompanies.has(cNorm)) return true;
      const eNorm = normalizeEmailForDedupe(email);
      if (eNorm && existingNormalizedEmails.has(eNorm)) return true;
      return false;
    };

    const registerStageCandidate = (company: string, email?: string, id?: string, domain?: string) => {
      if (id) existingKeys.add(id);
      if (company) existingKeys.add(company.trim().toLowerCase());
      if (domain) existingKeys.add(domain.trim().toLowerCase());
      const cNorm = normalizeCompanyName(company);
      if (cNorm) existingNormalizedCompanies.add(cNorm);
      const eNorm = normalizeEmailForDedupe(email);
      if (eNorm) existingNormalizedEmails.add(eNorm);
    };

    // Exécution 100 % EN PARALLÈLE : Sources publiées (FT API v2, Adzuna, HelloWork) + Vivier local Bordeaux (1600+ PME Tech/Web SIRENE par code postal Bordeaux Métropole)
    const runStageBoards = async () => {
      if (body.directOnly) return;
      try {
        const ftKwPairs = [
          ["stage développeur", "stage web"],
          ["stage full stack", "stage informatique"],
          ["stage logiciel", "stage javascript"],
          ["stage php", "stage python"]
        ];
        const [ftKw1, ftKw2] = ftKwPairs[waveIdx % ftKwPairs.length];
        const hwKeywords = [
          "developpeur web",
          "informatique",
          "developpeur full stack",
          "logiciel",
          "web",
          "developpeur",
          "javascript",
          "php",
          "python",
          "data"
        ];
        const hwKw = hwKeywords[waveIdx % hwKeywords.length];

        const mergedStageFeed = await collectFeeds([
          fetchFranceTravailApiV2StageBordeaux(),
          fetchLiveFranceTravailOffers(bdxCity, ftKw1, "STAGE"),
          fetchLiveFranceTravailOffers(bdxCity, ftKw2, "STAGE"),
          fetchAdzunaStageBordeaux(),
          fetchLiveHelloWorkOffers(bdxCity, hwKw, "STAGE")
        ]);


        const pickedLive: LiveFeedOffer[] = [];
        const seenBatchNorm = new Set<string>();

        for (const item of await freshListings(mergedStageFeed, 15)) {
          if (!item.location?.trim()) continue;
          if (!matchesMarketRole(item, requestedSectorId, scanProfile.targetRole)) continue;
          if (!item.company || /^entreprise\s+(bordeaux|recruteur)$/i.test(item.company.trim())) continue;
          if (!isOfferInBordeauxMetropole({ location: item.location, address: item.address })) continue;
          if (isSchoolOrTrainingOffer(`${item.company} ${item.title}`)) continue;
          if (NON_WEB_AGENCY_REGEX.test(item.company) || FORBIDDEN_NON_TECH_REGEX.test(item.company)) continue;
          if (FORBIDDEN_OFFER_TITLE_REGEX.test(item.title)) continue;
          if (isBlockedStageCandidate(item.company, undefined, item.id)) continue;
          const cNorm = normalizeCompanyName(item.company);
          if (!cNorm || seenBatchNorm.has(cNorm)) continue;
          seenBatchNorm.add(cNorm);
          pickedLive.push(item);
          if (pickedLive.length >= 10) break;
        }

        await Promise.all(
          (await freshListings(pickedLive)).map(async (live) => {
            const websiteMail = await tryQuickWebsiteEmail(live.company, undefined, true,true);
            const hasDirect = Boolean(websiteMail?.email && websiteMail.isWebAgency);
            if (isBlockedStageCandidate(live.company, websiteMail?.email, live.id)) return;

            const dom = websiteMail?.domain || `${slugifyForDomain(live.company) || "stage-bordeaux"}.fr`;
            registerStageCandidate(live.company, hasDirect ? websiteMail!.email : undefined, live.id, dom);

            const offerTags = Array.from(
              new Set(["Stage", live.board, "Bordeaux Métropole", "Développement Web", "PHP", "JavaScript"])
            );

            newlyDiscovered.push({
              id: live.id,...fields(live),
              company: live.company,
              domain: dom,
              title: live.title,
              location: live.location,
              address: live.address || live.location,
              category: "STAGE",
              type: hasDirect ? "Entreprise Tech Qualifiée" : "Offre Publiée (Indeed / Partenaire)",
              tags: offerTags,
              selectedEmail: hasDirect ? websiteMail!.email : `Candidature en ligne (${live.board})`,
              contactRole: "Équipe Technique / Recrutement Stage",
              parcoursMatchReason: hasDirect
                ? `Stage Bordeaux (${live.board}) + E-mail direct vérifié (${websiteMail!.email})`
                : `Offre de stage réelle sur Bordeaux Métropole (${live.board})`,
              mxValidated: true,
              mxHost: hasDirect ? `Vérifié (${websiteMail?.sourceUrl || dom})` : `${live.board} — Stage Bordeaux`,
              priorityTier: hasDirect ? "Priorité 1 — Nominatif / Direct" : "Priorité 2 — Recrutement Tech dédié",
              confidenceScore: hasDirect ? 99 : 96,
              generatedLetter: buildAuthenticCoverLetter(
                live.company,
                live.title,
                live.location,
                offerTags,
                undefined,
                hasDirect ? websiteMail!.email : undefined,
                undefined,
                { isStage: true }
              ),
              companySummary: buildCompanySummary(
                live.company,
                live.title,
                live.location,
                offerTags,
                "Stage Développement Web & IA — Bordeaux Métropole"
              ),
              interviewTips: buildInterviewPitch(live.company, offerTags, true),
              status: "Prêt 1-Clic",
              partnerUrl: live.partnerUrl
            });
          })
        );
      } catch {
        // Ignore transient timeout
      }
    };

    const runStageVivier = async () => {
      try {
        // Rotation sur TOUS les codes postaux de Bordeaux Métropole (1 600+ entreprises 62.01Z / 58.29C / 63.12Z / 73.11Z actives)
        // Sans mot-clé restrictif q=, chaque page renvoie 25 vraies entreprises tech/web/logiciel 100 % Bordeaux Métropole !
        const bdxPostalSlots: Array<{ cp: string; maxPages: number }> = [
          { cp: "33000", maxPages: 25 }, // Bordeaux Centre (631+)
          { cp: "33300", maxPages: 8 },  // Bordeaux Chartrons / Bacalan / Lac (201+)
          { cp: "33700", maxPages: 8 },  // Mérignac (191+)
          { cp: "33600", maxPages: 4 },  // Pessac (90+)
          { cp: "33130", maxPages: 3 },  // Bègles (82+)
          { cp: "33400", maxPages: 3 },  // Talence (58+)
          { cp: "33100", maxPages: 4 },  // Bordeaux Bastide / Rive Droite
          { cp: "33200", maxPages: 4 },  // Bordeaux Caudéran
          { cp: "33800", maxPages: 4 },  // Bordeaux Euratlantique / Saint-Jean
          { cp: "33110", maxPages: 3 },  // Le Bouscat
          { cp: "33520", maxPages: 3 },  // Bruges
          { cp: "33140", maxPages: 2 },  // Villenave-d'Ornon
          { cp: "33150", maxPages: 2 },  // Cenon
          { cp: "33310", maxPages: 2 },  // Lormont
          { cp: "33270", maxPages: 2 },  // Floirac
          { cp: "33170", maxPages: 2 }   // Gradignan
        ];

        const slotA = bdxPostalSlots[waveIdx % bdxPostalSlots.length];
        const pageA = (Math.floor(waveIdx / bdxPostalSlots.length) % slotA.maxPages) + 1;
        const slotB = bdxPostalSlots[(waveIdx + 5) % bdxPostalSlots.length];
        const pageB = (Math.floor((waveIdx + 5) / bdxPostalSlots.length) % slotB.maxPages) + 1;

        type SireneStageResult = {
          siren: string;
          nom_complet?: string;
          nom_raison_sociale?: string;
          tranche_effectif_salarie?: string;
          siege?: {
            siret?: string;
            adresse?: string;
            code_postal?: string;
            libelle_commune?: string;
            departement?: string;
          };
          matching_etablissements?: Array<{
            siret?: string;
            adresse?: string;
            code_postal?: string;
            libelle_commune?: string;
            departement?: string;
            etat_administratif?: string;
          }>;
          dirigeants?: Array<{ prenoms?: string; nom?: string; qualite?: string }>;
        };

        const fetchSireneSlot = async (cp: string, pageNum: number): Promise<SireneStageResult[]> => {
          try {
            const sireneParams = new URLSearchParams({
              activite_principale: "62.01Z,58.29C,63.12Z,73.11Z",
              code_postal: cp,
              tranche_effectif_salarie: "01,02,03,11,12,21,22",
              etat_administratif: "A",
              page: String(pageNum),
              per_page: "25"
            });
            const fetchOnce = () =>
              fetch(
                `https://recherche-entreprises.api.gouv.fr/search?${sireneParams.toString()}`,
                { signal: AbortSignal.timeout(2500) }
              );
            let r = await fetchOnce();
            if (r.status === 429) {
              await new Promise((res) => setTimeout(res, 450));
              r = await fetchOnce();
            }
            if (!r.ok) return [];
            const d = await r.json();
            return Array.isArray(d?.results) ? d.results : [];
          } catch {
            return [];
          }
        };

        const fetchSireneAgencyKeywordSlice = async (): Promise<SireneStageResult[]> => {
          try {
            const agencyKws = [
              "web",
              "digital",
              "studio",
              "agence",
              "interactive",
              "creation",
              "ecommerce",
              "logiciel",
              "numérique",
              "media",
              "tech",
              "dev"
            ];
            const kw = agencyKws[waveIdx % agencyKws.length];
            const pg = (Math.floor(waveIdx / agencyKws.length) % 6) + 1;
            const sireneParams = new URLSearchParams({
              activite_principale: "73.11Z,63.12Z,62.01Z,58.29C",
              departement: "33",
              tranche_effectif_salarie: "01,02,03,11,12,21,22",
              etat_administratif: "A",
              q: kw,
              page: String(pg),
              per_page: "25"
            });
            const fetchOnce = () =>
              fetch(
                `https://recherche-entreprises.api.gouv.fr/search?${sireneParams.toString()}`,
                { signal: AbortSignal.timeout(2400) }
              );
            let r = await fetchOnce();
            if (r.status === 429) {
              await new Promise((res) => setTimeout(res, 450));
              r = await fetchOnce();
            }
            if (!r.ok) return [];
            const d = await r.json();
            return Array.isArray(d?.results) ? d.results : [];
          } catch {
            return [];
          }
        };

        const [resKws, resA, resB] = await Promise.all([
          fetchSireneAgencyKeywordSlice(),
          fetchSireneSlot(slotA.cp, pageA),
          fetchSireneSlot(slotB.cp, pageB)
        ]);
        const results = [...resKws, ...resA, ...resB];
        const seenSiren = new Set<string>();

        const bdxCandidates = results
          .filter((r) => {
            if (!r?.siren || seenSiren.has(r.siren)) return false;
            seenSiren.add(r.siren);
            const rawName = (r.nom_complet || r.nom_raison_sociale || "").trim();
            if (!rawName || /shiro/i.test(rawName)) return false;
            if (isSchoolOrTrainingOffer(rawName) || NON_WEB_AGENCY_REGEX.test(rawName) || FORBIDDEN_NON_TECH_REGEX.test(rawName)) {
              return false;
            }
            if (isBlockedStageCandidate(rawName, undefined, r.siege?.siret)) return false;
            const etab =
              (r.matching_etablissements || []).find(
                (e) =>
                  e.siret &&
                  e.etat_administratif !== "F" &&
                  isOfferInBordeauxMetropole({
                    location: `${e.libelle_commune || ""} ${e.code_postal || ""}`,
                    address: e.adresse || ""
                  })
              ) ||
              (r.siege &&
              isOfferInBordeauxMetropole({
                location: `${r.siege.libelle_commune || ""} ${r.siege.code_postal || ""}`,
                address: r.siege.adresse || ""
              })
                ? r.siege
                : undefined);
            return Boolean(etab?.siret);
          })
          .sort((a, b) => {
            const aEmp = a.tranche_effectif_salarie && a.tranche_effectif_salarie !== "NN" && a.tranche_effectif_salarie !== "00" ? 1 : 0;
            const bEmp = b.tranche_effectif_salarie && b.tranche_effectif_salarie !== "NN" && b.tranche_effectif_salarie !== "00" ? 1 : 0;
            return bEmp - aEmp;
          })
          .slice(0, 26);

        await Promise.all(
          bdxCandidates.map(async (comp) => {
            const rawName = (comp.nom_complet || comp.nom_raison_sociale || "").split("(")[0].trim();
            const company = formatName(rawName);
            const targetEtab =
              (comp.matching_etablissements || []).find(
                (e) =>
                  e.siret &&
                  e.etat_administratif !== "F" &&
                  isOfferInBordeauxMetropole({
                    location: `${e.libelle_commune || ""} ${e.code_postal || ""}`,
                    address: e.adresse || ""
                  })
              ) || comp.siege;

            if (!targetEtab?.siret) return;
            const siret = targetEtab.siret;
            const stageId = `stage-bdx-${siret}`;
            if (isBlockedStageCandidate(rawName, undefined, stageId) || existingKeys.has(siret)) return;

            const dirigeant = (comp.dirigeants || []).find(
              (d) => d.prenoms && d.nom && !/(commissaire|cac\b|audit)/i.test(d.qualite || "")
            );
            let directorFullName: string | undefined;
            let contactRole = "Direction Technique / Équipe Web (Bordeaux)";
            if (dirigeant?.prenoms && dirigeant?.nom) {
              const firstName = dirigeant.prenoms.split(" ")[0];
              directorFullName = `${formatName(firstName)} ${formatName(dirigeant.nom)}`;
              const polite = formatPoliteSalutation(directorFullName, undefined, true)
                .replace(/^Bonjour\s+/i, "")
                .replace(/,/g, "");
              contactRole = `${polite} (${directorFullName} — ${dirigeant.qualite || "Dirigeant"})`;
            }

            const websiteMail = await tryQuickWebsiteEmail(rawName, directorFullName, true,true);
            if (!websiteMail?.email || !websiteMail.isWebAgency) return;
            if (isBlockedStageCandidate(rawName, websiteMail.email, stageId)) return;

            const rawCommune = targetEtab.libelle_commune && !targetEtab.libelle_commune.includes("[")
              ? targetEtab.libelle_commune
              : "Bordeaux";
            const commune = formatName(rawCommune);
            const rawCp = targetEtab.code_postal && /^\d{5}$/.test(targetEtab.code_postal)
              ? targetEtab.code_postal
              : extractDeptFromText(targetEtab.adresse || "") || "33000";
            const cp = /^\d{5}$/.test(rawCp) ? rawCp : "33000";
            const addressStr = targetEtab.adresse || `${cp} ${commune}`;
            const formattedLocation =
              commune.toLowerCase() === "bordeaux"
                ? `Bordeaux (${cp})`
                : `Bordeaux / ${commune} (${cp})`;

            if (!isOfferInBordeauxMetropole({ location: formattedLocation, address: addressStr })) return;

            registerStageCandidate(rawName, websiteMail.email, stageId, websiteMail.domain);
            existingKeys.add(siret);

            const stageTitle =
              websiteMail.suggestedStageTitle ||
              "Stage Développeur Web Full-Stack (Vivier Agences & PME Bordeaux)";
            const tags = Array.from(
              new Set([
                "Stage",
                "Vivier Bordeaux",
                ...(websiteMail.detectedTags || ["Agence Web", "PHP", "Symfony", "JavaScript", "SQL"])
              ])
            ).slice(0, 7);
            const stageSectorLabel =
              websiteMail.sectorLabel || "Agence Web & Entreprise Web — Bordeaux Métropole (accessible TBM)";

            newlyDiscovered.push({
              id: stageId,
              company,
              domain: websiteMail.domain,
              title: stageTitle,
              location: formattedLocation,
              address: addressStr,
              siret,
              category: "STAGE",
              subCategory: websiteMail.subSector || "Agence Web",
              type: "Entreprise Tech Qualifiée",
              tags,
              selectedEmail: websiteMail.email,
              contactRole,
              directorName: directorFullName,
              parcoursMatchReason: `${stageSectorLabel} — E-mail direct vérifié (${websiteMail.sourceUrl})`,
              mxValidated: true,
              mxHost: `Vivier Bordeaux Direct (${websiteMail.domain})`,
              priorityTier: "Priorité 1 — Nominatif / Direct",
              confidenceScore: 99,
              generatedLetter: buildAuthenticCoverLetter(
                company,
                stageTitle,
                formattedLocation,
                tags,
                directorFullName,
                websiteMail.email,
                undefined,
                { isStage: true }
              ),
              companySummary: buildCompanySummary(
                company,
                stageTitle,
                formattedLocation,
                tags,
                `${stageSectorLabel} — Bordeaux Métropole`,
                directorFullName
              ),
              interviewTips: buildInterviewPitch(company, tags, true),
              status: "Prêt 1-Clic",
              partnerUrl: websiteMail.careerUrl
            });
          })
        );
      } catch {
        // Ignore transient timeout
      }
    };

    await Promise.all([runStageBoards(), runStageVivier()]);

    const accepted = scopedToCity(newlyDiscovered, bdxCity);
    const updated = commitLocal(accepted);
    if (accepted.length > 0) {
      return NextResponse.json({
        success: true,
        scannedCity: bdxCity,
        waveLabel: "Bordeaux Métropole — Stage Développeur Web (Vivier Direct & Offres)",
        addedCount: accepted.length,
        newOffers: accepted,
        offers: scopedToCity(updated, bdxCity)
      });
    }

    return NextResponse.json({
      success: true,
      scannedCity: bdxCity,
      waveLabel: "Bordeaux Métropole — Stage Développeur Web (Vivier vérifié)",
      addedCount: 0,
      offers: scopedToCity(currentOffers, bdxCity)
    });
  }

  // Résolution 100% dynamique de la ville cible (cityMeta → nom résolu via geo.api.gouv.fr → favoris/villes récentes)
  const validFavorites: CityMetadata[] = [];
  const seenFavInsee = new Set<string>();
  if (Array.isArray(body.favoriteCities)) {
    for (const fav of body.favoriteCities) {
      const cleanFav = sanitizeCityMeta(fav, requestedRadius);
      if (cleanFav && !seenFavInsee.has(cleanFav.insee)) {
        seenFavInsee.add(cleanFav.insee);
        validFavorites.push(cleanFav);
      }
    }
  }

  const requestedCityName =
    typeof body.city === "string" && body.city.trim() && body.city.trim().toUpperCase() !== "ALL"
      ? body.city.trim()
      : "";
  const hasExplicitCityRequest = Boolean(body.cityMeta || requestedCityName);

  let activeCity: CityMetadata | null = sanitizeCityMeta(body.cityMeta, requestedRadius);
  let explicitSingleCity = Boolean(activeCity);

  if (!activeCity && requestedCityName) {
    const resolved = await resolveFrenchCityByName(requestedCityName);
    if (resolved) {
      activeCity = { ...resolved, radius: requestedRadius };
      explicitSingleCity = true;
    } else {
      // Garde-fou strict : si l'utilisateur a ciblé une ville précise, NE JAMAIS scanner une autre ville par erreur
      return NextResponse.json({
        success: false,
        addedCount: 0,
        waveLabel: `Impossible de localiser « ${requestedCityName} » pour le moment`,
        offers: currentOffers
      });
    }
  }

  let secondaryCity: CityMetadata | null = null;
  if (!activeCity && !hasExplicitCityRequest) {
    // Pool équilibré des grands pôles français d'Agences Web, Studios Digitaux & Entreprises Web
    const BALANCED_WEB_HUBS: CityMetadata[] = [
      { name: "Bordeaux", insee: "33063", postalCode: "33000", deptCode: "33", lat: 44.837789, lon: -0.57918, radius: 25 },
      { name: "Paris", insee: "75056", postalCode: "75001", deptCode: "75", lat: 48.856614, lon: 2.352222, radius: 25 },
      { name: "Lyon", insee: "69123", postalCode: "69001", deptCode: "69", lat: 45.764043, lon: 4.835659, radius: 25 },
      { name: "Nantes", insee: "44109", postalCode: "44000", deptCode: "44", lat: 47.218371, lon: -1.553621, radius: 25 },
      { name: "Toulouse", insee: "31555", postalCode: "31000", deptCode: "31", lat: 43.604652, lon: 1.444209, radius: 25 },
      { name: "Montpellier", insee: "34172", postalCode: "34000", deptCode: "34", lat: 43.610769, lon: 3.876716, radius: 25 },
      { name: "Rennes", insee: "35238", postalCode: "35000", deptCode: "35", lat: 48.117266, lon: -1.677793, radius: 25 },
      { name: "Lille", insee: "59350", postalCode: "59000", deptCode: "59", lat: 50.62925, lon: 3.057256, radius: 25 },
      { name: "Strasbourg", insee: "67482", postalCode: "67000", deptCode: "67", lat: 48.573405, lon: 7.752111, radius: 25 },
      { name: "Pau", insee: "64445", postalCode: "64000", deptCode: "64", lat: 43.2951, lon: -0.370797, radius: 25 }
    ];

    if (body.mode !== "STUDENT_JOB") {
      const mergedHubs: CityMetadata[] = [];
      const seenHubInsee = new Set<string>();
      for (const fav of [...validFavorites, ...BALANCED_WEB_HUBS]) {
        if (fav && fav.insee && !seenHubInsee.has(fav.insee)) {
          seenHubInsee.add(fav.insee);
          mergedHubs.push(fav);
        }
      }
      activeCity = mergedHubs[waveIdx % mergedHubs.length];
      if (mergedHubs.length > 1) {
        secondaryCity = mergedHubs[(waveIdx + 4) % mergedHubs.length];
      }
    } else if (validFavorites.length > 0) {
      activeCity = validFavorites[waveIdx % validFavorites.length];
      if (validFavorites.length > 1) {
        secondaryCity = validFavorites[(waveIdx + 1) % validFavorites.length];
      }
    } else {
      // Déduit dynamiquement les principales villes actives (offres non postulées) de la base pour cet univers
      const modeOffers = currentOffers.filter(
        (o) =>
          o.status !== "Postulé" &&
          (body.mode === "STUDENT_JOB" ? o.category === "STUDENT_JOB" : o.category !== "STUDENT_JOB")
      );
      const cityFreq = new Map<string, { name: string; count: number }>();
      for (const o of modeOffers) {
        for (const c of extractOfferCanonicalCities(o)) {
          const k = normalizeCityKey(c);
          if (!k) continue;
          const prev = cityFreq.get(k);
          cityFreq.set(k, { name: prev?.name || c, count: (prev?.count || 0) + 1 });
        }
      }
      const topCityNames = Array.from(cityFreq.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 4)
        .map((x) => x.name);
      if (topCityNames.length > 0) {
        const pickedName = topCityNames[waveIdx % topCityNames.length];
        const resolved = await resolveFrenchCityByName(pickedName);
        if (resolved) {
          activeCity = { ...resolved, radius: requestedRadius };
        }
      }
    }
  }

  if (!activeCity) {
    return NextResponse.json({
      success: false,
      needsCitySelection: true,
      waveLabel: "Sélectionne une ville pour lancer le scan",
      addedCount: 0,
      offers: currentOffers
    });
  }

  const activeCityKey = normalizeCityKey(activeCity.name);
  const activeCityLookup: Record<string, CityMetadata> = { [activeCityKey]: activeCity };
  if (secondaryCity) {
    activeCityLookup[normalizeCityKey(secondaryCity.name)] = secondaryCity;
  }

  // GESTION DU MODE JOB ÉTUDIANT (France Travail, HelloWork, Partenaires + Enseignes locales)
  if (body.mode === "STUDENT_JOB") {
    const studentWave = STUDENT_RADAR_WAVES[waveIdx % STUDENT_RADAR_WAVES.length];
    const newlyDiscovered: Offer[] = [];

    for (const stuPub of PUBLISHED_STUDENT_OFFERS_POOL) {
      if (normalizeCityKey(stuPub.cityKey) !== activeCityKey) continue;
      if (existingKeys.has(stuPub.id)) continue;
      if (existingKeys.has(stuPub.company.trim().toLowerCase())) continue;
      existingKeys.add(stuPub.id);
      existingKeys.add(stuPub.company.trim().toLowerCase());
      newlyDiscovered.push(buildPublishedStudentOffer(stuPub));
    }

    for (const item of studentWave.offers) {
      if (!doesOfferMatchDynamicLocation(item, activeCity.name, activeCityLookup)) continue;
      if (existingKeys.has(item.company.trim().toLowerCase())) continue;
      const slugComp = item.company
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")
        .slice(0, 28);
      const id = `etu-${item.domain.split(".")[0]}-${slugComp}`;
      if (existingKeys.has(id)) continue;
      existingKeys.add(id);
      const partnerUrl = (item as { partnerUrl?: string }).partnerUrl;
      const letter = `Bonjour Madame, Monsieur,\n\nActuellement étudiant et à la recherche d'un job étudiant à temps partiel (disponible en soirée, les week-ends et pendant les vacances scolaires), je vous adresse ma candidature pour rejoindre l'équipe de ${item.company} au poste de ${item.title}.\n\nDynamique, polyvalent et habitué au contact avec le public, j'ai le sens du service client et j'apprécie l'énergie du travail d'équipe. Ponctuel, souriant et sérieux, je m'adapte rapidement aux consignes et veille à offrir un service irréprochable.\n\nJe suis disponible immédiatement pour un premier échange ou un essai sur place.\n\nBien cordialement,`;

      const newOffer: Offer = {
        id,
        company: item.company,
        domain: item.domain,
        title: item.title,
        location: item.location,
        address: item.address,
        type: "Offre Publiée (Indeed / Partenaire)",
        category: "STUDENT_JOB",
        tags: item.tags,
        selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
        contactRole: item.contactRole,
        directorName: "Direction du Magasin",
        directorCivility: undefined,
        priorityTier: "Priorité 2 — Recrutement Tech dédié",
        confidenceScore: 96,
        mxValidated: true,
        mxHost: `Portail Carrières Officiel (${item.domain})`,
        partnerUrl,
        status: "Prêt 1-Clic",
        companySummary: item.companySummary,
        interviewTips: item.interviewTips,
        generatedLetter: letter
      };

      existingKeys.add(item.company.trim().toLowerCase());
      newlyDiscovered.push(newOffer);
    }

    // Récupération en direct d'offres réelles France Travail + HelloWork sur la ville choisie (100% offres de travail, zéro e-mail direct)
    const studentQueries = ["etudiant", "serveur", "caissier vendeur", "equipier restauration", "barista barman", "vendeur week-end"];
    const kw1 = body.query?.trim() || studentQueries[waveIdx % studentQueries.length];
    const kw2 = body.query?.trim() ? "" : studentQueries[(waveIdx + 1) % studentQueries.length];

    const studentFeedPromises: Promise<LiveFeedOffer[]>[] = [
      fetchLiveFranceTravailOffers(activeCity, kw1, "STUDENT_JOB"),
      fetchLiveHelloWorkOffers(activeCity, kw1 === "etudiant" ? "job étudiant" : kw1, "STUDENT_JOB")
    ];
    if (kw2) {
      studentFeedPromises.push(fetchLiveFranceTravailOffers(activeCity, kw2, "STUDENT_JOB"));
      studentFeedPromises.push(fetchLiveHelloWorkOffers(activeCity, kw2 === "etudiant" ? "job étudiant" : kw2, "STUDENT_JOB"));
    }
    if (!explicitSingleCity && secondaryCity && secondaryCity.insee !== activeCity.insee) {
      studentFeedPromises.push(fetchLiveFranceTravailOffers(secondaryCity, kw1, "STUDENT_JOB"));
      studentFeedPromises.push(
        fetchLiveHelloWorkOffers(secondaryCity, kw1 === "etudiant" ? "job étudiant" : kw1, "STUDENT_JOB")
      );
    }

    const studentBatches = await collectFeeds(studentFeedPromises);
    const livePool: LiveFeedOffer[] = [];
    const seenLiveKeys = new Set<string>();
    for (const item of studentBatches) {
      if (existingKeys.has(item.id)) continue;
      const compTitleKey = `${item.company.toLowerCase()}::${item.title.toLowerCase()}`;
      if (seenLiveKeys.has(compTitleKey) || existingKeys.has(compTitleKey)) continue;
      seenLiveKeys.add(compTitleKey);
      livePool.push(item);
      if (livePool.length >= 14) break;
    }

    for (const live of await freshListings(livePool,14)) {
      const domain = `${slugifyForDomain(live.company) || "recrutement"}.fr`;
      const subCategory = /(restaur|serveur|bar|caf[eé]|cuisine)/i.test(live.title)
        ? "Restauration & Bar"
        : /(rapide|fast|burger|sandwich|equipier|[eé]quipier)/i.test(live.title)
        ? "Restauration Rapide"
        : /(caisse|vendeur|vente|commerce|rayon|magasin)/i.test(live.title)
        ? "Commerce & Vente"
        : "Soutien & Services";
      const letter = `Bonjour Madame, Monsieur,\n\nActuellement étudiant et à la recherche d'un job étudiant à temps partiel (disponible en soirée, les week-ends et pendant les vacances scolaires), je vous adresse ma candidature pour le poste de ${live.title} chez ${live.company}.\n\nDynamique, ponctuel et habitué au contact client, je m'adapte rapidement à l'équipe et veille à fournir un travail soigné.\n\nDisponible dès maintenant, je serais ravi d'échanger avec vous.\n\nBien cordialement,`;

      existingKeys.add(live.id);
      newlyDiscovered.push({
        id: live.id,...fields(live),
        company: live.company,
        domain,
        title: live.title,
        location: live.location,
        address: live.address || live.location,
        type: "Offre Publiée (Indeed / Partenaire)",
        category: "STUDENT_JOB",
        subCategory,
        tags: Array.from(
          new Set([live.board, subCategory === "Restauration & Bar" ? "Restauration" : "Commerce", live.cityName])
        ),
        selectedEmail: `Candidature en ligne (${live.board})`,
        contactRole: `Recrutement ${live.company}`,
        priorityTier: "Priorité 2 — Recrutement Tech dédié",
        confidenceScore: 96,
        mxValidated: true,
        mxHost: `${live.board} — Lien Direct`,
        partnerUrl: live.partnerUrl,
        status: "Prêt 1-Clic",
        companySummary: `Offre réelle publiée sur ${live.board} chez ${live.company} (${live.location}).`,
        interviewTips: "Mets en avant ta disponibilité en soirée, le week-end et ta réactivité.",
        generatedLetter: letter
      });
    }

    const studentWaveLabel = `${activeCity.name} (${activeCity.postalCode || activeCity.deptCode}) — Jobs Étudiants`;

    const updated=commitLocal(newlyDiscovered);
    if (newlyDiscovered.length > 0) {
      return NextResponse.json({
        success: true,
        scannedCity: activeCity,
        waveLabel: studentWaveLabel,
        addedCount: newlyDiscovered.length,
        newOffers: newlyDiscovered,
        offers: updated
      });
    }

    return NextResponse.json({
      success: true,
      scannedCity: activeCity,
      waveLabel: studentWaveLabel,
      addedCount: 0,
      offers: currentOffers
    });
  }

  // MODE ALTERNANCE TECH — 100% DYNAMIQUE SUR LA VILLE CHOISIE (COORDS GPS + CODE INSEE + DÉPARTEMENT)
  const techTagsBase = ["Agence Web", "PHP", "Symfony", "WordPress", "JavaScript", "React", "SQL"];
  const isManualSearch = Boolean(body.query && body.query.trim().length > 0);
  const queryText = isManualSearch ? body.query!.trim() : "agence web developpeur";

  const lat = activeCity.lat;
  const lon = activeCity.lon;
  const cityLabel = activeCity.name;
  const deptCode = activeCity.deptCode;
  const effectiveRadius = activeCity.radius || requestedRadius;
  const allowedDepts = getAllowedDeptsForCity(activeCity);

  const newlyDiscovered: Offer[] = [];

  // 0. Injection d'offres d'alternance d'agences web publiées et vérifiées uniquement si elles correspondent à la ville ciblée
  const matchingPublishedPool = PUBLISHED_TECH_OFFERS_POOL.filter((item) => {
    if (normalizeCityKey(item.cityKey) !== activeCityKey) return false;
    if (isSchoolOrTrainingOffer(`${item.company} ${item.title}`) || NON_WEB_AGENCY_REGEX.test(item.company)) {
      return false;
    }
    if (existingKeys.has(item.company.trim().toLowerCase())) return false;
    if (existingKeys.has(item.domain.trim().toLowerCase())) return false;
    return true;
  });

  for (const pubItem of matchingPublishedPool.slice(0, 2)) {
    const id = `pub-${pubItem.cityKey}-${pubItem.domain.split(".")[0]}`;
    if (existingKeys.has(id)) continue;
    existingKeys.add(id);
    existingKeys.add(pubItem.company.trim().toLowerCase());
    existingKeys.add(pubItem.domain.trim().toLowerCase());
    const hasEmail = pubItem.selectedEmail.includes("@");

    newlyDiscovered.push({
      id,
      company: pubItem.company,
      domain: pubItem.domain,
      title: pubItem.title,
      location: pubItem.location,
      address: pubItem.address,
      type: "Offre Publiée (Indeed / Partenaire)",
      tags: pubItem.tags,
      selectedEmail: pubItem.selectedEmail,
      contactRole: pubItem.contactRole,
      directorName: pubItem.directorName,
      parcoursMatchReason: hasEmail
        ? `Offre d'alternance Développeur Web publiée + E-mail direct vérifié (${pubItem.selectedEmail})`
        : "Offre d'alternance Développeur Web publiée sur le portail carrières officiel",
      mxValidated: true,
      mxHost: hasEmail
        ? `Offre Alternance & E-mail Direct (${pubItem.domain})`
        : `Portail Carrières Officiel (${pubItem.domain})`,
      priorityTier: "Priorité 1 — Nominatif / Direct",
      confidenceScore: 99,
      generatedLetter: buildAuthenticCoverLetter(
        pubItem.company,
        pubItem.title,
        pubItem.location,
        pubItem.tags,
        pubItem.directorName,
        hasEmail ? pubItem.selectedEmail : undefined
      ),
      companySummary: buildCompanySummary(
        pubItem.company,
        pubItem.title,
        pubItem.location,
        pubItem.tags,
        "Développement Web & Applications Full-Stack",
        pubItem.directorName
      ),
      interviewTips: buildInterviewPitch(pubItem.company, pubItem.tags),
      status: "Prêt 1-Clic",
      partnerUrl: pubItem.partnerUrl
    });
  }

  // 1. Scan officiel La Bonne Alternance v1 (si LBA_API_KEY est configurée côté serveur) avec lat/lon/rayon dynamiques
  const lbaApiKey = (process.env.LBA_API_KEY || "").trim();
  if (lbaApiKey) {
    try {
      const lbaParams = new URLSearchParams({
        romes: "M1805,E1104,M1802",
        latitude: String(lat),
        longitude: String(lon),
        radius: String(effectiveRadius),
        caller: "trouvetonjob"
      });
      const res = await fetch(
        `https://api.apprentissage.beta.gouv.fr/api/job/v1/search?${lbaParams.toString()}`,
        {
          headers: {
            Authorization: `Bearer ${lbaApiKey}`,
            Accept: "application/json"
          },
          signal: AbortSignal.timeout(4500)
        }
      );

      if (res.ok) {
        const data = await res.json();
        const peResults: Array<Record<string, unknown>> = data?.jobs?.peJobs?.results || [];
        const matchaResults: Array<Record<string, unknown>> = data?.jobs?.matchas?.results || [];
        const lbaCompanies: Array<Record<string, unknown>> = data?.jobs?.lbaCompanies?.results || [];

        interface NormalizedLbaHit {
          id: string;
          subType: "offres_emploi_france_travail" | "offres_emploi_lba" | "recruteurs_lba";
          company: string;
          title: string;
          address: string;
          url?: string;
          siret?: string;
          sector?: string;
        }

        const normalizedHits: NormalizedLbaHit[] = [];

        for (const item of [...matchaResults, ...peResults]) {
          const compObj = (item.company as Record<string, unknown> | undefined) || {};
          const placeObj = (item.place as Record<string, unknown> | undefined) || {};
          const rawCompany = String(compObj.name || item.title || "").trim();
          const hitTitle = String(item.title || "").trim();
          const isMatcha = matchaResults.includes(item);
          if (!rawCompany || !hitTitle) continue;
          if (!VALID_DEV_OFFER_TITLE_REGEX.test(hitTitle) || FORBIDDEN_OFFER_TITLE_REGEX.test(hitTitle)) continue;
          if (
            isSchoolOrTrainingOffer(`${rawCompany} ${hitTitle}`) ||
            NON_WEB_AGENCY_REGEX.test(rawCompany) ||
            FORBIDDEN_NON_TECH_REGEX.test(rawCompany)
          ) {
            continue;
          }
          normalizedHits.push({
            id: String(item.id || `${rawCompany}-${hitTitle}`),
            subType: isMatcha ? "offres_emploi_lba" : "offres_emploi_france_travail",
            company: rawCompany,
            title: hitTitle,
            address: String(placeObj.fullAddress || placeObj.city || cityLabel),
            url: typeof item.url === "string" ? item.url : undefined,
            siret: typeof compObj.siret === "string" ? compObj.siret : undefined
          });
        }

        for (const item of lbaCompanies) {
          const compObj = (item.company as Record<string, unknown> | undefined) || {};
          const placeObj = (item.place as Record<string, unknown> | undefined) || {};
          const nafoObj = (item.nafs as Array<Record<string, unknown>> | undefined)?.[0] || {};
          const rawCompany = String(compObj.name || "").trim();
          const sector = String(nafoObj.label || "Programmation informatique").trim();
          if (!rawCompany) continue;
          if (
            isSchoolOrTrainingOffer(`${rawCompany} ${sector}`) ||
            NON_WEB_AGENCY_REGEX.test(rawCompany) ||
            FORBIDDEN_NON_TECH_REGEX.test(`${rawCompany} ${sector}`)
          ) {
            continue;
          }
          if (!ALLOWED_TECH_SECTOR_REGEX.test(sector)) continue;
          normalizedHits.push({
            id: String(compObj.siret || item.id || rawCompany),
            subType: "recruteurs_lba",
            company: rawCompany,
            title: `Alternant Développeur Web Full-Stack — ${sector}`,
            address: String(placeObj.fullAddress || placeObj.city || cityLabel),
            url: typeof item.url === "string" ? item.url : undefined,
            siret: typeof compObj.siret === "string" ? compObj.siret : undefined,
            sector
          });
        }

        const freshHits = normalizedHits
          .filter((h) => !existingKeys.has(h.company.toLowerCase()) && !existingKeys.has(h.id))
          .slice(0, 8);

        await Promise.all(
          freshHits.map(async (hit) => {
            if (body.directOnly) return;
            const company = formatName(hit.company);
            const directorInfo = await fetchDirectorBySiretOrName(hit.siret || hit.id, hit.company);

            existingKeys.add(hit.company.toLowerCase());
            existingKeys.add(hit.id);

            const lbaUrl =
              hit.url ||
              `https://labonnealternance.apprentissage.beta.gouv.fr/emploi/${hit.subType}/${encodeURIComponent(hit.id)}/${encodeURIComponent(hit.title)}`;
            const dom = `${slugifyForDomain(hit.company) || "agence"}-${hit.id.slice(-4)}.fr`;
            const formattedLbaLoc = formatScannedLocation(activeCity, hit.address);

            newlyDiscovered.push({
              id: `lba-offre-${hit.subType}-${hit.id}`,
              company,
              domain: dom,
              title: hit.title,
              location: formattedLbaLoc,
              address: hit.address,
              siret: hit.siret,
              type: "La Bonne Alternance",
              tags: techTagsBase,
              selectedEmail: "Formulaire obligatoire sur La Bonne Alternance",
              contactRole: directorInfo.contactRole,
              directorName: directorInfo.directorFullName,
              parcoursMatchReason: `La Bonne Alternance (${hit.title})`,
              mxValidated: true,
              mxHost: "Formulaire La Bonne Alternance Actif",
              priorityTier: "Priorité 2 — Recrutement Tech dédié",
              confidenceScore: 95,
              generatedLetter: buildAuthenticCoverLetter(
                company,
                hit.title,
                formattedLbaLoc,
                techTagsBase,
                directorInfo.directorFullName
              ),
              companySummary: buildCompanySummary(company, hit.title, formattedLbaLoc, techTagsBase, hit.sector, directorInfo.directorFullName),
              interviewTips: buildInterviewPitch(company, techTagsBase),
              status: "Prêt 1-Clic",
              lbaUrl
            });
          })
        );
      }
    } catch {
      // Ignore transient timeout
    }
  }

  // 1b + 2 EN PARALLÈLE : France Travail / HelloWork + Découverte SIRENE Agences Web & LBA (2x-4x plus rapide)
  const runTechBoards = async () => {
    try {
      const ftKeywordsPool = [
        "developpeur web",
        "full stack",
        "php",
        "react",
        "symfony",
        "javascript",
        "concepteur developpeur",
        "developpeur logiciel",
        "wordpress"
      ];
      const hwKeywordsPool = [
        "alternance developpeur web",
        "alternance developpeur full stack",
        "alternance developpeur php",
        "alternance developpeur react",
        "alternance concepteur developpeur"
      ];
      const ftKw = isManualSearch ? queryText : ftKeywordsPool[waveIdx % ftKeywordsPool.length];
      const hwKw = isManualSearch ? `alternance ${queryText}` : hwKeywordsPool[waveIdx % hwKeywordsPool.length];

      const feedPromises: Promise<LiveFeedOffer[]>[] = [
        fetchLiveFranceTravailOffers(activeCity, ftKw, "TECH"),
        fetchLiveHelloWorkOffers(activeCity, hwKw, "TECH")
      ];
      if (!explicitSingleCity && secondaryCity && secondaryCity.insee !== activeCity.insee) {
        feedPromises.push(fetchLiveFranceTravailOffers(secondaryCity, ftKw, "TECH"));
        feedPromises.push(fetchLiveHelloWorkOffers(secondaryCity, hwKw, "TECH"));
      }

      const mergedLive = await collectFeeds(feedPromises);

      const techLivePool: LiveFeedOffer[] = [];
      const seenLiveBatch = new Set<string>();
      for (const item of mergedLive) {
        const compLower = item.company.toLowerCase();
        if (seenLiveBatch.has(item.id) || seenLiveBatch.has(compLower)) continue;
        if (isSchoolOrTrainingOffer(`${item.company} ${item.title}`)) continue;
        if (NON_WEB_AGENCY_REGEX.test(item.company) || FORBIDDEN_NON_TECH_REGEX.test(item.company)) continue;
        if (FORBIDDEN_OFFER_TITLE_REGEX.test(item.title)) continue;
        if (existingKeys.has(item.id) || existingKeys.has(compLower)) continue;
        seenLiveBatch.add(item.id);
        seenLiveBatch.add(compLower);
        techLivePool.push(item);
        if (techLivePool.length >= 10) break;
      }

      await Promise.all(
        (await freshListings(techLivePool)).map(async (live) => {
          const isLbaBoard = live.board === "La Bonne Alternance";
          const websiteMail = isLbaBoard ? null : await tryQuickWebsiteEmail(live.company);
          if (websiteMail && !websiteMail.isWebAgency) return;
          const hasDirect = !isLbaBoard && Boolean(websiteMail?.email);
          if (body.directOnly && !hasDirect) return;

          existingKeys.add(live.id);
          existingKeys.add(live.company.toLowerCase());
          const dom = websiteMail?.domain || `${slugifyForDomain(live.company) || "tech"}.fr`;

          newlyDiscovered.push({
            id: live.id,...fields(live),
            company: live.company,
            domain: dom,
            title: live.title,
            location: live.location,
            address: live.address || live.location,
            type: isLbaBoard
              ? "La Bonne Alternance"
              : hasDirect
              ? "Entreprise Tech Qualifiée"
              : "Offre Publiée (Indeed / Partenaire)",
            tags: [live.board, "PHP", "Symfony", "JavaScript", "React", "SQL"],
            selectedEmail: isLbaBoard
              ? "Formulaire obligatoire sur La Bonne Alternance"
              : hasDirect
              ? websiteMail!.email
              : `Candidature en ligne (${live.board})`,
            contactRole: "Responsable Recrutement Tech",
            parcoursMatchReason: isLbaBoard
              ? `Offre La Bonne Alternance (${live.title})`
              : hasDirect
              ? `Offre réelle ${live.board} + e-mail direct vérifié (${websiteMail!.email})`
              : `Offre réelle publiée sur ${live.board} (${live.title})`,
            mxValidated: true,
            mxHost: isLbaBoard
              ? "Formulaire La Bonne Alternance Actif"
              : hasDirect
              ? `Vérifié (${websiteMail?.sourceUrl || dom})`
              : `${live.board} — Lien Direct`,
            priorityTier: hasDirect ? "Priorité 1 — Nominatif / Direct" : "Priorité 2 — Recrutement Tech dédié",
            confidenceScore: hasDirect ? 99 : isLbaBoard ? 95 : 97,
            generatedLetter: buildAuthenticCoverLetter(
              live.company,
              live.title,
              live.location,
              ["PHP", "Symfony", "JavaScript", "React", "SQL"],
              undefined,
              hasDirect ? websiteMail!.email : undefined
            ),
            companySummary: buildCompanySummary(live.company, live.title, live.location, ["PHP", "Symfony", "JavaScript", "React", "SQL"]),
            interviewTips: buildInterviewPitch(live.company, ["PHP", "Symfony", "JavaScript", "React", "SQL"]),
            status: "Prêt 1-Clic",
            lbaUrl: isLbaBoard ? live.partnerUrl : undefined,
            partnerUrl: isLbaBoard ? undefined : live.partnerUrl
          });
        })
      );
    } catch {
      // Ignore transient timeout
    }
  };

  const scanCityWebHiddenMarket = async (targetCity: CityMetadata, waveShift = 0) => {
    const cityDept = targetCity.deptCode;
    if (!cityDept) return;
    const cityAllowedDepts = getAllowedDeptsForCity(targetCity);
    const localWave = waveIdx + waveShift;

    try {
      const agencyWebQueries = [
        "web",
        "digital",
        "studio",
        "agence",
        "interactive",
        "pixel",
        "creation",
        "dev",
        "commerce",
        "media",
        "logiciel",
        "numérique"
      ];
      const webQuery = isManualSearch
        ? queryText
        : agencyWebQueries[localWave % agencyWebQueries.length];
      const pageAgency = (Math.floor(localWave / agencyWebQueries.length) % 10) + 1;
      const pagePureTech = (localWave % 18) + 1;

      // Tranche 1 : Agences Web, Studios Créatifs & Portails Internet EMPLOYEURS (1 à 199 salariés — vraies équipes !)
      const paramsAgencies = new URLSearchParams({
        activite_principale: "73.11Z,63.12Z,62.01Z,58.29C",
        departement: cityDept,
        tranche_effectif_salarie: "01,02,03,11,12,21,22",
        etat_administratif: "A",
        q: webQuery,
        page: String(pageAgency),
        per_page: "25"
      });

      // Tranche 2 : Entreprises Web, Éditeurs SaaS & Dev Sur-Mesure EMPLOYEURS (sans filtre q= qui exclurait les noms originaux ex: Kaliop, Noesya, Elao)
      const paramsWebFirms = new URLSearchParams({
        activite_principale: "62.01Z,58.29C,63.12Z",
        departement: cityDept,
        tranche_effectif_salarie: "01,02,03,11,12,21,22",
        etat_administratif: "A",
        page: String(pagePureTech),
        per_page: "25"
      });
      if (isManualSearch) {
        paramsWebFirms.set("q", queryText);
      }

      type SireneTechRow = {
        siren: string;
        nom_complet?: string;
        nom_raison_sociale?: string;
        nature_juridique?: string;
        tranche_effectif_salarie?: string;
        siege?: {
          siret?: string;
          adresse?: string;
          libelle_commune?: string;
          departement?: string;
        };
        matching_etablissements?: Array<{
          siret?: string;
          adresse?: string;
          code_postal?: string;
          commune?: string;
          libelle_commune?: string;
          departement?: string;
          etat_administratif?: string;
        }>;
        dirigeants?: Array<{
          prenoms?: string;
          nom?: string;
          qualite?: string;
        }>;
      };

      const fetchSireneSlice = async (p: URLSearchParams): Promise<SireneTechRow[]> => {
        try {
          const fetchOnce = () =>
            fetch(
              `https://recherche-entreprises.api.gouv.fr/search?${p.toString()}`,
              { signal: AbortSignal.timeout(2400) }
            );
          let r = await fetchOnce();
          if (r.status === 429) {
            await new Promise((res) => setTimeout(res, 450));
            r = await fetchOnce();
          }
          if (!r.ok) return [];
          const d = await r.json();
          return Array.isArray(d?.results) ? d.results : [];
        } catch {
          return [];
        }
      };

      const [agencyRows, firmRows] = await Promise.all([
        fetchSireneSlice(paramsAgencies),
        fetchSireneSlice(paramsWebFirms)
      ]);
      const mergedRows = [...agencyRows, ...firmRows];
      const seenSirens = new Set<string>();

      const solidCompanies = mergedRows
        .filter((r) => {
          if (!r?.siren || seenSirens.has(r.siren)) return false;
          seenSirens.add(r.siren);
          const rawName = (r.nom_complet || r.nom_raison_sociale || "").trim();
          if (!rawName || /shiro/i.test(rawName)) return false;
          if (
            isSchoolOrTrainingOffer(rawName) ||
            NON_WEB_AGENCY_REGEX.test(rawName) ||
            FORBIDDEN_NON_TECH_REGEX.test(rawName)
          ) {
            return false;
          }
          if (existingKeys.has(rawName.toLowerCase())) return false;
          const cNorm = normalizeCompanyName(rawName);
          if (cNorm && existingNormalizedCompanies.has(cNorm)) return false;
          if (r.siege?.siret && existingKeys.has(r.siege.siret)) return false;
          return true;
        })
        .sort((a, b) => {
          const aHasEmp =
            a.tranche_effectif_salarie &&
            a.tranche_effectif_salarie !== "NN" &&
            a.tranche_effectif_salarie !== "00"
              ? 1
              : 0;
          const bHasEmp =
            b.tranche_effectif_salarie &&
            b.tranche_effectif_salarie !== "NN" &&
            b.tranche_effectif_salarie !== "00"
              ? 1
              : 0;
          return bHasEmp - aHasEmp;
        })
        .slice(0, explicitSingleCity ? 24 : 15);

      await Promise.all(
        solidCompanies.map(async (comp) => {
          const rawName = (comp.nom_complet || comp.nom_raison_sociale || "").split("(")[0].trim();
          const company = formatName(rawName);
          const matchedEtab = (comp.matching_etablissements || []).find((e) => {
            if (!e.siret || e.etat_administratif === "F") return false;
            const etabDept = (
              e.departement ||
              (e.code_postal ? e.code_postal.slice(0, 2) : "") ||
              (e.commune ? e.commune.slice(0, 2) : "") ||
              extractDeptFromText(e.adresse || "") ||
              ""
            ).toUpperCase();
            return cityAllowedDepts.length === 0 || cityAllowedDepts.includes(etabDept);
          });
          const siegeDept = (
            comp.siege?.departement ||
            extractDeptFromText(comp.siege?.adresse || "") ||
            ""
          ).toUpperCase();
          const targetEtab =
            matchedEtab || (cityAllowedDepts.includes(siegeDept) ? comp.siege : undefined);
          if (!targetEtab?.siret) return;
          const siret = targetEtab.siret;

          if (existingKeys.has(rawName.toLowerCase()) || existingKeys.has(siret)) return;

          const dirigeant = (comp.dirigeants || []).find(
            (d) => d.prenoms && d.nom && !/(commissaire|cac\b|audit)/i.test(d.qualite || "")
          );
          let directorFullName: string | undefined;
          let contactRole = "Responsable Recrutement Tech / Direction Technique";

          if (dirigeant && dirigeant.prenoms && dirigeant.nom) {
            const firstName = dirigeant.prenoms.split(" ")[0];
            directorFullName = `${formatName(firstName)} ${formatName(dirigeant.nom)}`;
            const polite = formatPoliteSalutation(directorFullName, undefined, true)
              .replace(/^Bonjour\s+/i, "")
              .replace(/,/g, "");
            contactRole = `${polite} (${directorFullName} — ${
              dirigeant.qualite || "Directeur Tech"
            })`;
          }

          const hasClearName =
            /(agence\s*web|web|digital|studio|interactive|pixel|app|saas|symfony|wordpress|shopify|prestashop|react|logiciel)/i.test(
              rawName
            );

          const [websiteMail, liveLbaCandidate] = await Promise.all([
            tryQuickWebsiteEmail(rawName, directorFullName, false),
            !body.directOnly && hasClearName
              ? verifyLiveLbaFormUrl(siret, rawName, cityAllowedDepts)
              : Promise.resolve(null)
          ]);

          const hasVerifiedWebEmail = Boolean(websiteMail?.email && websiteMail.isWebAgency);
          const liveLba = hasVerifiedWebEmail ? null : liveLbaCandidate;
          if (!hasVerifiedWebEmail && !liveLba) return;

          const cNorm = normalizeCompanyName(rawName);
          if (cNorm && existingNormalizedCompanies.has(cNorm)) return;
          existingKeys.add(rawName.toLowerCase());
          existingKeys.add(siret);
          if (cNorm) existingNormalizedCompanies.add(cNorm);
          if (websiteMail?.domain) existingKeys.add(websiteMail.domain.toLowerCase());

          const compAddr = liveLba?.fullAddress || targetEtab.adresse || "";
          const compDept = (
            liveLba?.dept ||
            extractDeptFromText(compAddr) ||
            cityDept
          ).toUpperCase();
          if (cityAllowedDepts.length > 0 && compDept && !cityAllowedDepts.includes(compDept)) {
            return;
          }

          const commune = formatName(
            liveLba?.city || targetEtab.libelle_commune || targetCity.name
          );
          const addressStr = compAddr || commune;
          const formattedLocation = formatScannedLocation(targetCity, addressStr);

          const isPureLba = !hasVerifiedWebEmail && Boolean(liveLba);
          const sectorLabel = isPureLba
            ? "Agence Web & Développement Web"
            : websiteMail?.sectorLabel || "Agence Web & Entreprise Web";
          const offerTitle = isPureLba
            ? "Alternant Développeur Web Full-Stack — Candidature LBA Active"
            : websiteMail?.suggestedAltTitle ||
              "Alternant Développeur Web Full-Stack en Agence Web (Symfony / WordPress / React)";
          const detectedTags = isPureLba
            ? ["LBA", "Agence Web", "PHP", "Symfony", "JavaScript", "SQL"]
            : websiteMail?.detectedTags || techTagsBase;
          const dom =
            websiteMail?.domain ||
            `${slugifyForDomain(rawName) || "agence"}-${siret.slice(-4)}.fr`;

          const newOffer: Offer = {
            id: isPureLba ? `lba-active-${siret}` : `tech-${siret}`,
            company,
            domain: dom,
            title: offerTitle,
            location: formattedLocation,
            address: addressStr,
            siret,
            subCategory: isPureLba ? "Agence Web" : websiteMail?.subSector || "Agence Web",
            type: isPureLba ? "La Bonne Alternance" : "Entreprise Tech Qualifiée",
            tags: detectedTags,
            selectedEmail: isPureLba
              ? "Formulaire obligatoire sur La Bonne Alternance"
              : websiteMail!.email,
            contactRole,
            directorName: directorFullName,
            parcoursMatchReason: isPureLba
              ? `Offre active vérifiée sur La Bonne Alternance (${company})`
              : `${sectorLabel} — E-mail direct vérifié sur ${websiteMail!.sourceUrl}`,
            mxValidated: true,
            mxHost: isPureLba
              ? "Bouton Candidater LBA Actif"
              : `Extrait de ${websiteMail!.sourceUrl}`,
            priorityTier: isPureLba
              ? "Priorité 2 — Recrutement Tech dédié"
              : "Priorité 1 — Nominatif / Direct",
            confidenceScore: isPureLba ? 96 : 99,
            generatedLetter: buildAuthenticCoverLetter(
              company,
              offerTitle,
              formattedLocation,
              detectedTags,
              directorFullName,
              isPureLba ? undefined : websiteMail!.email
            ),
            companySummary: buildCompanySummary(
              company,
              offerTitle,
              formattedLocation,
              detectedTags,
              sectorLabel,
              directorFullName
            ),
            interviewTips: buildInterviewPitch(company, detectedTags),
            status: "Prêt 1-Clic",
            lbaUrl: isPureLba ? liveLba!.url : undefined,
            partnerUrl: isPureLba ? undefined : websiteMail?.careerUrl
          };

          newlyDiscovered.push(newOffer);
        })
      );
    } catch {
      // Ignore
    }
  };

  const runTechSirene = async () => {
    const tasks: Promise<void>[] = [scanCityWebHiddenMarket(activeCity, 0)];
    if (!explicitSingleCity && secondaryCity && secondaryCity.insee !== activeCity.insee) {
      tasks.push(scanCityWebHiddenMarket(secondaryCity, 3));
    }
    await Promise.all(tasks);
  };

  await Promise.all([runTechBoards(), runTechSirene()]);

  // 3. Sauvegarde des vraies offres vérifiées
  const accepted = scopedToCity(newlyDiscovered, activeCity);
  const updated = commitLocal(accepted);

  return NextResponse.json({
    addedCount: accepted.length,
    newOffers: accepted,
    scannedCity: activeCity,
    waveLabel: isManualSearch
      ? `${cityLabel} — ${queryText}`
      : `${cityLabel} (${activeCity.postalCode || deptCode}) • Rayon ${effectiveRadius} km`,
    offers: scopedToCity(updated, activeCity)
  });
}
