"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, CircleHelp, FileText, ListChecks, LoaderCircle, Mail, Send, Settings2, X, Zap } from "lucide-react";
import { contactRank } from "@/lib/relevance";
import { matchesMarketProfile } from "@/lib/market-match";
import type { Offer, StudentCvProfile, UserProfile } from "@/lib/types";

const companyKey = (offer: Offer) => offer.company.trim().toLowerCase();
const addressKey = (offer: Offer) => offer.selectedEmail.trim().toLowerCase();
const sameRecipient = (a: Offer, b: Offer) => companyKey(a) === companyKey(b) || addressKey(a) === addressKey(b);

type GmailSettings = { sender: string; password: string };
const configuredGmail = (settings: GmailSettings) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.sender) && /^[a-z]{16}$/i.test(settings.password);

export function useGmailSettings(accountKey: string, defaultEmail: string) {
  const [stored, setStored] = useState<{ key: string; settings: GmailSettings } | null>(null);
  const key = accountKey ? "ttj_gmail_sender_v1_" + accountKey : "";
  const settings = stored?.key === key ? stored.settings : { sender: defaultEmail, password: "" };

  useEffect(() => {
    if (!key) return;
    try {
      const sender = localStorage.getItem(key);
      if (sender) {
        setStored({ key, settings: { sender, password: "" } });
      }
    } catch { /* The user can set up Gmail again from the profile. */ }
  }, [key]);

  function save(draft: GmailSettings) {
    if (!key) return false;
    const next = { sender: draft.sender.trim(), password: draft.password.replace(/\s/g, "") };
    if (next.password && !configuredGmail(next)) return false;
    try {
      if (next.sender) localStorage.setItem(key, next.sender);
      else localStorage.removeItem(key);
      setStored({ key, settings: next });
      return true;
    } catch { return false; }
  }

  return { settings, save, ready: configuredGmail(settings), accountKey };
}

export function GmailProfileSettings({ account, stage, alternance, onImport }: {
  account: ReturnType<typeof useGmailSettings>;
  stage?: StudentCvProfile;
  alternance?: StudentCvProfile;
  onImport: (kind: "TECH" | "STAGE") => void;
}) {
  const [draft, setDraft] = useState(account.settings);
  const [message, setMessage] = useState("");
  useEffect(() => setDraft(account.settings), [account.settings.sender, account.settings.password]);
  return <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0D1424]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
        <Mail className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" /> Envoi automatique Gmail
      </h3>
      {account.ready && <span className="rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">Prêt pour cette session</span>}
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid min-w-0 content-start gap-1.5 font-medium text-slate-700 dark:text-slate-300">Adresse Gmail
        <input type="email" autoComplete="email" value={draft.sender} onChange={event => setDraft({ ...draft, sender: event.target.value })}
          className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-normal dark:border-slate-700 dark:bg-[#080E1D]" />
      </label>
      <label className="grid min-w-0 content-start gap-1.5 font-medium text-slate-700 dark:text-slate-300">Mot de passe d’application
        <input type="password" placeholder="16 lettres" autoComplete="off" spellCheck={false} value={draft.password}
          onChange={event => setDraft({ ...draft, password: event.target.value })}
          className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-normal dark:border-slate-700 dark:bg-[#080E1D]" />
      </label>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      {([{ kind: "TECH", label: "Alternance", cv: alternance }, { kind: "STAGE", label: "Stage", cv: stage }] as const).map(item => (
        <button key={item.kind} type="button" onClick={() => onImport(item.kind)}
          className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-left hover:border-blue-400 dark:border-slate-700 dark:bg-[#080E1D] dark:hover:border-blue-500">
          <FileText className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span className="grid min-w-0 gap-0.5">
            <span className="font-semibold">{item.label}</span>
            <span className="truncate text-slate-500 dark:text-slate-400" title={item.cv?.fileName}>{item.cv?.fileName || "Importer un PDF"}</span>
          </span>
        </button>
      ))}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white" onClick={() => {
        setMessage(account.save(draft) ? (draft.password.trim() ? "Gmail prêt pour cette session." : "Mot de passe retiré de cette session.") :
          "Vérifie l’adresse et les 16 lettres du mot de passe d’application.");
      }}>Enregistrer Gmail</button>
      {message && <p role="status" className="text-slate-600 dark:text-slate-300">{message}</p>}
    </div>
    <details className="group border-t border-slate-200 pt-2.5 dark:border-slate-800">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-slate-700 marker:content-[''] dark:text-slate-300">
        <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" /> Comment fonctionne l’envoi ?
      </summary>
      <p className="mt-2 leading-relaxed text-slate-600 dark:text-slate-400">
        Enregistre ton code Gmail ici. Dans le radar, choisis tes entreprises, puis clique sur « Générer et envoyer ». La V3 rédige chaque lettre et joint le CV de l’onglet actif.
      </p>
      <Link href="/guide-email" target="_blank" rel="noopener" className="mt-2 inline-block font-medium text-blue-700 underline dark:text-blue-300">Voir le guide complet</Link>
    </details>
  </section>;
}

export function useBatchApplications({ profile, offers, cv, category, gmail, onSent }: {
  profile: UserProfile;
  offers: Offer[];
  cv?: StudentCvProfile;
  category: "TECH" | "STAGE" | "STUDENT_JOB";
  gmail: GmailSettings;
  onSent: (offer: Offer) => Promise<void>;
}) {
  const [picked, setPicked] = useState<Offer[]>([]);
  const [limit, setLimit] = useState<5 | 10>(5);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [feedback, setFeedback] = useState("");
  const [uncertain, setUncertain] = useState<Offer[]>([]);
  const running = useRef(false);
  const cancel = useRef(false);
  const identity = useRef(profile.email);
  identity.current = profile.email;

  useEffect(() => {
    setPicked([]);
    setUncertain([]);
    setFeedback("");
    return () => { cancel.current = true; };
  }, [profile.email]);

  useEffect(() => {
    setPicked([]);
    return () => { cancel.current = true; };
  }, [category]);

  const followed = offers.filter(offer => offer.status === "Postulé");
  const followedCompanies = new Set(followed.map(companyKey));
  const followedAddresses = new Set(followed.map(addressKey));
  const isEligible = (offer: Offer) => offer.status !== "Postulé" &&
    category !== "STUDENT_JOB" && matchesMarketProfile(offer, profile, category) && contactRank(offer.selectedEmail, offer.category === "STAGE") >= 0 &&
    !followedCompanies.has(companyKey(offer)) && !followedAddresses.has(addressKey(offer)) &&
    !uncertain.some(previous => sameRecipient(previous, offer));
  const isPicked = (offer: Offer) => picked.some(item => item.id === offer.id);
  const canPick = (offer: Offer) => !busy && (isPicked(offer) ||
    (isEligible(offer) && picked.length < limit && !picked.some(previous => sameRecipient(previous, offer))));

  function toggle(offer: Offer) {
    if (!canPick(offer)) return;
    setPicked(previous => isPicked(offer) ? previous.filter(item => item.id !== offer.id) : [...previous, offer]);
  }

  function selectVisible(visible: Offer[]) {
    const next = picked.slice();
    for (const offer of visible) {
      if (next.length >= limit) break;
      if (isEligible(offer) && !next.some(item => sameRecipient(item, offer))) next.push(offer);
    }
    setPicked(next);
  }

  async function send() {
    if (!cv || !configuredGmail(gmail) || running.current) return;
    const queue: Offer[] = [];
    for (const previous of picked) {
      const current = offers.find(offer => offer.id === previous.id);
      if (current && isEligible(current) && !queue.some(offer => sameRecipient(current, offer))) queue.push(current);
    }
    if (!queue.length) return;
    running.current = true;
    cancel.current = false;
    setBusy(true);
    setFeedback("");
    const startEmail = profile.email;
    const { smtpAppPassword, ...candidate } = profile;
    candidate.targetMode = candidate.targetMode === "STUDENT_JOB" ? "TECH_ALTERNANCE" : candidate.targetMode;
    let sent = 0;
    let fallback = 0;
    let problem = "";

    try {
      const bytes = Uint8Array.from(atob(cv.base64), char => char.charCodeAt(0));
      const pdf = new Blob([bytes], { type: "application/pdf" });
      for (let index = 0; index < queue.length; index += 1) {
        if (cancel.current || identity.current !== startEmail) break;
        const offer = queue[index];
        setProgress(`Génération ${index + 1}/${queue.length} · ${offer.company}`);
        let letter: string;
        let usedFallback = false;
        try {
          const generated = await fetch("/api/generate-gemini", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ offerId: offer.id, offerData: offer, userProfile: candidate,
              mode: "BATCH_APPLICATION", companyIntel: offer.websiteIntel }),
            signal: AbortSignal.timeout(32000)
          });
          const data = await generated.json();
          if (!generated.ok || typeof data.letter !== "string" || !data.letter.trim()) {
            problem = data.error || "La lettre n’a pas pu être générée.";
            break;
          }
          letter = data.letter;
          usedFallback = Boolean(data.isFallback);
        } catch {
          problem = "La génération de la lettre a été interrompue.";
          break;
        }

        if (cancel.current || identity.current !== startEmail) break;
        setProgress(`Envoi ${index + 1}/${queue.length} · ${offer.company}`);
        const body = new FormData();
        body.set("cv", pdf, cv.fileName || "CV.pdf");
        body.set("sender", gmail.sender);
        body.set("password", gmail.password);
        body.set("messages", JSON.stringify([{
          id: offer.id, to: offer.selectedEmail.trim(),
          subject: ("Candidature – " + offer.title).replace(/[\r\n]+/g, " ").slice(0, 200), body: letter
        }]));

        try {
          const response = await fetch("/api/send-applications", { method: "POST", body });
          const data = await response.json();
          if (!response.ok && (response.status < 500 || response.status === 502) && data.error) {
            problem = data.error || "Gmail a refusé la demande.";
            break;
          }
          if (!response.ok || !data.results?.some((result: { id: string; sent: boolean }) => result.id === offer.id && result.sent)) {
            throw new Error("Unconfirmed send");
          }
        } catch {
          setUncertain(previous => [...previous, offer]);
          setPicked(previous => previous.filter(item => item.id !== offer.id));
          problem = `Envoi non confirmé pour ${offer.company}. Vérifie cet envoi dans Gmail avant de réessayer.`;
          break;
        }

        sent++;
        if (usedFallback) fallback++;
        setPicked(previous => previous.filter(item => item.id !== offer.id));
        if (identity.current !== startEmail) break;
        await onSent({ ...offer, generatedLetter: letter });
        if (index + 1 < queue.length && !cancel.current) {
          setProgress("Pause de 5 secondes avant la prochaine candidature…");
          await new Promise(resolve => setTimeout(resolve, 5000));
        }
      }
    } catch {
      problem = "La série a été interrompue.";
    } finally {
      running.current = false;
      setBusy(false);
      setProgress("");
      setFeedback([`${sent}/${queue.length} envoi(s) confirmé(s).`,
        fallback ? `${fallback} lettre(s) préparée(s) avec le modèle personnalisé de secours.` : "",
        problem || (cancel.current ? "Série arrêtée." : "")].filter(Boolean).join(" "));
    }
  }

  return { picked, limit, gmailReady: configuredGmail(gmail), busy, progress, feedback, isEligible, isPicked, canPick, toggle, selectVisible, send,
    setLimit: (value: 5 | 10) => { setLimit(value); setPicked(previous => previous.slice(0, value)); },
    clear: () => setPicked([]),
    stop: () => { cancel.current = true; setProgress("Arrêt demandé. L’envoi en cours peut se terminer."); } };
}

export function BatchApplications({ batch, visible, cv, onConfigure, onTutorial }: {
  batch: ReturnType<typeof useBatchApplications>;
  visible: Offer[];
  cv?: StudentCvProfile;
  onConfigure: () => void;
  onTutorial: () => void;
}) {
  const count = batch.picked.length;
  const hasSelection = count > 0;
  const needsSetup = !batch.gmailReady || !cv;
  const canSelect = !batch.busy && count < batch.limit && visible.some(offer => !batch.isPicked(offer) && batch.canPick(offer));

  return (
    <form
      aria-label="Candidatures groupées"
      data-welcome="lots"
      className="overflow-hidden rounded-xl border border-slate-200 bg-white text-xs text-slate-900 dark:border-slate-800 dark:bg-[#0D1424] dark:text-slate-100"
      onSubmit={event => { event.preventDefault(); void batch.send(); }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5 sm:px-4">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400">
            <Zap className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="grid gap-0.5">
            <span className="text-sm font-semibold">Candidatures groupées</span>
            <span className={hasSelection ? "font-medium text-blue-700 dark:text-blue-300" : "text-slate-500 dark:text-slate-400"}>
              {hasSelection ? `${count}/${batch.limit} sélectionnées` : "Coche les entreprises à contacter"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Taille du lot" className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-[#080E1D]">
            {([5, 10] as const).map(size => (
              <button key={size} type="button" aria-label={`Lot de ${size}`} aria-pressed={batch.limit === size}
                disabled={batch.busy} onClick={() => batch.setLimit(size)}
                className={`min-h-7 min-w-8 rounded-md px-2 font-semibold tabular-nums transition-colors disabled:opacity-50 ${batch.limit === size
                  ? "bg-blue-100 text-blue-800 dark:bg-blue-600/25 dark:text-blue-200"
                  : "text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800"}`}>
                {size}
              </button>
            ))}
          </div>
          <button type="button" disabled={!canSelect} onClick={() => batch.selectVisible(visible)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
            <ListChecks className="h-4 w-4" aria-hidden="true" /> Sélection rapide
          </button>
          <button type="button" onClick={onTutorial} className="inline-flex min-h-8 items-center rounded-lg px-2 font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            Tutoriel
          </button>
          <Link href="/guide-email" target="_blank" rel="noopener" aria-label="Guide de l’envoi automatique" title="Guide de l’envoi automatique"
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-300">
            <CircleHelp className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {(hasSelection || batch.busy || batch.feedback) && (
        <div className="space-y-2.5 border-t border-slate-200 bg-slate-50/80 px-3 py-2.5 dark:border-slate-800 dark:bg-[#0D192D] sm:px-4">
          {hasSelection && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <details className="group min-w-0 max-w-full">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-blue-700 marker:content-[''] dark:text-blue-300">
                    <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
                    Destinataires ({count})
                  </summary>
                  <ul className="mt-1.5 max-h-32 space-y-1 overflow-y-auto pl-5 text-slate-600 dark:text-slate-300">
                    {batch.picked.map(offer => (
                      <li key={offer.id} className="break-all">
                        <span className="font-semibold">{offer.company}</span> · {offer.selectedEmail}
                      </li>
                    ))}
                  </ul>
                </details>
                {cv && <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate" title={cv.fileName}>{cv.fileName}</span>
                </span>}
              </div>

              {!batch.busy && (
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={batch.clear} className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800">
                    <X className="h-3.5 w-3.5" aria-hidden="true" /> Désélectionner
                  </button>
                  {needsSetup ? (
                    <button type="button" onClick={onConfigure} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-50 px-3 font-semibold text-blue-800 hover:bg-blue-100 dark:bg-blue-600/15 dark:text-blue-200 dark:hover:bg-blue-600/25">
                      <Settings2 className="h-3.5 w-3.5" aria-hidden="true" /> {cv ? "Configurer Gmail" : "Ajouter le CV"}
                    </button>
                  ) : (
                    <button type="submit" className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 font-semibold text-white hover:bg-blue-500">
                      <Send className="h-3.5 w-3.5" aria-hidden="true" /> Générer et envoyer
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {batch.busy && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="flex items-center gap-2 text-blue-700 dark:text-blue-300">
                <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /> {batch.progress || "Envoi en cours…"}
              </p>
              <button type="button" onClick={batch.stop} className="font-medium text-slate-600 underline dark:text-slate-300">Arrêter après l’action en cours</button>
            </div>
          )}
          {batch.feedback && <p role="status" className="text-slate-700 dark:text-slate-200">{batch.feedback}</p>}
        </div>
      )}
    </form>
  );
}
