"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ClipboardCheck, GraduationCap, ListFilter, Mail, Radar, UserRound, X } from "lucide-react";

const steps = [
  {
    target: "profil",
    icon: UserRound,
    title: "Prépare ton profil",
    description: "Dans Mon profil et paramètres, vérifie la filière, le métier recherché et les villes qui t’intéressent. Ajoute la civilité à utiliser dans les lettres.",
    action: "Importe le PDF que tu souhaites joindre. Tu peux choisir un CV pour le stage et un autre pour l’alternance."
  },
  {
    target: "contrat",
    icon: GraduationCap,
    title: "Choisis ton type de recherche",
    description: "Clique sur Stage ou Alternance pour afficher les opportunités du contrat que tu recherches.",
    action: "Chaque onglet utilise son propre CV si tu l’as importé dans ton profil."
  },
  {
    target: "scan",
    icon: Radar,
    title: "Lance un scan du marché",
    description: "Clique sur Scanner pour rechercher de nouvelles opportunités. Le radar utilise le métier et les villes de ton profil.",
    action: "Un résultat du marché caché peut convenir à ton profil même sans annonce ouverte."
  },
  {
    target: "filtres",
    icon: ListFilter,
    title: "Affiche les offres qui t’intéressent",
    description: "Utilise la barre de recherche pour filtrer les résultats visibles par entreprise, compétence ou ville.",
    action: "Le filtre E-mail direct sert à repérer les entreprises joignables depuis la V3."
  },
  {
    target: "lots",
    icon: Mail,
    title: "Sélectionne les entreprises à contacter",
    description: "Configure Gmail dans ton profil avec un mot de passe d’application Google. Dans le radar, coche des entreprises, choisis un lot de 5 ou 10 et vérifie les destinataires et le CV.",
    action: "Clique sur Générer et envoyer, puis garde le radar ouvert pendant le lot."
  },
  {
    target: "suivi",
    icon: ClipboardCheck,
    title: "Retrouve tes candidatures",
    description: "Le bouton Candidatures ou Envoyées ouvre ton suivi. Les envois confirmés y apparaissent avec leur statut.",
    action: "Utilise À relancer pour retrouver les entreprises auprès desquelles tu peux faire un suivi."
  }
];

export function WelcomeTutorial({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<DOMRect | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { target, icon: Icon, title, description, action } = steps[index];
  const last = index === steps.length - 1;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    next.current?.focus();
    return () => { if (element?.open) element.close(); };
  }, []);

  useEffect(() => {
    const findTarget = () => Array.from(document.querySelectorAll<HTMLElement>(`[data-welcome="${target}"]`))
      .find(element => element.getClientRects().length > 0);
    const measure = () => {
      const rect = findTarget()?.getBoundingClientRect();
      setSpotlight(rect && rect.bottom > 0 && rect.top < innerHeight ? rect : null);
    };
    findTarget()?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    const frame = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [target]);

  const above = Boolean(spotlight && spotlight.top > 310 && spotlight.top > window.innerHeight - spotlight.bottom);
  const position = spotlight ? (above
    ? { bottom: Math.max(12, window.innerHeight - spotlight.top + 16) }
    : { top: Math.min(spotlight.bottom + 16, Math.max(12, window.innerHeight - 325)) }) : { top: "15%" };

  function changeStep(index: number) {
    setIndex(index);
    requestAnimationFrame(() => heading.current?.focus());
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="welcome-tutorial-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 m-0 h-[100dvh] max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 text-slate-900 backdrop:bg-transparent dark:text-slate-100"
    >
      {spotlight ? (
        <div aria-hidden="true" className="pointer-events-none fixed rounded-xl border-2 border-blue-400 shadow-[0_0_0_180vmax_rgba(2,6,23,0.65)]"
          style={{ top: Math.max(0, spotlight.top - 4), left: Math.max(0, spotlight.left - 4),
            width: Math.min(window.innerWidth - Math.max(0, spotlight.left - 4), spotlight.width + 8),
            height: Math.min(window.innerHeight - Math.max(0, spotlight.top - 4), spotlight.height + 8) }} />
      ) : <div aria-hidden="true" className="absolute inset-0 bg-slate-950/65" />}
      <div style={position}
        className="fixed inset-x-4 mx-auto max-h-[min(55dvh,29rem)] max-w-md space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-[#0D1424] sm:p-5">
        <header className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Prise en main · Étape {index + 1} sur {steps.length}</p>
            <h2 id="welcome-tutorial-title" ref={heading} tabIndex={-1} className="text-xl font-semibold tracking-tight focus:outline-none">
              {title}
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer le tutoriel"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-slate-400 dark:hover:bg-slate-800">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">{description}</p>
        </div>
        <p className="rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-600 dark:bg-[#101D34] dark:text-slate-300">{action}</p>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          {index === 0 ? (
            <button type="button" onClick={onClose} className="rounded-lg px-2 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
              Passer le tutoriel
            </button>
          ) : (
            <button type="button" onClick={() => changeStep(index - 1)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Précédent
            </button>
          )}
          <button type="button" ref={next} onClick={() => { if (last) onClose(); else changeStep(index + 1); }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-500 focus-visible:ring-2 focus-visible:ring-blue-400">
            {last ? <>Aller au radar <Check className="h-4 w-4" aria-hidden="true" /></>
              : <>Suivant <ArrowRight className="h-4 w-4" aria-hidden="true" /></>}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
