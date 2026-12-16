import fs from "fs";
import path from "path";

import { getOffers } from "@/lib/db";
import { Offer, SectorId, UserProfile } from "@/lib/types";
import { getSectorConfig } from "@/lib/sectors";
import { getStarterOffersForSector } from "@/lib/multi-sector-seed";
import {
  getSharedMarketOffers,
  getCompanyRecentApplicationsCount,
  isCompanySaturated
} from "@/lib/market-pool";
import { buildAuthenticCoverLetter, computeCvMatch } from "@/lib/letter";
import { normalizeCompanyName } from "@/lib/stage-bordeaux";

export interface SniperBriefItem {
  offer: Offer;
  matchScore: number;
  whySelected: string;
  recentApps30d: number;
  preparedLetter: string;
}

export interface MorningEmailSubscription {
  userKey: string;
  email: string;
  fullName: string;
  enabled: boolean;
  sendHour: string; // "07:30" | "08:00" | "08:30" | "09:00"
  sectorId: SectorId;
  category: "TECH" | "STAGE";
  city: string;
  userProfileSnapshot?: Partial<UserProfile>;
  lastSentDate?: string;
  updatedAt: string;
}

const SUBSCRIBERS_FILE = path.join(process.cwd(), "data", "morning-subscribers.json");
let memorySubscribers: Record<string, MorningEmailSubscription> | null = null;

function normalizeSubKey(email: string): string {
  return (email || "").trim().toLowerCase();
}

function readSubscribers(): Record<string, MorningEmailSubscription> {
  if (memorySubscribers) return memorySubscribers;
  try {
    if (fs.existsSync(SUBSCRIBERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SUBSCRIBERS_FILE, "utf8"));
      if (parsed && typeof parsed === "object") {
        memorySubscribers = parsed;
        return memorySubscribers!;
      }
    }
  } catch {
    // Ignore
  }
  memorySubscribers = {};
  return memorySubscribers;
}

function writeSubscribers(store: Record<string, MorningEmailSubscription>): void {
  memorySubscribers = store;
  try {
    const dir = path.dirname(SUBSCRIBERS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(SUBSCRIBERS_FILE, JSON.stringify(store, null, 2), "utf8");
  } catch {
    // Serverless read-only safe fallback
  }
}

export function getMorningSubscription(email: string): MorningEmailSubscription | null {
  const key = normalizeSubKey(email);
  if (!key) return null;
  const store = readSubscribers();
  return store[key] || null;
}

export function listActiveMorningSubscriptions(): MorningEmailSubscription[] {
  const store = readSubscribers();
  return Object.values(store).filter((s) => s.enabled && s.email.includes("@"));
}

export function upsertMorningSubscription(
  input: Omit<MorningEmailSubscription, "userKey" | "updatedAt">
): MorningEmailSubscription {
  const key = normalizeSubKey(input.email);
  const store = readSubscribers();
  const prev = store[key];
  const next: MorningEmailSubscription = {
    ...prev,
    ...input,
    userKey: key,
    email: input.email.trim(),
    updatedAt: new Date().toISOString()
  };
  store[key] = next;
  writeSubscribers(store);
  return next;
}

export function markMorningSubscriptionSent(email: string, dateStr: string): void {
  const key = normalizeSubKey(email);
  const store = readSubscribers();
  if (!store[key]) return;
  store[key].lastSentDate = dateStr;
  store[key].updatedAt = new Date().toISOString();
  writeSubscribers(store);
}

/**
 * Construit les 5 meilleures cibles Sniper non saturées pour un utilisateur donné (0 appel Gemini).
 */
export function buildTop5SniperBrief(params: {
  userProfile?: UserProfile;
  category?: "TECH" | "STAGE";
  city?: string;
  excludedCompanies?: string[];
}): {
  briefDate: string;
  sectorId: SectorId;
  sectorLabel: string;
  city: string;
  category: "TECH" | "STAGE";
  items: SniperBriefItem[];
} {
  const { userProfile, excludedCompanies = [] } = params;
  const category: "TECH" | "STAGE" = params.category === "STAGE" ? "STAGE" : "TECH";
  const excludedNorm = new Set(excludedCompanies.map((c) => normalizeCompanyName(c)).filter(Boolean));

  const sectorId: SectorId = userProfile?.sectorId || "tech";
  const sectorCfg = getSectorConfig(sectorId);
  const primaryCity = (params.city || userProfile?.locations || "Bordeaux").split(",")[0].trim();

  const pooled = getSharedMarketOffers({
    sectorId,
    category,
    excludeSaturated: true
  }).offers;

  const baseCandidates: Offer[] =
    sectorId === "tech"
      ? getOffers().filter((o) => {
          if (o.category === "STUDENT_JOB") return false;
          const oCat = o.category === "STAGE" ? "STAGE" : "TECH";
          return oCat === category && o.status !== "Postulé";
        })
      : getStarterOffersForSector(sectorId, userProfile).filter(
          (o) => (o.category === "STAGE" ? "STAGE" : "TECH") === category
        );

  const seenComp = new Set<string>();
  const combined: Offer[] = [];
  for (const o of [...pooled, ...baseCandidates]) {
    const cNorm = normalizeCompanyName(o.company);
    if (!cNorm || seenComp.has(cNorm) || excludedNorm.has(cNorm)) continue;
    if (isCompanySaturated(o.company)) continue;
    if (!o.selectedEmail?.includes("@") && !o.partnerUrl) continue;
    seenComp.add(cNorm);
    combined.push(o);
  }

  const cityLow = primaryCity.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const scored = combined.map((o) => {
    const cvMatch = computeCvMatch(o, userProfile);
    const locNorm = `${o.location || ""} ${o.address || ""}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    const cityBonus = cityLow && locNorm.includes(cityLow) ? 6 : 0;
    const directBonus = o.selectedEmail?.includes("@") ? 5 : 0;
    const recentApps = getCompanyRecentApplicationsCount(o.company);
    const freshnessPenalty = recentApps * 4;
    const rankScore = cvMatch.score + cityBonus + directBonus - freshnessPenalty;
    return { offer: o, cvMatch, recentApps, rankScore };
  });

  scored.sort((a, b) => b.rankScore - a.rankScore);
  const top5 = scored.slice(0, 5);

  const items: SniperBriefItem[] = top5.map(({ offer, cvMatch, recentApps }) => {
    const preparedLetter = buildAuthenticCoverLetter(
      offer.company,
      offer.title,
      offer.location,
      offer.tags || [],
      offer.directorName,
      offer.selectedEmail,
      userProfile,
      { isStage: category === "STAGE" }
    );
    return {
      offer: { ...offer, generatedLetter: preparedLetter },
      matchScore: cvMatch.score,
      whySelected: `${cvMatch.matchedSkills.slice(0, 3).join(" · ")} — ${
        recentApps === 0 ? "PME vierge (0 candidat ce mois)" : `${recentApps}/4 candidatures ce mois`
      }`,
      recentApps30d: recentApps,
      preparedLetter
    };
  });

  return {
    briefDate: new Date().toISOString().slice(0, 10),
    sectorId,
    sectorLabel: sectorCfg.label,
    city: primaryCity,
    category,
    items
  };
}

function escapeHtml(s: string): string {
  return (s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildMorningDigestEmailContent(params: {
  firstName: string;
  city: string;
  sectorLabel: string;
  category: "TECH" | "STAGE";
  items: SniperBriefItem[];
  appUrl: string;
}): { subject: string; html: string; text: string } {
  const { firstName, city, sectorLabel, category, items, appUrl } = params;
  const cleanFirstName = (firstName || "Candidat").split(/\s+/)[0];
  const contractLabel = category === "STAGE" ? "Stage" : "Alternance";
  const count = items.length;
  const openUrl = `${appUrl.replace(/\/+$/, "")}/?sniper=1`;

  const dateFr = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long"
  }).format(new Date());

  const subject = `🎯 ${cleanFirstName}, tes ${count} cibles Sniper du matin sont prêtes (${city})`;

  const cardsHtml = items
    .map((item, idx) => {
      const hasDirect = item.offer.selectedEmail?.includes("@");
      const freshLabel =
        item.recentApps30d === 0 ? "PME vierge (0/4)" : `${item.recentApps30d}/4 ce mois`;
      return `
        <tr>
          <td style="padding:0 0 12px 0;">
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#0f172a;border:1px solid #1e293b;border-radius:14px;">
              <tr>
                <td style="padding:16px 18px;">
                  <div style="font-size:12px;margin-bottom:6px;">
                    <span style="display:inline-block;background:#1d4ed8;color:#ffffff;font-weight:700;padding:2px 8px;border-radius:999px;font-size:11px;margin-right:6px;">#${idx + 1}</span>
                    <span style="color:#f8fafc;font-weight:700;font-size:15px;">${escapeHtml(item.offer.company)}</span>
                    <span style="display:inline-block;background:#064e3b;color:#34d399;font-weight:700;padding:2px 8px;border-radius:999px;font-size:11px;margin-left:8px;">${item.matchScore}% match</span>
                  </div>
                  <div style="color:#cbd5e1;font-size:13px;margin-bottom:6px;">${escapeHtml(item.offer.title)}</div>
                  <div style="color:#94a3b8;font-size:12px;line-height:1.5;">
                    📍 ${escapeHtml(item.offer.location)} &nbsp;•&nbsp;
                    ${hasDirect ? "✉️ E-mail direct vérifié" : "🔗 Annonce vérifiée"} &nbsp;•&nbsp;
                    <span style="color:#2dd4bf;font-weight:600;">🛡️ ${freshLabel}</span>
                  </div>
                  <div style="color:#64748b;font-size:11px;margin-top:6px;">
                    ${escapeHtml(item.whySelected)}
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#070b14;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Inter,Arial,sans-serif;color:#f8fafc;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#070b14;padding:28px 14px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:600px;background:#0b1120;border:1px solid #1e293b;border-radius:20px;overflow:hidden;">
          <tr>
            <td style="padding:26px 26px 20px 26px;border-bottom:1px solid #1e293b;background:linear-gradient(135deg,#0f172a 0%,#0b1120 100%);">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#34d399;margin-bottom:8px;">
                🎯 TROUVETONJOB · SÉLECTION SNIPER DU MATIN
              </div>
              <h1 style="margin:0 0 8px 0;font-size:22px;line-height:1.25;color:#ffffff;font-weight:700;">
                Bonjour ${escapeHtml(cleanFirstName)}, tes ${count} cibles du jour sont prêtes !
              </h1>
              <p style="margin:0;font-size:13px;line-height:1.5;color:#94a3b8;">
                ${escapeHtml(dateFr.charAt(0).toUpperCase() + dateFr.slice(1))} · ${escapeHtml(contractLabel)} · ${escapeHtml(sectorLabel)} · Zone <strong style="color:#e2e8f0;">${escapeHtml(city)}</strong>
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding:20px 26px 8px 26px;">
              <div style="background:#0f1d36;border:1px solid #1e3a8a;border-radius:12px;padding:12px 14px;font-size:12px;color:#bfdbfe;line-height:1.5;margin-bottom:16px;">
                <strong>Mode Anti-Spam :</strong> ces ${count} entreprises ont été filtrées sur ton CV et ne sont pas saturées. Clique pour enquêter sur leur vrai site en 1 clic puis envoyer depuis ton propre Gmail.
              </div>
              <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
                ${cardsHtml}
              </table>
            </td>
          </tr>

          <tr>
            <td align="center" style="padding:10px 26px 28px 26px;">
              <a href="${escapeHtml(openUrl)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:14px 26px;border-radius:12px;">
                Ouvrir mes ${count} cibles Sniper →
              </a>
              <p style="margin:16px 0 0 0;font-size:11px;color:#64748b;line-height:1.5;">
                Tu reçois cet e-mail car tu as activé l'alerte matinale sur TrouveTonJob.<br/>
                Tu peux changer l'heure ou la désactiver en 1 clic dans le bouton <strong>Sniper (5)</strong>.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    `Bonjour ${cleanFirstName},`,
    ``,
    `Tes ${count} cibles Sniper du matin sont prêtes (${contractLabel} · ${sectorLabel} · ${city}) :`,
    ``,
    ...items.map(
      (item, idx) =>
        `${idx + 1}. ${item.offer.company} (${item.matchScore}% match) — ${item.offer.title} [${item.offer.location}] — ${
          item.recentApps30d === 0 ? "PME vierge (0/4)" : `${item.recentApps30d}/4 ce mois`
        }`
    ),
    ``,
    `Ouvre tes 5 cibles pour enquêter sur leur site et envoyer depuis ton vrai Gmail :`,
    openUrl
  ];

  return { subject, html, text: textLines.join("\n") };
}

/**
 * Envoie le mail du matin via Resend (si RESEND_API_KEY est configurée) OU via Gmail SMTP (nodemailer).
 */
export async function deliverMorningDigestEmail(params: {
  toEmail: string;
  subject: string;
  html: string;
  text: string;
  smtpUserOverride?: string;
  smtpPassOverride?: string;
}): Promise<{
  ok: boolean;
  provider?: "resend" | "gmail_smtp";
  messageId?: string;
  code?: string;
  error?: string;
}> {
  return {ok:false, code:"LOCAL_ONLY", error:"Envoi désactivé dans la V3 locale."};
}
