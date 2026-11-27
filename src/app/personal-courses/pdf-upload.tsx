"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Upload } from "tus-js-client";
import { isPersonalPdfFile, MAX_PERSONAL_PDF_MIB, PERSONAL_NOTES_BUCKET } from "@/lib/personal-courses/pdf";
import type { Database } from "@/lib/supabase/database.types";
import { signPersonalPdfUpload } from "./actions";

export function PersonalPdfUpload({ courseId, path, url, publicKey }: {
  courseId: string;
  path: string;
  url: string;
  publicKey: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [uploaded, setUploaded] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || uploaded) return;
    const pdf = new FormData(event.currentTarget).get("pdf");
    setError("");
    setProgress(0);
    setBusy(true);
    try {
      if (!(pdf instanceof File) || !await isPersonalPdfFile(pdf)) {
        setError(`Выберите корректный PDF размером до ${MAX_PERSONAL_PDF_MIB} МиБ.`);
        return;
      }
      const host = new URL(url).hostname;
      if (host.endsWith(".supabase.co")) {
        const signed = await signPersonalPdfUpload(courseId);
        if (!signed || signed.path !== path) throw new Error("Upload permission unavailable");
        await new Promise<void>((resolve, reject) => {
          const transfer = new Upload(pdf, {
            endpoint: `https://${host.replace(/\.supabase\.co$/, ".storage.supabase.co")}/storage/v1/upload/resumable`,
            headers: { "x-signature": signed.token },
            chunkSize: 6 * 1024 * 1024,
            retryDelays: [0, 1000, 3000, 5000],
            storeFingerprintForResuming: false,
            metadata: { bucketName: PERSONAL_NOTES_BUCKET, objectName: path, contentType: "application/pdf" },
            onBeforeRequest(request) {
              const xhr = request.getUnderlyingObject();
              if (xhr instanceof XMLHttpRequest) {
                xhr.timeout = 60_000;
                xhr.ontimeout = event => xhr.onerror?.(event);
              }
            },
            onProgress: (sent, total) => setProgress(Math.min(99, Math.floor(100 * sent / total))),
            onError: reject,
            onSuccess: () => resolve(),
          });
          transfer.start();
        });
      } else {
        const client = createBrowserClient<Database>(url, publicKey);
        const result = await client.storage.from(PERSONAL_NOTES_BUCKET)
          .upload(path, pdf, { contentType: "application/pdf", upsert: false });
        if (result.error) throw result.error;
      }
      setUploaded(true);
      router.refresh();
    } catch {
      setError("Загрузка прервалась. Попробуйте загрузить PDF ещё раз.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={upload}>
      <label>Конспект в PDF <input type="file" name="pdf" accept="application/pdf,.pdf" required disabled={busy || uploaded} /></label>
      <button className="button button-outline" type="submit" disabled={busy || uploaded}>
        {busy ? `Загружаем конспект… ${progress}%` : "Загрузить конспект"}
      </button>
      {uploaded && <p role="status">Конспект загружен.</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
