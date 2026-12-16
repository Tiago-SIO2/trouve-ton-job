import Link from "next/link";
import { ArrowLeft, ArrowUpRight, FileText, KeyRound, ListChecks, MailCheck, Timer } from "lucide-react";

const steps = [
  {
    icon: KeyRound,
    title: "Configure Gmail",
    text: "Active la validation en deux étapes dans ton compte Google. Si ton compte est éligible, crée un mot de passe d’application. Dans « Mon profil et paramètres », ajoute ton adresse et ce code dans « Envoi automatique Gmail ».",
    href: "https://myaccount.google.com/apppasswords",
    linkLabel: "Créer un mot de passe d’application"
  },
  {
    icon: FileText,
    title: "Ajoute tes CV",
    text: "Dans le même panneau, importe ton CV Stage et ton CV Alternance. Le radar sélectionne le CV de l’onglet actif et affiche le fichier qui sera joint."
  },
  {
    icon: ListChecks,
    title: "Lance un lot depuis le radar",
    text: "Choisis 5 ou 10, coche les entreprises, puis ouvre « Destinataires » pour vérifier les adresses. Clique sur « Générer et envoyer » et garde la page ouverte."
  }
];

export default function EmailGuide() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#080B14] dark:text-slate-100">
      <div className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1424]">
        <nav className="mx-auto max-w-5xl px-5 py-4 sm:px-8" aria-label="Retour">
          <Link href="/" className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-blue-300">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour au radar
          </Link>
        </nav>
      </div>
      <article className="mx-auto max-w-5xl space-y-7 px-5 py-8 sm:px-8 sm:py-12">
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Envoi automatique des candidatures</h1>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Depuis le radar, envoie des lettres personnalisées avec ton CV par lots de 5 ou 10 via Gmail.
          </p>
        </header>

        <ol className="grid gap-3 md:grid-cols-3">
          {steps.map(({ icon: Icon, title, text, href, linkLabel }) => (
            <li key={title} className="flex flex-col items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1424]">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-600/15 dark:text-blue-300">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="font-semibold">{title}</h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{text}</p>
              {href && <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-300">
                {linkLabel} <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </a>}
            </li>
          ))}
        </ol>

        <div className="grid gap-3 sm:grid-cols-2">
          <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1424]">
            <h2 className="flex items-center gap-2 font-semibold"><Timer className="h-4 w-4 text-blue-500" aria-hidden="true" /> Pendant l’envoi</h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">Gemini rédige une lettre à partir de ton profil et de la mission. La V3 joint ton CV et envoie les messages depuis Gmail, avec cinq secondes de pause. Tu peux arrêter la série après l’action en cours.</p>
          </section>
          <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1424]">
            <h2 className="flex items-center gap-2 font-semibold"><MailCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Après l’envoi</h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">Les candidatures confirmées par Gmail apparaissent dans ton suivi. Ton adresse reste mémorisée dans ce navigateur et le mot de passe d’application reste disponible tant que le radar est ouvert.</p>
          </section>
        </div>

        <a href="https://support.google.com/accounts/answer/185833?hl=fr" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-300">
          Aide Google sur les mots de passe d’application <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </article>
    </main>
  );
}
