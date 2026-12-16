import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { Offer, UserProfile, ApplicationFollowUpStatus } from "./types";
import { forgetBrowserProfile } from "./browser-profile";

const v3Url = process.env.NEXT_PUBLIC_V3_SUPABASE_URL?.trim();
const v3Key = process.env.NEXT_PUBLIC_V3_SUPABASE_PUBLISHABLE_KEY?.trim();
const useV3Variables = Boolean(v3Url || v3Key);
const supabaseUrl = (useV3Variables ? v3Url : process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) || "";
const supabaseAnonKey = (useV3Variables ? v3Key : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()) || "";
const authStorageKey = "ttj-v3-supabase-session";

export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith("https://") &&
    supabaseAnonKey.length > 20 &&
    !supabaseUrl.includes("xxxxxxxxxxxxxxxxxxxx") &&
    !supabaseAnonKey.includes("votre-cle")
  );
};

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storageKey: authStorageKey,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export interface DbProfile {
  id: string;
  email: string;
  full_name: string;
  phone?: string;
  locations?: string[];
  target_mode?: "TECH_ALTERNANCE" | "STUDENT_JOB" | "BOTH";
  tech_school?: string;
  tech_degree?: string;
  tech_rhythm?: string;
  portfolio_url?: string;
  student_availability?: string;
  updated_at?: string;
}

export interface DbCandidature {
  id?: string;
  user_id: string;
  offer_id: string;
  company: string;
  title: string;
  status: string;
  follow_up_status: string;
  applied_at: string;
  channel?: string;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

// ============================================================================
// HELPER METHODS : SYNCHRONISATION MULTI-DEVICES (PC & SMARTPHONE)
// ============================================================================

export interface CloudCandidatureEntry {
  offerId: string;
  company: string;
  title: string;
  status: Offer["status"] | "Supprimée" | "Découverte";
  appliedAt?: string;
  sentAt?: string;
  lastFollowUpAt?: string;
  followUpCount?: number;
  followUpEmailText?: string;
  followUpStatus?: ApplicationFollowUpStatus;
  updatedAt?: string;
  customEmail?: string;
  generatedLetter?: string;
  offerSnapshot?: Offer;
}

function buildCompactOfferSnapshot(offer: Offer): Partial<Offer> {
  return {
    id: offer.id,
    company: offer.company,
    domain: offer.domain,
    title: offer.title,
    location: offer.location,
    address: offer.address,
    siret: offer.siret,
    type: offer.type,
    category: offer.category,
    subCategory: offer.subCategory,
    tags: offer.tags,
    selectedEmail: offer.selectedEmail,
    contactRole: offer.contactRole,
    directorName: offer.directorName,
    directorCivility: offer.directorCivility,
    priorityTier: offer.priorityTier,
    confidenceScore: offer.confidenceScore,
    mxValidated: offer.mxValidated,
    mxHost: offer.mxHost,
    companySummary: offer.companySummary,
    interviewTips: offer.interviewTips,
    parcoursMatchReason: offer.parcoursMatchReason,
    lbaUrl: offer.lbaUrl,
    partnerUrl: offer.partnerUrl,
    sentAt: offer.sentAt || offer.appliedAt,
    lastFollowUpAt: offer.lastFollowUpAt,
    followUpCount: offer.followUpCount,
    followUpEmailText: offer.followUpEmailText
  };
}

function serializeCloudNotes(offer: Offer): string {
  try {
    const payload: Record<string, unknown> = {
      __pulsehire: 1,
      snapshot: buildCompactOfferSnapshot(offer)
    };
    if (offer.selectedEmail && offer.selectedEmail.includes("@")) {
      payload.customEmail = offer.selectedEmail;
    }
    if (offer.generatedLetter) {
      payload.generatedLetter = offer.generatedLetter;
    }
    if (offer.sentAt || offer.appliedAt) {
      payload.sentAt = offer.sentAt || offer.appliedAt;
    }
    if (offer.lastFollowUpAt) {
      payload.lastFollowUpAt = offer.lastFollowUpAt;
    }
    if (typeof offer.followUpCount === "number") {
      payload.followUpCount = offer.followUpCount;
    }
    if (offer.followUpEmailText) {
      payload.followUpEmailText = offer.followUpEmailText;
    }
    return JSON.stringify(payload);
  } catch {
    return "";
  }
}

function parseCloudNotes(rawNotes: unknown): {
  customEmail?: string;
  generatedLetter?: string;
  sentAt?: string;
  lastFollowUpAt?: string;
  followUpCount?: number;
  followUpEmailText?: string;
  offerSnapshot?: Offer;
} {
  if (typeof rawNotes !== "string" || !rawNotes.trim().startsWith("{")) {
    return {};
  }
  try {
    const parsed = JSON.parse(rawNotes);
    if (!parsed || parsed.__pulsehire !== 1) return {};
    return {
      customEmail: typeof parsed.customEmail === "string" ? parsed.customEmail : undefined,
      generatedLetter: typeof parsed.generatedLetter === "string" ? parsed.generatedLetter : undefined,
      sentAt: typeof parsed.sentAt === "string" ? parsed.sentAt : undefined,
      lastFollowUpAt: typeof parsed.lastFollowUpAt === "string" ? parsed.lastFollowUpAt : undefined,
      followUpCount: typeof parsed.followUpCount === "number" ? parsed.followUpCount : undefined,
      followUpEmailText: typeof parsed.followUpEmailText === "string" ? parsed.followUpEmailText : undefined,
      offerSnapshot: parsed.snapshot && typeof parsed.snapshot === "object" ? (parsed.snapshot as Offer) : undefined
    };
  } catch {
    return {};
  }
}

function normalizeAppliedAtIso(raw?: string): string {
  if (!raw) return new Date().toISOString();
  const str = raw.trim();

  // Si c'est un format français DD/MM/YYYY HH:mm -> convertit en ISO strict pour éviter que Postgres n'inverse jour/mois
  const ddmmyyyy = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})(?:[,\s]+(?:à\s*)?(\d{1,2}):(\d{2}))?/);
  if (ddmmyyyy) {
    const day = parseInt(ddmmyyyy[1], 10);
    const month = parseInt(ddmmyyyy[2], 10) - 1;
    const year = parseInt(ddmmyyyy[3], 10);
    const hour = ddmmyyyy[4] ? parseInt(ddmmyyyy[4], 10) : 12;
    const minute = ddmmyyyy[5] ? parseInt(ddmmyyyy[5], 10) : 0;
    return new Date(year, month, day, hour, minute).toISOString();
  }

  // Si c'est une date ISO inversée (ex: 2026-12-11T... pour le 12 novembre)
  const inv = str.match(/^(\d{4})-(\d{2})-11T(\d{2}):(\d{2})/);
  if (inv) {
    const day = parseInt(inv[2], 10);
    if (day <= 12 && day !== 11) {
      return `${inv[1]}-11-${String(day).padStart(2, "0")}T${inv[3]}:${inv[4]}:00.000Z`;
    }
  }

  const parsed = Date.parse(str);
  return !isNaN(parsed) ? new Date(parsed).toISOString() : new Date().toISOString();
}

/**
 * Récupère toutes les candidatures, suppressions, e-mails modifiés et découvertes radar depuis Supabase
 */
export async function getCloudCandidatures(userId: string): Promise<Record<string, CloudCandidatureEntry>> {
  if (!supabase || !userId) return {};

  try {
    const { data, error } = await supabase
      .from("ttj_v3_candidatures")
      .select("*")
      .eq("user_id", userId)
      .order("updated_at", { ascending: true });

    if (error) {
      console.error("Erreur récupération candidatures Supabase:", error.message);
      return {};
    }

    const map: Record<string, CloudCandidatureEntry> = {};

    (data || []).forEach((row: DbCandidature) => {
      const meta = parseCloudNotes(row.notes);
      const entry: CloudCandidatureEntry = {
        offerId: row.offer_id,
        company: row.company,
        title: row.title,
        status: (row.status || "Postulé") as CloudCandidatureEntry["status"],
        appliedAt: row.applied_at || undefined,
        sentAt: meta.sentAt || row.applied_at || undefined,
        lastFollowUpAt: meta.lastFollowUpAt,
        followUpCount: meta.followUpCount,
        followUpEmailText: meta.followUpEmailText,
        followUpStatus: (row.follow_up_status || "Candidature envoyée") as ApplicationFollowUpStatus,
        updatedAt: row.updated_at || undefined,
        customEmail: meta.customEmail,
        generatedLetter: meta.generatedLetter,
        offerSnapshot: meta.offerSnapshot
      };
      map[row.offer_id] = entry;
      if (row.company) {
        const compKey = `comp:${row.company.trim().toLowerCase()}`;
        const prev = map[compKey];
        // Conserve la ligne la plus récente, ou privilégie un statut réel ("Postulé" / "Supprimée") sur "Découverte"
        if (!prev || entry.status !== "Découverte" || prev.status === "Découverte") {
          map[compKey] = entry;
        }
      }
    });

    return map;
  } catch (err) {
    console.error("Exception getCloudCandidatures:", err);
    return {};
  }
}

/**
 * Sauvegarde ou met à jour une candidature (ou un e-mail modifié / remise dans le flux) sur Supabase
 */
export async function syncCandidatureToCloud(
  userId: string,
  offer: Offer,
  followUpStatus?: string,
  overrideStatus?: CloudCandidatureEntry["status"]
): Promise<boolean> {
  if (!supabase || !userId) return false;

  try {
    const effectiveStatus = overrideStatus || offer.status || "Prêt 1-Clic";
    const payload = {
      user_id: userId,
      offer_id: offer.id,
      company: offer.company,
      title: offer.title,
      status: effectiveStatus,
      follow_up_status: followUpStatus || offer.followUpStatus || "Candidature envoyée",
      applied_at: normalizeAppliedAtIso(offer.appliedAt),
      channel: offer.selectedEmail?.includes("@") ? "GMAIL" : "PORTAIL_OFFICIEL",
      notes: serializeCloudNotes(offer),
      updated_at: new Date().toISOString()
    };

    const { error } = await supabase
      .from("ttj_v3_candidatures")
      .upsert(payload, { onConflict: "user_id,offer_id" });

    if (error) {
      console.error("Erreur sync candidature Supabase:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Exception syncCandidatureToCloud:", err);
    return false;
  }
}

/**
 * Synchronise une offre supprimée/masquée sur tous les appareils (PC & Mobile)
 */
export async function syncDeletedOfferToCloud(
  userId: string,
  offer: { id: string; company: string; title?: string }
): Promise<boolean> {
  if (!supabase || !userId) return false;

  try {
    const payload = {
      user_id: userId,
      offer_id: offer.id,
      company: offer.company,
      title: offer.title || "Offre masquée",
      status: "Supprimée",
      follow_up_status: "Refus / Sans suite",
      applied_at: new Date().toISOString(),
      channel: "HIDDEN",
      notes: "",
      updated_at: new Date().toISOString()
    };

    const { error } = await supabase
      .from("ttj_v3_candidatures")
      .upsert(payload, { onConflict: "user_id,offer_id" });

    if (error) {
      console.error("Erreur sync suppression Supabase:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Exception syncDeletedOfferToCloud:", err);
    return false;
  }
}

/**
 * Sauvegarde en batch les nouvelles entreprises découvertes par le Radar IA pour qu'elles apparaissent sur tous les appareils
 */
export async function syncDiscoveredOffersToCloud(
  userId: string,
  offers: Offer[],
  existingCloudMap: Record<string, CloudCandidatureEntry>
): Promise<boolean> {
  if (!supabase || !userId || offers.length === 0) return false;

  try {
    const rowsToInsert = offers
      .filter((o) => {
        const byId = existingCloudMap[o.id];
        const byComp = o.company ? existingCloudMap[`comp:${o.company.trim().toLowerCase()}`] : undefined;
        const existing = byId || byComp;
        // Ne jamais écraser une candidature déjà postulée ou supprimée
        return !existing || existing.status === "Découverte";
      })
      .map((o) => ({
        user_id: userId,
        offer_id: o.id,
        company: o.company,
        title: o.title,
        status: "Découverte",
        follow_up_status: "Candidature envoyée",
        applied_at: new Date().toISOString(),
        channel: o.selectedEmail?.includes("@") ? "GMAIL" : "PORTAIL_OFFICIEL",
        notes: serializeCloudNotes(o),
        updated_at: new Date().toISOString()
      }));

    if (rowsToInsert.length === 0) return true;

    const { error } = await supabase
      .from("ttj_v3_candidatures")
      .upsert(rowsToInsert, { onConflict: "user_id,offer_id", ignoreDuplicates: true });

    if (error) {
      console.error("Erreur sync découvertes Radar Supabase:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Exception syncDiscoveredOffersToCloud:", err);
    return false;
  }
}

function pendingProfileKey(userId: string) {
  return "ttj-v3-pending-profile:" + userId;
}

function clearBrowserProfileData(identity: string) {
  const userKey = identity.toLowerCase().replace(/[^a-z0-9]/g, "_");
  const accountKeys = Object.keys(localStorage).filter(key =>
    (key.startsWith("pulsehire_") || key.startsWith("ttj_")) && key.endsWith("_" + userKey)
  );
  for (const key of accountKeys) localStorage.removeItem(key);
}

export function deleteBrowserProfile(email: string) {
  const profile: UserProfile | null = JSON.parse(localStorage.getItem("piston_active_profile_v1") || "null");
  if (!email || profile?.email?.toLowerCase() !== email.toLowerCase()) {
    throw new Error("Le profil actif a changé. Recharge les paramètres.");
  }
  clearBrowserProfileData(profile.email);
  forgetBrowserProfile(profile.email);
  localStorage.removeItem("piston_active_profile_v1");
  localStorage.removeItem("pulsehire_local_override_profile_v1");
  sessionStorage.removeItem("pulsehire_newly_added_ids_v2");
}

export async function deleteCloudAccount(userId: string) {
  if (!supabase) throw new Error("Supabase V3 indisponible.");
  const { error } = await supabase.rpc("ttj_v3_delete_account", { expected_user_id: userId });
  if (error?.code === "PGRST202" || error?.code === "42883") {
    throw new Error("La suppression du compte doit être activée dans Supabase par l’administrateur.");
  }
  if (error?.code === "42501" || error?.code === "PGRST301") {
    throw new Error("Reconnecte-toi au compte à supprimer, puis réessaie.");
  }
  if (error) throw new Error("Supabase n’a pas confirmé la suppression. Ton compte reste accessible si l’opération a échoué.");

  try {
    clearBrowserProfileData(userId);
    localStorage.removeItem(pendingProfileKey(userId));
  } catch {
    // Le compte et ses données synchronisées ont déjà été supprimés.
  }

  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session || data.session.user.id === userId) {
      try {
        const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
        if (signOutError) throw signOutError;
      } catch {
        localStorage.removeItem(authStorageKey);
      }
      localStorage.removeItem("piston_active_profile_v1");
      sessionStorage.removeItem("pulsehire_newly_added_ids_v2");
    }
  } catch {
    // La suppression côté serveur reste effective.
  }
}

export function storePendingProfile(userId: string, profile: UserProfile) {
  const { smtpAppPassword, ...accountProfile } = profile;
  localStorage.setItem(pendingProfileKey(userId), JSON.stringify(accountProfile));
}

export async function getCloudProfile(userId: string): Promise<UserProfile | null> {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase.from("ttj_v3_profiles").select("profile").eq("id", userId).maybeSingle();
  if (error) throw error;
  return (data?.profile as UserProfile | undefined) ?? null;
}

export async function initializeCloudProfile(user: User): Promise<UserProfile> {
  if (!supabase) throw new Error("Supabase V3 indisponible.");
  const email = user.email || "";
  const current = await getCloudProfile(user.id);
  if (current) return { ...current, email };

  let pending: UserProfile | null = null;
  try {
    pending = JSON.parse(localStorage.getItem(pendingProfileKey(user.id)) || "null");
  } catch {
    // Le profil peut avoir été préparé dans un autre navigateur.
  }

  const profile: UserProfile = pending && pending.email.toLowerCase() === email.toLowerCase()
    ? { ...pending, email }
    : { fullName: email.split("@")[0], email, phone: "", locations: "Bordeaux, Paris", targetMode: "TECH_ALTERNANCE" };

  const { error } = await supabase.from("ttj_v3_profiles").upsert(
    { id: user.id, profile }, { onConflict: "id", ignoreDuplicates: true }
  );
  if (error) throw error;
  try {
    localStorage.removeItem(pendingProfileKey(user.id));
  } catch {
    // Le profil est déjà enregistré.
  }
  const saved = await getCloudProfile(user.id);
  return saved ? { ...saved, email } : profile;
}

export async function saveCloudProfile(userId: string, profile: UserProfile): Promise<boolean> {
  if (!supabase || !userId) return false;
  const { smtpAppPassword, ...accountProfile } = profile;
  const { error } = await supabase.from("ttj_v3_profiles").upsert({
    id: userId, profile: accountProfile, updated_at: new Date().toISOString()
  }, { onConflict: "id" });
  if (error) console.error("Erreur de sauvegarde du profil V3 :", error.message);
  return !error;
}
