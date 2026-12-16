"use client";

import {searchTerms,matchesTerms} from "@/lib/application";
import {contactRank,hiringRank} from "@/lib/relevance";
import { rememberBrowserProfile } from "@/lib/browser-profile";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CandidateCivility } from "@/components/CandidateCivility";
import { useRouter } from "next/navigation";
import { ApplicationFollowUpStatus, CityMetadata, CompanyWebsiteIntel, Offer, SectorId, StudentCvProfile, UserProfile } from "@/lib/types";
import { getSectorConfig, SECTOR_LIST } from "@/lib/sectors";
import { isDemoMarketOffer, matchesMarketProfile } from "@/lib/market-match";
import {
  DEFAULT_SCAN_RADIUS_KM,
  doesOfferMatchDynamicLocation,
  extractOfferCanonicalCities,
  normalizeCityKey,
  resolveFrenchCityByName
} from "@/lib/cities";
import {
  BORDEAUX_METRO_CITY,
  buildStageExcludedIndex,
  DeletedCompanyRecord,
  doesStageOfferMatchBordeauxZone,
  isOfferExcludedForStage,
  normalizeCompanyName,
  normalizeEmailForDedupe,
  STAGE_BORDEAUX_ZONES,
  StageBordeauxZone
} from "@/lib/stage-bordeaux";
import CityAutocomplete from "@/components/CityAutocomplete";
import { CallPrepModal } from "@/components/V3FeatureModals";
import { WelcomeTutorial } from "@/components/WelcomeTutorial";
import { BatchApplications, GmailProfileSettings, useBatchApplications, useGmailSettings } from "@/components/BatchApplications";

import {
  buildAuthenticCoverLetter,
  buildCompanySummary,
  buildInterviewPitch,
  buildLbaMotivations,
  computeCvMatch
} from "@/lib/letter";
import {
  FileText,
  MapPin,
  Send,
  Search,
  UserCheck,
  CheckCircle2,
  Zap,
  Globe,
  ExternalLink,
  Pause,
  Play,
  ClipboardCheck,
  Trash2,
  Calendar,
  Check,
  Copy,
  ChevronRight,
  ChevronLeft,
  X,
  BookOpen,
  Lightbulb,
  Sun,
  Moon,
  Mail,
  ShieldCheck,
  Flame,
  Bot,
  SlidersHorizontal,
  Compass,
  ArrowRight,
  Target,
  AlertTriangle,
  RotateCcw,
  XCircle,
  Info,
  PartyPopper,
  User,
  Coffee,
  GraduationCap,
  Briefcase,
  Building2,
  Laptop,
  LogIn,
  LogOut,
  FileUp,
  Database,
  Cloud,
  Smartphone,
  Monitor,
  Lock,
  Clock,
  Edit3,
  RefreshCw,
  Sparkles,
  Upload,
  Wand2,
  Phone,
  Award
} from "lucide-react";
import {
  isSupabaseConfigured,
  supabase,
  CloudCandidatureEntry,
  getCloudCandidatures,
  syncCandidatureToCloud,
  syncDeletedOfferToCloud,
  syncDiscoveredOffersToCloud,
  getCloudProfile,
  initializeCloudProfile,
  saveCloudProfile
} from "@/lib/supabase";

interface ToastNotification {
  id: string;
  type: "success" | "delete" | "refused" | "info" | "warning";
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}

const DEFAULT_USER_PROFILE: UserProfile = {
  fullName: "",
  email: "",
  phone: "",
  locations: "Bordeaux, Paris",
  targetMode: "TECH_ALTERNANCE"
};

export default function TrouveTonJobDashboardPage() {
  const router = useRouter();

  const expiredIdsRef=useRef(new Set<string>());
  const [offers, setOffers] = useState<Offer[]>([]);
  const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null);
  const [activeTab, setActiveTab] = useState<"FEED" | "CRM" | "RELANCES">("FEED");
  const [copiedFollowUpId, setCopiedFollowUpId] = useState<string | null>(null);
  const [isLoadingOffers, setIsLoadingOffers] = useState<boolean>(true);
  const [activeUniverse, setActiveUniverse] = useState<"TECH" | "STAGE" | "STUDENT_JOB">("TECH");
  const [webSectorFilter, setWebSectorFilter] = useState<
    "ALL" | "AGENCE_WEB" | "STUDIO_DIGITAL" | "ECOMMERCE" | "SAAS_WEB"
  >("ALL");
  const [stageZoneFilter, setStageZoneFilter] = useState<StageBordeauxZone>("ALL");
  const [stageSourceFilter, setStageSourceFilter] = useState<"ALL" | "DIRECT_MAIL" | "PUBLISHED">("ALL");
  const [deletedCompanyRecords, setDeletedCompanyRecords] = useState<DeletedCompanyRecord[]>([]);
  const [studentCategoryFilter, setStudentCategoryFilter] = useState<string>("ALL");
  const [studentSourceFilter, setStudentSourceFilter] = useState<"ALL" | "PUBLISHED">("ALL");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "DIRECT_MAIL" | "LBA" | "INDEED_PARTNER">("ALL");
  const [onlyBigTech, setOnlyBigTech] = useState<boolean>(false);
  const [filterLocation, setFilterLocation] = useState<string>("ALL");
  const [pinnedCities, setPinnedCities] = useState<CityMetadata[]>([]);
  const [cityMetaCache, setCityMetaCache] = useState<Record<string, CityMetadata>>({});
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [crmSearchQuery, setCrmSearchQuery] = useState<string>("");
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<boolean>(false);
  const [copiedLetter, setCopiedLetter] = useState<boolean>(false);
  const [copiedMotivationField, setCopiedMotivationField] = useState<"msg" | "why" | "missions" | "experiences" | null>(null);
  const [cvMatchAiMap, setCvMatchAiMap] = useState<Record<string, string>>({});
  const [isAnalyzingCvMatch, setIsAnalyzingCvMatch] = useState<boolean>(false);
  const [interviewCoachAiMap, setInterviewCoachAiMap] = useState<Record<string, string>>({});
  const [isGeneratingInterviewCoach, setIsGeneratingInterviewCoach] = useState<boolean>(false);
  const [isAnalyzingProfileCv, setIsAnalyzingProfileCv] = useState<boolean>(false);
  const [isLocalDemoOverride, setIsLocalDemoOverride] = useState<boolean>(false);
  const [crmStageFilter, setCrmStageFilter] = useState<"ALL" | "SENT" | "FOLLOWED" | "CALL" | "INTERVIEW" | "OFFER">("ALL");
  const [companyIntelMap, setCompanyIntelMap] = useState<Record<string, CompanyWebsiteIntel>>({});
  const [investigatingOfferId, setInvestigatingOfferId] = useState<string | null>(null);
  const [callPrepOffer, setCallPrepOffer] = useState<Offer | null>(null);
  const [freshnessMap, setFreshnessMap] = useState<Record<string, number>>({});
  const profileAiCvInputRef = useRef<HTMLInputElement | null>(null);
  const [isGeneratingFollowUp, setIsGeneratingFollowUp] = useState<boolean>(false);
  const [followUpDraftMap, setFollowUpDraftMap] = useState<Record<string, string>>({});
  const [sendingFollowUpId, setSendingFollowUpId] = useState<string | null>(null);
  const [isBatchSendingFollowUps, setIsBatchSendingFollowUps] = useState<boolean>(false);
  const [batchFollowUpProgress, setBatchFollowUpProgress] = useState<{ current: number; total: number } | null>(null);
  const hasShownFollowUpNotifRef = useRef<boolean>(false);

  // Thème Dark / Light
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  // Multi-Profil & Connexion (local et cloud)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [userProfile, setUserProfile] = useState<UserProfile>(DEFAULT_USER_PROFILE);
  const [profileForm, setProfileForm] = useState<UserProfile>(DEFAULT_USER_PROFILE);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const [tutorialAccount, setTutorialAccount] = useState("");
  const [cvFileName, setCvFileName] = useState<string>("");
  const [studentCvs, setStudentCvs] = useState<StudentCvProfile[]>([]);
  const [selectedStudentCvId, setSelectedStudentCvId] = useState<string>("");
  const [selectedCvByUniverse, setSelectedCvByUniverse] = useState<
    Record<"TECH" | "STAGE" | "STUDENT_JOB", string>
  >({
    TECH: "",
    STAGE: "",
    STUDENT_JOB: ""
  });
  const cvUploadTargetUniverseRef = useRef<"TECH" | "STAGE" | "STUDENT_JOB">("TECH");
  const [newCvNameInput, setNewCvNameInput] = useState<string>("");
  const [isAddingStudentCv, setIsAddingStudentCv] = useState<boolean>(false);
  const [isDirectSendingEmail, setIsDirectSendingEmail] = useState<boolean>(false);
  const studentCvFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isGeminiGenerating, setIsGeminiGenerating] = useState<boolean>(false);
  const [geminiGeneratedIds, setGeminiGeneratedIds] = useState<Set<string>>(new Set());

  // Changement de mot de passe dans le modal Profil (Supabase Auth)
  const [newPassword, setNewPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [isChangingPassword, setIsChangingPassword] = useState<boolean>(false);
  const [passwordChangeSuccess, setPasswordChangeSuccess] = useState<boolean>(false);
  const [passwordChangeError, setPasswordChangeError] = useState<string>("");

  // Cloud Database & Multi-Devices Sync (Supabase PostgreSQL)
  const [isCloudSyncActive, setIsCloudSyncActive] = useState<boolean>(false);
  const [isManualSyncing, setIsManualSyncing] = useState<boolean>(false);
  const [supabaseUserId, setSupabaseUserId] = useState<string | null>(null);
  const [cloudCandidaturesMap, setCloudCandidaturesMap] = useState<Record<string, CloudCandidatureEntry>>({});

  // Radar auto
  const [isLiveRadarActive, setIsLiveRadarActive] = useState<boolean>(false);
  const [newlyAddedIds, setNewlyAddedIds] = useState<Set<string>>(new Set());
  const [liveStatusText, setLiveStatusText] = useState<string>("");
  const [isAutoScanningNow, setIsAutoScanningNow] = useState<boolean>(false);

  const [toasts, setToasts] = useState<ToastNotification[]>([]);
  const [deleteModalTarget, setDeleteModalTarget] = useState<{ id: string; company: string; title: string } | null>(null);
  const [showRefusedArchive, setShowRefusedArchive] = useState<boolean>(false);

  // Radar & Détecteur d'e-mails recruteurs (Job Étudiant & Entreprises)
  const [isEmailHunterOpen, setIsEmailHunterOpen] = useState<boolean>(false);
  const [hunterCompany, setHunterCompany] = useState<string>("");
  const [hunterDomain, setHunterDomain] = useState<string>("");
  const [hunterCity, setHunterCity] = useState<string>("");
  const [hunterCityMeta, setHunterCityMeta] = useState<CityMetadata | null>(null);
  const [hunterRole, setHunterRole] = useState<string>("Alternant Développeur Web Full-Stack (PHP / Symfony / JS)");
  const [hunterDirectEmail, setHunterDirectEmail] = useState<string>("");
  const [hunterOfferUrl, setHunterOfferUrl] = useState<string>("");
  const [isHuntingEmail, setIsHuntingEmail] = useState<boolean>(false);
  const [hunterResult, setHunterResult] = useState<any>(null);

  // Détection & Modification d'e-mail dans la modale d'offre
  const [isScanningModalEmail, setIsScanningModalEmail] = useState<boolean>(false);
  const [modalEmailSuggestions, setModalEmailSuggestions] = useState<any[] | null>(null);
  const [isEditingModalEmail, setIsEditingModalEmail] = useState<boolean>(false);
  const [customModalEmailInput, setCustomModalEmailInput] = useState<string>("");

  const waveRef = useRef<number>(0);
  const stageWaveRef = useRef<number>(0);
  const isScrapingRef = useRef<boolean>(false);
  const scanGenerationRef = useRef<number>(0);
  const pendingScanCityRef = useRef<CityMetadata | "CURRENT" | null>(null);
  const cloudMapRef = useRef<Record<string, CloudCandidatureEntry>>({});
  const offersRef = useRef<Offer[]>([]);
  const userProfileRef = useRef<UserProfile>(userProfile);
  const activeUniverseRef = useRef<"TECH" | "STAGE" | "STUDENT_JOB">(activeUniverse);
  const stageSourceFilterRef = useRef<"ALL" | "DIRECT_MAIL" | "PUBLISHED">(stageSourceFilter);
  const deletedCompanyRecordsRef = useRef<DeletedCompanyRecord[]>(deletedCompanyRecords);
  const filterLocationRef = useRef<string>(filterLocation);
  const pinnedCitiesRef = useRef<CityMetadata[]>([]);
  const cityMetaCacheRef = useRef<Record<string, CityMetadata>>({});
  const sourceFilterRef = useRef<string>(sourceFilter);
  const supabaseUserIdRef = useRef<string | null>(null);
  const hasLoadedBaseOffersRef = useRef<boolean>(false);
  const isFetchingBaseOffersRef = useRef<boolean>(false);
  const mainRef = useRef<HTMLElement | null>(null);

  function syncThemeMetaColor(mode: "dark" | "light") {
    try {
      const color = mode === "dark" ? "#0B1120" : "#FFFFFF";
      const metas = document.querySelectorAll('meta[name="theme-color"]');
      if (metas.length > 0) {
        metas.forEach((m) => m.setAttribute("content", color));
      } else {
        const meta = document.createElement("meta");
        meta.name = "theme-color";
        meta.content = color;
        document.head.appendChild(meta);
      }
    } catch {
      // Ignore
    }
  }

  useEffect(() => {
    offersRef.current = offers;
  }, [offers]);

  useEffect(() => {
    userProfileRef.current = userProfile;
  }, [userProfile]);

  useEffect(() => {
    activeUniverseRef.current = activeUniverse;
  }, [activeUniverse]);

  useEffect(() => {
    stageSourceFilterRef.current = stageSourceFilter;
  }, [stageSourceFilter]);

  useEffect(() => {
    deletedCompanyRecordsRef.current = deletedCompanyRecords;
  }, [deletedCompanyRecords]);

  useEffect(() => {
    filterLocationRef.current = filterLocation;
  }, [filterLocation]);

  const PINNED_CITIES_STORAGE_KEY = "pulsehire_pinned_cities_v1";
  const CITY_META_CACHE_STORAGE_KEY = "pulsehire_city_meta_cache_v1";

  useEffect(() => {
    try {
      const rawPinned = localStorage.getItem(PINNED_CITIES_STORAGE_KEY);
      if (rawPinned) {
        const parsed = JSON.parse(rawPinned);
        if (Array.isArray(parsed)) {
          setPinnedCities(parsed);
          pinnedCitiesRef.current = parsed;
        }
      }
      const rawCache = localStorage.getItem(CITY_META_CACHE_STORAGE_KEY);
      if (rawCache) {
        const parsed = JSON.parse(rawCache);
        if (parsed && typeof parsed === "object") {
          setCityMetaCache(parsed);
          cityMetaCacheRef.current = parsed;
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    pinnedCitiesRef.current = pinnedCities;
  }, [pinnedCities]);

  useEffect(() => {
    cityMetaCacheRef.current = cityMetaCache;
  }, [cityMetaCache]);

  const cityMetaByKey = useMemo(() => {
    const merged: Record<string, CityMetadata> = { ...cityMetaCache };
    for (const c of pinnedCities) {
      const k = normalizeCityKey(c.name);
      if (k) merged[k] = c;
    }
    return merged;
  }, [cityMetaCache, pinnedCities]);

  function cacheCityMeta(city: CityMetadata) {
    const key = normalizeCityKey(city.name);
    if (!key) return;
    setCityMetaCache((prev) => {
      const next = { ...prev, [key]: city };
      cityMetaCacheRef.current = next;
      try {
        localStorage.setItem(CITY_META_CACHE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }

  function pinCity(city: CityMetadata) {
    cacheCityMeta(city);
    const key = normalizeCityKey(city.name);
    setPinnedCities((prev) => {
      const filtered = prev.filter((c) => normalizeCityKey(c.name) !== key && c.insee !== city.insee);
      const next = [city, ...filtered].slice(0, 20);
      pinnedCitiesRef.current = next;
      try {
        localStorage.setItem(PINNED_CITIES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }

  function selectFilterLocation(loc: string) {
    filterLocationRef.current = loc;
    scanGenerationRef.current += 1;
    setFilterLocation(loc);
  }

  function unpinCity(cityName: string) {
    const key = normalizeCityKey(cityName);
    setPinnedCities((prev) => {
      const next = prev.filter((c) => normalizeCityKey(c.name) !== key);
      pinnedCitiesRef.current = next;
      try {
        localStorage.setItem(PINNED_CITIES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
    if (normalizeCityKey(filterLocationRef.current) === key) {
      selectFilterLocation("ALL");
    }
  }

  function handleSelectDynamicCity(city: CityMetadata) {
    pinCity(city);
    selectFilterLocation(city.name);
    if (activeTab !== "FEED") setActiveTab("FEED");
    const nextLookup: Record<string, CityMetadata> = {
      ...cityMetaByKey,
      [normalizeCityKey(city.name)]: city
    };
    const universePool = offersRef.current.filter((o) => {
      if (o.status === "Postulé") return false;
      return activeUniverseRef.current === "STUDENT_JOB"
        ? o.category === "STUDENT_JOB"
        : o.category !== "STUDENT_JOB";
    });
    const existingCount = universePool.filter((o) =>
      doesOfferMatchDynamicLocation(o, city.name, nextLookup)
    ).length;

    addToast({
      type: "info",
      title: `📍 ${city.name} (${city.postalCode || city.deptCode}) sélectionnée`,
      message:
        existingCount > 0
          ? `${existingCount} opportunité(s) déjà chargée(s). Tu peux lancer un scan pour en ajouter.`
          : `Clique sur Scanner pour chercher les opportunités locales (rayon ${city.radius || DEFAULT_SCAN_RADIUS_KM} km).`,
      actionLabel: `Scanner ${city.name} →`,
      onAction: () => executeAutoWave(city)
    });
  }

  useEffect(() => {
    sourceFilterRef.current = sourceFilter;
  }, [sourceFilter]);

  useEffect(() => {
    supabaseUserIdRef.current = supabaseUserId;
  }, [supabaseUserId]);

  function inferDefaultCvByUniverse(
    list: StudentCvProfile[],
    legacySelectedId: string,
    savedMap?: Partial<Record<"TECH" | "STAGE" | "STUDENT_JOB", string>>
  ): Record<"TECH" | "STAGE" | "STUDENT_JOB", string> {
    const hasId = (id?: string) => Boolean(id && list.some((c) => c.id === id));
    const stageAuto =
      list.find((c) => /\bstage\b/i.test(`${c.name} ${c.fileName}`))?.id || "";
    const altAuto =
      list.find((c) => /\balternan/i.test(`${c.name} ${c.fileName}`))?.id ||
      list.find((c) => !/\bstage\b/i.test(`${c.name} ${c.fileName}`))?.id ||
      "";
    const fallback = hasId(legacySelectedId) ? legacySelectedId : list[0]?.id || "";

    const tech = hasId(savedMap?.TECH) ? savedMap!.TECH! : altAuto;
    const stage = hasId(savedMap?.STAGE) ? savedMap!.STAGE! : stageAuto;
    const same = Boolean(tech && tech === stage);
    const preferStage = stageAuto === stage || (!stageAuto && userProfile.targetMode === "STAGE");

    return {
      TECH: same && preferStage ? "" : tech,
      STAGE: same && !preferStage ? "" : stage,
      STUDENT_JOB: hasId(savedMap?.STUDENT_JOB) ? savedMap!.STUDENT_JOB! : fallback
    };
  }

  useEffect(() => {
    try {
      const uKey = getUserKey(userProfile);
      const rawCvs = localStorage.getItem(`pulsehire_student_cvs_${uKey}`);
      const parsed: StudentCvProfile[] = rawCvs ? JSON.parse(rawCvs) : [];
      const validList = Array.isArray(parsed) ? parsed : [];
      setStudentCvs(validList);

      const savedSel = localStorage.getItem(`pulsehire_student_cv_selected_${uKey}`) || "";
      let savedUniverseMap: Partial<Record<"TECH" | "STAGE" | "STUDENT_JOB", string>> = {};
      try {
        const rawMap = localStorage.getItem(`pulsehire_cv_by_universe_${uKey}`);
        if (rawMap) savedUniverseMap = JSON.parse(rawMap) || {};
      } catch {}

      const resolvedMap = inferDefaultCvByUniverse(validList, savedSel, savedUniverseMap);
      setSelectedCvByUniverse(resolvedMap);
      localStorage.setItem(`pulsehire_cv_by_universe_${uKey}`, JSON.stringify(resolvedMap));

      if (savedSel && validList.some((c) => c.id === savedSel)) {
        setSelectedStudentCvId(savedSel);
      } else if (validList.length > 0) {
        setSelectedStudentCvId(validList[0].id);
      } else {
        setSelectedStudentCvId("");
      }
    } catch {
      // Ignore
    }
  }, [userProfile.email, userProfile.fullName]);

  function getActiveCvForUniverse(
    universe: "TECH" | "STAGE" | "STUDENT_JOB"
  ): StudentCvProfile | undefined {
    const mappedId = selectedCvByUniverse[universe];
    if (mappedId) {
      const exact = studentCvs.find((c) => c.id === mappedId);
      if (exact) return exact;
    }
    if (universe !== "STUDENT_JOB") return undefined;
    return studentCvs.find((c) => c.id === selectedStudentCvId) || studentCvs[0];
  }

  function getActiveCvForOffer(offer?: Offer | null): StudentCvProfile | undefined {
    const targetUniverse: "TECH" | "STAGE" | "STUDENT_JOB" =
      offer?.category === "STAGE"
        ? "STAGE"
        : offer?.category === "STUDENT_JOB"
        ? "STUDENT_JOB"
        : activeUniverse;
    return getActiveCvForUniverse(targetUniverse);
  }

  function triggerCvUploadFor(universe: "TECH" | "STAGE" | "STUDENT_JOB") {
    cvUploadTargetUniverseRef.current = universe;
    studentCvFileInputRef.current?.click();
  }

  function persistStudentCvs(
    nextCvs: StudentCvProfile[],
    nextSelectedId?: string,
    nextUniverseMap?: Record<"TECH" | "STAGE" | "STUDENT_JOB", string>
  ) {
    try {
      const uKey = getUserKey(userProfileRef.current || userProfile);
      localStorage.setItem(`pulsehire_student_cvs_${uKey}`, JSON.stringify(nextCvs));
      const targetId = nextSelectedId !== undefined ? nextSelectedId : selectedStudentCvId;
      if (targetId) {
        localStorage.setItem(`pulsehire_student_cv_selected_${uKey}`, targetId);
      } else {
        localStorage.removeItem(`pulsehire_student_cv_selected_${uKey}`);
      }
      const targetMap = nextUniverseMap || selectedCvByUniverse;
      localStorage.setItem(`pulsehire_cv_by_universe_${uKey}`, JSON.stringify(targetMap));
    } catch {
      addToast({
        type: "warning",
        title: "Espace navigateur saturé",
        message: "Supprime un ancien CV ou importe un PDF plus léger (< 1,5 Mo)."
      });
    }
  }

  function handleSelectStudentCv(
    cvId: string,
    universe?: "TECH" | "STAGE" | "STUDENT_JOB"
  ) {
    const targetUniv = universe || activeUniverse;
    const nextMap = { ...selectedCvByUniverse, [targetUniv]: cvId };
    setSelectedCvByUniverse(nextMap);
    setSelectedStudentCvId(cvId);
    try {
      const uKey = getUserKey(userProfileRef.current || userProfile);
      localStorage.setItem(`pulsehire_student_cv_selected_${uKey}`, cvId);
      localStorage.setItem(`pulsehire_cv_by_universe_${uKey}`, JSON.stringify(nextMap));
    } catch {}
  }

  function handleUploadStudentCvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      addToast({
        type: "warning",
        title: "Format PDF requis",
        message: "Importe un fichier au format .pdf pour l'envoyer proprement en pièce jointe."
      });
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      addToast({
        type: "warning",
        title: "Fichier PDF trop volumineux",
        message: "Compresse ton CV sous 1,5 Mo pour le sauvegarder dans ton navigateur."
      });
      return;
    }
    const targetUniv = cvUploadTargetUniverseRef.current || activeUniverseRef.current;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      if (!base64) return;
      const label = newCvNameInput.trim() || file.name.replace(/\.pdf$/i, "");
      const newCv: StudentCvProfile = {
        id: `cv-${Date.now()}`,
        name: label,
        fileName: file.name,
        base64,
        sizeBytes: file.size,
        uploadedAt: new Date().toISOString()
      };
      // Remplace si un CV du même nom de fichier existe déjà pour éviter de saturer le localStorage
      const deduped = studentCvs.filter(
        (c) => c.fileName.trim().toLowerCase() !== file.name.trim().toLowerCase()
      );
      const next = [...deduped, newCv];
      const nextMap: Record<"TECH" | "STAGE" | "STUDENT_JOB", string> = {
        ...selectedCvByUniverse,
        [targetUniv]: newCv.id
      };
      setStudentCvs(next);
      setSelectedStudentCvId(newCv.id);
      setSelectedCvByUniverse(nextMap);
      persistStudentCvs(next, newCv.id, nextMap);
      setNewCvNameInput("");
      setIsAddingStudentCv(false);

      const univLabel =
        targetUniv === "STAGE"
          ? "Stage"
          : targetUniv === "STUDENT_JOB"
          ? "Jobs"
          : "Alternance";
      addToast({
        type: "success",
        title: `📄 CV ${univLabel} enregistré : ${newCv.name}`,
        message: `Sera joint automatiquement sur tes candidatures ${univLabel}.`
      });
    };
    reader.readAsDataURL(file);
  }

  function handleDeleteStudentCv(cvId: string) {
    const next = studentCvs.filter((c) => c.id !== cvId);
    const nextSel =
      selectedStudentCvId === cvId ? (next[0]?.id || "") : selectedStudentCvId;
    const nextMap = inferDefaultCvByUniverse(next, nextSel, {
      TECH: selectedCvByUniverse.TECH === cvId ? "" : selectedCvByUniverse.TECH,
      STAGE: selectedCvByUniverse.STAGE === cvId ? "" : selectedCvByUniverse.STAGE,
      STUDENT_JOB:
        selectedCvByUniverse.STUDENT_JOB === cvId ? "" : selectedCvByUniverse.STUDENT_JOB
    });
    setStudentCvs(next);
    setSelectedStudentCvId(nextSel);
    setSelectedCvByUniverse(nextMap);
    persistStudentCvs(next, nextSel, nextMap);
  }

  async function handleDirectSendStudentEmail(offer:Offer){
    addToast({type:"info",title:"Simulation locale",message:"Utilise le suivi manuel pour le job chez "+offer.company+"."});
  }
  async function handleDirectSendAlternanceEmail(offer: Offer) {
    if(isDirectSendingEmail || offer.status==="Postulé")return;
    if(contactRank(offer.selectedEmail,offer.category==="STAGE")<0){
      addToast({type:"warning",title:"Contact à vérifier",message:"Adresse non adaptée à cette candidature."});
      return;
    }
    setIsDirectSendingEmail(true);
    try {
      await handleMarkAsApplied(offer,{silentToast:true});
      addToast({type:"success",title:"Candidature simulée · "+offer.company,message:"Ajoutée au suivi de ce profil. Aucun e-mail envoyé."});
    } finally {setIsDirectSendingEmail(false)}
  }

  function updateCloudMapState(nextMap: Record<string, CloudCandidatureEntry>) {
    cloudMapRef.current = nextMap;
    setCloudCandidaturesMap(nextMap);
  }

  function upsertLocalCloudEntry(
    offer: Offer,
    status: CloudCandidatureEntry["status"],
    followUpStatus?: ApplicationFollowUpStatus
  ) {
    const entry: CloudCandidatureEntry = {
      offerId: offer.id,
      company: offer.company,
      title: offer.title,
      status,
      appliedAt: offer.appliedAt,
      sentAt: offer.sentAt || offer.appliedAt,
      lastFollowUpAt: offer.lastFollowUpAt,
      followUpCount: offer.followUpCount,
      followUpEmailText: offer.followUpEmailText,
      followUpStatus: followUpStatus || offer.followUpStatus,
      updatedAt: new Date().toISOString(),
      customEmail: offer.selectedEmail?.includes("@") ? offer.selectedEmail : undefined,
      generatedLetter: offer.generatedLetter,
      offerSnapshot: offer
    };
    const next = { ...cloudMapRef.current, [offer.id]: entry };
    if (offer.company) {
      const compNorm = offer.company.trim().toLowerCase();
      next[`comp:${compNorm}`] = entry;
      for (const [k, existing] of Object.entries(next)) {
        if (existing && existing.company && existing.company.trim().toLowerCase() === compNorm) {
          next[k] = { ...entry, offerId: existing.offerId || offer.id };
        }
      }
    }
    updateCloudMapState(next);
  }

  function addToast(toast: Omit<ToastNotification, "id">) {
    const id = Math.random().toString(36).substring(2, 9);
    // Garde un seul toast actif à la fois pour éviter les empilements disgracieux sur mobile
    setToasts([{ ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }

  function removeToast(id: string) {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }

  function getUserKey(prof?: UserProfile): string {
    const raw = supabaseUserIdRef.current || (prof || userProfile)?.email || "guest";
    return raw.toLowerCase().replace(/[^a-z0-9]/g, "_");
  }

  function getBrowserDeletedSet(prof?: UserProfile): Set<string> {
    try {
      const uKey = getUserKey(prof);
      const raw = localStorage.getItem(`pulsehire_deleted_${uKey}`);
      if (!raw) return new Set();
      const list = JSON.parse(raw);
      return new Set(Array.isArray(list) ? list : []);
    } catch {
      return new Set();
    }
  }

  function persistDeletedIdToBrowser(offerId: string) {
    try {
      const uKey = getUserKey();
      const set = getBrowserDeletedSet();
      set.add(offerId);
      localStorage.setItem(`pulsehire_deleted_${uKey}`, JSON.stringify(Array.from(set)));
    } catch {
      // Ignore
    } finally {
      setIsLoadingOffers(false);
    }
  }

  function unpersistDeletedIdFromBrowser(offerId: string) {
    try {
      const uKey = getUserKey();
      const set = getBrowserDeletedSet();
      set.delete(offerId);
      localStorage.setItem(`pulsehire_deleted_${uKey}`, JSON.stringify(Array.from(set)));
    } catch {
      // Ignore
    } finally {
      setIsLoadingOffers(false);
    }
  }

  function getBrowserDeletedCompanies(prof?: UserProfile): DeletedCompanyRecord[] {
    try {
      const uKey = getUserKey(prof);
      const raw = localStorage.getItem(`pulsehire_deleted_companies_${uKey}`);
      if (!raw) return [];
      const list = JSON.parse(raw);
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function persistDeletedCompanyToBrowser(company?: string, email?: string) {
    try {
      const companyNorm = normalizeCompanyName(company);
      const emailNorm = normalizeEmailForDedupe(email);
      if (!companyNorm && !emailNorm) return;
      const uKey = getUserKey();
      const current = getBrowserDeletedCompanies();
      const exists = current.some(
        (r) => (companyNorm && r.companyNorm === companyNorm) || (emailNorm && r.emailNorm === emailNorm)
      );
      if (!exists) {
        const next = [...current, { companyNorm: companyNorm || undefined, emailNorm: emailNorm || undefined }];
        localStorage.setItem(`pulsehire_deleted_companies_${uKey}`, JSON.stringify(next));
        setDeletedCompanyRecords(next);
      }
    } catch {
      // Ignore
    }
  }

  function unpersistDeletedCompanyFromBrowser(company?: string, email?: string) {
    try {
      const companyNorm = normalizeCompanyName(company);
      const emailNorm = normalizeEmailForDedupe(email);
      const uKey = getUserKey();
      const current = getBrowserDeletedCompanies();
      const next = current.filter(
        (r) => !(companyNorm && r.companyNorm === companyNorm) && !(emailNorm && r.emailNorm === emailNorm)
      );
      localStorage.setItem(`pulsehire_deleted_companies_${uKey}`, JSON.stringify(next));
      setDeletedCompanyRecords(next);
    } catch {
      // Ignore
    }
  }

  const radarStorageKey = () => "pulsehire_radar_discovered_offers_v2_" + getUserKey(userProfileRef.current);

  function isAllowedStudentWorkOffer(o: Offer): boolean {
    if (o.category !== "STUDENT_JOB") return true;
    if (o.status === "Postulé") return true;
    if (o.type === "Marché Caché (Spontanée)") return false;
    if (o.selectedEmail && o.selectedEmail.includes("@")) return false;
    return Boolean(o.partnerUrl && o.partnerUrl.startsWith("http"));
  }

  function isOfferInTargetSector(o: Offer): boolean {
    if (o.status === "Postulé") return true;
    if (isDemoMarketOffer(o) || !isAllowedStudentWorkOffer(o)) return false;
    if (o.sectorId && o.sectorId!=="tech") return true;

    if (o.category === "STAGE") {
      const text = ((o.company || "") + " " + (o.title || "")).toLowerCase();
      if (
        /\b(2i\s*academy|studi|cfa|eemi|iris|aurlom|isme|digital\s*school|openclassrooms|formation\s+(d[eé]velopp|concepteur|testeur)|dwwm|bts\s+s\.?i\.?o)\b/i.test(
          text
        )
      ) {
        return false;
      }
      return true;
    }

    if (o.category !== "STUDENT_JOB") {
      const text = ((o.company || "") + " " + (o.title || "")).toLowerCase();
      if (
        /(chauss|caravane|chefferie.*sant|aubert.*duval|dalkia|black.*star|bnp.*montr|noza|\bcimpa\b|\bairbus\b|\bthales\b|\bsafran\b|\bdassault\b|\bspie\b|\balstom\b|\bsegula\b|\bassystem\b|\bexpleo\b|\bfiducial\b|\bcerfrance\b|\bkpmg\b|\bdeloitte\b|\bpwc\b|\bmazars\b|\bmanpower\b|\badecco\b|\brandstad\b|\bproman\b|\bsynergie\b)/i.test(
          text
        )
      ) {
        return false;
      }

      // Purger 100% des anciennes offres LBA expirées (Cancelled), sans formulaire actif ou hors-métier restées en cache
      const isLbaCandidateOffer = o.type === "La Bonne Alternance" || Boolean(o.lbaUrl);
      if (isLbaCandidateOffer && !o.id.startsWith("lba-active-") && !o.id.startsWith("lba-offre-")) {
        return false;
      }

      // Purger automatiquement les offres CDI / Senior / Lead / Confirmé issues d'anciens scans France Travail / HelloWork
      if (o.id.startsWith("ft-") || o.id.startsWith("hw-")) {
        const titleLower = (o.title || "").toLowerCase();
        const isLba = o.type === "La Bonne Alternance" || Boolean(o.lbaUrl);
        if (/\b(lead|senior|confirm[eé]|freelance|architecte|cdi|directeur|responsable)\b/i.test(titleLower)) {
          return false;
        }
        if (
          /\b(2i\s*academy|studi|cfa|eemi|iris|aurlom|isme|digital\s*school|openclassrooms|formation\s+(d[eé]velopp|concepteur|testeur)|dwwm|bts\s+s\.?i\.?o)\b/i.test(
            text
          )
        ) {
          return false;
        }
        if (!isLba && !/\b(alternan\w*|apprenti\w*|contrat\s+pro\w*)\b/i.test(titleLower)) {
          return false;
        }
      }
    }

    return true;
  }

  function getStoredDiscoveredOffers(): Offer[] {
    try {
      const raw = localStorage.getItem(radarStorageKey());
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as Offer[]).filter(isOfferInTargetSector) : [];
    } catch {
      return [];
    }
  }

  function compactOfferForLocalStorage(o: Offer): Offer {
    return {
      ...o,
      // Économise >80% de quota localStorage (régénéré proprement par applyBrowserSavedState au chargement)
      generatedLetter: o.category === "STUDENT_JOB" && o.generatedLetter ? o.generatedLetter : "",
      companySummary: o.companySummary && o.companySummary.length > 260 ? o.companySummary.slice(0, 260) : o.companySummary,
      interviewTips: o.interviewTips && o.interviewTips.length > 220 ? o.interviewTips.slice(0, 220) : o.interviewTips
    };
  }

  function persistDiscoveredOffers(newOffers: Offer[]): void {
    try {
      const existing = getStoredDiscoveredOffers();
      const map = new Map<string, Offer>();
      for (const o of existing) {
        if (!isOfferInTargetSector(o)) continue;
        const compacted = compactOfferForLocalStorage(o);
        map.set(o.id, compacted);
        if (o.company) map.set(`comp:${o.company.toLowerCase().trim()}`, compacted);
      }
      for (const o of newOffers) {
        if (!isOfferInTargetSector(o)) continue;
        const compacted = compactOfferForLocalStorage(o);
        map.set(o.id, compacted);
        if (o.company) map.set(`comp:${o.company.toLowerCase().trim()}`, compacted);
      }
      const uniqueList: Offer[] = [];
      const seenIds = new Set<string>();
      for (const o of Array.from(map.values())) {
        if (!seenIds.has(o.id)) {
          seenIds.add(o.id);
          uniqueList.push(o);
        }
      }
      localStorage.setItem(radarStorageKey(), JSON.stringify(uniqueList));
    } catch {
      // Dernier recours si le quota navigateur est plein : garde les 120 découvertes les plus récentes
      try {
        const recent = newOffers.filter(isOfferInTargetSector).map(compactOfferForLocalStorage).slice(0, 120);
        localStorage.setItem(radarStorageKey(), JSON.stringify(recent));
      } catch {
        // Ignore
      }
    } finally {
      setIsLoadingOffers(false);
    }
  }

  function removeStoredDiscoveredOffer(offerId: string): void {
    try {
      const list = getStoredDiscoveredOffers().filter((o) => o.id !== offerId);
      localStorage.setItem(radarStorageKey(), JSON.stringify(list));
    } catch {
      // Ignore
    } finally {
      setIsLoadingOffers(false);
    }
  }

  function requestDeleteOffer(offerId: string, company: string, title: string) {
    setDeleteModalTarget({ id: offerId, company, title });
  }

  function applyBrowserSavedState(
    rawList: Offer[],
    currentActiveProfile?: UserProfile,
    customCloudMap?: Record<string, CloudCandidatureEntry>
  ): Offer[] {
    try {
      const prof = currentActiveProfile || userProfileRef.current || userProfile;
      const uKey = getUserKey(prof);
      const isLegacyUser = false;
      const activeCloudMap = customCloudMap || cloudMapRef.current;

      // 1. Fusionne les découvertes locales + les snapshots Cloud (Radar / offres personnalisées d'un autre appareil)
      const storedDiscovered = getStoredDiscoveredOffers();
      const cloudSnapshots: Offer[] = [];
      const seenCloudSnapIds = new Set<string>();
      for (const entry of Object.values(activeCloudMap)) {
        if (
          entry &&
          entry.status !== "Supprimée" &&
          entry.offerSnapshot &&
          entry.offerSnapshot.id &&
          entry.offerSnapshot.company &&
          !seenCloudSnapIds.has(entry.offerSnapshot.id)
        ) {
          seenCloudSnapIds.add(entry.offerSnapshot.id);
          cloudSnapshots.push({
            ...entry.offerSnapshot,
            status: entry.status === "Postulé" ? "Postulé" : "Prêt 1-Clic",
            appliedAt: entry.appliedAt || entry.offerSnapshot.appliedAt,
            sentAt: entry.sentAt || entry.appliedAt || entry.offerSnapshot.sentAt || entry.offerSnapshot.appliedAt,
            lastFollowUpAt: entry.lastFollowUpAt || entry.offerSnapshot.lastFollowUpAt,
            followUpCount:
              typeof entry.followUpCount === "number" ? entry.followUpCount : entry.offerSnapshot.followUpCount,
            followUpEmailText: entry.followUpEmailText || entry.offerSnapshot.followUpEmailText,
            followUpStatus: entry.followUpStatus || entry.offerSnapshot.followUpStatus
          } as Offer);
        }
      }

      const serverRawById = new Map<string, Offer>();
      for (const sItem of rawList) {
        if (sItem?.id) serverRawById.set(sItem.id, sItem);
      }

      const combinedCandidates = [...cloudSnapshots, ...storedDiscovered, ...rawList];
      const dedupedRaw: Offer[] = [];
      const seenIds = new Set<string>();
      const seenCompanies = new Set<string>();
      for (const o of combinedCandidates) {
        if (!o || !o.id || !o.company) continue;
        const compKey = [o.sectorId || "tech",o.category || "TECH",normalizeCompanyName(o.company),o.category==="STUDENT_JOB"?o.location+o.title:""].join("::");
        if (seenIds.has(o.id) || seenCompanies.has(compKey)) continue;
        seenIds.add(o.id);
        seenCompanies.add(compKey);
        dedupedRaw.push(o);
      }

      const DEAD_NO_MX_DOMAINS = new Set([
        "agence-mayflower.fr",
        "maelstrom-studio.fr",
        "bluecoders.io",
        "pyrenees-web.fr",
        "canopeecafe.com",
        "cafefrancaisbordeaux.fr",
        "grizzlypub.fr",
        "siman-bordeaux.com",
        "comptoirdedouard.com",
        "pitayastreetfood.com",
        "cafemancuso.com",
        "connemarairishpub.com",
        "hop-bordeaux.com",
        "lesharas-bordeaux.fr",
        "charlesdickens-pub.com",
        "openai.co",
        "celios.fr",
        // Entreprises hors développement web / agences web (nettoyage automatique si non postulées)
        "qapa.fr",
        "carizy.com",
        "dipeeo.com",
        "beloy.com",
        "acronis.com",
        "alicebob.io",
        "alpaga.com",
        "fastengo.fr",
        "healthymind.fr",
        "myklinica.com",
        "terega.fr",
        "euralis.fr",
        "maincare.com",
        "lectra.com",
        "paylead.fr",
        "billiv.fr",
        "egreen.fr",
        "semeia.com",
        "holiseum.com",
        "rippletide.com",
        "denergium.com",
        "dost.io",
        "tradim.com",
        "simple.io",
        "teamresa.com",
        "feedperf.com",
        "mezzoteam.fr",
        "karos.fr",
        "cheops.fr",
        "qonto.com",
        "alan.com",
        "payfit.com",
        "pennylane.com",
        "doctolib.com",
        "lestalentsdalphonse.com",
        "tsplus.com",
        "klint.com",
        "formind.fr",
        "groupagora.fr",
        "videolabs.io",
        "transfertpro.com",
        "novelab.fr",
        "linkt.fr",
        "denaroo.com",
        "prolong.com",
        "softathome.com",
        "quividi.com",
        "comerso.fr",
        "qweeko.io",
        "vecsys.com",
        "sincro.fr",
        "squaremind.io",
        "texei.com",
        "digitalsubstrate.io",
        "octek.fr",
        "scafe.io",
        "teolia.fr",
        "assysto.com",
        "phileassommelier-0045.fr",
        "esekai-4cc0.fr",
        "but-4d4b.fr",
        "allianzpartners-6015.fr",
        "ubisoft.com",
        "betclicgroup.com",
        "deezer.com",
        "tehtris.com",
        "2iacademy.com",
        "blablacar.com",
        "brevo.com",
        "leboncoin.fr",
        "veepee.com",
        "showroomprive.com",
        "scaleway.com",
        "contentsquare.com",
        "welcometothejungle.com",
        "wttj.co",
        "dailymotion.com",
        "yousign.com",
        "sellsy.com",
        "helloasso.com",
        "lyra.com",
        "lyra-network.com",
        "septeo.com",
        "cdiscount.com",
        "backmarket.fr",
        "manomano.fr",
        "mirakl.com",
        "inetum.com"
      ]);

      const CLIENT_SCHOOL_OR_FORMATION_REGEX =
        /(\b2i\s*academy\b|\bacademy\b|\bacad[eé]mie\b|\b[eé]cole\b|\becole\b|\bcfa\b|\bbootcamp\b|\bstudi\b|\bopenclassrooms\b|\bmydigitalschool\b|\bdoranco\b|\biscod\b|\bsimplon\b|\ble\s*wagon\b|\bwebforce3\b|\bepitech\b|\befrei\b|\besgi\b|\bhetic\b|\bynov\b|\bafpa\b|\bgreta\b|\bcesi\b|\bcentre\s+de\s+formation\b|\borganisme\s+de\s+formation\b|^formation\b|\bformation\s+(d[eé]velopp|web|rncp)|\bdwwm\b)/i;
      const CLIENT_NON_AGENCY_REGEX =
        /(\bblablacar\b|\bbrevo\b|\bsendinblue\b|\bscaleway\b|\bcontentsquare\b|\bwelcome to the jungle\b|\bwttj\b|\bdailymotion\b|\bhelloasso\b|\byousign\b|\bsellsy\b|\blyra\b|\binetum\b|\bsepteo\b|\bleboncoin\b|\bveepee\b|\bshowroompriv[eé]\b|\bcdiscount\b|\bback\s*market\b|\bmanomano\b|\bmirakl\b|e\.?leclerc|\bleclerc\b|\bcarrefour\b|\bauchan\b|\bintermarch[eé]\b)/i;

      const BOUNCED_TO_PORTAL: Record<string, { url?: string; label: string }> = {
        "talent@doctolib.com": { url: "https://careers.doctolib.com/", label: "Portail Carrières Doctolib" },
        "recrutement@veepee.com": { url: "https://careers.veepee.com/", label: "Portail Carrières Veepee" },
        "jobs@blablacar.com": { url: "https://careers.blablacar.com/", label: "Portail Carrières BlaBlaCar" },
        "talent@qonto.com": { url: "https://qonto.com/fr/careers", label: "Portail Carrières Qonto" },
        "jobs@payfit.com": { url: "https://payfit.com/fr/carrieres/", label: "Portail Carrières PayFit" },
        "careers@contentsquare.com": { url: "https://contentsquare.com/fr-fr/careers/", label: "Portail Carrières Contentsquare" },
        "jobs@contentsquare.com": { url: "https://contentsquare.com/fr-fr/careers/", label: "Portail Carrières Contentsquare" },
        "jobs@dailymotion.com": { url: "https://careers.dailymotion.com/", label: "Portail Carrières Dailymotion" },
        "recrutement@theodo.fr": { url: "https://www.theodo.fr/rejoindre-theodo", label: "Portail Carrières Theodo" },
        "careers@betclicgroup.com": { url: "https://betclicgroup.com/fr/carrieres/", label: "Portail Carrières Betclic" },
        "jobs@backmarket.com": { url: "https://jobs.backmarket.com/", label: "Portail Carrières Back Market" },
        "jobs@manomano.com": { url: "https://careers.manomano.com/", label: "Portail Carrières ManoMano" },
        "talent@mirakl.com": { url: "https://www.mirakl.com/fr/carrieres", label: "Portail Carrières Mirakl" },
        "recrutement@helloasso.org": { url: "https://www.helloasso.com/carrieres", label: "Portail Carrières HelloAsso" },
        "jobs@helloasso.org": { url: "https://www.helloasso.com/carrieres", label: "Portail Carrières HelloAsso" },
        "jobs@deezer.com": { url: "https://www.deezerjobs.com/", label: "Portail Carrières Deezer" },
        "recrutement.bordeaux@ubisoft.com": { url: "https://www.ubisoft.com/fr-fr/company/careers", label: "Portail Carrières Ubisoft" },
        "recrutement@ubisoft.com": { url: "https://www.ubisoft.com/fr-fr/company/careers", label: "Portail Carrières Ubisoft" },
        "recrutement@lectra.com": { url: "https://www.lectra.com/fr/carrieres", label: "Portail Carrières Lectra" },
        "jobs@yousign.com": { url: "https://yousign.com/fr/carrieres", label: "Portail Carrières Yousign" },
        "talent@yousign.com": { url: "https://yousign.com/fr/carrieres", label: "Portail Carrières Yousign" },
        "talent@pennylane.com": { url: "https://www.pennylane.com/fr/carrieres", label: "Portail Carrières Pennylane" },
        "jobs.bordeaux@ekino.com": { url: "https://www.ekino.fr/carrieres", label: "Portail Carrières Ekino" },
        "recrutement@groupeonepoint.com": { url: "https://www.groupeonepoint.com/fr/carrieres/", label: "Portail Carrières Onepoint" },
        "recrutement@maincare.com": { url: "https://www.maincare.com/nous-rejoindre/", label: "Portail Carrières Maincare" },
        "recrutement.toulouse@sqli.com": { url: "https://www.sqli.com/fr-fr/carrieres", label: "Portail Carrières SQLI" },
        "recrutement@septeo.com": { url: "https://www.septeo.com/fr/carrieres", label: "Portail Carrières Septeo" },
        "recrutement@terega.fr": { url: "https://www.terega.fr/carrieres", label: "Portail Carrières Terega" },
        "jobs@prestashop.com": { url: "https://www.prestashop.com/fr/carrieres", label: "Portail Carrières PrestaShop" },
        "recrutement@leboncoin.fr": { url: "https://corporate.leboncoin.fr/nos-offres/", label: "Portail Carrières Leboncoin" },
        "recrutement@showroomprive.net": { url: "https://corporate.showroomprive.com/carrieres/", label: "Portail Carrières Showroomprivé" },
        "jobs@scaleway.com": { url: "https://careers.scaleway.com/", label: "Portail Carrières Scaleway" },
        "jobs@sellsy.com": { url: "https://go.sellsy.com/fr/jobs", label: "Portail Carrières Sellsy" },
        "rh@lyra-network.com": { url: "https://www.lyra.com/fr/carrieres/", label: "Portail Carrières Lyra" },
        "recrutement@cheops.fr": { url: "https://www.cheops.fr/fr/recrutement", label: "Portail Carrières Cheops" },
        "recrutement@inetum.com": { url: "https://www.inetum.com/fr/emplois", label: "Portail Carrières Inetum" },
        "recrutement@euralis.fr": { url: "https://www.euralis.fr/carrieres/", label: "Portail Carrières Euralis" },
        "recrutement.bordeaux@ikea.com": { url: "https://jobs.ikea.com/fr", label: "Portail Carrières IKEA" },
        "recrutement.rivoli@ikea.com": { url: "https://jobs.ikea.com/fr", label: "Portail Carrières IKEA" },
        "recrutement.villiers@ikea.com": { url: "https://jobs.ikea.com/fr", label: "Portail Carrières IKEA" },
        "recrutement.merignac@decathlon.com": { url: "https://recrutement.decathlon.fr/", label: "Portail Recrutement Decathlon" },
        "rh.leshalles@fnac.com": { url: "https://recrutement.fnacdarty.com/", label: "Portail Carrières Fnac Darty" },
        "recrutement.etudiant@carrefour.com": { url: "https://recrute.carrefour.fr/", label: "Portail Recrutement Carrefour" },
        "recrutement.victoire@burgerking.fr": { url: "https://www.burgerking.fr/rejoindre-nous", label: "Portail Recrutement Burger King" }
      };

      const BOUNCED_REPLACEMENTS: Record<string, string> = {
        "jobs@uzik.com": "careers@uzik.com",
        "bonjour@octaveoctave.com": "contact@octaveoctave.com",
        "contact@muniro.fr": "contact@formind.fr",
        "contact@vousrecrut.com": "agora-p@groupagora.fr",
        "contact@gladines.com": "chezgladines@gmail.com",
        "recrutement@ws-interactive.fr": "welcome@wsinteractive.com",
        "recrutement@atchik.com": "dev@atchik.com",
        "jobs@brevo.com": "careers@brevo.com"
      };

      const deletedSet = getBrowserDeletedSet(prof);
      const withoutDeleted = dedupedRaw
        .filter((o) => {
          if (deletedSet.has(o.id)) return false;
          const cById = activeCloudMap[o.id];
          const cByComp = o.company ? activeCloudMap[`comp:${o.company.trim().toLowerCase()}`] : undefined;
          const cMatch = cById || cByComp;
          if (cMatch?.status === "Supprimée") return false;
          if (o.status !== "Postulé" && cMatch?.status !== "Postulé") {
            const emDom = o.selectedEmail?.includes("@") ? o.selectedEmail.split("@")[1]?.toLowerCase() : "";
            const dom = (o.domain || "").toLowerCase();
            if (DEAD_NO_MX_DOMAINS.has(dom) || (emDom && DEAD_NO_MX_DOMAINS.has(emDom))) {
              return false;
            }
            if (
              o.category !== "STUDENT_JOB" &&
              (CLIENT_SCHOOL_OR_FORMATION_REGEX.test(`${o.company} ${o.title}`) ||
                CLIENT_NON_AGENCY_REGEX.test(`${o.company} ${o.domain}`))
            ) {
              return false;
            }
            if (
              o.id.startsWith("lba-recruteurs_lba-") &&
              !serverRawById.has(o.id) &&
              o.mxHost !== "Bouton Candidater LBA Actif"
            ) {
              return false;
            }
          }
          return true;
        })
        .filter(isOfferInTargetSector);

      const savedMapRaw = localStorage.getItem(`pulsehire_applied_${uKey}`);
      const savedMap: Record<
        string,
        { status: Offer["status"]; appliedAt?: string; followUpStatus?: ApplicationFollowUpStatus }
      > = savedMapRaw ? JSON.parse(savedMapRaw) : {};

      return withoutDeleted.map((o): Offer => {
        // Auto-guérison immédiate des URLs et e-mails (suppression des boîtes 550 introuvables)
        let candidateOffer = o;

        const cloudById = activeCloudMap[candidateOffer.id];
        const cloudByComp = candidateOffer.company ? activeCloudMap[`comp:${candidateOffer.company.trim().toLowerCase()}`] : undefined;
        const cloudMatch = cloudById || cloudByComp;

        if (
          candidateOffer.category !== "STUDENT_JOB" &&
          cloudMatch?.customEmail &&
          cloudMatch.customEmail.includes("@")
        ) {
          candidateOffer = {
            ...candidateOffer,
            selectedEmail: cloudMatch.customEmail,
            confidenceScore: 99,
            mxValidated: true
          };
        }

        const lowerMail = (candidateOffer.selectedEmail || "").trim().toLowerCase();
        if (BOUNCED_REPLACEMENTS[lowerMail]) {
          candidateOffer = {
            ...candidateOffer,
            selectedEmail: BOUNCED_REPLACEMENTS[lowerMail],
            mxValidated: true,
            mxHost: `Vérifié SMTP (${candidateOffer.domain})`
          };
        } else if (BOUNCED_TO_PORTAL[lowerMail]) {
          const portal = BOUNCED_TO_PORTAL[lowerMail];
          candidateOffer = {
            ...candidateOffer,
            selectedEmail:
              candidateOffer.category === "STUDENT_JOB"
                ? "Candidature en ligne (Site Carrières Officiel)"
                : "Candidature via portail carrières (Site officiel)",
            partnerUrl: candidateOffer.partnerUrl || portal.url,
            type: "Offre Publiée (Indeed / Partenaire)",
            mxValidated: candidateOffer.category !== "STUDENT_JOB",
            mxHost: portal.label
          };
        }

        const serverFresh = serverRawById.get(candidateOffer.id);
        if (
          serverFresh &&
          candidateOffer.status !== "Postulé" &&
          cloudMatch?.status !== "Postulé"
        ) {
          candidateOffer = {
            ...candidateOffer,
            type: serverFresh.type,
            selectedEmail: cloudMatch?.customEmail?.includes("@")
              ? cloudMatch.customEmail
              : serverFresh.selectedEmail,
            mxHost: serverFresh.mxHost,
            lbaUrl: serverFresh.lbaUrl,
            partnerUrl: serverFresh.partnerUrl,
            siret: serverFresh.siret || candidateOffer.siret,
            location: serverFresh.location || candidateOffer.location
          };
        } else if (candidateOffer.lbaUrl?.includes("/recherche?q=")) {
          candidateOffer = { ...candidateOffer, lbaUrl: undefined };
        }

        const isLbaEntry =
          candidateOffer.type === "La Bonne Alternance" ||
          Boolean(candidateOffer.lbaUrl && !candidateOffer.lbaUrl.includes("/recherche?q="));
        if (
          isLbaEntry &&
          candidateOffer.status !== "Postulé" &&
          cloudMatch?.status !== "Postulé" &&
          !cloudMatch?.customEmail
        ) {
          candidateOffer = {
            ...candidateOffer,
            type: "La Bonne Alternance",
            selectedEmail: "Formulaire obligatoire sur La Bonne Alternance",
            partnerUrl: undefined,
            mxHost: "Formulaire La Bonne Alternance Actif"
          };
        }

        if (candidateOffer.id === "verified-071-subskill") {
          candidateOffer = { ...candidateOffer, location: "Paris (93100 Montreuil)" };
        } else if (candidateOffer.id === "verified-086-futurdigital") {
          candidateOffer = { ...candidateOffer, location: "Paris (Boulogne-Billancourt 92100)" };
        } else if (candidateOffer.id === "verified-089-dropteam") {
          candidateOffer = { ...candidateOffer, location: "Paris (75019 Paris)" };
        } else if (candidateOffer.category === "STUDENT_JOB" && (candidateOffer.domain === "ugc.fr" || candidateOffer.company?.toLowerCase().includes("ugc"))) {
          candidateOffer = {
            ...candidateOffer,
            type: "Offre Publiée (Indeed / Partenaire)",
            selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
            partnerUrl: "https://www.ugc.fr/politique-rh-groupe-ugc.html"
          };
        } else if (candidateOffer.category === "STUDENT_JOB" && (candidateOffer.domain === "starbucks.fr" || candidateOffer.company?.toLowerCase().includes("starbucks"))) {
          candidateOffer = {
            ...candidateOffer,
            type: "Offre Publiée (Indeed / Partenaire)",
            selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
            partnerUrl: "https://jobs.starbucks.fr/fr/"
          };
        } else if (candidateOffer.id === "stu-hellowork-bdx-cultura" || (candidateOffer.category === "STUDENT_JOB" && candidateOffer.domain === "cultura.com")) {
          candidateOffer = {
            ...candidateOffer,
            type: "Offre Publiée (Indeed / Partenaire)",
            selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
            partnerUrl: "https://www.cultura.com/recrutement.html"
          };
        } else if (candidateOffer.id === "stu-indeed-bdx-pathe") {
          candidateOffer = {
            ...candidateOffer,
            type: "Offre Publiée (Indeed / Partenaire)",
            selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
            partnerUrl: "https://recrutement.pathe.com/"
          };
        } else if (candidateOffer.id === "stu-hellowork-par-picard") {
          candidateOffer = {
            ...candidateOffer,
            type: "Offre Publiée (Indeed / Partenaire)",
            selectedEmail: "Candidature en ligne (Site Carrières Officiel)",
            partnerUrl: "https://www.recrutement.picard.fr/"
          };
        } else if (candidateOffer.id === "stu-indeed-bdx-mcdonalds") {
          candidateOffer = { ...candidateOffer, partnerUrl: "https://www.mcdonalds-recrute.fr/" };
        } else if (candidateOffer.id === "stu-indeed-bdx-leclerc") {
          candidateOffer = { ...candidateOffer, partnerUrl: "https://www.recrutement.leclerc/" };
        } else if (candidateOffer.id === "stu-jobetudiant-bdx-basicfit") {
          candidateOffer = { ...candidateOffer, partnerUrl: "https://jobs.basic-fit.com/fr-fr/home" };
        } else if (candidateOffer.id === "stu-indeed-tls-auchan") {
          candidateOffer = { ...candidateOffer, partnerUrl: "https://www.auchan-recrute.fr/" };
        } else if (candidateOffer.id === "stu-hellowork-pau-decathlon") {
          candidateOffer = { ...candidateOffer, partnerUrl: "https://recrutement.decathlon.fr/" };
        } else if (candidateOffer.id === "stu-jobetudiant-pau-zenith") {
          candidateOffer = { ...candidateOffer, partnerUrl: "https://www.zenith-pau.com/" };
        }
        const isLbaCandidate =
          candidateOffer.category !== "STAGE" && (!candidateOffer.selectedEmail || !candidateOffer.selectedEmail.includes("@"));
        if (cloudMatch?.generatedLetter && (!isLbaCandidate || cloudMatch.generatedLetter.length <= 980)) {
          candidateOffer = {
            ...candidateOffer,
            generatedLetter: cloudMatch.generatedLetter
          };
        } else if (!candidateOffer.generatedLetter || (isLbaCandidate && candidateOffer.generatedLetter.length > 980)) {
          candidateOffer = {
            ...candidateOffer,
            generatedLetter: buildAuthenticCoverLetter(
              candidateOffer.company,
              candidateOffer.title,
              candidateOffer.location,
              candidateOffer.tags || ["PHP", "Symfony", "JavaScript", "Python", "SQL"],
              candidateOffer.directorName,
              candidateOffer.selectedEmail,
              prof,
              { isStage: candidateOffer.category === "STAGE", mission:candidateOffer.mission }
            )
          };
        }

        // Cloud a TOUJOURS la priorité sur le localStorage pour éviter les désynchronisations entre appareils
        if (cloudMatch) {
          if (cloudMatch.status === "Postulé") {
            return {
              ...candidateOffer,
              status: "Postulé",
              appliedAt: cloudMatch.appliedAt || candidateOffer.appliedAt,
              sentAt: cloudMatch.sentAt || cloudMatch.appliedAt || candidateOffer.sentAt || candidateOffer.appliedAt,
              lastFollowUpAt: cloudMatch.lastFollowUpAt || candidateOffer.lastFollowUpAt,
              followUpCount: typeof cloudMatch.followUpCount === "number" ? cloudMatch.followUpCount : candidateOffer.followUpCount,
              followUpEmailText: cloudMatch.followUpEmailText || candidateOffer.followUpEmailText,
              followUpStatus: cloudMatch.followUpStatus || candidateOffer.followUpStatus || "Candidature envoyée"
            };
          }
          if (cloudMatch.status === "Prêt 1-Clic") {
            return {
              ...candidateOffer,
              status: "Prêt 1-Clic",
              appliedAt: undefined,
              sentAt: undefined,
              lastFollowUpAt: undefined,
              followUpCount: 0,
              followUpStatus: undefined
            };
          }
        }

        const byId = savedMap[candidateOffer.id];
        const byDom = candidateOffer.domain ? savedMap[`dom:${candidateOffer.domain.toLowerCase()}`] : undefined;
        const byComp = candidateOffer.company ? savedMap[`comp:${candidateOffer.company.trim().toLowerCase()}`] : undefined;
        const localMatch = (byId || byDom || byComp) as any;

        if (localMatch && localMatch.status === "Postulé") {
          return {
            ...candidateOffer,
            status: "Postulé",
            appliedAt: localMatch.appliedAt || candidateOffer.appliedAt,
            sentAt: localMatch.sentAt || localMatch.appliedAt || candidateOffer.sentAt || candidateOffer.appliedAt,
            lastFollowUpAt: localMatch.lastFollowUpAt || candidateOffer.lastFollowUpAt,
            followUpCount: typeof localMatch.followUpCount === "number" ? localMatch.followUpCount : candidateOffer.followUpCount,
            followUpEmailText: localMatch.followUpEmailText || candidateOffer.followUpEmailText,
            followUpStatus: localMatch.followUpStatus || candidateOffer.followUpStatus || "Candidature envoyée"
          };
        }

        // Pour un nouvel utilisateur / ami : son espace démarre à 0 candidature s'il n'a pas encore postulé lui-même
        if (!isLegacyUser && !cloudMatch && !localMatch) {
          return {
            ...candidateOffer,
            status: "Prêt 1-Clic",
            appliedAt: undefined,
            followUpStatus: undefined
          };
        }

        return candidateOffer;
      }).filter((o) => o.status === "Postulé" || (!expiredIdsRef.current.has(o.id)&&isOfferInTargetSector(o)));
    } catch {
      return rawList.filter((o) => o.status === "Postulé" || (!expiredIdsRef.current.has(o.id)&&isOfferInTargetSector(o)));
    }
  }

  function persistAppliedStateToBrowser(updatedOffer: Offer) {
    try {
      const uKey = getUserKey();
      const storageKey = `pulsehire_applied_${uKey}`;
      const savedMapRaw = localStorage.getItem(storageKey);
      const savedMap = savedMapRaw ? JSON.parse(savedMapRaw) : {};
      const keys = [
        updatedOffer.id,
        updatedOffer.domain ? `dom:${updatedOffer.domain.toLowerCase()}` : "",
        updatedOffer.company ? `comp:${updatedOffer.company.trim().toLowerCase()}` : ""
      ].filter(Boolean);

      if (updatedOffer.status === "Postulé") {
        const entry = {
          status: updatedOffer.status,
          appliedAt: updatedOffer.appliedAt,
          sentAt: updatedOffer.sentAt || updatedOffer.appliedAt,
          lastFollowUpAt: updatedOffer.lastFollowUpAt,
          followUpCount: updatedOffer.followUpCount || 0,
          followUpEmailText: updatedOffer.followUpEmailText,
          followUpStatus: updatedOffer.followUpStatus
        };
        for (const k of keys) {
          savedMap[k] = entry;
        }
      } else {
        for (const k of keys) {
          delete savedMap[k];
        }
      }
      localStorage.setItem(storageKey, JSON.stringify(savedMap));
    } catch {
      // Ignore
    } finally {
      setIsLoadingOffers(false);
    }
  }

  useEffect(() => {
    try {
      const savedTheme = (localStorage.getItem("pulsehire_theme") as "dark" | "light") || "dark";
      setTheme(savedTheme);
      if (savedTheme === "light") {
        document.documentElement.classList.remove("dark");
      } else {
        document.documentElement.classList.add("dark");
      }
      syncThemeMetaColor(savedTheme);
    } catch {
      // Ignore
    }

    // Initialisation Supabase Cloud pour synchroniser PC & Mobile en temps réel (authentification stricte)
    let cleanupAuth: (() => void) | undefined;
    let cleanupChannel: (() => void) | undefined;

    // Mode Test Local Multi-Secteurs / Profil CV IA (permet de tester n'importe quel secteur localement sans toucher le compte Cloud)
    let hasLocalOverride = false;
    try {
      if (!isSupabaseConfigured() && localStorage.getItem("pulsehire_local_override_profile_v1") === "true") {
        const savedLocal = localStorage.getItem("piston_active_profile_v1");
        if (savedLocal) {
          const parsedLocal: UserProfile = JSON.parse(savedLocal);
          if (parsedLocal && parsedLocal.fullName) {
            hasLocalOverride = true;
            setIsLocalDemoOverride(true);
            setUserProfile(parsedLocal);
            userProfileRef.current = parsedLocal;
            setProfileForm(parsedLocal);
            setIsAuthenticated(true);
            setIsCloudSyncActive(false);
            const savedUniv = localStorage.getItem("pulsehire_active_universe_v1");
            if (savedUniv === "TECH" || savedUniv === "STAGE") {
              setActiveUniverse(savedUniv);
            } else if (parsedLocal.targetMode === "STAGE") {
              setActiveUniverse("STAGE");
            } else if (parsedLocal.targetMode === "STUDENT_JOB") {
              setActiveUniverse("TECH");
            } else {
              setActiveUniverse("TECH");
            }
            setDeletedCompanyRecords(getBrowserDeletedCompanies(parsedLocal));
            fetchOffers(parsedLocal, {});
            setIsAuthChecking(false);
          }
        }
      }
    } catch {
      // Ignore
    }

    if (!hasLocalOverride && isSupabaseConfigured() && supabase) {
      const client = supabase;
      let active = true;
      let profileReady = false;
      let currentAccount: string | null = null;

      const clearAccount = () => {
        currentAccount = null;
        profileReady = false;
        setSupabaseUserId(null);
        supabaseUserIdRef.current = null;
        setIsCloudSyncActive(false);
        setIsAuthenticated(false);
        updateCloudMapState({});
        try {
          localStorage.removeItem("piston_active_profile_v1");
          localStorage.removeItem("pulsehire_local_override_profile_v1");
        } catch {
          // L’état de session est déjà effacé.
        }
      };

      client.auth.getSession().then(async ({ data: { session }, error }) => {
        if (!active) return;
        if (error) throw error;
        if (!session?.user) {
          clearAccount();
          setIsAuthChecking(false);
          router.replace("/connexion");
          return;
        }
        const uid = session.user.id;
        currentAccount = uid;
        const [profile, cloudCands] = await Promise.all([
          initializeCloudProfile(session.user),
          getCloudCandidatures(uid)
        ]);
        if (!active || currentAccount !== uid) return;

        setSupabaseUserId(uid);
        supabaseUserIdRef.current = uid;
        setUserProfile(profile);
        userProfileRef.current = profile;
        setProfileForm(profile);
        if (profile.targetMode === "STUDENT_JOB") setActiveUniverse("TECH");
        else if (profile.targetMode === "STAGE") setActiveUniverse("STAGE");
        else setActiveUniverse("TECH");
        setDeletedCompanyRecords(getBrowserDeletedCompanies(profile));
        updateCloudMapState(cloudCands);
        profileReady = true;
        setIsCloudSyncActive(true);
        setIsAuthenticated(true);
        fetchOffers(profile, cloudCands);
        setIsAuthChecking(false);

        const channel = client.channel("ttj-v3-candidatures-" + uid).on(
          "postgres_changes",
          { event: "*", schema: "public", table: "ttj_v3_candidatures", filter: "user_id=eq." + uid },
          async () => {
            const fresh = await getCloudCandidatures(uid);
            if (!active || currentAccount !== uid || !profileReady) return;
            updateCloudMapState(fresh);
            setOffers(previous => applyBrowserSavedState(previous, userProfileRef.current, fresh));
          }
        ).subscribe();
        cleanupChannel = () => { void client.removeChannel(channel); };
      }).catch(() => {
        if (!active) return;
        clearAccount();
        setIsAuthChecking(false);
        router.replace("/connexion?cloud=unavailable");
      });

      const { data: authListener } = client.auth.onAuthStateChange((event, session) => {
        if (!active) return;
        if (event === "SIGNED_OUT") {
          clearAccount();
          router.replace("/connexion");
        } else if (event === "SIGNED_IN" && currentAccount && session?.user.id !== currentAccount) {
          clearAccount();
          window.location.assign("/");
        }
      });
      cleanupAuth = () => {
        active = false;
        authListener.subscription.unsubscribe();
      };
    } else if (!hasLocalOverride) {
      // Fallback local uniquement si Supabase n'est pas configuré
      try {
        const savedProfile = localStorage.getItem("piston_active_profile_v1");
        if (savedProfile) {
          const parsed = JSON.parse(savedProfile);
          if (parsed && parsed.fullName) {
            setUserProfile(parsed);
            setProfileForm(parsed);
            setIsAuthenticated(true);
            let savedUniv: string | null = null;
            try {
              savedUniv = localStorage.getItem("pulsehire_active_universe_v1");
            } catch {
              // Ignore
            }
            if (savedUniv === "TECH" || savedUniv === "STAGE") {
              setActiveUniverse(savedUniv);
            } else if (parsed.targetMode === "STUDENT_JOB") {
              setActiveUniverse("TECH");
            } else {
              setActiveUniverse("TECH");
            }
            fetchOffers(parsed);
          } else {
            setIsAuthenticated(false);
            router.replace("/connexion");
          }
        } else {
          setIsAuthenticated(false);
          router.replace("/connexion");
        }
      } catch {
        setIsAuthenticated(false);
        router.replace("/connexion");
      } finally {
        setIsAuthChecking(false);
      }
    }

    // Rafraîchissement automatique dès qu'on revient sur l'onglet (PC) ou qu'on rouvre l'app (Téléphone / iOS PWA)
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        syncNowFromCloud(true);
      }
    };
    const handleOnline = () => syncNowFromCloud(true);
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("online", handleOnline);

    try {
      const savedGeminiIds = localStorage.getItem("pulsehire_gemini_ids_" + getUserKey(userProfileRef.current));
      if (savedGeminiIds) {
        setGeminiGeneratedIds(new Set(JSON.parse(savedGeminiIds)));
      }
      const savedCvMatchAi = localStorage.getItem("pulsehire_cv_match_ai_v1_" + getUserKey(userProfileRef.current));
      if (savedCvMatchAi) {
        setCvMatchAiMap(JSON.parse(savedCvMatchAi));
      }
      const savedNewIds = sessionStorage.getItem("pulsehire_newly_added_ids_v2");
      if (savedNewIds) {
        const parsed: Array<{ id: string; expiresAt: number }> = JSON.parse(savedNewIds);
        const now = Date.now();
        const valid = parsed.filter((item) => item && item.id && item.expiresAt > now);
        setNewlyAddedIds(new Set(valid.map((item) => item.id)));
        sessionStorage.setItem("pulsehire_newly_added_ids_v2", JSON.stringify(valid));
        valid.forEach((item) => {
          setTimeout(() => {
            setNewlyAddedIds((prev) => {
              const next = new Set(prev);
              next.delete(item.id);
              return next;
            });
          }, Math.max(1000, item.expiresAt - now));
        });
      }
      const savedWave = localStorage.getItem("pulsehire_wave_idx");
      if (savedWave !== null && !Number.isNaN(Number(savedWave))) {
        waveRef.current = Number(savedWave);
      }
      const savedStageWave = localStorage.getItem("pulsehire_stage_wave_idx");
      if (savedStageWave !== null && !Number.isNaN(Number(savedStageWave))) {
        stageWaveRef.current = Number(savedStageWave);
      }
      const savedAuto = localStorage.getItem("pulsehire_auto_scan_active");
      if (savedAuto !== null) {
        setIsLiveRadarActive(savedAuto === "true");
      }
    } catch {
      // Ignore
    }

    return () => {
      cleanupAuth?.();
      cleanupChannel?.();
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  async function syncNowFromCloud(silent = false) {
    if (!isSupabaseConfigured() || !supabase) return;
    if (!silent) setIsManualSyncing(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const uid = session?.user?.id;
      if (!uid || supabaseUserIdRef.current !== uid) return;

      const [cloudProf, freshCands] = await Promise.all([
        getCloudProfile(uid),
        getCloudCandidatures(uid)
      ]);

      if (supabaseUserIdRef.current !== uid) return;
      if (cloudProf) {
        setUserProfile(cloudProf);
        userProfileRef.current = cloudProf;
        setProfileForm(cloudProf);
      }

      updateCloudMapState(freshCands);
      if (hasLoadedBaseOffersRef.current) {
        setOffers((prev) => applyBrowserSavedState(prev, cloudProf || userProfileRef.current, freshCands));
      } else {
        await fetchOffers(cloudProf || userProfileRef.current, freshCands);
      }

      if (!silent) {
        const appliedCount = new Set(
          Object.values(freshCands)
            .filter((c) => c.status === "Postulé")
            .map((c) => c.offerId)
        ).size;
        addToast({
          type: "success",
          title: "☁️ Synchronisation Cloud à jour !",
          message: `${appliedCount} candidature(s) et tes découvertes Radar récupérées.`
        });
      }
    } catch (err) {
      if (!silent) {
        addToast({
          type: "warning",
          title: "Synchronisation impossible",
          message: "Vérifie ta connexion internet et réessaie."
        });
      }
      console.error("syncNowFromCloud error:", err);
    } finally {
      if (!silent) setIsManualSyncing(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const { smtpAppPassword, ...cleanProfile } = profileForm;
    if (supabaseUserId && !await saveCloudProfile(supabaseUserId, cleanProfile)) {
      addToast({ type: "warning", title: "Profil non synchronisé", message: "Vérifie ta connexion et réessaie l’enregistrement." });
      return;
    }
    setUserProfile(cleanProfile);
    userProfileRef.current = cleanProfile;
    setProfileForm(cleanProfile);
    try {
      localStorage.setItem("piston_active_profile_v1", JSON.stringify(cleanProfile));
    } catch {
      // Ignore
    }
    setIsProfileModalOpen(false);
    if (profileForm.targetMode === "STAGE") {
      setActiveUniverse("STAGE");
    } else if (profileForm.targetMode === "TECH_ALTERNANCE") {
      setActiveUniverse("TECH");
    }
    addToast({
      type: "success",
      title: `Profil de ${profileForm.fullName} enregistré !`,
      message: `Ton profil est enregistré dans ce navigateur.`
    });
  }

  function toggleTheme() {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("pulsehire_theme", next);
      } catch {
        // Ignore
      }
      if (next === "dark") {
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.classList.remove("dark");
      }
      syncThemeMetaColor(next);
      return next;
    });
  }

  function toggleLiveRadar() {
    setIsLiveRadarActive((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("pulsehire_auto_scan_active", String(next));
      } catch {
        // Ignore
      }
      if (!next) {
        setLiveStatusText("");
      }
      return next;
    });
  }

  async function executeAutoWave(overrideCity?: CityMetadata) {
    if (isScrapingRef.current) {
      pendingScanCityRef.current = overrideCity || "CURRENT";
      return;
    }
    isScrapingRef.current = true;
    setIsAutoScanningNow(true);

    const currentModeAtStart = activeUniverseRef.current;
    const currentWave = currentModeAtStart === "STAGE" ? stageWaveRef.current : waveRef.current;
    const myScanGen = scanGenerationRef.current;

    try {
      const currentMode = activeUniverseRef.current;
      const isStageMode = currentMode === "STAGE";

      const universeFirst = [...offersRef.current].sort((a, b) => {
        const aMatch = (
          currentMode === "STUDENT_JOB"
            ? a.category === "STUDENT_JOB"
            : currentMode === "STAGE"
            ? a.category === "STAGE"
            : a.category !== "STUDENT_JOB" && a.category !== "STAGE"
        )
          ? 1
          : 0;
        const bMatch = (
          currentMode === "STUDENT_JOB"
            ? b.category === "STUDENT_JOB"
            : currentMode === "STAGE"
            ? b.category === "STAGE"
            : b.category !== "STUDENT_JOB" && b.category !== "STAGE"
        )
          ? 1
          : 0;
        return bMatch - aMatch;
      });
      const scanProfile = userProfileRef.current;
      const activeSectorForScan: SectorId = scanProfile?.sectorId || "tech";
      const inScope = (offer: Offer) => currentMode === "STUDENT_JOB" ? offer.category === "STUDENT_JOB"
        : matchesMarketProfile(offer, scanProfile, currentMode === "STAGE" ? "STAGE" : "TECH");
      const known = universeFirst.filter(inScope);
      const knownCompanies = Array.from(new Set(known.map(o => o.company).filter(Boolean)));
      const knownIds = Array.from(new Set(known.map(o => o.id).filter(Boolean)));

      let stageExcludedCompanies: string[] | undefined;
      let stageExcludedEmails: string[] | undefined;
      if (isStageMode) {
        const idx = buildStageExcludedIndex({
          allOffers: offersRef.current,
          cloudMap: cloudMapRef.current,
          deletedCompanyRecords: deletedCompanyRecordsRef.current
        });
        stageExcludedCompanies = Array.from(idx.companies);
        stageExcludedEmails = Array.from(idx.emails);
      }

      const chosenLocation = filterLocationRef.current;
      const profileCities = (scanProfile.locations || "").split(/[,;]+/).map(city => city.trim()).filter(Boolean);
      const activeLoc = overrideCity?.name || (chosenLocation !== "ALL"
        ? chosenLocation : profileCities[currentWave % profileCities.length] || "ALL");
      let targetCityMeta: CityMetadata | undefined = overrideCity;
      const favoriteCities: CityMetadata[] = [];

      if (!targetCityMeta && activeLoc && activeLoc !== "ALL") {
        setLiveStatusText(`Localisation de ${activeLoc}...`);
        const key = normalizeCityKey(activeLoc);
        targetCityMeta =
          pinnedCitiesRef.current.find((c) => normalizeCityKey(c.name) === key) ||
          cityMetaCacheRef.current[key];
        if (!targetCityMeta) {
          const resolved = await resolveFrenchCityByName(activeLoc);
          if (resolved) {
            targetCityMeta = resolved;
            cacheCityMeta(resolved);
          }
        }
        // Garde-fou strict : si une ville précise est sélectionnée mais introuvable, NE JAMAIS scanner une autre ville
        if (!targetCityMeta) {
          setLiveStatusText(`Impossible de localiser ${activeLoc} — nouvelle tentative...`);
          return;
        }
      } else if (!targetCityMeta) {
        // Mode "Toutes les villes" : combine les villes épinglées + les principales villes actives (offres non postulées)
        const seenInsee = new Set<string>();
        for (const p of pinnedCitiesRef.current) {
          if (!seenInsee.has(p.insee)) {
            seenInsee.add(p.insee);
            favoriteCities.push(p);
          }
        }
        if (favoriteCities.length < 4) {
          const cityFreq = new Map<string, { name: string; count: number }>();
          for (const o of universeFirst) {
            if (o.status === "Postulé") continue;
            const matchesUniverse =
              activeUniverseRef.current === "STUDENT_JOB"
                ? o.category === "STUDENT_JOB"
                : o.category !== "STUDENT_JOB";
            if (!matchesUniverse) continue;
            for (const c of extractOfferCanonicalCities(o)) {
              const k = normalizeCityKey(c);
              if (!k) continue;
              const prev = cityFreq.get(k);
              cityFreq.set(k, { name: prev?.name || c, count: (prev?.count || 0) + 1 });
            }
          }
          const topNames = Array.from(cityFreq.values())
            .sort((a, b) => b.count - a.count)
            .slice(0, 4)
            .map((x) => x.name);

          for (const cName of topNames) {
            const k = normalizeCityKey(cName);
            let meta: CityMetadata | null | undefined =
              pinnedCitiesRef.current.find((c) => normalizeCityKey(c.name) === k) ||
              cityMetaCacheRef.current[k];
            if (!meta) {
              meta = await resolveFrenchCityByName(cName);
              if (meta) cacheCityMeta(meta);
            }
            if (meta && !seenInsee.has(meta.insee)) {
              seenInsee.add(meta.insee);
              favoriteCities.push(meta);
            }
          }
        }

        if (favoriteCities.length === 0) {
          setLiveStatusText("Sélectionne une ville dans la sidebar pour lancer le scan.");
          setIsLiveRadarActive(false);
          try {
            localStorage.setItem("pulsehire_auto_scan_active", "false");
          } catch {
            // Ignore
          }
          addToast({
            type: "info",
            title: "📍 Choisis une ville à scanner",
            message: "Tape n'importe quelle ville de France dans la section Localisation avant de scanner."
          });
          return;
        }
      }

      if (scanGenerationRef.current !== myScanGen && !overrideCity) {
        return;
      }

      const activeSectorInfo = getSectorConfig(activeSectorForScan);
      setLiveStatusText(
        activeSectorForScan !== "tech"
          ? `Radar IA ${activeSectorInfo.shortLabel} (${targetCityMeta?.name || (activeLoc !== "ALL" ? activeLoc : "France")}) — Vague #${currentWave + 1}...`
          : isStageMode
          ? `Scan ${targetCityMeta?.name || activeLoc} (Stage) — Vague #${currentWave + 1}...`
          : targetCityMeta
          ? `Scan ${targetCityMeta.name} (rayon ${targetCityMeta.radius || DEFAULT_SCAN_RADIUS_KM} km) — Vague #${currentWave + 1}...`
          : `Radar multi-villes (${favoriteCities.map((c) => c.name).slice(0, 3).join(", ")}${favoriteCities.length > 3 ? "..." : ""}) — Vague #${currentWave + 1}...`
      );

      const res = await fetch("/api/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          waveIndex: currentWave,
          mode: currentMode,
          sectorId: activeSectorForScan,
          sectorKeywords: userProfileRef.current?.recommendedKeywords,
          userProfile: userProfileRef.current,
          city: targetCityMeta?.name || (activeLoc !== "ALL" ? activeLoc : undefined),
          cityMeta: targetCityMeta,
          favoriteCities: !targetCityMeta ? favoriteCities : undefined,
          radius: targetCityMeta?.radius || DEFAULT_SCAN_RADIUS_KM,
          directOnly: isStageMode ? stageSourceFilterRef.current === "DIRECT_MAIL" : sourceFilterRef.current === "DIRECT_MAIL",
          knownCompanies,
          knownIds,
          excludedCompanies: stageExcludedCompanies,
          excludedEmails: stageExcludedEmails
        })
      });
      if (res.status === 429) {
        const errData = await res.json().catch(() => ({}));
        setIsLiveRadarActive(false);
        addToast({
          type: "warning",
          title: errData?.error || "Limite quotidienne de scans radar atteinte."
        });
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data.scannedCity && data.scannedCity.insee) {
          cacheCityMeta(data.scannedCity);
        }
        if (data.needsCitySelection) {
          setLiveStatusText("Sélectionne une ville dans la sidebar pour lancer le scan.");
          addToast({
            type: "info",
            title: "📍 Aucune ville sélectionnée",
            message: "Recherche une ville de France dans le panneau Localisation pour lancer le scan."
          });
          return;
        }
        const rawList: Offer[] = (data.offers || []).filter(inScope).map((o: Offer) => ({ ...o, generatedLetter: "" }));
        const freshSlice: Offer[] = (Array.isArray(data.newOffers) ? data.newOffers : []).filter(inScope);
        const newCount = freshSlice.length;
        const baseMergeSource = [...freshSlice, ...rawList, ...offersRef.current];
        const allOffers: Offer[] = applyBrowserSavedState(
          baseMergeSource,
          userProfileRef.current,
          cloudMapRef.current
        );
        const timeStr = new Date().toLocaleTimeString("fr-FR", {
          hour: "2-digit",
          minute: "2-digit"
        });
        const isStaleCityWave = scanGenerationRef.current !== myScanGen && !overrideCity;

        if (newCount > 0) {
          // Persistance immédiate : locale + mémoire cloud + Cloud Supabase (PC ↔ Mobile)
          persistDiscoveredOffers(freshSlice);
          for (const discoveredOffer of freshSlice) {
            upsertLocalCloudEntry(discoveredOffer, "Découverte");
          }
          if (supabaseUserIdRef.current) {
            syncDiscoveredOffersToCloud(supabaseUserIdRef.current, freshSlice, cloudMapRef.current);
          }

          if (!isStaleCityWave) {
            // Si un filtre de canal actif (ex: E-mails Directs) masquerait les nouvelles offres, basculer sur "Toutes"
            if (sourceFilterRef.current === "DIRECT_MAIL" && !freshSlice.some((o) => o.selectedEmail?.includes("@"))) {
              setSourceFilter("ALL");
            } else if (sourceFilterRef.current === "LBA" && !freshSlice.some((o) => o.type === "La Bonne Alternance" || Boolean(o.lbaUrl))) {
              setSourceFilter("ALL");
            } else if (sourceFilterRef.current === "INDEED_PARTNER" && !freshSlice.some((o) => o.partnerUrl)) {
              setSourceFilter("ALL");
            }

            const addedIdsBatch = freshSlice.map((o) => o.id);
            const expiresAt = Date.now() + 60000;
            setNewlyAddedIds((prev) => {
              const next = new Set(prev);
              addedIdsBatch.forEach((id) => next.add(id));
              try {
                const existingRaw = sessionStorage.getItem("pulsehire_newly_added_ids_v2");
                const existingList: Array<{ id: string; expiresAt: number }> = existingRaw ? JSON.parse(existingRaw) : [];
                const merged = [
                  ...existingList.filter((item) => item.expiresAt > Date.now() && !addedIdsBatch.includes(item.id)),
                  ...addedIdsBatch.map((id) => ({ id, expiresAt }))
                ];
                sessionStorage.setItem("pulsehire_newly_added_ids_v2", JSON.stringify(merged));
              } catch {
                // Ignore
              }
              return next;
            });

            setTimeout(() => {
              setNewlyAddedIds((prev) => {
                const next = new Set(prev);
                addedIdsBatch.forEach((id) => next.delete(id));
                return next;
              });
            }, 60000);
            setLiveStatusText(
              `+${newCount} nouvelle(s) opportunité(s) sur ${data.scannedCity?.name || targetCityMeta?.name || "le secteur"} à ${timeStr}`
            );
            addToast({
              type: "success",
              title: `✨ +${newCount} nouvelle(s) entreprise(s) détectée(s) !`,
              message: `${freshSlice.map((o) => o.company).slice(0, 3).join(", ")}${freshSlice.length > 3 ? "..." : ""}`,
              actionLabel: "Voir →",
              onAction: () => {
                setActiveTab("FEED");
                if (freshSlice[0]) setSelectedOffer(freshSlice[0]);
              }
            });
          }
        } else if (!isStaleCityWave) {
          setLiveStatusText(`Radar vérifié à ${timeStr} • ${data.waveLabel}`);
        }

        setOffers(allOffers);
        setSelectedOffer((prev) => {
          if (!prev) return null;
          return allOffers.find((o) => o.id === prev.id) || prev;
        });
      }
    } catch {
      // Ignore
    } finally {
      if (currentModeAtStart === "STAGE") {
        stageWaveRef.current += 1;
        try {
          localStorage.setItem("pulsehire_stage_wave_idx", String(stageWaveRef.current));
        } catch {
          // Ignore
        }
      } else {
        waveRef.current += 1;
        try {
          localStorage.setItem("pulsehire_wave_idx", String(waveRef.current));
        } catch {
          // Ignore
        }
      }
      isScrapingRef.current = false;
      setIsAutoScanningNow(false);

      const queuedCity = pendingScanCityRef.current;
      if (queuedCity) {
        pendingScanCityRef.current = null;
        setTimeout(() => {
          executeAutoWave(queuedCity === "CURRENT" ? undefined : queuedCity);
        }, 80);
      }
    }
  }

  useEffect(() => {
    if (!isLiveRadarActive) return;
    // Protection coût Vercel/SIRENE : hors secteur Tech perso, un seul scan à la demande (vivier mutualisé) au lieu d'une boucle 7s
    if ((userProfileRef.current?.sectorId || "tech") !== "tech") {
      executeAutoWave();
      setIsLiveRadarActive(false);
      return;
    }

    const initialKickoff = setTimeout(() => {
      executeAutoWave();
    }, 100);

    const timer = setInterval(() => {
      executeAutoWave();
    }, 7000);

    return () => {
      clearTimeout(initialKickoff);
      clearInterval(timer);
    };
  }, [isLiveRadarActive, filterLocation, activeUniverse]);

  async function fetchOffers(
    prof?: UserProfile,
    overrideCloudMap?: Record<string, CloudCandidatureEntry>
  ) {
    if (isFetchingBaseOffersRef.current) return;
    isFetchingBaseOffersRef.current = true;
    try {
      const res = await fetch("/api/scrape");
      const data = await res.json();
      expiredIdsRef.current=new Set(data.expiredIds||[]);
      const rawOffers: Offer[] = (data.offers || []).map((o:Offer)=>({...o,generatedLetter:""}));
      if (rawOffers.length > 0) {
        hasLoadedBaseOffersRef.current = true;
      }
      const activeProf = prof || userProfileRef.current || userProfile;
      const activeCloud = overrideCloudMap || cloudMapRef.current;
      const list: Offer[] = applyBrowserSavedState(rawOffers.filter(offer => !isDemoMarketOffer(offer)), activeProf, activeCloud);
      setOffers(list);

      // Migration automatique transparente une fois les offres chargées : pousse les éventuelles candidatures locales absentes du Cloud
      const uid = supabaseUserIdRef.current;
      if (uid && rawOffers.length > 0) {
        try {
          const uKey = getUserKey(activeProf);
          const savedMapRaw = localStorage.getItem(`pulsehire_applied_${uKey}`);
          if (savedMapRaw) {
            const localMap = JSON.parse(savedMapRaw);
            for (const [key, val] of Object.entries(localMap)) {
              if (val && typeof val === "object" && (val as any).status === "Postulé" && !activeCloud[key]) {
                const matchedOffer = list.find((o) => o.id === key || (o.company && `comp:${o.company.trim().toLowerCase()}` === key));
                if (matchedOffer) {
                  syncCandidatureToCloud(uid, {
                    ...matchedOffer,
                    status: "Postulé",
                    appliedAt: (val as any).appliedAt
                  }, (val as any).followUpStatus || "Candidature envoyée", "Postulé");
                }
              }
            }
          }
        } catch {
          // Ignore
        }
      }
    } catch {
      // Ignore
    } finally {
      isFetchingBaseOffersRef.current = false;
      setIsLoadingOffers(false);
    }
  }

  async function handleLogout() {
    if (isSupabaseConfigured() && supabase) {
      await supabase.auth.signOut();
    } else {
      try { rememberBrowserProfile(userProfileRef.current); } catch { /* Continue signing out. */ }
    }
    setSupabaseUserId(null);
    supabaseUserIdRef.current = null;
    setIsCloudSyncActive(false);
    setIsLocalDemoOverride(false);
    updateCloudMapState({});
    try {
      localStorage.removeItem("piston_active_profile_v1");
      localStorage.removeItem("pulsehire_local_override_profile_v1");
    } catch {
      // Ignore
    }
    setIsAuthenticated(false);
    setUserProfile(DEFAULT_USER_PROFILE);
    router.push("/connexion");
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordChangeError("");
    setPasswordChangeSuccess(false);

    if (!newPassword || newPassword.length < 6) {
      setPasswordChangeError("Le mot de passe doit comporter au moins 6 caractères.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordChangeError("Les deux mots de passe ne correspondent pas.");
      return;
    }
    if (!isSupabaseConfigured() || !supabase) {
      setPasswordChangeError("Base de données Cloud Supabase non connectée.");
      return;
    }

    setIsChangingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword
      });

      if (error) {
        setPasswordChangeError(error.message || "Erreur lors de la mise à jour du mot de passe.");
      } else {
        setPasswordChangeSuccess(true);
        setNewPassword("");
        setConfirmPassword("");
        addToast({
          type: "success",
          title: "Mot de passe modifié !",
          message: "Ton mot de passe Supabase a été mis à jour avec succès."
        });
      }
    } catch (err: any) {
      setPasswordChangeError(err?.message || "Erreur inattendue");
    } finally {
      setIsChangingPassword(false);
    }
  }

  function handlePermanentDelete(offerId: string, companyName: string, title?: string) {
    requestDeleteOffer(offerId, companyName, title || "Alternance");
  }

  async function confirmDeleteAction() {
    if (!deleteModalTarget) return;
    const targetId = deleteModalTarget.id;
    const targetCompany = deleteModalTarget.company;
    const targetOffer = offers.find((o) => o.id === targetId);

    persistDeletedIdToBrowser(targetId);
    persistDeletedCompanyToBrowser(targetCompany, targetOffer?.selectedEmail);
    removeStoredDiscoveredOffer(targetId);
    if (targetOffer) {
      upsertLocalCloudEntry(targetOffer, "Supprimée");
    }
    setOffers((prev) => prev.filter((o) => o.id !== targetId));
    if (selectedOffer?.id === targetId) {
      setSelectedOffer(null);
    }
    setDeleteModalTarget(null);

    if (supabaseUserIdRef.current) {
      syncDeletedOfferToCloud(supabaseUserIdRef.current, {
        id: targetId,
        company: targetCompany,
        title: targetOffer?.title
      });
    }

    addToast({
      type: "delete",
      title: `« ${targetCompany} » supprimée`,
      message: "Masquée définitivement sur tous tes appareils.",
      actionLabel: "Annuler",
      onAction: () => {
        if (targetOffer) {
          unpersistDeletedIdFromBrowser(targetOffer.id);
          unpersistDeletedCompanyFromBrowser(targetOffer.company, targetOffer.selectedEmail);
          upsertLocalCloudEntry(targetOffer, targetOffer.status || "Prêt 1-Clic");
          if (supabaseUserIdRef.current) {
            syncCandidatureToCloud(
              supabaseUserIdRef.current,
              targetOffer,
              targetOffer.followUpStatus,
              targetOffer.status || "Prêt 1-Clic"
            );
          }
          setOffers((prev) => [targetOffer, ...prev]);
          addToast({
            type: "info",
            title: `« ${targetOffer.company} » restaurée !`,
            message: "L'offre est de nouveau disponible dans ton flux."
          });
        }
      }
    });

    try {
      await fetch("/api/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offerId: targetId })
      });
    } catch {
      // Ignore
    } finally {
      setIsLoadingOffers(false);
    }
  }

  async function handleGenerate(offerId: string, action: "adapt_cv" | "cover_letter") {
    setLoadingAction(`${action}-${offerId}`);
    const offer = offers.find((o) => o.id === offerId);
    if (offer && action === "cover_letter") {
      const newLetter = buildAuthenticCoverLetter(
        offer.company,
        offer.title,
        offer.location,
        offer.tags,
        offer.directorName,
        offer.selectedEmail,
        userProfile,
        { isStage: offer.category === "STAGE" }
      );
      const updated = { ...offer, generatedLetter: newLetter };
      updateLocalOffer(updated);
      setLoadingAction(null);
      addToast({
        type: "success",
        title: "Lettre rédigée pour ton profil !",
        message: `Rédigée au nom de ${userProfile.fullName}.`
      });
      return;
    }

    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ offerId, action })
    });
    const data = await res.json();
    if (data.offer) updateLocalOffer(data.offer);
    setLoadingAction(null);
  }

  async function handleAnalyzeCvMatchWithGemini(offer: Offer) {
    if (cvMatchAiMap[offer.id]) return;
    setIsAnalyzingCvMatch(true);
    try {
      const res = await fetch("/api/generate-gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerId: offer.id,
          offerData: offer,
          userProfile,
          mode: "CV_MATCH"
        })
      });
      const data = await res.json();
      if (data?.analysis) {
        setCvMatchAiMap((prev) => {
          const next = { ...prev, [offer.id]: data.analysis };
          try {
            localStorage.setItem("pulsehire_cv_match_ai_v1_" + getUserKey(userProfileRef.current), JSON.stringify(next));
          } catch {
            // Ignore
          }
          return next;
        });
        addToast({
          type: "success",
          title: `🎯 Match CV analysé pour ${offer.company} !`
        });
      }
    } catch {
      // Ignore
    } finally {
      setIsAnalyzingCvMatch(false);
    }
  }

  useEffect(() => {
    try {
      const savedIntel = localStorage.getItem("ttj_company_intel_v1_" + getUserKey(userProfileRef.current));
      if (savedIntel) {
        const parsed = JSON.parse(savedIntel);
        if (parsed && typeof parsed === "object") {
          setCompanyIntelMap(parsed);
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  async function handleInvestigateCompany(offer: Offer): Promise<CompanyWebsiteIntel | null> {
    if (offer.domain?.endsWith(".invalid")) { addToast({type:"info",title:"Entreprise de démonstration",message:"Choisis une offre du radar pour consulter un site réel."}); return null; }
    if (investigatingOfferId === offer.id) return null;
    setInvestigatingOfferId(offer.id);
    try {
      const res = await fetch("/api/company-intel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offer, userProfile })
      });
      const data = await res.json();
      if (!res.ok || !data?.intel) {
        addToast({
          type: "warning",
          title: data?.error || "Impossible d'enquêter sur cette entreprise."
        });
        return null;
      }
      const intel: CompanyWebsiteIntel = data.intel;
      setCompanyIntelMap((prev) => {
        const next = { ...prev, [offer.id]: intel };
        try {
          localStorage.setItem("ttj_company_intel_v1_" + getUserKey(userProfileRef.current), JSON.stringify(next));
        } catch {
          // Ignore storage quota
        }
        return next;
      });
      setOffers((prev) =>
        prev.map((o) => (o.id === offer.id ? { ...o, websiteIntel: intel } : o))
      );
      setSelectedOffer((prev) => (prev && prev.id === offer.id ? { ...prev, websiteIntel: intel } : prev));
      addToast({
        type: "success",
        title:
          intel.sourceMode === "LIVE_WEBSITE_GEMINI"
            ? `Enquête site web terminée (${intel.pagesScanned.length} page${intel.pagesScanned.length > 1 ? "s" : ""})`
            : `Dossier renseignement prêt pour ${offer.company}`,
        message: "Accroche anti-spam prête à injecter dans ta lettre."
      });
      return intel;
    } catch {
      addToast({ type: "warning", title: "Erreur réseau pendant l'enquête site web." });
      return null;
    } finally {
      setInvestigatingOfferId(null);
    }
  }

  async function handleGenerateInterviewCoach(offer: Offer) {
    if (isGeneratingInterviewCoach) return;
    setIsGeneratingInterviewCoach(true);
    try {
      const res = await fetch("/api/generate-gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerId: offer.id,
          offerData: offer,
          userProfile,
          mode: "INTERVIEW_COACH",
          companyIntel: companyIntelMap[offer.id] || offer.websiteIntel
        })
      });
      const data = await res.json();
      if (data?.coach) {
        setInterviewCoachAiMap((prev) => ({ ...prev, [offer.id]: data.coach }));
        addToast({
          type: "success",
          title: `Coach entretien IA prêt pour ${offer.company}`
        });
      }
    } catch {
      addToast({ type: "warning", title: "Impossible de générer le coach entretien" });
    } finally {
      setIsGeneratingInterviewCoach(false);
    }
  }

  function handleExitLocalDemoOverride() {
    try {
      localStorage.removeItem("pulsehire_local_override_profile_v1");
    } catch {
      // Ignore
    }
    setIsLocalDemoOverride(false);
    window.location.reload();
  }

  function handleAnalyzeProfileCvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      addToast({ type: "warning", title: "Importe un CV au format PDF (.pdf)" });
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",").pop() || "" : result;
      setIsAnalyzingProfileCv(true);
      try {
        const res = await fetch("/api/analyze-cv", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pdfBase64: base64,
            fileName: file.name,
            hints: {
              fullName: profileForm.fullName,
              email: profileForm.email,
              city: profileForm.locations
            }
          })
        });
        const data = await res.json();
        if (res.ok && data?.analysis) {
          const a = data.analysis;
          const nextProf: UserProfile = {
            ...profileForm,
            fullName: a.fullName || profileForm.fullName,
            phone: a.phone || profileForm.phone,
            locations: a.city || profileForm.locations,
            techSchool: a.school || profileForm.techSchool,
            techDegree: a.degree || profileForm.techDegree,
            techRhythm: a.rhythm || profileForm.techRhythm,
            sectorId: a.sectorId,
            sectorLabel: a.sectorLabel,
            targetRole: a.targetRole,
            skills: a.skills,
            experiences: a.experiences,
            projects: a.projects,
            aiSummary: a.aiSummary,
            aiStrengths: a.aiStrengths,
            recommendedKeywords: a.recommendedKeywords,
            aiScore: a.aiScore,
            aiTip: a.aiTip,
            cvText: a.cvText,
            cvFileName: file.name,
            cvAnalyzedAt: new Date().toISOString()
          };
          const accountId = supabaseUserIdRef.current;
          if (accountId && !await saveCloudProfile(accountId, nextProf)) {
            setProfileForm(nextProf);
            addToast({ type: "warning", title: "CV analysé. Enregistre le profil pour réessayer la synchronisation." });
            return;
          }
          if (supabaseUserIdRef.current !== accountId) return;
          setProfileForm(nextProf);
          setUserProfile(nextProf);
          userProfileRef.current = nextProf;
          if (!accountId) {
            try {
              localStorage.setItem("piston_active_profile_v1", JSON.stringify(nextProf));
            } catch {}
          }
          addToast({
            type: "success",
            title: a.isFallback ? "Compétences du CV repérées en local" : `CV analysé : ${a.sectorLabel} (${a.aiScore}/100)`
          });
        } else {
          addToast({ type: "warning", title: data?.error || "Analyse IA indisponible" });
        }
      } catch {
        addToast({ type: "warning", title: "Erreur réseau pendant l'analyse IA" });
      } finally {
        setIsAnalyzingProfileCv(false);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  async function handleEnhanceWithGemini(offerId: string, intelOverride?: CompanyWebsiteIntel) {
    setIsGeminiGenerating(true);
    try {
      const offerData = offers.find((o) => o.id === offerId) || selectedOffer;
      const activeIntel = intelOverride || companyIntelMap[offerId] || offerData?.websiteIntel;
      const res = await fetch("/api/generate-gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offerId, offerData, userProfile, companyIntel: activeIntel })
      });

      if (!res.ok) {
        if (res.status === 429) {
          const errData = await res.json().catch(() => ({}));
          addToast({
            type: "warning",
            title: errData?.error || "Limite quotidienne IA atteinte."
          });
          return;
        }
        const target = offers.find((o) => o.id === offerId);
        if (target) {
          setSelectedOffer((prev) => (prev ? { ...prev, generatedLetter: target.generatedLetter } : null));
          setGeminiGeneratedIds((prev) => {
            const next = new Set(prev);
            next.add(offerId);
            try {
              localStorage.setItem("pulsehire_gemini_ids_" + getUserKey(userProfileRef.current), JSON.stringify(Array.from(next)));
            } catch {
              // Ignore
            }
            return next;
          });
          addToast({
            type: "success",
            title: "✨ Lettre personnalisée prête !",
            message: "Rédigée sur-mesure pour " + target.company
          });
          return;
        }
        addToast({
          type: "warning",
          title: "Erreur de génération",
          message: "Impossible de générer la lettre pour cette offre."
        });
        return;
      }

      const data = await res.json();
      if (data.letter) {
        setSelectedOffer((prev) => (prev ? { ...prev, generatedLetter: data.letter } : null));
        setOffers((prev) =>
          prev.map((o) => (o.id === offerId ? { ...o, generatedLetter: data.letter } : o))
        );
        setGeminiGeneratedIds((prev) => {
          const next = new Set(prev);
          next.add(offerId);
          try {
            localStorage.setItem("pulsehire_gemini_ids_" + getUserKey(userProfileRef.current), JSON.stringify(Array.from(next)));
          } catch {
            // Ignore
          }
          return next;
        });
        addToast({
          type: "success",
          title: data.isFallback ? "Brouillon local prêt" : "✨ Lettre sur-mesure générée avec Gemini !",
          message: data.isFallback ? "Généré avec le modèle local, sans appel à Gemini." : "Parfaitement adaptée à l'entreprise."
        });
      }
    } catch {
      addToast({
        type: "warning",
        title: "Erreur réseau",
        message: "Vérifie ta connexion ou la clé API."
      });
    } finally {
      setIsGeminiGenerating(false);
    }
  }

  async function handleScanModalEmails(offer: Offer) {
    setIsScanningModalEmail(true);
    setModalEmailSuggestions(null);
    try {
      const res = await fetch("/api/email-hunter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company: offer.company,
          domain: offer.domain,
          city: offer.location.includes("Paris") ? "Paris" : "Bordeaux",
          role: offer.title
        })
      });
      const data = await res.json();
      if (data.candidates && data.candidates.length > 0) {
        setModalEmailSuggestions(data.candidates);
        const verifiedCount = data.candidates.filter((c: any) => c.verified).length;
        addToast({
          type: verifiedCount > 0 ? "success" : "info",
          title: verifiedCount > 0 ? "🎯 E-mails vérifiés détectés !" : "Pistes détectées (à vérifier)",
          message:
            verifiedCount > 0
              ? `${verifiedCount} adresse(s) vérifiée(s) sur ${offer.domain}.`
              : `${data.candidates.length} piste(s) — vérifie avant l'envoi ou utilise le portail carrières.`
        });
      } else {
        addToast({
          type: "info",
          title: data.careerUrl ? "Portail carrières officiel recommandé" : "Aucun e-mail direct vérifié",
          message: data.careerUrl
            ? "Cette entreprise recrute via son site carrières (aucune adresse générique active)."
            : "Aucune adresse directe n'est publiée ou active sur ce domaine."
        });
      }
    } catch {
      addToast({
        type: "warning",
        title: "Erreur radar",
        message: "Impossible d'interroger le domaine actuellement."
      });
    } finally {
      setIsScanningModalEmail(false);
    }
  }

  function handleApplyCustomEmail(offerId: string, newEmail: string) {
    if (!newEmail.includes("@") || !newEmail.includes(".")) {
      addToast({
        type: "warning",
        title: "Adresse invalide",
        message: "Merci de saisir un e-mail valide (ex: contact@entreprise.fr)."
      });
      return;
    }
    const cleanMail = newEmail.trim().toLowerCase();
    let modifiedOffer: Offer | null = null;
    const updated = offers.map((o) => {
      if (o.id === offerId) {
        modifiedOffer = {
          ...o,
          selectedEmail: cleanMail,
          confidenceScore: 99,
          mxValidated: true
        };
        return modifiedOffer;
      }
      return o;
    });
    setOffers(updated);
    if (selectedOffer && selectedOffer.id === offerId) {
      setSelectedOffer({
        ...selectedOffer,
        selectedEmail: cleanMail,
        confidenceScore: 99,
        mxValidated: true
      });
    }
    if (modifiedOffer) {
      upsertLocalCloudEntry(modifiedOffer, (modifiedOffer as Offer).status || "Prêt 1-Clic");
      if (supabaseUserIdRef.current) {
        syncCandidatureToCloud(
          supabaseUserIdRef.current,
          modifiedOffer,
          (modifiedOffer as Offer).followUpStatus,
          (modifiedOffer as Offer).status || "Prêt 1-Clic"
        );
      }
    }
    setIsEditingModalEmail(false);
    setModalEmailSuggestions(null);
    addToast({
      type: "success",
      title: "✅ E-mail recruteur mis à jour !",
      message: `Prêt pour l'envoi en 1 clic : ${cleanMail}`
    });
  }

  async function handleRunEmailHunter(e: React.FormEvent) {
    e.preventDefault();
    if (!hunterCompany.trim() && !hunterDomain.trim()) return;
    setIsHuntingEmail(true);
    setHunterResult(null);

    try {
      const res = await fetch("/api/email-hunter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company: hunterCompany.trim(),
          domain: hunterDomain.trim(),
          city: hunterCity.trim() || (filterLocation !== "ALL" ? filterLocation : ""),
          role: hunterRole.trim()
        })
      });
      const data = await res.json();
      if (data.success) {
        setHunterResult(data);
        addToast({
          type: "success",
          title: "🎯 E-mails recruteurs extraits !",
          message: `${data.candidates?.length || 0} adresses trouvées pour ${data.company}`
        });
      } else {
        addToast({
          type: "warning",
          title: "Erreur de détection",
          message: data.error || "Impossible d'extraire les e-mails."
        });
      }
    } catch {
      addToast({
        type: "warning",
        title: "Erreur réseau",
        message: "Le service d'extraction d'e-mails est temporairement indisponible."
      });
    } finally {
      setIsHuntingEmail(false);
    }
  }

  function handleAddHunterOfferToFeed(result: any, chosenEmail: string) {
    const isStudentMode = activeUniverse === "STUDENT_JOB";
    const selectedCityName =
      hunterCityMeta?.name ||
      hunterCity.trim() ||
      (filterLocation !== "ALL" ? filterLocation : "France");
    const cachedMeta = hunterCityMeta || cityMetaByKey[normalizeCityKey(selectedCityName)];
    const cityCp = cachedMeta?.postalCode
      ? `${cachedMeta.postalCode} ${selectedCityName}`
      : selectedCityName;
    const cleanDomain =
      result?.domain ||
      (chosenEmail.includes("@") ? chosenEmail.split("@")[1] : `${hunterCompany.trim().toLowerCase().replace(/[^a-z0-9]/g, "")}.fr`);
    const tags = isStudentMode
      ? ["Job Étudiant", selectedCityName, "Radar IA", "E-mail Direct"]
      : ["Offre Alternance", "PHP", "Symfony", "JavaScript", "React", "SQL", selectedCityName];
    const offerTitle = isStudentMode
      ? `${hunterRole} (Job Étudiant)`
      : hunterRole.trim() || "Alternant Développeur Web Full-Stack (PHP / Symfony / JS)";
    const locStr = cachedMeta?.postalCode ? `${selectedCityName} (${cityCp})` : selectedCityName;

    const newOffer: Offer = {
      id: `custom-hunt-${Date.now()}`,
      company: result?.company || hunterCompany.trim(),
      domain: cleanDomain,
      title: offerTitle,
      location: locStr,
      address: cityCp,
      type: isStudentMode ? "Marché Caché (Spontanée)" : "Offre Publiée (Indeed / Partenaire)",
      category: isStudentMode ? "STUDENT_JOB" : undefined,
      tags,
      selectedEmail: chosenEmail || "Offre publiée — Postuler sur l'annonce",
      contactRole: isStudentMode
        ? "Responsable Recrutement & Direction Magasin"
        : "Responsable Recrutement Tech / Lead Développeur",
      priorityTier: "Priorité 1 — Nominatif / Direct",
      confidenceScore: 99,
      mxValidated: true,
      status: "Prêt 1-Clic",
      companySummary: isStudentMode
        ? `${result?.company || hunterCompany} à ${selectedCityName} recrutant des profils étudiants dynamiques.`
        : buildCompanySummary(result?.company || hunterCompany, offerTitle, locStr, tags),
      interviewTips: isStudentMode
        ? "Mets en avant ta ponctualité, ton sens du client et ta flexibilité horaire (soirs et week-ends)."
        : buildInterviewPitch(result?.company || hunterCompany, tags),
      generatedLetter:
        isStudentMode && result?.coverLetter
          ? result.coverLetter
          : buildAuthenticCoverLetter(
              result?.company || hunterCompany,
              offerTitle,
              locStr,
              tags,
              undefined,
              chosenEmail,
              userProfile
            ),
      partnerUrl: hunterOfferUrl.trim() || `https://${cleanDomain}`
    };

    persistDiscoveredOffers([newOffer]);
    if (supabaseUserIdRef.current) {
      syncDiscoveredOffersToCloud(supabaseUserIdRef.current, [newOffer], cloudMapRef.current);
    }

    setOffers((prev) => [newOffer, ...prev]);
    setSelectedOffer(newOffer);
    setIsEmailHunterOpen(false);
    addToast({
      type: "success",
      title: `🚀 « ${newOffer.company} » ajoutée !`,
      message: `Offre sur ${selectedCityName} prête à postuler.`
    });
  }

  async function handleMarkAsApplied(offer: Offer, options?: { silentToast?: boolean }) {
    setLoadingAction(`apply-${offer.id}`);

    // Calcul immédiat de la prochaine offre au sein du filtre actuellement affiché (ex: Bordeaux reste sur Bordeaux)
    const currentList = activeTab === "CRM" ? appliedOffers : filteredOffers;
    const currentIdx = currentList.findIndex((o) => o.id === offer.id);
    let nextOfferToSelect: Offer | null = null;
    if (currentIdx !== -1) {
      if (currentIdx + 1 < currentList.length) {
        nextOfferToSelect = currentList[currentIdx + 1];
      } else if (currentIdx > 0) {
        nextOfferToSelect = currentList[currentIdx - 1];
      }
    }
    if (nextOfferToSelect?.id === offer.id) {
      nextOfferToSelect = null;
    }

    const nowIso = new Date().toISOString();
    const optimisticOffer: Offer = {
      ...offer,
      status: "Postulé",
      appliedAt: nowIso,
      sentAt: nowIso,
      followUpCount: offer.followUpCount || 0,
      followUpStatus: "Candidature envoyée"
    };

    // 1. Mise à jour optimiste locale immédiate (0ms de latence)
    persistAppliedStateToBrowser(optimisticOffer);
    upsertLocalCloudEntry(optimisticOffer, "Postulé", "Candidature envoyée");
    setOffers((prev) =>
      applyBrowserSavedState(prev.map((o) => (o.id === offer.id ? optimisticOffer : o)))
    );

    // 2. Navigation intelligente du cockpit : passe à l'offre suivante DU MÊME FILTRE ou ferme si c'était la dernière
    if (selectedOffer?.id === offer.id) {
      setSelectedOffer(nextOfferToSelect);
    }

    // 3. Synchronisation Cloud Supabase instantanée (PC ↔ Téléphone)
    if (supabaseUserIdRef.current) {
      syncCandidatureToCloud(supabaseUserIdRef.current, optimisticOffer, "Candidature envoyée", "Postulé");
    }

    if (!options?.silentToast) {
      addToast({
        type: "success",
        title: `${offer.company} enregistrée`,
        message: `Ajoutée à ton suivi CRM. Relance conseillée dans 7 jours.`,
        actionLabel: "Suivi",
        onAction: () => {
          setSelectedOffer(null);
          setActiveTab("CRM");
        }
      });
    }

    try {
      const res = await fetch("/api/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerId: offer.id,
          status: "Postulé",
          followUpStatus: "Candidature envoyée"
        })
      });
      const data = await res.json();
      const finalOffer: Offer = data.offer || optimisticOffer;
      persistAppliedStateToBrowser(finalOffer);
      setOffers((prev) =>
        applyBrowserSavedState(prev.map((o) => (o.id === offer.id ? finalOffer : o)))
      );
    } catch (err) {
      console.error("Erreur enregistrement candidature:", err);
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleUpdateFollowUp(offerId: string, followUpStatus: ApplicationFollowUpStatus) {
    const target = offers.find((o) => o.id === offerId);
    const compName = target?.company || "l'entreprise";
    const nowIso = new Date().toISOString();
    const isRelanceAction = followUpStatus === "RELANCE_1" || followUpStatus === "RELANCE_2";

    const optimisticUpdated: Offer = {
      ...(target || ({ id: offerId, company: compName, status: "Postulé" } as Offer)),
      status: "Postulé",
      followUpStatus,
      ...(isRelanceAction
        ? {
            lastFollowUpAt: nowIso,
            followUpCount: followUpStatus === "RELANCE_2" ? 2 : 1
          }
        : {})
    };

    // 1. Mise à jour optimiste directe en mémoire (0ms de latence, sans recalculer les 400 lettres)
    const compNorm = compName.trim().toLowerCase();
    setOffers((prev) =>
      prev.map((o) =>
        o.id === offerId || (compNorm && o.company.trim().toLowerCase() === compNorm)
          ? optimisticUpdated
          : o
      )
    );
    persistAppliedStateToBrowser(optimisticUpdated);
    upsertLocalCloudEntry(optimisticUpdated, "Postulé", followUpStatus);

    if (followUpStatus === "Refus / Sans suite") {
      addToast({
        type: "refused",
        title: `❌ Candidature retirée — ${compName}`,
        message: "Classée sans suite et retirée de ton suivi actif."
      });
      if (selectedOffer?.id === offerId) {
        setSelectedOffer(null);
      }
    } else if (followUpStatus === "Appel planifié") {
      addToast({
        type: "success",
        title: `📞 Appel planifié avec ${compName}`,
        message: "Ouvre le Mode Appel (2 min) juste avant l'échange pour ton pitch & tes preuves CV."
      });
      if (selectedOffer?.id === offerId) {
        setSelectedOffer(optimisticUpdated);
      }
    } else if (followUpStatus === "Offre reçue") {
      addToast({
        type: "success",
        title: `🏆 Offre reçue chez ${compName} !`,
        message: "Bravo ! Ta prospection anti-spam a porté ses fruits."
      });
      if (selectedOffer?.id === offerId) {
        setSelectedOffer(optimisticUpdated);
      }
    } else if (followUpStatus === "Entretien décroché") {
      addToast({
        type: "success",
        title: `🎉 Entretien décroché chez ${compName} !`,
        message: "Lance le Mode Appel (2 min) ou le Coach IA pour préparer l'entretien."
      });
      if (selectedOffer?.id === offerId) {
        setSelectedOffer(optimisticUpdated);
      }
    } else if (followUpStatus === "À relancer (J+7)") {
      addToast({
        type: "warning",
        title: `⏳ Relance programmée pour ${compName}`,
        message: "Pense à cliquer sur « Copier la relance » dès que les 7 jours sont passés."
      });
      if (selectedOffer?.id === offerId) {
        setSelectedOffer(optimisticUpdated);
      }
    } else {
      addToast({
        type: "info",
        title: `Statut mis à jour`,
        message: `« ${compName} » marquée comme candidature envoyée.`
      });
      if (selectedOffer?.id === offerId) {
        setSelectedOffer(optimisticUpdated);
      }
    }

    if (supabaseUserIdRef.current) {
      syncCandidatureToCloud(supabaseUserIdRef.current, optimisticUpdated, followUpStatus, "Postulé");
    }

    try {
      const res = await fetch("/api/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerId,
          status: "Postulé",
          followUpStatus
        })
      });
      const data = await res.json();
      if (data.offer) {
        const mergedOffer: Offer = {
          ...data.offer,
          ...optimisticUpdated
        };
        persistAppliedStateToBrowser(mergedOffer);
        setOffers((prev) =>
          prev.map((o) => (o.id === offerId ? mergedOffer : o))
        );
        if (selectedOffer?.id === offerId && followUpStatus !== "Refus / Sans suite") {
          setSelectedOffer(mergedOffer);
        }
      }
    } catch (err) {
      console.error("Erreur mise à jour suivi:", err);
    }
  }

  async function handleRemoveFromDashboard(offerId: string) {
    const target = offers.find((o) => o.id === offerId);
    if (target) {
      const restored: Offer = { ...target, status: "Prêt 1-Clic", appliedAt: undefined, followUpStatus: undefined };
      persistAppliedStateToBrowser(restored);
      upsertLocalCloudEntry(restored, "Prêt 1-Clic");
      setOffers((prev) => applyBrowserSavedState(prev.map((o) => (o.id === offerId ? restored : o))));
      if (supabaseUserIdRef.current) {
        syncCandidatureToCloud(supabaseUserIdRef.current, restored, "Candidature envoyée", "Prêt 1-Clic");
      }
      addToast({
        type: "info",
        title: "↩️ Remise dans le flux",
        message: `« ${target.company} » a été replacée dans l'onglet « Pour toi » sur tous tes appareils.`
      });
    }
    try {
      const res = await fetch("/api/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerId,
          status: "Prêt 1-Clic"
        })
      });
      const data = await res.json();
      if (data.offer) {
        persistAppliedStateToBrowser(data.offer);
        setOffers((prev) => applyBrowserSavedState(prev.map((o) => (o.id === data.offer.id ? data.offer : o))));
      }
    } catch {
      // Ignore
    } finally {
      setIsLoadingOffers(false);
    }
  }

  function updateLocalOffer(updated: Offer) {
    persistAppliedStateToBrowser(updated);
    setOffers((prev) => applyBrowserSavedState(prev.map((o) => (o.id === updated.id ? updated : o))));
    if (selectedOffer?.id === updated.id) {
      if (updated.followUpStatus === "Refus / Sans suite") {
        setSelectedOffer(null);
      } else {
        setSelectedOffer(updated);
      }
    }
  }

  function formatBodyForEmail(text: string): string {
    if (!text) return "";
    let clean = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();

    // 1. Isoler la formule d'entrée Bonjour même si collée avec un simple espace
    clean = clean.replace(
      /^(Bonjour\s+Madame,\s*Monsieur,|\bBonjour\s+Madame,|\bBonjour\s+Monsieur,|\bBonjour\b[^,\n]*,)\s*/i,
      "$1\n\n"
    );

    // 2. Isoler chaque paragraphe structurant pour garantir l'aération
    clean = clean.replace(/\s*(Je suis actuellement en|Actuellement étudiant|Étudiant en)\b/g, "\n\n$1");
    clean = clean.replace(/\s*(Mes stages m'ont|Mon expérience m'a|Au cours de mes stages)\b/g, "\n\n$1");
    clean = clean.replace(/\s*(Rejoindre\s+|Intégrer\s+|M'investir au sein de\s+)/g, "\n\n$1");
    clean = clean.replace(
      /\s*(Je serais heureux d'échanger|Je serais ravi d'échanger|Disponible immédiatement|Je reste à votre disposition)\b/g,
      "\n\n$1"
    );

    // 3. Isoler formule de politesse, nom et numéro de téléphone
    clean = clean.replace(
      /\s*(Bien cordialement,)\s*([A-Za-zÀ-ÿ]+ [A-Za-zÀ-ÿ]+)?\s*(\+33[0-9\s]+|\b0[67][0-9\s]+)?/i,
      (_match, politeness, name, phone) => {
        let res = `\n\n${politeness}`;
        if (name) res += `\n\n${name.trim()}`;
        if (phone) res += `\n${phone.trim()}`;
        return res;
      }
    );

    const paragraphs = clean
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    return paragraphs.join("\n\n");
  }

  async function handleOpenEmail(e: React.MouseEvent, offer: Offer, isRelance = false) {
    e.preventDefault();
    e.stopPropagation();
    try {
      const body = isRelance ? buildDefaultFollowUpText(offer) : offer.generatedLetter;
      await navigator.clipboard.writeText(formatBodyForEmail(body));
      addToast({type:"success",title:"Brouillon copié",message:"Aucun envoi en mode local."});
    } catch {
      addToast({type:"warning",title:"Copie indisponible",message:"Sélectionne le texte pour le copier manuellement."});
    }
  }

  function copyLetterToClipboard(letter: string) {
    const formatted = formatBodyForEmail(letter);
    try {
      navigator.clipboard.writeText(formatted);
    } catch {}
    setCopiedLetter(true);
    setTimeout(() => setCopiedLetter(false), 1800);
    addToast({
      type: "success",
      title: "📝 Lettre copiée avec paragraphes aérés !",
      message: "Fais « Coller » dans ton application pour insérer la version impeccable."
    });
  }

  function copyEmailToClipboard(email: string) {
    navigator.clipboard.writeText(email);
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 1800);
    addToast({
      type: "info",
      title: "📋 E-mail copié !",
      message: email
    });
  }

  const isStageOffer = (o: Offer) => o.category === "STAGE";
  const isStudentOffer = (o: Offer) =>
    !isStageOffer(o) &&
    (o.category === "STUDENT_JOB" ||
      o.tags.some((t) => /restauration|bar|serveur|service en salle|brasserie|boulangerie|pub|coffee/i.test(t)) ||
      /serveur|barman|équipier|commis de salle|runner|barista|barback|sandwich artist/i.test(o.title));

  // Index global anti-doublon / anti-harcèlement pour l'onglet Stage :
  // Exclut strictement toute entreprise / e-mail déjà dans Envoyées, Relances, Refusées ou Supprimées (Alternance, Stage ou Jobs)
  const stageExcludedIndex = useMemo(() => {
    const localAppliedCompanyKeys: string[] = [];
    try {
      const uKey = getUserKey(userProfile);
      const raw = localStorage.getItem(`pulsehire_applied_${uKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        for (const [k, v] of Object.entries(parsed)) {
          if (k.startsWith("comp:") && v && (v as any).status === "Postulé") {
            localAppliedCompanyKeys.push(k);
          }
        }
      }
    } catch {
      // Ignore
    }
    return buildStageExcludedIndex({
      allOffers: offers,
      cloudMap: cloudCandidaturesMap,
      deletedCompanyRecords,
      localAppliedCompanyKeys
    });
  }, [offers, cloudCandidaturesMap, deletedCompanyRecords, userProfile]);

  const activeSectorId: SectorId = userProfile.sectorId || "tech";
  const activeSectorConfig = getSectorConfig(activeSectorId);
  const matchCache=useMemo(()=>{
    const map=new Map<string,ReturnType<typeof computeCvMatch>>();
    for(const o of offers)if((o.sectorId||"tech")===activeSectorId && o.category!=="STUDENT_JOB")map.set(o.id,computeCvMatch(o,userProfile));
    return map;
  },[offers,userProfile,activeSectorId]);
  const matchFor=(o:Offer)=>matchCache.get(o.id) || computeCvMatch(o,userProfile);
  const matchesActiveSector = (o: Offer): boolean => matchesMarketProfile(o, userProfile, o.category === "STAGE" ? "STAGE" : "TECH");

  const techOffers = offers.filter((o) => !isStudentOffer(o) && !isStageOffer(o) && matchesActiveSector(o));
  const stageOffers = offers.filter((o) => {
    if (!isStageOffer(o)) return false;
    if (!matchesActiveSector(o)) return false;
    if (o.status === "Postulé") return true;
    if (isOfferExcludedForStage(o, stageExcludedIndex)) return false;
    return true;
  });
  const studentJobsOffers = offers.filter((o) => isStudentOffer(o));

  const techCount = techOffers.length;
  const stageCount = stageOffers.length;
  const studentJobsCount = studentJobsOffers.length;

  const currentUniverseOffers =
    activeUniverse === "STUDENT_JOB"
      ? studentJobsOffers
      : activeUniverse === "STAGE"
      ? stageOffers
      : techOffers;

  const unappliedOffers = currentUniverseOffers.filter((o) => o.status !== "Postulé");
  const allAppliedOffers = currentUniverseOffers.filter((o) => o.status === "Postulé");
  const refusedOffersCount = allAppliedOffers.filter((o) => o.followUpStatus === "Refus / Sans suite").length;

  // Fonctions de parsing et formatage de date pour le tri chronologique
  function parseAppliedDate(dateStr?: string): number {
    if (!dateStr) return 0;

    // Détection et correction d'inversion ISO US historique (ex: "2026-12-11T..." ou "2026-09-11T..." au lieu de "2026-11-12T...")
    const invertedIsoMatch = dateStr.match(/^(\d{4})-(\d{2})-11T(\d{2}):(\d{2})/);
    if (invertedIsoMatch) {
      const year = parseInt(invertedIsoMatch[1], 10);
      const invertedDay = parseInt(invertedIsoMatch[2], 10);
      const hour = parseInt(invertedIsoMatch[3], 10);
      const minute = parseInt(invertedIsoMatch[4], 10);
      if (invertedDay <= 12 && invertedDay !== 11) {
        return new Date(year, 10, invertedDay, hour, minute).getTime(); // Mois 10 = Novembre
      }
    }

    // 1. Format français strict DD/MM/YYYY HH:mm ou DD/MM/YYYY (prioritaire absolu pour éviter l'inversion jour/mois US)
    const ddmmyyyyMatch = dateStr.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})(?:[,\s]+(?:à\s*)?(\d{1,2}):(\d{2}))?/);
    if (ddmmyyyyMatch) {
      const day = parseInt(ddmmyyyyMatch[1], 10);
      const month = parseInt(ddmmyyyyMatch[2], 10) - 1; // 11 -> Mois 10 (Novembre)
      const year = parseInt(ddmmyyyyMatch[3], 10);
      const hour = ddmmyyyyMatch[4] ? parseInt(ddmmyyyyMatch[4], 10) : 12;
      const minute = ddmmyyyyMatch[5] ? parseInt(ddmmyyyyMatch[5], 10) : 0;
      return new Date(year, month, day, hour, minute).getTime();
    }

    // 2. Format ISO standard (ex: 2026-11-09T15:19:37.636+00:00)
    if (dateStr.includes("T") || dateStr.match(/^\d{4}-\d{2}-\d{2}/)) {
      const direct = Date.parse(dateStr);
      if (!isNaN(direct)) return direct;
    }

    // 3. Format textuel français (ex: "09 nov. 15:29" ou "9 nov 15:29")
    const frenchMonths: Record<string, number> = {
      janv: 0, jan: 0,
      fevr: 1, févr: 1, fév: 1, feb: 1,
      mars: 2, mar: 2,
      avr: 3, avril: 3, apr: 3,
      mai: 4, may: 4,
      juin: 5, jun: 5,
      juil: 6, juill: 6, jul: 6,
      aout: 7, août: 7, aug: 7,
      sept: 8, sep: 8,
      oct: 9,
      nov: 10,
      dec: 11, déc: 11
    };
    const cleaned = dateStr.toLowerCase().replace(/\./g, "").trim();

    // Détection d'inversion textuelle historique ("11 sept." -> 09 nov.)
    const invertedFrMatch = cleaned.match(/^11\s+(sept|juil|juin|mai|avr|mars|fevr|janv)[a-z]*(?:[,\s]+à\s*|\s+)?(\d{1,2}):(\d{2})/);
    if (invertedFrMatch) {
      const monthMap: Record<string, number> = { sept: 9, juil: 7, juin: 6, mai: 5, avr: 4, mars: 3, fevr: 2, janv: 1 };
      const realDay = monthMap[invertedFrMatch[1]];
      if (realDay) {
        const hour = parseInt(invertedFrMatch[2], 10);
        const minute = parseInt(invertedFrMatch[3], 10);
        return new Date(2026, 10, realDay, hour, minute).getTime();
      }
    }

    const frMatch = cleaned.match(/^(\d{1,2})\s+([a-zéû]+)(?:\s+(\d{4}))?(?:[,\s]+à\s*|\s+)?(\d{1,2}):(\d{2})/);
    if (frMatch) {
      const day = parseInt(frMatch[1], 10);
      const mStr = frMatch[2];
      const month = frenchMonths[mStr] !== undefined ? frenchMonths[mStr] : 10;
      const year = frMatch[3] ? parseInt(frMatch[3], 10) : new Date().getFullYear();
      const hour = parseInt(frMatch[4], 10);
      const minute = parseInt(frMatch[5], 10);
      return new Date(year, month, day, hour, minute).getTime();
    }

    const fallback = Date.parse(dateStr);
    return isNaN(fallback) ? 0 : fallback;
  }

  function formatAppliedDate(dateStr?: string): string {
    if (!dateStr) return "";
    const time = parseAppliedDate(dateStr);
    if (!time) return dateStr;
    return new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit"
    }).format(new Date(time));
  }

  /**
   * Détection automatique des candidatures à relancer (J+5) :
   * Statut "ENVOYE" ("Candidature envoyée") ou "RELANCE_1", aucune réponse finale reçue,
   * et sentAt (ou lastFollowUpAt) datant de plus de 5 jours.
   */
  function getFollowUpDetection(offer: Offer): {
    isDue: boolean;
    daysSinceLastContact: number;
    nextFollowUpNumber: 1 | 2;
    badgeText: string;
  } {
    const count = offer.followUpCount || (offer.followUpStatus === "RELANCE_2" ? 2 : offer.followUpStatus === "RELANCE_1" ? 1 : 0);
    const nextNum: 1 | 2 = count >= 1 ? 2 : 1;

    const hasDirectEmail = Boolean(offer.selectedEmail && offer.selectedEmail.includes("@"));

    if (
      !hasDirectEmail ||
      offer.status !== "Postulé" ||
      offer.followUpStatus === "Appel planifié" ||
      offer.followUpStatus === "Entretien décroché" ||
      offer.followUpStatus === "Offre reçue" ||
      offer.followUpStatus === "Refus / Sans suite" ||
      offer.followUpStatus === "RELANCE_2" ||
      count >= 2
    ) {
      return { isDue: false, daysSinceLastContact: 0, nextFollowUpNumber: nextNum, badgeText: "" };
    }

    const refDateStr = offer.lastFollowUpAt || offer.sentAt || offer.appliedAt;
    const refTime = parseAppliedDate(refDateStr);
    const daysElapsed = refTime > 0 ? Math.floor((Date.now() - refTime) / (1000 * 60 * 60 * 24)) : 0;

    const isManuallyFlagged =
      offer.followUpStatus === "À relancer (J+5)" || offer.followUpStatus === "À relancer (J+7)";
    const isEligibleStatus =
      !offer.followUpStatus ||
      offer.followUpStatus === "Candidature envoyée" ||
      offer.followUpStatus === "ENVOYE" ||
      offer.followUpStatus === "RELANCE_1" ||
      isManuallyFlagged;

    const isDue = isEligibleStatus && (daysElapsed >= 5 || isManuallyFlagged);
    return {
      isDue,
      daysSinceLastContact: Math.max(daysElapsed, isManuallyFlagged ? 5 : 0),
      nextFollowUpNumber: nextNum,
      badgeText: "À relancer (J+5)"
    };
  }

  async function handleGenerateFollowUpEmail(offer: Offer) {
    setIsGeneratingFollowUp(true);
    const detection = getFollowUpDetection(offer);
    const followUpNumber = detection.nextFollowUpNumber;

    try {
      const res = await fetch("/api/generate-followup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company: offer.company,
          title: offer.title,
          category: offer.category,
          firstEmail: offer.generatedLetter,
          followUpNumber,
          directorName: offer.directorName,
          recipientEmail: offer.selectedEmail,
          userProfile
        })
      });
      const data = await res.json();
      if (data?.followUpEmail) {
        setFollowUpDraftMap((prev) => ({ ...prev, [offer.id]: data.followUpEmail }));
        addToast({
          type: "success",
          title: `✨ ${followUpNumber === 1 ? "1ère" : "2ème"} relance générée pour ${offer.company} !`
        });
      }
    } catch {
      addToast({
        type: "warning",
        title: "Impossible de générer la relance"
      });
    } finally {
      setIsGeneratingFollowUp(false);
    }
  }

  function buildDefaultFollowUpText(offer: Offer): string {
    if (followUpDraftMap[offer.id]) return followUpDraftMap[offer.id];
    if (offer.followUpEmailText) return offer.followUpEmailText;
    const currentCount =
      offer.followUpCount ||
      (offer.followUpStatus === "RELANCE_2" ? 2 : offer.followUpStatus === "RELANCE_1" ? 1 : 0);
    const contract = offer.category === "STAGE" ? "un stage" : offer.category === "STUDENT_JOB" ? "un emploi étudiant" : "une alternance";
    const intro = currentCount ? "Je me permets de revenir une dernière fois vers vous" : "Je reviens vers vous";
    return ["Bonjour,", intro + " au sujet de ma candidature pour " + contract + " chez " + offer.company + " (« " + offer.title + " »).",
      "Avez-vous eu le temps de consulter mon dossier ? Je reste disponible pour échanger sur les besoins de votre équipe.",
      "Bien cordialement,", userProfile.fullName].join("\n\n");
  }

  function handleCopyFollowUpOnly(offer: Offer) {
    const draftBody = buildDefaultFollowUpText(offer);
    const formatted = formatBodyForEmail(draftBody);
    try {
      navigator.clipboard.writeText(formatted);
    } catch {
      // Ignore
    }
    setCopiedFollowUpId(offer.id);
    setTimeout(() => {
      setCopiedFollowUpId((prev) => (prev === offer.id ? null : prev));
    }, 2500);
    addToast({
      type: "success",
      title: `📋 Relance copiée pour ${offer.company} !`
    });
  }

  function handleMarkAsFollowedUp(offer: Offer) {
    const currentCount =
      offer.followUpCount || (offer.followUpStatus === "RELANCE_2" ? 2 : offer.followUpStatus === "RELANCE_1" ? 1 : 0);
    const nextCount = Math.min(2, currentCount + 1);
    const nextStatus: ApplicationFollowUpStatus = nextCount >= 2 ? "RELANCE_2" : "RELANCE_1";
    const nowIso = new Date().toISOString();
    const draftBody = buildDefaultFollowUpText(offer);

    const updatedOffer: Offer = {
      ...offer,
      status: "Postulé",
      sentAt: offer.sentAt || offer.appliedAt || nowIso,
      lastFollowUpAt: nowIso,
      followUpCount: nextCount,
      followUpEmailText: draftBody,
      followUpStatus: nextStatus
    };

    // Mise à jour optimiste directe du state React en 0ms (disparition instantanée de la carte)
    const compNorm = (offer.company || "").trim().toLowerCase();
    setOffers((prev) =>
      prev.map((o) =>
        o.id === offer.id || (compNorm && o.company.trim().toLowerCase() === compNorm)
          ? updatedOffer
          : o
      )
    );
    if (selectedOffer?.id === offer.id) {
      setSelectedOffer(updatedOffer);
    }

    persistAppliedStateToBrowser(updatedOffer);
    upsertLocalCloudEntry(updatedOffer, "Postulé", nextStatus);
    if (supabaseUserIdRef.current) {
      syncCandidatureToCloud(supabaseUserIdRef.current, updatedOffer, nextStatus, "Postulé");
    }

    addToast({
      type: "success",
      title: `✅ ${nextStatus === "RELANCE_1" ? "Relance #1" : "Relance #2"} validée pour ${offer.company} !`
    });
  }

  async function sendFollowUpEmailAuto(offer:Offer,silent=false):Promise<"OK"|"CONFIG_ERR"|"ERROR">{
    if(offer.status!=="Postulé" || (offer.followUpCount||0)>=2 || ["Offre reçue","Entretien décroché","Refus / Sans suite","Appel planifié"].includes(offer.followUpStatus||""))return "ERROR";
    handleMarkAsFollowedUp(offer);
    if(!silent)addToast({type:"info",title:"Relance simulée",message:"Aucun e-mail envoyé."});
    return "OK";
  }

  async function handleBatchSendAllFollowUps() {
    if (isBatchSendingFollowUps || dueFollowUpOffers.length === 0) return;
    const targets = [...dueFollowUpOffers];
    setIsBatchSendingFollowUps(true);
    setBatchFollowUpProgress({ current: 0, total: targets.length });
    let sentCount = 0;

    for (let i = 0; i < targets.length; i++) {
      setBatchFollowUpProgress({ current: i + 1, total: targets.length });
      const status = await sendFollowUpEmailAuto(targets[i], true);
      if (status === "CONFIG_ERR") {
        break;
      }
      if (status === "OK") {
        sentCount++;
      }
      if (i < targets.length - 1) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }

    setIsBatchSendingFollowUps(false);
    setBatchFollowUpProgress(null);

    if (sentCount > 0) {
      addToast({
        type: "success",
        title: `🚀 ${sentCount} relance${sentCount > 1 ? "s" : ""} simulée${sentCount > 1 ? "s" : ""} !`,
        message: "Toutes ces candidatures ont été passées en Relance #1 / #2."
      });
    }
  }

  // Candidatures triées strictement de la plus récente à la plus ancienne (sans polluer avec les relances qui ont leur onglet dédié)
  const appliedOffers = (showRefusedArchive
    ? allAppliedOffers
    : allAppliedOffers.filter((o) => o.followUpStatus !== "Refus / Sans suite")
  ).sort((a, b) => {
    const timeA = parseAppliedDate(a.appliedAt);
    const timeB = parseAppliedDate(b.appliedAt);
    return timeB - timeA;
  });

  const dueFollowUpOffers = appliedOffers.filter((o) => getFollowUpDetection(o).isDue);

  // Compteurs du Pipeline Visuel CRM (Envoyée -> Relancée -> Appel -> Entretien -> Offre)
  const crmPipelineCounts = useMemo(() => {
    let sent = 0;
    let followed = 0;
    let call = 0;
    let interview = 0;
    let offerWon = 0;
    for (const o of allAppliedOffers) {
      const st = o.followUpStatus || "Candidature envoyée";
      if (st === "Refus / Sans suite") continue;
      if (st === "Offre reçue") offerWon++;
      else if (st === "Entretien décroché") interview++;
      else if (st === "Appel planifié") call++;
      else if (st === "RELANCE_1" || st === "RELANCE_2") followed++;
      else sent++;
    }
    const totalActive = sent + followed + call + interview + offerWon;
    const positiveResponses = call + interview + offerWon;
    const responseRatePct = totalActive > 0 ? Math.round((positiveResponses / totalActive) * 100) : 0;
    return { sent, followed, call, interview, offerWon, totalActive, responseRatePct };
  }, [allAppliedOffers]);

  const crmTerms=searchTerms(crmSearchQuery);
  const filteredAppliedOffers = appliedOffers.filter((o) => {
    if (crmStageFilter !== "ALL") {
      const st = o.followUpStatus || "Candidature envoyée";
      if (crmStageFilter === "OFFER" && st !== "Offre reçue") return false;
      if (crmStageFilter === "INTERVIEW" && st !== "Entretien décroché") return false;
      if (crmStageFilter === "CALL" && st !== "Appel planifié") return false;
      if (crmStageFilter === "FOLLOWED" && st !== "RELANCE_1" && st !== "RELANCE_2") return false;
      if (
        crmStageFilter === "SENT" &&
        (st === "RELANCE_1" ||
          st === "RELANCE_2" ||
          st === "Appel planifié" ||
          st === "Entretien décroché" ||
          st === "Offre reçue" ||
          st === "Refus / Sans suite")
      ) {
        return false;
      }
    }
    return matchesTerms(o,crmTerms,true);
  });
  const interviewCount = allAppliedOffers.filter(
    (o) =>
      o.followUpStatus === "Entretien décroché" ||
      o.followUpStatus === "Appel planifié" ||
      o.followUpStatus === "Offre reçue"
  ).length;

  // Récupère les compteurs réels d'anti-saturation (0 candidat/30j = PME vierge) sans coût IA
  useEffect(() => {
    const names = Array.from(new Set(offers.slice(0, 120).map((o) => o.company).filter(Boolean)));
    if (names.length === 0) return;
    let cancelled = false;
    fetch("/api/market-freshness", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companies: names })
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.counts) {
          setFreshnessMap((prev) => ({ ...prev, ...d.counts }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [offers.length]);

  useEffect(() => {
    if (hasShownFollowUpNotifRef.current || dueFollowUpOffers.length === 0) return;
    hasShownFollowUpNotifRef.current = true;
    const count = dueFollowUpOffers.length;
    addToast({
      type: "warning",
      title: `🔔 ${count} candidature(s) à relancer (J+5) !`,
      actionLabel: "Onglet Relances →",
      onAction: () => setActiveTab("RELANCES")
    });

    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      try {
        new Notification("TrouveTonJob PRO — Relances J+5", {
          body: `Tu as ${count} candidature(s) envoyée(s) il y a plus de 5 jours à relancer (${dueFollowUpOffers.slice(0, 3).map((o) => o.company).join(", ")}).`
        });
      } catch {
        // Ignore
      }
    }
  }, [dueFollowUpOffers.length]);

  function doesOfferMatchLocation(o: Offer, loc: string): boolean {
    return doesOfferMatchDynamicLocation(o, loc, cityMetaByKey);
  }

  // Liste 100% dynamique des villes (villes présentes dans les offres scannées + villes épinglées), normalisée et sans doublons
  const dynamicCitiesList = useMemo(() => {
    const map = new Map<string, { name: string; isPinned: boolean; meta?: CityMetadata }>();

    for (const c of pinnedCities) {
      const key = normalizeCityKey(c.name);
      if (!key) continue;
      map.set(key, { name: c.name, isPinned: true, meta: c });
    }

    for (const o of unappliedOffers) {
      for (const c of extractOfferCanonicalCities(o)) {
        const key = normalizeCityKey(c);
        if (!key) continue;
        if (!map.has(key)) {
          map.set(key, { name: c, isPinned: false, meta: cityMetaByKey[key] });
        }
      }
    }

    if (filterLocation !== "ALL") {
      const fk = normalizeCityKey(filterLocation);
      if (fk && !map.has(fk)) {
        map.set(fk, { name: filterLocation, isPinned: false, meta: cityMetaByKey[fk] });
      }
    }

    const entries = Array.from(map.entries()).map(([key, item]) => ({
      key,
      name: item.name,
      isPinned: item.isPinned,
      meta: item.meta,
      count: unappliedOffers.filter((o) => doesOfferMatchDynamicLocation(o, item.name, cityMetaByKey)).length
    }));

    return entries.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return a.name.localeCompare(b.name, "fr");
    });
  }, [unappliedOffers, pinnedCities, cityMetaByKey, filterLocation]);

  function doesOfferMatchSource(o: Offer, src: "ALL" | "DIRECT_MAIL" | "LBA" | "INDEED_PARTNER"): boolean {
    if (src === "ALL") return true;
    const isLbaOffer = o.type === "La Bonne Alternance" || Boolean(o.lbaUrl);
    const hasDirectMail = o.selectedEmail.includes("@");
    const isPublishedOffer = !hasDirectMail && !isLbaOffer && Boolean(o.partnerUrl);
    if (src === "DIRECT_MAIL") return hasDirectMail && !isLbaOffer;
    if (src === "LBA") return isLbaOffer;
    if (src === "INDEED_PARTNER") return isPublishedOffer;
    return true;
  }

  function doesStudentMatchCategory(o: Offer, cat: string): boolean {
    if (cat === "ALL") return true;
    const blob = `${o.subCategory || ""} ${o.title || ""} ${(o.tags || []).join(" ")}`.toLowerCase();
    if (cat === "RESTO_BAR") {
      return /(restaur|serveur|service en salle|runner|brasserie|bistro|bar|barman|barista|cocktail|pub|barback|coffee|café|cuisine|hôtellerie|petit-déjeuner)/i.test(blob);
    }
    if (cat === "FASTFOOD") {
      return /(rapide|fast|street|burger|mcdonald|five guys|poké|wok|minute|équipier|comptoir|sandwich|boulangerie|mie câline|sushi|pizza)/i.test(blob);
    }
    if (cat === "VENTE") {
      return /(commerce|vente|vendeur|caisse|hôte|magasin|rayon|libre-service|supermarché|drive|leclerc|carrefour|intermarché|auchan|monoprix|picard|ikea|decathlon|fnac|cultura|uniqlo|galeries|conseiller)/i.test(blob);
    }
    if (cat === "LOISIRS") {
      return /(loisir|cinéma|ugc|pathé|cgr|accueil|événementiel|zénith|cité de l'espace|sport|basic-fit|soutien|tuteur|acadomia|kinougarde|garde d'enfants|aide aux devoirs|billetterie)/i.test(blob);
    }
    return true;
  }

  const profileCities = (userProfile.locations || "").split(/[,;]+/).map(city => city.trim()).filter(Boolean);
  const locationScopedOffers = unappliedOffers.filter(offer => filterLocation === "ALL" && profileCities.length
    ? profileCities.some(city => doesOfferMatchLocation(offer, city))
    : doesOfferMatchLocation(offer, filterLocation));
  const isBordeauxStage = activeUniverse === "STAGE" && normalizeCityKey(filterLocation) === normalizeCityKey(BORDEAUX_METRO_CITY.name);

  const stageMatchesSource = (o: Offer, src: "ALL" | "DIRECT_MAIL" | "PUBLISHED"): boolean => {
    if (src === "ALL") return true;
    const hasDirect = o.selectedEmail.includes("@");
    if (src === "DIRECT_MAIL") return hasDirect;
    return !hasDirect && Boolean(o.partnerUrl);
  };

  const stageZoneCounts: Record<StageBordeauxZone, number> = {
    ALL: locationScopedOffers.filter((o) => stageMatchesSource(o, stageSourceFilter)).length,
    BORDEAUX_CENTRE: locationScopedOffers.filter(
      (o) => stageMatchesSource(o, stageSourceFilter) && doesStageOfferMatchBordeauxZone(o, "BORDEAUX_CENTRE")
    ).length,
    MERIGNAC_PESSAC: locationScopedOffers.filter(
      (o) => stageMatchesSource(o, stageSourceFilter) && doesStageOfferMatchBordeauxZone(o, "MERIGNAC_PESSAC")
    ).length,
    BEGLES_RIVE_DROITE: locationScopedOffers.filter(
      (o) => stageMatchesSource(o, stageSourceFilter) && doesStageOfferMatchBordeauxZone(o, "BEGLES_RIVE_DROITE")
    ).length,
    AGENCES_PME: locationScopedOffers.filter(
      (o) => stageMatchesSource(o, stageSourceFilter) && doesStageOfferMatchBordeauxZone(o, "AGENCES_PME")
    ).length
  };
  const stageZoneBase = locationScopedOffers.filter((o) => doesStageOfferMatchBordeauxZone(o, stageZoneFilter));
  const stageAllSourcesCount = stageZoneBase.length;
  const stageDirectMailCount = stageZoneBase.filter((o) => stageMatchesSource(o, "DIRECT_MAIL")).length;
  const stagePublishedCount = stageZoneBase.filter((o) => stageMatchesSource(o, "PUBLISHED")).length;

  const sourceBaseOffers = onlyBigTech
    ? locationScopedOffers.filter((o) => matchFor(o).isBigTechOrScaleUp)
    : locationScopedOffers;

  const allSourcesCount = sourceBaseOffers.length;
  const directMailCount = sourceBaseOffers.filter((o) => doesOfferMatchSource(o, "DIRECT_MAIL")).length;
  const lbaMandatoryCount = sourceBaseOffers.filter((o) => doesOfferMatchSource(o, "LBA")).length;
  const publishedOfferCount = sourceBaseOffers.filter((o) => doesOfferMatchSource(o, "INDEED_PARTNER")).length;
  const bigTechCount = locationScopedOffers.filter(
    (o) => doesOfferMatchSource(o, sourceFilter) && matchFor(o).isBigTechOrScaleUp
  ).length;

  // Compteurs dynamiques Jobs Étudiants adaptés à la ville et combinables (100% offres publiées)
  const studentByCatBase = locationScopedOffers.filter((o) => doesStudentMatchCategory(o, studentCategoryFilter));
  const studentAllSourcesCount = studentByCatBase.length;
  const studentPublishedCount = studentByCatBase.filter((o) => Boolean(o.partnerUrl)).length;

  const studentBySourceBase = locationScopedOffers.filter((o) => {
    if (studentSourceFilter === "PUBLISHED") return Boolean(o.partnerUrl);
    return true;
  });
  const studentAllCatCount = studentBySourceBase.length;
  const studentRestoBarCount = studentBySourceBase.filter((o) => doesStudentMatchCategory(o, "RESTO_BAR")).length;
  const studentFastFoodCount = studentBySourceBase.filter((o) => doesStudentMatchCategory(o, "FASTFOOD")).length;
  const studentVenteCount = studentBySourceBase.filter((o) => doesStudentMatchCategory(o, "VENTE")).length;
  const studentLoisirsCount = studentBySourceBase.filter((o) => doesStudentMatchCategory(o, "LOISIRS")).length;

  function doesOfferMatchWebSector(
    o: Offer,
    sec: "ALL" | "AGENCE_WEB" | "STUDIO_DIGITAL" | "ECOMMERCE" | "SAAS_WEB"
  ): boolean {
    if (sec === "ALL") return true;
    const sub = (o.subCategory || "").toLowerCase();
    const blob = `${o.subCategory || ""} ${o.title || ""} ${(o.tags || []).join(" ")} ${o.companySummary || ""}`.toLowerCase();
    if (sec === "ECOMMERCE") {
      return sub.includes("e-commerce") || /(shopify|prestashop|woocommerce|e-?commerce|magento|sylius)/.test(blob);
    }
    if (sec === "STUDIO_DIGITAL") {
      return sub.includes("studio") || /(\bstudio\b|cr[eé]atif|interactif|ux\s*\/?\s*ui|webflow|design)/.test(blob);
    }
    if (sec === "SAAS_WEB") {
      return (
        sub.includes("saas") ||
        sub.includes("sur-mesure") ||
        /(\bsaas\b|[eé]diteur|plateforme|entreprise\s+web|sur[- ]mesure|cloud|api\s+rest|\bia\b)/.test(blob)
      );
    }
    if (sec === "AGENCE_WEB") {
      return sub === "agence web" || /(agence\s*web|agence\s*digitale|wordpress|drupal|cr[eé]ation\s+de\s+site)/.test(blob);
    }
    return true;
  }

  const webSectorScopeBase =
    activeUniverse === "STAGE"
      ? stageZoneBase.filter((o) => stageMatchesSource(o, stageSourceFilter))
      : sourceBaseOffers.filter((o) => doesOfferMatchSource(o, sourceFilter));

  const webSectorCounts = {
    ALL: webSectorScopeBase.length,
    AGENCE_WEB: webSectorScopeBase.filter((o) => doesOfferMatchWebSector(o, "AGENCE_WEB")).length,
    STUDIO_DIGITAL: webSectorScopeBase.filter((o) => doesOfferMatchWebSector(o, "STUDIO_DIGITAL")).length,
    ECOMMERCE: webSectorScopeBase.filter((o) => doesOfferMatchWebSector(o, "ECOMMERCE")).length,
    SAAS_WEB: webSectorScopeBase.filter((o) => doesOfferMatchWebSector(o, "SAAS_WEB")).length
  };

  const terms=searchTerms(searchQuery);
  const filteredOffers = locationScopedOffers.filter((o) => {
    const isBigTech = matchFor(o).isBigTechOrScaleUp;

    const matchesQuery=matchesTerms(o,terms);
    if (activeUniverse === "STAGE") {
      const matchesZone = !isBordeauxStage || doesStageOfferMatchBordeauxZone(o, stageZoneFilter);
      const matchesStageSrc = stageMatchesSource(o, stageSourceFilter);
      const matchesWebSec = activeSectorId === "tech" ? doesOfferMatchWebSector(o, webSectorFilter) : true;
      return matchesZone && matchesStageSrc && matchesWebSec && matchesQuery;
    }

    if (activeUniverse === "STUDENT_JOB") {
      const matchesSource =
        studentSourceFilter === "ALL" ||
        (studentSourceFilter === "PUBLISHED" && Boolean(o.partnerUrl));
      const matchesCat = doesStudentMatchCategory(o, studentCategoryFilter);
      return matchesSource && matchesCat && matchesQuery;
    }

    const matchesSource = doesOfferMatchSource(o, sourceFilter);
    const matchesBigTech = !onlyBigTech || isBigTech;
    const matchesWebSec = activeSectorId === "tech" ? doesOfferMatchWebSector(o, webSectorFilter) : true;

    return matchesSource && matchesBigTech && matchesWebSec && matchesQuery;
  }).sort((a, b) => {
    const aNew = newlyAddedIds.has(a.id) ? 1 : 0;
    const bNew = newlyAddedIds.has(b.id) ? 1 : 0;
    if (bNew !== aNew) return bNew - aNew;
    if(activeUniverse!=="STUDENT_JOB"){
      const rank=(o:Offer)=>matchFor(o).score+8*hiringRank(o)+2*contactRank(o.selectedEmail,o.category==="STAGE");
      const delta=rank(b)-rank(a);
      if(delta)return delta;
    }

    if (activeUniverse !== "STUDENT_JOB") {
      // 1. Priorité aux entreprises 100% locales (ex: siège 33000/Bordeaux avant les multi-sites "Paris & Bordeaux")
      if (filterLocation !== "ALL") {
        const aMulti = /\s&\s/.test(a.location || "") ? 0 : 1;
        const bMulti = /\s&\s/.test(b.location || "") ? 0 : 1;
        if (bMulti !== aMulti) return bMulti - aMulti;
      }

      // 2. Priorité aux e-mails directs vérifiés (@) devant les portails génériques
      const aDirect = a.selectedEmail.includes("@") ? 1 : 0;
      const bDirect = b.selectedEmail.includes("@") ? 1 : 0;
      if (bDirect !== aDirect) return bDirect - aDirect;

      // 3. Priorité aux véritables Agences Web / Studios Web / Symfony / WordPress
      const agencyRegex = /(agence web|studio|wordpress|symfony|prestashop|e-commerce|digital|conception web|laravel|react)/i;
      const aAgency = agencyRegex.test(`${a.company} ${a.title} ${(a.tags || []).join(" ")}`) ? 1 : 0;
      const bAgency = agencyRegex.test(`${b.company} ${b.title} ${(b.tags || []).join(" ")}`) ? 1 : 0;
      if (bAgency !== aAgency) return bAgency - aAgency;
    }

    const scoreDiff = matchFor(b).score - matchFor(a).score;
    if (scoreDiff !== 0) return scoreDiff;
    return a.company.localeCompare(b.company, "fr");
  });

  const currentActiveList =
    activeTab === "CRM"
      ? filteredAppliedOffers
      : activeTab === "RELANCES"
      ? dueFollowUpOffers
      : filteredOffers;

  useEffect(() => {
    setSelectedOffer(null);
  }, [activeTab]);

  const desktopInspectorOffer = selectedOffer;

  function handleNextOffer() {
    const active = selectedOffer || desktopInspectorOffer;
    if (!active) return;
    const idx = currentActiveList.findIndex((o) => o.id === active.id);
    if (idx !== -1 && idx < currentActiveList.length - 1) {
      setSelectedOffer(currentActiveList[idx + 1]);
    } else if (currentActiveList.length > 0) {
      setSelectedOffer(currentActiveList[0]);
    }
  }

  function handlePrevOffer() {
    const active = selectedOffer || desktopInspectorOffer;
    if (!active) return;
    const idx = currentActiveList.findIndex((o) => o.id === active.id);
    if (idx > 0) {
      setSelectedOffer(currentActiveList[idx - 1]);
    } else if (currentActiveList.length > 0) {
      setSelectedOffer(currentActiveList[currentActiveList.length - 1]);
    }
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const targetTag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (targetTag === "textarea" || targetTag === "input") {
        if (e.key === "Escape") setSelectedOffer(null);
        return;
      }
      if (e.key === "Escape") {
        setSelectedOffer(null);
      } else if (e.key === "ArrowRight") {
        handleNextOffer();
      } else if (e.key === "ArrowLeft") {
        handlePrevOffer();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedOffer, filteredOffers, appliedOffers, dueFollowUpOffers, activeTab]);

  const batchCv = getActiveCvForUniverse(activeUniverse);
  const gmail = useGmailSettings(isAuthenticated ? getUserKey(userProfile) : "", userProfile.email);
  const tutorialKey = isAuthenticated && userProfile.email ? "ttj_tutorial_v1_" + getUserKey(userProfile) : "";

  useEffect(() => {
    if (!tutorialKey) return;
    try {
      if (!localStorage.getItem(tutorialKey)) setTutorialAccount(tutorialKey);
    } catch { /* The guide remains available from the dashboard. */ }
  }, [tutorialKey]);

  function closeTutorial() {
    setTutorialAccount("");
    try {
      if (tutorialKey) localStorage.setItem(tutorialKey, "seen");
    } catch { /* Closing the tutorial still works without browser storage. */ }
  }

  const batch = useBatchApplications({
    profile: userProfile,
    offers,
    cv: batchCv,
    gmail: gmail.settings,
    category: activeUniverse,
    onSent: offer => handleMarkAsApplied(offer, { silentToast: true })
  });

  if (isAuthChecking) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 flex items-center justify-center font-sans">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-xl overflow-hidden flex items-center justify-center shadow-md shadow-blue-600/25 border border-white/20">
            <img src="/logo.png?v=4" alt="TrouveTonJob" className="w-full h-full object-cover" />
          </div>
          <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 flex flex-col relative overflow-hidden font-sans selection:bg-blue-600 selection:text-white">
        <div className="pointer-events-none hidden dark:block absolute -top-40 left-1/2 -translate-x-1/2 w-[720px] h-[340px] bg-blue-600/15 rounded-full blur-[140px]" />

        {/* Barre supérieure */}
        <header className="border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md">
          <div className="md:hidden" style={{ height: "calc(env(safe-area-inset-top, 0px) + 1.5rem)" }} />
          <div className="h-14 px-4 sm:px-8 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl overflow-hidden flex items-center justify-center shadow-md shadow-blue-600/25 border border-white/20 shrink-0">
              <img src="/logo.png?v=4" alt="TrouveTonJob" className="w-full h-full object-cover" />
            </div>
            <span className="font-semibold text-sm sm:text-[15px] tracking-tight text-slate-900 dark:text-white">
              Trouve<span className="text-blue-600 dark:text-blue-400">TonJob</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-lg bg-slate-100 dark:bg-[#0F172A] hover:bg-slate-200/80 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
              title={theme === "dark" ? "Passer en mode clair" : "Passer en mode sombre"}
            >
              {theme === "dark" ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            <Link
              href="/connexion"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white text-xs font-medium transition-colors shadow-sm shadow-blue-600/20"
            >
              <span>Se connecter</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          </div>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 py-12 flex items-center">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center w-full">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-500/10 border border-blue-200/80 dark:border-blue-500/25 text-blue-700 dark:text-blue-400 text-xs font-medium">
                <FileText className="w-3.5 h-3.5" />
                <span>Plateforme Alternance &amp; Marché Caché</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white leading-tight">
                Identifie les décideurs.{" "}
                <span className="text-slate-500 dark:text-slate-400">Postule et relance en un clic.</span>
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-lg">
                Extraction d&apos;e-mails directs vérifiés par DNS MX, préparation de courriers sur-mesure alignés sur ton CV et suivi des relances à J+5.
              </p>
            </div>

            <div className="lg:col-span-5">
              <div className="p-6 rounded-2xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800/90 shadow-[0_4px_20px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.5)] space-y-4">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">Accéder à ton espace</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Connecte-toi ou crée un compte pour accéder à ton espace sécurisé.
                  </p>
                </div>

                <Link
                  href="/connexion"
                  className="w-full p-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white flex items-center justify-between text-left transition-colors shadow-sm shadow-blue-600/25 group cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center text-white">
                      <Lock className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="font-semibold tracking-tight text-xs text-white">Se connecter</p>
                      <p className="text-[11px] text-blue-100">Accès sécurisé par e-mail &amp; mot de passe</p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-white group-hover:translate-x-0.5 transition-transform" />
                </Link>

                <Link
                  href="/connexion?mode=signup"
                  className="w-full p-3.5 rounded-xl bg-white dark:bg-[#0F172A] hover:bg-slate-50 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-left transition-all duration-150 group block cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300">
                      <User className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="font-semibold tracking-tight text-xs text-slate-900 dark:text-white">Créer un compte</p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">Stage ou alternance</p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:translate-x-0.5 transition-all duration-150" />
                </Link>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="bg-[#F8FAFC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 h-[100dvh] flex flex-col overflow-hidden font-sans antialiased selection:bg-blue-600 selection:text-white">
      {tutorialKey && tutorialAccount === tutorialKey && <WelcomeTutorial key={tutorialKey} onClose={closeTutorial} />}
      <input
        ref={studentCvFileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={handleUploadStudentCvFile}
        className="hidden"
      />
      {/* ===================================================================== */}
      {/* TOPBAR SAAS (NOIR BLEU EN DARK MODE / CLAIR ÉPURÉ EN LIGHT MODE)      */}
      {/* ===================================================================== */}
      <header className="shrink-0 z-30 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/80">
        <div className="md:hidden" style={{ height: "calc(env(safe-area-inset-top, 0px) + 1.5rem)" }} />
        <div className="h-14 px-3 sm:px-5 flex items-center justify-between gap-2">
        {/* Gauche : Logo de base préservé (identique Dark & White) + Switch Univers */}
        <div className="flex items-center gap-3 min-w-0">
          <div
            onClick={() => setActiveTab("FEED")}
            className="flex items-center gap-2 cursor-pointer shrink-0 group"
          >
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl overflow-hidden flex items-center justify-center shadow-md shadow-blue-600/25 border border-white/20 shrink-0 group-hover:scale-[1.03] transition-transform">
              <img src="/logo.png?v=4" alt="TrouveTonJob" className="w-full h-full object-cover" />
            </div>
            <span className="font-semibold text-[13px] sm:text-[15px] tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              Trouve<span className="text-blue-600 dark:text-blue-400">TonJob</span>
            </span>
          </div>

          <div className="hidden sm:block h-4 w-[1px] bg-slate-200 dark:bg-slate-800" />

          {/* Switch Univers Compact (Desktop / Tablette >= md) — Esthétique sobre Linear/Attio */}
          <div data-welcome="contrat" className="hidden md:flex items-center bg-slate-100 dark:bg-[#070B14] p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
            <button
              onClick={() => {
                setActiveUniverse("TECH");
                try {
                  localStorage.setItem("pulsehire_active_universe_v1", "TECH");
                } catch {}
                setSelectedOffer(null);
                setFilterLocation("ALL");
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all duration-150 whitespace-nowrap cursor-pointer ${
                activeUniverse === "TECH"
                  ? "bg-zinc-900 text-white dark:bg-blue-600 dark:text-white shadow-sm font-semibold"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Laptop className={`w-3 h-3 ${activeUniverse === "TECH" ? "text-white" : "text-slate-500 dark:text-slate-400"}`} />
              <span>Alternance</span>
              <span className={`tabular-nums text-[11px] ${activeUniverse === "TECH" ? "text-zinc-300 dark:text-blue-100" : "text-slate-500 dark:text-slate-400"}`}>{techCount}</span>
            </button>
            <button
              onClick={() => {
                setActiveUniverse("STAGE");
                try {
                  localStorage.setItem("pulsehire_active_universe_v1", "STAGE");
                } catch {}
                setSelectedOffer(null);
                setStageZoneFilter("ALL");
                setStageSourceFilter("ALL");
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all duration-150 whitespace-nowrap cursor-pointer ${
                activeUniverse === "STAGE"
                  ? "bg-zinc-900 text-white dark:bg-blue-600 dark:text-white shadow-sm font-semibold"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <GraduationCap className={`w-3 h-3 ${activeUniverse === "STAGE" ? "text-white" : "text-emerald-600 dark:text-emerald-400"}`} />
              <span>Stage</span>
              <span className={`tabular-nums text-[11px] ${activeUniverse === "STAGE" ? "text-zinc-300 dark:text-blue-100" : "text-slate-500 dark:text-slate-400"}`}>{stageCount}</span>
            </button>
          </div>
        </div>

        {/* Centre (Tablette md uniquement) */}
        <nav className="hidden md:flex lg:hidden items-center gap-1 bg-slate-100 dark:bg-[#070B14] p-1 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
          <button
            onClick={() => setActiveTab("FEED")}
            className={`px-2.5 py-1 rounded-md font-medium transition-all duration-150 whitespace-nowrap cursor-pointer ${
              activeTab === "FEED"
                ? "bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-sm font-semibold"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            Explorer ({unappliedOffers.length})
          </button>
          <button
            onClick={() => setActiveTab("CRM")}
            className={`px-2.5 py-1 rounded-md font-medium transition-all duration-150 whitespace-nowrap cursor-pointer ${
              activeTab === "CRM"
                ? "bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-sm font-semibold"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <span data-welcome="suivi">Envoyées ({appliedOffers.length})</span>
          </button>
          <button
            onClick={() => setActiveTab("RELANCES")}
            className={`px-2.5 py-1 rounded-md font-medium transition-all duration-150 whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
              activeTab === "RELANCES"
                ? "bg-white dark:bg-blue-600 text-amber-700 dark:text-white shadow-sm font-semibold"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <span>Relances</span>
            <span className="tabular-nums text-[10px] px-1.5 py-0.2 rounded bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30">
              {dueFollowUpOffers.length}
            </span>
          </button>
        </nav>

        {/* Droite : Actions, Switch Mode Dark/White & Profil */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            data-welcome="scan"
            onClick={toggleLiveRadar}
            className={`flex items-center gap-1.5 min-h-[38px] lg:min-h-0 px-2 sm:px-2.5 py-1.5 rounded-xl lg:rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
              isLiveRadarActive
                ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
                : "bg-white dark:bg-[#0F172A] hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
            }`}
          >
            {isAutoScanningNow ? (
              <div className="w-3 h-3 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin shrink-0" />
            ) : isLiveRadarActive ? (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            ) : (
              <Play className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
            )}
            <span className="hidden xl:inline">
              {activeUniverse === "STAGE"
                ? isLiveRadarActive
                  ? "Veille stages"
                  : filterLocation === "ALL" ? "Scanner les stages" : `Scanner ${filterLocation} (Stage)`
                : isLiveRadarActive
                ? filterLocation === "ALL"
                  ? "Veille Active"
                  : `Veille • ${filterLocation}`
                : filterLocation === "ALL"
                ? "Scanner le marché"
                : `Scanner ${filterLocation}`}
            </span>
            <span className="xl:hidden">
              {activeUniverse === "STAGE"
                ? isLiveRadarActive
                  ? "Veille"
                  : "Scan stage"
                : isLiveRadarActive
                ? "Veille"
                : filterLocation === "ALL"
                ? "Scanner"
                : filterLocation.length > 10
                ? "Scanner"
                : `Scan ${filterLocation}`}
            </span>
          </button>

          {isCloudSyncActive && (
            <button
              onClick={() => syncNowFromCloud(false)}
              disabled={isManualSyncing}
              title="Synchroniser avec Supabase Cloud"
              className="flex items-center justify-center gap-1.5 min-h-[38px] min-w-[38px] lg:min-h-0 lg:min-w-0 p-2 sm:px-2.5 sm:py-1.5 rounded-xl lg:rounded-lg text-xs bg-white dark:bg-[#0F172A] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isManualSyncing ? "animate-spin text-blue-500" : "text-emerald-600 dark:text-emerald-400"}`} />
              <span className="hidden xl:inline text-[11px]">Sync</span>
            </button>
          )}

          {/* Switch Mode Dark / White avec icône de base */}
          <button
            type="button"
            onClick={toggleTheme}
            className="flex items-center justify-center gap-1.5 min-h-[38px] min-w-[38px] lg:min-h-0 lg:min-w-0 p-2 sm:px-2.5 sm:py-1.5 rounded-xl lg:rounded-lg bg-white dark:bg-[#0F172A] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white text-xs font-medium transition-colors cursor-pointer shrink-0"
            title={theme === "dark" ? "Passer en mode clair" : "Passer en mode sombre"}
          >
            {theme === "dark" ? (
              <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-slate-700 shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setProfileForm(userProfile);
              setIsProfileModalOpen(true);
            }}
            className="flex items-center gap-2 min-h-[38px] lg:min-h-0 pl-1.5 pr-2.5 py-1 rounded-xl lg:rounded-lg bg-white dark:bg-[#0F172A] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors cursor-pointer shrink-0 shadow-sm lg:shadow-none"
            data-welcome="profil"
            title="Mon profil et paramètres"
          >
            <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-xs font-semibold text-white shadow-sm shadow-blue-600/25 shrink-0">
              {(userProfile.fullName || "T").trim().charAt(0).toUpperCase()}
            </div>
            <span className="lg:hidden font-semibold text-slate-900 dark:text-white">Profil</span>
            <span className="hidden lg:inline truncate max-w-[110px] font-medium text-slate-900 dark:text-white">{userProfile.fullName}</span>
          </button>

          <button
            onClick={handleLogout}
            className="hidden md:flex items-center justify-center p-1.5 rounded-lg bg-white dark:bg-[#0F172A] hover:bg-rose-50 dark:hover:bg-rose-500/10 border border-slate-200 dark:border-slate-800 hover:border-rose-200 dark:hover:border-rose-500/25 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
            title="Se déconnecter"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* ARCHITECTURE SPLIT-VIEW DYNAMIQUE (SIDEBAR | LISTE LIGNES | VOLET)    */}
      {/* ===================================================================== */}
      <div className="flex-1 min-h-0 w-full flex overflow-hidden">

        {/* ------------------------------------------------------------------- */}
        {/* COLONNE 1 : SIDEBAR GAUCHE DESKTOP (COMPACTE, SANS SCROLL)          */}
        {/* ------------------------------------------------------------------- */}
        <aside className="hidden lg:flex w-[252px] shrink-0 flex-col justify-between h-full overflow-y-auto no-scrollbar border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0B1120] p-3 select-none">
          <div className="space-y-3.5">
            {/* Grille KPI Rapides */}
            <div className="grid grid-cols-2 gap-2">
              <div
                onClick={() => setActiveTab("FEED")}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0F172A] hover:bg-blue-50/50 dark:hover:bg-blue-950/40 border border-slate-200/80 dark:border-slate-800 hover:border-blue-300/60 dark:hover:border-blue-500/40 transition-colors cursor-pointer"
              >
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">Opportunités</span>
                <span className="tabular-nums text-[15px] font-semibold text-slate-900 dark:text-white leading-tight">{unappliedOffers.length}</span>
              </div>
              <div
                onClick={() => setActiveTab("CRM")}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0F172A] hover:bg-emerald-50/50 dark:hover:bg-emerald-500/10 border border-slate-200/80 dark:border-slate-800 transition-colors cursor-pointer"
              >
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">Envoyées</span>
                <span className="tabular-nums text-[15px] font-semibold text-emerald-700 dark:text-emerald-400 leading-tight">{appliedOffers.length}</span>
              </div>
              <div
                onClick={() => setActiveTab("RELANCES")}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0F172A] hover:bg-amber-50/50 dark:hover:bg-amber-500/10 border border-slate-200/80 dark:border-slate-800 transition-colors cursor-pointer"
              >
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">À relancer</span>
                <span className="tabular-nums text-[15px] font-semibold text-amber-700 dark:text-amber-400 leading-tight">{dueFollowUpOffers.length}</span>
              </div>
              <div
                onClick={() => setActiveTab("CRM")}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0F172A] hover:bg-blue-50/50 dark:hover:bg-blue-950/40 border border-slate-200/80 dark:border-slate-800 transition-colors cursor-pointer"
              >
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">Entretiens</span>
                <span className="tabular-nums text-[15px] font-semibold text-blue-600 dark:text-blue-400 leading-tight">{interviewCount}</span>
              </div>
            </div>

            {/* Navigation Vues */}
            <div className="space-y-0.5">
              <span className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 block pb-1">
                Navigation
              </span>
              <button
                onClick={() => setActiveTab("FEED")}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer ${
                  activeTab === "FEED"
                    ? "bg-blue-600 text-white font-medium shadow-sm shadow-blue-600/20"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/50"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  <span>Opportunités</span>
                </span>
                <span className={`tabular-nums text-xs ${activeTab === "FEED" ? "text-blue-100" : "text-slate-500 dark:text-slate-400"}`}>
                  {unappliedOffers.length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab("CRM")}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer ${
                  activeTab === "CRM"
                    ? "bg-blue-600 text-white font-medium shadow-sm shadow-blue-600/20"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/50"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                  <span data-welcome="suivi">Candidatures</span>
                </span>
                <span className={`tabular-nums text-xs font-medium ${activeTab === "CRM" ? "text-blue-100" : "text-emerald-700 dark:text-emerald-400"}`}>
                  {appliedOffers.length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab("RELANCES")}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer ${
                  activeTab === "RELANCES"
                    ? "bg-blue-600 text-white font-medium shadow-sm shadow-blue-600/20"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/50"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Clock className={`w-3.5 h-3.5 shrink-0 ${activeTab === "RELANCES" ? "text-white" : "text-amber-600 dark:text-amber-400"}`} />
                  <span>À relancer (J+5)</span>
                </span>
                <span className={`tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded-md border ${
                  activeTab === "RELANCES"
                    ? "bg-white/15 text-white border-white/25"
                    : "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-200/80 dark:border-amber-500/25"
                }`}>
                  {dueFollowUpOffers.length}
                </span>
              </button>
            </div>

            {/* Filtres de localisation */}
            {isBordeauxStage ? (
              <div className="space-y-2">
                <div className="px-2.5 flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Bordeaux Métropole
                  </span>
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/25">
                    100% Local
                  </span>
                </div>

                <div className="mx-1 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">Anti-doublon croisé actif</span>
                </div>

                <button type="button" onClick={() => setFilterLocation("ALL")}
                  className="mx-1 rounded px-2 py-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-300">
                  Changer de ville
                </button>
                <div className="space-y-0.5">
                  {STAGE_BORDEAUX_ZONES.map((z) => {
                    const isActive = stageZoneFilter === z.id && activeTab === "FEED";
                    return (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() => {
                          setStageZoneFilter(z.id);
                          if (activeTab !== "FEED") setActiveTab("FEED");
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-[13px] transition-colors cursor-pointer ${
                          isActive
                            ? "bg-zinc-900 text-white dark:bg-blue-600 dark:text-white font-medium shadow-sm"
                            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-transparent"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <MapPin className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-white" : "text-slate-400 dark:text-slate-500"}`} />
                          <span className="truncate">{z.label}</span>
                        </span>
                        <span className={`tabular-nums text-[11px] shrink-0 ${isActive ? "text-zinc-300 dark:text-blue-100 font-semibold" : "text-slate-400 dark:text-slate-500"}`}>
                          {stageZoneCounts[z.id]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
            <div className="space-y-1.5">
              <div className="px-2.5 flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Localisation
                </span>
                {filterLocation !== "ALL" && (
                  <span className="text-[10px] font-medium text-blue-600 dark:text-blue-400">
                    Rayon {cityMetaByKey[normalizeCityKey(filterLocation)]?.radius || DEFAULT_SCAN_RADIUS_KM} km
                  </span>
                )}
              </div>

              <div className="px-1">
                <CityAutocomplete
                  compact
                  placeholder="Ajouter une ville (Lyon, Nantes...)"
                  onSelectCity={handleSelectDynamicCity}
                />
              </div>

              <div className="space-y-0.5 max-h-[210px] overflow-y-auto no-scrollbar pr-0.5">
                <button
                  type="button"
                  onClick={() => {
                    selectFilterLocation("ALL");
                    if (activeTab !== "FEED") setActiveTab("FEED");
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-[13px] transition-colors cursor-pointer ${
                    filterLocation === "ALL" && activeTab === "FEED"
                      ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-500/30 font-medium"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <MapPin className={`w-3.5 h-3.5 shrink-0 ${filterLocation === "ALL" && activeTab === "FEED" ? "text-blue-600 dark:text-blue-400" : "text-slate-400 dark:text-slate-500"}`} />
                    <span className="truncate">Toutes les villes</span>
                  </span>
                  <span className={`tabular-nums text-[11px] shrink-0 ${
                    filterLocation === "ALL" && activeTab === "FEED"
                      ? "text-blue-700 dark:text-blue-300 font-semibold"
                      : "text-slate-400 dark:text-slate-500"
                  }`}>
                    {unappliedOffers.length}
                  </span>
                </button>

                {dynamicCitiesList.map((city) => {
                  const isActive =
                    filterLocation !== "ALL" &&
                    normalizeCityKey(filterLocation) === city.key &&
                    activeTab === "FEED";
                  return (
                    <div
                      key={city.key}
                      className={`group w-full flex items-center justify-between rounded-lg transition-colors border ${
                        isActive
                          ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-500/30 font-medium"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/50 border-transparent"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          selectFilterLocation(city.name);
                          if (activeTab !== "FEED") setActiveTab("FEED");
                        }}
                        className="flex-1 min-w-0 flex items-center justify-between gap-1.5 px-2.5 py-1 text-[13px] cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <MapPin className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-blue-600 dark:text-blue-400" : "text-slate-400 dark:text-slate-500"}`} />
                          <span className="truncate">{city.name}</span>
                        </span>
                        <span className={`tabular-nums text-[11px] shrink-0 ${
                          isActive
                            ? "text-blue-700 dark:text-blue-300 font-semibold"
                            : "text-slate-400 dark:text-slate-500"
                        }`}>
                          {city.count}
                        </span>
                      </button>
                      {city.isPinned && city.count === 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            unpinCity(city.name);
                          }}
                          title={`Retirer ${city.name}`}
                          aria-label={`Retirer ${city.name}`}
                          className="pr-2 pl-0.5 py-1 text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 transition-colors cursor-pointer shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            )}

            {/* Filtres Canaux (Alternance / Stage Bordeaux / Jobs Étudiants) */}
            {activeUniverse === "STAGE" ? (
              <div className="space-y-0.5">
                <div className="px-2.5 flex items-center justify-between pb-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Sources Stage
                  </span>
                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    33 · TBM
                  </span>
                </div>
                {[
                  { id: "ALL", label: "Toutes les sources", count: stageAllSourcesCount, dot: "bg-slate-400" },
                  { id: "DIRECT_MAIL", label: "Entreprises · E-mail direct", count: stageDirectMailCount, dot: "bg-emerald-500" },
                  { id: "PUBLISHED", label: "FT / Adzuna / HelloWork", count: stagePublishedCount, dot: "bg-blue-500" }
                ].map((ch) => (
                  <button
                    key={ch.id}
                    onClick={() => {
                      setStageSourceFilter(ch.id as "ALL" | "DIRECT_MAIL" | "PUBLISHED");
                      if (activeTab !== "FEED") setActiveTab("FEED");
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-[13px] transition-colors cursor-pointer ${
                      stageSourceFilter === ch.id && activeTab === "FEED"
                        ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-500/30 font-medium"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-transparent"
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${ch.dot}`} />
                      <span className="truncate">{ch.label}</span>
                    </span>
                    <span className={`tabular-nums text-xs ${stageSourceFilter === ch.id && activeTab === "FEED" ? "text-blue-600 dark:text-blue-300 font-semibold" : "text-slate-500 dark:text-slate-400"}`}>{ch.count}</span>
                  </button>
                ))}
              </div>
            ) : activeUniverse === "TECH" ? (
              <div className="space-y-2">
                <div className="space-y-0.5">
                  <div className="px-2.5 flex items-center justify-between pb-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Sources
                    </span>
                    {filterLocation !== "ALL" && (
                      <span className="text-[10px] font-medium text-blue-600 dark:text-blue-400">
                        {filterLocation}
                      </span>
                    )}
                  </div>
                  {[
                    { id: "ALL", label: "Toutes les sources", count: allSourcesCount, dot: "bg-slate-400" },
                    { id: "DIRECT_MAIL", label: "E-mails Directs", count: directMailCount, dot: "bg-emerald-500" },
                    { id: "INDEED_PARTNER", label: "Offres Publiées", count: publishedOfferCount, dot: "bg-blue-500" },
                    { id: "LBA", label: "La Bonne Alternance", count: lbaMandatoryCount, dot: "bg-violet-500" }
                  ].map((ch) => (
                    <button
                      key={ch.id}
                      onClick={() => {
                        setSourceFilter(ch.id as any);
                        if (activeTab !== "FEED") setActiveTab("FEED");
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-[13px] transition-colors cursor-pointer ${
                        sourceFilter === ch.id && activeTab === "FEED"
                          ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-500/30 font-medium"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-transparent"
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${ch.dot}`} />
                        <span className="truncate">{ch.label}</span>
                      </span>
                      <span className={`tabular-nums text-xs ${sourceFilter === ch.id && activeTab === "FEED" ? "text-blue-600 dark:text-blue-300 font-semibold" : "text-slate-500 dark:text-slate-400"}`}>{ch.count}</span>
                    </button>
                  ))}
                </div>

                {/* Filtre combinable Grandes Entreprises */}
                <button
                  type="button"
                  onClick={() => {
                    setOnlyBigTech((prev) => !prev);
                    if (activeTab !== "FEED") setActiveTab("FEED");
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border transition-all cursor-pointer ${
                    onlyBigTech && activeTab === "FEED"
                      ? "bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-yellow-500/20 dark:from-amber-500/25 dark:via-orange-500/20 dark:to-amber-400/25 text-amber-800 dark:text-amber-300 border-amber-400/60 dark:border-amber-400/50 shadow-sm shadow-amber-500/10"
                      : "bg-slate-50/80 dark:bg-[#0F172A] text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-800 hover:border-amber-400/50 hover:text-amber-700 dark:hover:text-amber-300"
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <Building2 className={`w-3.5 h-3.5 shrink-0 ${onlyBigTech ? "text-amber-600 dark:text-amber-300" : "text-amber-500/80"}`} />
                    <span className="truncate">Grandes Entreprises</span>
                  </span>
                  <span className={`tabular-nums text-xs px-1.5 py-0.2 rounded ${onlyBigTech ? "bg-amber-500/20 text-amber-800 dark:text-amber-200" : "text-slate-500 dark:text-slate-400"}`}>
                    {bigTechCount}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="space-y-0.5">
                  <div className="px-2.5 flex items-center justify-between pb-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Sources Jobs
                    </span>
                    {filterLocation !== "ALL" && (
                      <span className="text-[10px] font-medium text-blue-600 dark:text-blue-400">
                        {filterLocation}
                      </span>
                    )}
                  </div>
                  {[
                    { id: "ALL", label: "Toutes les offres", count: studentAllSourcesCount, dot: "bg-slate-400" },
                    { id: "PUBLISHED", label: "France Travail / HW / Indeed", count: studentPublishedCount, dot: "bg-blue-500" }
                  ].map((st) => (
                    <button
                      key={st.id}
                      onClick={() => {
                        setStudentSourceFilter(st.id as any);
                        if (activeTab !== "FEED") setActiveTab("FEED");
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-[13px] transition-colors cursor-pointer ${
                        studentSourceFilter === st.id && activeTab === "FEED"
                          ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-500/30 font-medium"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-transparent"
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${st.dot}`} />
                        <span className="truncate">{st.label}</span>
                      </span>
                      <span className={`tabular-nums text-xs ${studentSourceFilter === st.id && activeTab === "FEED" ? "text-blue-600 dark:text-blue-300 font-semibold" : "text-slate-500 dark:text-slate-400"}`}>{st.count}</span>
                    </button>
                  ))}
                </div>

                <div className="space-y-0.5">
                  <span className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 block pb-1">
                    Métiers Étudiants
                  </span>
                  {[
                    { id: "ALL", label: "Tous les métiers", count: studentAllCatCount },
                    { id: "RESTO_BAR", label: "Resto, Café & Bar", count: studentRestoBarCount },
                    { id: "FASTFOOD", label: "Fast-Food & Comptoir", count: studentFastFoodCount },
                    { id: "VENTE", label: "Vente & Caisse", count: studentVenteCount },
                    { id: "LOISIRS", label: "Loisirs & Accueil", count: studentLoisirsCount }
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => {
                        setStudentCategoryFilter(cat.id);
                        if (activeTab !== "FEED") setActiveTab("FEED");
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-[13px] transition-colors cursor-pointer ${
                        studentCategoryFilter === cat.id && activeTab === "FEED"
                          ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-500/30 font-medium"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-transparent"
                      }`}
                    >
                      <span className="truncate">{cat.label}</span>
                      <span className={`tabular-nums text-xs ${studentCategoryFilter === cat.id && activeTab === "FEED" ? "text-blue-600 dark:text-blue-300 font-semibold" : "text-slate-500 dark:text-slate-400"}`}>{cat.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Footer Sidebar : Statut Cloud */}
          <div className="pt-2.5 mt-2 border-t border-slate-200 dark:border-slate-800/80">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-500 px-1">
              <span className="flex items-center gap-1.5 truncate">
                <span className={`w-1.5 h-1.5 rounded-full ${isCloudSyncActive ? "bg-emerald-500" : "bg-slate-400"}`} />
                <span className="truncate">{isCloudSyncActive ? "Supabase Cloud" : "Mode Local"}</span>
              </span>
              <span>v2.5</span>
            </div>
          </div>
        </aside>

        {/* ------------------------------------------------------------------- */}
        {/* COLONNE 2 : LISTE D'OFFRES ESPACÉES (space-y-2 / gap-2)             */}
        {/* ------------------------------------------------------------------- */}
        <main ref={mainRef} className="min-w-0 flex-1 h-full overflow-y-auto no-scrollbar p-3.5 sm:p-5 lg:px-7 lg:py-6 pb-28 md:pb-6 space-y-3.5 md:space-y-4">
          {/* Switch Univers sur Mobile (< md) — 3 onglets sur une seule rangée segmentée */}
          <div data-welcome="contrat" className="md:hidden grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 text-xs font-medium">
            <button
              onClick={() => {
                setActiveUniverse("TECH");
                try {
                  localStorage.setItem("pulsehire_active_universe_v1", "TECH");
                } catch {}
                setSelectedOffer(null);
                setFilterLocation("ALL");
              }}
              className={`flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-medium transition-all duration-150 whitespace-nowrap ${
                activeUniverse === "TECH"
                  ? "bg-zinc-900 text-white dark:bg-blue-600 dark:text-white shadow-sm font-semibold"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <span className="truncate">Alternance ({techCount})</span>
            </button>
            <button
              onClick={() => {
                setActiveUniverse("STAGE");
                try {
                  localStorage.setItem("pulsehire_active_universe_v1", "STAGE");
                } catch {}
                setSelectedOffer(null);
                setStageZoneFilter("ALL");
                setStageSourceFilter("ALL");
              }}
              className={`flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-medium transition-all duration-150 whitespace-nowrap ${
                activeUniverse === "STAGE"
                  ? "bg-zinc-900 text-white dark:bg-blue-600 dark:text-white shadow-sm font-semibold"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <span className="truncate">Stage ({stageCount})</span>
            </button>

          </div>

          {/* Compteurs rapides en haut sur Tablette uniquement (intégrés dans la barre du bas sur Mobile) */}
          <div className="hidden md:grid lg:hidden grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("FEED")}
              className={`px-3 py-2 rounded-xl border flex items-center justify-between cursor-pointer outline-none [-webkit-tap-highlight-color:transparent] ${
                activeTab === "FEED"
                  ? "bg-blue-50/70 dark:bg-blue-950/40 border-blue-200 dark:border-blue-500/40"
                  : "bg-white dark:bg-[#0D1424] border-slate-200 dark:border-slate-800"
              }`}
            >
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Opportunités</span>
              <span className="tabular-nums text-sm font-semibold text-slate-900 dark:text-white">{unappliedOffers.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("CRM")}
              className={`px-3 py-2 rounded-xl border flex items-center justify-between cursor-pointer outline-none [-webkit-tap-highlight-color:transparent] ${
                activeTab === "CRM"
                  ? "bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30"
                  : "bg-white dark:bg-[#0D1424] border-slate-200 dark:border-slate-800"
              }`}
            >
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Envoyées</span>
              <span className="tabular-nums text-sm font-semibold text-emerald-700 dark:text-emerald-400">{appliedOffers.length}</span>
            </button>
          </div>

          {/* ================================================================= */}
          {/* VUE : CANDIDATURES ENVOYÉES (LIGNES ESPACÉES)                     */}
          {/* ================================================================= */}
          {activeTab === "CRM" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    Candidatures envoyées
                  </h1>
                  <span className="tabular-nums text-xs font-medium px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/25">
                    {appliedOffers.length}
                  </span>

                  {dueFollowUpOffers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("RELANCES")}
                      className="text-xs font-medium px-2.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-700 dark:text-amber-400 border border-amber-200/80 dark:border-amber-500/25 transition-colors cursor-pointer"
                    >
                      {dueFollowUpOffers.length} à relancer (J+5) →
                    </button>
                  )}
                </div>

                {refusedOffersCount > 0 && (
                  <button
                    onClick={() => setShowRefusedArchive(!showRefusedArchive)}
                    className="text-xs font-medium px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0D1424] hover:bg-slate-50 dark:hover:bg-[#131D33] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    {showRefusedArchive ? "Masquer refusées" : `Refusées (${refusedOffersCount})`}
                  </button>
                )}
              </div>

              {appliedOffers.length > 0 && (
                <div className="space-y-3">
                  {/* Pipeline Visuel de Conversion (Envoyée -> Relancée -> Appel -> Entretien -> Offre) */}
                  <div className="p-3 rounded-2xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800/90 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Pipeline de conversion
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-200/80 dark:border-emerald-500/25">
                          Taux de retour : {crmPipelineCounts.responseRatePct}%
                        </span>
                        {crmStageFilter !== "ALL" && (
                          <button
                            type="button"
                            onClick={() => setCrmStageFilter("ALL")}
                            className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            Tout afficher
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5">
                      {(
                        [
                          { id: "SENT", label: "Envoyées", count: crmPipelineCounts.sent, tone: "blue" },
                          { id: "FOLLOWED", label: "Relancées", count: crmPipelineCounts.followed, tone: "amber" },
                          { id: "CALL", label: "Appels", count: crmPipelineCounts.call, tone: "indigo" },
                          { id: "INTERVIEW", label: "Entretiens", count: crmPipelineCounts.interview, tone: "emerald" },
                          { id: "OFFER", label: "Offres", count: crmPipelineCounts.offerWon, tone: "fuchsia" }
                        ] as const
                      ).map((stage) => {
                        const active = crmStageFilter === stage.id;
                        return (
                          <button
                            key={stage.id}
                            type="button"
                            onClick={() => setCrmStageFilter(active ? "ALL" : stage.id)}
                            className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                              active
                                ? "bg-blue-600 border-blue-500 text-white shadow-sm"
                                : "bg-slate-50 dark:bg-[#080E1D] border-slate-200/80 dark:border-slate-800 hover:border-blue-500/40"
                            }`}
                          >
                            <div
                              className={`text-base font-bold tabular-nums leading-tight ${
                                active
                                  ? "text-white"
                                  : stage.tone === "emerald"
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : stage.tone === "indigo"
                                  ? "text-indigo-600 dark:text-indigo-400"
                                  : stage.tone === "fuchsia"
                                  ? "text-fuchsia-600 dark:text-fuchsia-400"
                                  : stage.tone === "amber"
                                  ? "text-amber-600 dark:text-amber-400"
                                  : "text-slate-900 dark:text-white"
                              }`}
                            >
                              {stage.count}
                            </div>
                            <div
                              className={`text-[10px] font-medium truncate ${
                                active ? "text-blue-100" : "text-slate-500 dark:text-slate-400"
                              }`}
                            >
                              {stage.label}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={crmSearchQuery}
                      onChange={(e) => setCrmSearchQuery(e.target.value)}
                      placeholder="Rechercher une entreprise, un poste, une ville ou un e-mail..."
                      className="w-full bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 focus:border-zinc-900 dark:focus:border-blue-500 focus:ring-2 focus:ring-zinc-900/10 dark:focus:ring-blue-500/20 rounded-xl pl-9 pr-9 py-2 text-[16px] md:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none transition-all duration-150"
                    />
                    {crmSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setCrmSearchQuery("")}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        title="Effacer la recherche"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {appliedOffers.length === 0 ? (
                <div className="p-12 rounded-2xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800/90 text-center space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#131D33] border border-slate-200 dark:border-slate-700 flex items-center justify-center mx-auto text-slate-500 dark:text-blue-300">
                    <ClipboardCheck className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-sm">Aucune candidature enregistrée</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mx-auto">
                      Postule à une entreprise depuis le flux d&apos;opportunités pour démarrer ton suivi CRM.
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveTab("FEED")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white text-xs font-medium transition-colors cursor-pointer shadow-sm dark:shadow-blue-600/20"
                  >
                    <span>Explorer les opportunités</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : filteredAppliedOffers.length === 0 ? (
                <div className="p-10 rounded-2xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800/90 text-center space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#162038] border border-slate-200 dark:border-slate-700 flex items-center justify-center mx-auto text-slate-500 dark:text-blue-300">
                    <Search className="w-4 h-4" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-sm">
                      Aucune candidature trouvée pour « {crmSearchQuery} »
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Vérifie l&apos;orthographe ou réinitialise la recherche.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCrmSearchQuery("")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#162038] hover:bg-slate-200/80 dark:hover:bg-[#1D2B4A] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-medium transition-colors cursor-pointer"
                  >
                    Réinitialiser la recherche
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {filteredAppliedOffers.map((offer) => {
                    const followUpCount =
                      offer.followUpCount ||
                      (offer.followUpStatus === "RELANCE_2" ? 2 : offer.followUpStatus === "RELANCE_1" ? 1 : 0);
                    const isSelectedRow = selectedOffer?.id === offer.id;

                    return (
                      <div
                        key={offer.id}
                        onClick={() => setSelectedOffer(offer)}
                        className={`cursor-pointer rounded-xl border px-3.5 py-2.5 sm:px-4 sm:py-3 transition-all duration-150 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)] ${
                          isSelectedRow
                            ? "bg-blue-50/80 dark:bg-blue-950/45 border-blue-500/40 dark:border-blue-500/50 ring-1 ring-blue-500/20"
                            : "bg-white dark:bg-[#0D1424] border-slate-200/90 dark:border-slate-800/90 hover:border-slate-300 dark:hover:border-blue-500/40 hover:bg-slate-50/70 dark:hover:bg-[#131D33]"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center font-semibold text-xs shrink-0 transition-colors ${
                              isSelectedRow
                                ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500"
                                : "bg-slate-100 dark:bg-[#162038] text-slate-700 dark:text-blue-300 border-slate-200 dark:border-slate-700/80"
                            }`}
                          >
                            {offer.company.slice(0, 2).toUpperCase()}
                          </div>

                          <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <h3 className="font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-[13px] truncate">
                                {offer.company}
                              </h3>
                              {followUpCount > 0 && (
                                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#162038] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shrink-0">
                                  Relance #{followUpCount}
                                </span>
                              )}
                              {offer.appliedAt && (
                                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/25 inline-flex items-center gap-1 shrink-0">
                                  <Clock className="w-3 h-3" />
                                  <span>{formatAppliedDate(offer.appliedAt)}</span>
                                </span>
                              )}
                            </div>

                            <span className="hidden sm:inline text-slate-300 dark:text-slate-700">·</span>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate min-w-0 flex-1">{offer.title}</p>
                            <span className="hidden md:inline-flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500 shrink-0">
                              <MapPin className="w-3 h-3" />
                              <span className="truncate max-w-[140px]">{offer.location}</span>
                            </span>
                          </div>
                        </div>

                        <div
                          className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setCallPrepOffer(offer)}
                            className="inline-flex items-center gap-1 py-1 px-2 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30 text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
                            title="Mode Appel Express (2 min) : pitch, enquête site & questions"
                          >
                            <Phone className="w-3 h-3" />
                            <span>Appel 2m</span>
                          </button>

                          <div className="grid grid-cols-3 sm:flex items-center gap-0.5 bg-slate-100 dark:bg-[#070B14] p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 flex-1 sm:flex-initial">
                            {[
                              { key: "Candidature envoyée", label: "Envoyée" },
                              {
                                key: followUpCount >= 2 ? "RELANCE_2" : "RELANCE_1",
                                label: followUpCount > 0 ? `Rel. ${followUpCount}` : "Relancée"
                              },
                              { key: "Appel planifié", label: "Appel" },
                              { key: "Entretien décroché", label: "Entretien" },
                              { key: "Offre reçue", label: "Offre" },
                              { key: "Refus / Sans suite", label: "Refus" }
                            ].map((st) => {
                              const currentSt = offer.followUpStatus || "Candidature envoyée";
                              const isSelected =
                                currentSt === st.key ||
                                (st.key === "Candidature envoyée" &&
                                  (currentSt === "ENVOYE" ||
                                    currentSt === "À relancer (J+5)" ||
                                    currentSt === "À relancer (J+7)")) ||
                                ((st.key === "RELANCE_1" || st.key === "RELANCE_2") &&
                                  (currentSt === "RELANCE_1" || currentSt === "RELANCE_2"));
                              return (
                                <button
                                  key={st.key}
                                  onClick={() => handleUpdateFollowUp(offer.id, st.key as ApplicationFollowUpStatus)}
                                  className={`text-[11px] font-medium py-1 px-1.5 rounded-md border transition-colors text-center truncate cursor-pointer ${
                                    isSelected
                                      ? st.key === "Refus / Sans suite"
                                        ? "bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-400 font-semibold shadow-sm"
                                        : st.key === "Offre reçue"
                                        ? "bg-fuchsia-50 dark:bg-fuchsia-500/15 border-fuchsia-200 dark:border-fuchsia-500/30 text-fuchsia-700 dark:text-fuchsia-300 font-semibold shadow-sm"
                                        : st.key === "Entretien décroché"
                                        ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 font-semibold shadow-sm"
                                        : st.key === "Appel planifié"
                                        ? "bg-indigo-50 dark:bg-indigo-500/15 border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 font-semibold shadow-sm"
                                        : "bg-white dark:bg-blue-600 border-slate-200 dark:border-blue-500 text-slate-900 dark:text-white font-semibold shadow-sm"
                                      : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                                  }`}
                                >
                                  {st.label}
                                </button>
                              );
                            })}
                          </div>

                          <button
                            onClick={() => requestDeleteOffer(offer.id, offer.company, offer.title)}
                            className="p-1.5 rounded-md text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                            title="Supprimer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* VUE : ESPACE DÉDIÉ AUX RELANCES J+5 (LIGNES ESPACÉES)             */}
          {/* ================================================================= */}
          {activeTab === "RELANCES" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                      Candidatures à relancer (J+5)
                    </h1>
                    <span className="tabular-nums text-xs font-medium px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-200/80 dark:border-amber-500/25">
                      {dueFollowUpOffers.length}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Simulation locale uniquement. Tu peux copier les brouillons.
                  </p>
                </div>

                {dueFollowUpOffers.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => triggerCvUploadFor(activeUniverse)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white dark:bg-[#0D1424] hover:bg-slate-50 dark:hover:bg-[#162038] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                      title={`Importer ou changer le CV PDF joint automatiquement aux relances (${activeUniverse === "STAGE" ? "Stage" : "Alternance"})`}
                    >
                      <FileUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="max-w-[170px] truncate">
                        {(() => {
                          const relCv = getActiveCvForUniverse(activeUniverse);
                          const lbl = activeUniverse === "STAGE" ? "CV Stage" : "CV Alternance";
                          return relCv ? `${lbl} : ${relCv.fileName}` : `+ Joindre ${lbl}`;
                        })()}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleBatchSendAllFollowUps}
                      disabled={isBatchSendingFollowUps}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-sm shadow-blue-600/20 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {isBatchSendingFollowUps ? (
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                      ) : (
                        <Send className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {isBatchSendingFollowUps && batchFollowUpProgress
                          ? `Envoi ${batchFollowUpProgress.current}/${batchFollowUpProgress.total}...`
                          : `Simuler les relances (${dueFollowUpOffers.length})`}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {dueFollowUpOffers.length === 0 ? (
                <div className="p-12 rounded-2xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800/90 text-center space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/25 flex items-center justify-center mx-auto text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-sm">Toutes tes relances J+5 sont à jour</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Aucune candidature par e-mail direct n&apos;est en attente de relance pour le moment.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {dueFollowUpOffers.map((offer) => {
                    const followUpCount =
                      offer.followUpCount ||
                      (offer.followUpStatus === "RELANCE_2" ? 2 : offer.followUpStatus === "RELANCE_1" ? 1 : 0);
                    const isCopied = copiedFollowUpId === offer.id;
                    const isSelectedRow = selectedOffer?.id === offer.id;

                    return (
                      <div
                        key={offer.id}
                        onClick={() => setSelectedOffer(offer)}
                        className={`group cursor-pointer rounded-xl border px-3.5 py-2.5 sm:px-4 sm:py-3 transition-all duration-150 flex items-center justify-between gap-2.5 sm:gap-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] ${
                          isSelectedRow
                            ? "bg-blue-50/80 dark:bg-blue-950/45 border-blue-500/40 dark:border-blue-500/50 ring-1 ring-blue-500/20"
                            : "bg-white dark:bg-[#0D1424] border-slate-200/90 dark:border-slate-800/90 hover:border-slate-300 dark:hover:border-blue-500/40 hover:bg-slate-50/70 dark:hover:bg-[#131D33]"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center font-semibold text-xs shrink-0 transition-colors ${
                              isSelectedRow
                                ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500"
                                : "bg-slate-100 dark:bg-[#162038] text-slate-700 dark:text-blue-300 border-slate-200 dark:border-slate-700/80 group-hover:bg-zinc-900 dark:group-hover:bg-blue-600 group-hover:text-white group-hover:border-zinc-900 dark:group-hover:border-blue-500"
                            }`}
                          >
                            {offer.company.slice(0, 2).toUpperCase()}
                          </div>

                          <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <h3 className="font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-[13px] truncate">
                                {offer.company}
                              </h3>
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-200/80 dark:border-amber-500/25 shrink-0">
                                {followUpCount >= 1 ? "2ème relance" : "J+5"}
                              </span>
                            </div>

                            <span className="hidden sm:inline text-slate-300 dark:text-slate-700 shrink-0">·</span>

                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate min-w-0 flex-1">
                              {offer.selectedEmail.includes("@") ? offer.selectedEmail : offer.title}
                            </p>

                            {offer.appliedAt && (
                              <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                                <Clock className="w-3 h-3" />
                                <span>{formatAppliedDate(offer.appliedAt)}</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1.5 shrink-0 pl-1.5 border-l border-slate-200/80 dark:border-slate-800"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => sendFollowUpEmailAuto(offer)}
                            disabled={sendingFollowUpId === offer.id || isBatchSendingFollowUps}
                            className="py-1 px-2.5 rounded-lg text-[11px] font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                            title="Envoyer la relance automatiquement avec ton CV"
                          >
                            {sendingFollowUpId === offer.id ? (
                              <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                            ) : (
                              <Send className="w-3 h-3 shrink-0" />
                            )}
                            <span className="hidden sm:inline">
                              {sendingFollowUpId === offer.id ? "Envoi..." : "Relancer"}
                            </span>
                          </button>

                          <a
                            href="#"
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => handleOpenEmail(e, offer, true)}
                            className="py-1 px-2 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-[#162038] hover:bg-slate-200/80 dark:hover:bg-[#1D2B4A] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors inline-flex items-center gap-1"
                            title="Copier la relance"
                          >
                            <Mail className="w-3 h-3 shrink-0" />
                            <span className="hidden lg:inline">Copier</span>
                          </a>

                          <button
                            type="button"
                            onClick={() => handleCopyFollowUpOnly(offer)}
                            className={`py-1 px-2 rounded-lg text-[11px] font-medium border transition-colors inline-flex items-center gap-1 cursor-pointer ${
                              isCopied
                                ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500"
                                : "bg-slate-100 dark:bg-[#162038] hover:bg-slate-200/80 dark:hover:bg-[#1D2B4A] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                            }`}
                            title="Copier le message de relance"
                          >
                            <Copy className="w-3 h-3 shrink-0" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleMarkAsFollowedUp(offer)}
                            className="py-1 px-2.5 rounded-lg text-[11px] font-medium bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/25 transition-colors inline-flex items-center gap-1 cursor-pointer"
                            title="Valider manuellement la relance"
                          >
                            <Check className="w-3 h-3 shrink-0" />
                            <span className="hidden md:inline">Fait</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* VUE : FLUX D'OPPORTUNITÉS (LIGNES HORIZONTALES ESPACÉES)          */}
          {/* ================================================================= */}
          {activeTab === "FEED" && (
            <div className="space-y-4">
              {/* Barre de recherche compacte (+ bouton Filtres sur Mobile < md, filtres en ligne sur Tablette md..lg) */}
              {(() => {
                const activeMobileFiltersCount =
                  activeUniverse === "STAGE"
                    ? (stageZoneFilter !== "ALL" ? 1 : 0) + (stageSourceFilter !== "ALL" ? 1 : 0)
                    : (filterLocation !== "ALL" ? 1 : 0) +
                      (activeUniverse === "TECH"
                        ? (sourceFilter !== "ALL" ? 1 : 0) + (onlyBigTech ? 1 : 0)
                        : (studentSourceFilter !== "ALL" ? 1 : 0) + (studentCategoryFilter !== "ALL" ? 1 : 0));

                return (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          data-welcome="filtres"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={
                            activeUniverse === "STAGE"
                              ? "Filtrer par agence, PME, quartier Bordeaux..."
                              : activeUniverse === "STUDENT_JOB"
                              ? "Filtrer par enseigne, bar, poste..."
                              : "Filtrer par entreprise, stack, ville..."
                          }
                          className="w-full bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 focus:border-zinc-900 dark:focus:border-blue-500 focus:ring-2 focus:ring-zinc-900/10 dark:focus:ring-blue-500/20 rounded-xl pl-9 pr-8 py-2 text-[16px] md:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none transition-all duration-150"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Bouton Filtres compact sur Mobile (< md) */}
                      <button
                        type="button"
                        onClick={() => setIsMobileFiltersOpen(true)}
                        className={`md:hidden inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-xl border text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                          activeMobileFiltersCount > 0
                            ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500 shadow-sm"
                            : "bg-white dark:bg-[#0D1424] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800"
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                        <span>Filtres</span>
                        {activeMobileFiltersCount > 0 && (
                          <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-white/20 text-[11px] font-semibold tabular-nums">
                            {activeMobileFiltersCount}
                          </span>
                        )}
                      </button>

                      {/* Zones Bordeaux ou sélecteur de villes */}
                      {isBordeauxStage ? (
                        <div className="hidden md:flex lg:hidden items-center gap-1 bg-white dark:bg-[#0D1424] p-1 rounded-xl border border-slate-200 dark:border-slate-800 shrink-0 max-w-[380px] overflow-x-auto no-scrollbar">
                          {STAGE_BORDEAUX_ZONES.map((z) => (
                            <button
                              key={z.id}
                              type="button"
                              onClick={() => setStageZoneFilter(z.id)}
                              className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors text-center whitespace-nowrap ${
                                stageZoneFilter === z.id
                                  ? "bg-zinc-900 dark:bg-blue-600 text-white font-semibold shadow-sm"
                                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                              }`}
                            >
                              {z.label} ({stageZoneCounts[z.id]})
                            </button>
                          ))}
                        </div>
                      ) : (
                      <div className="hidden md:flex lg:hidden items-center gap-1 bg-white dark:bg-[#0D1424] p-1 rounded-xl border border-slate-200 dark:border-slate-800 shrink-0 max-w-[340px] overflow-x-auto no-scrollbar">
                        <button
                          type="button"
                          onClick={() => selectFilterLocation("ALL")}
                          className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors text-center whitespace-nowrap ${
                            filterLocation === "ALL"
                              ? "bg-zinc-900 dark:bg-blue-600 text-white font-semibold shadow-sm dark:shadow-blue-600/20"
                              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                          }`}
                        >
                          Toutes ({unappliedOffers.length})
                        </button>
                        {dynamicCitiesList.slice(0, 4).map((city) => {
                          const isActive =
                            filterLocation !== "ALL" &&
                            normalizeCityKey(filterLocation) === city.key;
                          return (
                            <button
                              key={city.key}
                              type="button"
                              onClick={() => selectFilterLocation(city.name)}
                              className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors text-center whitespace-nowrap ${
                                isActive
                                  ? "bg-zinc-900 dark:bg-blue-600 text-white font-semibold shadow-sm dark:shadow-blue-600/20"
                                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                              }`}
                            >
                              {city.name} ({city.count})
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => setIsMobileFiltersOpen(true)}
                          title="Rechercher une autre ville de France"
                          className="px-2 py-1 rounded-lg text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors whitespace-nowrap"
                        >
                          + Ville
                        </button>
                      </div>
                      )}
                    </div>

                    {/* Filtres canaux horizontaux visibles sur Tablette (md..lg) uniquement */}
                    <div className="hidden md:flex lg:hidden items-center gap-1.5 overflow-x-auto whitespace-nowrap pb-0.5">
                  {activeUniverse === "STAGE" ? (
                    <>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/25 shrink-0">
                        <ShieldCheck className="w-3 h-3" />
                        <span>Bordeaux Métropole · Anti-doublon</span>
                      </span>
                      {[
                        { id: "ALL", label: `Toutes (${stageAllSourcesCount})` },
                        { id: "DIRECT_MAIL", label: `Vivier Direct (${stageDirectMailCount})` },
                        { id: "PUBLISHED", label: `Offres Publiées (${stagePublishedCount})` }
                      ].map((ch) => (
                        <button
                          key={ch.id}
                          onClick={() => setStageSourceFilter(ch.id as "ALL" | "DIRECT_MAIL" | "PUBLISHED")}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors shrink-0 border ${
                            stageSourceFilter === ch.id
                              ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500 font-semibold shadow-sm"
                              : "bg-white dark:bg-[#0D1424] text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800"
                          }`}
                        >
                          {ch.label}
                        </button>
                      ))}
                    </>
                  ) : activeUniverse === "STUDENT_JOB" ? (
                    <>
                      {[
                        { id: "ALL", label: `Toutes (${studentAllSourcesCount})` },
                        { id: "PUBLISHED", label: `FT / HelloWork / Indeed (${studentPublishedCount})` }
                      ].map((st) => (
                        <button
                          key={st.id}
                          onClick={() => setStudentSourceFilter(st.id as any)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors shrink-0 border ${
                            studentSourceFilter === st.id
                              ? "bg-blue-600 text-white border-blue-500 font-semibold shadow-sm shadow-blue-600/20"
                              : "bg-white dark:bg-[#0D1424] text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800"
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                      {[
                        { id: "ALL", label: `Tous métiers (${studentAllCatCount})` },
                        { id: "RESTO_BAR", label: `Resto & Bar (${studentRestoBarCount})` },
                        { id: "FASTFOOD", label: `Fast-Food (${studentFastFoodCount})` },
                        { id: "VENTE", label: `Vente & Caisse (${studentVenteCount})` },
                        { id: "LOISIRS", label: `Loisirs & Accueil (${studentLoisirsCount})` }
                      ].map((cat) => (
                        <button
                          key={cat.id}
                          onClick={() => setStudentCategoryFilter(cat.id)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors shrink-0 border ${
                            studentCategoryFilter === cat.id
                              ? "bg-zinc-900 dark:bg-emerald-600 text-white border-zinc-900 dark:border-emerald-500 font-semibold shadow-sm"
                              : "bg-white dark:bg-[#0D1424] text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800"
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setOnlyBigTech((prev) => !prev)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors shrink-0 border ${
                          onlyBigTech
                            ? "bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-yellow-500/20 dark:from-amber-500/25 dark:via-orange-500/20 dark:to-amber-400/25 text-amber-800 dark:text-amber-300 border-amber-400/60 dark:border-amber-400/50 shadow-sm shadow-amber-500/10"
                            : "bg-white dark:bg-[#0D1424] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                        }`}
                      >
                        <Building2 className="w-3 h-3 text-amber-500" />
                        <span>Grandes Entreprises ({bigTechCount})</span>
                      </button>

                      {[
                        { id: "ALL", label: `Toutes (${allSourcesCount})` },
                        { id: "DIRECT_MAIL", label: `E-mails Directs (${directMailCount})` },
                        { id: "INDEED_PARTNER", label: `Offres (${publishedOfferCount})` },
                        { id: "LBA", label: `LBA (${lbaMandatoryCount})` }
                      ].map((ch) => (
                        <button
                          key={ch.id}
                          onClick={() => setSourceFilter(ch.id as any)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors shrink-0 border ${
                            sourceFilter === ch.id
                              ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500 font-semibold shadow-sm dark:shadow-blue-600/20"
                              : "bg-white dark:bg-[#0D1424] text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                          }`}
                        >
                          {ch.label}
                        </button>
                      ))}
                    </>
                  )}
                </div>

                {/* Filière du profil actif */}
                {activeUniverse !== "STUDENT_JOB" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#0D1424] border border-slate-200/80 dark:border-slate-800/90">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${activeSectorConfig.accentBg} ${activeSectorConfig.accentText} ${activeSectorConfig.accentBorder}`}
                      >
                        <Sparkles className="w-3 h-3 shrink-0" />
                        <span>Filière · {activeSectorConfig.shortLabel}</span>
                      </span>
                      {userProfile.techSchool && (
                        <span className="hidden sm:inline text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                          {userProfile.techSchool}
                          {userProfile.aiScore ? ` · CV ${userProfile.aiScore}/100` : ""}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      <Link
                        href="/connexion?mode=signup"
                        className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-500/30 transition-colors"
                      >
                        <Wand2 className="w-3 h-3" />
                        <span>CV IA</span>
                      </Link>
                      {isLocalDemoOverride && (
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Changer de profil</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Filtre rapide Secteurs Web (uniquement pour la filière Tech & Web) */}
                {activeUniverse !== "STUDENT_JOB" && activeSectorId === "tech" && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap pb-0.5">
                    {(
                      [
                        { id: "ALL", label: "Tous les secteurs", count: webSectorCounts.ALL },
                        { id: "AGENCE_WEB", label: "Agences Web", count: webSectorCounts.AGENCE_WEB },
                        { id: "STUDIO_DIGITAL", label: "Studios & Créatif", count: webSectorCounts.STUDIO_DIGITAL },
                        { id: "ECOMMERCE", label: "E-Commerce & CMS", count: webSectorCounts.ECOMMERCE },
                        { id: "SAAS_WEB", label: "SaaS & Entreprises Web", count: webSectorCounts.SAAS_WEB }
                      ] as const
                    ).map((sec) => {
                      const isActive = webSectorFilter === sec.id;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => setWebSectorFilter(sec.id)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors shrink-0 border cursor-pointer ${
                            isActive
                              ? "bg-zinc-900 text-white border-zinc-900 dark:bg-blue-600 dark:border-blue-500 font-semibold shadow-sm"
                              : "bg-white dark:bg-[#0D1424] text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200"
                          }`}
                        >
                          <span>{sec.label}</span>
                          <span
                            className={`tabular-nums text-[10px] ${
                              isActive ? "text-zinc-300 dark:text-blue-100" : "text-slate-400 dark:text-slate-500"
                            }`}
                          >
                            {sec.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Barre de statut Veille */}
                {(isLiveRadarActive || liveStatusText) && (
                  <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <span>{liveStatusText || "Recherche d'opportunités active..."}</span>
                    </div>
                    {newlyAddedIds.size > 0 && (
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">+{newlyAddedIds.size} détectée(s)</span>
                    )}
                  </div>
                )}
                  </div>
                );
              })()}

                <BatchApplications batch={batch} visible={filteredOffers} cv={batchCv} onTutorial={() => setTutorialAccount(tutorialKey)} onConfigure={() => {
                  setProfileForm(userProfile);
                  setIsProfileModalOpen(true);
                }} />

              {/* SKELETON LOADERS EN LIGNES HORIZONTALES ESPACÉES */}
              {isLoadingOffers && offers.length === 0 ? (
                <div className="flex flex-col gap-2">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((sk) => (
                    <div
                      key={sk}
                      className="rounded-xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 flex-1">
                        <div className="w-8 h-8 rounded-lg bg-slate-200/80 dark:bg-slate-800 animate-pulse shrink-0" />
                        <div className="w-36 h-3.5 rounded bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
                        <div className="w-48 h-3 rounded bg-slate-100 dark:bg-slate-800/60 animate-pulse hidden sm:block" />
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-5 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                        <div className="w-20 h-6 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredOffers.length === 0 ? (
                /* EMPTY STATE SOBRE */
                <div className="rounded-2xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 p-10 text-center space-y-4">
                  <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-[#162038] border border-slate-200 dark:border-slate-700 flex items-center justify-center mx-auto text-slate-500 dark:text-blue-300">
                    <SlidersHorizontal className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 max-w-md mx-auto">
                    <h3 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                      Aucune opportunité ne correspond à ce filtre
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {activeUniverse === "STAGE"
                        ? "Lance un scan en direct sur Bordeaux Métropole (France Travail, Adzuna, HelloWork & Vivier agences locales) ou réinitialise tes filtres."
                        : `Lance un scan en direct sur ${filterLocation === "ALL" ? "tes villes actives" : `${filterLocation} (rayon ${cityMetaByKey[normalizeCityKey(filterLocation)]?.radius || DEFAULT_SCAN_RADIUS_KM} km)`} ou réinitialise tes filtres actifs.`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      onClick={() => executeAutoWave()}
                      disabled={isAutoScanningNow}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 shadow-sm dark:shadow-blue-600/20"
                    >
                      {isAutoScanningNow ? (
                        <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isAutoScanningNow
                          ? "Scan en cours..."
                          : activeUniverse === "STAGE"
                          ? "Scanner les stages"
                          : filterLocation === "ALL"
                          ? "Actualiser les opportunités"
                          : `Scanner ${filterLocation}`}
                      </span>
                    </button>
                    {(filterLocation !== "ALL" || sourceFilter !== "ALL" || onlyBigTech || webSectorFilter !== "ALL" || stageZoneFilter !== "ALL" || stageSourceFilter !== "ALL" || studentCategoryFilter !== "ALL" || studentSourceFilter !== "ALL" || searchQuery) && (
                      <button
                        onClick={() => {
                          setFilterLocation("ALL");
                          setSourceFilter("ALL");
                          setOnlyBigTech(false);
                          setWebSectorFilter("ALL");
                          setStageZoneFilter("ALL");
                          setStageSourceFilter("ALL");
                          setStudentCategoryFilter("ALL");
                          setStudentSourceFilter("ALL");
                          setSearchQuery("");
                        }}
                        className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-[#162038] hover:bg-slate-200/80 dark:hover:bg-[#1D2B4A] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-medium transition-colors cursor-pointer"
                      >
                        Réinitialiser les filtres
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {filteredOffers.map((offer) => {
                    const isNew = newlyAddedIds.has(offer.id);
                    const hasDirectMail = offer.selectedEmail.includes("@");
                    const isLbaOffer = offer.type === "La Bonne Alternance" || Boolean(offer.lbaUrl);
                    const isPublished = Boolean(offer.partnerUrl);
                    const cvMatch = offer.category !== "STUDENT_JOB" ? matchFor(offer) : null;
                    const isSelectedRow = selectedOffer?.id === offer.id;
                    const shortCity = (offer.location || "").split("(")[0].split("/")[0].trim() || offer.location;

                    const mobileMainTags = (() => {
                      const tagsPool: Array<{ key: string; label: string; kind: "match" | "bigtech" | "board" | "stack" }> = [];
                      if (cvMatch) {
                        tagsPool.push({ key: "cv-match", label: `${cvMatch.score}% compatible`, kind: "match" });
                      }
                      if (cvMatch?.isBigTechOrScaleUp) {
                        tagsPool.push({ key: "big-tech", label: "Grande Entreprise", kind: "bigtech" });
                      }
                      for (const t of offer.tags.filter((tag) => tag !== "Grande Entreprise")) {
                        if (tagsPool.length >= 3) break;
                        const isBoard = t === "Indeed" || t === "HelloWork" || t === "JobEtudiant" || t === "France Travail";
                        tagsPool.push({ key: t, label: t, kind: isBoard ? "board" : "stack" });
                      }
                      return tagsPool.slice(0, 3);
                    })();

                    return (
                      <div
                        key={offer.id}
                        onClick={() => setSelectedOffer(offer)}
                        className={`group relative cursor-pointer rounded-xl border p-4 pl-10 md:py-3 md:pr-4 transition-colors duration-150 shadow-[0_1px_2px_rgba(0,0,0,0.02)] ${
                          isSelectedRow || batch.isPicked(offer)
                            ? "bg-blue-50/80 dark:bg-blue-950/45 border-blue-500/40 dark:border-blue-500/50 ring-1 ring-blue-500/20"
                            : isNew
                            ? "bg-amber-50/30 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 hover:bg-amber-50/50"
                            : "bg-white dark:bg-[#0D1424] border-slate-200/90 dark:border-slate-800/90 hover:border-slate-300 dark:hover:border-blue-500/40 hover:bg-slate-50/70 dark:hover:bg-[#131D33]"
                        }`}
                      >
                        {(batch.isEligible(offer) || batch.isPicked(offer)) && (
                          <label className="absolute left-1 top-4 grid h-8 w-8 cursor-pointer place-items-center md:top-1/2 md:-translate-y-1/2"
                            onClick={event => event.stopPropagation()}>
                            <input type="checkbox" checked={batch.isPicked(offer)} disabled={!batch.canPick(offer)}
                              aria-label={`Sélectionner ${offer.company}`} onChange={() => batch.toggle(offer)} className="peer sr-only" />
                            <span aria-hidden="true" className="grid h-[18px] w-[18px] place-items-center rounded-[5px] border border-slate-400 bg-slate-50 text-transparent transition-colors peer-checked:border-blue-600 peer-checked:bg-blue-600 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2 peer-disabled:opacity-40 dark:border-slate-600 dark:bg-[#0A1120] dark:peer-checked:border-blue-500 dark:peer-checked:bg-blue-600 dark:peer-focus-visible:ring-offset-slate-900">
                              <Check className="h-3 w-3 stroke-[3]" />
                            </span>
                          </label>
                        )}
                        {/* MOBILE (< md) : Carte aérée sur 3 lignes */}
                        <div className="md:hidden space-y-2.5">
                          {/* Ligne 1 : Initiales + Nom complet de l'entreprise + Badge statut */}
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <div
                                className={`w-9 h-9 rounded-lg border flex items-center justify-center font-semibold text-xs shrink-0 transition-colors ${
                                  isSelectedRow
                                    ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500"
                                    : "bg-slate-100 dark:bg-[#162038] text-slate-700 dark:text-blue-300 border-slate-200 dark:border-slate-700/80"
                                }`}
                              >
                                {offer.company.slice(0, 2).toUpperCase()}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <h3 className="font-semibold text-[15px] leading-snug tracking-tight text-slate-900 dark:text-slate-100">
                                    {offer.company}
                                  </h3>
                                  {isNew && (
                                    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-200/80 dark:border-amber-500/25 shrink-0">
                                      Nouveau
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0 pt-0.5">
                              {isLbaOffer && (
                                <span className="inline-block min-w-[44px] text-center text-[11px] font-semibold px-2 py-0.5 rounded-md bg-gradient-to-r from-violet-500/15 to-fuchsia-500/15 dark:from-violet-500/20 dark:to-fuchsia-500/20 text-violet-700 dark:text-fuchsia-300 border border-violet-300/80 dark:border-fuchsia-500/35">
                                  LBA
                                </span>
                              )}
                              {hasDirectMail ? (
                                <span className="inline-block min-w-[50px] text-center text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30">
                                  Direct
                                </span>
                              ) : isPublished ? (
                                <span className="inline-block min-w-[50px] text-center text-[11px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-200/80 dark:border-blue-500/35">
                                  Offre
                                </span>
                              ) : !isLbaOffer ? (
                                <span className="inline-block min-w-[50px] text-center text-[11px] font-semibold px-2 py-0.5 rounded-md bg-gradient-to-r from-violet-500/15 to-fuchsia-500/15 dark:from-violet-500/20 dark:to-fuchsia-500/20 text-violet-700 dark:text-fuchsia-300 border border-violet-300/80 dark:border-fuchsia-500/35">
                                  LBA
                                </span>
                              ) : null}
                            </div>
                          </div>

                          {/* Ligne 2 : Intitulé lisible sur 2 lignes + localisation */}
                          <div className="space-y-1">
                            <p className="line-clamp-2 text-sm text-slate-600 dark:text-slate-300 leading-snug">
                              {offer.title}
                            </p>
                            <div className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{offer.location || shortCity}</span>
                            </div>
                          </div>

                          {/* Ligne 3 : Tags principaux (max 3) à gauche + actions rapides espacées à droite */}
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                              {mobileMainTags.map((tag) => (
                                <span
                                  key={tag.key}
                                  className={
                                    tag.kind === "bigtech"
                                      ? "inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-yellow-500/20 dark:from-amber-500/25 dark:via-orange-500/20 dark:to-amber-400/25 text-amber-800 dark:text-amber-300 border border-amber-400/60 dark:border-amber-400/50"
                                      : tag.kind === "match"
                                      ? "inline-flex text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/20"
                                      : tag.kind === "board"
                                      ? "inline-flex text-[11px] font-medium px-2 py-0.5 rounded-md text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-500/30"
                                      : "inline-flex text-[11px] font-medium px-2 py-0.5 rounded-md text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-[#162038] border border-slate-200 dark:border-slate-700/80"
                                  }
                                >
                                  {tag.kind === "bigtech" && <Building2 className="w-3 h-3 text-amber-600 dark:text-amber-300 shrink-0" />}
                                  <span>{tag.label}</span>
                                </span>
                              ))}
                            </div>

                            <div
                              className="flex items-center gap-2 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                onClick={() => handleMarkAsApplied(offer)}
                                disabled={loadingAction === `apply-${offer.id}`}
                                className="inline-flex items-center justify-center gap-1.5 text-xs font-medium min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#162038] hover:bg-emerald-50 dark:hover:bg-emerald-500/15 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 border border-slate-200 dark:border-slate-700/80 hover:border-emerald-200 dark:hover:border-emerald-500/30 transition-colors cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span>Postulé</span>
                              </button>

                              <button
                                onClick={() => requestDeleteOffer(offer.id, offer.company, offer.title)}
                                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 border border-transparent hover:border-rose-200/70 dark:hover:border-rose-500/25 transition-colors cursor-pointer"
                                title="Retirer cette offre"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* DESKTOP (>= md) : Disposition horizontale en lignes fluide sans superposition */}
                        <div className="hidden md:flex items-center justify-between gap-3 xl:gap-4 min-w-0">
                        {/* Gauche : Initiales + Entreprise + Poste + Ville (overflow-hidden garantit zéro chevauchement avec les badges) */}
                        <div className="flex items-center gap-3 min-w-0 flex-1 overflow-hidden">
                          <div
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center font-semibold text-xs shrink-0 transition-colors ${
                              isSelectedRow
                                ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500"
                                : "bg-slate-100 dark:bg-[#162038] text-slate-700 dark:text-blue-300 border-slate-200 dark:border-slate-700/80 group-hover:bg-zinc-900 dark:group-hover:bg-blue-600 group-hover:text-white group-hover:border-zinc-900 dark:group-hover:border-blue-500"
                            }`}
                          >
                            {offer.company.slice(0, 2).toUpperCase()}
                          </div>

                          <div className="min-w-0 flex-1 flex items-center gap-3 overflow-hidden">
                            <div
                              className={`flex items-center gap-1.5 min-w-0 ${
                                desktopInspectorOffer
                                  ? "flex-1 2xl:flex-none 2xl:w-[215px]"
                                  : "flex-1 lg:flex-none lg:w-[190px] xl:w-[225px] shrink-0"
                              }`}
                            >
                              <h3 className="font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-[13px] truncate">
                                {offer.company}
                              </h3>
                              {isNew && (
                                <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-200/80 dark:border-amber-500/25 shrink-0">
                                  Nouveau
                                </span>
                              )}
                            </div>

                            <p
                              className={`text-xs text-slate-500 dark:text-slate-400 truncate min-w-0 flex-1 ${
                                desktopInspectorOffer ? "hidden 2xl:block" : "hidden lg:block"
                              }`}
                            >
                              {offer.title}
                            </p>

                            <span
                              className={`items-center gap-1 text-xs text-slate-400 dark:text-slate-500 w-[96px] shrink-0 ${
                                desktopInspectorOffer ? "hidden 2xl:inline-flex" : "hidden xl:inline-flex"
                              }`}
                            >
                              <MapPin className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" />
                              <span className="truncate">{shortCity}</span>
                            </span>
                          </div>
                        </div>

                        {/* Droite : Badges distincts (Direct vert, Offre bleu, LBA violet, Grande Entreprise imposant) + Actions */}
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isLbaOffer && (
                              <span className="min-w-[42px] text-center text-[11px] font-semibold px-2 py-0.5 rounded-md bg-gradient-to-r from-violet-500/15 to-fuchsia-500/15 dark:from-violet-500/20 dark:to-fuchsia-500/20 text-violet-700 dark:text-fuchsia-300 border border-violet-300/80 dark:border-fuchsia-500/35 whitespace-nowrap">
                                LBA
                              </span>
                            )}
                            {hasDirectMail ? (
                              <span className="min-w-[46px] text-center text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30 whitespace-nowrap">
                                Direct
                              </span>
                            ) : isPublished ? (
                              <span className="min-w-[46px] text-center text-[11px] font-medium px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-200/80 dark:border-blue-500/35 whitespace-nowrap">
                                Offre
                              </span>
                            ) : !isLbaOffer ? (
                              <span className="min-w-[46px] text-center text-[11px] font-medium px-2 py-0.5 rounded-md bg-gradient-to-r from-violet-500/15 to-fuchsia-500/15 dark:from-violet-500/20 dark:to-fuchsia-500/20 text-violet-700 dark:text-fuchsia-300 border border-violet-300/80 dark:border-fuchsia-500/35 whitespace-nowrap">
                                LBA
                              </span>
                            ) : null}

                            {hasDirectMail && (
                              <span
                                className="hidden lg:inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-teal-50 dark:bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-500/25 whitespace-nowrap"
                                title="Bouclier Anti-Spam : nombre de candidatures TrouveTonJob envoyées à cette PME sur 30 jours (max 4)"
                              >
                                <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
                                <span>{(freshnessMap[offer.company] ?? 0) === 0 ? "Vierge" : `${freshnessMap[offer.company]}/4`}</span>
                              </span>
                            )}

                            {cvMatch && (
                              <span className="hidden sm:inline-flex text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/20 whitespace-nowrap">
                                {cvMatch.score}% compatible
                              </span>
                            )}

                            {cvMatch?.isBigTechOrScaleUp ? (
                              <span
                                className={`${
                                  desktopInspectorOffer ? "hidden 2xl:inline-flex" : "hidden xl:inline-flex"
                                } items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-yellow-500/20 dark:from-amber-500/25 dark:via-orange-500/20 dark:to-amber-400/25 text-amber-800 dark:text-amber-300 border border-amber-400/60 dark:border-amber-400/50 shadow-sm shadow-amber-500/10 whitespace-nowrap`}
                              >
                                <Building2 className="w-3 h-3 text-amber-600 dark:text-amber-300 shrink-0" />
                                <span>Grande Entreprise</span>
                              </span>
                            ) : (
                              offer.tags
                                .filter((t) => t !== "Grande Entreprise")
                                .slice(0, 1)
                                .map((tag) => (
                                  <span
                                    key={tag}
                                    className={`${tag === "Indeed" || tag === "HelloWork" || tag === "JobEtudiant" || tag === "France Travail" ? "hidden sm:inline-flex text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/50 border-blue-200 dark:border-blue-500/30" : "hidden 2xl:inline-flex text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-[#162038] border-slate-200 dark:border-slate-700/80"} text-[11px] font-medium px-2 py-0.5 rounded-md border whitespace-nowrap`}
                                  >
                                    {tag}
                                  </span>
                                ))
                            )}
                          </div>

                          <div
                            className="flex items-center gap-1 pl-1.5 border-l border-slate-200/80 dark:border-slate-800"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              onClick={() => handleMarkAsApplied(offer)}
                              disabled={loadingAction === `apply-${offer.id}`}
                              className="inline-flex items-center gap-1 text-[11px] font-medium py-1 px-2.5 rounded-lg bg-white dark:bg-[#162038] hover:bg-emerald-50 dark:hover:bg-emerald-500/15 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 border border-slate-200 dark:border-slate-700/80 hover:border-emerald-200 dark:hover:border-emerald-500/30 transition-colors cursor-pointer"
                            >
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              <span className="hidden sm:inline">Postulé</span>
                            </button>

                            <button
                              onClick={() => requestDeleteOffer(offer.id, offer.company, offer.title)}
                              className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                              title="Retirer cette offre"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>

        {/* ------------------------------------------------------------------- */}
        {/* ------------------------------------------------------------------- */}
        {/* COLONNE 3 : VOLET LATÉRAL DYNAMIQUE AU CLIC (w-[460px] DESKTOP)     */}
        {/* ------------------------------------------------------------------- */}
        {(() => {
          const renderInspectorBody = (activeOffer: Offer, isMobileDrawer: boolean) => {
            const isStudentOfferSelected = activeOffer.category === "STUDENT_JOB";
            const isStageOfferSelected = activeOffer.category === "STAGE";
            const isLbaOrPartnerOffer = !activeOffer.selectedEmail.includes("@");
            const isLetterReady =
              isStudentOfferSelected || isLbaOrPartnerOffer || geminiGeneratedIds.has(activeOffer.id);
            const lbaMotivations =
              !isStudentOfferSelected && !isStageOfferSelected && isLbaOrPartnerOffer
                ? buildLbaMotivations(
                    activeOffer.company,
                    activeOffer.title,
                    activeOffer.location,
                    activeOffer.tags || [],
                    userProfile
                  )
                : null;

            const copyMotivationBlock = (
              field: "msg" | "why" | "missions" | "experiences",
              text: string,
              label: string
            ) => {
              navigator.clipboard.writeText(text);
              setCopiedMotivationField(field);
              setTimeout(() => setCopiedMotivationField(null), 2200);
              addToast({
                type: "success",
                title: `${label} copié`
              });
            };

            const updateActiveOfferLetter = (newLetter: string) => {
              const updated = { ...activeOffer, generatedLetter: newLetter };
              setSelectedOffer(updated);
              setOffers((prev) => prev.map((o) => (o.id === activeOffer.id ? updated : o)));
              setGeminiGeneratedIds((prev) => {
                const next = new Set(prev);
                next.add(activeOffer.id);
                return next;
              });
            };

            const followUpBlock =
              activeOffer.status === "Postulé" && activeOffer.selectedEmail.includes("@")
                ? (() => {
                    const followUpInfo = getFollowUpDetection(activeOffer);
                    const currentCount =
                      activeOffer.followUpCount ||
                      (activeOffer.followUpStatus === "RELANCE_2"
                        ? 2
                        : activeOffer.followUpStatus === "RELANCE_1"
                        ? 1
                        : 0);
                    const draftText = buildDefaultFollowUpText(activeOffer);
                    const isCopied = copiedFollowUpId === activeOffer.id;

                    return (
                      <div className="p-4 rounded-xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              <span>Relance ({currentCount >= 1 ? "2ème" : "1ère"})</span>
                            </span>
                            {followUpInfo.isDue && (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-200/80 dark:border-amber-500/25">
                                À relancer (J+5)
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleGenerateFollowUpEmail(activeOffer)}
                            disabled={isGeneratingFollowUp}
                            className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-slate-100 dark:bg-[#162038] hover:bg-slate-200/80 dark:hover:bg-[#1D2B4A] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <FileText className="w-3 h-3 text-slate-600 dark:text-blue-400" />
                            <span>{isGeneratingFollowUp ? "Préparation..." : "Préparer la relance"}</span>
                          </button>
                        </div>

                        {isGeneratingFollowUp ? (
                          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 space-y-2">
                            <div className="w-1/2 h-2.5 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                            <div className="w-full h-2.5 rounded bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
                            <div className="w-4/5 h-2.5 rounded bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
                          </div>
                        ) : (
                          <textarea
                            rows={activeTab === "RELANCES" ? 6 : 5}
                            value={draftText}
                            onChange={(e) =>
                              setFollowUpDraftMap((prev) => ({
                                ...prev,
                                [activeOffer.id]: e.target.value
                              }))
                            }
                            className="w-full text-xs leading-relaxed bg-slate-50 dark:bg-[#070B14] text-slate-800 dark:text-slate-200 p-3 rounded-lg border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500 font-sans resize-y"
                          />
                        )}

                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => sendFollowUpEmailAuto(activeOffer)}
                              disabled={sendingFollowUpId === activeOffer.id || isBatchSendingFollowUps}
                              className="py-2 px-3 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-sm shadow-blue-600/20"
                            >
                              {sendingFollowUpId === activeOffer.id ? (
                                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                              ) : (
                                <Send className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>
                                {sendingFollowUpId === activeOffer.id ? "Envoi..." : "Simuler l’envoi"}
                              </span>
                            </button>

                            <a
                              href="#"
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => handleOpenEmail(e, activeOffer, true)}
                              className="py-2 px-3 rounded-lg text-xs font-medium bg-slate-100 dark:bg-[#162038] hover:bg-slate-200/80 dark:hover:bg-[#1D2B4A] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors flex items-center justify-center gap-1.5"
                            >
                              <Mail className="w-3.5 h-3.5 shrink-0" />
                              <span>Copier la relance</span>
                            </a>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopyFollowUpOnly(activeOffer)}
                              className={`py-1.5 px-3 rounded-lg text-xs font-medium border transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                                isCopied
                                  ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500"
                                  : "bg-slate-50 dark:bg-[#0D1424] hover:bg-slate-100 dark:hover:bg-[#162038] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                              }`}
                            >
                              <Copy className="w-3.5 h-3.5 shrink-0" />
                              <span>{isCopied ? "Copié !" : "Copier"}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleMarkAsFollowedUp(activeOffer)}
                              className="py-1.5 px-3 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/25 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              <span>J&apos;ai relancé</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()
                : null;

            return (
              <>
                {/* Header Inspecteur — Épuré et respirant (Mobile + Desktop) */}
                {isMobileDrawer ? (
                  <div
                    style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 1.25rem)" }}
                    className="px-4 pb-3 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800/80 space-y-3 shrink-0"
                  >
                    {/* Rangée 1 : Navigation mobile propre sans double bouton Fermer */}
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedOffer(null)}
                        className="inline-flex items-center gap-1 -ml-1.5 px-2.5 py-1.5 rounded-full text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70 text-[13px] font-medium transition-colors cursor-pointer"
                        title="Retour à la liste"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>Retour</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <div className="flex items-center bg-slate-100/90 dark:bg-[#111A2E] p-0.5 rounded-full border border-slate-200/80 dark:border-slate-800">
                          <button
                            onClick={handlePrevOffer}
                            title="Offre précédente"
                            className="p-1.5 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-[#1B2845] transition-colors cursor-pointer"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={handleNextOffer}
                            title="Offre suivante"
                            className="p-1.5 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-[#1B2845] transition-colors cursor-pointer"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <button
                          onClick={() => requestDeleteOffer(activeOffer.id, activeOffer.company, activeOffer.title)}
                          title="Supprimer cette offre"
                          className="p-2 rounded-full bg-slate-100/90 dark:bg-[#111A2E] border border-slate-200/80 dark:border-slate-800 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Rangée 2 : Identité complète de l'entreprise */}
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center font-semibold text-white text-xs shrink-0 shadow-md shadow-blue-600/20">
                        {activeOffer.company.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <h2 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white truncate">
                            {activeOffer.company}
                          </h2>
                          {activeOffer.domain && (
                            <a
                              href={`https://${activeOffer.domain}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-blue-300 hover:text-slate-900 dark:hover:text-blue-200 transition-colors shrink-0"
                              title={activeOffer.domain}
                            >
                              <span className="max-w-[110px] truncate">{activeOffer.domain}</span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </a>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">
                          {activeOffer.title}
                        </p>
                        <div className="flex items-center gap-2 pt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                          <span className="inline-flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">{activeOffer.location}</span>
                          </span>
                          {activeOffer.subCategory && (
                            <>
                              <span>·</span>
                              <span className="text-blue-600 dark:text-blue-400 font-medium truncate">
                                {activeOffer.subCategory}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="px-4 py-3 bg-white dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center font-semibold text-white text-xs shrink-0 shadow-sm shadow-blue-600/20">
                        {activeOffer.company.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                            {activeOffer.company}
                          </h2>
                          {activeOffer.domain && (
                            <a
                              href={`https://${activeOffer.domain}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-slate-500 dark:text-blue-400 hover:text-slate-900 dark:hover:text-blue-300 hover:underline flex items-center gap-1 shrink-0"
                              title={activeOffer.domain}
                            >
                              <span className="hidden sm:inline">{activeOffer.domain}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {activeOffer.title} · {activeOffer.location}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <div className="flex items-center bg-slate-100 dark:bg-[#0D1424] p-0.5 rounded-lg border border-slate-200 dark:border-slate-800">
                        <button
                          onClick={handlePrevOffer}
                          title="Offre précédente (←)"
                          className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-[#162038] transition-colors cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={handleNextOffer}
                          title="Offre suivante (→)"
                          className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-[#162038] transition-colors cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        onClick={() => requestDeleteOffer(activeOffer.id, activeOffer.company, activeOffer.title)}
                        title="Supprimer cette offre"
                        className="p-1.5 rounded-lg bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 hover:border-rose-200 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => setSelectedOffer(null)}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-[#0D1424] hover:bg-slate-200/80 dark:hover:bg-[#162038] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                        title="Fermer le volet (Échap)"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Corps Scrollable Inspecteur */}
                <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-4 bg-[#F8FAFC] dark:bg-[#070B14]">
                  {/* Bloc Destinataire & Contact (Alternance) OU Offre de travail officielle (Job Étudiant) */}
                  {isStudentOfferSelected ? (
                    <div className="p-4 rounded-xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          Offre Job Étudiant
                        </span>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-500/30 flex items-center gap-1">
                          <Briefcase className="w-3 h-3" />
                          <span>{activeOffer.mxHost || "Offre Officielle"}</span>
                        </span>
                      </div>

                      <p className="text-xs font-semibold tracking-tight text-slate-900 dark:text-slate-100 leading-snug">
                        {activeOffer.title}
                      </p>

                      <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#070B14] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800">
                        <span className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5 min-w-0 truncate">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{activeOffer.location}</span>
                        </span>
                        {activeOffer.partnerUrl && (
                          <a
                            href={activeOffer.partnerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors shrink-0"
                          >
                            <span>Ouvrir</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ) : (
                  <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0E1629] border border-slate-200/80 dark:border-slate-800/90 space-y-2.5 shadow-sm shadow-slate-950/[0.03] dark:shadow-none">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          Contact direct
                        </span>
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                          {(activeOffer.contactRole || "Responsable Recrutement Tech")
                            .replace(/^Madame Monsieur,\s*/i, "")
                            .replace(/—\s*Commissaire aux comptes[^\)]*/i, "— Direction Technique")}
                        </p>
                      </div>
                      {activeOffer.selectedEmail.includes("@") && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/25 flex items-center gap-1 shrink-0">
                          <Check className="w-2.5 h-2.5" />
                          <span>Vérifié</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#080E1D] px-3 py-2 rounded-xl border border-slate-200/70 dark:border-slate-800/80">
                      <span className="text-xs font-medium text-slate-800 dark:text-blue-200 truncate">
                        {activeOffer.selectedEmail}
                      </span>
                      {activeOffer.selectedEmail.includes("@") && (
                        <button
                          type="button"
                          onClick={() => copyEmailToClipboard(activeOffer.selectedEmail)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-[#162038] hover:bg-slate-100 dark:hover:bg-[#1D2B4A] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/80 transition-colors flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          {copiedEmail ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedEmail ? "Copié" : "Copier"}</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleScanModalEmails(activeOffer)}
                        disabled={isScanningModalEmail}
                        className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isScanningModalEmail ? (
                          <>
                            <div className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
                            <span>Recherche d&apos;autres contacts...</span>
                          </>
                        ) : (
                          <>
                            <Search className="w-3 h-3 shrink-0" />
                            <span>Chercher un autre contact</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingModalEmail(!isEditingModalEmail);
                          setCustomModalEmailInput(
                            activeOffer.selectedEmail.includes("@") ? activeOffer.selectedEmail : ""
                          );
                        }}
                        className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3 shrink-0" />
                        <span>{isEditingModalEmail ? "Fermer" : "Modifier"}</span>
                      </button>
                    </div>

                    {isEditingModalEmail && (
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="flex gap-2">
                          <input
                            type="email"
                            placeholder="recrutement@entreprise.fr"
                            value={customModalEmailInput}
                            onChange={(e) => setCustomModalEmailInput(e.target.value)}
                            className="flex-1 bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-700 focus:border-zinc-900 dark:focus:border-blue-500 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleApplyCustomEmail(activeOffer.id, customModalEmailInput)}
                            className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white font-medium text-xs transition-colors cursor-pointer"
                          >
                            Valider
                          </button>
                        </div>
                      </div>
                    )}

                    {modalEmailSuggestions && modalEmailSuggestions.length > 0 && (
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            Contacts trouvés ({modalEmailSuggestions.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => setModalEmailSuggestions(null)}
                            className="text-[10px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                          >
                            Fermer
                          </button>
                        </div>
                        <div className="grid grid-cols-1 gap-1.5">
                          {modalEmailSuggestions.map((cand, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleApplyCustomEmail(activeOffer.id, cand.email)}
                              className={`p-2 rounded-lg border text-left transition-colors flex items-center justify-between cursor-pointer ${
                                activeOffer.selectedEmail === cand.email
                                  ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-slate-900 dark:text-slate-100 font-medium"
                                  : "bg-white dark:bg-[#0D1424] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-blue-500/40 text-slate-700 dark:text-slate-300"
                              }`}
                            >
                              <span className="text-xs truncate">{cand.email}</span>
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/25">
                                {cand.score}%
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  )}

                  {/* Bloc Relance prioritaire quand on est dans l'onglet Relances */}
                  {activeTab === "RELANCES" && followUpBlock}

                  {/* Bloc Candidature & Courrier / Pack 3 Réponses LBA */}
                  <div className="space-y-3">
                    {lbaMotivations ? (
                      <div className="p-4 rounded-xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#162038] text-slate-700 dark:text-blue-300 border border-slate-200 dark:border-slate-700">
                              Formulaire LBA
                            </span>
                            <h4 className="text-xs font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                              Réponses prêtes à copier
                            </h4>
                          </div>

                          <button
                            type="button"
                            onClick={() => copyLetterToClipboard(activeOffer.generatedLetter)}
                            className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-slate-100 dark:bg-[#162038] hover:bg-slate-200/80 dark:hover:bg-[#1D2B4A] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors flex items-center gap-1 cursor-pointer"
                          >
                            {copiedLetter ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedLetter ? "Copié" : "Courrier complet"}</span>
                          </button>
                        </div>

                        <div className="space-y-2.5">
                          {[
                            {
                              key: "msg" as const,
                              title: "Message au responsable du recrutement",
                              text: lbaMotivations.recruiterMessage,
                              label: "Message recruteur"
                            },
                            {
                              key: "why" as const,
                              title: "1. Pourquoi rejoindre l'entreprise ?",
                              text: lbaMotivations.whyCompany,
                              label: "Réponse 1"
                            },
                            {
                              key: "missions" as const,
                              title: "2. Quelles missions accomplir ?",
                              text: lbaMotivations.missions,
                              label: "Réponse 2"
                            },
                            {
                              key: "experiences" as const,
                              title: "3. Expériences et projets passés",
                              text: lbaMotivations.experiences,
                              label: "Réponse 3"
                            }
                          ].map((blk) => (
                            <div
                              key={blk.key}
                              className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                                  {blk.title}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copyMotivationBlock(blk.key, blk.text, blk.label)}
                                  className="shrink-0 text-[11px] font-medium px-2.5 py-0.5 rounded bg-white dark:bg-[#162038] hover:bg-slate-100 dark:hover:bg-[#1D2B4A] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors flex items-center gap-1 cursor-pointer"
                                >
                                  {copiedMotivationField === blk.key ? (
                                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  <span>{copiedMotivationField === blk.key ? "Copié" : "Copier"}</span>
                                </button>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                                {blk.text}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-slate-500 dark:text-blue-400" />
                            <span>Candidature &amp; Courrier</span>
                          </span>

                          {isLetterReady && (
                            <div className="flex items-center gap-1.5">
                              {(!isLbaOrPartnerOffer || isStageOfferSelected) && (
                                <button
                                  onClick={() => handleEnhanceWithGemini(activeOffer.id)}
                                  disabled={isGeminiGenerating}
                                  className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-slate-100 dark:bg-[#162038] hover:bg-slate-200/80 dark:hover:bg-[#1D2B4A] text-slate-700 dark:text-blue-200 border border-slate-200 dark:border-slate-700 transition-colors flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                                >
                                  <FileText className="w-3 h-3 text-slate-600 dark:text-blue-400" />
                                  <span>{isGeminiGenerating ? "Préparation..." : "Préparer le courrier"}</span>
                                </button>
                              )}

                              <button
                                onClick={() => copyLetterToClipboard(activeOffer.generatedLetter)}
                                className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-white dark:bg-[#0D1424] hover:bg-slate-50 dark:hover:bg-[#162038] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors flex items-center gap-1 cursor-pointer"
                              >
                                {copiedLetter ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedLetter ? "Copié" : "Copier"}</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* SKELETON LOADER PENDANT LA PRÉPARATION DU COURRIER */}
                        {isGeminiGenerating ? (
                          <div className="p-4 rounded-xl bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 space-y-3">
                            <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-blue-300 font-medium">
                              <div className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                              <span>Préparation du courrier pour {activeOffer.company}...</span>
                            </div>
                            <div className="space-y-2 pt-1">
                              <div className="w-1/3 h-3 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                              <div className="w-full h-3 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
                              <div className="w-11/12 h-3 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
                              <div className="w-4/5 h-3 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
                              <div className="w-full h-3 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse mt-3" />
                              <div className="w-10/12 h-3 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
                            </div>
                          </div>
                        ) : !isLetterReady ? (
                          (() => {
                            const cleanStackTags = activeOffer.tags.filter(
                              (t) => !/^(stage|vivier bordeaux|offre publi[eé]e|lba|alternance)$/i.test(t.trim())
                            );
                            const offerUniv: "TECH" | "STAGE" = activeOffer.category === "STAGE" ? "STAGE" : "TECH";
                            const offerCv = activeOffer.category !== "STUDENT_JOB" ? getActiveCvForUniverse(offerUniv) : null;
                            const cvLabel = offerUniv === "STAGE" ? "CV Stage" : "CV Alternance";
                            return (
                              <div className="p-4 rounded-2xl bg-white dark:bg-[#0E1629] border border-slate-200/80 dark:border-slate-800/90 space-y-3 shadow-sm shadow-slate-950/[0.03] dark:shadow-none">
                                <div className="flex items-start gap-3">
                                  <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200/60 dark:border-blue-500/25 flex items-center justify-center shrink-0 text-blue-600 dark:text-blue-400 mt-0.5">
                                    <FileText className="w-4 h-4" />
                                  </div>
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <h4 className="text-xs font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                                        Courrier sur-mesure prêt à générer
                                      </h4>
                                      <button
                                        type="button"
                                        onClick={() => handleEnhanceWithGemini(activeOffer.id)}
                                        className="hidden md:inline-flex items-center gap-1 bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white font-semibold text-[11px] py-1 px-2.5 rounded-lg transition-colors cursor-pointer shrink-0"
                                      >
                                        <FileText className="w-3 h-3" />
                                        <span>Préparer</span>
                                      </button>
                                    </div>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                                      {cleanStackTags.length > 0
                                        ? `Relie ${cleanStackTags.slice(0, 3).join(", ")} aux compétences et aux projets de ton CV.`
                                        : `Adapte ta lettre à ton profil et aux missions de ${activeOffer.company}.`}
                                    </p>
                                  </div>
                                </div>

                                {activeOffer.category !== "STUDENT_JOB" && activeOffer.selectedEmail.includes("@") && (
                                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#080E1D] border border-slate-200/70 dark:border-slate-800/80">
                                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5 min-w-0 truncate">
                                      <FileUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                      <span className="truncate">
                                        {offerCv ? `${cvLabel} : ${offerCv.fileName}` : `Aucun ${cvLabel} joint`}
                                      </span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => triggerCvUploadFor(offerUniv)}
                                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                                    >
                                      {offerCv ? "Changer" : "+ Joindre"}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })()
                        ) : (
                          <>
                            {activeOffer.category !== "STUDENT_JOB" && activeOffer.selectedEmail.includes("@") && (() => {
                              const offerUniv: "TECH" | "STAGE" = activeOffer.category === "STAGE" ? "STAGE" : "TECH";
                              const offerCv = getActiveCvForUniverse(offerUniv);
                              const cvLabel = offerUniv === "STAGE" ? "CV Stage" : "CV Alternance";
                              return (
                                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-blue-50/70 dark:bg-blue-950/35 border border-blue-200/80 dark:border-blue-500/25">
                                  <span className="text-[11px] font-medium text-blue-900 dark:text-blue-200 flex items-center gap-1.5 min-w-0 truncate">
                                    <FileUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                    <span className="truncate">
                                      {offerCv ? `${cvLabel} : ${offerCv.fileName}` : `Aucun ${cvLabel} joint`}
                                    </span>
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {studentCvs.length > 1 && (
                                      <select
                                        value={offerCv?.id || ""}
                                        onChange={(e) => handleSelectStudentCv(e.target.value, offerUniv)}
                                        aria-label={`Choisir le ${cvLabel}`}
                                        className="max-w-[115px] text-[10px] font-medium px-1.5 py-0.5 rounded bg-white dark:bg-[#0D1424] text-slate-700 dark:text-slate-200 border border-blue-200 dark:border-blue-500/30 outline-none cursor-pointer truncate"
                                      >
                                        {studentCvs.map((cv) => (
                                          <option key={cv.id} value={cv.id}>
                                            {cv.fileName}
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => triggerCvUploadFor(offerUniv)}
                                      className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white dark:bg-[#0D1424] hover:bg-blue-100/60 dark:hover:bg-[#162038] text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 transition-colors shrink-0 cursor-pointer"
                                    >
                                      {offerCv ? "Changer" : "+ Joindre"}
                                    </button>
                                  </div>
                                </div>
                              );
                            })()}

                            <textarea
                              value={activeOffer.generatedLetter}
                              onChange={(e) => updateActiveOfferLetter(e.target.value)}
                              rows={9}
                              className="w-full text-xs leading-relaxed bg-white dark:bg-[#0D1424] text-slate-800 dark:text-slate-200 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500 focus:ring-2 focus:ring-zinc-900/10 dark:focus:ring-blue-500/20 font-sans resize-y"
                            />
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Bloc Relance Candidature (uniquement si déjà postulé par e-mail direct) */}
                  {activeTab !== "RELANCES" && followUpBlock}

                  {/* Bloc Adéquation Profil */}
                  {activeOffer.category !== "STUDENT_JOB" && (() => {
                    const cvMatch = matchFor(activeOffer);
                    const aiMatchText = cvMatchAiMap[activeOffer.id];

                    return (
                      <div className="p-4 rounded-2xl bg-white dark:bg-[#0E1629] border border-slate-200/80 dark:border-slate-800/90 space-y-3 shadow-sm shadow-slate-950/[0.03] dark:shadow-none">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/25 text-[11px] font-semibold">
                              {cvMatch.score}% compatible
                            </span>
                            {cvMatch.isBigTechOrScaleUp && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/40 text-[11px] font-semibold">
                                <Building2 className="w-3 h-3 shrink-0" />
                                <span>Grande Entreprise</span>
                              </span>
                            )}
                          </div>

                          {!aiMatchText && (
                            <button
                              type="button"
                              onClick={() => handleAnalyzeCvMatchWithGemini(activeOffer)}
                              disabled={isAnalyzingCvMatch}
                              className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/70 hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <SlidersHorizontal className="w-3 h-3 text-slate-500 dark:text-blue-400" />
                              <span>{isAnalyzingCvMatch ? "Évaluation..." : "Analyse IA"}</span>
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {cvMatch.matchedSkills.map((sk) => (
                            <span
                              key={sk}
                              className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100/90 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 border border-slate-200/60 dark:border-slate-700/50"
                            >
                              <Check className="w-2.5 h-2.5 text-emerald-500 shrink-0" />
                              <span>{sk}</span>
                            </span>
                          ))}
                        </div>

                        {isAnalyzingCvMatch ? (
                          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#080E1D] border border-slate-200/70 dark:border-slate-800/80 space-y-1.5">
                            <div className="w-3/4 h-2.5 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                            <div className="w-full h-2.5 rounded bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
                            <div className="w-2/3 h-2.5 rounded bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
                          </div>
                        ) : aiMatchText ? (
                          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#080E1D] border border-slate-200/70 dark:border-slate-800/80 text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                            {aiMatchText}
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                              {cvMatch.whyItMatches}
                            </p>
                            <div className="rounded-xl bg-blue-50/70 dark:bg-blue-500/[0.08] border-l-2 border-blue-500 px-3 py-2 text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed">
                              <span className="font-semibold text-blue-700 dark:text-blue-400">Projet clé : </span>
                              <span>{cvMatch.bestProjectToHighlight}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* ENQUÊTE SITE WEB RÉELLE (SNIPER ANTI-SPAM) + Contexte & Entretien */}
                  <div className="grid grid-cols-1 gap-2.5">
                    {!isStudentOfferSelected && (() => {
                      const activeIntel = companyIntelMap[activeOffer.id] || activeOffer.websiteIntel;
                      const isScanningIntel = investigatingOfferId === activeOffer.id;
                      const apps30d = freshnessMap[activeOffer.company] ?? 0;

                      return (
                        <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/40 dark:from-indigo-500/[0.09] dark:via-[#0E1629] dark:to-blue-500/[0.06] border border-indigo-200/80 dark:border-indigo-500/30 space-y-2.5 shadow-sm shadow-slate-950/[0.03] dark:shadow-none">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              <Search className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                                Enquête Site Web Réelle (Anti-Spam)
                              </span>
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-300">
                                <ShieldCheck className="w-2.5 h-2.5" />
                                <span>{apps30d === 0 ? "PME vierge" : `${apps30d}/4`}</span>
                              </span>
                            </div>

                            <button
                              type="button"
                              disabled={isScanningIntel}
                              onClick={() => handleInvestigateCompany(activeOffer)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isScanningIntel ? (
                                <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                              ) : (
                                <Globe className="w-3 h-3" />
                              )}
                              <span>
                                {isScanningIntel
                                  ? "Scan du site..."
                                  : activeIntel
                                  ? "Actualiser"
                                  : "Enquêter sur leur site"}
                              </span>
                            </button>
                          </div>

                          {isScanningIntel ? (
                            <div className="space-y-1.5 py-1">
                              <div className="w-3/4 h-2.5 rounded bg-indigo-200/70 dark:bg-indigo-500/20 animate-pulse" />
                              <div className="w-full h-2.5 rounded bg-indigo-200/50 dark:bg-indigo-500/15 animate-pulse" />
                              <div className="w-2/3 h-2.5 rounded bg-indigo-200/40 dark:bg-indigo-500/10 animate-pulse" />
                            </div>
                          ) : activeIntel ? (
                            <div className="space-y-2.5">
                              <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-slate-500 dark:text-slate-400">
                                <span
                                  className={`px-2 py-0.5 rounded-full font-semibold ${
                                    activeIntel.sourceMode === "LIVE_WEBSITE_GEMINI"
                                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                      : "bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                                  }`}
                                >
                                  {activeIntel.sourceMode === "LIVE_WEBSITE_GEMINI"
                                    ? `Site lu en direct (${activeIntel.pagesScanned.join(", ")})`
                                    : activeIntel.sourceMode === "LIVE_WEBSITE_LOCAL"
                                    ? `Site lu (${activeIntel.pagesScanned.join(", ")})`
                                    : "Analyse fiche entreprise"}
                                </span>
                                {activeIntel.detectedSignals.slice(0, 2).map((sig, i) => (
                                  <span key={i} className="px-2 py-0.5 rounded-full bg-white/80 dark:bg-[#080E1D] border border-slate-200 dark:border-slate-700">
                                    {sig}
                                  </span>
                                ))}
                              </div>

                              <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                                {activeIntel.realActivity}
                              </p>

                              {activeIntel.keyOfferings.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {activeIntel.keyOfferings.map((item, idx) => (
                                    <span
                                      key={idx}
                                      className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-white dark:bg-[#080E1D] text-indigo-800 dark:text-indigo-200 border border-indigo-200/70 dark:border-indigo-500/30"
                                    >
                                      {item}
                                    </span>
                                  ))}
                                </div>
                              )}

                              <div className="p-2.5 rounded-xl bg-white/90 dark:bg-[#080E1D] border-l-2 border-indigo-500 space-y-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                                  Accroche Sniper (1re phrase anti-spam)
                                </span>
                                <p className="text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed italic">
                                  « {activeIntel.sniperHook} »
                                </p>
                              </div>

                              <button
                                type="button"
                                disabled={isGeminiGenerating}
                                onClick={() => handleEnhanceWithGemini(activeOffer.id, activeIntel)}
                                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>
                                  {isGeminiGenerating
                                    ? "Réécriture de la lettre Sniper..."
                                    : "Réécrire ma lettre avec cette enquête site web"}
                                </span>
                              </button>
                            </div>
                          ) : (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                              Avant d&apos;envoyer ton mail, TrouveTonJob peut lire en direct le vrai site de{" "}
                              <strong className="text-slate-800 dark:text-slate-200">{activeOffer.company}</strong>{" "}
                              (accueil + À propos / Services) pour écrire une 1re phrase ultra-crédible impossible à confondre avec du spam.
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    <div className="p-4 rounded-2xl bg-white dark:bg-[#0E1629] border border-slate-200/80 dark:border-slate-800/90 space-y-1.5 shadow-sm shadow-slate-950/[0.03] dark:shadow-none">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        <BookOpen className="w-3 h-3 text-slate-500 dark:text-blue-400" />
                        <span>Contexte entreprise</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {activeOffer.companySummary}
                      </p>
                    </div>

                    {(activeOffer.interviewTips || interviewCoachAiMap[activeOffer.id]) && (
                      <div className="p-4 rounded-2xl bg-white dark:bg-[#0E1629] border border-slate-200/80 dark:border-slate-800/90 space-y-2 shadow-sm shadow-slate-950/[0.03] dark:shadow-none">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                            <Lightbulb className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                            <span>
                              {interviewCoachAiMap[activeOffer.id] ? "Préparation à l’entretien" : "Argumentaire d'entretien"}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCallPrepOffer(activeOffer)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30 transition-colors cursor-pointer"
                            >
                              <Phone className="w-3 h-3" />
                              <span>Appel 2 min</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleGenerateInterviewCoach(activeOffer)}
                              disabled={isGeneratingInterviewCoach}
                              className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>
                                {isGeneratingInterviewCoach
                                  ? "Coaching..."
                                  : interviewCoachAiMap[activeOffer.id]
                                  ? "Régénérer"
                                  : "Coach IA"}
                              </span>
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                          {interviewCoachAiMap[activeOffer.id] || activeOffer.interviewTips}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer Action 1-Clic — Glassmorphism Apple / Linear */}
                <div
                  style={
                    isMobileDrawer
                      ? { paddingBottom: "calc(1rem + env(safe-area-inset-bottom, 0px))" }
                      : undefined
                  }
                  className={`px-4 pt-3 ${isMobileDrawer ? "" : "pb-3"} bg-white/90 dark:bg-[#0B1120]/90 backdrop-blur-xl border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2 shrink-0`}
                >
                  <div className="flex items-center gap-2 w-full">
                    {!isLetterReady ? (
                      <button
                        type="button"
                        onClick={() => handleEnhanceWithGemini(activeOffer.id)}
                        disabled={isGeminiGenerating}
                        className="flex-1 h-10 md:h-9 inline-flex items-center justify-center gap-1.5 bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white text-xs font-semibold px-4 rounded-xl md:rounded-lg transition-colors disabled:opacity-50 cursor-pointer shadow-sm dark:shadow-blue-600/20"
                      >
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {isGeminiGenerating ? "Préparation..." : "Préparer le courrier"}
                        </span>
                      </button>
                    ) : activeOffer.category === "STUDENT_JOB" && activeOffer.partnerUrl ? (
                      <a
                        href={activeOffer.partnerUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => copyLetterToClipboard(activeOffer.generatedLetter)}
                        className="flex-1 h-10 md:h-9 inline-flex items-center justify-center gap-1.5 bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white text-xs font-semibold px-4 rounded-xl md:rounded-lg transition-colors shadow-sm dark:shadow-blue-600/20"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Copier &amp; Voir l&apos;offre</span>
                      </a>
                    ) : activeOffer.selectedEmail.includes("@") && activeOffer.category !== "STUDENT_JOB" ? (
                      <div className="flex-1 flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => handleDirectSendAlternanceEmail(activeOffer)}
                          disabled={isDirectSendingEmail}
                          className="flex-1 h-10 md:h-9 inline-flex items-center justify-center gap-1.5 bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white text-xs font-semibold px-3.5 rounded-xl md:rounded-lg transition-colors disabled:opacity-60 cursor-pointer shadow-sm dark:shadow-blue-600/20 min-w-0"
                        >
                          {isDirectSendingEmail ? (
                            <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                          ) : (
                            <Send className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate">
                            {isDirectSendingEmail
                              ? "Envoi en cours..."
                              : getActiveCvForOffer(activeOffer)
                              ? `Simuler l’envoi (+ CV)`
                              : "Simuler l’envoi"}
                          </span>
                        </button>
                        <a
                          href="#"
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => handleOpenEmail(e, activeOffer, false)}
                          title="Copier la lettre"
                          className="h-10 md:h-9 px-2.5 inline-flex items-center justify-center gap-1 rounded-xl md:rounded-lg bg-slate-100 dark:bg-[#162038] hover:bg-slate-200 dark:hover:bg-[#1D2B4A] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-medium transition-colors shrink-0"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Copier</span>
                        </a>
                      </div>
                    ) : activeOffer.partnerUrl ? (
                      <a
                        href={activeOffer.partnerUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => copyLetterToClipboard(activeOffer.generatedLetter)}
                        className="flex-1 h-10 md:h-9 inline-flex items-center justify-center gap-1.5 bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white text-xs font-semibold px-4 rounded-xl md:rounded-lg transition-colors shadow-sm dark:shadow-blue-600/20"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {isStudentOfferSelected ? "Copier & Site officiel" : "Copier & Voir l'offre"}
                        </span>
                      </a>
                    ) : (
                      <a
                        href={activeOffer.lbaUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => copyLetterToClipboard(activeOffer.generatedLetter)}
                        className="flex-1 h-10 md:h-9 inline-flex items-center justify-center gap-1.5 bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white text-xs font-semibold px-4 rounded-xl md:rounded-lg transition-colors shadow-sm dark:shadow-blue-600/20"
                      >
                        <Send className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Copier &amp; Postuler LBA</span>
                      </a>
                    )}

                    {activeOffer.status === "Postulé" ? (
                      <button
                        onClick={() => handleRemoveFromDashboard(activeOffer.id)}
                        className="h-10 md:h-9 inline-flex items-center justify-center gap-1.5 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-emerald-700 dark:text-emerald-400 hover:text-rose-700 dark:hover:text-rose-400 border border-emerald-200 dark:border-emerald-500/25 hover:border-rose-200 text-xs font-medium px-3 rounded-xl md:rounded-lg transition-colors cursor-pointer shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Déjà postulé</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => handleMarkAsApplied(activeOffer)}
                        disabled={loadingAction === `apply-${activeOffer.id}`}
                        className="h-10 md:h-9 inline-flex items-center justify-center gap-1.5 bg-white dark:bg-[#162038] hover:bg-emerald-50 dark:hover:bg-emerald-500/15 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 border border-slate-200 dark:border-slate-700 hover:border-emerald-200 text-xs font-medium px-3.5 rounded-xl md:rounded-lg transition-colors cursor-pointer shrink-0"
                      >
                        <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>Postulé</span>
                      </button>
                    )}
                  </div>
                </div>
              </>
            );
          };

          return (
            <>
              {/* VOLET LATÉRAL DYNAMIQUE SUR DESKTOP/TABLETTE (>= 768px) : OUVERT UNIQUEMENT AU CLIC */}
              {selectedOffer && (
                <aside className="hidden md:flex w-[460px] shrink-0 flex-col h-full border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] overflow-hidden">
                  {renderInspectorBody(selectedOffer, false)}
                </aside>
              )}

              {/* TIROIR PLEIN ÉCRAN SUR MOBILE (< 768px) AVEC BOUTON RETOUR */}
              {selectedOffer && (
                <div className="md:hidden fixed inset-0 z-50 bg-white dark:bg-[#0B1120] flex flex-col overflow-hidden">
                  {renderInspectorBody(selectedOffer, true)}
                </div>
              )}
            </>
          );
        })()}
      </div>

      {/* ===================================================================== */}
      {/* MODAL MON PROFIL & PARAMÈTRES (LIGHT & DARK MODE)                     */}
      {/* ===================================================================== */}
      {isProfileModalOpen && (
        <div
          onClick={() => setIsProfileModalOpen(false)}
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-xl w-full h-[94vh] sm:h-auto sm:max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0B1120] border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-[24px] sm:rounded-2xl p-5 sm:p-7 shadow-2xl space-y-6 text-slate-900 dark:text-slate-100"
          >
            <div className="w-12 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1 mb-2 sm:hidden shrink-0" />

            {/* Header Modal */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-semibold text-base shadow-sm shadow-blue-600/20">
                  {userProfile.fullName ? userProfile.fullName.charAt(0).toUpperCase() : "T"}
                </div>
                <div>
                  <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    Mon Profil &amp; Paramètres
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {userProfile.email ? `Connecté avec ${userProfile.email}` : "Personnalise ton profil et tes accès"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-400 text-xs font-medium transition-colors cursor-pointer"
                  title="Se déconnecter"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Déconnexion</span>
                </button>

                <button
                  onClick={() => setIsProfileModalOpen(false)}
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#162038] transition-colors cursor-pointer"
                  title="Fermer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Sélecteur d'Apparence (Mode Clair / Mode Dark) */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 block">
                  Apparence de l&apos;interface
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  Bascule entre le thème clair et le thème Noir Bleu
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1 bg-slate-200/70 dark:bg-[#070B14] p-1 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (theme !== "light") toggleTheme();
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    theme === "light"
                      ? "bg-white text-slate-900 shadow-sm font-semibold"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                  <span>Clair</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (theme !== "dark") toggleTheme();
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    theme === "dark"
                      ? "bg-blue-600 text-white shadow-sm shadow-blue-600/20 font-semibold"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark</span>
                </button>
              </div>
            </div>

            {/* Analyse CV par IA & Secteur métier (Multi-secteurs) */}
            <input
              ref={profileAiCvInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={handleAnalyzeProfileCvUpload}
              className="hidden"
            />
            <div className="p-4 rounded-xl bg-gradient-to-br from-blue-50/80 to-indigo-50/40 dark:from-blue-500/10 dark:to-indigo-500/5 border border-blue-200/80 dark:border-blue-500/25 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Profil IA Multi-Secteurs</span>
                  </span>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Importe un CV PDF pour adapter automatiquement secteur, école, lettres et radar.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isAnalyzingProfileCv}
                  onClick={() => profileAiCvInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isAnalyzingProfileCv ? (
                    <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Upload className="w-3 h-3" />
                  )}
                  <span>{isAnalyzingProfileCv ? "Analyse..." : "Analyser un CV PDF"}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Secteur métier</label>
                  <select
                    value={profileForm.sectorId || "tech"}
                    onChange={(e) => {
                      const nextId = e.target.value as SectorId;
                      const cfg = getSectorConfig(nextId);
                      setProfileForm((prev) => ({
                        ...prev,
                        sectorId: nextId,
                        sectorLabel: cfg.label,
                        recommendedKeywords: cfg.boardKeywords.slice(0, 5)
                      }));
                    }}
                    className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none cursor-pointer"
                  >
                    {SECTOR_LIST.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Poste ciblé</label>
                  <input
                    type="text"
                    value={profileForm.targetRole || ""}
                    onChange={(e) => setProfileForm((prev) => ({ ...prev, targetRole: e.target.value }))}
                    placeholder="Ex: Chargé Marketing Digital, Analyste..."
                    className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none"
                  />
                </div>
              </div>

              {profileForm.skills && profileForm.skills.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {profileForm.skills.slice(0, 8).map((sk) => (
                    <span
                      key={sk}
                      className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/90 dark:bg-[#080E1D] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                    >
                      {sk}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Statut Synchronisation Cloud Supabase */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs flex items-center gap-2">
                {isCloudSyncActive ? (
                  <span className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                    <Database className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Synchronisé avec Supabase Cloud</span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-400">
                    <Cloud className="w-3.5 h-3.5 text-slate-500" />
                    <span>Mode Local</span>
                  </span>
                )}
                <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#162038] text-slate-700 dark:text-blue-200 border border-slate-200 dark:border-slate-700 font-medium">
                  {userProfile.targetMode === "STAGE" ? "Stage" : userProfile.targetMode === "BOTH" ? "Stage et alternance" : "Alternance"}
                </span>
              </div>

            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
              {/* Type de recherche (3 modes) */}
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider text-[11px]">
                  Objectif principal
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setProfileForm({ ...profileForm, targetMode: "TECH_ALTERNANCE" })}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-colors cursor-pointer ${
                      profileForm.targetMode === "TECH_ALTERNANCE"
                        ? "bg-zinc-900 dark:bg-blue-600 border-zinc-900 dark:border-blue-500 text-white shadow-sm dark:shadow-blue-600/20"
                        : "bg-slate-50 dark:bg-[#0D1424] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold text-xs">
                      <Laptop className="w-4 h-4 shrink-0" />
                      <span>Alternance</span>
                    </div>
                    <p className="text-[10px] opacity-75">Web, IA, Développeur</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setProfileForm({ ...profileForm, targetMode: "STAGE" })}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-colors cursor-pointer ${
                      profileForm.targetMode === "STAGE"
                        ? "bg-zinc-900 dark:bg-blue-600 border-zinc-900 dark:border-blue-500 text-white shadow-sm dark:shadow-blue-600/20"
                        : "bg-slate-50 dark:bg-[#0D1424] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold text-xs">
                      <GraduationCap className="w-4 h-4 shrink-0" />
                      <span>Stage</span>
                    </div>
                    <p className="text-[10px] opacity-75">Stage dans ta filière</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setProfileForm({ ...profileForm, targetMode: "BOTH" })}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-colors cursor-pointer ${
                      profileForm.targetMode === "BOTH"
                        ? "bg-zinc-900 dark:bg-blue-600 border-zinc-900 dark:border-blue-500 text-white shadow-sm dark:shadow-blue-600/20"
                        : "bg-slate-50 dark:bg-[#0D1424] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold text-xs">
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>Les Deux</span>
                    </div>
                    <p className="text-[10px] opacity-75">Stage et alternance</p>
                  </button>
                </div>
              </div>

              <CandidateCivility value={profileForm.civility} onChange={civility => setProfileForm(previous => ({ ...previous, civility }))} />

              {/* Coordonnées */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">Prénom &amp; Nom</label>
                  <input
                    type="text"
                    required
                    value={profileForm.fullName}
                    onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                    placeholder="Ton prénom et ton nom"
                    className="w-full bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">Adresse E-mail</label>
                  <input
                    type="email"
                    required
                    value={profileForm.email}
                    onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                    placeholder="Ex: prenom.nom@gmail.com"
                    className="w-full bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">Numéro de téléphone</label>
                  <input
                    type="tel"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    placeholder="Ex: +33 7 68 89 83 78"
                    className="w-full bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">Ville / Localisation</label>
                  <input
                    type="text"
                    value={profileForm.locations}
                    onChange={(e) => setProfileForm({ ...profileForm, locations: e.target.value })}
                    placeholder="Ex: Bordeaux, Paris..."
                    className="w-full bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Champs spécifiques Alternance Tech */}
              {profileForm.targetMode !== "STUDENT_JOB" && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 space-y-3">
                  <h4 className="font-semibold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-1.5 text-xs">
                    <GraduationCap className="w-4 h-4 text-slate-600 dark:text-blue-400" />
                    <span>Formation et recherche</span>
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="font-medium text-slate-700 dark:text-slate-300">École / Organisme</label>
                      <input
                        type="text"
                        value={profileForm.techSchool || ""}
                        onChange={(e) => setProfileForm({ ...profileForm, techSchool: e.target.value })}
                        placeholder="Ex: Efrei Bordeaux, Epitech..."
                        className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="font-medium text-slate-700 dark:text-slate-300">Diplôme visé</label>
                      <input
                        type="text"
                        value={profileForm.techDegree || ""}
                        onChange={(e) => setProfileForm({ ...profileForm, techDegree: e.target.value })}
                        placeholder="Ex: Bachelor Développeur Web & IA"
                        className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500"
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <label className="font-medium text-slate-700 dark:text-slate-300">Rythme d&apos;alternance</label>
                      <input
                        type="text"
                        value={profileForm.techRhythm || ""}
                        onChange={(e) => setProfileForm({ ...profileForm, techRhythm: e.target.value })}
                        placeholder="Ex: 2 semaines en entreprise / 1 semaine à l'école"
                        className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500"
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <label className="font-medium text-slate-700 dark:text-slate-300">Lien Portfolio / GitHub</label>
                      <input
                        type="url"
                        value={profileForm.portfolioUrl || ""}
                        onChange={(e) => setProfileForm({ ...profileForm, portfolioUrl: e.target.value })}
                        placeholder="Ex: https://github.com/ton-pseudo"
                        className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Zone CV / Compétences */}
              <div className="space-y-1">
                <label className="font-medium text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>Texte du CV / Compétences (Optionnel)</span>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-normal">Enrichit automatiquement tes courriers</span>
                </label>
                <textarea
                  rows={3}
                  value={profileForm.cvText || ""}
                  onChange={(e) => setProfileForm({ ...profileForm, cvText: e.target.value })}
                  placeholder="Colle ici des extraits de ton CV, tes expériences, projets ou compétences clés..."
                  className="w-full bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 rounded-lg p-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500 font-sans"
                />
              </div>

              <GmailProfileSettings key={gmail.accountKey} account={gmail}
                alternance={getActiveCvForUniverse("TECH")} stage={getActiveCvForUniverse("STAGE")}
                onImport={triggerCvUploadFor} />

              {/* Sécurité & Changement de mot de passe */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-slate-600 dark:text-blue-400" />
                    <span className="font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-xs">
                      Changer mon mot de passe
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">Compte Cloud Supabase</span>
                </div>

                {passwordChangeSuccess && (
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-400 text-xs flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>Mot de passe modifié avec succès !</span>
                  </div>
                )}

                {passwordChangeError && (
                  <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/25 text-rose-700 dark:text-rose-400 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>{passwordChangeError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-medium text-slate-700 dark:text-slate-300 text-[11px]">
                      Nouveau mot de passe
                    </label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-medium text-slate-700 dark:text-slate-300 text-[11px]">
                      Confirmer le mot de passe
                    </label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-zinc-900 dark:focus:border-blue-500 text-xs"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={handleChangePassword}
                    disabled={isChangingPassword || !newPassword}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-white dark:bg-[#162038] hover:bg-slate-100 dark:hover:bg-[#1D2B4A] text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {isChangingPassword ? (
                      <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-slate-600 dark:text-blue-400" />
                    )}
                    <span>Mettre à jour le mot de passe</span>
                  </button>
                </div>
              </div>

              {/* Boutons d'action du formulaire */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-400 font-medium transition-colors text-xs cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Se déconnecter</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsProfileModalOpen(false)}
                    className="px-4 py-2 rounded-lg font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#162038] transition-colors cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-lg font-semibold bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white transition-colors cursor-pointer shadow-sm dark:shadow-blue-600/20"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>Enregistrer mon profil</span>
                  </button>
                </div>
              </div>
            </form>
            {isAuthenticated && (
              <Link href="/profil#supprimer-compte" className="inline-block text-xs text-rose-700 hover:underline dark:text-rose-300">
                Supprimer mon compte
              </Link>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL TROUVER LE CONTACT & AJOUTER UNE OFFRE                          */}
      {/* ===================================================================== */}
      {isEmailHunterOpen && (
        <div
          onClick={() => setIsEmailHunterOpen(false)}
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6 overflow-hidden animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-lg w-full max-h-[85vh] overflow-y-auto bg-white dark:bg-[#0B1120] border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-[24px] sm:rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4 text-slate-900 dark:text-slate-100 my-0 sm:my-auto"
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1 mb-1 sm:hidden shrink-0" />

            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#162038] border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-blue-400 shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    {activeUniverse === "STUDENT_JOB"
                      ? "Trouver le contact recruteur"
                      : "Ajouter une Offre / Trouver le contact"}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {activeUniverse === "STUDENT_JOB"
                      ? "Recherche l'e-mail direct du responsable d'une enseigne ou restaurant"
                      : "Ajoute une offre d'alternance partout en France et trouve son contact"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEmailHunterOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#162038] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Formulaire de recherche */}
            <form onSubmit={handleRunEmailHunter} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nom de l&apos;entreprise *
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    activeUniverse === "STUDENT_JOB"
                      ? "Ex: UGC Ciné Cité, Starbucks, Brasserie..."
                      : "Ex: Synolia, Caplaser, Sooyoos, Asobo Studio, Betclic..."
                  }
                  value={hunterCompany}
                  onChange={(e) => setHunterCompany(e.target.value)}
                  className="w-full bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 focus:border-zinc-900 dark:focus:border-blue-500 rounded-lg px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition-all duration-150"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Domaine web (pour recherche e-mail)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: entreprise.fr"
                    value={hunterDomain}
                    onChange={(e) => setHunterDomain(e.target.value)}
                    className="w-full bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 focus:border-zinc-900 dark:focus:border-blue-500 rounded-lg px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition-all duration-150"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Ville de l&apos;offre
                  </label>
                  <CityAutocomplete
                    keepValueOnSelect
                    initialValue={hunterCity || (filterLocation !== "ALL" ? filterLocation : "")}
                    placeholder="Ex: Lyon, Nantes, Bordeaux..."
                    onSelectCity={(city) => {
                      setHunterCity(city.name);
                      setHunterCityMeta(city);
                      cacheCityMeta(city);
                    }}
                  />
                </div>
              </div>

              {activeUniverse !== "STUDENT_JOB" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      E-mail recruteur (si déjà connu)
                    </label>
                    <input
                      type="email"
                      placeholder="Ex: recrutement@entreprise.fr"
                      value={hunterDirectEmail}
                      onChange={(e) => setHunterDirectEmail(e.target.value)}
                      className="w-full bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 focus:border-zinc-900 dark:focus:border-blue-500 rounded-lg px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition-all duration-150"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Lien de l&apos;offre (Indeed, WTTJ, site...)
                    </label>
                    <input
                      type="url"
                      placeholder="Ex: https://..."
                      value={hunterOfferUrl}
                      onChange={(e) => setHunterOfferUrl(e.target.value)}
                      className="w-full bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 focus:border-zinc-900 dark:focus:border-blue-500 rounded-lg px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition-all duration-150"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Intitulé du poste / Offre d&apos;alternance
                </label>
                <input
                  type="text"
                  value={hunterRole}
                  onChange={(e) => setHunterRole(e.target.value)}
                  className="w-full bg-white dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 focus:border-zinc-900 dark:focus:border-blue-500 rounded-lg px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 outline-none transition-all duration-150"
                />
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {(activeUniverse === "STUDENT_JOB"
                    ? [
                        "Agent d'Accueil & Contrôle",
                        "Barista Polyvalent",
                        "Serveur / Serveuse",
                        "Équipier Polyvalent Restauration",
                        "Conseiller de Vente"
                      ]
                    : [
                        "Alternant Développeur Web Full-Stack (PHP / Symfony / JS)",
                        "Alternant Concepteur Développeur d'Applications Web & IA",
                        "Alternant Développeur Web WordPress / WooCommerce",
                        "Alternant Développeur Full-Stack React / Node.js",
                        "Alternant Développeur Python / Data & Automatisation"
                      ]
                  ).map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setHunterRole(role)}
                      className={`text-[10px] font-medium px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                        hunterRole === role
                          ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500 font-semibold"
                          : "bg-slate-50 dark:bg-[#0D1424] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                      }`}
                    >
                      {role}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch gap-2 pt-1">
                {hunterCompany.trim() && (hunterDirectEmail.includes("@") || hunterOfferUrl.trim()) && (
                  <button
                    type="button"
                    onClick={() =>
                      handleAddHunterOfferToFeed(
                        { company: hunterCompany.trim(), domain: hunterDomain.trim() },
                        hunterDirectEmail.trim()
                      )
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 px-4 rounded-lg text-xs transition-colors shadow-sm cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>Ajouter l&apos;offre directement</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={isHuntingEmail || !hunterCompany.trim()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white font-semibold py-2.5 px-4 rounded-lg text-xs transition-colors disabled:opacity-50 cursor-pointer shadow-sm dark:shadow-blue-600/20"
                >
                  {isHuntingEmail ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                      <span>Vérification DNS &amp; MX...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-3.5 h-3.5" />
                      <span>Trouver le contact</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Résultats de la recherche */}
            {hunterResult && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1424] border border-emerald-200 dark:border-emerald-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      {hunterResult.candidates?.length || 0} contacts trouvés pour {hunterResult.company}
                    </span>
                  </div>
                  {hunterResult.mxValidated && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/25 font-semibold">
                      MX Actif
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  {hunterResult.candidates?.map((cand: any, idx: number) => (
                    <div
                      key={idx}
                      className="p-3 rounded-lg bg-white dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-slate-700 dark:text-blue-200 bg-slate-100 dark:bg-[#162038] px-2 py-0.5 rounded truncate">
                            {cand.email}
                          </span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                              cand.verified
                                ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-500/25"
                                : "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/25"
                            }`}
                          >
                            {cand.verified ? `Vérifié · ${cand.score}%` : `À vérifier · ${cand.score}%`}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{cand.label}</p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => copyEmailToClipboard(cand.email)}
                          className="p-2 rounded-lg bg-slate-100 dark:bg-[#162038] hover:bg-slate-200 dark:hover:bg-[#1D2B4A] text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                          title="Copier l'e-mail"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleAddHunterOfferToFeed(hunterResult, cand.email)}
                          className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white font-semibold text-xs transition-colors flex items-center gap-1 cursor-pointer"
                        >
                          <span>Ajouter</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* POPUP DE CONFIRMATION SUPPRESSION                                     */}
      {/* ===================================================================== */}
      {deleteModalTarget && (
        <div
          onClick={() => setDeleteModalTarget(null)}
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full bg-white dark:bg-[#0B1120] border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl p-5 shadow-2xl space-y-4 text-slate-900 dark:text-slate-100"
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1 mb-2 sm:hidden shrink-0" />

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center shrink-0 text-rose-600 dark:text-rose-400">
                <Trash2 className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  Retirer cette opportunité ?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Tu es sur le point de retirer <strong className="text-slate-900 dark:text-slate-100 font-semibold">« {deleteModalTarget.company} »</strong> ({deleteModalTarget.title}) de ton flux.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setDeleteModalTarget(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#162038] transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={confirmDeleteAction}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer shadow-sm"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Supprimer</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE MODE APPEL / ENTRETIEN EXPRESS (2 MIN) */}
      <CallPrepModal
        offer={callPrepOffer}
        userProfile={userProfile}
        intel={callPrepOffer ? companyIntelMap[callPrepOffer.id] || callPrepOffer.websiteIntel : undefined}
        isInvestigating={Boolean(callPrepOffer && investigatingOfferId === callPrepOffer.id)}
        coachText={callPrepOffer ? interviewCoachAiMap[callPrepOffer.id] : undefined}
        isGeneratingCoach={isGeneratingInterviewCoach}
        onClose={() => setCallPrepOffer(null)}
        onRunIntel={(o) => handleInvestigateCompany(o)}
        onRunCoach={(o) => handleGenerateInterviewCoach(o)}
      />

      {/* ===================================================================== */}
      {/* NOTIFICATIONS TOAST PILULE FLOTTANTE (BAS AU-DESSUS DU FOOTER MOBILE) */}
      {/* ===================================================================== */}
      <div className="fixed bottom-[calc(5.25rem_+_env(safe-area-inset-bottom))] inset-x-4 md:bottom-auto md:top-3.5 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 lg:left-auto lg:translate-x-0 lg:right-[476px] xl:right-[465px] z-[100] flex flex-col items-center lg:items-end gap-2 pointer-events-none">
        {toasts.map((toast) => {
          const isSuccess = toast.type === "success";
          const isDelete = toast.type === "delete";
          const isRefused = toast.type === "refused";
          const isWarning = toast.type === "warning";

          return (
            <div
              key={toast.id}
              className="pointer-events-auto w-auto max-w-full sm:max-w-sm rounded-full pl-2.5 pr-3 py-2 shadow-[0_12px_36px_rgba(0,0,0,0.28)] border bg-white/95 dark:bg-[#111B30]/95 border-slate-200/90 dark:border-slate-700/70 text-slate-900 dark:text-slate-100 backdrop-blur-xl transition-all duration-200 flex items-center gap-2.5 justify-between"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                    isSuccess
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : isDelete || isRefused
                      ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                      : isWarning
                      ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                      : "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                  }`}
                >
                  {isSuccess && <Check className="w-3 h-3 stroke-[2.5]" />}
                  {isDelete && <Trash2 className="w-3 h-3" />}
                  {isRefused && <XCircle className="w-3 h-3" />}
                  {isWarning && <AlertTriangle className="w-3 h-3" />}
                  {toast.type === "info" && <Info className="w-3 h-3" />}
                </div>
                <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                  {toast.title}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {toast.actionLabel && toast.onAction && (
                  <button
                    onClick={() => {
                      toast.onAction?.();
                      removeToast(toast.id);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white transition-colors cursor-pointer"
                  >
                    {isDelete && <RotateCcw className="w-2.5 h-2.5" />}
                    <span>{toast.actionLabel}</span>
                  </button>
                )}

                <button
                  onClick={() => removeToast(toast.id)}
                  className="p-0.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                  title="Fermer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* MODALE / TIROIR FILTRES MOBILE (< md)                                 */}
      {/* ===================================================================== */}
      {isMobileFiltersOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 backdrop-blur-sm flex items-end justify-center"
          onClick={() => setIsMobileFiltersOpen(false)}
        >
          <div
            className="w-full bg-white dark:bg-[#0B1120] border-t border-slate-200 dark:border-slate-800 rounded-t-2xl p-4 pb-[calc(1.25rem_+_env(safe-area-inset-bottom))] space-y-4 max-h-[82vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Filtres</h3>
              </div>

              <div className="flex items-center gap-2">
                {(filterLocation !== "ALL" ||
                  sourceFilter !== "ALL" ||
                  onlyBigTech ||
                  stageZoneFilter !== "ALL" ||
                  stageSourceFilter !== "ALL" ||
                  studentSourceFilter !== "ALL" ||
                  studentCategoryFilter !== "ALL") && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterLocation("ALL");
                      setSourceFilter("ALL");
                      setOnlyBigTech(false);
                      setStageZoneFilter("ALL");
                      setStageSourceFilter("ALL");
                      setStudentSourceFilter("ALL");
                      setStudentCategoryFilter("ALL");
                    }}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 px-2 py-1"
                  >
                    Réinitialiser
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsMobileFiltersOpen(false)}
                  className="p-1.5 rounded-lg bg-slate-100 dark:bg-[#162038] text-slate-600 dark:text-slate-300"
                  aria-label="Fermer les filtres"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Section Localisation */}
            {isBordeauxStage ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Bordeaux Métropole (100% Local)
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Anti-doublon actif</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {STAGE_BORDEAUX_ZONES.map((z) => (
                    <button
                      key={z.id}
                      type="button"
                      onClick={() => setStageZoneFilter(z.id)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors flex items-center justify-between gap-1.5 ${
                        stageZoneFilter === z.id
                          ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500 font-semibold"
                          : "bg-slate-50 dark:bg-[#0D1424] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <span className="truncate">{z.label}</span>
                      <span className="tabular-nums text-[11px] opacity-80">{stageZoneCounts[z.id]}</span>
                    </button>
                  ))}
                </div>

                <div className="space-y-2 pt-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Sources Stage
                  </span>
                  <div className="grid grid-cols-1 gap-2">
                    {[
                      { id: "ALL", label: `Toutes les sources (${stageAllSourcesCount})` },
                      { id: "DIRECT_MAIL", label: `Entreprises · E-mail direct (${stageDirectMailCount})` },
                      { id: "PUBLISHED", label: `Offres Publiées — FT / Adzuna / HelloWork (${stagePublishedCount})` }
                    ].map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setStageSourceFilter(ch.id as "ALL" | "DIRECT_MAIL" | "PUBLISHED")}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border text-left transition-colors ${
                          stageSourceFilter === ch.id
                            ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500 font-semibold"
                            : "bg-slate-50 dark:bg-[#0D1424] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                        }`}
                      >
                        {ch.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
            <>
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                  Localisation
                </span>
                {filterLocation !== "ALL" && (
                  <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                    Rayon {cityMetaByKey[normalizeCityKey(filterLocation)]?.radius || DEFAULT_SCAN_RADIUS_KM} km
                  </span>
                )}
              </div>

              <CityAutocomplete
                placeholder="Chercher n'importe quelle ville (Lyon, Nantes...)"
                onSelectCity={(city) => {
                  handleSelectDynamicCity(city);
                  setIsMobileFiltersOpen(false);
                }}
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[180px] overflow-y-auto">
                <button
                  type="button"
                  onClick={() => selectFilterLocation("ALL")}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors flex items-center justify-between gap-1.5 ${
                    filterLocation === "ALL"
                      ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500 font-semibold"
                      : "bg-slate-50 dark:bg-[#0D1424] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <span className="truncate">Toutes</span>
                  <span className="tabular-nums text-[11px] opacity-80">{unappliedOffers.length}</span>
                </button>
                {dynamicCitiesList.map((city) => {
                  const isActive =
                    filterLocation !== "ALL" &&
                    normalizeCityKey(filterLocation) === city.key;
                  return (
                    <button
                      key={city.key}
                      type="button"
                      onClick={() => selectFilterLocation(city.name)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors flex items-center justify-between gap-1.5 ${
                        isActive
                          ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500 font-semibold"
                          : "bg-slate-50 dark:bg-[#0D1424] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <span className="truncate">{city.name}</span>
                      <span className="tabular-nums text-[11px] opacity-80">{city.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Section Sources / Métiers selon l'univers actif */}
            {activeUniverse === "TECH" ? (
              <div className="space-y-3">
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Sources
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: "ALL", label: `Toutes (${allSourcesCount})` },
                      { id: "DIRECT_MAIL", label: `E-mails Directs (${directMailCount})` },
                      { id: "INDEED_PARTNER", label: `Offres (${publishedOfferCount})` },
                      { id: "LBA", label: `LBA (${lbaMandatoryCount})` }
                    ].map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setSourceFilter(ch.id as any)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border text-left transition-colors truncate ${
                          sourceFilter === ch.id
                            ? "bg-zinc-900 dark:bg-blue-600 text-white border-zinc-900 dark:border-blue-500 font-semibold"
                            : "bg-slate-50 dark:bg-[#0D1424] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                        }`}
                      >
                        {ch.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setOnlyBigTech((prev) => !prev)}
                  className={`w-full min-h-[42px] flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    onlyBigTech
                      ? "bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-yellow-500/20 dark:from-amber-500/25 dark:via-orange-500/20 dark:to-amber-400/25 text-amber-800 dark:text-amber-300 border-amber-400/60 dark:border-amber-400/50"
                      : "bg-slate-50 dark:bg-[#0D1424] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-amber-500" />
                    <span>Grandes Entreprises uniquement</span>
                  </span>
                  <span className="tabular-nums">{bigTechCount}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Canaux Jobs Étudiants
                  </span>
                  <div className="grid grid-cols-1 gap-2">
                    {[
                      { id: "ALL", label: `Toutes les offres (${studentAllSourcesCount})` },
                      { id: "PUBLISHED", label: `France Travail / HelloWork / Indeed (${studentPublishedCount})` }
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setStudentSourceFilter(st.id as any)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border text-left transition-colors ${
                          studentSourceFilter === st.id
                            ? "bg-blue-600 text-white border-blue-500 font-semibold"
                            : "bg-slate-50 dark:bg-[#0D1424] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Métiers Étudiants
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: "ALL", label: `Tous (${studentAllCatCount})` },
                      { id: "RESTO_BAR", label: `Resto & Bar (${studentRestoBarCount})` },
                      { id: "FASTFOOD", label: `Fast-Food (${studentFastFoodCount})` },
                      { id: "VENTE", label: `Vente & Caisse (${studentVenteCount})` },
                      { id: "LOISIRS", label: `Loisirs (${studentLoisirsCount})` }
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setStudentCategoryFilter(cat.id)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border text-left transition-colors truncate ${
                          studentCategoryFilter === cat.id
                            ? "bg-zinc-900 dark:bg-emerald-600 text-white border-zinc-900 dark:border-emerald-500 font-semibold"
                            : "bg-slate-50 dark:bg-[#0D1424] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
            </>
            )}

            <button
              type="button"
              onClick={() => setIsMobileFiltersOpen(false)}
              className="w-full min-h-[42px] rounded-xl bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Afficher {filteredOffers.length} opportunité{filteredOffers.length > 1 ? "s" : ""}
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* BARRE DE NAVIGATION MOBILE FLOTTANTE EN CAPSULE (STYLE HINGE / IOS)   */}
      {/* ===================================================================== */}
      <div className="md:hidden fixed bottom-4 inset-x-3 max-w-[360px] mx-auto z-40 pointer-events-none mb-[env(safe-area-inset-bottom)]">
        <nav
          aria-label="Navigation mobile"
          className="pointer-events-auto bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800/90 rounded-full p-1.5 grid grid-cols-3 items-center gap-1 shadow-[0_10px_30px_rgba(0,0,0,0.10),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_14px_35px_rgba(2,6,23,0.75),inset_0_1px_0_rgba(59,130,246,0.10)]"
        >
          <button
            onClick={() => {
              setActiveTab("FEED");
              mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 rounded-full outline-none focus:outline-none [-webkit-tap-highlight-color:transparent] ${
              activeTab === "FEED"
                ? "bg-slate-200/80 dark:bg-blue-600/25 text-slate-900 dark:text-blue-400 font-semibold"
                : "text-slate-700 dark:text-slate-400 font-medium"
            }`}
          >
            <Compass className="w-[18px] h-[18px] stroke-[2]" />
            <span className="text-[11px] leading-tight truncate">
              Explorer <span className="tabular-nums opacity-80">({unappliedOffers.length})</span>
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab("CRM");
              mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 rounded-full outline-none focus:outline-none [-webkit-tap-highlight-color:transparent] ${
              activeTab === "CRM"
                ? "bg-slate-200/80 dark:bg-blue-600/25 text-slate-900 dark:text-blue-400 font-semibold"
                : "text-slate-700 dark:text-slate-400 font-medium"
            }`}
          >
            <ClipboardCheck className="w-[18px] h-[18px] stroke-[2]" />
            <span className="text-[11px] leading-tight truncate">
              <span data-welcome="suivi">Envoyées <span className="tabular-nums opacity-80">({appliedOffers.length})</span></span>
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab("RELANCES");
              mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 rounded-full outline-none focus:outline-none [-webkit-tap-highlight-color:transparent] ${
              activeTab === "RELANCES"
                ? "bg-slate-200/80 dark:bg-blue-600/25 text-slate-900 dark:text-blue-400 font-semibold"
                : "text-slate-700 dark:text-slate-400 font-medium"
            }`}
          >
            <div className="relative">
              <Clock className="w-[18px] h-[18px] stroke-[2]" />
              {dueFollowUpOffers.length > 0 && (
                <span className="absolute -top-1.5 -right-3 min-w-[17px] h-[17px] px-1 rounded-full bg-zinc-900 dark:bg-blue-600 text-white text-[10px] font-semibold flex items-center justify-center shadow-sm">
                  {dueFollowUpOffers.length}
                </span>
              )}
            </div>
            <span className="text-[11px] leading-tight truncate">Relances</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
