import type { UserProfile } from "./types";

export function candidateAgreement(civility: UserProfile["civility"]) {
  if (civility === "MADAME") return "Parle de la candidate à la première personne et accorde au féminin si nécessaire (étudiante, motivée, ravie).";
  if (civility === "MONSIEUR") return "Parle du candidat à la première personne et accorde au masculin si nécessaire (étudiant, motivé, ravi).";
  return "Parle à la première personne avec des formulations neutres, par exemple « En formation », sans déduire le genre du prénom.";
}

export function candidateOpening(civility: UserProfile["civility"], education: string) {
  if (!education) return "Je";
  const prefix = civility === "MADAME" ? "Actuellement étudiante en" : civility === "MONSIEUR" ? "Actuellement étudiant en" : "Actuellement en";
  return `${prefix} ${education}, je`;
}

// Harmonise les auto-descriptions courantes sans modifier les intitulés de poste ni les destinataires.
export function alignCandidateWording(text: string, civility: UserProfile["civility"]) {
  const opening = civility === "MADAME" ? "Actuellement étudiante" : civility === "MONSIEUR" ? "Actuellement étudiant" : "Actuellement en formation";
  let result = text.replace(/\bactuellement étudiant(?:e)?\b(?: en\b)?/gi, phrase => {
    const followedByEn = / en$/i.test(phrase);
    const replacement = followedByEn && !civility ? "Actuellement en" : opening + (followedByEn ? " en" : "");
    return /^[a-z]/.test(phrase) ? replacement[0].toLowerCase() + replacement.slice(1) : replacement;
  });
  const title = civility === "MADAME" ? "étudiante" : civility === "MONSIEUR" ? "étudiant" : "en formation";
  result = result.replace(/\b(je suis(?: actuellement)?) étudiant(?:e)?\b(?: en\b)?/gi, (phrase, subject: string) =>
    subject + " " + (/ en$/i.test(phrase) ? (civility ? title + " en" : "en") : title));
  return result.replace(/\b(je (?:suis|serais)) (ravie?|heureux|heureuse|motivée?|intéressée?)\s+de\b/gi,
    (_phrase, subject: string, adjective: string) => {
      if (!civility) return /^je serais$/i.test(subject) ? "Je souhaiterais" : "Je souhaite";
      const base = adjective.toLowerCase() === "heureuse" ? "heureux" : adjective.toLowerCase().replace(/e$/, "");
      return subject + " " + (civility === "MADAME" ? (base === "heureux" ? "heureuse" : base + "e") : base) + " de";
    });
}
