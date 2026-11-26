"use server";

import { execFile } from "node:child_process";
import { mkdir, rmdir } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { COURSE_LIMIT, getPersonalPilot, PERSONAL_NOTES_BUCKET, personalPdfPath } from "@/lib/personal-courses/pilot";
import { canProcessPersonalPdf } from "@/lib/personal-courses/processing";
import { isUuid } from "@/lib/learning/lesson-state";
import { parsePersonalTopics } from "@/lib/personal-courses/topic-editor";

const run = promisify(execFile);

export async function processPersonalPdf(_state: { error: string }, form: FormData) {
  const pilot = await getPersonalPilot();
  if (!pilot) notFound();
  const courseId = form.get("courseId");
  if (!isUuid(courseId)) notFound();
  if (!canProcessPersonalPdf()) return { error: "Обработка на этом стенде недоступна." };

  const course = await pilot.client.from("personal_courses").select("id")
    .eq("id", courseId).eq("owner_id", pilot.user.id).maybeSingle();
  if (course.error || !course.data) notFound();
  const pdf = await pilot.client.storage.from(PERSONAL_NOTES_BUCKET)
    .exists(personalPdfPath(pilot.user.id, courseId));
  if (pdf.error || !pdf.data) return { error: "Загрузите PDF перед обработкой." };

  const directory = resolve(".local/personal-pdf");
  const lock = resolve(directory, ".processing");
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await mkdir(lock, { mode: 0o700 });
  } catch (error) {
    return { error: (error as NodeJS.ErrnoException).code === "EEXIST"
      ? "Обработчик занят. Попробуйте через минуту."
      : "Не удалось запустить обработчик." };
  }
  try {
    await run(process.execPath, [resolve("scripts/personal-pdf-worker.ts"), "process", courseId], {
      timeout: 120_000,
      windowsHide: true,
      env: {
        NODE_ENV: "production",
        SystemRoot: process.env.SystemRoot,
        STUDYQUEST_PERSONAL_PILOT: "true",
        NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
        SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
      },
    });
  } catch {
    return { error: "Обработка прервалась. Попробуйте ещё раз." };
  } finally {
    await rmdir(lock);
  }
  revalidatePath("/personal-courses");
  redirect(`/personal-courses?status=pdf-processed#course-${courseId}`);
}

export async function createPersonalCourse(form: FormData) {
  const pilot = await getPersonalPilot();
  if (!pilot) notFound();
  const rawTitle = form.get("title");
  const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
  if (!title || title.length > 120 || title.includes("\0")) redirect("/personal-courses?status=invalid-title");

  const existing = await pilot.client.from("personal_courses").select("slot").eq("owner_id", pilot.user.id);
  if (existing.error) redirect("/personal-courses?status=create-failed");
  const used = new Set(existing.data.map(course => course.slot));
  const slot = Array.from({ length: COURSE_LIMIT }, (_, index) => index + 1).find(index => !used.has(index));
  if (!slot) redirect("/personal-courses?status=limit");
  const created = await pilot.client.from("personal_courses").insert({ title, slot });
  if (created.error) redirect("/personal-courses?status=create-failed");
  redirect("/personal-courses?status=created");
}

export async function confirmPersonalTopics(_state: { error: string }, form: FormData) {
  const pilot = await getPersonalPilot();
  if (!pilot) notFound();
  const courseId = form.get("courseId");
  const text = form.get("topics");
  if (!isUuid(courseId) || typeof text !== "string") return { error: "Укажите курс и список тем." };

  const review = await pilot.client.from("personal_pdf_reviews")
    .select("page_count, flagged_pages").eq("course_id", courseId).maybeSingle();
  if (review.error || !review.data?.page_count) return { error: "Черновик тем недоступен." };
  const acknowledge = form.get("acknowledge") === "on";
  if (review.data.flagged_pages.length > 0 && !acknowledge) {
    return { error: "Подтвердите, что сверили границы тем с оригиналом." };
  }
  let topics;
  try {
    topics = parsePersonalTopics(text, review.data.page_count);
  } catch {
    return { error: "Проверьте формат строк. Каждую страницу нужно указать ровно один раз, по порядку." };
  }
  const result = await pilot.client.rpc("confirm_personal_pdf_topics", {
    p_course_id: courseId,
    p_topics: topics,
    p_acknowledge_text_issues: acknowledge,
  });
  if (result.error || result.data !== true) return { error: "Темы не удалось подтвердить. Обновите страницу и проверьте их статус." };
  redirect("/personal-courses?status=topics-confirmed");
}
