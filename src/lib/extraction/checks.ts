import type { Extraction } from "./schema";

// Controles in code op wat Claude heeft herkend. Een waarschuwing zet het veld
// op oranje in de werkvoorraad; er wordt nooit automatisch gecorrigeerd.
export type Warning = { field: string; message: string };

const NL_VAT_RATES = [0, 9, 21];
const cents = (n: number) => Math.round(n * 100);

export function normalizeIban(value: string | null | undefined) {
  return value ? value.replace(/\s+/g, "").toUpperCase() : null;
}

export function normalizeVatNumber(value: string | null | undefined) {
  return value ? value.replace(/[\s.\-]/g, "").toUpperCase() : null;
}

export function normalizeKvk(value: string | null | undefined) {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  return digits.length === 8 ? digits : null;
}

export function isValidIban(value: string | null | undefined) {
  const iban = normalizeIban(value);
  if (!iban || !/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const numeric = rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let remainder = 0;
  for (const digit of numeric) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
}

export function isValidDutchVatNumber(value: string | null | undefined) {
  const vat = normalizeVatNumber(value);
  return !!vat && /^NL\d{9}B\d{2}$/.test(vat);
}

function parseDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function checkExtraction(e: Extraction, today = new Date()): Warning[] {
  const warnings: Warning[] = [];
  const warn = (field: string, message: string) => warnings.push({ field, message });

  if (e.document_type === "other") warn("document_type", "Dit lijkt geen factuur of bonnetje.");
  if (!e.supplier.name) warn("supplier", "Leverancier niet gevonden.");

  if (e.total_incl === null) {
    warn("total_incl", "Totaalbedrag niet gevonden.");
  } else if (e.total_excl !== null && e.total_vat !== null) {
    if (Math.abs(cents(e.total_excl) + cents(e.total_vat) - cents(e.total_incl)) > 2) {
      warn("total_incl", "Excl. plus btw is niet gelijk aan het totaal.");
    }
  }

  if (e.total_vat !== null && e.vat_lines.length > 0) {
    const sum = e.vat_lines.reduce((acc, l) => acc + cents(l.vat ?? 0), 0);
    if (Math.abs(sum - cents(e.total_vat)) > e.vat_lines.length) {
      warn("vat_lines", "Btw per tarief telt niet op tot de totale btw.");
    }
  }

  for (const line of e.vat_lines) {
    if (line.reverse_charge || line.rate === null) continue;
    if (e.currency === "EUR" && !NL_VAT_RATES.includes(line.rate)) {
      warn("vat_lines", `Ongebruikelijk btw-tarief: ${line.rate}%.`);
    }
    if (line.base !== null && line.vat !== null) {
      const expected = cents((line.base * line.rate) / 100);
      if (Math.abs(expected - cents(line.vat)) > 2) {
        warn("vat_lines", `Btw bij ${line.rate}% klopt niet met het bedrag excl. btw.`);
      }
    }
  }

  const invoiceDate = parseDate(e.invoice_date);
  if (!e.invoice_date) {
    warn("invoice_date", "Factuurdatum niet gevonden.");
  } else if (!invoiceDate) {
    warn("invoice_date", "Factuurdatum is geen geldige datum.");
  } else {
    if (invoiceDate.getTime() > today.getTime() + 86_400_000) {
      warn("invoice_date", "Factuurdatum ligt in de toekomst.");
    }
    const twoYears = 2 * 365 * 86_400_000;
    if (today.getTime() - invoiceDate.getTime() > twoYears) {
      warn("invoice_date", "Factuurdatum is ouder dan twee jaar.");
    }
    const due = parseDate(e.due_date);
    if (due && due.getTime() < invoiceDate.getTime()) {
      warn("due_date", "Vervaldatum ligt vóór de factuurdatum.");
    }
  }

  if (e.document_type !== "receipt" && !e.invoice_number) {
    warn("invoice_number", "Factuurnummer niet gevonden.");
  }
  if (e.supplier.iban && !isValidIban(e.supplier.iban)) {
    warn("supplier.iban", "IBAN is ongeldig.");
  }
  const vat = normalizeVatNumber(e.supplier.vat_number);
  if (vat?.startsWith("NL") && !isValidDutchVatNumber(vat)) {
    warn("supplier.vat_number", "Btw-nummer heeft geen geldig Nederlands formaat.");
  }

  for (const [field, level] of Object.entries(e.confidence)) {
    if (level === "low") warn(field, "Herkenning is onzeker; controleer dit veld.");
  }

  return warnings;
}
