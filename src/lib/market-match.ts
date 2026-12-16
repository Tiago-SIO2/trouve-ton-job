import { fold } from "./relevance";
import type { SectorId } from "./sectors";
import type { Offer, UserProfile } from "./types";

export type ScanContract = "TECH" | "STAGE";

const roles: Record<SectorId, RegExp[]> = {
  tech: [/\b(developpeur\w*|developpeuse\w*|developpement (web|logiciel|informatique)|software|logiciel|full stack|frontend|front end|backend|back end|wordpress|symfony|react)\b/, /\b(developpeur mobile|android|ios|flutter)\b/, /\b(machine learning|intelligence artificielle|ingenieur ia|ia generative|data scientist)\b/],
  software: [/\b(software (engineer\w*|develop\w*)|genie logiciel|ingenierie logicielle|developpement logiciel|ingenieu\w* logiciel|developpeu\w* (logiciel|java|kotlin)|architecture logicielle|backend|back end|spring boot|asp net)\b|\bdeveloppeu\w* (c#|c\+\+)(?= )/,
    /\b(tests? logiciels?|testeur\w*|sdet|automatisation des tests|qa|quality assurance)\b/,
    /\b(logiciel embarque|embedded software|developpement embarque|firmware)\b/],
  cyber: [/\b(cyber\w*|soc|siem|edr|secops|reponse a incident)\b/, /\b(pentest|intrusion|red team|offensive)\b/, /\b(grc|rssi|iso 27001|audit (de )?securite|devsecops)\b/],
  infra: [/\b(helpdesk|support (it|informatique|technique)|technicien (it|informatique)|assistance informatique)\b/, /\b(administration (systeme|reseau)|administrateur (systeme|reseau)|reseaux? informatiques?|infogerance|infrastructure informatique|devops|cloud|active directory)\b/],
  marketing: [/\b(marketing|communication|community manager|social media|redaction web|contenu|brand manager|publicite|relations presse|e commerce)\b/, /\b(seo|sea|traffic manager|growth|acquisition digitale|google ads)\b/],
  commerce: [/\b(commercia\w*|business develop\w*|prospection|ventes?|sales|retail|vendeur)\b/, /\b(account manager|charge d affaires|clientele|relation client|negociation)\b/],
  finance: [/\b(comptab\w*|fiscalite|consolidation)\b/, /\b(financ\w*|audit financier)\b/, /\b(control(?:e|eur|euse) de gestion)\b/, /\b(tresorerie|banque|credit)\b/],
  rh: [/\b(ressources humaines|rh|hrbp|talent acquisition|recrutement|marque employeur|onboarding)\b/, /\b(paie|sirh|administration du personnel|formation professionnelle)\b/],
  design: [/\b(ux|ui|product design\w*|webdesign\w*|figma)\b/, /\b(design graphique|graphist\w*|graphisme|motion design|direction artistique|illustration)\b/],
  product: [/\b(product owner|product manager|chef de produit|chef de projet digital|project manager|scrum|pmo|gestion de projet)\b/, /\b(data analyst|business analyst|business intelligence|power bi|analyste de donnees)\b/],
  industrie: [/\b(supply chain|logistique|achats?|acheteur|approvisionnement)\b/, /\b(qse|qhse|industrialisation|production industrielle|maintenance industrielle|bureau d etudes|genie industriel|ingenieur (qualite|production|mecanique|industriel))\b/],
  juridique: [/\b(jurist\w*|juridique|droit des affaires|avocat|notariat|notaire|compliance|rgpd)\b/, /\b(immobilier|gestion locative|copropriete|syndic|transaction immobiliere)\b/],
  hospitality: [/\b(evenementiel|evenementielle|event manager)\b/, /\b(tourisme|hotellerie|hospitality|receptionniste|conciergerie|agent de voyages)\b/]
};

type Candidate = Pick<Offer, "title" | "mission" | "listingState" | "validThrough" | "sourceContract"> &
  { id?: string; sectorId?: SectorId; category?: Offer["category"] };
export const isDemoMarketOffer = (offer: { id?: string }) => /^seed-/i.test(offer.id || "");

export function detectMarketContract(value: string): Offer["sourceContract"] {
  const text = fold(value);
  const stage = /\b(stage|stagiaire|intern|internship|pfe)\b/.test(text);
  const alternance = /\b(alternance|alternant\w*|apprentissage|apprentice\w*|contrat de professionnalisation|work study)\b/.test(text);
  if (stage !== alternance) return stage ? "STAGE" : "TECH";
  if (/\b(cdi|cdd|freelance|interim)\b/.test(text)) return "OTHER";
  return undefined;
}

const primaryCommerce = /\b(business develop\w*|ingenieur d affaires|technico commercial|conseiller commercial|charge de developpement commercial)\b/;
const mobileRole = /\b(ios|android|flutter|react native|developpeur mobile|developpeuse mobile)\b/;
const socRole = /\b(soc|siem|secops|reponse a incident|detection d intrusion)\b/;
const communityRole = /\b(community|social media|reseaux sociaux)\b/;

export function matchesMarketRole(offer: Candidate, sector: SectorId, targetRole?: string) {
  if (isDemoMarketOffer(offer) || (offer.sectorId && offer.sectorId !== sector)) return false;
  const title = fold(offer.title);
  const target = targetRole ? fold(targetRole) : "";
  const mission = fold(offer.mission || "");
  if (sector !== "commerce" && primaryCommerce.test(title)) return false;
  if (sector === "tech" && /\b(web|full stack|frontend|front end|backend|back end)\b/.test(target) &&
      mobileRole.test(title) && !/\b(web|full stack)\b/.test(title)) return false;
  if (sector === "cyber" && socRole.test(target) && !socRole.test(title) && !socRole.test(mission)) return false;
  if (sector === "marketing" && communityRole.test(target) && !communityRole.test(title) && !communityRole.test(mission)) return false;
  const requested = roles[sector].filter(pattern => pattern.test(target));
  const relevant = requested.length ? requested : roles[sector];
  if (relevant.some(pattern => pattern.test(title))) return true;
  // A different profession in the title outweighs incidental keywords in the description.
  if (Object.values(roles).some(group => group.some(pattern => pattern.test(title)))) return false;
  return Boolean(offer.mission && relevant.some(pattern => pattern.test(fold(offer.mission!))));
}

export function matchesMarketProfile(offer: Candidate, profile: Pick<UserProfile, "sectorId" | "targetRole">, contract: ScanContract) {
  if (offer.category === "STUDENT_JOB" || (offer.category === "STAGE") !== (contract === "STAGE")) return false;
  const until = offer.validThrough;
  if (offer.listingState === "expired" || (until && Date.parse(until.length === 10 ? until + "T23:59:59Z" : until) < Date.now())) return false;
  const titleContract = detectMarketContract(offer.title);
  if (titleContract && titleContract !== contract) return false;
  if (offer.sourceContract && offer.sourceContract !== contract) return false;
  if (/^(ft-|hw-|adzuna-)/i.test(offer.id || "") && !offer.sourceContract && !titleContract) return false;
  return matchesMarketRole(offer, profile.sectorId || "tech", profile.targetRole);
}
