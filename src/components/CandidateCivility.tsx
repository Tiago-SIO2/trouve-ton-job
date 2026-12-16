import type { UserProfile } from "@/lib/types";

export function CandidateCivility({ value, onChange }: {
  value?: UserProfile["civility"];
  onChange: (value: UserProfile["civility"]) => void;
}) {
  return (
    <label className="grid gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
      Civilité pour les lettres
      <select value={value || ""} onChange={event => {
        const value = event.target.value;
        onChange(value === "MADAME" || value === "MONSIEUR" ? value : undefined);
      }} className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#080E1D] dark:text-slate-100">
        <option value="">Formulation neutre</option>
        <option value="MADAME">Madame</option>
        <option value="MONSIEUR">Monsieur</option>
      </select>
    </label>
  );
}
