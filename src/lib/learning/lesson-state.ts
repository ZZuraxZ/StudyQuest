import type { LessonFeedback, LessonQuestion } from "./lesson.ts";
import { summarizeLesson } from "./lesson-summary.ts";

export type Answer = string | string[] | boolean;
export type CheckedFeedback = Exclude<LessonFeedback, { status: "invalid" }>;
export type LessonEntry = {
  questionId: string;
  answer: Answer;
  answerText: string;
  feedback: CheckedFeedback;
};
export type LessonState = {
  attemptId: string | null;
  versionId: string | null;
  courseId: string;
  topicId: string;
  questions: LessonQuestion[];
  entries: LessonEntry[];
  index: number;
  finished: boolean;
  isReview: boolean;
  xpAwarded: number;
  persisted: boolean;
};

export function createDemoState(questions: LessonQuestion[]): LessonState {
  return {
    attemptId: null,
    versionId: null,
    courseId: "programming",
    topicId: "recursion",
    questions,
    entries: [],
    index: 0,
    finished: false,
    isReview: false,
    xpAwarded: 0,
    persisted: false,
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function text(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}
function strings(value: unknown): value is string[] {
  return Array.isArray(value) && Array.from(value).every(text);
}
export function isAnswer(value: unknown): value is Answer {
  return (
    typeof value === "string" || typeof value === "boolean" || strings(value)
  );
}
export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

function publicQuestion(value: unknown): value is LessonQuestion {
  if (
    !record(value) ||
    !text(value.id) ||
    !text(value.topicId) ||
    !text(value.prompt) ||
    !["easy", "medium", "hard"].includes(String(value.difficulty))
  )
    return false;
  if ("correctAnswer" in value || "explanation" in value || "source" in value)
    return false;
  if (value.type === "fill_blank" || value.type === "true_false") return true;
  return (
    (value.type === "single_choice" || value.type === "multiple_choice") &&
    Array.isArray(value.options) &&
    value.options.length >= 2 &&
    Array.from(value.options).every(
      (option) => record(option) && text(option.id) && text(option.text),
    )
  );
}

function entry(value: unknown): value is LessonEntry {
  if (
    !record(value) ||
    !text(value.questionId) ||
    !isAnswer(value.answer) ||
    typeof value.answerText !== "string" ||
    !record(value.feedback)
  )
    return false;
  const f = value.feedback;
  return (
    (f.status === "correct" || f.status === "incorrect") &&
    text(f.explanation) &&
    text(f.correctAnswerText) &&
    strings(f.correctOptionIds) &&
    record(f.source) &&
    text(f.source.fragmentId) &&
    text(f.source.quote) &&
    Number.isSafeInteger(f.source.pageStart) &&
    Number(f.source.pageStart) > 0 &&
    Number.isSafeInteger(f.source.pageEnd) &&
    Number(f.source.pageEnd) >= Number(f.source.pageStart)
  );
}

/** Treat database JSON as an external boundary, including after a lesson update. */
export function parseLessonState(value: unknown): LessonState {
  if (
    !record(value) ||
    !isUuid(value.attemptId) ||
    !isUuid(value.versionId) ||
    value.persisted !== true ||
    !text(value.courseId) ||
    !text(value.topicId) ||
    !Array.isArray(value.questions) ||
    value.questions.length === 0 ||
    !Array.from(value.questions).every(publicQuestion) ||
    !Array.isArray(value.entries) ||
    !Array.from(value.entries).every(entry) ||
    !Number.isSafeInteger(value.index) ||
    Number(value.index) < 0 ||
    Number(value.index) >= value.questions.length ||
    typeof value.finished !== "boolean" ||
    typeof value.isReview !== "boolean" ||
    !Number.isSafeInteger(value.xpAwarded) ||
    Number(value.xpAwarded) < 0
  )
    throw new Error("Invalid lesson state");
  const questions = value.questions as LessonQuestion[];
  const entries = value.entries as LessonEntry[];
  if (
    new Set(questions.map((q) => q.id)).size !== questions.length ||
    entries.length > questions.length ||
    questions.some((q) => q.topicId !== value.topicId) ||
    entries.some((item, i) => item.questionId !== questions[i].id) ||
    (value.finished
      ? entries.length !== questions.length ||
        value.index !== questions.length - 1
      : ![Number(value.index), Number(value.index) + 1].includes(
          entries.length,
        ))
  ) {
    throw new Error("Inconsistent lesson state");
  }
  return value as LessonState;
}

export function recordDemoAnswer(
  state: LessonState,
  answer: Answer,
  answerText: string,
  feedback: CheckedFeedback,
): LessonState {
  const question = state.questions[state.index];
  if (
    state.finished ||
    state.entries.some((entry) => entry.questionId === question.id)
  )
    return state;
  return {
    ...state,
    entries: [
      ...state.entries,
      { questionId: question.id, answer, answerText, feedback },
    ],
  };
}

export function advanceDemo(state: LessonState): LessonState {
  if (state.finished || state.entries.length <= state.index) return state;
  if (state.index < state.questions.length - 1)
    return { ...state, index: state.index + 1 };
  return {
    ...state,
    finished: true,
    xpAwarded: summarizeLesson(
      state.entries.map((entry) => entry.feedback.status),
      state.isReview,
    ).xp,
  };
}

export function restartDemo(
  state: LessonState,
  review: boolean,
  allQuestions: LessonQuestion[],
): LessonState {
  const wrong = new Set(
    state.entries
      .filter((entry) => entry.feedback.status === "incorrect")
      .map((entry) => entry.questionId),
  );
  const questions = review
    ? state.questions.filter((q) => wrong.has(q.id))
    : allQuestions;
  if (questions.length === 0) return state;
  return {
    ...state,
    questions,
    entries: [],
    index: 0,
    finished: false,
    isReview: review,
    xpAwarded: 0,
  };
}
