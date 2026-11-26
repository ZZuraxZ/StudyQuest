import "server-only";
import { cache } from "react";
import { getAppMode } from "@/lib/supabase/config";
import { createSupabaseClient } from "@/lib/supabase/server";
import { validateTopics } from "@/lib/learning/topic-structure";

export { PERSONAL_NOTES_BUCKET, personalPdfPath } from "./pdf";
export const COURSE_LIMIT = 5;

export const getPersonalPilot = cache(async () => {
  const enabled = process.env.STUDYQUEST_PERSONAL_PILOT ?? (process.env.VERCEL_ENV === "production" ? "true" : "false");
  if (enabled !== "true" || getAppMode() !== "supabase") return null;
  const client = await createSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return null;
  const access = await client.rpc("has_personal_course_pilot_access");
  if (access.error || access.data !== true) return null;
  return { client, user };
});

export async function getPersonalTagProgress() {
  const pilot = await getPersonalPilot();
  if (!pilot) return null;
  const notes = await getPersonalNotes();
  if (!notes.length) return [];
  const [reviews, progress] = await Promise.all([
    pilot.client.from("personal_pdf_reviews").select("course_id, page_count, confirmed_topics").eq("status", "confirmed"),
    pilot.client.from("personal_topic_progress").select("course_id, topic, xp_awarded"),
  ]);
  if (reviews.error || progress.error) throw new Error("Не удалось загрузить прогресс по тегам");
  const tags = new Map<string, { title: string; total: number; completed: number; xp: number; notes: number }>();
  for (const note of notes) {
    const tag = tags.get(note.tag) ?? { title: note.tag, total: 0, completed: 0, xp: 0, notes: 0 };
    tag.notes += 1;
    const review = reviews.data.find(item => item.course_id === note.id);
    if (review?.page_count) {
      const total = validateTopics(review.confirmed_topics, review.page_count).length;
      const completed = progress.data.filter(item => item.course_id === note.id && item.topic <= total);
      tag.total += total;
      tag.completed += completed.length;
      tag.xp += completed.reduce((sum, item) => sum + item.xp_awarded, 0);
    }
    tags.set(note.tag, tag);
  }
  return [...tags.values()].sort((a, b) => a.title.localeCompare(b.title, "ru"));
}

export const getPersonalNotes = cache(async () => {
  const pilot = await getPersonalPilot();
  if (!pilot) return [];
  const result = await pilot.client.from("personal_courses").select("id, title, tag, slot")
    .eq("owner_id", pilot.user.id).order("slot");
  if (result.error) throw new Error("Не удалось загрузить библиотеку конспектов");
  return result.data;
});
