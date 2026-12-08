import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { runExtractJobs } from "@/lib/extraction/process";

// Wordt elke minuut aangeroepen door een cron (Vercel Cron of Supabase pg_cron)
// met "Authorization: Bearer <CRON_SECRET>".
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return new Response("Niet toegestaan", { status: 401 });
  }
  const results = await runExtractJobs(createAdminClient(), 5);
  return Response.json({ processed: results.length, failed: results.filter((r) => !r.ok).length });
}
