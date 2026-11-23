"use server";

import { checkDemoAnswer, type LessonFeedback } from "@/lib/learning/lesson";
import { requireRecursionLesson } from "@/lib/catalog";

/** Require a verified user and a published course before grading demo questions. */
export async function checkAnswer(
  questionId: string,
  answer: unknown,
): Promise<LessonFeedback> {
  await requireRecursionLesson();
  return checkDemoAnswer(questionId, answer);
}
