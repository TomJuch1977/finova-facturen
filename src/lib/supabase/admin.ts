import "server-only";
import { createClient } from "@supabase/supabase-js";

// Service-role client voor achtergrondwerk (wachtrij, mail-inbound).
// Omzeilt Row Level Security: alleen gebruiken in server-code zonder
// gebruikersinvoer die bepaalt welke administratie geraakt wordt.
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY ontbreekt");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
