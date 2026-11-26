import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { record, validateSource } from "../src/lib/ai/generation.ts";
import { isUuid } from "../src/lib/learning/lesson-state.ts";
import { validateTopics } from "../src/lib/learning/topic-structure.ts";
import { isPersonalPdf, MAX_PERSONAL_PDF_BYTES } from "../src/lib/personal-courses/pdf.ts";
import type { Database } from "../src/lib/supabase/database.types.ts";
import { atomicJson, MAX_PAGES } from "./pdf-queue.ts";

type Review = Pick<Database["public"]["Tables"]["personal_pdf_reviews"]["Row"],
  "course_id" | "source_sha256" | "status" | "page_count" | "confirmed_topics">;

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function preparePersonalAiInput(
  transcript: unknown,
  review: Review,
  root = resolve(".local/personal-pdf"),
) {
  const { courseId, sourceSha256, topic, generation, pages } = record(transcript);
  if (!isUuid(courseId) || courseId !== review.course_id ||
      typeof sourceSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(sourceSha256) ||
      sourceSha256 !== review.source_sha256 ||
      typeof topic !== "number" || !Number.isSafeInteger(topic) || topic < 1 ||
      typeof generation !== "number" || !Number.isSafeInteger(generation) || generation < 1) {
    throw new Error("transcript_source_mismatch");
  }
  const pageCount = review.page_count;
  if (review.status !== "confirmed" || !pageCount || !Number.isInteger(pageCount) || pageCount < 1 || pageCount > MAX_PAGES) {
    throw new Error("personal_topics_not_confirmed");
  }
  const topics = validateTopics(review.confirmed_topics, pageCount);
  const selected = topics[topic - 1];
  if (!selected) throw new Error("unknown_topic");
  const source = validateSource(pages, selected.firstPage, selected.lastPage, selected.title);
  const directory = join(root, courseId);
  const queueRoot = join(directory, "queue");
  const documentDirectory = join(queueRoot, sourceSha256);
  const original = join(documentDirectory, "original.pdf");
  if ((await stat(original)).size > MAX_PERSONAL_PDF_BYTES) throw new Error("original_hash_mismatch");
  const bytes = await readFile(original);
  if (!isPersonalPdf(bytes) || createHash("sha256").update(bytes).digest("hex") !== sourceSha256) {
    throw new Error("original_hash_mismatch");
  }

  const snapshot = { id: sourceSha256, courseId, pageCount, topics };
  const revision = digest(snapshot);
  await atomicJson(join(documentDirectory, `topics.confirmed.${revision}.json`), snapshot);
  const input = { documentId: sourceSha256, revision, topic, generation, pages: source.pages };
  const inputPath = join(directory, `ai-input-${digest(input)}.json`);
  await atomicJson(inputPath, input);
  return { inputPath, queueRoot, revision, topic, pages: source.pages.map(page => page.page) };
}

async function main() {
  const [file, extra] = process.argv.slice(2);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!file || extra || process.env.STUDYQUEST_PERSONAL_PILOT !== "true" || !url || !key) throw new Error("usage");
  if ((await stat(file)).size > 100_000) throw new Error("transcript_too_large");
  const transcript = record(JSON.parse(await readFile(file, "utf8")));
  if (!isUuid(transcript.courseId)) throw new Error("invalid_course");
  const client = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const result = await client.from("personal_pdf_reviews")
    .select("course_id, source_sha256, status, page_count, confirmed_topics")
    .eq("course_id", transcript.courseId).maybeSingle();
  if (result.error || !result.data) throw new Error("review_unavailable");
  console.log(JSON.stringify(await preparePersonalAiInput(transcript, result.data)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => {
    console.error("Personal AI preparation failed. Check the confirmed topic, transcript, original and local settings.");
    process.exitCode = 1;
  });
}
