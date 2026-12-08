"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { prepareFile } from "./prepare-file";
import { startProcessing } from "./actions";

type Item = { name: string; state: "bezig" | "klaar" | "dubbel" | "fout"; message?: string };

export function Uploader({ administrationId }: { administrationId: string }) {
  const router = useRouter();
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);

  async function handle(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const supabase = createClient();
    const { data: auth } = await supabase.auth.getUser();
    let uploaded = 0;

    for (const file of Array.from(files)) {
      const update = (patch: Partial<Item>) =>
        setItems((list) => list.map((i) => (i.name === file.name ? { ...i, ...patch } : i)));
      setItems((list) => [{ name: file.name, state: "bezig" }, ...list.filter((i) => i.name !== file.name)]);
      try {
        const prepared = await prepareFile(file);
        const { data: existing } = await supabase
          .from("documents")
          .select("id")
          .eq("administration_id", administrationId)
          .eq("sha256", prepared.sha256)
          .maybeSingle();
        if (existing) {
          update({ state: "dubbel", message: "Al eerder aangeleverd" });
          continue;
        }

        const id = crypto.randomUUID();
        const path = `${administrationId}/${id}.${prepared.ext}`;
        const upload = await supabase.storage.from("documents").upload(path, prepared.blob, { contentType: prepared.mime });
        if (upload.error) throw new Error(upload.error.message);

        const { error } = await supabase.from("documents").insert({
          id,
          administration_id: administrationId,
          source: "app",
          storage_path: path,
          sha256: prepared.sha256,
          mime_type: prepared.mime,
          original_filename: prepared.name,
          uploaded_by: auth.user?.id,
        });
        if (error?.code === "23505") {
          update({ state: "dubbel", message: "Al eerder aangeleverd" });
          continue;
        }
        if (error) throw new Error(error.message);
        uploaded++;
        update({ state: "klaar" });
      } catch (err) {
        update({ state: "fout", message: err instanceof Error ? err.message : "Uploaden mislukt" });
      }
    }

    if (uploaded) await startProcessing(uploaded);
    setBusy(false);
    if (camera.current) camera.current.value = "";
    if (picker.current) picker.current.value = "";
    router.refresh();
  }

  const label: Record<Item["state"], string> = { bezig: "Bezig…", klaar: "Ontvangen", dubbel: "Dubbel", fout: "Mislukt" };

  return (
    <section className="flex flex-col gap-3">
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => handle(e.target.files)} />
      <input ref={picker} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => handle(e.target.files)} />
      <button
        type="button"
        disabled={busy}
        onClick={() => camera.current?.click()}
        className="rounded-lg bg-teal-700 px-4 py-4 text-lg font-semibold text-white disabled:opacity-50"
      >
        Foto maken
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => picker.current?.click()}
        className="rounded-lg border border-slate-300 bg-white px-4 py-3 font-medium disabled:opacity-50"
      >
        Bestand kiezen (PDF of foto)
      </button>
      {items.length > 0 && (
        <ul className="flex flex-col gap-2 text-sm" aria-live="polite">
          {items.map((i) => (
            <li key={i.name} className="flex justify-between gap-3 rounded bg-white px-3 py-2 shadow-sm">
              <span className="truncate">{i.name}</span>
              <span className={i.state === "fout" ? "text-red-700" : i.state === "dubbel" ? "text-amber-700" : "text-slate-600"}>
                {i.message ?? label[i.state]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
