"use server";

import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runExtractJobs } from "@/lib/extraction/process";

// Na een upload direct de wachtrij laten draaien, zodat de klant niet op de
// cron hoeft te wachten. De cron blijft het vangnet.
export async function startProcessing(count: number) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  const limit = Math.min(Math.max(Math.trunc(count) || 1, 1), 10);
  after(() => runExtractJobs(createAdminClient(), limit));
}
