import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { demoCourses, type Course } from "@/lib/demo-courses";
import { getAppMode } from "@/lib/supabase/config";
import { createSupabaseClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";

export const getMyProgress = cache(async () => {
  if (getAppMode() === "demo") return [];
  const user = await requireUser();
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase
    .from("topic_progress")
    .select("course_id,topic_id,xp_awarded")
    .eq("user_id", user!.id);
  if (error) throw new Error("Не удалось загрузить прогресс");
  return data;
});

export const getCourses = cache(async (): Promise<Course[]> => {
  if (getAppMode() === "demo") return demoCourses;
  await requireUser();
  const supabase = await createSupabaseClient();
  const [catalog, versions, progress] = await Promise.all([
    supabase
      .from("courses")
      .select(
        "id,title,description,symbol,topics(id,title,description,page_start,page_end,minutes,position)",
      )
      .eq("status", "published")
      .order("position")
      .order("id"),
    supabase
      .from("lesson_versions")
      .select("course_id,topic_id")
      .eq("status", "published")
      .eq("is_active", true),
    getMyProgress(),
  ]);
  if (catalog.error || versions.error)
    throw new Error("Не удалось загрузить каталог");
  return catalog.data.map((course) => ({
    id: course.id,
    title: course.title,
    description: course.description,
    symbol: course.symbol,
    completedTopics: progress.filter(
      (item) =>
        item.course_id === course.id &&
        course.topics.some((topic) => topic.id === item.topic_id),
    ).length,
    completedTopicIds: progress
      .filter((item) => item.course_id === course.id)
      .map((item) => item.topic_id),
    topics: course.topics
      .sort((a, b) => a.position - b.position)
      .map((topic) => ({
        id: topic.id,
        title: topic.title,
        description: topic.description,
        pages:
          topic.page_start === topic.page_end
            ? String(topic.page_start)
            : `${topic.page_start}–${topic.page_end}`,
        minutes: topic.minutes,
        hasLesson: versions.data.some(
          (version) =>
            version.course_id === course.id && version.topic_id === topic.id,
        ),
      })),
  }));
});

export async function requireCourse(id: string) {
  const courses = await getCourses();
  const course = courses.find((item) => item.id === id);
  if (!course) notFound();
  return course;
}

export const getIsAdmin = cache(async () => {
  if (getAppMode() === "demo") return false;
  await requireUser();
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase.rpc("is_catalog_admin");
  if (error) throw new Error("Не удалось проверить права");
  return data;
});
