import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "office_admin" | "office_staff" | "client";

export const ROLE_LABELS: Record<Role, string> = {
  office_admin: "Kantoorbeheerder",
  office_staff: "Kantoormedewerker",
  client: "Klant",
};

export function isOfficeRole(role: Role) {
  return role === "office_admin" || role === "office_staff";
}

// Haalt de ingelogde gebruiker en diens profiel op, of stuurt naar /login.
export async function requireProfile() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("user_id, role, full_name, office:offices(id, name, inbound_mail_domain)")
    .eq("user_id", auth.user.id)
    .single();

  return { supabase, user: auth.user, profile };
}
