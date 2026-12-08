import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { Loading } from "@/components/loading";
import { requireProfile } from "@/lib/profile";
import { Uploader } from "../uploader";

const STATUS: Record<string, string> = {
  received: "Ontvangen",
  extracting: "Wordt gelezen",
  to_review: "Bij het kantoor",
  approved: "Goedgekeurd",
  posted: "Geboekt",
  rejected: "Afgekeurd",
  duplicate: "Dubbel",
  post_failed: "Bij het kantoor",
};

async function Administration({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  if (!profile) redirect("/geen-toegang");

  const { data: administration } = await supabase
    .from("administrations")
    .select("id, name, inbound_alias")
    .eq("id", id)
    .maybeSingle();
  if (!administration) notFound();

  const { data: documents } = await supabase
    .from("documents")
    .select("id, original_filename, source, status, received_at")
    .eq("administration_id", id)
    .order("received_at", { ascending: false })
    .limit(20);

  const domain = (profile.office as unknown as { inbound_mail_domain: string | null } | null)?.inbound_mail_domain;

  return (
    <>
      <AppHeader title={administration.name} subtitle="Aanleveren" />
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-6">
        <Link href="/aanleveren" className="text-sm text-teal-700">← Andere administratie</Link>
        <Uploader administrationId={administration.id} />
        {domain && (
          <p className="text-sm text-slate-600">
            Of mail facturen naar <span className="font-medium text-slate-900">{administration.inbound_alias}@{domain}</span>
          </p>
        )}
        <section>
          <h2 className="mb-2 font-semibold">Laatst aangeleverd</h2>
          {documents?.length ? (
            <ul className="flex flex-col gap-2 text-sm">
              {documents.map((d) => (
                <li key={d.id} className="flex justify-between gap-3 rounded bg-white px-3 py-2 shadow-sm">
                  <span className="truncate">
                    {d.original_filename ?? "Document"}
                    <span className="ml-2 text-slate-500">
                      {new Date(d.received_at).toLocaleDateString("nl-NL", { timeZone: "Europe/Amsterdam" })}
                      {d.source === "mail" ? " · mail" : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-slate-600">{STATUS[d.status] ?? d.status}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-600">Nog niets aangeleverd.</p>
          )}
        </section>
      </main>
    </>
  );
}

export default function Page(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Loading />}>
      <Administration {...props} />
    </Suspense>
  );
}
