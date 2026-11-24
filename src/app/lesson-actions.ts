"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { getAppMode } from "@/lib/supabase/config";
import { createSupabaseClient } from "@/lib/supabase/server";
import { checkDemoAnswer, type LessonFeedback } from "@/lib/learning/lesson";
import {
  isAnswer,
  isUuid,
  parseLessonState,
  type LessonState,
} from "@/lib/learning/lesson-state";
import type { Json } from "@/lib/supabase/database.types";

export async function checkDemo(
  questionId: string,
  answer: unknown,
): Promise<LessonFeedback> {
  if (getAppMode() !== "demo")
    return {
      status: "invalid",
      message: "Обнови страницу урока, чтобы продолжить сохранённую попытку.",
    };
  return checkDemoAnswer(questionId, answer);
}

export async function saveAnswer(
  attemptId: string,
  questionId: string,
  answer: unknown,
): Promise<LessonState | { status: "invalid"; message: string }> {
  await requireUser();
  if (
    !isUuid(attemptId) ||
    typeof questionId !== "string" ||
    questionId.length > 200 ||
    !isAnswer(answer)
  )
    return { status: "invalid", message: "Выбери или введи ответ." };
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase.rpc("submit_lesson_answer", {
    p_attempt_id: attemptId,
    p_question_id: questionId,
    p_answer: answer as Json,
  });
  if (error) throw new Error("Ответ не сохранён");
  if (
    data &&
    typeof data === "object" &&
    !Array.isArray(data) &&
    data.status === "invalid" &&
    typeof data.message === "string"
  )
    return { status: "invalid", message: data.message };
  return parseLessonState(data);
}

export async function advanceAttempt(attemptId: string, questionId: string) {
  await requireUser();
  if (!isUuid(attemptId) || typeof questionId !== "string")
    throw new Error("Некорректная попытка");
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase.rpc("advance_lesson", {
    p_attempt_id: attemptId,
    p_question_id: questionId,
  });
  if (error) throw new Error("Не удалось продолжить урок");
  const state = parseLessonState(data);
  if (state.finished) {
    revalidatePath("/");
    revalidatePath(`/courses/${state.courseId}`);
  }
  return state;
}

export async function restartAttempt(attemptId: string, review: boolean) {
  await requireUser();
  if (!isUuid(attemptId) || typeof review !== "boolean")
    throw new Error("Некорректная попытка");
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase.rpc("restart_lesson", {
    p_attempt_id: attemptId,
    p_review: review,
  });
  if (error)
    throw new Error(
      "Не удалось перезапустить урок. Обнови страницу, если он уже открыт в другой вкладке.",
    );
  return parseLessonState(data);
}
