import { alignCandidateWording, candidateAgreement } from "@/lib/candidate-wording";
import { NextResponse } from "next/server";
import { formatPoliteSalutation } from "@/lib/letter";
import { getSectorConfig } from "@/lib/sectors";
import { UserProfile } from "@/lib/types";

function buildFallbackFollowUpEmail(
  company: string,
  title: string,
  followUpNumber: number,
  salutation: string,
  candidateName: string,
  candidatePhone: string,
  isStage = false,
  userProfile?: UserProfile
): string {
  const level = followUpNumber >= 2 ? "Je reviens une dernière fois vers vous" : "Je reviens vers vous";
  const skills = (userProfile?.skills || []).slice(0, 3).join(", ");
  return [
    salutation,
    `${level} au sujet de ma candidature pour ${isStage ? "un stage" : "une alternance"} chez ${company}${title ? ` pour « ${title} »` : ""}.`,
    skills ? `Je souhaiterais échanger sur vos missions et sur la manière dont mes compétences en ${skills} pourraient y contribuer.`
      : "Je reste disponible pour échanger sur les missions et ma candidature.",
    "Je vous remets mon CV en pièce jointe et reste à votre disposition pour un échange.",
    "Bien cordialement,", [candidateName, candidatePhone].filter(Boolean).join("\n")
  ].join("\n\n");
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const company: string = body.company || "votre entreprise";
    const isStage: boolean = body.category === "STAGE";
    const title: string = body.title || (isStage ? "Stage" : "Alternance");
    const firstEmail: string = body.firstEmail || "";
    const followUpNumber: number = typeof body.followUpNumber === "number" ? body.followUpNumber : 1;
    const directorName: string | undefined = body.directorName;
    const recipientEmail: string | undefined = body.recipientEmail;
    const userProfile: UserProfile | undefined = body.userProfile;

    if (!userProfile?.fullName) return NextResponse.json({error:"Profil manquant"},{status:400});
    const candidateName = userProfile.fullName;
    const candidatePhone = userProfile?.phone || "";
    const salutation = formatPoliteSalutation(directorName, recipientEmail);
    const sector = getSectorConfig(userProfile?.sectorId);

    const apiKey = (process.env.V3_GEMINI_API_KEY || "").trim();
    const fallbackText = buildFallbackFollowUpEmail(
      company,
      title,
      followUpNumber,
      salutation,
      candidateName,
      candidatePhone,
      isStage,
      userProfile
    );

    if (!apiKey) {
      return NextResponse.json({
        success: true,
        followUpEmail: fallbackText,
        followUpNumber,
        isFallback: true
      });
    }

    const prompt = `Tu es ${candidateName}, en ${userProfile.techDegree || sector.label}${userProfile.techSchool ? ` à ${userProfile.techSchool}` : ""}.
Rédige un e-mail de RELANCE (${followUpNumber === 1 ? "1ère relance à J+5" : "2ème et dernière relance courtoise"}) pour ${company} concernant le poste « ${title} » (${isStage ? "STAGE — interdit de mentionner durée ou alternance" : `ALTERNANCE, rythme : ${userProfile.techRhythm || "à préciser"}`}).
Compétences du CV : ${(userProfile.skills || []).slice(0, 5).join(", ")}.
Rappel du 1er mail : """${firstEmail.slice(0, 700)}"""

CONSIGNES :
- 3 paragraphes courts, sobre, courtois et pro.
- Commence par "${salutation}".
- Inclus la phrase "Je vous remets mon CV en pièce jointe et reste à votre disposition pour un échange."
- Termine par :
Bien cordialement,

${candidateName}${candidatePhone ? `\n${candidatePhone}` : ""}
- ZÉRO astérisque, ZÉRO markdown, ZÉRO ligne Objet.
${candidateAgreement(userProfile.civility)}`;
    for (const modelName of [
      "gemini-flash-lite-latest",
      "gemini-2.5-flash",
      "gemini-flash-latest"
    ]) {
      try {
        const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
        const res = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.55, maxOutputTokens: 500 }
          }),
          signal: AbortSignal.timeout(6000)
        });

        if (res.ok) {
          const data = await res.json();
          const parts: Array<{ text?: string; thought?: boolean }> = data.candidates?.[0]?.content?.parts || [];
          let text = parts
            .filter((p) => !p.thought && typeof p.text === "string")
            .map((p) => p.text)
            .join("")
            .replace(/^```[a-z]*\n?/i, "")
            .replace(/\n?```$/i, "")
            .replace(/\*\*/g, "")
            .replace(/\*/g, "")
            .replace(/^Objet\s*:[^\n]+\n+/i, "")
            .trim();

          if (text) {
            if (candidatePhone && !text.includes(candidatePhone)) {
              text += `\n\nBien cordialement,\n\n${candidateName}\n${candidatePhone}`;
            }
            return NextResponse.json({
              success: true,
              followUpEmail: alignCandidateWording(text, userProfile.civility),
              followUpNumber,
              isFallback: false
            });
          }
        }
      } catch {
        // Try next model
      }
    }

    return NextResponse.json({
      success: true,
      followUpEmail: fallbackText,
      followUpNumber,
      isFallback: true
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur lors de la génération de la relance" },
      { status: 500 }
    );
  }
}
