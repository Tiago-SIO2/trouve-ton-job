"use client";

import { useState } from "react";

export default function LocalAccessPage() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/local-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code })
      });
      if (!response.ok) {
        const data = await response.json();
        setError(data.error || "Accès indisponible.");
        return;
      }
      window.location.replace("/connexion");
    } catch {
      setError("Impossible de joindre le serveur.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-slate-950 p-6 text-slate-100">
      <section className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-lg">
        <p className="text-sm font-semibold text-blue-400">TrouveTonJob V3</p>
        <h1 className="mt-2 text-2xl font-bold">Accès à la bêta V3</h1>
        <p className="mt-2 text-sm text-slate-400">Saisis le code d’invitation pour entrer.</p>
        <form className="mt-6 grid gap-4" onSubmit={submit}>
          <label className="grid gap-1 text-sm">
            Code d’invitation
            <input required type="password" autoComplete="off" value={code} onChange={event => setCode(event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2" />
          </label>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <button type="submit" disabled={pending} className="rounded-lg bg-blue-600 px-4 py-2 font-semibold hover:bg-blue-500 disabled:opacity-50">
            {pending ? "Vérification…" : "Entrer"}
          </button>
        </form>
        <p className="mt-4 text-xs text-slate-400">Bêta de test. Crée un profil de test ou importe un CV fictif.</p>
      </section>
    </main>
  );
}
