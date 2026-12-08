"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        // Alleen uitgenodigde gebruikers kunnen inloggen.
        shouldCreateUser: false,
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) {
      setState("error");
      setMessage("Inloggen lukte niet. Controleer je e-mailadres of vraag het kantoor om een uitnodiging.");
    } else {
      setState("sent");
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Finova Facturen</h1>
        <p className="mt-1 text-sm text-slate-600">Log in met de link die we naar je e-mail sturen.</p>
      </div>

      {state === "sent" ? (
        <p className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">
          Check je mail: we hebben een inloglink gestuurd naar <strong>{email}</strong>.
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
            {state === "sending" ? "Bezig..." : "Stuur inloglink"}
          </button>
          {state === "error" && <p className="text-sm text-red-700">{message}</p>}
        </form>
      )}
    </main>
  );
}
