import type { Metadata } from "next";
import { Lesson } from "@/components/lesson";
import { getLessonQuestions } from "@/lib/learning/lesson";

export const metadata: Metadata = { title: "Рекурсия — урок StudyQuest" };

export default function RecursionLessonPage() {
  return <Lesson questions={getLessonQuestions()} />;
}
