import {compareSkills} from "./relevance";
import { UserProfile } from "@/lib/types";
import { getSectorConfig } from "@/lib/sectors";
import { candidateOpening } from "./candidate-wording";

const FEMALE_FIRST_NAMES = new Set([
  "marie", "sophie", "camille", "claire", "julie", "celine", "céline", "anne",
  "nathalie", "isabelle", "valerie", "valérie", "sandrine", "stephanie", "stéphanie",
  "caroline", "charlotte", "pauline", "laura", "lea", "léa", "manon", "chloe", "chloé",
  "emma", "sarah", "inès", "ines", "audrey", "elodie", "élodie", "marine", "alice",
  "lucie", "anaïs", "anais", "mathilde", "helene", "hélène", "virginie", "delphine",
  "christine", "sylvie", "catherine", "florence", "laurence", "patricia", "brigitte"
]);

export function formatPoliteSalutation(
  directorName?: string,
  recipientEmail?: string,
  allowNominalWithoutEmailMatch = false
): string {
  if (!directorName || !directorName.trim()) {
    return "Bonjour Madame, Monsieur,";
  }

  const parts = directorName.trim().toLowerCase().split(/\s+/).filter((p) => p.length >= 2);
  if (parts.length < 2) {
    return "Bonjour Madame, Monsieur,";
  }

  const firstName = parts[0];
  const lastName = parts[parts.length - 1];

  const FORBIDDEN_NAMES = new Set([
    "bordeaux", "paris", "france", "direction", "agence", "studio", "societe",
    "rh", "recrutement", "pole", "service", "technique", "informatique", "digital",
    "lyon", "toulouse", "nantes", "lille", "merignac", "pessac", "sas", "sarl", "sa",
    "magasin", "responsable", "equipe"
  ]);

  if (FORBIDDEN_NAMES.has(lastName) || FORBIDDEN_NAMES.has(firstName)) {
    return "Bonjour Madame, Monsieur,";
  }

  const hasEmail = Boolean(recipientEmail && recipientEmail.includes("@"));
  if (hasEmail) {
    const emailLocal = recipientEmail!.split("@")[0].toLowerCase();
    const matchesPerson = emailLocal.includes(lastName) || emailLocal.includes(firstName);
    if (!matchesPerson && !allowNominalWithoutEmailMatch) {
      return "Bonjour Madame, Monsieur,";
    }
  } else if (!allowNominalWithoutEmailMatch) {
    return "Bonjour Madame, Monsieur,";
  }

  const civility = FEMALE_FIRST_NAMES.has(firstName) ? "Madame" : "Monsieur";
  const formattedLastName = lastName.charAt(0).toUpperCase() + lastName.slice(1);
  return `Bonjour ${civility} ${formattedLastName},`;
}

export function buildCompanySummary(
  company: string,
  title: string,
  location: string,
  tags: string[],
  activitySector?: string,
  directorName?: string
): string {
  const nameLower = company.toLowerCase();
  const sectorLabel = activitySector || "Programmation informatique & Développement Web";
  const dirInfo = directorName ? ` dirigée par ${directorName}` : "";

  if (
    nameLower.includes("asobo") ||
    nameLower.includes("motion") ||
    nameLower.includes("studio") ||
    nameLower.includes("game")
  ) {
    return `${company} (${location}) est un studio de création numérique et de développement logiciel${dirInfo}. L'équipe conçoit des plateformes interactives, des outils web internes et des architectures capables de supporter de forts volumes d'utilisateurs.`;
  }

  if (
    nameLower.includes("synolia") ||
    nameLower.includes("dnd") ||
    nameLower.includes("prestashop") ||
    nameLower.includes("akeneo") ||
    nameLower.includes("monsieur biz") ||
    tags.includes("E-Commerce") ||
    tags.includes("WordPress / WooCommerce")
  ) {
    return `${company} (${location}) est une entreprise spécialisée en développement Web, plateformes E-Commerce et applications métier (${sectorLabel})${dirInfo}. Elle accompagne ses clients sur la création de sites performants, l'intégration de modules de paiement et le back-end PHP / Symfony / JS.`;
  }

  return `${company} (${location}) est une entreprise tech spécialisée dans le secteur « ${sectorLabel} »${dirInfo}. Son équipe technique développe des applications web sur-mesure, des outils SaaS et des API en utilisant notamment ${tags.slice(0, 4).join(", ")}.`;
}

export function buildInterviewPitch(company: string, tags: string[], isStage = false): string {
  const relevantSkills = tags.filter(Boolean).slice(0, 3).join(", ");
  return [
    `Présente ta recherche de ${isStage ? "stage" : "contrat en alternance"} et ce qui t’intéresse chez ${company}.`,
    relevantSkills ? `Choisis une réalisation de ton CV en lien avec ${relevantSkills}.` : "Choisis une réalisation de ton CV en lien avec les missions.",
    "Prépare une question sur les premières missions et le fonctionnement de l’équipe."
  ].join("\n");
}

export function buildAuthenticCoverLetter(
  company: string,
  title: string,
  _location: string,
  tags: string[],
  directorName?: string,
  recipientEmail?: string,
  profile?: UserProfile,
  options?: { isStage?: boolean; mission?: string }
): string {
  const salutation = formatPoliteSalutation(directorName, recipientEmail, !recipientEmail?.includes("@"));
  const isStage = Boolean(options?.isStage) || tags.some(tag => /^stage$/i.test(tag.trim())) || /\b(stage|stagiaire)\b/i.test(title);
  const isStudentJob = !isStage && (profile?.targetMode === "STUDENT_JOB" || /job étudiant/i.test(title));
  const education = [profile?.techDegree, profile?.techSchool].filter(Boolean).join(" à ");
  const { matched, example } = compareSkills({ title, tags, mission: options?.mission }, profile);
  const contract = isStage ? "un stage" : isStudentJob ? "un emploi étudiant" : "une alternance";
  const intro = `${candidateOpening(profile?.civility, education)} recherche ${contract} chez ${company}.` +
    (title ? ` Le poste « ${title} » correspond à mon projet professionnel.` : "");
  const skills = matched.length ? `Je souhaite mobiliser mes compétences en ${matched.slice(0, 3).join(", ")} au sein de votre équipe.` : "";
  const proof = example && !(isStage && /alternance|apprentissage|\d+\s*(mois|semaines)/i.test(example))
    ? `Parmi mes réalisations, je peux citer ${example.replace(/[.\s]+$/, "")}.` : "";
  const rhythm = !isStage && !isStudentJob && profile?.techRhythm ? `Mon rythme est de ${profile.techRhythm}.` : "";
  return [
    salutation, intro, [skills, proof, rhythm].filter(Boolean).join(" "),
    "Seriez-vous disponible pour échanger sur les missions que vous pourriez me confier ?",
    "Bien cordialement,", [profile?.fullName, profile?.phone].filter(Boolean).join("\n")
  ].filter(Boolean).join("\n\n");
}

export interface LbaMotivationsPack {
  recruiterMessage: string;
  whyCompany: string;
  missions: string;
  experiences: string;
}

/**
 * Génère instantanément (100 % SANS IA) le message personnalisé + les 3 réponses sur-mesure
 * pour le formulaire officiel La Bonne Alternance.
 */
export function buildLbaMotivations(
  company: string, title: string, location: string, tags: string[], profile?: UserProfile
): LbaMotivationsPack {
  const { matched, example } = compareSkills({ title, tags }, profile);
  return {
    recruiterMessage: buildAuthenticCoverLetter(company, title, location, tags, undefined, undefined, profile),
    whyCompany: `Le poste de ${title} chez ${company} correspond à mon projet professionnel.`,
    missions: matched.length ? `Je souhaite contribuer à vos missions en mobilisant mes compétences en ${matched.join(", ")}.`
      : "J’aimerais échanger sur les missions proposées et la manière dont je pourrais y contribuer.",
    experiences: example || (profile?.projects || []).slice(0, 2).join(" · ")
  };
}

export interface CvMatchResult {
  score: number;
  badgeLabel: string;
  matchedSkills: string[];
  bestProjectToHighlight: string;
  whyItMatches: string;
  isBigTechOrScaleUp: boolean;
}

const BIG_TECH_OR_SCALEUP_REGEX =
  /\b(cdiscount|betclic|back\s*market|manomano|mirakl|helloasso|asobo|ubisoft|deezer|at\s*internet|piano|lectra|cultura|tehtris|yousign|pennylane|sellsy|sqli|smile|ekino|onepoint|capgemini|sopra|inetum|cheops|maincare|doctolib|blablacar|contentsquare|qonto|alan\b|payfit|swile|spendesk|malt\b|prestashop|welcome\s*to\s*the\s*jungle|leboncoin|adevinta|veepee|showroompriv|brevo|sendinblue|ovh|scaleway|dailymotion|algolia|aircall|front\b|ab\s*tasty|iadvize|akeneo|theodo|eleven\s*labs|jolicode|tilleuls|sensiolabs|elao|lyra|boursedirect|septeo|totalenergies|terega|euralis|synolia|clever\s*age|consoneo|finary)\b/i;

/**
 * Calcule instantanément (0 appel API, 0 €) le score de compatibilité entre le CV actif
 * (profil multi-secteurs analysé par l'IA) et une entreprise.
 */
export function computeCvMatch(
  offer: {
    company: string;
    title: string;
    location?: string;
    tags?: string[];
    type?: string;
    sectorId?: string;
    mission?: string;
    selectedEmail?: string;
    partnerUrl?: string;
    companySummary?: string;
  },
  userProfile?: UserProfile
): CvMatchResult {
  const tags = offer.tags || [];
  const fullText = `${offer.company} ${offer.title} ${tags.join(" ")} ${offer.companySummary || ""} ${offer.type || ""}`.toLowerCase();

  const isBigTechOrScaleUp =
    BIG_TECH_OR_SCALEUP_REGEX.test(fullText) ||
    tags.some((t) => /grande entreprise|scale-up|licorne|grand groupe/i.test(t));

  const {matched,score,reason,example}=compareSkills(offer,userProfile);
  return {score,matchedSkills:matched,badgeLabel:score+"% · "+(matched.slice(0,3).join(", ")||"À préciser"),
    bestProjectToHighlight:example || "Choisis une réalisation liée au poste ou précise tes projets dans le profil.",
    whyItMatches:reason,isBigTechOrScaleUp};
}
