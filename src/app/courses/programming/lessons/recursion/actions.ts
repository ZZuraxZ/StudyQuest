"use server";

import { checkDemoAnswer, type LessonFeedback } from "@/lib/learning/lesson";

/** Public demo questions only. Membership checks will be added alongside Auth. */
export async function checkAnswer(
  questionId: string,
  answer: unknown,
): Promise<LessonFeedback> {
  return checkDemoAnswer(questionId, answer);
}
