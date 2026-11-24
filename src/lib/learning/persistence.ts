import "server-only";
import { createSupabaseClient } from "@/lib/supabase/server";
import { getAppMode } from "@/lib/supabase/config";
import { requireUser } from "@/lib/auth/session";
import { requireCourse } from "@/lib/catalog";
import { notFound } from "next/navigation";
import { getLessonQuestions } from "./lesson";
import { createDemoState, parseLessonState } from "./lesson-state";

export async function openLesson(courseId: string, topicId: string) {
  const course = await requireCourse(courseId);
  if (!course.topics.some((topic) => topic.id === topicId && topic.hasLesson))
    notFound();
  if (getAppMode() === "demo") {
    if (courseId !== "programming" || topicId !== "recursion") notFound();
    return createDemoState(getLessonQuestions());
  }
  await requireUser();
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase.rpc("open_lesson", {
    p_course_id: courseId,
    p_topic_id: topicId,
  });
  if (error) throw new Error("Не удалось восстановить урок");
  return parseLessonState(data);
}
