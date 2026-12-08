import { z } from "zod";

// Wat Claude uit een factuur of bonnetje haalt. Bedragen in de valuta van het
// document, als getal met punt als decimaalteken; ontbrekende velden zijn null.
export const confidence = z.enum(["high", "medium", "low"]);

export const vatLine = z.object({
  rate: z.number().nullable().describe("Btw-percentage, bijv. 21, 9 of 0. Null bij verlegd."),
  reverse_charge: z.boolean().describe("True als de btw verlegd is."),
  base: z.number().nullable().describe("Bedrag exclusief btw voor dit tarief."),
  vat: z.number().nullable().describe("Btw-bedrag voor dit tarief."),
});

export const extractionSchema = z.object({
  document_type: z
    .enum(["invoice", "credit_note", "receipt", "other"])
    .describe("invoice = factuur, credit_note = creditnota, receipt = kassabon, other = geen factuur"),
  supplier: z.object({
    name: z.string().nullable(),
    kvk: z.string().nullable().describe("KvK-nummer, alleen cijfers"),
    vat_number: z.string().nullable().describe("Btw-nummer van de leverancier"),
    iban: z.string().nullable().describe("IBAN van de leverancier, niet van de klant"),
  }),
  invoice_number: z.string().nullable(),
  invoice_date: z.string().nullable().describe("Factuurdatum als YYYY-MM-DD"),
  due_date: z.string().nullable().describe("Vervaldatum als YYYY-MM-DD"),
  currency: z.string().describe("ISO-valutacode, meestal EUR"),
  total_excl: z.number().nullable(),
  total_vat: z.number().nullable(),
  total_incl: z.number().nullable(),
  vat_lines: z.array(vatLine),
  description: z.string().nullable().describe("Korte omschrijving van wat er gekocht is, max 60 tekens"),
  confidence: z.object({
    supplier: confidence,
    invoice_number: confidence,
    invoice_date: confidence,
    totals: confidence,
  }),
});

export type Extraction = z.infer<typeof extractionSchema>;
