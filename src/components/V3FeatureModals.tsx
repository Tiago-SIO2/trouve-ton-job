"use client";

import React, { useState } from "react";
import { CompanyWebsiteIntel, Offer, UserProfile } from "@/lib/types";
import { computeCvMatch } from "@/lib/letter";
import { getSectorConfig } from "@/lib/sectors";
import {
  X,
  Building2,
  Search,
  Phone,
  Globe,
  Sparkles,
  Check,
  Copy,
  UserCheck,
  CheckCircle2,
  Clock,
} from "lucide-react";

/**
 * Mode « Appel / Entretien dans 10 min » (Fiche Express 2 minutes — Mobile & Desktop)
 * Pour répondre comme un pro dès qu'un recruteur rappelle !
 */
export function CallPrepModal({
  offer,
  userProfile,
  intel,
  isInvestigating,
  coachText,
  isGeneratingCoach,
  onClose,
  onRunIntel,
  onRunCoach
}: {
  offer: Offer | null;
  userProfile: UserProfile;
  intel?: CompanyWebsiteIntel;
  isInvestigating: boolean;
  coachText?: string;
  isGeneratingCoach: boolean;
  onClose: () => void;
  onRunIntel: (offer: Offer) => void;
  onRunCoach: (offer: Offer) => void;
}) {
  const [copiedPitch, setCopiedPitch] = useState(false);
  const [checklist, setChecklist] = useState({ cv: false, site: false, slots: false });

  if (!offer) return null;

  const sector = getSectorConfig(userProfile.sectorId || offer.sectorId);
  const cvMatch = computeCvMatch(offer, userProfile);
  const isStage = offer.category === "STAGE";
  const websiteHref =
    intel?.websiteUrl ||
    (offer.domain && !offer.domain.includes("francetravail") && !offer.domain.includes("hellowork")
      ? `https://${offer.domain.replace(/^https?:\/\//, "")}`
      : "");

  const quickPitch = `Bonjour${offer.directorName ? ` ${offer.directorName}` : ""}, je suis ${userProfile.fullName}, en ${
        [userProfile.techDegree, userProfile.techSchool].filter(Boolean).join(" à ") || sector.label
      }. J'ai étudié l'activité de ${offer.company}${
        intel?.realActivity ? ` (${intel.realActivity.slice(0, 110)})` : ""
      } et mon expérience en ${cvMatch.matchedSkills.slice(0, 3).join(", ") || sector.shortLabel} répond directement à vos besoins sur ${offer.title}.`;

  const cvProofs: string[] = (userProfile.experiences || []).length > 0
    ? (userProfile.experiences || []).slice(0, 3).map(
        (e) => `${e.role} chez ${e.company}${e.period ? ` (${e.period})` : ""} — ${e.impact}`
      )
    : [
        `Compétences clés du CV : ${(userProfile.skills || sector.defaultSkills).slice(0, 5).join(", ")}`,
        ...(userProfile.projects || []).slice(0, 2)
      ];

  const smartQuestions = [
    intel?.callTalkingPoints?.[2] ||
      `« Quels seront les 2 projets ou priorités concrètes des 3 premiers mois pour la personne qui rejoindra ${offer.company} ? »`,
    `« Comment est organisée l'équipe au quotidien et avec quels outils travaillez-vous principalement ? »`
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[95] bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4"
      >
        {/* Header Mode Appel Express */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold">
              <Phone className="w-3 h-3" />
              <span>Mode Appel / Entretien · Lecture 2 min</span>
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white truncate">
              {offer.company}
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{offer.title}</span>
              <span>•</span>
              <span>{offer.location}</span>
              {offer.directorName && (
                <>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                    <UserCheck className="w-3.5 h-3.5 text-blue-500" />
                    {offer.directorName}
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mini Checklist Pré-Appel */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { key: "cv" as const, label: "CV sous les yeux" },
            { key: "site" as const, label: "Site ouvert" },
            { key: "slots" as const, label: "2 créneaux prêts" }
          ].map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setChecklist((prev) => ({ ...prev, [c.key]: !prev[c.key] }))}
              className={`px-2.5 py-2 rounded-xl border text-[11px] font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                checklist[c.key]
                  ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-400/60 text-emerald-700 dark:text-emerald-300"
                  : "bg-slate-50 dark:bg-[#0E1629] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
              }`}
            >
              <CheckCircle2 className={`w-3.5 h-3.5 ${checklist[c.key] ? "text-emerald-500" : "text-slate-400"}`} />
              <span className="truncate">{c.label}</span>
            </button>
          ))}
        </div>

        {/* Bloc 1 : Qui ils sont vraiment (Site Web Intel) */}
        <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-500/[0.08] border border-indigo-200/80 dark:border-indigo-500/25 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5" />
              <span>1. Ce que fait vraiment {offer.company}</span>
            </span>
            <div className="flex items-center gap-1.5">
              {websiteHref && (
                <a
                  href={websiteHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:text-blue-500"
                >
                  <Globe className="w-3 h-3" />
                  <span>Ouvrir le site</span>
                </a>
              )}
              <button
                type="button"
                disabled={isInvestigating}
                onClick={() => onRunIntel(offer)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                <Search className={`w-3 h-3 ${isInvestigating ? "animate-spin" : ""}`} />
                <span>{isInvestigating ? "Enquête en cours..." : intel ? "Actualiser l'enquête" : "Enquêter sur leur site"}</span>
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
            {intel?.realActivity || offer.companySummary || `${offer.company} (${offer.location}) — ${offer.title}`}
          </p>

          {intel?.keyOfferings && intel.keyOfferings.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {intel.keyOfferings.map((k, idx) => (
                <span
                  key={idx}
                  className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/80 dark:bg-[#0B1120] border border-indigo-200/70 dark:border-indigo-500/30 text-indigo-800 dark:text-indigo-200"
                >
                  {k}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Bloc 2 : Pitch 30 secondes */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1629] border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-blue-500" />
              <span>2. Ton Pitch 30 secondes (à dire à voix haute)</span>
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(quickPitch);
                setCopiedPitch(true);
                setTimeout(() => setCopiedPitch(false), 1800);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              {copiedPitch ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{copiedPitch ? "Copié" : "Copier"}</span>
            </button>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed italic">
            « {quickPitch} »
          </p>
        </div>

        {/* Bloc 3 : Tes 3 preuves CV */}
        <div className="p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-500/[0.07] border border-emerald-200/80 dark:border-emerald-500/20 space-y-2">
          <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" />
            <span>3. Tes preuves concrètes CV à placer ({cvMatch.score}% match)</span>
          </span>
          <ul className="space-y-1.5">
            {cvProofs.map((proof, i) => (
              <li key={i} className="text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2">
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">•</span>
                <span>{proof}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Bloc 4 : Coach IA Gemini & Questions à poser */}
        <div className="p-4 rounded-2xl bg-amber-50/60 dark:bg-amber-500/[0.08] border border-amber-200/80 dark:border-amber-500/25 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>4. Questions pièges &amp; Questions intelligentes à poser</span>
            </span>
            <button
              type="button"
              disabled={isGeneratingCoach}
              onClick={() => onRunCoach(offer)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
            >
              <Sparkles className={`w-3 h-3 ${isGeneratingCoach ? "animate-spin" : ""}`} />
              <span>{isGeneratingCoach ? "Coach IA..." : coachText ? "Régénérer Coach IA" : "Briefing Coach IA"}</span>
            </button>
          </div>

          {coachText ? (
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800 dark:text-slate-200 bg-white/80 dark:bg-[#070B14] p-3 rounded-xl border border-amber-200/60 dark:border-amber-500/20">
              {coachText}
            </pre>
          ) : (
            <ul className="space-y-1.5">
              {smartQuestions.map((q, idx) => (
                <li key={idx} className="text-xs text-slate-700 dark:text-slate-300">
                  {q}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
