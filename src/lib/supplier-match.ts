import { normalizeIban, normalizeKvk, normalizeVatNumber } from "./extraction/checks";

export type SupplierCandidate = {
  id: string;
  name: string;
  kvk: string | null;
  vat_number: string | null;
  iban: string | null;
};
export type SupplierMatch = { id: string; on: "vat_number" | "kvk" | "iban" | "name"; score: number };

const LEGAL_FORMS = /\b(b\.?v\.?|n\.?v\.?|v\.?o\.?f\.?|c\.?v\.?|holding|bv|nv|vof|gmbh|ltd|inc)\b/g;

export function normalizeName(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(LEGAL_FORMS, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function trigrams(s: string) {
  const padded = `  ${s} `;
  const set = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) set.add(padded.slice(i, i + 3));
  return set;
}

export function nameSimilarity(a: string, b: string) {
  const ta = trigrams(normalizeName(a));
  const tb = trigrams(normalizeName(b));
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / (ta.size + tb.size - shared || 1);
}

// Zoekt de leverancier in de administratie: eerst op harde kenmerken
// (btw-nummer, KvK, IBAN), daarna op naam als die duidelijk genoeg lijkt.
export function matchSupplier(
  found: { name: string | null; kvk: string | null; vat_number: string | null; iban: string | null },
  candidates: SupplierCandidate[],
): SupplierMatch | null {
  const keys = [
    ["vat_number", normalizeVatNumber] as const,
    ["kvk", normalizeKvk] as const,
    ["iban", normalizeIban] as const,
  ];
  for (const [field, normalize] of keys) {
    const value = normalize(found[field]);
    if (!value) continue;
    const hit = candidates.find((c) => normalize(c[field]) === value);
    if (hit) return { id: hit.id, on: field, score: 1 };
  }

  if (!found.name) return null;
  let best: SupplierMatch | null = null;
  for (const c of candidates) {
    const score = nameSimilarity(found.name, c.name);
    if (!best || score > best.score) best = { id: c.id, on: "name", score };
  }
  return best && best.score >= 0.6 ? best : null;
}
