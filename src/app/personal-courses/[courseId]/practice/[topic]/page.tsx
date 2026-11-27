import { notFound } from "next/navigation";
import { Lesson } from "@/components/lesson";
import { latestPersonalDraft } from "@/lib/personal-courses/ai-pipeline";
import { loadCloudDraft } from "@/lib/personal-courses/cloud-generation";
import { getPersonalPilot } from "@/lib/personal-courses/pilot";
import { toLessonQuestions } from "@/lib/learning/lesson";
import { createDemoState, isUuid } from "@/lib/learning/lesson-state";
import { parseQuestion } from "@/lib/learning/questions";
import { validateTopics } from "@/lib/learning/topic-structure";

export default async function PersonalPracticePage({ params }: {
  params: Promise<{ courseId: string; topic: string }>;
}) {
  const { courseId, topic } = await params;
  const position = Number(topic);
  if (!isUuid(courseId) || !/^[1-9][0-9]{0,2}$/u.test(topic)) notFound();
  const pilot = await getPersonalPilot();
  if (!pilot) notFound();

  const course = await pilot.client.from("personal_courses").select("id, tag")
    .eq("id", courseId).eq("owner_id", pilot.user.id).maybeSingle();
  if (course.error || !course.data) notFound();
  const review = await pilot.client.from("personal_pdf_reviews")
    .select("course_id, status, source_sha256, page_count, flagged_pages, confirmed_topics")
    .eq("course_id", courseId).maybeSingle();
  if (review.error || review.data?.status !== "confirmed" || !review.data.page_count) notFound();
  const selected = validateTopics(review.data.confirmed_topics, review.data.page_count)[position - 1];
  if (!selected) notFound();
  const draft = process.env.VERCEL
    ? await loadCloudDraft(pilot.client, review.data, position) : await latestPersonalDraft(review.data, position);
  if (!draft) notFound();
  const questions = draft.questions.map(parseQuestion);

  return (
    <Lesson
      key={draft.generation}
      title={selected.title}
      initialState={createDemoState(toLessonQuestions(questions))}
      practice={{
        questions,
        backHref: `/library?tag=${encodeURIComponent(course.data.tag)}#course-${courseId}`,
        pdfHref: `/personal-courses/${courseId}/pdf`,
        completion: process.env.SUPABASE_SECRET_KEY ? { courseId, topic: position, generation: draft.generation } : undefined,
      }}
    />
  );
}
