"use client";

import Link from "next/link";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const supabase = createClient();
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/wachtwoord-instellen`,
    });
    // Altijd dezelfde melding, zodat niet te zien is welke adressen bestaan.
    setState("sent");
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Wachtwoord vergeten</h1>
      {state === "sent" ? (
        <p className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">
          Als dit adres bij ons bekend is, ontvang je een mail met een link om een nieuw wachtwoord in te stellen.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <label className="text-sm font-medium" htmlFor="email">
            E-mailadres
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2"
          />
          <button
            type="submit"
            disabled={state === "sending"}
            className="rounded-lg bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-50"
          >
            Stuur herstellink
          </button>
        </form>
      )}
      <Link href="/login" className="text-sm text-slate-600 underline">
        Terug naar inloggen
      </Link>
    </main>
  );
}
