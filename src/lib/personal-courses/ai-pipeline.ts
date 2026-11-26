import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, readFile, readdir, rmdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { confirmedSource, generateDraft, reserveBasisWebCall } from "../../../scripts/ai-pilot.ts";
import { atomicJson } from "../../../scripts/pdf-queue.ts";
import { preparePersonalAiInput } from "../../../scripts/personal-ai-prepare.ts";
import { QUESTION_MIX, record, type LessonSource, type QuestionType } from "../ai/generation.ts";
import { isUuid } from "../learning/lesson-state.ts";
import { validateTopics } from "../learning/topic-structure.ts";
import type { Database } from "../supabase/database.types.ts";
import { isPersonalPdf, MAX_PERSONAL_PDF_BYTES } from "./pdf.ts";

type Review = Pick<Database["public"]["Tables"]["personal_pdf_reviews"]["Row"],
  "course_id" | "source_sha256" | "status" | "page_count" | "flagged_pages" | "confirmed_topics">;

const run = promisify(execFile);

async function boundedJson(path: string, limit: number) {
  if ((await stat(path)).size > limit) throw new Error("local_file_too_large");
  return record(JSON.parse(await readFile(path, "utf8")));
}

export async function latestPersonalDraft(review: Review, topic: number, outputRoot = resolve(".local/ai-pilot")) {
  if (review.status !== "confirmed" || !review.page_count) return null;
  const topics = validateTopics(review.confirmed_topics, review.page_count);
  if (!topics[topic - 1]) return null;
  const snapshot = { id: review.source_sha256, courseId: review.course_id, pageCount: review.page_count, topics };
  const revision = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
  const runs = join(outputRoot, "runs");
  const directories = await readdir(runs).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  let latest: { generation: number; questions: unknown[] } | null = null;
  for (const directory of directories.filter(name => /^[a-f0-9]{64}$/u.test(name))) {
    const draft = await boundedJson(join(runs, directory, "draft.json"), 512_000).catch(() => null);
    if (draft?.revision !== revision || draft.documentId !== review.source_sha256 || draft.topic !== topic ||
        draft.status !== "needs_review" || typeof draft.generation !== "number" ||
        !Number.isSafeInteger(draft.generation) || draft.generation <= (latest?.generation ?? 0) ||
        !Array.isArray(draft.questions) || draft.questions.length !== 10) continue;
    latest = { generation: draft.generation, questions: draft.questions };
  }
  return latest;
}

async function renderPage(original: string, page: number): Promise<Buffer> {
  const number = String(page);
  const executable = process.env.PDFTOPPM_PATH || "pdftoppm";
  const { stdout } = await run(executable, ["-f", number, "-l", number, "-scale-to", "1700", "-jpeg", "-jpegopt", "quality=85", "-singlefile", original], {
    encoding: "buffer",
    timeout: 20_000,
    maxBuffer: 3 * 1024 * 1024,
    windowsHide: true,
    env: { NODE_ENV: "production", SystemRoot: process.env.SystemRoot, PATH: process.env.PATH ?? process.env.Path },
  });
  if (!stdout.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) {
    throw new Error("pdf_render_failed");
  }
  return stdout;
}

export async function generatePersonalLesson(
  review: Review,
  topic: number,
  generation: number,
  options: {
    transcribe: (image: Buffer) => Promise<string>;
    generate: (source: LessonSource) => Promise<unknown>;
    retrySourceReferences?: (source: LessonSource) => Promise<unknown>;
    generateByType?: (source: LessonSource, type: QuestionType) => Promise<unknown>;
    maxCalls: number;
    root?: string;
    outputRoot?: string;
    render?: (original: string, page: number) => Promise<Buffer>;
  },
) {
  const { course_id: courseId, source_sha256: documentId, page_count: pageCount } = review;
  if (!isUuid(courseId) || !/^[a-f0-9]{64}$/u.test(documentId) ||
      review.status !== "confirmed" || !pageCount || pageCount > 300) throw new Error("personal_topics_not_confirmed");
  if (!Number.isSafeInteger(topic) || topic < 1 || !Number.isSafeInteger(generation) || generation < 1) {
    throw new Error("invalid_generation_request");
  }
  const selected = validateTopics(review.confirmed_topics, pageCount)[topic - 1];
  if (!selected) throw new Error("unknown_topic");
  if (selected.lastPage - selected.firstPage + 1 > 20) throw new Error("topic_too_large");

  const root = options.root ?? resolve(".local/personal-pdf");
  const outputRoot = options.outputRoot ?? resolve(".local/ai-pilot");
  const render = options.render ?? renderPage;
  const sourceDirectory = join(root, courseId, "queue", documentId);
  const original = join(sourceDirectory, "original.pdf");
  if ((await stat(original)).size > MAX_PERSONAL_PDF_BYTES) throw new Error("original_hash_mismatch");
  const bytes = await readFile(original);
  if (!isPersonalPdf(bytes) || createHash("sha256").update(bytes).digest("hex") !== documentId) {
    throw new Error("original_hash_mismatch");
  }

  const lock = join(sourceDirectory, "personal-ai.lock");
  await mkdir(lock);
  try {
    const pages: LessonSource["pages"] = [];
    const transcribedPages: number[] = [];
    let characters = 0;
    for (let page = selected.firstPage; page <= selected.lastPage; page++) {
      const extracted = await boundedJson(join(sourceDirectory, `page-${page}.json`), 4_000_000);
      if (extracted.page !== page || typeof extracted.text !== "string" ||
          !Array.isArray(extracted.warnings)) throw new Error("invalid_page_result");
      let text = extracted.text;
      if (review.flagged_pages.includes(page) || extracted.warnings.length > 0) {
        const cachePath = join(sourceDirectory, `basisweb-ocr-v1-page-${page}.json`);
        let cached: Record<string, unknown> | undefined;
        try {
          cached = await boundedJson(cachePath, 100_000);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
        if (cached) {
          if (cached.page !== page || typeof cached.text !== "string") throw new Error("invalid_ocr_cache");
          text = cached.text;
        } else {
          const image = await render(original, page);
          await reserveBasisWebCall(outputRoot, options.maxCalls);
          const raw = await options.transcribe(image);
          text = raw.split(/\r?\n/u).filter(line => !line.toLowerCase().includes("[неразборчиво]")).join("\n").trim();
          if (text.length < 40 || text.length > 16_000) throw new Error("invalid_ocr_text");
          await atomicJson(cachePath, { page, text });
        }
        transcribedPages.push(page);
      }
      characters += text.length;
      if (characters > 16_000) throw new Error("source_too_large");
      pages.push({ page, text });
    }

    const ready = await preparePersonalAiInput({ courseId, sourceSha256: documentId, topic, generation, pages }, review, root);
    const source = await confirmedSource(ready.inputPath, ready.queueRoot);
    const generated = await generateDraft(source, options.generate, outputRoot, options.maxCalls, async (lesson, reason) => {
      if (reason === "sources" && options.retrySourceReferences) {
        await reserveBasisWebCall(outputRoot, options.maxCalls);
        return options.retrySourceReferences(lesson);
      }
      if (reason !== "count" || !options.generateByType) {
        throw new Error(reason === "sources" ? "invalid_source_fragments" : "invalid_question_count");
      }
      const questions: unknown[] = [];
      for (const type of Object.keys(QUESTION_MIX) as QuestionType[]) {
        await reserveBasisWebCall(outputRoot, options.maxCalls);
        const batch = record(await options.generateByType(lesson, type)).questions;
        if (!Array.isArray(batch) || batch.length !== QUESTION_MIX[type] || batch.some(item => record(item).type !== type)) {
          throw new Error("invalid_question_count");
        }
        questions.push(...batch);
      }
      return { questions };
    });
    const draft = await boundedJson(generated.path, 512_000);
    if (!Array.isArray(draft.questions) || draft.questions.length !== 10) throw new Error("invalid_saved_draft");
    return { status: "needs_review", reused: generated.reused, transcribedPages, questions: draft.questions };
  } finally {
    await rmdir(lock);
  }
}
