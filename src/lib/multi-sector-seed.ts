import { Offer, UserProfile } from "@/lib/types";
import { buildAuthenticCoverLetter } from "@/lib/letter";
import { getSectorConfig, SectorId } from "@/lib/sectors";

interface SectorSeedItem {
  id: string;
  sectorId: SectorId;
  category: "TECH" | "STAGE";
  company: string;
  domain: string;
  title: string;
  location: string;
  subCategory: string;
  tags: string[];
  selectedEmail: string;
  contactRole: string;
  companySummary: string;
}

const RAW_SECTOR_SEEDS: SectorSeedItem[] = [
  // CYBERSÉCURITÉ & AUDIT IT
  {
    id: "seed-cyber-1",
    sectorId: "cyber",
    category: "TECH",
    company: "Sentinelle Cyber Solutions",
    domain: "sentinelle-cyber.fr",
    title: "Alternant Analyste SOC & Sécurité Opérationnelle (SIEM / EDR)",
    location: "Bordeaux (33000)",
    subCategory: "SOC & Cyberdéfense",
    tags: ["Cybersécurité", "SOC", "SIEM", "EDR", "Linux", "Python"],
    selectedEmail: "recrutement@example.invalid",
    contactRole: "Responsable SOC & Cyberdéfense",
    companySummary: "Prestataire français de supervision SOC 24/7, réponse à incident et conseil cybersécurité pour PME et ETI."
  },
  {
    id: "seed-cyber-2",
    sectorId: "cyber",
    category: "TECH",
    company: "HexaAudit Sécurité",
    domain: "hexaaudit.fr",
    title: "Alternant Consultant Pentest & Audit Sécurité Web/Réseau",
    location: "Paris (75008)",
    subCategory: "Cabinet Audit & Pentest",
    tags: ["Pentest", "OWASP", "Audit Réseau", "Active Directory", "ISO 27001"],
    selectedEmail: "talents@example.invalid",
    contactRole: "Directeur Technique Audit Cyber",
    companySummary: "Cabinet indépendant spécialisé en tests d'intrusion, audit Active Directory et accompagnement ISO 27001."
  },
  {
    id: "seed-cyber-3",
    sectorId: "cyber",
    category: "STAGE",
    company: "Aegis Cloud & GRC",
    domain: "aegis-grc.fr",
    title: "Stage Assistant RSSI & Cybersécurité Opérationnelle",
    location: "Bordeaux (33000)",
    subCategory: "DSI & GRC",
    tags: ["Stage", "Cybersécurité", "GRC", "ISO 27001", "Cloud"],
    selectedEmail: "contact@example.invalid",
    contactRole: "RSSI / Direction Sécurité",
    companySummary: "Structure spécialisée en gouvernance cyber, conformité NIS2/ISO 27001 et sécurisation d'environnements cloud."
  },
  // SUPPORT IT, SYSTÈMES & RÉSEAUX (SISR)
  {
    id: "seed-infra-1",
    sectorId: "infra",
    category: "TECH",
    company: "Atlantique Infogérance & Cloud",
    domain: "atlantique-msp.fr",
    title: "Alternant Technicien Support IT N1/N2 & Administration M365 / AD",
    location: "Bordeaux / Mérignac (33700)",
    subCategory: "Infogérance & MSP",
    tags: ["Support IT", "GLPI", "Active Directory", "Microsoft 365", "Réseaux"],
    selectedEmail: "recrutement@example.invalid",
    contactRole: "Responsable Exploitation & Support",
    companySummary: "Société d'infogérance MSP accompagnant 140 PME de Nouvelle-Aquitaine sur leur parc IT, réseaux et Microsoft 365."
  },
  {
    id: "seed-infra-2",
    sectorId: "infra",
    category: "TECH",
    company: "NexaSys Infrastructures",
    domain: "nexasys-infra.fr",
    title: "Alternant Administrateur Systèmes, Réseaux & Virtualisation (SISR)",
    location: "Toulouse (31000)",
    subCategory: "Intégrateur Réseau & Cloud",
    tags: ["Systèmes & Réseaux", "Windows Server", "Linux", "VMware / Proxmox", "Firewall"],
    selectedEmail: "rh@example.invalid",
    contactRole: "Directeur des Infrastructures",
    companySummary: "Intégrateur systèmes, réseaux, pare-feu et cloud privé pour PME et collectivités du Sud-Ouest."
  },
  {
    id: "seed-infra-3",
    sectorId: "infra",
    category: "STAGE",
    company: "Gironde Services IT",
    domain: "gironde-services-it.fr",
    title: "Stage Technicien Systèmes, Réseaux & Support Utilisateurs",
    location: "Bordeaux (33000)",
    subCategory: "Support Utilisateurs & Parc IT",
    tags: ["Stage", "Support IT", "Réseaux", "Active Directory", "Intune"],
    selectedEmail: "contact@example.invalid",
    contactRole: "Responsable Parc Informatique",
    companySummary: "Prestataire de proximité en déploiement de postes, support utilisateurs N1/N2 et maintenance réseau sur Bordeaux Métropole."
  },
  // MARKETING & COM
  {
    id: "seed-mkt-1",
    sectorId: "marketing",
    category: "TECH",
    company: "Studio Plume & Brand",
    domain: "plume-brand.fr",
    title: "Alternant Chargé de Marketing Digital & Acquisition (SEO / Meta Ads)",
    location: "Bordeaux (33000)",
    subCategory: "Agence Com & Brand",
    tags: ["Marketing Digital", "SEO / SEA", "Meta Ads", "Social Media", "GA4"],
    selectedEmail: "recrutement@example.invalid",
    contactRole: "Direction Marketing & Acquisition",
    companySummary: "Agence indépendante de stratégie de marque, acquisition digitale et contenu social media basée à Bordeaux."
  },
  {
    id: "seed-mkt-2",
    sectorId: "marketing",
    category: "TECH",
    company: "Komet Growth",
    domain: "komet-growth.fr",
    title: "Alternant Traffic Manager & Growth Marketing (Google Ads / CRM)",
    location: "Paris (75009)",
    subCategory: "Growth & Acquisition",
    tags: ["Growth Marketing", "Google Ads", "CRM Brevo", "Copywriting", "Analytics"],
    selectedEmail: "talents@example.invalid",
    contactRole: "Head of Growth",
    companySummary: "Collectif spécialisé en acquisition payante, CRO et CRM pour des marques e-commerce et SaaS B2B."
  },
  {
    id: "seed-mkt-3",
    sectorId: "marketing",
    category: "TECH",
    company: "Maison Verveine",
    domain: "maisonverveine.fr",
    title: "Alternant Community Manager & Brand Content",
    location: "Lyon (69002)",
    subCategory: "Annonceur & E-Commerce",
    tags: ["Social Media", "Brand Content", "Instagram / TikTok", "Canva", "Influence"],
    selectedEmail: "hello@example.invalid",
    contactRole: "Responsable Marque & Communication",
    companySummary: "Marque DNVB cosmétique et bien-être en forte croissance digitale (e-commerce + retail sélectif)."
  },
  {
    id: "seed-mkt-4",
    sectorId: "marketing",
    category: "STAGE",
    company: "Agence Phare Digital",
    domain: "phare-digital.fr",
    title: "Stage Assistant Chef de Projet Marketing & Communication",
    location: "Bordeaux (33000)",
    subCategory: "Agence Com & Brand",
    tags: ["Stage", "Communication", "Stratégie Digitale", "Social Media", "SEO"],
    selectedEmail: "contact@example.invalid",
    contactRole: "Directrice de Clientèle",
    companySummary: "Agence de communication 360° accompagnant des PME et marques régionales sur leur visibilité digitale."
  },
  // FINANCE & COMPTA
  {
    id: "seed-fin-1",
    sectorId: "finance",
    category: "TECH",
    company: "Cabinet Valois & Associés",
    domain: "valois-audit.fr",
    title: "Alternant Collaborateur Comptable & Audit PME (Pennylane / Excel)",
    location: "Lyon (69006)",
    subCategory: "Cabinet Comptable",
    tags: ["Comptabilité", "Audit", "Pennylane", "Excel", "Fiscalité"],
    selectedEmail: "recrutement@example.invalid",
    contactRole: "Expert-Comptable Associé",
    companySummary: "Cabinet d'expertise comptable et commissariat aux comptes digitalisé (45 collaborateurs) accompagnant PME et startups."
  },
  {
    id: "seed-fin-2",
    sectorId: "finance",
    category: "TECH",
    company: "Finovae Advisory",
    domain: "finovae.fr",
    title: "Alternant Assistant Contrôleur de Gestion & Power BI",
    location: "Paris (75008)",
    subCategory: "Contrôle de Gestion",
    tags: ["Contrôle de Gestion", "Power BI", "Excel VBA", "Reporting P&L", "Trésorerie"],
    selectedEmail: "careers@example.invalid",
    contactRole: "Directeur Financier (DAF)",
    companySummary: "Cabinet de direction financière externalisée et pilotage de la performance pour scale-ups et ETI."
  },
  {
    id: "seed-fin-3",
    sectorId: "finance",
    category: "STAGE",
    company: "Aquitaine Gestion & Audit",
    domain: "aquitaine-audit.fr",
    title: "Stage Analyste Financier & Contrôle de Gestion",
    location: "Bordeaux (33000)",
    subCategory: "Audit & Conseil",
    tags: ["Stage", "Analyse Financière", "Excel", "Bilan", "Audit"],
    selectedEmail: "contact@example.invalid",
    contactRole: "Responsable Mission Audit",
    companySummary: "Cabinet d'audit financier et conseil en gestion implanté au cœur de Bordeaux."
  },
  // RH & RECRUTEMENT
  {
    id: "seed-rh-1",
    sectorId: "rh",
    category: "TECH",
    company: "Lumen Talents",
    domain: "lumen-talents.fr",
    title: "Alternant Chargé de Recrutement & Sourcing (LinkedIn / ATS)",
    location: "Paris (75002)",
    subCategory: "Cabinet de Recrutement",
    tags: ["Recrutement", "Sourcing LinkedIn", "Entretiens", "ATS", "Marque Employeur"],
    selectedEmail: "join@example.invalid",
    contactRole: "Directrice Talent Acquisition",
    companySummary: "Cabinet de recrutement boutique spécialisé sur les fonctions métiers, commerciales et digitales."
  },
  {
    id: "seed-rh-2",
    sectorId: "rh",
    category: "TECH",
    company: "Atelier People & Co",
    domain: "atelierpeople.fr",
    title: "Alternant Assistant Ressources Humaines & Onboarding (SIRH / PayFit)",
    location: "Bordeaux (33000)",
    subCategory: "RH Généraliste PME",
    tags: ["Ressources Humaines", "Onboarding", "PayFit", "Droit Social", "Formation"],
    selectedEmail: "rh@example.invalid",
    contactRole: "Responsable Ressources Humaines",
    companySummary: "Structure conseil RH et accompagnement marque employeur pour PME en croissance."
  },
  {
    id: "seed-rh-3",
    sectorId: "rh",
    category: "STAGE",
    company: "Cap Carrières Conseil",
    domain: "capcarrieres.fr",
    title: "Stage Chargé de Recherche & Recrutement",
    location: "Bordeaux (33000)",
    subCategory: "Cabinet de Recrutement",
    tags: ["Stage", "Recrutement", "Sourcing", "RH"],
    selectedEmail: "recrutement@example.invalid",
    contactRole: "Manager Recrutement",
    companySummary: "Cabinet d'approche directe et conseil RH sur Bordeaux et Nouvelle-Aquitaine."
  },
  // COMMERCE & SALES
  {
    id: "seed-com-1",
    sectorId: "commerce",
    category: "TECH",
    company: "ScalePulse B2B",
    domain: "scalepulse.fr",
    title: "Alternant Business Developer B2B (Prospection / HubSpot)",
    location: "Paris (75011)",
    subCategory: "Tech & SaaS B2B",
    tags: ["Business Dev", "Prospection B2B", "HubSpot CRM", "Négociation", "Sales"],
    selectedEmail: "sales@example.invalid",
    contactRole: "Head of Sales",
    companySummary: "Éditeur B2B en pleine accélération commerciale recherchant des profils chasseurs et structurés."
  },
  {
    id: "seed-com-2",
    sectorId: "commerce",
    category: "TECH",
    company: "Sud-Ouest Solutions Pro",
    domain: "so-solutionspro.fr",
    title: "Alternant Chargé d'Affaires & Développement Commercial",
    location: "Bordeaux (33000)",
    subCategory: "Conseil & Services B2B",
    tags: ["Commercial B2B", "Relation Client", "Négociation", "CRM"],
    selectedEmail: "direction@example.invalid",
    contactRole: "Directeur Commercial",
    companySummary: "Prestataire B2B de services aux entreprises sur la Nouvelle-Aquitaine."
  },
  // DESIGN & UX/UI
  {
    id: "seed-des-1",
    sectorId: "design",
    category: "TECH",
    company: "Studio Nordique",
    domain: "studionordique.fr",
    title: "Alternant Product Designer UX/UI (Figma / Design System)",
    location: "Nantes (44000)",
    subCategory: "Product & UX/UI",
    tags: ["Figma", "UX/UI", "Design System", "Prototypage", "Webflow"],
    selectedEmail: "hello@example.invalid",
    contactRole: "Directeur de Création",
    companySummary: "Studio indépendant de design produit, identité visuelle et expériences digitales interactives."
  },
  {
    id: "seed-des-2",
    sectorId: "design",
    category: "STAGE",
    company: "Atelier Typo & Forme",
    domain: "typoforme.fr",
    title: "Stage Graphiste / Brand & UI Designer",
    location: "Bordeaux (33000)",
    subCategory: "Studio Créatif & Brand",
    tags: ["Stage", "Direction Artistique", "Figma", "Illustrator", "Branding"],
    selectedEmail: "bonjour@example.invalid",
    contactRole: "Fondatrice & Directrice Artistique",
    companySummary: "Atelier de direction artistique, identité de marque et webdesign basé aux Chartrons (Bordeaux)."
  },
  // PRODUIT & DATA
  {
    id: "seed-prod-1",
    sectorId: "product",
    category: "TECH",
    company: "Clarity Metrics",
    domain: "claritymetrics.fr",
    title: "Alternant Product Owner / Data Analyst (SQL / Power BI)",
    location: "Paris (75010)",
    subCategory: "Data & BI",
    tags: ["Product Management", "SQL", "Power BI", "Agile Scrum", "KPIs"],
    selectedEmail: "product@example.invalid",
    contactRole: "VP Product & Data",
    companySummary: "Plateforme d'analytics et de pilotage produit pour équipes digitales."
  },
  // INDUSTRIE & SUPPLY
  {
    id: "seed-ind-1",
    sectorId: "industrie",
    category: "TECH",
    company: "AéroFlux Logistique",
    domain: "aeroflux-supply.fr",
    title: "Alternant Assistant Supply Chain & Achats Industriels",
    location: "Toulouse (31000)",
    subCategory: "Supply Chain & Logistique",
    tags: ["Supply Chain", "Achats", "ERP SAP", "Lean", "Excel"],
    selectedEmail: "recrutement@example.invalid",
    contactRole: "Responsable Supply Chain",
    companySummary: "PME industrielle spécialisée dans la logistique de précision et l'approvisionnement aéronautique."
  },
  // JURIDIQUE & IMMO
  {
    id: "seed-jur-1",
    sectorId: "juridique",
    category: "TECH",
    company: "Cabinet Lemaire Avocats",
    domain: "lemaire-avocats.fr",
    title: "Alternant Juriste Droit des Affaires & Contrats",
    location: "Bordeaux (33000)",
    subCategory: "Droit des Affaires & Contrats",
    tags: ["Droit des Affaires", "Contrats", "Conformité RGPD", "Veille Juridique"],
    selectedEmail: "contact@example.invalid",
    contactRole: "Avocat Associé",
    companySummary: "Cabinet d'avocats d'affaires conseillant PME, dirigeants et startups sur leurs contrats et levées."
  },
  // EVENT & TOURISME
  {
    id: "seed-hosp-1",
    sectorId: "hospitality",
    category: "TECH",
    company: "Maison Éclat Events",
    domain: "maisoneclat-events.fr",
    title: "Alternant Chef de Projet Événementiel & Production",
    location: "Paris (75001)",
    subCategory: "Agence Événementielle",
    tags: ["Événementiel", "Gestion de Budget", "Coordination Prestataires", "Luxe"],
    selectedEmail: "equipe@example.invalid",
    contactRole: "Directrice de Production",
    companySummary: "Agence événementielle produisant lancements de marques, séminaires premium et expériences immersives."
  }
];

for (const sectorId of Array.from(new Set(RAW_SECTOR_SEEDS.map(s=>s.sectorId)))) {
  const sample = RAW_SECTOR_SEEDS.find(s=>s.sectorId===sectorId);
  if (!sample || RAW_SECTOR_SEEDS.some(s=>s.sectorId===sectorId && s.category==="STAGE")) continue;
  const cfg = getSectorConfig(sectorId);
  RAW_SECTOR_SEEDS.push({...sample,id:sample.id+"-stage",category:"STAGE",company:"Atelier "+cfg.shortLabel,
    title:"Stage · "+cfg.roleExamples[0], location:"Bordeaux (33000)",companySummary:"Exemple de mission en "+cfg.label+" pour tester le parcours de candidature."});
}

export function getStarterOffersForSector(sectorId: SectorId, userProfile?: UserProfile): Offer[] {
  if (sectorId === "tech") return [];
  const sector = getSectorConfig(sectorId);
  return RAW_SECTOR_SEEDS.filter((s) => s.sectorId === sectorId).map((item) => ({
    id: item.id,
    sectorId: item.sectorId,
    category: item.category,
    company: item.company + " (démo)",
    domain: item.id + ".invalid",
    title: item.title,
    location: item.location,
    address: item.location,
    subCategory: item.subCategory,
    type: "Entreprise Tech Qualifiée",
    tags: item.tags,
    selectedEmail: "recrutement@" + item.id + ".invalid",
    contactRole: item.contactRole,
    parcoursMatchReason: "Exemple local · Entreprise et coordonnées fictives",
    mxValidated: false,
    mxHost: "Fiche fictive",
    priorityTier: "Priorité 1 — Nominatif / Direct",
    confidenceScore: 0,
    status: "Prêt 1-Clic",
    companySummary: item.companySummary,
    interviewTips: `1. Accroche : Relie ton parcours (${userProfile?.techSchool || sector.label}) aux enjeux de ${item.company}.\n2. Preuve : Appuie-toi sur une expérience concrète de ton CV.\n3. Cliquez sur « Coach Entretien IA » pour un briefing complet généré par Gemini.`,
    generatedLetter: buildAuthenticCoverLetter(
      item.company,
      item.title,
      item.location,
      item.tags,
      undefined,
      "recrutement@" + item.id + ".invalid",
      userProfile,
      { isStage: item.category === "STAGE" }
    )
  }));
}
