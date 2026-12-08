import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { redirect } from "next/navigation";
import { isOfficeRole, requireProfile } from "@/lib/profile";

// Stuurt elke gebruiker naar de juiste omgeving op basis van de rol.
async function Home() {
  const { profile } = await requireProfile();
  if (!profile) redirect("/geen-toegang");
  redirect(isOfficeRole(profile.role) ? "/kantoor" : "/aanleveren");
  return null;
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Home />
    </Suspense>
  );
}
