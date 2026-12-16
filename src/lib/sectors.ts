export type SectorId =
  | "tech"
  | "software"
  | "cyber"
  | "infra"
  | "marketing"
  | "commerce"
  | "finance"
  | "rh"
  | "design"
  | "product"
  | "industrie"
  | "juridique"
  | "hospitality";

export interface SectorConfig {
  id: SectorId;
  label: string;
  shortLabel: string;
  tagline: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  nafCodes: string;
  sireneKeywords: string[];
  boardKeywords: string[];
  stageKeywords: string[];
  titleIncludePattern: string;
  websiteMatchPattern: string;
  defaultSkills: string[];
  subSectors: string[];
  roleExamples: string[];
  defaultRhythm: string;
  pitchAngle: string;
}

export const SECTOR_CATALOG: Record<SectorId, SectorConfig> = {
  tech: {
    id: "tech",
    label: "Tech, Web & IA",
    shortLabel: "Tech & Web",
    tagline: "Agences web, studios digitaux, SaaS, dev full-stack & IA",
    accentBg: "bg-blue-500/15",
    accentText: "text-blue-600 dark:text-blue-400",
    accentBorder: "border-blue-500/30",
    nafCodes: "62.01Z,63.12Z,58.29C,73.11Z",
    sireneKeywords: ["web", "digital", "studio", "agence", "logiciel", "saas", "dev", "tech"],
    boardKeywords: ["developpeur web", "full stack", "react", "symfony", "javascript", "python"],
    stageKeywords: ["stage developpeur web", "stage web", "stage informatique"],
    titleIncludePattern: "(d[eé]velopp|web|full.?stack|front.?end|back.?end|symfony|php|react|node|javascript|typescript|python|software|logiciel|wordpress|data|ia\\b|informatique|devops|cyber)",
    websiteMatchPattern: "(agence\\s+web|d[eé]veloppement\\s+web|application\\s+web|saas|logiciel|wordpress|symfony|react|python|studio\\s+digital)",
    defaultSkills: ["JavaScript", "TypeScript", "React", "PHP / Symfony", "Python", "SQL", "Git", "API REST"],
    subSectors: ["Agence Web", "Studio Digital", "E-Commerce & CMS", "SaaS & Produit Web"],
    roleExamples: ["Développeur Web Full-Stack", "Développeur Front-End React", "Développeur IA & Data"],
    defaultRhythm: "2 semaines en entreprise / 1 semaine à l'école",
    pitchAngle: "maîtrise des fondamentaux techniques, architecture propre et fiabilité en production"
  },
  cyber: {
    id: "cyber",
    label: "Cybersécurité & Audit IT",
    shortLabel: "Cybersécurité",
    tagline: "SOC, Pentest, SecOps, Audit sécurité, GRC / ISO 27001 & Cloud Sec",
    accentBg: "bg-red-500/15",
    accentText: "text-red-600 dark:text-red-400",
    accentBorder: "border-red-500/30",
    nafCodes: "62.02A,62.09Z,62.03Z,62.01Z",
    sireneKeywords: ["securite", "cyber", "reseau", "informatique", "systemes", "cloud", "audit"],
    boardKeywords: ["cybersécurité", "sécurité informatique", "systèmes réseaux", "analyste soc", "ingénieur sécurité", "pentest"],
    stageKeywords: ["stage cybersécurité", "stage sécurité informatique", "stage soc", "stage réseaux sécurité"],
    titleIncludePattern: "(cyber|s[eé]curit[eé]|\\bsoc\\b|pentest|secops|grc|iso\\s*27001|siem|edr|rssi|r[eé]seau|syst[eè]mes?|cloud|audit\\s+it|devsecops)",
    websiteMatchPattern: "(cybers[eé]curit[eé]|s[eé]curit[eé]|\\bsoc\\b|pentest|audit|iso\\s*27001|siem|edr|infog[eé]rance|r[eé]seaux?|syst[eè]mes?|cloud|informatique|h[eé]bergement|data)",
    defaultSkills: ["Analyse SOC / SIEM", "Linux & Réseaux (TCP/IP)", "Pentest & OWASP", "Active Directory", "Wireshark / Nmap", "Python / Bash", "ISO 27001 / GRC", "Firewall & EDR"],
    subSectors: ["Cabinet Audit & Pentest", "SOC & Cyberdéfense", "Éditeur Sécurité", "DSI & GRC"],
    roleExamples: ["Analyste SOC Junior", "Consultant Cybersécurité / Pentest", "Assistant RSSI / GRC"],
    defaultRhythm: "2 semaines en entreprise / 1 semaine à l'école",
    pitchAngle: "rigueur analytique, compréhension profonde des réseaux/systèmes, veille menaces et sécurisation pragmatique"
  },
  infra: {
    id: "infra",
    label: "Support IT, Systèmes & Réseaux",
    shortLabel: "Support IT & Réseau",
    tagline: "Technicien Support N1/N2, Admin Systèmes & Réseaux (SISR), MSP, Cloud & DevOps",
    accentBg: "bg-sky-500/15",
    accentText: "text-sky-600 dark:text-sky-400",
    accentBorder: "border-sky-500/30",
    nafCodes: "62.02B,62.03Z,62.02A,62.09Z",
    sireneKeywords: ["informatique", "reseaux", "systemes", "infogerance", "cloud", "maintenance", "services"],
    boardKeywords: ["support informatique", "systèmes réseaux", "technicien informatique", "administrateur réseau", "devops cloud", "helpdesk"],
    stageKeywords: ["stage support informatique", "stage systèmes réseaux", "stage technicien informatique", "stage sisr"],
    titleIncludePattern: "(support|helpdesk|syst[eè]mes?|r[eé]seaux?|administrateur|technicien\\s+(informatique|it|r[eé]seau|syst[eè]me|exploitation|support)|infog[eé]rance|sisr|devops|cloud|active\\s+directory|parc\\s+informatique|exploitation)",
    websiteMatchPattern: "(infog[eé]rance|maintenance\\s+informatique|support|parc\\s+informatique|r[eé]seaux?|syst[eè]mes?|cloud|microsoft\\s+365|sauvegarde|t[eé]l[eé]coms?|serveurs?|informatique)",
    defaultSkills: ["Support N1 / N2 & GLPI", "Windows Server / Active Directory", "Microsoft 365 / Intune", "Réseaux (VLAN, VPN, Firewall)", "Linux & Virtualisation (VMware/Proxmox)", "PowerShell / Bash", "Docker / Cloud Azure-AWS"],
    subSectors: ["Infogérance & MSP", "Intégrateur Réseau & Cloud", "Support Utilisateurs & Parc IT", "Admin Sys & DevOps"],
    roleExamples: ["Technicien Support IT N1/N2", "Administrateur Systèmes & Réseaux", "Ingénieur Cloud / DevOps Junior"],
    defaultRhythm: "2 semaines en entreprise / 1 semaine à l'école",
    pitchAngle: "réactivité terrain, sens du service utilisateur, méthode de diagnostic fiable et disponibilité des infrastructures"
  },
  marketing: {
    id: "marketing",
    label: "Marketing, Com & Digital",
    shortLabel: "Marketing & Com",
    tagline: "Agences com, growth, SEO/SEA, social media, brand & RP",
    accentBg: "bg-fuchsia-500/15",
    accentText: "text-fuchsia-600 dark:text-fuchsia-400",
    accentBorder: "border-fuchsia-500/30",
    nafCodes: "73.11Z,73.12Z,70.21Z,73.20Z",
    sireneKeywords: ["communication", "marketing", "agence", "brand", "media", "publicite", "digital", "influence"],
    boardKeywords: ["marketing digital", "communication", "community manager", "chef de projet marketing", "seo sea", "traffic manager"],
    stageKeywords: ["stage marketing", "stage communication", "stage social media", "stage marketing digital"],
    titleIncludePattern: "(marketing|communication|community|social\\s*media|seo|sea|growth|traffic|brand|contenu|content|r[eé]dact|crm|e-?commerce|acquisition|m[eé]dia|relations?\\s+presse|rp\\b|publicit|digital)",
    websiteMatchPattern: "(agence\\s+de\\s+communication|marketing|strat[eé]gie\\s+digitale|social\\s*media|seo|sea|google\\s+ads|branding|identit[eé]\\s+de\\s+marque|relations?\\s+presse|acquisition|campagne)",
    defaultSkills: ["Stratégie Marketing", "SEO / SEA", "Meta & Google Ads", "Social Media", "Google Analytics (GA4)", "Copywriting", "CRM / Brevo", "Canva / Figma"],
    subSectors: ["Agence Com & Brand", "Growth & Acquisition", "Social Media & Contenu", "Annonceur & E-Commerce"],
    roleExamples: ["Chargé de Marketing Digital", "Community Manager", "Assistant Chef de Produit", "Traffic Manager SEO/SEA"],
    defaultRhythm: "3 jours en entreprise / 2 jours à l'école",
    pitchAngle: "vision orientée ROI, acquisition mesurable, cohérence de marque et maîtrise des outils d'analyse"
  },
  commerce: {
    id: "commerce",
    label: "Commerce, Vente & Business Dev",
    shortLabel: "Commerce & Sales",
    tagline: "Business development B2B, account management, négociation & retail",
    accentBg: "bg-amber-500/15",
    accentText: "text-amber-600 dark:text-amber-400",
    accentBorder: "border-amber-500/30",
    nafCodes: "70.22Z,46.19B,46.90Z,62.01Z,73.20Z",
    sireneKeywords: ["conseil", "solutions", "services", "business", "distribution", "commerce", "group", "partenaires"],
    boardKeywords: ["business developer", "commercial b2b", "charge d affaires", "account manager", "assistant commercial"],
    stageKeywords: ["stage business developer", "stage commercial", "stage vente"],
    titleIncludePattern: "(business\\s*dev|commercial|vente|sales|account|charg[eé]\\s+d['’]affaires|n[eé]gociat|client[eè]le|prospection|b2b|retail|developpement\\s+commercial)",
    websiteMatchPattern: "(clients?|solutions?\\s+b2b|accompagnement|conseil|commercial|partenaires|croissance|services?\\s+aux\\s+entreprises|devis|d[eé]mo)",
    defaultSkills: ["Prospection B2B", "Négociation", "CRM (HubSpot / Salesforce)", "Qualification de leads", "Relation Client", "Cold Outreach", "Présentation Commerciale"],
    subSectors: ["Tech & SaaS B2B", "Conseil & Services B2B", "Distribution & Retail", "Négoce & Grands Comptes"],
    roleExamples: ["Business Developer B2B", "Account Executive Junior", "Chargé de Développement Commercial"],
    defaultRhythm: "3 semaines en entreprise / 1 semaine à l'école",
    pitchAngle: "écoute active du besoin client, discipline CRM, goût du challenge et conversion mesurable"
  },
  finance: {
    id: "finance",
    label: "Finance, Compta & Gestion",
    shortLabel: "Finance & Compta",
    tagline: "Cabinets d'expertise comptable, audit, contrôle de gestion & finance",
    accentBg: "bg-emerald-500/15",
    accentText: "text-emerald-600 dark:text-emerald-400",
    accentBorder: "border-emerald-500/30",
    nafCodes: "69.20Z,66.19B,66.22Z,70.22Z",
    sireneKeywords: ["expertise comptable", "audit", "finance", "gestion", "conseil", "patrimoine", "fiduciaire"],
    boardKeywords: ["controleur de gestion", "comptable", "auditeur financier", "analyste financier", "assistant gestion"],
    stageKeywords: ["stage finance", "stage controle de gestion", "stage comptabilite", "stage audit"],
    titleIncludePattern: "(financ|comptab|audit|contr[oô]le\\s+de\\s+gestion|tr[eé]sorerie|gestion|fisc|patrimoine|banque|cr[eé]dit|analyst|consolidation)",
    websiteMatchPattern: "(expertise\\s+comptable|expert[- ]comptable|commissariat\\s+aux\\s+comptes|audit|bilan|gestion\\s+de\\s+patrimoine|conseil\\s+financier|fiscalit[eé]|comptabilit[eé])",
    defaultSkills: ["Excel Avancé / VBA", "Analyse Financière", "Comptabilité Générale", "Contrôle de Gestion", "Power BI", "Reporting & KPIs", "Fiscalité", "Sage / Pennylane"],
    subSectors: ["Cabinet Comptable", "Audit & Conseil", "Contrôle de Gestion", "Banque & Patrimoine"],
    roleExamples: ["Assistant Contrôleur de Gestion", "Collaborateur Comptable", "Auditeur Financier Junior"],
    defaultRhythm: "2 semaines en entreprise / 1 semaine à l'école",
    pitchAngle: "rigueur analytique, fiabilité des chiffres, maîtrise d'Excel/BI et compréhension des enjeux de rentabilité"
  },
  rh: {
    id: "rh",
    label: "Ressources Humaines & Recrutement",
    shortLabel: "RH & Talent",
    tagline: "Cabinets de recrutement, RH généraliste, paie, formation & marque employeur",
    accentBg: "bg-rose-500/15",
    accentText: "text-rose-600 dark:text-rose-400",
    accentBorder: "border-rose-500/30",
    nafCodes: "78.10Z,78.20Z,70.22Z,78.30Z",
    sireneKeywords: ["recrutement", "rh", "talents", "ressources humaines", "conseil", "carrieres"],
    boardKeywords: ["charge de recrutement", "assistant ressources humaines", "charge rh", "gestionnaire paie", "talent acquisition"],
    stageKeywords: ["stage ressources humaines", "stage recrutement", "stage rh"],
    titleIncludePattern: "(ressources\\s+humaines|\\brh\\b|recrutement|talent|paie|formation|marque\\s+employeur|onboarding|social|people|hrbp)",
    websiteMatchPattern: "(cabinet\\s+de\\s+recrutement|ressources\\s+humaines|chasse\\s+de\\s+t[eê]te|talents|recruter|marque\\s+employeur|conseil\\s+rh|carri[eè]res)",
    defaultSkills: ["Sourcing LinkedIn Recruiter", "Entretiens de préqualification", "Administration du personnel", "Droit social", "Onboarding", "SIRH", "Gestion de la paie"],
    subSectors: ["Cabinet de Recrutement", "RH Généraliste PME", "Paie & Admin", "Formation & Talents"],
    roleExamples: ["Chargé de Recrutement", "Assistant Ressources Humaines", "Talent Acquisition Specialist"],
    defaultRhythm: "3 jours en entreprise / 2 jours à l'école",
    pitchAngle: "qualité d'écoute, rigueur administrative, sens du sourcing et expérience candidat soignée"
  },
  design: {
    id: "design",
    label: "Design, UX/UI & Création",
    shortLabel: "Design & UX",
    tagline: "Studios créatifs, design produit, UX/UI, direction artistique & motion",
    accentBg: "bg-violet-500/15",
    accentText: "text-violet-600 dark:text-violet-400",
    accentBorder: "border-violet-500/30",
    nafCodes: "74.10Z,73.11Z,59.11B,62.01Z",
    sireneKeywords: ["design", "studio", "creatif", "graphique", "motion", "ux", "atelier", "direction artistique"],
    boardKeywords: ["ux ui designer", "product designer", "graphiste", "webdesigner", "motion designer", "directeur artistique"],
    stageKeywords: ["stage ux ui", "stage graphiste", "stage design", "stage motion"],
    titleIncludePattern: "(design|ux|ui\\b|graphist|webdesign|motion|directeur\\s+artistique|cr[eé]atif|maquett|illustr|figma|brand\\s+design)",
    websiteMatchPattern: "(studio\\s+de\\s+design|identit[eé]\\s+visuelle|ux\\s*\\/?\\s*ui|direction\\s+artistique|branding|design\\s+system|graphisme|motion\\s+design|cr[eé]ation\\s+visuelle)",
    defaultSkills: ["Figma", "UX Research & Wireframing", "Design System", "Adobe Photoshop / Illustrator", "After Effects", "Prototypage", "Identité Visuelle", "Webflow"],
    subSectors: ["Studio Créatif & Brand", "Product & UX/UI", "Motion & Vidéo", "Agence Digitale"],
    roleExamples: ["Product Designer UX/UI", "Graphiste / Brand Designer", "Motion Designer Junior"],
    defaultRhythm: "2 semaines en entreprise / 1 semaine à l'école",
    pitchAngle: "alliance entre sensibilité esthétique, rigueur UX centrée utilisateur et capacité à livrer des maquettes prêtes pour la prod"
  },
  product: {
    id: "product",
    label: "Produit, Data & Gestion de Projet",
    shortLabel: "Produit & Data",
    tagline: "Product management, data analysis, BI, gestion de projet & transformation",
    accentBg: "bg-cyan-500/15",
    accentText: "text-cyan-600 dark:text-cyan-400",
    accentBorder: "border-cyan-500/30",
    nafCodes: "62.02A,70.22Z,62.01Z,63.11Z",
    sireneKeywords: ["data", "conseil", "digital", "analytics", "produit", "innovation", "transformation"],
    boardKeywords: ["chef de projet digital", "product owner", "data analyst", "business analyst", "project manager"],
    stageKeywords: ["stage chef de projet", "stage product manager", "stage data analyst"],
    titleIncludePattern: "(product|chef\\s+de\\s+projet|project\\s+manager|data\\s+analyst|business\\s+analyst|bi\\b|scrum|agile|pmo|transformation)",
    websiteMatchPattern: "(data|analytics|business\\s+intelligence|gestion\\s+de\\s+projet|product|conseil\\s+digital|transformation\\s+num[eé]rique|strat[eé]gie)",
    defaultSkills: ["Gestion de Projet Agile / Scrum", "SQL & Data Analysis", "Power BI / Looker", "Discovery Produit", "Jira / Notion / Linear", "KPIs & Roadmapping", "Python"],
    subSectors: ["Product Management", "Data & BI", "Conseil & Transformation", "Gestion de Projet Digital"],
    roleExamples: ["Product Owner / PM Junior", "Data Analyst", "Chef de Projet Digital"],
    defaultRhythm: "2 semaines en entreprise / 1 semaine à l'école",
    pitchAngle: "capacité à traduire les enjeux business en priorités claires, pilotage par la donnée et coordination fluide des équipes"
  },
  industrie: {
    id: "industrie",
    label: "Ingénierie, Industrie & Supply Chain",
    shortLabel: "Industrie & Supply",
    tagline: "Bureaux d'études, supply chain, logistique, achats, qualité & énergie",
    accentBg: "bg-orange-500/15",
    accentText: "text-orange-600 dark:text-orange-400",
    accentBorder: "border-orange-500/30",
    nafCodes: "71.12B,52.29B,70.22Z,43.21A",
    sireneKeywords: ["ingenierie", "bureau d etudes", "logistique", "industrie", "energie", "supply", "technique"],
    boardKeywords: ["supply chain", "logistique", "acheteur", "qualite qse", "ingenieur", "bureau etudes"],
    stageKeywords: ["stage supply chain", "stage logistique", "stage ingenieur", "stage achats"],
    titleIncludePattern: "(ing[eé]nieur|supply\\s*chain|logistique|achat|qualit[eé]|qse|qhse|production|m[eé]thodes|industrialisation|bureau\\s+d['’][eé]tudes|[eé]nergie|btp)",
    websiteMatchPattern: "(bureau\\s+d['’][eé]tudes|ing[eé]nierie|supply\\s*chain|logistique|transport|industriel|qualit[eé]|[eé]nergie|performance\\s+industrielle)",
    defaultSkills: ["Supply Chain & Flux", "Gestion des Achats", "Lean / Amélioration continue", "Qualité QSE", "ERP (SAP / Odoo)", "Excel & Planification", "Gestion de Projet Technique"],
    subSectors: ["Bureau d'Études & Ingénierie", "Supply Chain & Logistique", "Achats & Approvisionnement", "Qualité / QSE & Énergie"],
    roleExamples: ["Assistant Supply Chain", "Acheteur Junior", "Chargé Qualité QSE", "Ingénieur Méthodes"],
    defaultRhythm: "1 mois en entreprise / 1 mois à l'école",
    pitchAngle: "sens du terrain, optimisation des flux et des coûts, rigueur qualité et capacité à fiabiliser les opérations"
  },
  juridique: {
    id: "juridique",
    label: "Droit, Juridique & Immobilier",
    shortLabel: "Droit & Immo",
    tagline: "Cabinets d'avocats, juristes d'entreprise, agences & promotion immobilière",
    accentBg: "bg-indigo-500/15",
    accentText: "text-indigo-600 dark:text-indigo-400",
    accentBorder: "border-indigo-500/30",
    nafCodes: "69.10Z,68.31Z,68.32A,41.10A",
    sireneKeywords: ["avocat", "juridique", "immobilier", "notaire", "gestion locative", "promotion"],
    boardKeywords: ["juriste", "assistant juridique", "negociateur immobilier", "gestionnaire locatif", "droit des affaires"],
    stageKeywords: ["stage juridique", "stage juriste", "stage immobilier"],
    titleIncludePattern: "(jurist|droit|avocat|notair|immobilier|locatif|copropri[eé]t[eé]|syndic|transaction|conformit[eé]|compliance|rgpd)",
    websiteMatchPattern: "(cabinet\\s+d['’]avocat|droit\\s+des\\s+affaires|juridique|notaire|agence\\s+immobili[eè]re|gestion\\s+locative|syndic|promotion\\s+immobili[eè]re)",
    defaultSkills: ["Rédaction de contrats", "Veille Juridique", "Droit des Affaires / Social", "Conformité & RGPD", "Transaction Immobilière", "Gestion Locative", "Analyse de dossiers"],
    subSectors: ["Droit des Affaires & Contrats", "Conformité / RGPD", "Transaction Immobilière", "Gestion & Promotion Immo"],
    roleExamples: ["Juriste Junior", "Assistant Juridique", "Conseiller / Gestionnaire Immobilier"],
    defaultRhythm: "3 jours en entreprise / 2 jours à l'école",
    pitchAngle: "précision rédactionnelle, maîtrise réglementaire, discrétion et sécurisation concrète des dossiers"
  },
  hospitality: {
    id: "hospitality",
    label: "Événementiel, Tourisme & Luxe",
    shortLabel: "Event & Tourisme",
    tagline: "Agences événementielles, hôtellerie, tourisme, culture & maisons de luxe",
    accentBg: "bg-teal-500/15",
    accentText: "text-teal-600 dark:text-teal-400",
    accentBorder: "border-teal-500/30",
    nafCodes: "82.30Z,79.11Z,55.10Z,73.11Z",
    sireneKeywords: ["evenementiel", "event", "tourisme", "voyage", "hotel", "luxe", "production"],
    boardKeywords: ["chef de projet evenementiel", "tourisme", "hotellerie", "luxe", "charge d evenementiel"],
    stageKeywords: ["stage evenementiel", "stage tourisme", "stage hotellerie", "stage luxe"],
    titleIncludePattern: "([eé]v[eé]nementiel|event|tourisme|h[oô]tellerie|hospitality|luxe|r[eé]ception|voyage|culture|production|conciergerie)",
    websiteMatchPattern: "(agence\\s+[eé]v[eé]nementielle|[eé]v[eé]nement|s[eé]minaire|tourisme|h[oô]tel|hospitality|voyage|luxe|exp[eé]rience\\s+client)",
    defaultSkills: ["Organisation d'événements", "Coordination Prestataires", "Gestion de Budget", "Accueil & Expérience Client", "Anglais Professionnel", "Communication", "Logistique Event"],
    subSectors: ["Agence Événementielle", "Hôtellerie & Hospitality", "Tourisme & Voyage", "Luxe & Retail Premium"],
    roleExamples: ["Chef de Projet Événementiel", "Chargé de Tourisme", "Assistant Manager Hôtellerie"],
    defaultRhythm: "2 semaines en entreprise / 1 semaine à l'école",
    pitchAngle: "sens du détail, organisation millimétrée, sang-froid opérationnel et excellence de l'expérience client"
  },
  software: {
    id: "software",
    label: "Software Engineering · Génie logiciel",
    shortLabel: "Software Engineering",
    tagline: "Conception logicielle, développement back-end, tests et logiciel embarqué",
    accentBg: "bg-indigo-500/15",
    accentText: "text-indigo-700 dark:text-indigo-300",
    accentBorder: "border-indigo-500/30",
    nafCodes: "62.01Z,58.29C,62.02A",
    sireneKeywords: ["logiciel", "software", "ingénierie logicielle", "éditeur logiciel"],
    boardKeywords: ["software engineer", "ingénieur logiciel", "développeur logiciel", "développeur backend", "test logiciel", "logiciel embarqué"],
    stageKeywords: ["stage software engineering", "stage de fin d’études génie logiciel", "stage ingénieur logiciel", "stage développement backend"],
    titleIncludePattern: "(software|logiciel|backend|back.end|java\\b|kotlin|spring.boot|c\\+\\+|c#|\\.net|embarqu|sdet|qa\\b|testeur|full.stack)",
    websiteMatchPattern: "(g[eé]nie logiciel|ing[eé]nierie logicielle|[eé]diteur logiciel|d[eé]veloppement logiciel|software engineering|software development|architecture logicielle|logiciel embarqu[eé]|java|spring.boot|\\.net|backend|back.end|tests? logiciels?)",
    defaultSkills: ["Java", "Python", "C++", "C#", "SQL", "Git", "API REST", "Tests unitaires", "CI/CD"],
    subSectors: ["Développement logiciel", "Back-end et API", "Qualité et tests logiciels", "Logiciel embarqué"],
    roleExamples: ["Software Engineer", "Ingénieur logiciel back-end", "Ingénieur tests logiciels"],
    defaultRhythm: "2 semaines en entreprise / 1 semaine à l'école",
    pitchAngle: "conception et maintenance du logiciel, tests automatisés et fiabilité"
  }
};

export const SECTOR_LIST: SectorConfig[] = Object.values(SECTOR_CATALOG);

export function getSectorConfig(sectorId?: string | null): SectorConfig {
  if (sectorId && sectorId in SECTOR_CATALOG) {
    return SECTOR_CATALOG[sectorId as SectorId];
  }
  return SECTOR_CATALOG.tech;
}

export function normalizeSectorId(input?: string | null): SectorId {
  const s = (input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (!s) return "tech";
  if (s in SECTOR_CATALOG) return s as SectorId;
  if (/(cyber|pentest|\bsoc\b|secops|devsecops|rssi|siem|edr|iso\s*27001|securite\s+informatique|\bgrc\b)/.test(s)) return "cyber";
  if (/(sisr|support\s*(it\b|informatique)|helpdesk|reseau|systemes?\s*(et|&)?\s*reseaux?|infogerance|\bmsp\b|technicien\s+informatique|active\s+directory|devops|admin\s+sys|infrastructure)/.test(s)) return "infra";
  if (/(software\s+(engineer\w*|develop\w*)|genie logiciel|ingenierie logicielle|ingenieu\w* logiciel|developpeu\w* logiciel|developpement logiciel|logiciel embarque|test logiciel)/.test(s)) return "software";
  if (/\b(react|python|php|typescript|javascript|developpeur|developpeuse|fullstack|full stack|back end|front end)\b/.test(s)) return "tech";
  if (/(market|communication|social media|\bseo\b|\bsea\b|brand|publicit|influence|media|presse)/.test(s)) return "marketing";
  if (/(commerc|vente|sales|business\s*dev|account|negociat|retail)/.test(s)) return "commerce";
  if (/(financ|compta|audit|gestion|banque|patrimoine|fisc|tresorerie)/.test(s)) return "finance";
  if (/(ressources?\s*humaines?|\brh\b|recrut|talent|paie|people|hr)/.test(s)) return "rh";
  if (/(design|\bux\b|\bui\b|graphiste|motion|creatif|artist|illustr)/.test(s)) return "design";
  if (/(product|produit|data|analyst|projet|scrum|agile|bi\b)/.test(s)) return "product";
  if (/(industr|ingenier|supply|logist|achat|qualite|qse|btp|energie|mecan)/.test(s)) return "industrie";
  if (/(droit|jurid|avocat|notair|immobil|syndic|locatif|compliance)/.test(s)) return "juridique";
  if (/(evenement|event|tourism|hotel|hospitalit|luxe|voyage|cultur)/.test(s)) return "hospitality";
  return "tech";
}

export interface DemoPersona {
  id: string;
  badge: string;
  sectorId: SectorId;
  fullName: string;
  email: string;
  phone: string;
  locations: string;
  school: string;
  degree: string;
  rhythm: string;
  targetRole: string;
  skills: string[];
  experiences: Array<{ role: string; company: string; period?: string; impact: string }>;
  projects: string[];
  aiSummary: string;
  aiStrengths: string[];
  recommendedKeywords: string[];
  aiScore: number;
  cvText: string;
}

export const DEMO_PERSONAS: DemoPersona[] = [
  {
    id: "demo-cyber",
    badge: "Démo Cyber",
    sectorId: "cyber",
    fullName: "Théo Garnier",
    email: "theo.garnier@demo-ttj.fr",
    phone: "+33 6 33 84 19 05",
    locations: "Bordeaux, Paris",
    school: "Efrei Bordeaux",
    degree: "Bachelor 3 Cybersécurité & Ethical Hacking",
    rhythm: "2 semaines en entreprise / 1 semaine à l'école",
    targetRole: "Analyste SOC Junior / Consultant Cybersécurité",
    skills: ["SIEM (Wazuh / Splunk)", "Linux & Réseaux TCP/IP", "Pentest Web (OWASP)", "Active Directory", "Wireshark / Nmap", "Python / Bash", "ISO 27001"],
    experiences: [
      {
        role: "Stagiaire Cybersécurité & Audit Réseau (4 mois)",
        company: "Aquitaine Cyber Défense",
        period: "2025",
        impact: "Déploiement d'un SIEM Wazuh sur 45 postes, rédaction de 12 règles de détection d'alertes et audits de vulnérabilités internes (Nmap / OpenVAS)."
      }
    ],
    projects: [
      "Lab SOC maison (Wazuh + pfSense + Active Directory) avec simulation d'attaques MITRE ATT&CK",
      "Top 3% Root-Me (catégories Réseau, Web-Serveur et Système)"
    ],
    aiSummary: "Profil Cybersécurité (Efrei Bordeaux) opérationnel sur l'analyse d'alertes SOC/SIEM, le durcissement Linux/AD et les audits réseau/web.",
    aiStrengths: [
      "Expérience terrain sur un vrai déploiement SIEM Wazuh et audit de vulnérabilités",
      "Maîtrise concrète des réseaux TCP/IP, Active Directory et scripting Python/Bash",
      "Culture défensive et offensive (MITRE ATT&CK, OWASP, Root-Me)"
    ],
    recommendedKeywords: ["cybersecurite", "analyste soc", "securite informatique", "pentest", "ingenieur securite"],
    aiScore: 94,
    cvText: "Théo Garnier — Bachelor 3 Cybersécurité à l'Efrei Bordeaux. Stage 4 mois chez Aquitaine Cyber Défense (déploiement SIEM Wazuh 45 postes, 12 règles de détection, audits OpenVAS/Nmap). Projets : Lab SOC Wazuh/pfSense/AD, Top 3% Root-Me. Compétences : SIEM, Linux, TCP/IP, OWASP, Active Directory, Python, Bash, ISO 27001."
  },
  {
    id: "demo-infra",
    badge: "Démo Support IT",
    sectorId: "infra",
    fullName: "Mehdi Karimi",
    email: "mehdi.karimi@demo-ttj.fr",
    phone: "+33 6 88 12 67 41",
    locations: "Bordeaux, Toulouse",
    school: "Lycée Saint-John Perse / BTS SIO SISR",
    degree: "Bachelor Administrateur Systèmes, Réseaux & Cloud",
    rhythm: "2 semaines en entreprise / 1 semaine à l'école",
    targetRole: "Technicien Support IT N2 / Admin Systèmes & Réseaux",
    skills: ["Support N1 / N2 & GLPI", "Windows Server & Active Directory", "Microsoft 365 & Intune", "VLAN / VPN / Stormshield", "Proxmox & VMware", "Linux Debian", "PowerShell"],
    experiences: [
      {
        role: "Technicien Support & Réseau (Stage 2 mois)",
        company: "Sud-Ouest Infogérance MSP",
        period: "2025",
        impact: "Traitement de 180+ tickets GLPI (N1/N2), migration de 60 postes vers Microsoft 365/Intune et scripts PowerShell d'automatisation de création de comptes AD."
      }
    ],
    projects: [
      "Infrastructure redondée Proxmox + Active Directory + pfSense + supervision Zabbix"
    ],
    aiSummary: "Profil Systèmes, Réseaux & Support IT (issu BTS SIO SISR) réactif en support N1/N2, administration Active Directory / M365 et virtualisation.",
    aiStrengths: [
      "180+ tickets résolus en contexte MSP multi-clients avec vraie culture SLA",
      "Double aisance support utilisateurs et administration Windows Server / M365 / Réseau",
      "Automatisation des tâches récurrentes en PowerShell et supervision Zabbix"
    ],
    recommendedKeywords: ["technicien support informatique", "administrateur systemes reseaux", "technicien reseau", "helpdesk", "infogerance"],
    aiScore: 92,
    cvText: "Mehdi Karimi — Bachelor Administrateur Systèmes, Réseaux & Cloud (après BTS SIO SISR). Stage MSP chez Sud-Ouest Infogérance (180+ tickets GLPI N1/N2, migration 60 postes M365/Intune, scripts PowerShell AD). Projets : Cluster Proxmox + AD + pfSense + Zabbix. Compétences : GLPI, Active Directory, M365, Intune, VLAN/VPN, VMware, Linux, PowerShell."
  },
  {
    id: "demo-marketing",
    badge: "Démo Marketing",
    sectorId: "marketing",
    fullName: "Camille Laurent",
    email: "camille.laurent@demo-ttj.fr",
    phone: "+33 6 42 18 90 12",
    locations: "Bordeaux, Paris",
    school: "KEDGE Business School Bordeaux",
    degree: "Master 1 Marketing Digital & Communication",
    rhythm: "3 semaines en entreprise / 1 semaine à l'école",
    targetRole: "Chargée de Marketing Digital & Acquisition",
    skills: ["SEO / SEA", "Meta & Google Ads", "Google Analytics 4", "Stratégie Social Media", "CRM Brevo", "Copywriting", "Canva & Figma", "Notion"],
    experiences: [
      {
        role: "Assistante Marketing Digital (Stage 6 mois)",
        company: "Maison Solène Cosmétiques",
        period: "2025",
        impact: "Refonte des campagnes Meta Ads (+38% de ROAS), calendrier éditorial Instagram/TikTok (+6 500 abonnés) et séquences CRM Brevo (+22% de réachat)."
      },
      {
        role: "Chargée de Communication Associative",
        company: "KEDGE Start-Up Forum",
        period: "2024 - 2025",
        impact: "Acquisition de 1 200 participants via LinkedIn Ads, relations presse locales et création de kits médias partenaires."
      }
    ],
    projects: [
      "Audit SEO complet & plan de contenu pour une marque DNVB bordelaise (+55% trafic organique en 4 mois)",
      "Création d'un tunnel d'acquisition lead-magnet + automation e-mail Brevo"
    ],
    aiSummary: "Profil Marketing Digital orienté résultats (KEDGE Bordeaux) combinant acquisition payante (Meta/Google Ads), SEO/contenu et fidélisation CRM.",
    aiStrengths: [
      "Double casquette créative (social media / brand) et analytique (GA4, ROAS, tunnels CRM)",
      "Résultats chiffrés concrets sur une marque e-commerce DNVB",
      "Opérationnelle immédiatement sur les outils d'acquisition et d'automatisation"
    ],
    recommendedKeywords: ["marketing digital", "growth marketing", "social media", "seo sea", "chef de projet marketing"],
    aiScore: 93,
    cvText: "Camille Laurent — Master 1 Marketing Digital & Communication à KEDGE Business School Bordeaux. Expériences : Stage 6 mois chez Maison Solène Cosmétiques (Meta Ads +38% ROAS, social media +6500 abonnés, CRM Brevo +22% réachat) ; Responsable Com KEDGE Start-Up Forum (1200 participants, LinkedIn Ads, RP). Projets : Audit SEO DNVB (+55% trafic), tunnel automation Brevo. Compétences : SEO/SEA, Meta Ads, Google Ads, GA4, Brevo, Copywriting, Figma, Canva."
  },
  {
    id: "demo-finance",
    badge: "Démo Finance",
    sectorId: "finance",
    fullName: "Lucas Mercier",
    email: "lucas.mercier@demo-ttj.fr",
    phone: "+33 6 71 23 44 89",
    locations: "Lyon, Paris",
    school: "IAE Lyon School of Management",
    degree: "Master 1 Finance & Contrôle de Gestion",
    rhythm: "2 semaines en entreprise / 1 semaine à l'école",
    targetRole: "Assistant Contrôleur de Gestion / Analyste Financier",
    skills: ["Excel Avancé / VBA", "Power BI", "Contrôle de Gestion", "Comptabilité Générale", "Reporting KPI", "Analyse Bilan & P&L", "Pennylane", "SAP"],
    experiences: [
      {
        role: "Assistant Contrôle de Gestion (Stage 5 mois)",
        company: "Groupe Alpin Distribution",
        period: "2025",
        impact: "Automatisation des reportings mensuels P&L sur Excel/Power BI (-40% de temps de clôture) et suivi budgétaire de 12 agences."
      },
      {
        role: "Collaborateur Comptable Junior (Stage 3 mois)",
        company: "Cabinet Fiduciaire Rhône-Alpes",
        period: "2024",
        impact: "Révision de dossiers PME, lettrage, déclarations de TVA et préparation de liasses fiscales sur Pennylane et Sage."
      }
    ],
    projects: [
      "Modèle de prévisionnel de trésorerie dynamique sous Excel & Power BI pour PME industrielle"
    ],
    aiSummary: "Profil Finance & Contrôle de Gestion (IAE Lyon) rigoureux, formé à la clôture mensuelle, au pilotage budgétaire et à l'automatisation Excel/Power BI.",
    aiStrengths: [
      "Double expérience en cabinet comptable et en contrôle de gestion opérationnel",
      "Maîtrise avancée Excel / VBA / Power BI pour fiabiliser les reportings",
      "Culture chiffre claire et orientée aide à la décision"
    ],
    recommendedKeywords: ["controle de gestion", "analyste financier", "comptable", "audit financier", "finance entreprise"],
    aiScore: 91,
    cvText: "Lucas Mercier — Master 1 Finance & Contrôle de Gestion à l'IAE Lyon. Expériences : Stage 5 mois Contrôle de Gestion chez Groupe Alpin Distribution (automatisation reportings P&L Excel/Power BI -40% temps de clôture, suivi budgétaire 12 agences) ; Stage 3 mois Cabinet Fiduciaire Rhône-Alpes (révision PME, TVA, Pennylane, Sage). Compétences : Excel VBA, Power BI, P&L, Trésorerie, Comptabilité, SAP."
  },
  {
    id: "demo-rh",
    badge: "Démo RH",
    sectorId: "rh",
    fullName: "Inès Benali",
    email: "ines.benali@demo-ttj.fr",
    phone: "+33 6 58 92 14 30",
    locations: "Paris, Bordeaux",
    school: "INSEEC Grande École",
    degree: "Master 1 Ressources Humaines & Talent Acquisition",
    rhythm: "3 jours en entreprise / 2 jours à l'école",
    targetRole: "Chargée de Recrutement & Développement RH",
    skills: ["Sourcing LinkedIn Recruiter", "Préqualification Candidats", "Onboarding", "Droit Social", "SIRH Lucca / PayFit", "Marque Employeur", "Gestion Formation"],
    experiences: [
      {
        role: "Chargée de Recrutement Junior (Stage 6 mois)",
        company: "TalentBridge Consulting",
        period: "2025",
        impact: "Sourcing et conduite de 85+ entretiens de préqualification, 14 recrutements finalisés sur des profils commerciaux et fonctions support."
      },
      {
        role: "Assistante RH (Stage 3 mois)",
        company: "Hôtel & Spa Les Quinconces",
        period: "2024",
        impact: "Rédaction de contrats, suivi des variables de paie sur PayFit et mise en place d'un livret d'onboarding réduisant le turnover d'essai."
      }
    ],
    projects: [
      "Déploiement d'une grille d'entretien structurée et scorecards de recrutement"
    ],
    aiSummary: "Profil RH & Recrutement (INSEEC) alliant sourcing proactif, excellente qualité d'entretien et rigueur sur l'administration du personnel (SIRH/PayFit).",
    aiStrengths: [
      "85+ entretiens menés et 14 recrutements closés en cabinet",
      "Aisance à la fois côté Talent Acquisition et côté Admin RH / Paie",
      "Sens aigu de l'expérience candidat et de la marque employeur"
    ],
    recommendedKeywords: ["charge de recrutement", "ressources humaines", "talent acquisition", "assistant rh", "gestionnaire paie"],
    aiScore: 92,
    cvText: "Inès Benali — Master 1 RH & Talent Acquisition à l'INSEEC. Expériences : Stage 6 mois Chargée de Recrutement chez TalentBridge Consulting (sourcing LinkedIn, 85+ entretiens, 14 placements) ; Stage 3 mois Assistante RH chez Hôtel & Spa Les Quinconces (contrats, paie PayFit, livret onboarding). Compétences : LinkedIn Recruiter, Entretiens, Droit Social, SIRH, PayFit, Marque Employeur."
  }
];

export const CAMPUS_PROFILES: DemoPersona[] = SECTOR_LIST.map((cfg,index)=>{
  const old=DEMO_PERSONAS.find(p=>p.sectorId===cfg.id);
  if(old)return {...old,email:cfg.id+"@demo.invalid",phone:""};
  const name=["Alex","Camille","Lou","Noa","Malo","Charlie","Sam","Léa","Jules","Alix","Robin","Éden","Sacha"][index];
  return {id:cfg.id,badge:cfg.shortLabel,sectorId:cfg.id,fullName:name+" Martin",email:cfg.id+"@demo.invalid",phone:"",
    locations:"Bordeaux, Paris",school:"EFREI",degree:cfg.label,rhythm:cfg.defaultRhythm,targetRole:cfg.roleExamples[0],
    skills:cfg.defaultSkills,experiences:[],projects:["Projet étudiant en "+cfg.shortLabel+" avec "+cfg.defaultSkills.slice(0,2).join(" et ")],
    aiSummary:"Profil fictif de démonstration",aiStrengths:cfg.defaultSkills.slice(0,3),recommendedKeywords:cfg.boardKeywords,
    aiScore:0,cvText:cfg.defaultSkills.join(", ")};
});
