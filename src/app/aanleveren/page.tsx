import { Suspense } from "react";
import { Loading } from "@/components/loading";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { requireProfile } from "@/lib/profile";

// Startpunt voor klanten: kies de administratie om voor aan te leveren.
async function ClientHome() {
  const { supabase, profile } = await requireProfile();
  if (!profile) redirect("/geen-toegang");

  const { data: administrations } = await supabase
    .from("administrations")
    .select("id, name")
    .eq("active", true)
    .order("name");

  return (
    <>
      <AppHeader title="Aanleveren" subtitle={profile.full_name ?? undefined} />
      <main className="mx-auto w-full max-w-md p-6">
        <h1 className="mb-4 text-xl font-semibold">Kies je administratie</h1>
        {administrations?.length ? (
          <ul className="flex flex-col gap-3">
            {administrations.map((a) => (
              <li key={a.id}>
                <Link href={`/aanleveren/${a.id}`} className="block rounded-lg bg-white p-4 shadow-sm hover:bg-slate-50">
                  {a.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-600">
            Je bent nog niet aan een administratie gekoppeld. Vraag je administratiekantoor om toegang.
          </p>
        )}
      </main>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <ClientHome />
    </Suspense>
  );
}
