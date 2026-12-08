import { describe, expect, it } from "vitest";
import { checkExtraction, isValidDutchVatNumber, isValidIban, normalizeKvk } from "./checks";
import type { Extraction } from "./schema";

const base: Extraction = {
  document_type: "invoice",
  supplier: { name: "Meelfabriek B.V.", kvk: "12345678", vat_number: "NL001234567B01", iban: "NL91ABNA0417164300" },
  invoice_number: "F-2026-001",
  invoice_date: "2026-11-20",
  due_date: "2026-12-20",
  currency: "EUR",
  total_excl: 100,
  total_vat: 21,
  total_incl: 121,
  vat_lines: [{ rate: 21, reverse_charge: false, base: 100, vat: 21 }],
  description: "Meel",
  confidence: { supplier: "high", invoice_number: "high", invoice_date: "high", totals: "high" },
};
const today = new Date("2026-12-08T12:00:00Z");
const fields = (e: Extraction) => checkExtraction(e, today).map((w) => w.field);

describe("checkExtraction", () => {
  it("geeft geen waarschuwingen bij een kloppende factuur", () => {
    expect(checkExtraction(base, today)).toEqual([]);
  });

  it("ziet dat excl. plus btw niet het totaal is", () => {
    expect(fields({ ...base, total_incl: 125 })).toContain("total_incl");
  });

  it("accepteert een afrondingsverschil van een cent", () => {
    expect(fields({ ...base, total_incl: 121.01 })).not.toContain("total_incl");
  });

  it("ziet btw die niet past bij het tarief", () => {
    expect(fields({ ...base, total_vat: 25, total_incl: 125, vat_lines: [{ rate: 21, reverse_charge: false, base: 100, vat: 25 }] })).toContain("vat_lines");
  });

  it("slaat de tariefcontrole over bij verlegde btw", () => {
    const e = { ...base, total_vat: 0, total_incl: 100, vat_lines: [{ rate: null, reverse_charge: true, base: 100, vat: 0 }] };
    expect(fields(e)).toEqual([]);
  });

  it("waarschuwt bij een datum in de toekomst en een vervaldatum ervoor", () => {
    expect(fields({ ...base, invoice_date: "2027-03-01" })).toContain("invoice_date");
    expect(fields({ ...base, due_date: "2026-11-01" })).toContain("due_date");
  });

  it("waarschuwt bij een ongeldige IBAN en onzekere herkenning", () => {
    expect(fields({ ...base, supplier: { ...base.supplier, iban: "NL00ABNA0417164300" } })).toContain("supplier.iban");
    expect(fields({ ...base, confidence: { ...base.confidence, totals: "low" } })).toContain("totals");
  });

  it("vraagt geen factuurnummer bij een kassabon", () => {
    expect(fields({ ...base, document_type: "receipt", invoice_number: null })).toEqual([]);
  });
});

describe("normalisatie", () => {
  it("controleert IBAN met mod-97", () => {
    expect(isValidIban("nl91 abna 0417 1643 00")).toBe(true);
    expect(isValidIban("NL91ABNA0417164301")).toBe(false);
  });
  it("controleert Nederlands btw-nummer", () => {
    expect(isValidDutchVatNumber("NL 0012.34.567.B01")).toBe(true);
    expect(isValidDutchVatNumber("NL12345678B01")).toBe(false);
  });
  it("normaliseert KvK naar 8 cijfers", () => {
    expect(normalizeKvk("1234 5678")).toBe("12345678");
    expect(normalizeKvk("123")).toBeNull();
  });
});
