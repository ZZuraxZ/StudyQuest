import type { Metadata } from "next";
import { Lesson } from "@/components/lesson";
import { openLesson } from "@/lib/learning/persistence";
import { requireCourse } from "@/lib/catalog";
import { notFound } from "next/navigation";

type Props = { params: Promise<{ courseId: string; topicId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { courseId, topicId } = await params;
  const course = await requireCourse(courseId);
  const topic = course.topics.find((item) => item.id === topicId);
  return { title: `${topic?.title || "Урок"} — StudyQuest` };
}

export default async function LessonPage({ params }: Props) {
  const { courseId, topicId } = await params;
  const course = await requireCourse(courseId);
  const topic = course.topics.find((item) => item.id === topicId);
  if (!topic) notFound();
  const state = await openLesson(courseId, topicId);
  return (
    <Lesson
      key={state.attemptId ?? "demo"}
      initialState={state}
      title={topic.title}
    />
  );
}
