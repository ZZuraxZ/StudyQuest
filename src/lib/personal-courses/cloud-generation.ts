import "server-only";
import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { basisWebProvider, basisWebTranscriber } from "@/lib/ai/basisweb";
import { QUESTION_MIX, record, validateModelGeneration, validateSource, type QuestionType } from "@/lib/ai/generation";
import { validateTopics } from "@/lib/learning/topic-structure";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type { Database, Json } from "@/lib/supabase/database.types";
import { isPersonalPdf, MAX_PERSONAL_PDF_BYTES, PERSONAL_NOTES_BUCKET, personalPdfPath } from "./pdf";

type Review = Pick<Database["public"]["Tables"]["personal_pdf_reviews"]["Row"],
  "course_id" | "source_sha256" | "page_count" | "flagged_pages" | "confirmed_topics" | "status">;

export async function loadCloudDraft(client: SupabaseClient<Database>, review: Review, topic: number) {
  const saved = await client.from("personal_question_sets").select("generation, questions")
    .eq("course_id", review.course_id).eq("topic", topic).eq("source_sha256", review.source_sha256).maybeSingle();
  if (saved.error) throw new Error("draft_unavailable");
  return Array.isArray(saved.data?.questions) ? { generation: saved.data.generation, questions: saved.data.questions } : null;
}

export async function generateCloudDraft(
  client: SupabaseClient<Database>, ownerId: string, review: Review, topic: number, generation: number,
) {
  const courseId = review.course_id;
  const pageCount = review.page_count;
  if (!pageCount || review.status !== "confirmed") throw new Error("personal_topics_not_confirmed");
  const selected = validateTopics(review.confirmed_topics, pageCount)[topic - 1];
  if (!selected) throw new Error("unknown_topic");
  if (selected.lastPage - selected.firstPage + 1 > 20) throw new Error("topic_too_large");
  if (generation > Date.now() + 60_000) throw new Error("invalid_generation_request");
  const saved = await loadCloudDraft(client, review, topic);
  if (saved && saved.generation === generation) return { ...saved, reused: true };

  const apiKey = process.env.BASISWEB_API_KEY ?? "";
  const endpoint = process.env.BASISWEB_CHAT_ENDPOINT ?? "https://api.basisweb.ru/v1/chat/completions";
  const generate = basisWebProvider(endpoint, apiKey);
  const transcribe = basisWebTranscriber(endpoint, apiKey);
  const limit = Number(process.env.BASISWEB_PILOT_MAX_CALLS ?? 30);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error("invalid_call_limit");
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("invalid_provider_config");
  const service = createClient<Database>(getSupabaseConfig().url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  async function reserve() {
    const result = await service.rpc("reserve_personal_provider_call", { p_limit: limit });
    if (result.error) throw new Error("budget_unavailable");
    if (!result.data) throw new Error("pilot_quota_exhausted");
  }
  const claim = await service.rpc("claim_personal_question_generation", {
    p_course: courseId, p_topic: topic, p_sha: review.source_sha256, p_generation: generation,
  });
  if (claim.error) throw new Error("generation_failed");
  if (!claim.data) throw new Error("generation_source_changed");

  const draftRow = () => service.from("personal_question_sets").update({ lease_until: new Date(0).toISOString() })
    .eq("course_id", courseId).eq("topic", topic).eq("lease_generation", generation);
  try {
    const download = await client.storage.from(PERSONAL_NOTES_BUCKET).download(personalPdfPath(ownerId, courseId));
    if (download.error || !download.data || download.data.size > MAX_PERSONAL_PDF_BYTES) throw new Error("original_unavailable");
    const bytes = new Uint8Array(await download.data.arrayBuffer());
    if (!isPersonalPdf(bytes) || createHash("sha256").update(bytes).digest("hex") !== review.source_sha256) {
      throw new Error("original_hash_mismatch");
    }
    const { createCanvas, DOMMatrix, ImageData, Path2D } = await import("@napi-rs/canvas")
      .catch(() => { throw new Error("pdf_render_failed"); });
    Object.assign(globalThis, {
      DOMMatrix: globalThis.DOMMatrix ?? DOMMatrix,
      ImageData: globalThis.ImageData ?? ImageData,
      Path2D: globalThis.Path2D ?? Path2D,
    });
    const [{ getDocument }, worker] = await Promise.all([
      import("pdfjs-dist/legacy/build/pdf.mjs"),
      import("pdfjs-dist/legacy/build/pdf.worker.mjs"),
    ]).catch(() => { throw new Error("pdf_read_failed"); });
    Object.assign(globalThis, { pdfjsWorker: worker });
    const loading = getDocument({ data: bytes, verbosity: 0, stopAtErrors: true, useSystemFonts: false });
    const pages: { page: number; text: string }[] = [];
    try {
      const pdf = await loading.promise.catch(() => { throw new Error("pdf_read_failed"); });
      if (pdf.numPages !== pageCount) throw new Error("original_hash_mismatch");
      let characters = 0;
      for (let number = selected.firstPage; number <= selected.lastPage; number++) {
        const page = await pdf.getPage(number);
        const content = await page.getTextContent();
        let text = content.items.map(item => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("");
        if (review.flagged_pages.includes(number) || text.trim().length < 40 || text.includes("\ufffd")) {
          const full = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: 1700 / Math.max(full.width, full.height) });
          const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
          const image = await page.render({ viewport, canvas: canvas as unknown as HTMLCanvasElement }).promise
            .then(() => canvas.toBuffer("image/jpeg"))
            .catch(() => { throw new Error("pdf_render_failed"); });
          await reserve();
          text = (await transcribe(image)).split(/\r?\n/u)
            .filter(line => !line.toLowerCase().includes("[неразборчиво]")).join("\n").trim();
        }
        characters += text.length;
        if (characters > 16_000) throw new Error("source_too_large");
        pages.push({ page: number, text });
        page.cleanup();
      }
    } finally {
      await loading.destroy();
    }

    const source = validateSource(pages, selected.firstPage, selected.lastPage, selected.title);
    const runId = createHash("sha256").update(JSON.stringify([courseId, topic, generation, source])).digest("hex");
    const validate = (raw: unknown) => validateModelGeneration(raw, source, runId, `${courseId}:${topic}`);
    await reserve();
    let questions;
    try {
      questions = validate(await generate(source));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      if (message === "invalid_source_fragments") {
        await reserve();
        questions = validate(await generate(source, "sources"));
      } else if (message === "invalid_question_count" || message === "invalid_question_mix") {
        const batch: unknown[] = [];
        for (const type of Object.keys(QUESTION_MIX) as QuestionType[]) {
          await reserve();
          const values = record(await generate(source, type)).questions;
          if (!Array.isArray(values) || values.length !== QUESTION_MIX[type] || values.some(item => record(item).type !== type)) {
            throw new Error("invalid_question_count");
          }
          batch.push(...values);
        }
        questions = validate({ questions: batch });
      } else throw cause;
    }
    const result = await service.from("personal_question_sets")
      .update({ generation, questions: questions as Json, lease_until: new Date(0).toISOString() })
      .eq("course_id", courseId).eq("topic", topic).eq("lease_generation", generation).select("generation").maybeSingle();
    if (result.error || !result.data) throw new Error("generation_failed");
    return { generation, questions, reused: false };
  } catch (cause) {
    await draftRow();
    throw cause;
  }
}
