import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { demoCourses, type Course } from "@/lib/demo-courses";
import { getAppMode } from "@/lib/supabase/config";
import { createSupabaseClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";

export const getCourses = cache(async (): Promise<Course[]> => {
  if (getAppMode() === "demo") return demoCourses;
  await requireUser();
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase
    .from("courses")
    .select(
      "id,title,description,symbol,topics(id,title,description,page_start,page_end,minutes,position)",
    )
    .eq("status", "published")
    .order("position")
    .order("id");
  if (error) throw new Error("Не удалось загрузить каталог");
  return data.map((course) => ({
    id: course.id,
    title: course.title,
    description: course.description,
    symbol: course.symbol,
    completedTopics: 0,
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
      })),
  }));
});

export async function requireCourse(id: string) {
  const courses = await getCourses();
  const course = courses.find((item) => item.id === id);
  if (!course) notFound();
  return course;
}

export async function requireRecursionLesson() {
  const course = await requireCourse("programming");
  if (!course.topics.some((topic) => topic.id === "recursion")) notFound();
}

export const getIsAdmin = cache(async () => {
  if (getAppMode() === "demo") return false;
  await requireUser();
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase.rpc("is_catalog_admin");
  if (error) throw new Error("Не удалось проверить права");
  return data;
});
