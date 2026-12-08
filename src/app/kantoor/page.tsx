import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { isOfficeRole, requireProfile, ROLE_LABELS } from "@/lib/profile";

const PACKAGE_LABELS = { exact: "Exact Online", afas: "AFAS Profit" } as const;

// Startpunt voor kantoormedewerkers. De werkvoorraad volgt in mijlpaal M2.
async function OfficeHome() {
  const { supabase, profile } = await requireProfile();
  if (!profile) redirect("/geen-toegang");
  if (!isOfficeRole(profile.role)) redirect("/aanleveren");

  const office = Array.isArray(profile.office) ? profile.office[0] : profile.office;
  const { data: administrations } = await supabase
    .from("administrations")
    .select("id, name, package, inbound_alias, active")
    .order("name");

  return (
    <>
      <AppHeader
        title={office?.name ?? "Kantoor"}
        subtitle={`${profile.full_name ?? ""} · ${ROLE_LABELS[profile.role]}`}
      />
      <main className="mx-auto w-full max-w-5xl p-6">
        <h1 className="mb-4 text-xl font-semibold">Administraties</h1>
        {administrations?.length ? (
          <table className="w-full overflow-hidden rounded-lg bg-white text-sm shadow-sm">
            <thead className="bg-slate-100 text-left">
              <tr>
                <th className="p-3">Naam</th>
                <th className="p-3">Pakket</th>
                <th className="p-3">Aanleveradres</th>
              </tr>
            </thead>
            <tbody>
              {administrations.map((a) => (
                <tr key={a.id} className="border-t border-slate-100">
                  <td className="p-3">{a.name}</td>
                  <td className="p-3">{PACKAGE_LABELS[a.package as keyof typeof PACKAGE_LABELS]}</td>
                  <td className="p-3 font-mono text-xs">
                    {a.inbound_alias}@{office?.inbound_mail_domain ?? "(domein nog instellen)"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-600">Nog geen administraties.</p>
        )}
      </main>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <OfficeHome />
    </Suspense>
  );
}
