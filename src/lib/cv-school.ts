const schoolLabel = /^(?:école|ecole|université|universite|établissement|etablissement)(?:\s*\/\s*(?:université|universite|école|ecole))?(?:\s+(actuel(?:le)?))?\s*:\s*(.+)$/i;
const educationTitle = /^(?:formation(?:s| académique| initiale)?|enseignement|education|études|parcours académique|diplômes?)\s*:?$/i;
const endOfEducation = /^(?:expériences?(?: professionnelles?)?|compétences|projets|langues|certifications|centres d.intérêt)\s*:?$/i;
const degree = /\b(?:bachelor|master|licence|dipl[oô]me|bts|but|ingénieur|bac\s*\+\s*[1-8])\b/i;

function singleCandidate(values: string[]): string {
  const unique = new Map<string, string>();
  for (const value of values) {
    const clean = value.trim().replace(/\s+/g, " ");
    if (clean.length >= 2 && clean.length <= 100) unique.set(clean.toLocaleLowerCase("fr"), clean);
  }
  return unique.size === 1 ? unique.values().next().value || "" : "";
}

export function extractCvSchool(text: string): string {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const labelled = lines.flatMap(line => {
    const match = line.match(schoolLabel);
    return match ? [{ current: Boolean(match[1]), school: match[2] }] : [];
  });
  const current = labelled.filter(value => value.current);
  if (current.length) return singleCandidate(current.map(value => value.school));
  if (labelled.length) return singleCandidate(labelled.map(value => value.school));

  let inEducation = false;
  const candidates: string[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (educationTitle.test(line)) {
      inEducation = true;
      continue;
    }
    if (endOfEducation.test(line)) {
      inEducation = false;
      continue;
    }
    if (!inEducation && !degree.test(line) && !degree.test(lines[index - 1] || "")) continue;
    const institution = line.match(/^(?:universit[eé]|[eé]cole|institut|lyc[eé]e)\s+[^|;:]+$/i)?.[0];
    const named = line.match(/\b(?:EFREI|EPITECH|EPITA|KEDGE|INSEEC|ESGI|CESI|YNOV)\b/i)?.[0];
    if (institution) candidates.push(institution);
    else if (named) candidates.push(named.toUpperCase());
  }
  return singleCandidate(candidates);
}
