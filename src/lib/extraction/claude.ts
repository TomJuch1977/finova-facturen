import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { extractionSchema, type Extraction } from "./schema";

export const EXTRACTION_MODEL = process.env.CLAUDE_EXTRACTION_MODEL || "claude-opus-5-5";

// Bestandstypen die Claude direct kan lezen. HEIC moet eerst omgezet worden.
export const READABLE_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

const SYSTEM = `Je leest inkoopfacturen en kassabonnen voor een Nederlands administratiekantoor.
Haal alleen gegevens over die letterlijk op het document staan; gok niet.
De leverancier is de partij die de factuur verstuurt, niet de geadresseerde.
Het IBAN is dat van de leverancier (rekening waarop betaald moet worden).
Bedragen als getal met punt als decimaalteken; een creditnota heeft negatieve bedragen.
Geef per veld aan hoe zeker je bent: high, medium of low.`;

let client: Anthropic | null = null;

export async function extractWithClaude(file: Buffer, mimeType: string) {
  client ??= new Anthropic();
  const data = file.toString("base64");
  const source =
    mimeType === "application/pdf"
      ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data } } as const)
      : ({ type: "image", source: { type: "base64", media_type: mimeType as ImageType, data } } as const);

  const response = await client.beta.messages.parse({
    model: EXTRACTION_MODEL,
    max_tokens: 4096,
    system: SYSTEM,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [
      { role: "user", content: [source, { type: "text", text: "Lees dit document uit." }] },
    ],
    output_config: { format: betaZodOutputFormat(extractionSchema) },
  });

  if (!response.parsed_output) {
    throw new Error(`Geen bruikbare uitkomst (stop_reason: ${response.stop_reason})`);
  }
  return {
    extraction: response.parsed_output as Extraction,
    model: response.model,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  };
}
