import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/supabase/database.types.ts";
import { isUuid } from "../src/lib/learning/lesson-state.ts";
import { validateTopics } from "../src/lib/learning/topic-structure.ts";
import { isPersonalPdf, PERSONAL_NOTES_BUCKET, personalPdfPath } from "../src/lib/personal-courses/pdf.ts";
import { atomicJson, enqueue, MAX_PAGES, work } from "./pdf-queue.ts";
import { reviewStructure } from "./pdf-topics.ts";

const root = resolve(".local/personal-pdf");
const run = promisify(execFile);
type Review = Omit<Database["public"]["Tables"]["personal_pdf_reviews"]["Insert"], "course_id">;

async function extract(courseId: string) {
  const directory = join(root, courseId);
  const original = join(directory, "original.pdf");
  const bytes = await readFile(original);
  const source_sha256 = createHash("sha256").update(bytes).digest("hex");
  let review: Review = { source_sha256, status: "failed" };
  if (isPersonalPdf(bytes)) {
    const queue = join(directory, "queue");
    const job = await enqueue(original, queue);
    const result = job.status === "queued" || job.status === "processing"
      ? (await work(queue, MAX_PAGES, true) ?? job)
      : job;
    if (result.status === "ready" || result.status === "needs_review") {
      const existingDraft = join(queue, result.id, "topics.draft.json");
      try {
        await reviewStructure("draft", result.id, queue);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
      const { topics, flaggedPages } = JSON.parse(await readFile(existingDraft, "utf8"));
      review = {
        source_sha256,
        status: "needs_review",
        page_count: result.pages,
        draft_topics: validateTopics(topics, result.pages),
        flagged_pages: flaggedPages.map((entry: { page: number }) => entry.page),
      };
    } else if (result.status !== "failed") {
      throw new Error("extraction_incomplete");
    }
  }
  await atomicJson(join(directory, "result.json"), review);
}

async function processCourse(courseId: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (process.env.STUDYQUEST_PERSONAL_PILOT !== "true" || !url || !key) throw new Error("worker_disabled");
  const client = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const [course, existing] = await Promise.all([
    client.from("personal_courses").select("id, owner_id").eq("id", courseId).maybeSingle(),
    client.from("personal_pdf_reviews").select("status").eq("course_id", courseId).maybeSingle(),
  ]);
  if (course.error || !course.data || existing.error) throw new Error("course_unavailable");
  if (existing.data) return { status: existing.data.status, reused: true };
  const response = await client.storage.from(PERSONAL_NOTES_BUCKET)
    .download(personalPdfPath(course.data.owner_id, course.data.id));
  if (response.error || !response.data) throw new Error("original_unavailable");

  const directory = join(root, courseId);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const original = join(directory, "original.pdf");
  const temporary = join(directory, `original-${randomUUID()}.tmp`);
  const source = Buffer.from(await response.data.arrayBuffer());
  const sourceHash = createHash("sha256").update(source).digest("hex");
  await writeFile(temporary, source, { mode: 0o600 });
  await rename(temporary, original);
  await run(process.execPath, [fileURLToPath(import.meta.url), "extract", courseId], {
    env: { NODE_ENV: "production", SystemRoot: process.env.SystemRoot },
    timeout: 90_000,
    windowsHide: true,
  });
  const review = JSON.parse(await readFile(join(directory, "result.json"), "utf8")) as Review;
  if (review.source_sha256 !== sourceHash) throw new Error("original_changed");
  const stored = await client.from("personal_pdf_reviews").insert({ course_id: courseId, ...review });
  if (!stored.error) return { status: review.status, reused: false };
  if (stored.error.code !== "23505") throw new Error("review_write_failed");
  const committed = await client.from("personal_pdf_reviews").select("status").eq("course_id", courseId).single();
  if (committed.error) throw new Error("review_write_failed");
  return { status: committed.data.status, reused: true };
}

async function main() {
  const [command, courseId, extra] = process.argv.slice(2);
  if (extra || !isUuid(courseId) || !["extract", "process"].includes(command)) throw new Error("usage");
  if (command === "extract") {
    await extract(courseId);
  } else {
    console.log(JSON.stringify(await processCourse(courseId)));
  }
}

main().catch(() => {
  console.error("Personal PDF processing failed. Check the local checkpoint and worker settings.");
  process.exitCode = 1;
});
