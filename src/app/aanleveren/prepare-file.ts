// Voorbereiden in de browser: foto's verkleinen naar max. 2400px JPEG en
// een vingerafdruk (sha256) berekenen om dubbele aanlevering te herkennen.
const MAX_SIDE = 2400;

export type PreparedFile = { blob: Blob; mime: string; ext: string; name: string; sha256: string };

async function shrinkImage(file: File): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  } catch {
    return null; // bijv. HEIC in een browser die het niet kan lezen: origineel sturen
  }
}

export async function prepareFile(file: File): Promise<PreparedFile> {
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  let blob: Blob = file;
  let mime = isPdf ? "application/pdf" : file.type || "application/octet-stream";

  if (!isPdf && mime.startsWith("image/")) {
    const small = await shrinkImage(file);
    if (small) {
      blob = small;
      mime = "image/jpeg";
    }
  }
  const ext = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" }[mime];
  if (!ext) throw new Error("Alleen foto's en PDF-bestanden kunnen worden aangeleverd.");
  if (blob.size > 20 * 1024 * 1024) throw new Error("Bestand is groter dan 20 MB.");

  // Vingerafdruk van het origineel, zodat dezelfde foto twee keer herkend wordt.
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return { blob, mime, ext, name: file.name, sha256 };
}
