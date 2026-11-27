"use server";

import { execFile } from "node:child_process";
import { mkdir, rmdir } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { getPersonalNotes, getPersonalPilot, PERSONAL_NOTES_BUCKET, personalPdfPath } from "@/lib/personal-courses/pilot";
import { canProcessPersonalPdf } from "@/lib/personal-courses/processing";
import { isAnswer, isUuid } from "@/lib/learning/lesson-state";
import { checkLessonAnswer } from "@/lib/learning/lesson";
import { parseQuestion } from "@/lib/learning/questions";
import { latestPersonalDraft } from "@/lib/personal-courses/ai-pipeline";
import { loadCloudDraft } from "@/lib/personal-courses/cloud-generation";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/lib/supabase/database.types";
import { parsePersonalTopics } from "@/lib/personal-courses/topic-editor";
import { validateTopics } from "@/lib/learning/topic-structure";

const run = promisify(execFile);

export async function signPersonalPdfUpload(courseId: string) {
  const pilot = await getPersonalPilot();
  if (!pilot || !isUuid(courseId)) return null;
  const course = await pilot.client.from("personal_courses").select("id")
    .eq("id", courseId).eq("owner_id", pilot.user.id).maybeSingle();
  if (course.error || !course.data) return null;
  const path = personalPdfPath(pilot.user.id, courseId);
  const { data, error } = await pilot.client.storage.from(PERSONAL_NOTES_BUCKET).createSignedUploadUrl(path);
  return error ? null : { path, token: data.token };
}

export async function savePersonalPdfDraft(courseId: string, sha: string, pages: number, flagged: number[], topics: unknown) {
  const pilot = await getPersonalPilot();
  if (!pilot || !isUuid(courseId) || typeof sha !== "string" || !/^[a-f0-9]{64}$/u.test(sha) ||
      !Number.isInteger(pages) || pages < 1 || pages > 300 || !Array.isArray(flagged) ||
      flagged.length > pages || flagged.some(page => !Number.isInteger(page) || page < 1 || page > pages)) return false;
  let draft;
  try {
    draft = validateTopics(topics, pages);
  } catch {
    return false;
  }
  const result = await pilot.client.rpc("save_personal_pdf_draft", {
    p_course_id: courseId, p_sha: sha, p_pages: pages, p_flagged: flagged, p_topics: draft,
  });
  if (result.error || result.data !== true) return false;
  revalidatePath("/library");
  return true;
}

export async function completePersonalTopic(courseId: string, topic: number, generation: number, answers: unknown) {
  const pilot = await getPersonalPilot();
  if (!pilot || !isUuid(courseId) || !Number.isSafeInteger(topic) || topic < 1 || topic > 300) notFound();
  if (!Number.isSafeInteger(generation) || !Array.isArray(answers) || answers.length !== 10 ||
      !answers.every(answer => isAnswer(answer) && JSON.stringify(answer).length <= 8192)) {
    throw new Error("Invalid personal topic answers");
  }
  const review = await pilot.client.from("personal_pdf_reviews")
    .select("course_id, status, source_sha256, page_count, flagged_pages, confirmed_topics")
    .eq("course_id", courseId).maybeSingle();
  if (review.error || !review.data) notFound();
  const draft = process.env.VERCEL
    ? await loadCloudDraft(pilot.client, review.data, topic) : await latestPersonalDraft(review.data, topic);
  if (!draft || draft.generation !== generation) throw new Error("Personal topic generation changed");
  const checked = draft.questions.map((question, index) => checkLessonAnswer(parseQuestion(question), answers[index]));
  if (checked.some(answer => answer.status === "invalid")) throw new Error("Invalid personal topic answers");
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("Personal progress unavailable");
  const client = createClient<Database>(getSupabaseConfig().url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const saved = await client.rpc("record_personal_topic_completion", {
    p_course_id: courseId, p_owner_id: pilot.user.id, p_topic: topic,
    p_correct: checked.filter(answer => answer.status === "correct").length,
  });
  if (saved.error) throw new Error("Could not save personal progress");
  revalidatePath("/library");
  revalidatePath("/");
  return saved.data;
}

export async function processPersonalPdf(_state: { error: string }, form: FormData) {
  const pilot = await getPersonalPilot();
  if (!pilot) notFound();
  const courseId = form.get("courseId");
  if (!isUuid(courseId)) notFound();
  if (!canProcessPersonalPdf()) return { error: "Обработка на этом стенде недоступна." };

  const course = await pilot.client.from("personal_courses").select("id, tag")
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
  revalidatePath("/library");
  redirect(`/library?status=pdf-processed&tag=${encodeURIComponent(course.data.tag)}#course-${courseId}`);
}

export async function createPersonalCourse(form: FormData) {
  const pilot = await getPersonalPilot();
  if (!pilot) notFound();
  const rawTitle = form.get("title");
  const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
  if (!title || title.length > 120 || title.includes("\0")) redirect("/library?status=invalid-title");
  const tagInput = form.get("tag");
  const tag = (typeof tagInput === "string" ? tagInput.trim().normalize("NFC") : "") || "Без тега";
  if (tag.length > 48 || /\p{Cc}/u.test(tag)) redirect("/library?status=invalid-tag");

  const existing = await getPersonalNotes();
  const chosenTag = existing.find(note => note.tag.toLocaleLowerCase("ru") === tag.toLocaleLowerCase("ru"))?.tag ?? tag;
  const created = await pilot.client.from("personal_courses").insert({ title, tag: chosenTag });
  if (created.error) redirect("/library?status=create-failed");
  revalidatePath("/", "layout");
  redirect(`/library?status=created&tag=${encodeURIComponent(chosenTag)}`);
}

export async function deletePersonalCourse(courseId: string) {
  const pilot = await getPersonalPilot();
  if (!pilot || !isUuid(courseId)) return false;
  const course = await pilot.client.from("personal_courses").select("id")
    .eq("id", courseId).eq("owner_id", pilot.user.id).maybeSingle();
  if (course.error) return false;
  if (!course.data) return true;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) return false;
  const service = createClient<Database>(getSupabaseConfig().url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const file = await service.storage.from(PERSONAL_NOTES_BUCKET).remove([personalPdfPath(pilot.user.id, courseId)]);
  if (file.error) return false;
  const removed = await service.from("personal_courses").delete().eq("id", courseId).eq("owner_id", pilot.user.id);
  if (removed.error) return false;
  revalidatePath("/", "layout");
  return true;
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
  const course = (await getPersonalNotes()).find(note => note.id === courseId);
  revalidatePath("/library");
  revalidatePath("/");
  const tag = course ? `&tag=${encodeURIComponent(course.tag)}` : "";
  redirect(`/library?status=topics-confirmed${tag}#course-${courseId}`);
}
