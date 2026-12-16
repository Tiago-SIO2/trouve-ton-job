const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const accessCookie = "ttj_v3_access";
export const accessDuration = 8 * 60 * 60;

async function signingKey() {
  const secret = process.env.V3_ACCESS_SECRET;
  if (!secret || secret.length < 32) throw new Error("V3_ACCESS_SECRET absent");
  const code = process.env.V3_INVITE_CODE;
  if (!code) throw new Error("V3_INVITE_CODE absent");
  return crypto.subtle.importKey("raw", encoder.encode(secret + ":" + code), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...Array.from(bytes))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function decode(value: string) {
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
}

export async function createAccessSession() {
  const payload = encode(encoder.encode(JSON.stringify({ expiresAt: Date.now() + accessDuration * 1000 })));
  const signature = await crypto.subtle.sign("HMAC", await signingKey(), encoder.encode(payload));
  return payload + "." + encode(new Uint8Array(signature));
}

export async function hasAccessSession(value?: string) {
  if (!value || value.length > 1024) return false;
  try {
    const [payload, signature, ...rest] = value.split(".");
    if (!payload || !signature || rest.length) return false;
    const valid = await crypto.subtle.verify("HMAC", await signingKey(), decode(signature), encoder.encode(payload));
    if (!valid) return false;
    const session = JSON.parse(decoder.decode(decode(payload)));
    return typeof session.expiresAt === "number" && session.expiresAt > Date.now();
  } catch {
    return false;
  }
}
