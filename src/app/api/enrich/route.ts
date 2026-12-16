import { NextResponse } from "next/server";
import dns from "dns/promises";
import { getOffers, updateOffer } from "@/lib/db";
import { PriorityTier } from "@/lib/types";
import { scrapeVerifiedEmailsFromDomain, verifyMxAndSmtp } from "@/lib/email-verifier";

interface ScoredCandidate {
  email: string;
  score: number;
  tier: PriorityTier;
  roleLabel: string;
}

const DEDICATED_RECRUITING_PREFIXES = [
  "jobs",
  "recrutement",
  "tech-careers",
  "careers",
  "talent",
  "talent-acquisition",
  "earlycareers",
  "recruitment"
];

const FALLBACK_PREFIXES = ["contact", "info", "hello", "bonjour"];
const EMAIL_FORMAT_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function scoreVerifiedCandidates(
  candidates: string[],
  domain: string,
  defaultRole: string
): ScoredCandidate | null {
  const validCandidates = Array.from(new Set(candidates.map((c) => c.trim().toLowerCase()))).filter(
    (email) =>
      EMAIL_FORMAT_REGEX.test(email) &&
      email.endsWith(`@${domain.toLowerCase()}`) &&
      !email.startsWith("noreply@") &&
      !email.startsWith("no-reply@") &&
      !email.startsWith("sentry@")
  );

  if (validCandidates.length === 0) return null;

  const scored: ScoredCandidate[] = validCandidates.map((email) => {
    const localPart = email.split("@")[0];

    if (
      DEDICATED_RECRUITING_PREFIXES.includes(localPart) ||
      localPart.startsWith("recrutement.")
    ) {
      return {
        email,
        score: 85,
        tier: "Priorité 2 — Recrutement Tech dédié",
        roleLabel: defaultRole || "Talent Acquisition / Recrutement Tech"
      };
    }

    if (FALLBACK_PREFIXES.includes(localPart)) {
      return {
        email,
        score: 65,
        tier: "Priorité 3 — Contact Standard",
        roleLabel: "Contact Entreprise / Direction"
      };
    }

    const isNominative = localPart.includes(".") || localPart.length >= 4;
    if (isNominative) {
      return {
        email,
        score: 98,
        tier: "Priorité 1 — Nominatif / Direct",
        roleLabel: defaultRole || "Lead Tech / Talent Acquisition (Direct)"
      };
    }

    return {
      email,
      score: 75,
      tier: "Priorité 2 — Recrutement Tech dédié",
      roleLabel: defaultRole
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0];
}

export async function POST(req: Request) {
  const { offerId } = await req.json();
  const offers = getOffers();
  const offer = offers.find((o) => o.id === offerId);

  if (!offer) {
    return NextResponse.json({ error: "Offre introuvable" }, { status: 404 });
  }

  let mxValidated = false;
  let mxHost = "";
  try {
    const mxRecords = await dns.resolveMx(offer.domain);
    if (mxRecords && mxRecords.length > 0) {
      mxRecords.sort((a, b) => a.priority - b.priority);
      mxValidated = true;
      mxHost = mxRecords[0].exchange;
    }
  } catch {
    mxValidated = false;
  }

  // Extraction stricte depuis le site officiel uniquement (jamais d'adresse devinée aveuglément)
  const scraped = await scrapeVerifiedEmailsFromDomain(offer.domain);
  const pool: string[] = [...scraped.emails];
  if (offer.selectedEmail && offer.selectedEmail.includes("@")) {
    pool.unshift(offer.selectedEmail);
  }

  const verifiedPool: string[] = [];
  for (const candidate of Array.from(new Set(pool))) {
    const res = await verifyMxAndSmtp(candidate);
    if (res.mxValidated && res.smtpStatus !== "BOUNCE_550") {
      verifiedPool.push(candidate);
      if (res.mxHost) mxHost = res.mxHost;
    }
  }

  const best = scoreVerifiedCandidates(verifiedPool, offer.domain, offer.contactRole);

  if (!best) {
    // Aucun e-mail direct valide confirmé : bascule propre sur le portail carrières / annonce sans adresse cassée
    const updated = updateOffer(offer.id, {
      selectedEmail: offer.partnerUrl || scraped.careerUrl
        ? "Candidature via portail carrières (Site officiel)"
        : offer.selectedEmail.includes("@")
        ? "Candidature via portail carrières (Site officiel)"
        : offer.selectedEmail,
      partnerUrl: offer.partnerUrl || scraped.careerUrl,
      mxValidated,
      mxHost: mxHost || "Portail Carrières Officiel",
      status: offer.status === "Postulé" ? "Postulé" : "Prêt 1-Clic"
    });
    return NextResponse.json({ offer: updated });
  }

  const updated = updateOffer(offer.id, {
    selectedEmail: best.email,
    contactRole: best.roleLabel,
    priorityTier: best.tier,
    confidenceScore: mxValidated ? Math.min(99, best.score + 10) : best.score,
    mxValidated,
    mxHost,
    status: offer.status === "Postulé" ? "Postulé" : "Prêt 1-Clic"
  });

  return NextResponse.json({ offer: updated });
}
