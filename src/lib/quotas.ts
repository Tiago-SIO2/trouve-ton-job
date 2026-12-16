import fs from "fs";
import path from "path";

export type QuotaAction =
  | "ai_letter"
  | "ai_analysis"
  | "cv_scan"
  | "manual_scan"
  | "morning_brief";

export interface QuotaLimits {
  name: string;
  aiLettersPerDay: number;
  aiAnalysesPerDay: number;
  cvScansTotal: number;
  manualScansPerDay: number;
  morningBriefEnabled: boolean;
  antiBotPerHour: number;
}

// Mode Bêta 100 % gratuit : toutes les fonctionnalités IA sont débloquées,
// avec des garde-fous anti-abus raisonnables pour protéger Gemini & SIRENE.
export const DEFAULT_BETA_LIMITS: QuotaLimits = {
  name: "Accès Bêta Gratuit",
  aiLettersPerDay: 35,
  aiAnalysesPerDay: 35,
  cvScansTotal: 15,
  manualScansPerDay: 15,
  morningBriefEnabled: true,
  antiBotPerHour: 50
};

export const FOUNDER_LIMITS: QuotaLimits = {
  name: "Fondateur",
  aiLettersPerDay: 120,
  aiAnalysesPerDay: 120,
  cvScansTotal: 100,
  manualScansPerDay: 40,
  morningBriefEnabled: true,
  antiBotPerHour: 120
};

export interface UserQuotaRecord {
  userKey: string;
  email?: string;
  aiLettersToday: number;
  aiAnalysesToday: number;
  manualScansToday: number;
  cvScansTotal: number;
  lastResetDate: string;
  updatedAt: string;
}

const QUOTAS_FILE_PATH = path.join(process.cwd(), "data", "user-quotas.json");
let memoryQuotas: Record<string, UserQuotaRecord> | null = null;

// Fenêtre glissante anti-bot en mémoire (requêtes/heure par utilisateur)
const hourlyHitsMap = new Map<string, number[]>();

function getTodayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export function normalizeQuotaUserKey(rawKey?: string | null): string {
  const cleaned = (rawKey || "guest").trim().toLowerCase().replace(/[^a-z0-9@._-]/g, "_");
  return cleaned || "guest";
}

function isFounderEmail(keyOrEmail?: string | null): boolean {
  const low = (keyOrEmail || "").toLowerCase();
  return low.includes("profil-tech@demo.invalid");
}

function readQuotasStore(): Record<string, UserQuotaRecord> {
  if (memoryQuotas) return memoryQuotas;
  try {
    if (fs.existsSync(QUOTAS_FILE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(QUOTAS_FILE_PATH, "utf8"));
      if (parsed && typeof parsed === "object") {
        memoryQuotas = parsed;
        return memoryQuotas!;
      }
    }
  } catch {
    // Ignore
  }
  memoryQuotas = {};
  return memoryQuotas;
}

function writeQuotasStore(store: Record<string, UserQuotaRecord>): void {
  memoryQuotas = store;
  try {
    const dir = path.dirname(QUOTAS_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(QUOTAS_FILE_PATH, JSON.stringify(store, null, 2), "utf8");
  } catch {
    // Serverless safe fallback
  }
}

export function getUserQuotaState(rawUserKey?: string | null, email?: string | null): {
  record: UserQuotaRecord;
  limits: QuotaLimits;
  isFounder: boolean;
} {
  const store = readQuotasStore();
  const userKey = normalizeQuotaUserKey(rawUserKey || email);
  const today = getTodayStr();
  const founder = isFounderEmail(email) || isFounderEmail(userKey);

  let rec = store[userKey];
  if (!rec) {
    rec = {
      userKey,
      email: email || undefined,
      aiLettersToday: 0,
      aiAnalysesToday: 0,
      manualScansToday: 0,
      cvScansTotal: 0,
      lastResetDate: today,
      updatedAt: new Date().toISOString()
    };
    store[userKey] = rec;
    writeQuotasStore(store);
  }

  // Réinitialisation quotidienne automatique
  if (rec.lastResetDate !== today) {
    rec.aiLettersToday = 0;
    rec.aiAnalysesToday = 0;
    rec.manualScansToday = 0;
    rec.lastResetDate = today;
    rec.updatedAt = new Date().toISOString();
    writeQuotasStore(store);
  }

  return {
    record: { ...rec },
    limits: founder ? FOUNDER_LIMITS : DEFAULT_BETA_LIMITS,
    isFounder: founder
  };
}

export function checkAndConsumeQuota(
  rawUserKey: string | null | undefined,
  action: QuotaAction,
  email?: string | null
): {
  allowed: boolean;
  reason?: string;
  record: UserQuotaRecord;
  limits: QuotaLimits;
} {
  const store = readQuotasStore();
  const userKey = normalizeQuotaUserKey(rawUserKey || email);
  const { record, limits } = getUserQuotaState(userKey, email);

  // 1. Garde-fou anti-bot glissant (requêtes / heure)
  const now = Date.now();
  const hourAgo = now - 60 * 60 * 1000;
  const recentHits = (hourlyHitsMap.get(userKey) || []).filter((ts) => ts >= hourAgo);
  if (recentHits.length >= limits.antiBotPerHour) {
    return {
      allowed: false,
      reason: `Protection anti-abus : limite horaire atteinte (${limits.antiBotPerHour} requêtes/h). Réessaie dans quelques minutes.`,
      record,
      limits
    };
  }

  // 2. Plafonds anti-abus quotidiens (réinitialisés automatiquement chaque jour)
  if (action === "ai_letter" && record.aiLettersToday >= limits.aiLettersPerDay) {
    return {
      allowed: false,
      reason: `Limite quotidienne anti-abus atteinte (${limits.aiLettersPerDay} lettres IA / jour). Réinitialisation demain à minuit.`,
      record,
      limits
    };
  }

  if (action === "ai_analysis" && record.aiAnalysesToday >= limits.aiAnalysesPerDay) {
    return {
      allowed: false,
      reason: `Limite quotidienne anti-abus atteinte (${limits.aiAnalysesPerDay} analyses IA / jour). Réinitialisation demain à minuit.`,
      record,
      limits
    };
  }

  if (action === "cv_scan" && record.cvScansTotal >= limits.cvScansTotal) {
    return {
      allowed: false,
      reason: `Limite anti-abus atteinte (${limits.cvScansTotal} analyses de CV PDF par compte).`,
      record,
      limits
    };
  }

  if (action === "manual_scan" && record.manualScansToday >= limits.manualScansPerDay) {
    return {
      allowed: false,
      reason: `Limite quotidienne anti-abus atteinte (${limits.manualScansPerDay} nouveaux scans radar / jour). Le vivier mutualisé reste 100 % consultable.`,
      record,
      limits
    };
  }

  // 3. Incrémente le compteur
  const target = store[userKey] || record;
  if (action === "ai_letter") target.aiLettersToday += 1;
  if (action === "ai_analysis") target.aiAnalysesToday += 1;
  if (action === "cv_scan") target.cvScansTotal += 1;
  if (action === "manual_scan") target.manualScansToday += 1;
  target.updatedAt = new Date().toISOString();
  store[userKey] = target;
  writeQuotasStore(store);

  recentHits.push(now);
  hourlyHitsMap.set(userKey, recentHits);

  return {
    allowed: true,
    record: target,
    limits
  };
}
