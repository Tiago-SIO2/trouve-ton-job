"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CandidateCivility } from "@/components/CandidateCivility";
import { readBrowserProfile, rememberBrowserProfile } from "@/lib/browser-profile";
import { getSectorConfig, SECTOR_LIST, type SectorId } from "@/lib/sectors";
import { UserProfile } from "@/lib/types";
import {
  deleteBrowserProfile,
  deleteCloudAccount,
  isSupabaseConfigured,
  supabase,
  initializeCloudProfile,
  saveCloudProfile
} from "@/lib/supabase";
import {
  User,
  Mail,
  Phone,
  MapPin,
  Lock,
  GraduationCap,
  Briefcase,
  Laptop,
  Coffee,
  Sparkles,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Database,
  Cloud,
  LogOut,
  Save,
  KeyRound,
  ShieldCheck,
  Smartphone,
  Monitor,
  Trash2
} from "lucide-react";

export default function ProfilPage() {
  const router = useRouter();

  // Profil
  const [fullName, setFullName] = useState("");
  const [civility, setCivility] = useState<UserProfile["civility"]>();
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [locations, setLocations] = useState("Bordeaux, Paris");
  const [targetMode, setTargetMode] = useState<"TECH_ALTERNANCE" | "STAGE" | "STUDENT_JOB" | "BOTH">("TECH_ALTERNANCE");
  const [sectorId, setSectorId] = useState<SectorId>("tech");
  const [techSchool, setTechSchool] = useState("");
  const [techDegree, setTechDegree] = useState("");
  const [techRhythm, setTechRhythm] = useState("2 semaines en entreprise / 1 semaine à l'école");
  const [portfolioUrl, setPortfolioUrl] = useState("");

  // Mot de passe
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // État
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [cloudActive, setCloudActive] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [localAccountEmail, setLocalAccountEmail] = useState("");
  const [accountProfile, setAccountProfile] = useState<UserProfile | null>(null);
  const [confirmDeletion, setConfirmDeletion] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deletionError, setDeletionError] = useState("");

  useEffect(() => {
    async function loadData() {
      const isCloud = isSupabaseConfigured();
      setCloudActive(isCloud);

      if (isCloud && supabase) {
        try {
          const { data: { session }, error } = await supabase.auth.getSession();
          if (error) throw error;
          if (!session?.user) {
            router.replace("/connexion");
            return;
          }
          const cloudProf = await initializeCloudProfile(session.user);
          setUserId(session.user.id);
          setAccountProfile(cloudProf);
          setEmail(cloudProf.email);
          setFullName(cloudProf.fullName);
          setCivility(cloudProf.civility);
          setPhone(cloudProf.phone || "");
          setLocations(cloudProf.locations || "Bordeaux, Paris");
          setTargetMode(cloudProf.targetMode === "STUDENT_JOB" ? "TECH_ALTERNANCE" : cloudProf.targetMode || "TECH_ALTERNANCE");
          setSectorId(getSectorConfig(cloudProf.sectorId).id);
          setTechSchool(cloudProf.techSchool || "");
          setTechDegree(cloudProf.techDegree || "");
          setTechRhythm(cloudProf.techRhythm || "");
          setPortfolioUrl(cloudProf.portfolioUrl || "");
          setIsLoading(false);
        } catch {
          router.replace("/connexion?cloud=unavailable");
        }
        return;
      }

      // Fallback localStorage
      try {
        const saved = localStorage.getItem("piston_active_profile_v1");
        if (saved) {
          const parsed: UserProfile = JSON.parse(saved);
          setLocalAccountEmail(parsed.email || "");
          setFullName(parsed.fullName || "");
          setCivility(parsed.civility);
          setEmail(parsed.email || "");
          setPhone(parsed.phone || "");
          setLocations(parsed.locations || "");
          setTargetMode(parsed.targetMode === "STUDENT_JOB" ? "TECH_ALTERNANCE" : parsed.targetMode || "TECH_ALTERNANCE");
          setSectorId(getSectorConfig(parsed.sectorId).id);
          setTechSchool(parsed.techSchool || "");
          setTechDegree(parsed.techDegree || "");
          setTechRhythm(parsed.techRhythm || "");
          setPortfolioUrl(parsed.portfolioUrl || "");
        }
      } catch {
        // Ignore
      }

      setIsLoading(false);
    }

    loadData();
  }, [router]);

  useEffect(() => {
    if (!isLoading && (userId || localAccountEmail) && window.location.hash === "#supprimer-compte") {
      document.getElementById("supprimer-compte")?.focus();
    }
  }, [isLoading, userId, localAccountEmail]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setProfileMsg(null);

    const updatedProfile: UserProfile = {
      ...accountProfile,
      fullName: fullName.trim(),
      civility,
      email: email.trim(),
      phone: phone.trim(),
      locations: locations.trim() || "Bordeaux, Paris",
      targetMode,
      sectorId,
      sectorLabel: getSectorConfig(sectorId).label,
      techSchool: techSchool.trim(),
      techDegree: techDegree.trim(),
      techRhythm: techRhythm.trim(),
      portfolioUrl: portfolioUrl.trim()
    };

    try {
      if (userId && isSupabaseConfigured() && supabase) {
        if (!await saveCloudProfile(userId, updatedProfile)) throw new Error("Impossible de synchroniser le profil.");
        setAccountProfile(updatedProfile);
      } else {
        rememberBrowserProfile(updatedProfile);
        localStorage.setItem("piston_active_profile_v1", JSON.stringify(updatedProfile));
      }

      setProfileMsg({
        type: "success",
        text: userId ? "Profil enregistré et synchronisé." : "Profil enregistré sur ce navigateur."
      });
      setTimeout(() => setProfileMsg(null), 3500);
    } catch (err: any) {
      setProfileMsg({
        type: "error",
        text: err.message || "Erreur lors de l'enregistrement."
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordMsg(null);

    if (!newPassword || newPassword.length < 6) {
      setPasswordMsg({
        type: "error",
        text: "Le mot de passe doit comporter au moins 6 caractères."
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordMsg({
        type: "error",
        text: "Les deux mots de passe ne correspondent pas."
      });
      return;
    }

    if (!isSupabaseConfigured() || !supabase) {
      setPasswordMsg({
        type: "error",
        text: "Supabase n'est pas encore configuré en local. Connecte ton projet pour modifier le mot de passe."
      });
      return;
    }

    setIsUpdatingPassword(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword
      });

      if (error) {
        setPasswordMsg({
          type: "error",
          text: error.message
        });
      } else {
        setPasswordMsg({
          type: "success",
          text: "🎉 Mot de passe mis à jour avec succès !"
        });
        setNewPassword("");
        setConfirmPassword("");
        setTimeout(() => setPasswordMsg(null), 4000);
      }
    } catch (err: any) {
      setPasswordMsg({
        type: "error",
        text: err.message || "Erreur inattendue."
      });
    } finally {
      setIsUpdatingPassword(false);
    }
  }

  async function handleLogout() {
    if (isSupabaseConfigured() && supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignore
      }
    }

    try {
      if (!isSupabaseConfigured() && localAccountEmail) {
        const profile = readBrowserProfile(localAccountEmail);
        if (profile) rememberBrowserProfile(profile);
      }
      localStorage.removeItem("piston_active_profile_v1");
    } catch {
      // Ignore
    }

    router.push("/connexion");
  }

  async function handleDeleteAccount() {
    if ((!userId && !localAccountEmail) || !confirmDeletion || isDeletingAccount) return;
    setIsDeletingAccount(true);
    setDeletionError("");
    try {
      if (userId) await deleteCloudAccount(userId);
      else deleteBrowserProfile(localAccountEmail);
      window.location.replace(userId ? "/connexion?compte=supprime" : "/connexion?profil=supprime");
    } catch (error) {
      setDeletionError(error instanceof Error ? error.message : "Impossible de supprimer ton compte pour le moment.");
      setIsDeletingAccount(false);
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#080B11] text-white flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#080B11] text-slate-100 flex flex-col font-sans pb-16">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-[#0B0F19]/90 backdrop-blur-xl border-b border-white/[0.08] px-4 sm:px-8 py-3.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-bold text-slate-300 hover:text-white px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Retour aux opportunités</span>
          </Link>

          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-400 hidden sm:inline">Connecté :</span>
            <span className="text-xs font-extrabold text-white truncate max-w-[150px]">{email || fullName}</span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-8 space-y-6">
        {/* En-tête profil */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-3xl bg-[#0E131F] border border-white/[0.08] shadow-xl">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 flex items-center justify-center text-white text-xl font-black shadow-lg shadow-blue-500/25">
              {fullName.charAt(0).toUpperCase() || "T"}
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                {fullName || "Mon Espace Candidat"}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {email || "Non renseigné"} • {techDegree}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
              cloudActive
                ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                : "bg-blue-500/15 border-blue-500/30 text-blue-300"
            }`}>
              <Database className="w-3.5 h-3.5 text-emerald-400" />
              <span>{cloudActive ? "Base Supabase Active" : "Mode Local"}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/10 hidden sm:inline">PC ↔ Mobile</span>
            </div>
          </div>
        </div>

        {/* Formulaire Informations Personnelles */}
        <div className="p-6 rounded-3xl bg-[#0E131F] border border-white/[0.08] shadow-xl space-y-5">
          <div className="flex items-center justify-between border-b border-white/[0.06] pb-4">
            <div className="flex items-center gap-2.5">
              <User className="w-5 h-5 text-blue-400" />
              <div>
                <h2 className="text-sm sm:text-base font-bold text-white">Informations de Candidature</h2>
                <p className="text-xs text-slate-400">Ces informations personnalisent automatiquement tes lettres et tes e-mails.</p>
              </div>
            </div>
          </div>

          {profileMsg && (
            <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
              profileMsg.type === "success"
                ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                : "bg-rose-500/15 border-rose-500/30 text-rose-300"
            }`}>
              {profileMsg.type === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{profileMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="space-y-4">
            {/* Objectif */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                <span>Objectif de recherche</span>
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setTargetMode("TECH_ALTERNANCE")}
                  className={`p-3 rounded-xl border text-center transition flex flex-col items-center gap-1 ${
                    targetMode === "TECH_ALTERNANCE"
                      ? "bg-blue-600/20 border-blue-500 text-white shadow-md shadow-blue-500/20"
                      : "bg-[#080B11] border-white/[0.08] text-slate-400 hover:text-white"
                  }`}
                >
                  <Laptop className="w-4 h-4 text-blue-400" />
                  <span className="text-xs font-bold">Alternance</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTargetMode("STAGE")}
                  className={`p-3 rounded-xl border text-center transition flex flex-col items-center gap-1 ${
                    targetMode === "STAGE"
                      ? "bg-amber-600/20 border-amber-500 text-white shadow-md shadow-amber-500/20"
                      : "bg-[#080B11] border-white/[0.08] text-slate-400 hover:text-white"
                  }`}
                >
                  <GraduationCap className="w-4 h-4 text-amber-400" />
                  <span className="text-xs font-bold">Stage</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTargetMode("BOTH")}
                  className={`p-3 rounded-xl border text-center transition flex flex-col items-center gap-1 ${
                    targetMode === "BOTH"
                      ? "bg-purple-600/20 border-purple-500 text-white shadow-md shadow-purple-500/20"
                      : "bg-[#080B11] border-white/[0.08] text-slate-400 hover:text-white"
                  }`}
                >
                  <Sparkles className="w-4 h-4 text-purple-400" />
                  <span className="text-xs font-bold">Stage et alternance</span>
                </button>
              </div>
            </div>

            <CandidateCivility value={civility} onChange={setCivility} />

            <label className="grid gap-1 text-xs font-bold text-slate-300">
              Filière
              <select value={sectorId} onChange={event => setSectorId(getSectorConfig(event.target.value).id)}
                className="rounded-xl border border-slate-700 bg-[#080B11] px-4 py-2.5 text-sm text-white">
                {SECTOR_LIST.map(sector => <option key={sector.id} value={sector.id}>{sector.label}</option>)}
              </select>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-blue-400" />
                  <span>Nom complet</span>
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-[#080B11] border border-white/[0.08] focus:border-blue-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-blue-400" />
                  <span>Adresse E-mail</span>
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#080B11] border border-white/[0.08] focus:border-blue-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-blue-400" />
                  <span>Téléphone</span>
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+33 7 68 89 83 78"
                  className="w-full bg-[#080B11] border border-white/[0.08] focus:border-blue-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-blue-400" />
                  <span>Villes ciblées</span>
                </label>
                <input
                  type="text"
                  value={locations}
                  onChange={(e) => setLocations(e.target.value)}
                  placeholder="Bordeaux, Paris"
                  className="w-full bg-[#080B11] border border-white/[0.08] focus:border-blue-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition"
                />
              </div>
            </div>

            {/* Détails Études Tech */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5 text-indigo-400" />
                  <span>École & Diplôme préparé</span>
                </label>
                <input
                  type="text"
                  value={techDegree}
                  onChange={(e) => setTechDegree(e.target.value)}
                  placeholder="Bachelor Développeur Web & IA (3e année)"
                  className="w-full bg-[#080B11] border border-white/[0.08] focus:border-blue-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Rythme d'alternance</span>
                </label>
                <input
                  type="text"
                  value={techRhythm}
                  onChange={(e) => setTechRhythm(e.target.value)}
                  placeholder="2 semaines en entreprise / 1 semaine école"
                  className="w-full bg-[#080B11] border border-white/[0.08] focus:border-blue-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold py-2.5 px-6 rounded-xl text-xs transition shadow-lg shadow-blue-600/30 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{isSaving ? "Enregistrement..." : "Enregistrer mon profil"}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Section Sécurité & Changement de mot de passe */}
        <div className="p-6 rounded-3xl bg-[#0E131F] border border-white/[0.08] shadow-xl space-y-5">
          <div className="flex items-center justify-between border-b border-white/[0.06] pb-4">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-amber-400" />
              <div>
                <h2 className="text-sm sm:text-base font-bold text-white">Changer de Mot de Passe</h2>
                <p className="text-xs text-slate-400">Met à jour ton mot de passe sécurisé sur Supabase Cloud.</p>
              </div>
            </div>
          </div>

          {passwordMsg && (
            <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
              passwordMsg.type === "success"
                ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                : "bg-rose-500/15 border-rose-500/30 text-rose-300"
            }`}>
              {passwordMsg.type === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{passwordMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Nouveau mot de passe</span>
                </label>
                <input
                  type="password"
                  required
                  placeholder="Minimum 6 caractères"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-[#080B11] border border-white/[0.08] focus:border-amber-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Confirmer le mot de passe</span>
                </label>
                <input
                  type="password"
                  required
                  placeholder="Répète le mot de passe"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full bg-[#080B11] border border-white/[0.08] focus:border-amber-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isUpdatingPassword}
              className="inline-flex items-center gap-2 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white font-bold py-2.5 px-6 rounded-xl text-xs transition shadow-lg shadow-amber-500/25 disabled:opacity-50 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>{isUpdatingPassword ? "Mise à jour..." : "Mettre à jour mon mot de passe"}</span>
            </button>
          </form>
        </div>

        {/* Section Déconnexion */}
        <div className="p-6 rounded-3xl bg-[#0E131F] border border-rose-500/20 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <LogOut className="w-4 h-4 text-rose-400" />
              <span>Déconnexion</span>
            </h3>
            <p className="text-xs text-slate-400">
              Ferme ta session sur cet appareil. Tes candidatures et ton profil restent sauvegardés dans Supabase Cloud.
            </p>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={isDeletingAccount}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 transition text-xs font-bold shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Se déconnecter</span>
          </button>
        </div>
        {(userId || localAccountEmail) && (
          <section id="supprimer-compte" aria-labelledby="titre-suppression" tabIndex={-1}
            className="scroll-mt-24 space-y-3 rounded-3xl border border-rose-500/25 bg-[#0E131F] p-6 shadow-xl">
            <h3 id="titre-suppression" className="flex items-center gap-2 text-sm font-bold text-white sm:text-base">
              <Trash2 className="h-4 w-4 text-rose-400" />
              Supprimer mon compte
            </h3>
            <p className="text-sm text-slate-400">
              {userId
                ? "Ton compte, ton profil et tes candidatures synchronisées seront supprimés définitivement."
                : "Ton profil, tes CV importés et tes candidatures enregistrés sur ce navigateur seront supprimés définitivement."}
            </p>
            {confirmDeletion ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={isDeletingAccount} onClick={() => {
                  setConfirmDeletion(false);
                  setDeletionError("");
                }} className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-200 disabled:opacity-50">
                  Annuler
                </button>
                <button type="button" disabled={isDeletingAccount} onClick={handleDeleteAccount}
                  className="rounded-xl bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-50">
                  {isDeletingAccount ? "Suppression en cours…" : "Confirmer la suppression"}
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmDeletion(true)}
                className="rounded-xl border border-rose-500/40 px-4 py-2 text-sm font-semibold text-rose-300 hover:bg-rose-500/10">
                Supprimer mon compte
              </button>
            )}
            {deletionError && <p role="alert" className="text-sm text-rose-300">{deletionError}</p>}
          </section>
        )}
      </main>
    </div>
  );
}
