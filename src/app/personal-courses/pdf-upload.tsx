"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { isPersonalPdfFile, MAX_PERSONAL_PDF_MIB, PERSONAL_NOTES_BUCKET } from "@/lib/personal-courses/pdf";
import type { Database } from "@/lib/supabase/database.types";

export function PersonalPdfUpload({ path, url, publicKey }: {
  path: string;
  url: string;
  publicKey: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [uploaded, setUploaded] = useState(false);
  const [error, setError] = useState("");

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || uploaded) return;
    const pdf = new FormData(event.currentTarget).get("pdf");
    setError("");
    setBusy(true);
    try {
      if (!(pdf instanceof File) || !await isPersonalPdfFile(pdf)) {
        setError(`Выберите корректный PDF размером до ${MAX_PERSONAL_PDF_MIB} МиБ.`);
        return;
      }
      const client = createBrowserClient<Database>(url, publicKey);
      const result = await client.storage.from(PERSONAL_NOTES_BUCKET)
        .upload(path, pdf, { contentType: "application/pdf", upsert: false });
      if (result.error) throw result.error;
      setUploaded(true);
      router.refresh();
    } catch {
      setError("Загрузка не завершилась. Обновите страницу или попробуйте ещё раз.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={upload}>
      <label>Конспект в PDF <input type="file" name="pdf" accept="application/pdf,.pdf" required disabled={busy || uploaded} /></label>
      <button className="button button-outline" type="submit" disabled={busy || uploaded}>
        {busy ? "Загружаем конспект…" : "Загрузить конспект"}
      </button>
      {uploaded && <p role="status">Конспект загружен.</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
