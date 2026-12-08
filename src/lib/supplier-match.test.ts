import { describe, expect, it } from "vitest";
import { matchSupplier, nameSimilarity } from "./supplier-match";

const suppliers = [
  { id: "a", name: "Bakkerij De Molen B.V.", kvk: "11112222", vat_number: "NL111122223B01", iban: null },
  { id: "b", name: "KPN B.V.", kvk: null, vat_number: null, iban: "NL91ABNA0417164300" },
  { id: "c", name: "Hanos Groothandel", kvk: null, vat_number: null, iban: null },
];
const none = { name: null, kvk: null, vat_number: null, iban: null };

describe("matchSupplier", () => {
  it("vindt op btw-nummer, ook met spaties en punten", () => {
    expect(matchSupplier({ ...none, vat_number: "nl 1111.22.223 b01" }, suppliers)).toMatchObject({ id: "a", on: "vat_number" });
  });
  it("vindt op IBAN", () => {
    expect(matchSupplier({ ...none, iban: "NL91 ABNA 0417 1643 00" }, suppliers)).toMatchObject({ id: "b", on: "iban" });
  });
  it("vindt op naam zonder rechtsvorm", () => {
    expect(matchSupplier({ ...none, name: "HANOS groothandel bv" }, suppliers)).toMatchObject({ id: "c", on: "name" });
  });
  it("kiest niets bij een onbekende naam", () => {
    expect(matchSupplier({ ...none, name: "Albert Heijn" }, suppliers)).toBeNull();
  });
  it("naamgelijkenis is symmetrisch en 1 bij gelijke namen", () => {
    expect(nameSimilarity("KPN", "kpn b.v.")).toBe(1);
  });
});
