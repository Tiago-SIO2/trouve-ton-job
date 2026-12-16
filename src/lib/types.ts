export type { CityMetadata } from "./cities";
export type { SectorId } from "./sectors";
import type { SectorId } from "./sectors";

export type OfferStatus = "Prêt 1-Clic" | "À enrichir" | "Postulé";

export interface CvExperienceItem {
  role: string;
  company: string;
  period?: string;
  impact: string;
}

export interface CompanyWebsiteIntel {
  company: string;
  domain: string;
  websiteUrl: string;
  scannedAt: string;
  sourceMode: "LIVE_WEBSITE_GEMINI" | "LIVE_WEBSITE_LOCAL" | "METADATA_FALLBACK";
  pagesScanned: string[];
  siteTitle?: string;
  realActivity: string;
  keyOfferings: string[];
  detectedSignals: string[];
  sniperHook: string;
  cvAngle: string;
  callTalkingPoints: string[];
}

export type ApplicationFollowUpStatus =
  | "Candidature envoyée"
  | "ENVOYE"
  | "À relancer (J+5)"
  | "À relancer (J+7)"
  | "RELANCE_1"
  | "RELANCE_2"
  | "Appel planifié"
  | "Entretien décroché"
  | "Offre reçue"
  | "Refus / Sans suite";

export type PriorityTier =
  | "Priorité 1 — Nominatif / Direct"
  | "Priorité 2 — Recrutement Tech dédié"
  | "Priorité 3 — Contact Standard";

export type JobCategory = "TECH" | "STAGE" | "STUDENT_JOB";

export interface StudentCvProfile {
  id: string;
  name: string;
  fileName: string;
  base64: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface UserProfile {
  civility?: "MADAME" | "MONSIEUR";
  fullName: string;
  email: string;
  phone: string;
  locations: string;
  targetMode: "TECH_ALTERNANCE" | "STAGE" | "STUDENT_JOB" | "BOTH";
  // Profil Multi-Secteurs & Analyse IA du CV
  sectorId?: SectorId;
  sectorLabel?: string;
  targetRole?: string;
  skills?: string[];
  experiences?: CvExperienceItem[];
  projects?: string[];
  aiSummary?: string;
  aiStrengths?: string[];
  recommendedKeywords?: string[];
  aiScore?: number;
  aiTip?: string;
  cvFileName?: string;
  cvAnalyzedAt?: string;
  isDemoLocal?: boolean;
  // Formation & École (tous secteurs)
  techSchool?: string;
  techDegree?: string;
  techRhythm?: string;
  portfolioUrl?: string;
  // Profil Job Étudiant (Resto, Bar, Vente...)
  studentAvailability?: string;
  studentRoles?: string;
  studentExperience?: string;
  cvText?: string;
  smtpAppPassword?: string;
}

export interface Offer {
  sourceContract?: "STAGE" | "TECH" | "OTHER";
  id: string;
  company: string;
  domain: string;
  title: string;
  location: string;
  address?: string;
  siret?: string;
  effectif?: string;
  sectorId?: SectorId;
  category?: JobCategory;
  subCategory?: string;
  type:
    | "Marché Caché (Spontanée)"
    | "Offre Active (Hybride)"
    | "La Bonne Alternance"
    | "Offre Publiée (Indeed / Partenaire)"
    | "Entreprise Tech Qualifiée";
  tags: string[];
  selectedEmail: string;
  contactRole: string;
  directorName?: string;
  directorCivility?: "Monsieur" | "Madame";
  parcoursMatchReason?: string;
  mxValidated: boolean;
  mxHost?: string;
  priorityTier: PriorityTier;
  confidenceScore: number;
  generatedLetter: string;
  status: OfferStatus;
  appliedAt?: string;
  sentAt?: string;
  lastFollowUpAt?: string;
  followUpCount?: number;
  followUpEmailText?: string;
  followUpStatus?: ApplicationFollowUpStatus;
  cvHook?: string;
  lbaUrl?: string;
  indeedUrl?: string;
  mission?: string;
  publishedAt?: string;
  validThrough?: string;
  checkedAt?: string;
  listingState?: "active"|"expired"|"unknown";
  partnerUrl?: string;
  description?: string;
  companySummary?: string;
  interviewTips?: string;
  recentApps30d?: number;
  websiteIntel?: CompanyWebsiteIntel;
}
