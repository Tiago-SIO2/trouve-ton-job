import dns from "dns/promises";
import net from "net";

export interface EmailVerificationResult {
  mxValidated: boolean;
  mxHost: string;
  smtpStatus: "VALID_250" | "CATCH_ALL" | "BOUNCE_550" | "UNAVAILABLE";
  detail?: string;
}

const JUNK_LOCAL_PART_REGEX =
  /^(noreply|no-reply|donotreply|dpo|rgpd|gdpr|cnil|privacy|privacyteam|protection[._-]?donnees|donnees[._-]?personnelles|legal|juridique|security|abuse|webmaster|postmaster|hostmaster|mailer-daemon|facturation|billing|comptabilite|compta|support-technique|exemple|example|votrenom|nom|prenom|name|firstname|lastname|email|mail|test|loremipsum|press|presse|marketing|newsletter|notifications|alerts|sentry|exceptions)$/i;

const JUNK_DOMAIN_REGEX =
  /(sentry\.|wixpress\.com|wix\.com|wordpress\.com|webflow\.com|example\.|email\.fr$|email\.com$|domain\.|yourdomain\.|getalma\.eu|mailchimp\.com|sendgrid\.net|hubspot\.com|intercom\.io)/i;

const WEB_AGENCY_SITE_REGEX =
  /(agence web|agence digitale|studio digital|studio web|cr[eé]ation de site|cr[eé]ation de sites|d[eé]veloppement web|d[eé]veloppeur web|sites? web|sites? internet|site vitrine|e-commerce|boutique en ligne|wordpress|woocommerce|symfony|prestashop|shopify|laravel|drupal|webflow|next\.js|react|applications? web|refonte de site|int[eé]gration web)/i;

const ANTI_NON_WEB_SITE_REGEX =
  /(fastengo|visserie|r[eé]alit[eé] virtuelle|hypnose|hardware wallet|voiture d'occasion|int[eé]rim|dpo externalis[eé]|luxury 5 star|m[eé]dical|chirurg|clinique|sauvegarde|antivirus|d[eé]chet|transport de gaz|coop[eé]rative agricole)/i;

export const SCHOOL_OR_TRAINING_REGEX =
  /(\b2i\s*academy\b|\bacademy\b|\bacad[eé]mie\b|\b[eé]cole\b|\becole\b|\bbusiness\s+school\b|\bschool\b|\bed['’]?up\b|\binstitut\s+sup[eé]rieur\b|\bcfa\b|\bcampus\b|\bbootcamp\b|\bstudi\b|\bopenclassrooms\b|\bmydigitalschool\b|\bdoranco\b|\biscod\b|\bsimplon\b|\ble\s*wagon\b|\bwebforce3\b|\bepitech\b|\befrei\b|\besgi\b|\bhetic\b|\bynov\b|\bafpa\b|\bgreta\b|\bcesi\b|\bdiginamic\b|\bifocop\b|\bdawan\b|\borsys\b|\bcegos\b|\bnextadvance\b|\bhuman\s*booster\b|\bsup\s*de\s*vinci\b|\bwild\s*code\s*school\b|\bholberton\b|\beemi\b|\biris\b|\baurlom\b|\bisme\b|\bdigital\s*school\b|\binstitut\s+de\s+m[eé]tiers\b|\bcentre\s+de\s+formation\b|\borganisme\s+de\s+formation\b|\binstitut\s+de\s+formation\b|^formation\b|\bformation\s+(d[eé]velopp|concepteur|testeur|web|cda|tlo|rncp|certifiante|dipl[oô]mante)|\bbts\s+s\.?i\.?o\b|\bdwwm\b|\btitre\s+rncp\b|\bportes?\s+ouvertes\b|\bnos\s+campus\b|\bt[eé]l[eé]charger\s+la\s+brochure\b)/i;

export const NON_WEB_AGENCY_REGEX =
  /(\bblablacar\b|\bbrevo\b|\bsendinblue\b|\bscaleway\b|\bcontentsquare\b|\bwelcome to the jungle\b|\bwttj\b|\bdailymotion\b|\bhelloasso\b|\byousign\b|\bsellsy\b|\blyra\b|\binetum\b|\bsepteo\b|\bleboncoin\b|\bveepee\b|\bshowroompriv[eé]\b|\bcdiscount\b|\bback\s*market\b|\bmanomano\b|\bmirakl\b|\bqonto\b|\balan\b|\bpayfit\b|\bpennylane\b|\bbetclic\b|\bdeezer\b|\bubisoft\b|\bcultura\b|\blectra\b|\bdoctolib\b|e\.?leclerc|\bleclerc\b|\bcarrefour\b|\bauchan\b|\blidl\b|\bintermarch[eé]\b|\bsyst[eè]me u\b|\bsuper u\b|\bhyper u\b|\bmonoprix\b|\bfranprix\b|\bfnac\b|\bdarty\b|\bboulanger\b|\bleroy merlin\b|\bcastorama\b|\bikea\b|\bdecathlon\b|\bmcdonald|\bburger king\b|\bkfc\b|\bstarbucks\b|\bsodexo\b|\belior\b|\bveolia\b|\bsuez\b|\bengie\b|\bedf\b|\bla poste\b|\bsncf\b|\bratp\b|\bkeolis\b|\btotalenergies\b)/i;

export function isSchoolOrTrainingOffer(text: string): boolean {
  if (!text) return false;
  return SCHOOL_OR_TRAINING_REGEX.test(text);
}

export function isSchoolOrTrainingWebsiteHtml(html: string): boolean {
  if (!html) return false;
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 18000);
  if (
    /(\bl['’]école\b|\bnos campus\b|\bportes ouvertes\b|\btélécharger la brochure\b|\bcentre de formation\b|\borganisme de formation\b|\bformation\s+dwwm\b|\badmissions\b.*\bformations\b)/i.test(
      text
    )
  ) {
    return true;
  }
  return false;
}

const TECH_OR_WEB_SITE_REGEX =
  /(agence web|agence digitale|studio digital|studio web|cr[eé]ation de site|d[eé]veloppement web|d[eé]veloppeur|sites? web|sites? internet|e-commerce|wordpress|woocommerce|symfony|prestashop|shopify|laravel|drupal|webflow|next\.js|react|vue\.js|angular|node\.js|typescript|python|php\b|logiciel|saas\b|plateforme|application\s*(web|mobile|m[eé]tier)|cloud\b|api\b|data\b|intelligence artificielle|num[eé]rique|digital|informatique|ing[eé]nierie|tech\b|startup|solution\s*(web|logicielle|digitale|num[eé]rique))/i;

export function isRealTechOrWebWebsite(html: string): boolean {
  if (!html) return false;
  if (isSchoolOrTrainingWebsiteHtml(html)) return false;
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 18000);
  if (!TECH_OR_WEB_SITE_REGEX.test(text)) return false;
  if (
    ANTI_NON_WEB_SITE_REGEX.test(text) &&
    !/(agence web|d[eé]veloppement web|logiciel|saas|wordpress|symfony|react|plateforme)/i.test(text)
  ) {
    return false;
  }
  return true;
}

export type WebSubSector =
  | "Agence Web"
  | "E-Commerce & CMS"
  | "Studio Digital"
  | "SaaS & Produit Web"
  | "App Web Sur-Mesure";

export interface WebCompanyClassification {
  isValidWebCompany: boolean;
  subSector: WebSubSector;
  sectorLabel: string;
  detectedTags: string[];
  suggestedAltTitle: string;
  suggestedStageTitle: string;
}

const STRICT_OFFLINE_NON_WEB_REGEX =
  /(\bcabinet\s+d['’]avocats?\b|\bexpert[- ]comptable\b|\bcommissaire\s+aux\s+comptes\b|\bagence\s+immobili[eè]re\b|\btransaction\s+immobili[eè]re\b|\bcabinet\s+de\s+recrutement\b|\bagence\s+d['’]int[eé]rim\b|\btravail\s+temporaire\b|\bnettoyage\s+industriel\b|\bplomberie\b|\bma[cç]onnerie\b|\btransport\s+routier\b|\bauto[- ][eé]cole\b|\bimprimerie\s+offset\b)/i;

/**
 * Analyse le HTML réel d'une entreprise pour vérifier qu'il s'agit bien d'une Agence Web,
 * d'un Studio Digital, d'un spécialiste E-Commerce ou d'une Entreprise Web / SaaS,
 * et extrait automatiquement sa vraie stack technique et son sous-secteur.
 */
export function classifyWebCompanyFromHtml(html: string): WebCompanyClassification {
  const empty: WebCompanyClassification = {
    isValidWebCompany: false,
    subSector: "Agence Web",
    sectorLabel: "Agence Web & Développement Web",
    detectedTags: [],
    suggestedAltTitle: "Alternant Développeur Web Full-Stack",
    suggestedStageTitle: "Stage Développeur Web Full-Stack"
  };

  if (!html || isSchoolOrTrainingWebsiteHtml(html)) return empty;

  const rawSlice = html.slice(0, 45000);
  const text = rawSlice
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 22000);

  if (STRICT_OFFLINE_NON_WEB_REGEX.test(text)) return empty;
  if (
    ANTI_NON_WEB_SITE_REGEX.test(text) &&
    !/(agence\s*web|cr[eé]ation\s+de\s+site|d[eé]veloppement\s+web|wordpress|symfony|shopify|prestashop|saas|application\s+web)/i.test(
      text
    )
  ) {
    return empty;
  }

  const hasAgencySignal =
    /(agence\s+web|agence\s+digitale|agence\s+num[eé]rique|cr[eé]ation\s+de\s+sites?\s*(internet|web)?|refonte\s+de\s+site|site\s+vitrine|agence\s+wordpress|agence\s+webmarketing\s+&\s+web|conception\s+de\s+sites)/i.test(
      text
    );
  const hasStudioSignal =
    /(studio\s+digital|studio\s+web|studio\s+cr[eé]atif|studio\s+de\s+cr[eé]ation\s+digitale|creative\s+studio|digital\s+studio|ux\s*\/?\s*ui|design\s+system|exp[eé]rience\s+digitale|web\s+design\s+&\s+d[eé]veloppement|product\s+studio)/i.test(
      text
    );
  const hasEcommerceSignal =
    /(agence\s+e-?commerce|site\s+e-?commerce|boutique\s+en\s+ligne|shopify\s+partner|agence\s+shopify|agence\s+prestashop|woocommerce|magento|sylius|commerce\s+connect[eé]|paiement\s+en\s+ligne)/i.test(
      text
    );
  const hasSaasOrWebProductSignal =
    /(\bsaas\b|[eé]diteur\s+de\s+logiciels?|plateforme\s+web|application\s+saas|notre\s+plateforme|outil\s+en\s+ligne|api\s+rest|solution\s+cloud|intelligence\s+artificielle|automatisation\s+de\s+flux|webapp)/i.test(
      text
    );
  const hasCustomDevSignal =
    /(d[eé]veloppement\s+web|d[eé]veloppement\s+sur[- ]mesure|applications?\s+web|applications?\s+m[eé]tiers?|d[eé]veloppement\s+full[- ]?stack|ing[eé]nierie\s+logicielle|architecture\s+web|d[eé]veloppeurs?\s+web)/i.test(
      text
    );

  if (
    !hasAgencySignal &&
    !hasStudioSignal &&
    !hasEcommerceSignal &&
    !hasSaasOrWebProductSignal &&
    !hasCustomDevSignal
  ) {
    return empty;
  }

  // Détection réelle des technos présentes dans le texte ou les signatures techniques du DOM
  const stack: string[] = [];
  if (/\bsymfony\b/i.test(text)) stack.push("Symfony");
  if (/\blaravel\b/i.test(text)) stack.push("Laravel");
  if (/\bphp\b/i.test(text) || stack.includes("Symfony") || stack.includes("Laravel")) stack.push("PHP");
  if (/\bwordpress\b/i.test(text) || /wp-content|wp-includes/i.test(rawSlice)) stack.push("WordPress");
  if (/\bwoocommerce\b/i.test(text) || /woocommerce/i.test(rawSlice)) stack.push("WooCommerce");
  if (/\bshopify\b/i.test(text) || /cdn\.shopify\.com/i.test(rawSlice)) stack.push("Shopify");
  if (/\bprestashop\b/i.test(text) || /prestashop/i.test(rawSlice)) stack.push("PrestaShop");
  if (/\bwebflow\b/i.test(text) || /webflow\.com/i.test(rawSlice)) stack.push("Webflow");
  if (/\bdrupal\b/i.test(text)) stack.push("Drupal");
  if (/\bnext\.?js\b/i.test(text) || /\/_next\/static/i.test(rawSlice)) stack.push("Next.js");
  if (/\breact\b/i.test(text) || stack.includes("Next.js")) stack.push("React");
  if (/\bvue\.?js\b|\bnuxt\b/i.test(text) || /\/_nuxt\//i.test(rawSlice)) stack.push("Vue.js");
  if (/\btypescript\b/i.test(text)) stack.push("TypeScript");
  if (/\bnode\.?js\b/i.test(text)) stack.push("Node.js");
  if (/\bpython\b/i.test(text)) stack.push("Python");
  if (/\b(ia|intelligence artificielle|openai|llm)\b/i.test(text)) stack.push("IA");
  if (/\b(api|graphql|rest)\b/i.test(text)) stack.push("API REST");

  // Détermination du sous-secteur principal (bien réparti et fidèle à l'ADN réel du site)
  let subSector: WebSubSector = "Agence Web";
  let sectorLabel = "Agence Web & Création Sur-Mesure";
  let suggestedAltTitle = "Alternant Développeur Web Full-Stack en Agence Web";
  let suggestedStageTitle = "Stage Développeur Web Full-Stack — Agence Web Bordeaux";

  if (
    hasEcommerceSignal &&
    (stack.includes("Shopify") || stack.includes("PrestaShop") || stack.includes("WooCommerce") || /e-?commerce/i.test(text))
  ) {
    subSector = "E-Commerce & CMS";
    sectorLabel = "Agence & Studio E-Commerce / Web";
    const ecomStack = stack.filter((s) => ["Shopify", "PrestaShop", "WooCommerce", "WordPress", "Symfony", "PHP"].includes(s)).slice(0, 3);
    const suffix = ecomStack.length > 0 ? ` (${ecomStack.join(" / ")})` : " (WordPress / PrestaShop / PHP)";
    suggestedAltTitle = `Alternant Développeur Web & E-Commerce${suffix}`;
    suggestedStageTitle = `Stage Développeur Web & E-Commerce${suffix}`;
  } else if (hasStudioSignal && !hasSaasOrWebProductSignal) {
    subSector = "Studio Digital";
    sectorLabel = "Studio Digital, UX/UI & Web Interactif";
    const studioStack = stack.filter((s) => ["React", "Next.js", "Vue.js", "WordPress", "Webflow", "TypeScript", "Symfony"].includes(s)).slice(0, 3);
    const suffix = studioStack.length > 0 ? ` (${studioStack.join(" / ")})` : " (JavaScript / React / CMS)";
    suggestedAltTitle = `Alternant Développeur Web Créatif & Full-Stack — Studio Digital${suffix}`;
    suggestedStageTitle = `Stage Développeur Web — Studio Digital & Créatif${suffix}`;
  } else if (hasSaasOrWebProductSignal && !hasAgencySignal) {
    subSector = "SaaS & Produit Web";
    sectorLabel = "Entreprise Web, Plateforme SaaS & Produit Digital";
    const saasStack = stack.filter((s) => ["React", "Next.js", "TypeScript", "Node.js", "Symfony", "PHP", "Python", "IA", "API REST"].includes(s)).slice(0, 3);
    const suffix = saasStack.length > 0 ? ` (${saasStack.join(" / ")})` : " (Full-Stack / API / SQL)";
    suggestedAltTitle = `Alternant Développeur Web Full-Stack — Entreprise Web & SaaS${suffix}`;
    suggestedStageTitle = `Stage Développeur Web Full-Stack — Entreprise Web & SaaS${suffix}`;
  } else if (hasAgencySignal) {
    subSector = "Agence Web";
    sectorLabel = "Agence Web & Développement Digital";
    const agStack = stack.filter((s) => ["Symfony", "PHP", "WordPress", "Laravel", "React", "Next.js", "Vue.js", "Webflow"].includes(s)).slice(0, 3);
    const suffix = agStack.length > 0 ? ` (${agStack.join(" / ")})` : " (PHP / Symfony / WordPress / JS)";
    suggestedAltTitle = `Alternant Développeur Web Full-Stack en Agence Web${suffix}`;
    suggestedStageTitle = `Stage Développeur Web Full-Stack en Agence Web${suffix}`;
  } else {
    subSector = "App Web Sur-Mesure";
    sectorLabel = "Entreprise de Développement d'Applications Web Sur-Mesure";
    const devStack = stack.filter((s) => ["Symfony", "Laravel", "PHP", "React", "Next.js", "Vue.js", "TypeScript", "Python"].includes(s)).slice(0, 3);
    const suffix = devStack.length > 0 ? ` (${devStack.join(" / ")})` : " (Symfony / JavaScript / SQL)";
    suggestedAltTitle = `Alternant Développeur d'Applications Web Sur-Mesure${suffix}`;
    suggestedStageTitle = `Stage Développeur d'Applications Web Sur-Mesure${suffix}`;
  }

  const baseFallbacks =
    subSector === "E-Commerce & CMS"
      ? ["E-Commerce", "Agence Web", "PHP", "JavaScript", "SQL"]
      : subSector === "Studio Digital"
      ? ["Studio Digital", "Agence Web", "JavaScript", "React", "HTML/CSS"]
      : subSector === "SaaS & Produit Web"
      ? ["SaaS Web", "Entreprise Web", "JavaScript", "API REST", "SQL"]
      : subSector === "App Web Sur-Mesure"
      ? ["App Web Sur-Mesure", "Entreprise Web", "PHP", "Symfony", "JavaScript", "SQL"]
      : ["Agence Web", "PHP", "Symfony", "WordPress", "JavaScript", "SQL"];

  const detectedTags = Array.from(new Set([subSector, ...stack, ...baseFallbacks])).slice(0, 7);

  return {
    isValidWebCompany: true,
    subSector,
    sectorLabel,
    detectedTags,
    suggestedAltTitle,
    suggestedStageTitle
  };
}

export function isRealWebAgencyWebsite(html: string): boolean {
  if (!html) return false;
  if (isSchoolOrTrainingWebsiteHtml(html)) return false;
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 18000);
  if (!WEB_AGENCY_SITE_REGEX.test(text)) return false;
  if (
    ANTI_NON_WEB_SITE_REGEX.test(text) &&
    !/(agence web|cr[eé]ation de site|d[eé]veloppement web|wordpress|symfony)/i.test(text)
  ) {
    return false;
  }
  return true;
}

export function decodeCloudflareEmail(hex: string): string | null {
  try {
    if (!hex || hex.length < 4) return null;
    const key = parseInt(hex.slice(0, 2), 16);
    if (Number.isNaN(key)) return null;
    let out = "";
    for (let i = 2; i < hex.length; i += 2) {
      const byte = parseInt(hex.slice(i, i + 2), 16);
      if (Number.isNaN(byte)) return null;
      out += String.fromCharCode(byte ^ key);
    }
    return out.includes("@") ? out.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

export function getRegistrableRoot(domain: string): string {
  const clean = domain.toLowerCase().trim().replace(/^www\./, "");
  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) return clean;
  return parts.slice(-2).join(".");
}

export function isCleanCandidateEmail(email: string, targetDomain?: string): boolean {
  const clean = email.trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(clean)) return false;
  if (/\.(png|jpg|jpeg|svg|gif|webp|css|js|pdf|woff2?)$/i.test(clean)) return false;

  const [localPart, emailDomain] = clean.split("@");
  if (!localPart || !emailDomain) return false;
  if (localPart.length > 40 || /^[0-9a-f]{20,}$/i.test(localPart)) return false;
  if (JUNK_LOCAL_PART_REGEX.test(localPart)) return false;
  if (/^gdpr[_-]/i.test(localPart)) return false;
  if (JUNK_DOMAIN_REGEX.test(emailDomain)) return false;

  if (targetDomain) {
    const cleanTarget = targetDomain.toLowerCase().trim().replace(/^www\./, "");
    const targetName = getRegistrableRoot(cleanTarget).split(".")[0];
    const emailName = getRegistrableRoot(emailDomain).split(".")[0];
    const isPersonalWebmail = /^(gmail\.com|orange\.fr|wanadoo\.fr|yahoo\.fr|free\.fr|outlook\.fr|outlook\.com|hotmail\.fr)$/i.test(
      emailDomain
    );
    // Doit correspondre au domaine cible (ou même nom de marque/racine) ou être une boîte directe de commerce local
    if (
      emailDomain !== cleanTarget &&
      !emailDomain.endsWith(`.${cleanTarget}`) &&
      emailName !== targetName &&
      !isPersonalWebmail
    ) {
      return false;
    }
  }

  return true;
}

export function extractCleanEmailsFromHtml(html: string, targetDomain?: string): string[] {
  const withoutPlaceholders = html
    .replace(/placeholder=["'][^"']*["']/gi, "")
    .replace(/&#64;|\[at\]|\(at\)/gi, "@");

  const rawSet = new Set<string>();

  // 1. Liens mailto:
  for (const m of Array.from(withoutPlaceholders.matchAll(/mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi))) {
    if (m[1]) rawSet.add(m[1].toLowerCase().split("?")[0]);
  }

  // 2. Décodage Cloudflare data-cfemail
  for (const m of Array.from(withoutPlaceholders.matchAll(/data-cfemail=["']([0-9a-fA-F]+)["']/gi))) {
    const decoded = decodeCloudflareEmail(m[1]);
    if (decoded) rawSet.add(decoded);
  }

  // 3. Occurrences texte brut
  for (const m of withoutPlaceholders.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []) {
    rawSet.add(m.toLowerCase());
  }

  return Array.from(rawSet).filter((e) => isCleanCandidateEmail(e, targetDomain));
}

async function probeSmtpRcpt(host: string, email: string): Promise<{ status: "250" | "550" | "OTHER"; detail: string }> {
  // Sur Vercel Serverless, le port TCP 25 sortant est bloqué par le pare-feu cloud :
  // éviter d'attendre inutilement un timeout de plusieurs secondes.
  if (process.env.VERCEL === "1") {
    return { status: "OTHER", detail: "serverless_port25_skipped" };
  }
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port: 25, timeout: 1100 });
    let step = 0;
    let buf = "";
    let done = false;

    const finish = (status: "250" | "550" | "OTHER", detail: string) => {
      if (done) return;
      done = true;
      try {
        socket.destroy();
      } catch {
        // Ignore
      }
      resolve({ status, detail });
    };

    socket.on("timeout", () => finish("OTHER", "timeout"));
    socket.on("error", (err) => finish("OTHER", err.message));
    socket.on("close", () => finish("OTHER", "closed"));
    socket.on("data", (chunk) => {
      buf += chunk.toString();
      const lines = buf.split(/\r?\n/).filter(Boolean);
      const last = lines[lines.length - 1] || "";
      if (!/^\d{3} /.test(last)) return;
      const code = parseInt(last.slice(0, 3), 10);

      if (step === 0 && code === 220) {
        step = 1;
        socket.write("EHLO trouvetonjob.fr\r\n");
      } else if (step === 1 && code >= 200 && code < 400) {
        step = 2;
        socket.write("MAIL FROM:<verify@trouvetonjob.fr>\r\n");
      } else if (step === 2 && code >= 200 && code < 400) {
        step = 3;
        socket.write(`RCPT TO:<${email}>\r\n`);
      } else if (step === 3) {
        socket.write("QUIT\r\n");
        if (code >= 200 && code < 300) {
          finish("250", last);
        } else if (
          code >= 500 &&
          !/(reverse hostname|abusix|client host rejected|antispam|spamhaus|blocklist|ptr)/i.test(last)
        ) {
          finish("550", last);
        } else {
          finish("OTHER", last);
        }
      } else {
        finish("OTHER", last);
      }
    });
  });
}

export async function verifyMxAndSmtp(email: string): Promise<EmailVerificationResult> {
  const clean = email.trim().toLowerCase();
  const domain = clean.split("@")[1];
  if (!domain) {
    return { mxValidated: false, mxHost: "", smtpStatus: "UNAVAILABLE" };
  }

  let mxHost = "";
  try {
    const mx = await dns.resolveMx(domain);
    if (!mx || mx.length === 0) {
      return { mxValidated: false, mxHost: "", smtpStatus: "UNAVAILABLE", detail: "NO_MX" };
    }
    mx.sort((a, b) => a.priority - b.priority);
    mxHost = mx[0].exchange;
  } catch {
    return { mxValidated: false, mxHost: "", smtpStatus: "UNAVAILABLE", detail: "NO_MX" };
  }

  const probe = await probeSmtpRcpt(mxHost, clean);
  if (probe.status === "550") {
    return { mxValidated: true, mxHost, smtpStatus: "BOUNCE_550", detail: probe.detail };
  }
  if (probe.status === "250") {
    const catchAllProbe = await probeSmtpRcpt(mxHost, `zxq_nonexistent_98123@${domain}`);
    if (catchAllProbe.status === "250") {
      return { mxValidated: true, mxHost, smtpStatus: "CATCH_ALL", detail: probe.detail };
    }
    return { mxValidated: true, mxHost, smtpStatus: "VALID_250", detail: probe.detail };
  }

  return { mxValidated: true, mxHost, smtpStatus: "UNAVAILABLE", detail: probe.detail };
}

export async function scrapeVerifiedEmailsFromDomain(
  domain: string,
  extraPaths: string[] = []
): Promise<{ emails: string[]; careerUrl?: string; sourceUrl?: string }> {
  const cleanDom = domain.toLowerCase().trim().replace(/^www\./, "");
  const paths = Array.from(
    new Set(["", "/contact", "/recrutement", "/carrieres", "/nous-rejoindre", "/mentions-legales", ...extraPaths])
  );
  const urls = paths.flatMap((p) => [`https://${cleanDom}${p}`, `https://www.${cleanDom}${p}`]).slice(0, 10);

  const pages = await Promise.all(
    urls.map(async (url) => {
      try {
        const res = await fetch(url, {
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36" },
          signal: AbortSignal.timeout(2200)
        });
        if (!res.ok) return null;
        return { url, html: await res.text() };
      } catch {
        return null;
      }
    })
  );

  const found = new Set<string>();
  let careerUrl: string | undefined;
  let sourceUrl: string | undefined;

  for (const page of pages) {
    if (!page) continue;
    if (!careerUrl) {
      const m = page.html.match(
        /href=["']((?:https?:\/\/[^"']+|\/[^"']*)(?:recrutement|carriere|carrieres|jobs|rejoindre|alternance|careers)[^"']*)["']/i
      );
      if (m && m[1]) {
        careerUrl = m[1].startsWith("http")
          ? m[1]
          : `https://${cleanDom}${m[1].startsWith("/") ? "" : "/"}${m[1]}`;
      }
    }
    const extracted = extractCleanEmailsFromHtml(page.html, cleanDom);
    for (const em of extracted) {
      if (!found.has(em)) {
        found.add(em);
        if (!sourceUrl) sourceUrl = page.url;
      }
    }
  }

  return { emails: Array.from(found), careerUrl, sourceUrl };
}
