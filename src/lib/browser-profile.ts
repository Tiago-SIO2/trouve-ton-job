import type { UserProfile } from "./types";

const activeProfileKey = "piston_active_profile_v1";
const profileKey = (email: string) => "ttj_browser_profile:" + email.trim().toLowerCase();

export function rememberBrowserProfile(profile: UserProfile) {
  if (!profile.email?.trim()) return;
  const { smtpAppPassword, ...saved } = profile;
  localStorage.setItem(profileKey(profile.email), JSON.stringify(saved));
}

export function readBrowserProfile(email: string): UserProfile | null {
  const identity = email.trim().toLowerCase();
  if (!identity) return null;
  for (const key of [activeProfileKey, profileKey(identity)]) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      const profile = JSON.parse(raw) as UserProfile | null;
      if (profile?.email?.trim().toLowerCase() === identity && profile.fullName?.trim()) return profile;
    } catch {
      // Continue with the other stored profile.
    }
  }
  return null;
}

export function forgetBrowserProfile(email: string) {
  localStorage.removeItem(profileKey(email));
}
