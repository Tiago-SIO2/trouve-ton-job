import type { Offer } from "./types";

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export function searchTerms(value: string) {
  return normalize(value).split(/\s+/).filter(Boolean);
}

export function matchesTerms(o: Offer, terms: string[], crm = false) {
  if (!terms.length) return true;
  const text = normalize([o.company, o.title, o.location, o.address, o.contactRole,
    o.subCategory, ...(o.tags || []), crm ? o.selectedEmail : "", crm ? o.followUpStatus : ""].join(" "));
  return terms.every(term => text.includes(term));
}

export function confirmedSend(result: { emailSent?: boolean; deduplicated?: boolean } | null) {
  return result?.emailSent === true && !result.deduplicated;
}
