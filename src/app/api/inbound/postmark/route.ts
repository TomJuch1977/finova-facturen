import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { aliasFromRecipient, usableAttachments, type PostmarkInbound } from "@/lib/inbound/postmark";
import { runExtractJobs } from "@/lib/extraction/process";

function authorized(request: Request) {
  const user = process.env.INBOUND_WEBHOOK_USER;
  const pass = process.env.INBOUND_WEBHOOK_PASS;
  if (!user || !pass) return false;
  const expected = Buffer.from(`Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`);
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// Mail aan <alias>@<aanleverdomein> wordt per bijlage een document in die
// administratie. Antwoordt altijd 200 (behalve bij verkeerde inlog), zodat
// Postmark niet blijft herhalen bij mails die we bewust overslaan.
export async function POST(request: Request) {
  if (!authorized(request)) return new Response("Niet toegestaan", { status: 401 });

  const mail = (await request.json()) as PostmarkInbound;
  const domain = process.env.INBOUND_MAIL_DOMAIN ?? "";
  const alias = aliasFromRecipient(mail, domain);
  if (!alias) return Response.json({ skipped: "onbekend adres" });

  const admin = createAdminClient();
  const { data: rows } = await admin.rpc("administration_by_alias", { p_alias: alias });
  const administration = rows?.[0] as { id: string; active: boolean } | undefined;
  if (!administration?.active) return Response.json({ skipped: "geen actieve administratie" });

  let created = 0;
  for (const file of usableAttachments(mail)) {
    const id = randomUUID();
    const sha256 = createHash("sha256").update(file.buffer).digest("hex");
    const path = `${administration.id}/${id}.${file.ext}`;

    const { data: existing } = await admin
      .from("documents")
      .select("id")
      .eq("administration_id", administration.id)
      .eq("sha256", sha256)
      .maybeSingle();
    if (existing) continue;

    const upload = await admin.storage.from("documents").upload(path, file.buffer, { contentType: file.mime });
    if (upload.error) {
      console.error("Inbound upload mislukt:", upload.error.message);
      continue;
    }
    const { error } = await admin.from("documents").insert({
      id,
      administration_id: administration.id,
      source: "mail",
      storage_path: path,
      sha256,
      mime_type: file.mime,
      original_filename: file.name,
      mail_from: mail.FromFull?.Email ?? mail.From ?? null,
      mail_subject: mail.Subject?.slice(0, 300) ?? null,
    });
    if (error) {
      console.error("Inbound document opslaan mislukt:", error.message);
      await admin.storage.from("documents").remove([path]);
      continue;
    }
    created++;
  }

  if (created) after(() => runExtractJobs(createAdminClient(), created));
  return Response.json({ created });
}
