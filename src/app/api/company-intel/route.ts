import { NextResponse } from "next/server";
import { CompanyWebsiteIntel, Offer, UserProfile } from "@/lib/types";
import { getSectorConfig } from "@/lib/sectors";
import { checkAndConsumeQuota } from "@/lib/quotas";
import { computeCvMatch } from "@/lib/letter";

export const maxDuration = 30;

const BLOCKED_PORTAL_DOMAINS = new Set([
  "francetravail.fr",
  "hellowork.com",
  "indeed.com",
  "indeed.fr",
  "welcometothejungle.com",
  "linkedin.com",
  "labonnealternance.apprentissage.beta.gouv.fr",
  "annonce-externe.fr",
  "gmail.com",
  "outlook.com",
  "yahoo.fr",
  "orange.fr",
  "wanadoo.fr",
  "free.fr",
  "sfr.fr",
  "laposte.net"
]);

function normalizeDomain(rawDomain?: string, email?: string): string {
  let d = (rawDomain || "").trim().toLowerCase();
  d = d.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].split("?")[0].trim();
  if ((!d || BLOCKED_PORTAL_DOMAINS.has(d)) && email && email.includes("@")) {
    const fromEmail = email.split("@")[1]?.trim().toLowerCase() || "";
    if (fromEmail && !BLOCKED_PORTAL_DOMAINS.has(fromEmail)) {
      d = fromEmail;
    }
  }
  return d;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&eacute;/gi, "é")
    .replace(/&egrave;/gi, "è")
    .replace(/&ecirc;/gi, "ê")
    .replace(/&agrave;/gi, "à")
    .replace(/&ccedil;/gi, "ç")
    .replace(/&ocirc;/gi, "ô")
    .replace(/&ucirc;/gi, "û")
    .replace(/&iuml;/gi, "ï")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 31 && code < 65535 ? String.fromCharCode(code) : " ";
    });
}

function extractPageSummary(html: string): {
  title: string;
  metaDesc: string;
  headings: string[];
  bodyText: string;
  internalLinks: string[];
  hasCareersLink: boolean;
} {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = decodeHtmlEntities((titleMatch?.[1] || "").replace(/\s+/g, " ").trim()).slice(0, 140);

  const metaMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i) ||
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
  const metaDesc = decodeHtmlEntities((metaMatch?.[1] || "").replace(/\s+/g, " ").trim()).slice(0, 320);

  // Extract promising internal links (À propos, Services, Projets, Carrières...)
  const hrefs = Array.from(html.matchAll(/href=["']([^"'#]+)["']/gi)).map((m) => m[1]);
  const interestingPathRe =
    /(?:a-propos|apropos|about|qui-sommes|notre-agence|agence|services|expertises?|solutions?|metiers?|savoir-faire|realisations?|projets?|clients?|equipe)/i;
  const careersRe = /(?:carriere|careers?|recrutement|nous-rejoindre|jobs?|offres?-d-?emploi|alternance|stage)/i;

  const internalLinks: string[] = [];
  let hasCareersLink = false;
  for (const href of hrefs) {
    if (careersRe.test(href)) hasCareersLink = true;
    if (interestingPathRe.test(href) && !/\.(pdf|jpg|jpeg|png|svg|webp|zip|css|js)$/i.test(href)) {
      internalLinks.push(href);
    }
  }

  // Extract H1/H2/H3 headings
  const headings = Array.from(html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi))
    .map((m) => decodeHtmlEntities(m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()))
    .filter((h) => h.length >= 6 && h.length <= 120)
    .slice(0, 10);

  // Clean body text
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<[^>]+>/g, " ");

  const bodyText = decodeHtmlEntities(stripped)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 3200);

  return { title, metaDesc, headings, bodyText, internalLinks, hasCareersLink };
}

async function fetchHtmlWithHardTimeout(url: string, timeoutMs = 3800): Promise<{ ok: boolean; html: string; finalUrl: string }> {
  const controller = new AbortController();
  const hardTimeout = new Promise<{ ok: false; html: ""; finalUrl: string }>((resolve) => {
    setTimeout(() => {
      controller.abort();
      resolve({ ok: false, html: "", finalUrl: url });
    }, timeoutMs);
  });

  const work = (async () => {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.6"
        },
        redirect: "follow",
        signal: controller.signal
      });
      if (!res.ok) return { ok: false as const, html: "", finalUrl: res.url || url };
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (!ct.includes("text/html") && !ct.includes("application/xhtml")) {
        return { ok: false as const, html: "", finalUrl: res.url || url };
      }
      const raw = await res.text();
      return { ok: true as const, html: raw.slice(0, 220_000), finalUrl: res.url || url };
    } catch {
      return { ok: false as const, html: "", finalUrl: url };
    }
  })();

  return Promise.race([work, hardTimeout]);
}

function detectLiveSignals(combinedText: string, hasCareersLink: boolean): string[] {
  const low = combinedText.toLowerCase();
  const signals: string[] = [];
  if (hasCareersLink || /\b(nous recrutons|rejoignez[- ]nous|carri[eè]res?|offres? d['’]emploi)\b/i.test(combinedText)) {
    signals.push("Page Carrières / Recrutement détectée sur le site");
  }
  const toolChecks: Array<[RegExp, string]> = [
    [/\b(symfony|laravel|php)\b/i, "Stack PHP / Symfony détectée"],
    [/\b(react|next\.?js|vue\.?js|typescript|node\.?js)\b/i, "Stack JavaScript / React / Node détectée"],
    [/\b(wordpress|woocommerce|shopify|prestashop|webflow)\b/i, "Activité CMS / E-Commerce détectée"],
    [/\b(iso\s*27001|soc|pentest|cybers[eé]curit[eé]|audit|siem)\b/i, "Enjeux Cybersécurité / Conformité mentionnés"],
    [/\b(infog[eé]rance|cloud|azure|aws|microsoft 365|active directory|r[eé]seau)\b/i, "Infrastructure / Cloud / Infogérance cités"],
    [/\b(seo|sea|google ads|meta ads|social media|branding|identit[eé] visuelle|campagne)\b/i, "Services Marketing / Acquisition cités"],
    [/\b(expertise comptable|audit financier|commissariat|paie|fiscalit[eé]|gestion de patrimoine)\b/i, "Activité Finance / Compta / Audit confirmée"],
    [/\b(recrutement|chasse de t[eê]tes?|int[eé]rim|marque employeur|ressources humaines)\b/i, "Cabinet / Expertise RH confirmée"],
    [/\b(b2b|saas|crm|hubspot|salesforce|prospection)\b/i, "Positionnement B2B / Croissance détecté"],
    [/\b(ia|intelligence artificielle|data|automatisation|power bi)\b/i, "Projets Data / IA / Automatisation cités"]
  ];
  for (const [re, label] of toolChecks) {
    if (re.test(combinedText) && signals.length < 4) {
      signals.push(label);
    }
  }
  if (signals.length === 0 && low.length > 200) {
    signals.push("Site vitrine officiel actif et analysé en direct");
  }
  return signals.slice(0, 4);
}

function buildLocalFallbackIntel(params: {
  offer: Offer;
  profile?: UserProfile;
  domain: string;
  websiteUrl: string;
  pagesScanned: string[];
  siteTitle?: string;
  metaDesc?: string;
  headings: string[];
  signals: string[];
}): CompanyWebsiteIntel {
  const { offer, profile, domain, websiteUrl, pagesScanned, siteTitle, metaDesc, headings, signals } = params;
  const cleanCompany = offer.company.replace(/\s*\(.*?\)\s*/g, "").trim() || offer.company;
  const sector = getSectorConfig(profile?.sectorId || offer.sectorId);
  const cvMatch = computeCvMatch(offer, profile);
  const hasLiveContent = pagesScanned.length > 0 && Boolean(metaDesc || headings.length > 0);

  const realActivity = metaDesc
    ? metaDesc
    : offer.companySummary ||
      `${cleanCompany} (${offer.location}) intervient sur le secteur ${sector.label} (${(offer.tags || []).slice(0, 3).join(", ") || sector.shortLabel}).`;

  const keyOfferings = (headings.length > 0 ? headings.slice(0, 4) : (offer.tags || []).slice(0, 4)).filter(Boolean);
  if (keyOfferings.length === 0) {
    keyOfferings.push(sector.label, offer.title);
  }

  const sniperHook = hasLiveContent && (metaDesc || headings[0])
    ? `En parcourant le site de ${cleanCompany}, j'ai particulièrement retenu votre positionnement autour de « ${(headings[0] || metaDesc || "").slice(0, 85)} », un terrain directement en phase avec mon parcours en ${sector.shortLabel}.`
    : `L'activité de ${cleanCompany} sur ${offer.location} (${(offer.tags || []).slice(0, 2).join(" / ") || sector.shortLabel}) correspond directement au type d'équipe que je souhaite rejoindre.`;

  const cvAngle = `Mets en avant ${cvMatch.bestProjectToHighlight} et tes compétences clés (${cvMatch.matchedSkills.slice(0, 3).join(", ") || sector.defaultSkills.slice(0, 3).join(", ")}) pour répondre aux besoins concrets de ${cleanCompany}.`;

  const callTalkingPoints = [
    `Ce que fait ${cleanCompany} : ${realActivity.slice(0, 140)}`,
    `Ta preuve CV à citer dès les 30 premières secondes : ${cvMatch.bestProjectToHighlight}`,
    `Question qui marque des points : « Sur quels projets prioritaires auriez-vous le plus besoin d'un renfort opérationnel dès les premières semaines ? »`
  ];

  return {
    company: cleanCompany,
    domain,
    websiteUrl,
    scannedAt: new Date().toISOString(),
    sourceMode: hasLiveContent ? "LIVE_WEBSITE_LOCAL" : "METADATA_FALLBACK",
    pagesScanned,
    siteTitle: siteTitle || undefined,
    realActivity,
    keyOfferings: keyOfferings.slice(0, 4),
    detectedSignals: signals.length > 0 ? signals : ["PME locale vérifiée (base SIRENE & DNS)"],
    sniperHook,
    cvAngle,
    callTalkingPoints
  };
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const offer: Offer | undefined = body.offer;
    const userProfile: UserProfile | undefined = body.userProfile;

    if (!offer || !offer.company) {
      return NextResponse.json({ error: "Données entreprise manquantes." }, { status: 400 });
    }

    const quotaGate = checkAndConsumeQuota(userProfile?.email || "guest", "ai_analysis", userProfile?.email);
    if (!quotaGate.allowed) {
      return NextResponse.json(
        { error: quotaGate.reason, code: "QUOTA_EXCEEDED" },
        { status: 429 }
      );
    }

    const cleanCompany = offer.company.replace(/\s*\(.*?\)\s*/g, "").trim() || offer.company;
    const domain = normalizeDomain(offer.domain, offer.selectedEmail);
    const websiteUrl = domain && !BLOCKED_PORTAL_DOMAINS.has(domain) ? `https://${domain}` : "";

    const pagesScanned: string[] = [];
    let siteTitle = "";
    let metaDesc = "";
    let allHeadings: string[] = [];
    let combinedCorpus = "";
    let hasCareersLink = false;

    // 1. Crawl réel du site de la PME (page d'accueil + jusqu'à 2 pages clés À propos / Services)
    if (websiteUrl) {
      let home = await fetchHtmlWithHardTimeout(websiteUrl, 3800);
      if (!home.ok) {
        home = await fetchHtmlWithHardTimeout(`https://www.${domain}`, 3200);
      }

      if (home.ok && home.html.length > 250) {
        pagesScanned.push("/");
        const homeInfo = extractPageSummary(home.html);
        siteTitle = homeInfo.title;
        metaDesc = homeInfo.metaDesc;
        allHeadings.push(...homeInfo.headings);
        hasCareersLink = homeInfo.hasCareersLink;
        combinedCorpus += `[ACCUEIL]\nTitre: ${homeInfo.title}\nMeta: ${homeInfo.metaDesc}\nTitres: ${homeInfo.headings.join(" | ")}\nTexte: ${homeInfo.bodyText.slice(0, 2200)}\n`;

        // Résout jusqu'à 2 sous-pages internes pertinentes (À propos / Services / Projets)
        const baseOrigin = (() => {
          try {
            return new URL(home.finalUrl).origin;
          } catch {
            return websiteUrl;
          }
        })();

        const subUrls: string[] = [];
        const seenPath = new Set<string>(["/"]);
        for (const rawHref of homeInfo.internalLinks) {
          try {
            const resolved = new URL(rawHref, baseOrigin);
            if (resolved.hostname.replace(/^www\./, "") !== domain.replace(/^www\./, "")) continue;
            const normPath = resolved.pathname.replace(/\/+$/, "") || "/";
            if (seenPath.has(normPath)) continue;
            seenPath.add(normPath);
            subUrls.push(resolved.toString());
            if (subUrls.length >= 2) break;
          } catch {
            // Ignore invalid href
          }
        }

        if (subUrls.length > 0) {
          const subResults = await Promise.all(
            subUrls.map((u) => fetchHtmlWithHardTimeout(u, 2800))
          );
          for (const sub of subResults) {
            if (!sub.ok || sub.html.length < 200) continue;
            const subPath = (() => {
              try {
                return new URL(sub.finalUrl).pathname || "/page";
              } catch {
                return "/page";
              }
            })();
            pagesScanned.push(subPath);
            const info = extractPageSummary(sub.html);
            if (info.hasCareersLink) hasCareersLink = true;
            allHeadings.push(...info.headings);
            combinedCorpus += `\n[PAGE ${subPath}]\nTitres: ${info.headings.join(" | ")}\nTexte: ${info.bodyText.slice(0, 1500)}\n`;
          }
        }
      }
    }

    // Déduplique les titres
    allHeadings = Array.from(new Set(allHeadings)).slice(0, 10);
    const liveSignals = detectLiveSignals(combinedCorpus, hasCareersLink);

    const fallback = buildLocalFallbackIntel({
      offer,
      profile: userProfile,
      domain: domain || offer.domain || "",
      websiteUrl: websiteUrl || (offer.domain ? `https://${offer.domain}` : ""),
      pagesScanned,
      siteTitle,
      metaDesc,
      headings: allHeadings,
      signals: liveSignals
    });

    const apiKey = (process.env.V3_GEMINI_API_KEY || "").trim();
    if (!apiKey || combinedCorpus.trim().length < 120) {
      return NextResponse.json({ success: true, intel: fallback });
    }

    // 2. Synthèse Sniper par Gemini basée UNIQUEMENT sur le vrai contenu crawlés du site
    const sector = getSectorConfig(userProfile?.sectorId || offer.sectorId);
    const isStage = offer.category === "STAGE";
    const candidateBrief = userProfile
      ? `${userProfile.fullName} (${[userProfile.techDegree, userProfile.techSchool].filter(Boolean).join(" à ") || sector.label}). Compétences: ${(userProfile.skills || []).join(", ") || sector.defaultSkills.join(", ")}. Expériences: ${(userProfile.experiences || []).map((e) => `${e.role} chez ${e.company} (${e.impact})`).join(" ; ") || userProfile.cvText?.slice(0, 400) || "Projets académiques & terrain"}.`
      : `Candidat en ${sector.label}`;

    const prompt = `Tu es un analyste renseignement B2B & recruteur senior qui aide un étudiant à envoyer une candidature ANTI-SPAM ultra-ciblée (zéro phrase générique).

ENTREPRISE CIBLE : ${cleanCompany} (${offer.location}) — Domaine : ${domain}
POSTE VISÉ : ${offer.title} (${isStage ? "STAGE — ne mentionne aucune durée ni alternance" : "ALTERNANCE"})
CANDIDAT : ${candidateBrief}

CONTENU RÉEL EXTRAIT DU SITE WEB DE ${cleanCompany} :
${combinedCorpus.slice(0, 5200)}

Réponds STRICTEMENT en JSON valide (aucun texte autour, aucun markdown) avec exactement ces clés :
{
  "realActivity": "1 à 2 phrases factuelles et précises expliquant ce que vend/fait vraiment ${cleanCompany} d'après leur site (produits, clients, spécialité).",
  "keyOfferings": ["3 à 4 services, expertises ou réalisations concrètes réellement mentionnées sur le site"],
  "detectedSignals": ["2 à 4 signaux utiles détectés sur le site : outils/stack, recrutement, typologie de clients, ancrage local..."],
  "sniperHook": "1 seule phrase d'accroche naturelle, sobre et ultra-crédible pour ouvrir le mail de candidature en citant un élément RÉEL du site de ${cleanCompany} (zéro flatterie exagérée, zéro 'passionné par', zéro 'je me permets').",
  "cvAngle": "1 à 2 phrases expliquant exactement quelle compétence ou expérience du candidat connecter aux vrais besoins de ${cleanCompany}.",
  "callTalkingPoints": ["3 points très courts à lire 2 minutes avant un appel téléphonique avec ${cleanCompany} (ce qu'ils font, ta preuve CV à sortir, 1 question intelligente spécifique à leur activité)"]
}`;

    for (const modelName of ["gemini-flash-lite-latest", "gemini-2.5-flash", "gemini-flash-latest"]) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.35,
                maxOutputTokens: 1100,
                responseMimeType: "application/json"
              }
            }),
            signal: AbortSignal.timeout(9000)
          }
        );
        if (!res.ok) continue;
        const data = await res.json();
        const parts: Array<{ text?: string; thought?: boolean }> = data.candidates?.[0]?.content?.parts || [];
        const rawText = parts
          .filter((p) => !p.thought && typeof p.text === "string")
          .map((p) => p.text)
          .join("")
          .trim();
        if (!rawText) continue;

        const cleanedJson = rawText.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
        const parsed = JSON.parse(cleanedJson);

        const intel: CompanyWebsiteIntel = {
          company: cleanCompany,
          domain,
          websiteUrl,
          scannedAt: new Date().toISOString(),
          sourceMode: "LIVE_WEBSITE_GEMINI",
          pagesScanned,
          siteTitle: siteTitle || undefined,
          realActivity: typeof parsed.realActivity === "string" && parsed.realActivity.trim() ? parsed.realActivity.trim() : fallback.realActivity,
          keyOfferings: Array.isArray(parsed.keyOfferings) && parsed.keyOfferings.length > 0
            ? parsed.keyOfferings.map(String).slice(0, 4)
            : fallback.keyOfferings,
          detectedSignals: Array.isArray(parsed.detectedSignals) && parsed.detectedSignals.length > 0
            ? parsed.detectedSignals.map(String).slice(0, 4)
            : fallback.detectedSignals,
          sniperHook: typeof parsed.sniperHook === "string" && parsed.sniperHook.trim() ? parsed.sniperHook.trim() : fallback.sniperHook,
          cvAngle: typeof parsed.cvAngle === "string" && parsed.cvAngle.trim() ? parsed.cvAngle.trim() : fallback.cvAngle,
          callTalkingPoints: Array.isArray(parsed.callTalkingPoints) && parsed.callTalkingPoints.length > 0
            ? parsed.callTalkingPoints.map(String).slice(0, 3)
            : fallback.callTalkingPoints
        };

        return NextResponse.json({ success: true, intel });
      } catch {
        // Fallback to next model
      }
    }

    return NextResponse.json({ success: true, intel: fallback });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur pendant l'enquête entreprise." },
      { status: 500 }
    );
  }
}
