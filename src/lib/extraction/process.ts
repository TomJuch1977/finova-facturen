import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkExtraction, type Warning } from "./checks";
import { extractWithClaude, READABLE_TYPES } from "./claude";
import { matchSupplier } from "../supplier-match";

// Verwerkt één document: herkennen, controleren, leverancier zoeken en een
// boekingsvoorstel klaarzetten in de werkvoorraad (status to_review).
export async function processDocument(admin: SupabaseClient, documentId: string) {
  const { data: doc, error } = await admin
    .from("documents")
    .select("id, administration_id, storage_path, mime_type, status")
    .eq("id", documentId)
    .single();
  if (error || !doc) throw new Error(`Document niet gevonden: ${error?.message}`);
  if (doc.status !== "received" && doc.status !== "extracting") return;

  await admin.from("documents").update({ status: "extracting" }).eq("id", doc.id);

  if (!(READABLE_TYPES as readonly string[]).includes(doc.mime_type)) {
    await toReview(admin, doc.id, [{ field: "document", message: "Bestandstype niet automatisch leesbaar; handmatig invullen." }]);
    return;
  }

  const file = await admin.storage.from("documents").download(doc.storage_path);
  if (file.error) throw new Error(`Download mislukt: ${file.error.message}`);
  const buffer = Buffer.from(await file.data.arrayBuffer());

  const result = await extractWithClaude(buffer, doc.mime_type);
  const e = result.extraction;
  const warnings: Warning[] = checkExtraction(e);

  const { data: candidates } = await admin
    .from("suppliers")
    .select("id, name, kvk, vat_number, iban")
    .eq("administration_id", doc.administration_id);
  const match = matchSupplier(e.supplier, candidates ?? []);
  if (!match && e.supplier.name) warnings.push({ field: "supplier", message: "Nieuwe leverancier; nog niet bekend in deze administratie." });

  let rule: { gl_account_code: string | null; vat_code: string | null; cost_center_code: string | null } | null = null;
  if (match) {
    const { data } = await admin
      .from("supplier_rules")
      .select("gl_account_code, vat_code, cost_center_code")
      .eq("supplier_id", match.id)
      .maybeSingle();
    rule = data;

    if (e.invoice_number) {
      const { data: same } = await admin
        .from("bookings")
        .select("document_id, documents!inner(administration_id)")
        .eq("supplier_id", match.id)
        .eq("invoice_number", e.invoice_number)
        .eq("documents.administration_id", doc.administration_id)
        .neq("document_id", doc.id)
        .limit(1);
      if (same?.length) warnings.push({ field: "invoice_number", message: "Dit factuurnummer is al eerder aangeleverd voor deze leverancier." });
    }
  }

  await admin.from("extractions").insert({
    document_id: doc.id,
    model: result.model,
    result: { extraction: e, warnings, supplier_match: match },
    confidence: e.confidence,
    input_tokens: result.inputTokens,
    output_tokens: result.outputTokens,
  });

  const bookingLines = rule
    ? [{ gl_account_code: rule.gl_account_code, vat_code: rule.vat_code, cost_center_code: rule.cost_center_code, amount: e.total_excl, description: e.description }]
    : [];

  const { error: bookingError } = await admin.from("bookings").upsert(
    {
      document_id: doc.id,
      supplier_id: match?.id ?? null,
      invoice_number: e.invoice_number,
      invoice_date: e.invoice_date,
      due_date: e.due_date,
      currency: e.currency || "EUR",
      total_excl: e.total_excl,
      total_vat: e.total_vat,
      total_incl: e.total_incl,
      vat_lines: e.vat_lines,
      booking_lines: bookingLines,
      description: e.description,
    },
    { onConflict: "document_id" },
  );
  if (bookingError) throw new Error(`Boekingsvoorstel opslaan mislukt: ${bookingError.message}`);

  await admin.from("documents").update({ status: "to_review" }).eq("id", doc.id);
}

async function toReview(admin: SupabaseClient, documentId: string, warnings: Warning[]) {
  await admin.from("extractions").insert({ document_id: documentId, model: "none", result: { extraction: null, warnings } });
  await admin.from("bookings").upsert({ document_id: documentId }, { onConflict: "document_id" });
  await admin.from("documents").update({ status: "to_review" }).eq("id", documentId);
}

type Job = { id: number; document_id: string; attempts: number; max_attempts: number };

// Pakt wachtende herkenningstaken op. Na de laatste mislukte poging komt het
// document toch in de werkvoorraad, zodat het kantoor het handmatig kan doen.
export async function runExtractJobs(admin: SupabaseClient, limit = 5) {
  const { data: jobs, error } = await admin.rpc("claim_jobs", { p_type: "extract", p_limit: limit });
  if (error) throw new Error(`Taken ophalen mislukt: ${error.message}`);

  const results: { id: number; ok: boolean }[] = [];
  for (const job of (jobs ?? []) as Job[]) {
    try {
      await processDocument(admin, job.document_id);
      await admin.rpc("finish_job", { p_id: job.id, p_error: null });
      results.push({ id: job.id, ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Taak ${job.id} mislukt (poging ${job.attempts}):`, message);
      await admin.rpc("finish_job", { p_id: job.id, p_error: message.slice(0, 500) });
      if (job.attempts >= job.max_attempts) {
        await toReview(admin, job.document_id, [{ field: "document", message: "Automatisch herkennen is mislukt; handmatig invullen." }]);
      }
      results.push({ id: job.id, ok: false });
    }
  }
  return results;
}
