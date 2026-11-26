"use server";

import { notFound, redirect } from "next/navigation";
import { COURSE_LIMIT, getPersonalPilot } from "@/lib/personal-courses/pilot";
import { isUuid } from "@/lib/learning/lesson-state";
import { parsePersonalTopics } from "@/lib/personal-courses/topic-editor";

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
