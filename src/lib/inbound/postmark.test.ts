import { describe, expect, it } from "vitest";
import { aliasFromRecipient, usableAttachments } from "./postmark";

const domain = "facturen.finovapartners.nl";
const b64 = (bytes: number) => Buffer.alloc(bytes, 1).toString("base64");

describe("aliasFromRecipient", () => {
  it("haalt de alias uit OriginalRecipient", () => {
    expect(aliasFromRecipient({ OriginalRecipient: "Bakkerij.a1b2@Facturen.FinovaPartners.nl" }, domain)).toBe("bakkerij.a1b2");
  });
  it("valt terug op To en negeert andere domeinen", () => {
    expect(aliasFromRecipient({ OriginalRecipient: "info@elders.nl", ToFull: [{ Email: "kapper.0f3c@facturen.finovapartners.nl" }] }, domain)).toBe("kapper.0f3c");
    expect(aliasFromRecipient({ OriginalRecipient: "info@elders.nl" }, domain)).toBeNull();
  });
});

describe("usableAttachments", () => {
  it("houdt PDF's en foto's, slaat logo's en overige bestanden over", () => {
    const result = usableAttachments({
      Attachments: [
        { Name: "factuur.pdf", ContentType: "application/pdf", Content: b64(2000) },
        { Name: "logo.png", ContentType: "image/png", Content: b64(3000) },
        { Name: "bon.jpg", ContentType: "image/jpg", Content: b64(50_000) },
        { Name: "voorwaarden.docx", ContentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", Content: b64(5000) },
        { Name: "scan.PDF", ContentType: "application/octet-stream", Content: b64(2000) },
      ],
    });
    expect(result.map((r) => [r.name, r.mime])).toEqual([
      ["factuur.pdf", "application/pdf"],
      ["bon.jpg", "image/jpeg"],
      ["scan.PDF", "application/pdf"],
    ]);
  });
});
