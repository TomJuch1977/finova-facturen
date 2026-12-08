// Verwerking van de inbound-webhook van Postmark (JSON met base64-bijlagen).
export type PostmarkAttachment = { Name: string; Content: string; ContentType: string; ContentLength?: number };
export type PostmarkInbound = {
  From?: string;
  FromFull?: { Email?: string };
  Subject?: string;
  OriginalRecipient?: string;
  ToFull?: { Email?: string }[];
  Attachments?: PostmarkAttachment[];
};

const ACCEPTED: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};
const MAX_BYTES = 20 * 1024 * 1024;
const MIN_IMAGE_BYTES = 15 * 1024; // logo's en handtekeningen in mails overslaan

// Alias = het deel voor de @ van het adres waarop de mail binnenkwam,
// alleen als het domein het aanleverdomein van het kantoor is.
export function aliasFromRecipient(mail: PostmarkInbound, domain: string) {
  const addresses = [mail.OriginalRecipient, ...(mail.ToFull ?? []).map((t) => t.Email)];
  for (const address of addresses) {
    const [local, host] = (address ?? "").trim().toLowerCase().split("@");
    if (local && host === domain.toLowerCase()) return local.split("+")[0];
  }
  return null;
}

export function usableAttachments(mail: PostmarkInbound) {
  return (mail.Attachments ?? []).flatMap((a) => {
    const mime = a.ContentType.split(";")[0].trim().toLowerCase();
    const ext = ACCEPTED[mime] ?? (a.Name.toLowerCase().endsWith(".pdf") ? "pdf" : undefined);
    if (!ext) return [];
    const buffer = Buffer.from(a.Content, "base64");
    if (buffer.length > MAX_BYTES) return [];
    if (ext !== "pdf" && buffer.length < MIN_IMAGE_BYTES) return [];
    return [{ name: a.Name, mime: ext === "pdf" ? "application/pdf" : mime === "image/jpg" ? "image/jpeg" : mime, ext, buffer }];
  });
}
