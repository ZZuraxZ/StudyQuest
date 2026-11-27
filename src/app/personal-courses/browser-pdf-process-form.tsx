"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { isPersonalPdf, MAX_PERSONAL_PDF_BYTES } from "@/lib/personal-courses/pdf";
import { proposeTopics } from "@/lib/learning/topic-structure";
import { savePersonalPdfDraft } from "./actions";

export function BrowserPdfProcessForm({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function processPdf() {
    if (status) return;
    setError("");
    setStatus("Открываем PDF…");
    try {
      const [response, pdfjs] = await Promise.all([
        fetch(`/personal-courses/${courseId}/pdf?page=1`, { signal: AbortSignal.timeout(90_000) }),
        import("pdfjs-dist"),
      ]);
      if (!response.ok || Number(response.headers.get("content-length")) > MAX_PERSONAL_PDF_BYTES) {
        throw new Error("pdf_unavailable");
      }
      const buffer = await response.arrayBuffer();
      if (!isPersonalPdf(new Uint8Array(buffer))) throw new Error("invalid_pdf");
      const digest = await crypto.subtle.digest("SHA-256", buffer);
      const sha = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
      const port = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
      try {
        const worker = pdfjs.PDFWorker.create({ port });
        const loading = pdfjs.getDocument({ data: new Uint8Array(buffer), worker, disableFontFace: true, stopAtErrors: true });
        try {
          const document = await loading.promise;
          if (document.numPages > 300) throw new Error("page_limit");
          const pages = [];
          for (let number = 1; number <= document.numPages; number++) {
            setStatus(`Читаем страницу ${number} из ${document.numPages}…`);
            const page = await document.getPage(number);
            const content = await page.getTextContent();
            const text = content.items.map(item => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("");
            const warnings = [];
            if (text.trim().length < 40) warnings.push("needs_ocr");
            if (text.includes("\ufffd")) warnings.push("encoding");
            pages.push({ page: number, text: text.slice(0, 4096), warnings });
            page.cleanup();
          }
          const { topics } = proposeTopics(pages);
          setStatus("Сохраняем черновик тем…");
          if (!await savePersonalPdfDraft(courseId, sha, document.numPages,
            pages.filter(page => page.warnings.length > 0).map(page => page.page), topics)) {
            throw new Error("draft_unavailable");
          }
          router.refresh();
        } finally {
          await loading.destroy();
        }
      } finally {
        port.terminate();
      }
    } catch (cause) {
      setError(cause instanceof Error && cause.message === "page_limit"
        ? "В конспекте больше 300 страниц. Разделите PDF на части."
        : "Не удалось обработать конспект. Убедитесь, что PDF открывается без пароля, и повторите попытку.");
    } finally {
      setStatus("");
    }
  }

  return (
    <div className="auth-form">
      <button className="button button-lime" type="button" onClick={processPdf} disabled={Boolean(status)}>
        Обработать конспект
      </button>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
