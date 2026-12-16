"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CandidateCivility } from "@/components/CandidateCivility";
import { readBrowserProfile, rememberBrowserProfile } from "@/lib/browser-profile";
import { CvExperienceItem, StudentCvProfile, UserProfile } from "@/lib/types";
import {
  getSectorConfig,
  SECTOR_LIST,
  SectorId
} from "@/lib/sectors";
import {
  isSupabaseConfigured,
  supabase,
  storePendingProfile
} from "@/lib/supabase";
import {
  Laptop,
  Coffee,
  User,
  Mail,
  Lock,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Database,
  FileText,
  ShieldCheck,
  Sparkles,
  Clock,
  Upload,
  GraduationCap,
  MapPin,
  Briefcase,
  Building2,
  Plus,
  X,
  Target,
  Check
} from "lucide-react";

function computeUserKey(email: string): string {
  return (email || "guest").toLowerCase().replace(/[^a-z0-9]/g, "_");
}

function saveUploadedCvForUser(email: string, fileName: string, base64: string, sizeBytes: number, targetMode: string) {
  try {
    const uKey = computeUserKey(email);
    const cvId = `cv-ai-${Date.now()}`;
    const newCv: StudentCvProfile = {
      id: cvId,
      name: fileName.replace(/\.pdf$/i, ""),
      fileName,
      base64,
      sizeBytes,
      uploadedAt: new Date().toISOString()
    };
    const rawList = localStorage.getItem(`pulsehire_student_cvs_${uKey}`);
    const existing: StudentCvProfile[] = rawList ? JSON.parse(rawList) : [];
    const deduped = [newCv, ...existing.filter((c) => c.fileName !== fileName)].slice(0, 6);
    localStorage.setItem(`pulsehire_student_cvs_${uKey}`, JSON.stringify(deduped));
    localStorage.setItem(`pulsehire_selected_cv_${uKey}`, cvId);

    const rawByUniv = localStorage.getItem(`pulsehire_cv_by_universe_${uKey}`);
    const byUniv: Record<string, string> = rawByUniv ? JSON.parse(rawByUniv) : {};
    byUniv[targetMode === "STAGE" ? "STAGE" : "TECH"] = cvId;
    localStorage.setItem(`pulsehire_cv_by_universe_${uKey}`, JSON.stringify(byUniv));
  } catch {
    // Ignore storage quota errors
  }
}

export default function ConnexionPage() {
  const router = useRouter();
  const cvInputRef = useRef<HTMLInputElement | null>(null);

  const [authMode, setAuthMode] = useState<"SIGNIN" | "SIGNUP">("SIGNUP");
  const [signupStep, setSignupStep] = useState<1 | 2 | 3>(1);
  const [reviewProfile, setReviewProfile] = useState(false);

  // Credentials & identity
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [civility, setCivility] = useState<UserProfile["civility"]>();
  const [phone, setPhone] = useState("");

  // Multi-sector AI profile fields
  const [sectorId, setSectorId] = useState<SectorId>("marketing");
  const [school, setSchool] = useState("");
  const [degree, setDegree] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [locations, setLocations] = useState("Bordeaux, Paris");
  const [rhythm, setRhythm] = useState("");
  const [targetChoice, setTargetChoice] = useState<"TECH_ALTERNANCE" | "STAGE" | "STUDENT_JOB" | "BOTH">("TECH_ALTERNANCE");
  const [skills, setSkills] = useState<string[]>([]);
  const [skillDraft, setSkillDraft] = useState("");
  const [experiences, setExperiences] = useState<CvExperienceItem[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const [aiSummary, setAiSummary] = useState("");
  const [aiStrengths, setAiStrengths] = useState<string[]>([]);
  const [recommendedKeywords, setRecommendedKeywords] = useState<string[]>([]);
  const [aiScore, setAiScore] = useState<number | null>(null);
  const [aiTip, setAiTip] = useState("");
  const [cvText, setCvText] = useState("");

  // Uploaded PDF state
  const [uploadedCvMeta, setUploadedCvMeta] = useState<{
    fileName: string;
    base64: string;
    sizeBytes: number;
  } | null>(null);
  const [isAnalyzingCv, setIsAnalyzingCv] = useState(false);
  const [analysisDone, setAnalysisDone] = useState(false);
  const localTestOnly = !isSupabaseConfigured();

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const cloudActive = isSupabaseConfigured();

  useEffect(() => {
    let wantsSignupOrDemo = false;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("compte") === "supprime") {
        setSuccessMsg("Ton compte a été supprimé.");
        wantsSignupOrDemo = true;
      }
      if (params.get("profil") === "supprime") {
        setSuccessMsg("Ton profil et son suivi ont été supprimés de ce navigateur.");
      }
      if (params.get("cloud") === "unavailable") {
        setErrorMsg("Le profil synchronisé est indisponible. Réessaie dans un instant.");
        wantsSignupOrDemo = true;
      }
      if (params.get("mode") === "signup" || params.get("onboarding") === "1") {
        setAuthMode("SIGNUP");
        wantsSignupOrDemo = true;
      }
      if (params.get("switch") === "1") {
        wantsSignupOrDemo = true;
      }
    } catch {
      // Ignore
    }

    if (!wantsSignupOrDemo && isSupabaseConfigured() && supabase) {
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.user) {
          router.replace("/");
        }
      });
    } else if (!isSupabaseConfigured()) {
      try {
        const saved = localStorage.getItem("piston_active_profile_v1");
        if (saved) {
          const parsed: UserProfile = JSON.parse(saved);
          if (parsed.email) setEmail(parsed.email);
          if (parsed.fullName) setFullName(parsed.fullName);
          if (parsed.sectorId) setSectorId(parsed.sectorId);
        }
      } catch {
        // Ignore
      }
    }
  }, [router]);

  const activeSector = getSectorConfig(sectorId);

  async function runAiCvAnalysis(pdfPayload?: { fileName: string; base64: string; sizeBytes: number }) {
    setIsAnalyzingCv(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch("/api/analyze-cv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pdfBase64: pdfPayload?.base64 || uploadedCvMeta?.base64 || undefined,
          fileName: pdfPayload?.fileName || uploadedCvMeta?.fileName || undefined,
          rawText: pdfPayload || uploadedCvMeta ? undefined : cvText.trim() || undefined,
          hints: {
            fullName: fullName.trim() || undefined,
            email: email.trim() || undefined,
            phone: phone.trim() || undefined,
            city: locations.trim() || undefined,
            school: school.trim() || undefined,
            degree: degree.trim() || undefined,
            sectorId: analysisDone ? sectorId : undefined,
            targetRole: targetRole.trim() || undefined
          }
        })
      });

      const data = await res.json();
      if (!res.ok || !data?.analysis) {
        setErrorMsg(data?.error || "Impossible d'analyser le CV pour le moment.");
        return;
      }

      const a = data.analysis;
      if (a.fullName) setFullName(a.fullName);
      if (a.email && !email.trim()) setEmail(a.email);
      if (a.phone) setPhone(a.phone);
      if (a.city) setLocations(a.city);
      if (a.school) setSchool(a.school);
      if (a.degree) setDegree(a.degree);
      if (a.rhythm) setRhythm(a.rhythm);
      if (a.sectorId) setSectorId(a.sectorId);
      if (a.targetRole) setTargetRole(a.targetRole);
      if (a.searchType) setTargetChoice(a.searchType);
      if (Array.isArray(a.skills)) setSkills(a.skills);
      if (Array.isArray(a.experiences)) setExperiences(a.experiences);
      if (Array.isArray(a.projects)) setProjects(a.projects);
      if (a.aiSummary) setAiSummary(a.aiSummary);
      if (Array.isArray(a.aiStrengths)) setAiStrengths(a.aiStrengths);
      if (Array.isArray(a.recommendedKeywords)) setRecommendedKeywords(a.recommendedKeywords);
      setAiScore(!a.isFallback && typeof a.aiScore === "number" ? a.aiScore : null);
      if (a.aiTip) setAiTip(a.aiTip);
      if (a.cvText) setCvText(a.cvText);

      setAnalysisDone(true);
      setReviewProfile(true);
      setSuccessMsg(
        data.isFallback
          ? data.reason === "gemini_not_configured"
            ? "Gemini n’est pas encore configuré. Le profil proposé vient de la lecture simple du CV."
            : "Gemini est indisponible. Le profil proposé vient de la lecture simple du CV."
          : `CV analysé par Gemini IA · Secteur détecté : ${a.sectorLabel} (${a.aiScore}/100)`
      );
    } catch {
      setErrorMsg("Erreur réseau pendant l'analyse IA du CV.");
    } finally {
      setIsAnalyzingCv(false);
    }
  }

  function handleCvFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setErrorMsg("Importe un CV au format PDF (.pdf) pour l'analyse IA.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setErrorMsg("Le PDF dépasse 3 Mo. Compresse-le légèrement avant l'analyse.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",").pop() || "" : result;
      const meta = { fileName: file.name, base64, sizeBytes: file.size };
      setUploadedCvMeta(meta);
      setAuthMode("SIGNUP");
      setErrorMsg(null);
      setSuccessMsg(null);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  function buildFinalUserProfile(overrideEmail?: string): UserProfile {
    const cfg = getSectorConfig(sectorId);
    const effectiveSkills = skills;
    const effectiveKeywords = recommendedKeywords.length > 0 ? recommendedKeywords : cfg.boardKeywords.slice(0, 5);
    const effectiveEmail = (overrideEmail || email).trim() || `candidat.${sectorId}@local.invalid`;
    const effectiveName = fullName.trim() || effectiveEmail.split("@")[0];

    return {
      fullName: effectiveName,
      civility,
      email: effectiveEmail,
      phone: phone.trim(),
      locations: locations.trim() || "Bordeaux, Paris",
      targetMode: targetChoice,
      sectorId,
      sectorLabel: cfg.label,
      targetRole: targetRole.trim() || cfg.roleExamples[0],
      techSchool: school.trim() || undefined,
      techDegree: degree.trim() || undefined,
      techRhythm: rhythm.trim() || cfg.defaultRhythm,
      skills: effectiveSkills,
      experiences,
      projects,
      aiSummary:
        aiSummary.trim() ||
        `Profil ${cfg.label} ciblant un poste de ${targetRole.trim() || cfg.roleExamples[0]}${school.trim() ? ` (${school.trim()})` : ""}.`,
      aiStrengths: aiStrengths.length > 0 ? aiStrengths : undefined,
      recommendedKeywords: effectiveKeywords,
      aiScore: aiScore ?? undefined,
      aiTip: aiTip.trim() || undefined,
      cvText:
        cvText.trim() ||
        `${effectiveName} — ${[degree.trim(), school.trim()].filter(Boolean).join(" à ")}. Secteur : ${cfg.label} (${targetRole.trim() || cfg.roleExamples[0]}). Compétences : ${effectiveSkills.join(", ")}.`,
      cvFileName: uploadedCvMeta?.fileName,
      cvAnalyzedAt: new Date().toISOString(),
      isDemoLocal: localTestOnly || !isSupabaseConfigured()
    };
  }

  function handleLaunchLocalPreview() {
    const prof = buildFinalUserProfile();
    try {
      rememberBrowserProfile(prof);
      localStorage.setItem("piston_active_profile_v1", JSON.stringify(prof));
      localStorage.setItem("pulsehire_local_override_profile_v1", "true");
      localStorage.setItem(
        "pulsehire_active_universe_v1",
        prof.targetMode === "STAGE" ? "STAGE" : "TECH"
      );
      if (uploadedCvMeta) {
        saveUploadedCvForUser(
          prof.email,
          uploadedCvMeta.fileName,
          uploadedCvMeta.base64,
          uploadedCvMeta.sizeBytes,
          prof.targetMode
        );
      }
    } catch {
      setErrorMsg("Stockage local indisponible. Vérifie la place disponible dans le navigateur.");
      return;
    }
    setSuccessMsg("Ouverture de ton espace local…");
    setTimeout(() => router.push("/"), 350);
  }

  async function handleCloudAuth(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (authMode === "SIGNUP" && signupStep === 1) {
      if (localTestOnly) setPassword("");
      setSignupStep(2);
      return;
    }

    if (authMode === "SIGNUP" && signupStep === 2) {
      if (reviewProfile) setSignupStep(3);
      else setReviewProfile(true);
      return;
    }

    if (authMode === "SIGNUP" && (localTestOnly || !isSupabaseConfigured() || !supabase)) {
      handleLaunchLocalPreview();
      return;
    }

    if (!isSupabaseConfigured() || !supabase) {
      try {
        const saved = readBrowserProfile(email);
        if (!saved) {
          setErrorMsg("Aucun profil pour cette adresse sur ce navigateur. Choisis Inscription pour en créer un.");
          return;
        }
        rememberBrowserProfile(saved);
        localStorage.setItem("piston_active_profile_v1", JSON.stringify(saved));
        localStorage.setItem("pulsehire_local_override_profile_v1", "true");
        localStorage.setItem("pulsehire_active_universe_v1", saved.targetMode === "STAGE" ? "STAGE" : "TECH");
        router.replace("/");
      } catch {
        setErrorMsg("Impossible de retrouver ton profil sur ce navigateur.");
      }
      return;
    }

    if (!email.trim() || !password.trim()) {
      setErrorMsg("Merci de renseigner ton e-mail et ton mot de passe.");
      return;
    }

    setIsLoading(true);

    try {
      if (authMode === "SIGNUP") {
        const profile = buildFinalUserProfile();
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: new URL("/connexion", window.location.origin).href }
        });
        if (error) throw error;
        if (!data.user) throw new Error("Impossible de créer le compte.");

        try {
          storePendingProfile(data.user.id, profile);
          if (uploadedCvMeta) {
            saveUploadedCvForUser(data.user.id, uploadedCvMeta.fileName, uploadedCvMeta.base64,
              uploadedCvMeta.sizeBytes, profile.targetMode);
          }
        } catch {
          setSuccessMsg("Compte créé. Le profil pourra être complété après la connexion.");
        }

        setPassword("");
        if (!data.session) {
          setAuthMode("SIGNIN");
          setSuccessMsg("Consulte tes e-mails pour confirmer ton adresse, puis connecte-toi.");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) {
          throw new Error(error.message === "Invalid login credentials"
            ? "E-mail ou mot de passe incorrect." : error.message);
        }
        setPassword("");
      }
      localStorage.removeItem("pulsehire_local_override_profile_v1");
      router.replace("/");
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur de connexion inattendue.");
    } finally {
      setIsLoading(false);
    }
  }

  function addSkillTag() {
    const clean = skillDraft.trim();
    if (!clean) return;
    if (!skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSkills((prev) => [...prev, clean].slice(0, 14));
    }
    setSkillDraft("");
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 flex flex-col relative overflow-x-hidden font-sans selection:bg-blue-600 selection:text-white">
      <div className="pointer-events-none hidden dark:block absolute -top-40 left-1/2 -translate-x-1/2 w-[780px] h-[360px] bg-blue-600/15 rounded-full blur-[150px]" />

      {/* Input PDF caché */}
      <input
        ref={cvInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={handleCvFileChange}
        className="hidden"
      />

      {/* Barre supérieure */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div className="h-14 px-4 sm:px-8 flex items-center justify-between">
          <Link href="/connexion" className="flex items-center gap-2.5 group">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl overflow-hidden flex items-center justify-center shadow-md shadow-blue-600/25 border border-white/20 shrink-0">
              <img src="/logo.png?v=4" alt="TrouveTonJob" className="w-full h-full object-cover" />
            </div>
            <span className="font-semibold text-sm sm:text-[15px] tracking-tight text-slate-900 dark:text-white">
              Trouve<span className="text-blue-600 dark:text-blue-400">TonJob</span>
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-500/10 border border-blue-200/80 dark:border-blue-500/25 text-[11px] font-medium text-blue-700 dark:text-blue-300">
              <Sparkles className="w-3 h-3" />
              <span>Stages et alternances</span>
            </span>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <span className={`w-1.5 h-1.5 rounded-full ${cloudActive ? "bg-emerald-500" : "bg-blue-500"}`} />
              <span>{cloudActive ? "Profil synchronisé" : "Bêta V3"}</span>
            </div>
          </div>
        </div>
      </header>

      {/* Split-View Multi-Secteurs + Formulaire d'onboarding IA */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-8 lg:py-12 flex items-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start w-full">
          {/* Colonne Gauche : Vision Multi-Secteurs + Accès Démo Local */}
          <div className="lg:col-span-6 space-y-6 lg:pt-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Stages et alternances · {SECTOR_LIST.length} filières</span>
            </div>

            <div className="space-y-3">
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
                Trouve ton stage{" "}
                <span className="text-slate-500 dark:text-slate-400">
                  ou ton alternance.
                </span>
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                Crée ton profil ou importe un CV fictif pour tester la bêta. Compare tes compétences aux missions et prépare tes lettres. {cloudActive ? "Connecte-toi pour retrouver ton profil et ton suivi sur tes appareils." : "Ton profil et tes candidatures restent sur ce navigateur."}
              </p>
            </div>

            {/* Nuage des secteurs couverts */}
            <div className="flex flex-wrap gap-1.5">
              {SECTOR_LIST.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSectorId(s.id);
                    setAuthMode("SIGNUP");
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all cursor-pointer ${
                    authMode === "SIGNUP" && sectorId === s.id
                      ? "bg-blue-600 border-blue-500 text-white shadow-sm"
                      : "bg-white dark:bg-[#0D1424] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-400/50"
                  }`}
                >
                  {s.shortLabel}
                </button>
              ))}
            </div>

            {/* 3 Piliers Différenciants (Anti-Spam Sniper) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800/90 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">Lettres ciblées</span>
                  <span className="text-[10px] font-medium text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/15 px-1.5 py-0.5 rounded">
                    CV
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Prépare une lettre à partir des compétences de ton profil et des missions de l&apos;offre.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800/90 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">Radar par filière</span>
                  <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/15 px-1.5 py-0.5 rounded">
                    RADAR
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Explore les offres autour de ta ville et repère les compétences demandées.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800/90 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">Candidatures</span>
                  <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/15 px-1.5 py-0.5 rounded">
                    SUIVI
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Envoie tes candidatures de stage ou d’alternance et retrouve-les dans le suivi.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{cloudActive ? "Profil et suivi synchronisés" : "Données sur ce PC"}</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Suivi par profil</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                <span>Toutes les villes de France</span>
              </span>
            </div>
          </div>

          {/* Colonne Droite : Carte Connexion / Onboarding IA Multi-Secteurs */}
          <div className="lg:col-span-6">
            <div className="bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800/90 rounded-2xl p-5 sm:p-6 shadow-[0_4px_20px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.5)] space-y-4">
              <div role="group" aria-label="Accès à TrouveTonJob" className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-[#080E1D]">
                {([{ id: "SIGNIN", label: "Connexion" }, { id: "SIGNUP", label: "Inscription" }] as const).map(mode => (
                  <button key={mode.id} type="button" aria-pressed={authMode === mode.id} disabled={isLoading || isAnalyzingCv}
                    onClick={() => {
                      if (authMode === mode.id) return;
                      setAuthMode(mode.id);
                      setPassword("");
                      setSignupStep(1);
                      setReviewProfile(false);
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className={`min-h-10 rounded-lg px-3 text-sm font-semibold transition-colors disabled:opacity-50 ${authMode === mode.id
                      ? "bg-blue-600 text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
                    {mode.label}
                  </button>
                ))}
              </div>
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                    {authMode === "SIGNIN"
                      ? "Retrouve ton espace"
                      : signupStep === 1
                      ? "Inscription (Étape 1/3)"
                      : signupStep === 2 ? "Analyse du CV (Étape 2/3)" : "Envoi des e-mails (Étape 3/3 · Facultatif)"}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {authMode === "SIGNIN"
                      ? cloudActive ? "Connecte-toi pour retrouver tes candidatures et tes relances." : "Saisis l’adresse de ton profil enregistré sur ce navigateur."
                      : signupStep === 1
                      ? cloudActive ? "Renseigne ton adresse e-mail et ton mot de passe." : "Renseigne ton adresse e-mail pour créer ton profil sur ce navigateur."
                      : signupStep === 2 ? "Importe un CV PDF ou remplis ton profil à la main." : "Tu peux passer cette étape et ouvrir ton espace."}
                  </p>
                </div>
                {authMode === "SIGNUP" && signupStep > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setSuccessMsg(null);
                      if (signupStep === 3) setSignupStep(2);
                      else if (reviewProfile) setReviewProfile(false);
                      else setSignupStep(1);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    <span>Retour</span>
                  </button>
                )}
              </div>

              {/* Messages d'erreur / succès */}
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-400 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              <a href="/guide-email" className="mb-4 block text-sm text-blue-600 dark:text-blue-300">Guide de l’envoi par e-mail</a>
              <form onSubmit={handleCloudAuth} className="space-y-4">
                {authMode === "SIGNIN" ? (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        <span>Adresse e-mail</span>
                      </label>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        placeholder="nom@domaine.fr"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 focus:border-blue-600 dark:focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none transition-all"
                      />
                    </div>

                    {cloudActive && <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-slate-400" />
                        <span>Mot de passe</span>
                      </label>
                      <input
                        type="password"
                        required
                        autoComplete="current-password"
                        placeholder="••••••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 focus:border-blue-600 dark:focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none transition-all"
                      />
                    </div>}

                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white font-semibold py-2.5 px-4 rounded-xl text-xs transition-colors shadow-sm shadow-blue-600/25 disabled:opacity-50 cursor-pointer"
                    >
                      {isLoading ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>Connexion en cours...</span>
                        </>
                      ) : (
                        <>
                          <span>{cloudActive ? "Se connecter" : "Ouvrir mon profil"}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </>
                ) : signupStep === 1 ? (
                  <div className="space-y-4">
                    <label className="grid gap-1 text-xs">
                      Adresse e-mail
                      <input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" />
                    </label>
                    {cloudActive && <label className="grid gap-1 text-xs">
                      Mot de passe
                      <input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={event => setPassword(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" />
                    </label>}
                    <button type="submit" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">Continuer vers le CV</button>
                  </div>
                ) : signupStep === 3 ? (
                  <div className="space-y-4">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      Pour envoyer des candidatures par lots de 5 ou 10 depuis le radar, utilise un mot de passe d’application Google associé à ton compte Gmail.
                    </p>
                    <a href="/guide-email" className="block text-sm text-blue-600 dark:text-blue-300">Voir le guide de configuration Gmail</a>
                    <button type="submit" disabled={isLoading} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{isLoading ? "Création du compte…" : cloudActive ? "Passer et créer mon compte" : "Passer et ouvrir mon espace"}</button>
                  </div>
                ) : !reviewProfile ? (
                  <>
                    {/* ZONE D'ANALYSE CV PDF PAR IA */}
                    <div
                      onClick={() => !isAnalyzingCv && cvInputRef.current?.click()}
                      className={`p-4 rounded-2xl border-2 border-dashed transition-all cursor-pointer ${
                        isAnalyzingCv
                          ? "border-blue-500 bg-blue-50/70 dark:bg-blue-500/10"
                          : uploadedCvMeta
                          ? "border-emerald-500/60 bg-emerald-50/50 dark:bg-emerald-500/10"
                          : "border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 bg-slate-50/80 dark:bg-[#080E1D]"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                          {isAnalyzingCv ? (
                            <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <Upload className="w-5 h-5" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white">
                            {isAnalyzingCv
                              ? "Lecture des compétences de ton CV..."
                              : uploadedCvMeta
                              ? `CV importé : ${uploadedCvMeta.fileName}`
                              : "Importer ton CV au format PDF"}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {isAnalyzingCv
                              ? "Extraction automatique en quelques secondes"
                              : "Utilise un PDF avec du texte sélectionnable pour repérer les compétences sur ce PC."}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <User className="w-3 h-3 text-slate-400" />
                          <span>Prénom &amp; Nom</span>
                        </label>
                        <input
                          type="text"
                          placeholder="Camille Laurent"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <GraduationCap className="w-3 h-3 text-slate-400" />
                          <span>École / Université</span>
                        </label>
                        <input
                          type="text"
                          placeholder="KEDGE, IAE, INSEEC, Efrei..."
                          value={school}
                          onChange={(e) => setSchool(e.target.value)}
                          className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <Briefcase className="w-3 h-3 text-slate-400" />
                          <span>Secteur visé</span>
                        </label>
                        <select
                          value={sectorId}
                          onChange={(e) => setSectorId(e.target.value as SectorId)}
                          className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none cursor-pointer"
                        >
                          {SECTOR_LIST.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          <span>Ville(s) ciblée(s)</span>
                        </label>
                        <input
                          type="text"
                          placeholder="Bordeaux, Lyon, Paris..."
                          value={locations}
                          onChange={(e) => setLocations(e.target.value)}
                          className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                        />
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400">Le clic sur « Analyser mon CV » envoie le PDF à Gemini quand le service est configuré. Pour la bêta, utilise un CV fictif.</p>
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isAnalyzingCv}
                        onClick={() => runAiCvAnalysis()}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 px-4 rounded-xl text-xs transition-colors shadow-sm shadow-blue-600/25 disabled:opacity-50 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{isAnalyzingCv ? "Analyse..." : "Analyser mon CV"}</span>
                      </button>

                      <button
                        type="submit"
                        disabled={isAnalyzingCv}
                        className="sm:w-auto inline-flex items-center justify-center gap-1.5 bg-slate-100 dark:bg-[#162038] hover:bg-slate-200 dark:hover:bg-[#1D2B4A] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-medium py-2.5 px-3.5 rounded-xl text-xs transition-colors cursor-pointer"
                      >
                        <span>Remplir mon profil à la main</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                ) : (
                  /* ÉTAPE 2 : VALIDATION DU PROFIL ANALYSÉ PAR L'IA */
                  <div className="space-y-3.5">
                    {/* Synthèse IA & Score */}
                    <div className="p-3.5 rounded-xl bg-gradient-to-br from-blue-50/90 to-indigo-50/50 dark:from-blue-500/10 dark:to-indigo-500/5 border border-blue-200/80 dark:border-blue-500/25 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Ton profil · {activeSector.label}</span>
                        </span>
                        {aiScore !== null && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                            Score CV {aiScore}/100
                          </span>
                        )}
                      </div>
                      {aiSummary && (
                        <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                          {aiSummary}
                        </p>
                      )}
                      {aiTip && (
                        <p className="text-[11px] text-blue-700 dark:text-blue-300 font-medium">
                          Conseil · {aiTip}
                        </p>
                      )}
                    </div>

                    <CandidateCivility value={civility} onChange={setCivility} />

                    {/* Secteur & Poste visé */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Secteur principal</label>
                        <select
                          value={sectorId}
                          onChange={(e) => {
                            const nextId = e.target.value as SectorId;
                            setSectorId(nextId);
                            const cfg = getSectorConfig(nextId);
                            if (!targetRole.trim()) setTargetRole(cfg.roleExamples[0]);
                            setRecommendedKeywords(cfg.boardKeywords.slice(0, 5));
                          }}
                          className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none cursor-pointer"
                        >
                          {SECTOR_LIST.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Poste recherché</label>
                        <input
                          type="text"
                          value={targetRole}
                          onChange={(e) => setTargetRole(e.target.value)}
                          placeholder={activeSector.roleExamples[0]}
                          className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                        />
                      </div>
                    </div>

                    {/* École, Diplôme & Ville */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">École / Université</label>
                        <input
                          type="text"
                          value={school}
                          onChange={(e) => setSchool(e.target.value)}
                          placeholder="Ex: KEDGE Bordeaux, IAE Lyon..."
                          className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Formation / Niveau</label>
                        <input
                          type="text"
                          value={degree}
                          onChange={(e) => setDegree(e.target.value)}
                          placeholder="Ex: Master 1 Marketing Digital"
                          className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Ville(s) cible(s)</label>
                        <input
                          type="text"
                          value={locations}
                          onChange={(e) => setLocations(e.target.value)}
                          placeholder="Bordeaux, Paris, Lyon..."
                          className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Rythme / Contrat</label>
                        <input
                          type="text"
                          value={rhythm}
                          onChange={(e) => setRhythm(e.target.value)}
                          placeholder={activeSector.defaultRhythm}
                          className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                        />
                      </div>
                    </div>

                    {/* Type de recherche */}
                    <div className="grid grid-cols-4 gap-1.5">
                      {[
                        { id: "TECH_ALTERNANCE", label: "Alternance", icon: Laptop },
                        { id: "STAGE", label: "Stage", icon: GraduationCap },
                        { id: "BOTH", label: "Les deux", icon: Target }
                      ].map((item) => {
                        const Icon = item.icon;
                        const active = targetChoice === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setTargetChoice(item.id as typeof targetChoice)}
                            className={`py-1.5 px-2 rounded-xl border text-center transition-all flex flex-col items-center gap-0.5 cursor-pointer ${
                              active
                                ? "bg-blue-600 border-blue-500 text-white font-semibold"
                                : "bg-white dark:bg-[#070B14] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span className="text-[10px]">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Compétences extraites du CV (éditables) */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Compétences détectées sur ton CV ({skills.length})
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {skills.map((sk) => (
                          <span
                            key={sk}
                            className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                          >
                            <Check className="w-2.5 h-2.5 text-emerald-500" />
                            <span>{sk}</span>
                            <button
                              type="button"
                              onClick={() => setSkills((prev) => prev.filter((x) => x !== sk))}
                              className="text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={skillDraft}
                          onChange={(e) => setSkillDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addSkillTag();
                            }
                          }}
                          placeholder="Ajouter une compétence..."
                          className="flex-1 bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none"
                        />
                        <button
                          type="button"
                          onClick={addSkillTag}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Ajouter</span>
                        </button>
                      </div>
                    </div>

                    {/* Expériences extraites (aperçu) */}
                    {experiences.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#080E1D] border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                          <Building2 className="w-3 h-3" />
                          <span>Expériences extraites pour tes lettres ({experiences.length})</span>
                        </span>
                        {experiences.slice(0, 2).map((exp, idx) => (
                          <div key={idx} className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                            <span className="font-semibold">{exp.role}</span> · {exp.company}
                            {exp.impact ? <span className="text-slate-500 dark:text-slate-400"> — {exp.impact}</span> : null}
                          </div>
                        ))}
                      </div>
                    )}

                    <button type="submit" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">Valider mon profil</button>
                  </div>
                )}
              </form>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
