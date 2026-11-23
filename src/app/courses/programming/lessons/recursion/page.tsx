import type { Metadata } from "next";
import { Lesson } from "@/components/lesson";
import { getLessonQuestions } from "@/lib/learning/lesson";
import { requireRecursionLesson } from "@/lib/catalog";

export const metadata: Metadata = { title: "Рекурсия — урок StudyQuest" };

export default async function RecursionLessonPage() {
  await requireRecursionLesson();
  return <Lesson questions={getLessonQuestions()} />;
}
