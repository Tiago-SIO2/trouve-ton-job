import { NextResponse } from "next/server";
import dns from "dns/promises";
import { scrapeVerifiedEmailsFromDomain, verifyMxAndSmtp } from "@/lib/email-verifier";

interface ScoredEmail {
  email: string;
  score: number;
  label: string;
  tier: "DIRECT_STORE" | "RECRUITMENT" | "GENERAL";
  verified?: boolean;
  isRecommended?: boolean;
}

const KNOWN_PORTALS_AND_CONTACTS: Record<
  string,
  { domain: string; directEmail?: string; portalUrl?: string; label: string }
> = {
  ugc: {
    domain: "ugc.fr",
    directEmail: "recrute@ugc.fr",
    portalUrl: "https://www.ugc.fr/politique-rh-groupe-ugc.html",
    label: "Recrutement & Exploitation UGC"
  },
  starbucks: {
    domain: "starbucks.fr",
    directEmail: "recrutement@starbucks.fr",
    portalUrl: "https://jobs.starbucks.fr/fr/",
    label: "Recrutement Starbucks France"
  },
  cgr: {
    domain: "cgrcinemas.fr",
    directEmail: "contact@cgrcinemas.fr",
    label: "Direction Cinémas CGR"
  },
  mcdonald: {
    domain: "mcdonalds.fr",
    portalUrl: "https://www.mcdonalds-recrute.fr/",
    label: "Portail Recrutement McDonald's"
  },
  "burger king": {
    domain: "burgerking.fr",
    portalUrl: "https://www.burgerking.fr/rejoindre-nous",
    label: "Portail Recrutement Burger King"
  },
  "five guys": {
    domain: "fiveguys.fr",
    portalUrl: "https://www.fiveguys.fr/carrieres",
    label: "Portail Carrières Five Guys"
  },
  ikea: {
    domain: "ikea.com",
    portalUrl: "https://jobs.ikea.com/fr",
    label: "Portail Carrières IKEA (Candidature en ligne)"
  },
  decathlon: {
    domain: "decathlon.fr",
    portalUrl: "https://recrutement.decathlon.fr/",
    label: "Portail Recrutement Decathlon"
  },
  fnac: {
    domain: "fnacdarty.com",
    portalUrl: "https://recrutement.fnacdarty.com/",
    label: "Portail Carrières Fnac Darty"
  },
  "leroy merlin": {
    domain: "leroymerlin.fr",
    portalUrl: "https://recrutement.leroymerlin.fr/",
    label: "Portail Recrutement Leroy Merlin"
  },
  monoprix: {
    domain: "monoprix.fr",
    portalUrl: "https://recrutement.monoprix.fr/",
    label: "Portail Recrutement Monoprix"
  },
  carrefour: {
    domain: "carrefour.com",
    portalUrl: "https://recrute.carrefour.fr/",
    label: "Portail Recrutement Carrefour"
  },
  paul: {
    domain: "paul.fr",
    directEmail: "recrutement@paul.fr",
    portalUrl: "https://www.paul.fr/recrutement",
    label: "Réseau Boulangerie Paul"
  },
  columbus: {
    domain: "columbuscafe.com",
    directEmail: "recrutement@columbuscafe.com",
    portalUrl: "https://www.columbuscafe.com/recrutement/",
    label: "Responsable Columbus Café"
  },
  ubisoft: {
    domain: "ubisoft.com",
    portalUrl: "https://www.ubisoft.com/fr-fr/company/careers",
    label: "Portail Carrières Ubisoft (ATS officiel)"
  },
  mirakl: {
    domain: "mirakl.com",
    portalUrl: "https://www.mirakl.com/fr/carrieres",
    label: "Portail Carrières Mirakl"
  },
  ekino: {
    domain: "ekino.fr",
    directEmail: "contact@ekino.fr",
    portalUrl: "https://www.ekino.fr/carrieres",
    label: "Contact & Portail Carrières Ekino"
  },
  doctolib: {
    domain: "doctolib.fr",
    portalUrl: "https://about.doctolib.fr/carrieres/",
    label: "Portail Carrières Doctolib"
  },
  qonto: {
    domain: "qonto.com",
    portalUrl: "https://qonto.com/fr/careers",
    label: "Portail Carrières Qonto"
  },
  payfit: {
    domain: "payfit.com",
    portalUrl: "https://www.payfit.com/fr/carrieres/",
    label: "Portail Carrières PayFit"
  },
  backmarket: {
    domain: "backmarket.com",
    portalUrl: "https://www.backmarket.fr/fr-fr/careers",
    label: "Portail Carrières Back Market"
  },
  manomano: {
    domain: "manomano.com",
    portalUrl: "https://www.manomano.fr/carrieres",
    label: "Portail Carrières ManoMano"
  }
};

function cleanDomainString(input: string): string {
  let d = input.trim().toLowerCase();
  d = d.replace(/^(https?:\/\/)?(www\.)?/, "");
  d = d.split("/")[0].split("?")[0].split("#")[0];
  return d;
}

export async function POST(req: Request) {
  try {
    const { company, domain: rawDomain, role } = await req.json();

    if (!company && !rawDomain) {
      return NextResponse.json(
        { error: "Veuillez renseigner le nom de l'entreprise ou son site internet." },
        { status: 400 }
      );
    }

    const compName = (company || "").trim();
    const targetRole = role?.trim() || "Alternant / Candidat";

    // 1. Détection du domaine & portail connu
    let domain = rawDomain ? cleanDomainString(rawDomain) : "";
    let matchedKnown: { domain: string; directEmail?: string; portalUrl?: string; label: string } | null = null;

    const compLower = compName.toLowerCase();
    for (const [key, entry] of Object.entries(KNOWN_PORTALS_AND_CONTACTS)) {
      if (compLower.includes(key) || (domain && domain.includes(entry.domain))) {
        matchedKnown = entry;
        if (!domain) domain = entry.domain;
        break;
      }
    }

    if (!domain) {
      const slug = compName
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]/g, "");
      domain = `${slug}.fr`;
    }

    // 2. Vérification DNS MX réelle du domaine
    let mxValidated = false;
    let mxHost = "";
    try {
      const mxRecords = await dns.resolveMx(domain);
      if (mxRecords && mxRecords.length > 0) {
        mxRecords.sort((a, b) => a.priority - b.priority);
        mxValidated = true;
        mxHost = mxRecords[0].exchange;
      }
    } catch {
      mxValidated = false;
    }

    // 3. Scraping approfondi du site officiel (contact, recrutement, carrières, mentions légales, cfemail)
    const scrapeRes = await scrapeVerifiedEmailsFromDomain(domain);
    const scrapedSet = new Set(scrapeRes.emails);
    const careerUrl = matchedKnown?.portalUrl || scrapeRes.careerUrl;

    // 4. Construction des pistes candidates + test SMTP RCPT TO pour éliminer les adresses 550 introuvables
    const rawPool: Array<{
      email: string;
      fromSite: boolean;
      fromKnown: boolean;
      tier: ScoredEmail["tier"];
      baseLabel: string;
    }> = [];

    for (const em of Array.from(scrapedSet)) {
      const tier: ScoredEmail["tier"] = /^(recrut|rh|jobs|talent|career)/i.test(em)
        ? "RECRUITMENT"
        : /^(direction|manager|cto)/i.test(em)
        ? "DIRECT_STORE"
        : "GENERAL";
      rawPool.push({
        email: em,
        fromSite: true,
        fromKnown: false,
        tier,
        baseLabel:
          tier === "RECRUITMENT"
            ? "E-mail Recrutement publié sur le site officiel"
            : "E-mail officiel extrait du site"
      });
    }

    if (matchedKnown?.directEmail && !scrapedSet.has(matchedKnown.directEmail)) {
      rawPool.push({
        email: matchedKnown.directEmail,
        fromSite: false,
        fromKnown: true,
        tier: "RECRUITMENT",
        baseLabel: matchedKnown.label
      });
    }

    // Patterns génériques uniquement si le domaine a un MX actif
    if (mxValidated) {
      const genericGuesses: Array<{ email: string; tier: ScoredEmail["tier"]; label: string }> = [
        { email: `recrutement@${domain}`, tier: "RECRUITMENT", label: "Service Recrutement (hypothèse)" },
        { email: `jobs@${domain}`, tier: "RECRUITMENT", label: "Talent / Jobs (hypothèse)" },
        { email: `contact@${domain}`, tier: "GENERAL", label: "Contact général (hypothèse)" }
      ];
      for (const g of genericGuesses) {
        if (!rawPool.some((p) => p.email === g.email)) {
          rawPool.push({
            email: g.email,
            fromSite: false,
            fromKnown: false,
            tier: g.tier,
            baseLabel: g.label
          });
        }
      }
    }

    const checked = await Promise.all(
      rawPool.map(async (item) => {
        const verification = await verifyMxAndSmtp(item.email);
        return { ...item, verification };
      })
    );

    const candidates: ScoredEmail[] = [];
    for (const item of checked) {
      // Rejeter catégoriquement toute adresse dont le serveur SMTP répond 550 (introuvable / refusée) ou sans MX
      if (!item.verification.mxValidated || item.verification.smtpStatus === "BOUNCE_550") {
        continue;
      }

      const isConfirmed250 = item.verification.smtpStatus === "VALID_250";
      const isVerified = item.fromSite || item.fromKnown || isConfirmed250;

      // Ne pas proposer d'hypothèse non vérifiée si on sait que l'entreprise passe par un portail carrières ATS ou qu'on a déjà des e-mails vérifiés
      if (!isVerified && (matchedKnown?.portalUrl || scrapedSet.size > 0)) {
        continue;
      }

      let score = 58;
      let label = item.baseLabel;
      if (item.fromSite && isConfirmed250) {
        score = 99;
        label = `${item.baseLabel} (Vérifié SMTP)`;
      } else if (item.fromSite) {
        score = item.tier === "RECRUITMENT" ? 96 : 92;
      } else if (isConfirmed250) {
        score = item.tier === "RECRUITMENT" ? 94 : 88;
        label = item.baseLabel.replace(" (hypothèse)", " (Vérifié SMTP)");
      } else if (item.fromKnown) {
        score = 90;
      } else {
        score = item.tier === "RECRUITMENT" ? 64 : 56;
        label = `${item.baseLabel} — non confirmé sur le site`;
      }

      candidates.push({
        email: item.email,
        score,
        label,
        tier: item.tier,
        verified: isVerified
      });
    }

    candidates.sort((a, b) => b.score - a.score);
    if (candidates.length > 0 && candidates[0].verified) {
      candidates[0].isRecommended = true;
    }

    const bestEmail = candidates.find((c) => c.verified)?.email || "";

    const coverLetter = `Bonjour Madame, Monsieur,\n\nActuellement étudiant et à la recherche d'un poste de ${targetRole} chez ${compName}, je vous adresse ma candidature avec grand enthousiasme.\n\nDynamique, sérieux et doté d'un excellent sens du contact et de la rigueur technique, je m'adapte rapidement à vos outils et méthodes de travail.\n\nJe reste à votre entière disposition pour un premier échange.\n\nBien cordialement,`;

    return NextResponse.json({
      success: true,
      company: compName,
      domain,
      mxValidated,
      mxHost: mxHost || (mxValidated ? `MX @${domain}` : "Domaine sans MX / Non vérifié"),
      bestEmail,
      careerUrl,
      candidates,
      coverLetter
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Erreur lors de la détection d'e-mail." },
      { status: 500 }
    );
  }
}
