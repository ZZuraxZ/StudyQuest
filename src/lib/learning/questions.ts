export type Option = { id: string; text: string };

type QuestionBase = {
  id: string;
  topicId: string;
  prompt: string;
  explanation: string;
  difficulty: "easy" | "medium" | "hard";
  source: {
    fragmentId: string;
    quote: string;
    pageStart: number;
    pageEnd: number;
  };
};

/** Contains solutions. Keep this definition on the grading side of a future API. */
export type Question = QuestionBase &
  (
    | { type: "single_choice"; options: Option[]; correctAnswer: string }
    | { type: "multiple_choice"; options: Option[]; correctAnswer: string[] }
    | { type: "true_false"; correctAnswer: boolean }
    | { type: "fill_blank"; correctAnswer: string[] }
  );

export type AnswerResult =
  | { status: "correct" | "incorrect" }
  | { status: "invalid"; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && Array.from(value).every(isText);
}

function hasUniqueValues(values: string[]) {
  return new Set(values).size === values.length;
}

/** Validate persisted or external definitions before using them in a lesson. */
export function parseQuestion(input: unknown): Question {
  if (!isRecord(input)) throw new Error("Question must be an object");
  for (const field of ["id", "topicId", "prompt", "explanation"]) {
    if (!isText(input[field]))
      throw new Error(`Invalid question field: ${field}`);
  }
  if (
    typeof input.difficulty !== "string" ||
    !["easy", "medium", "hard"].includes(input.difficulty)
  ) {
    throw new Error("Invalid difficulty");
  }
  const source = input.source;
  if (
    !isRecord(source) ||
    !isText(source.fragmentId) ||
    !isText(source.quote) ||
    typeof source.pageStart !== "number" ||
    !Number.isSafeInteger(source.pageStart) ||
    source.pageStart < 1 ||
    typeof source.pageEnd !== "number" ||
    !Number.isSafeInteger(source.pageEnd) ||
    source.pageEnd < source.pageStart
  ) {
    throw new Error("Invalid question source");
  }

  switch (input.type) {
    case "single_choice":
    case "multiple_choice": {
      if (
        !Array.isArray(input.options) ||
        input.options.length < 2 ||
        !Array.from(input.options).every(
          (option) =>
            isRecord(option) && isText(option.id) && isText(option.text),
        )
      ) {
        throw new Error("At least two valid options are required");
      }
      const ids = input.options.map((option) => option.id as string);
      if (!hasUniqueValues(ids)) throw new Error("Duplicate option IDs");
      const labels = input.options.map((option) =>
        normalizeText(option.text as string),
      );
      if (!hasUniqueValues(labels)) throw new Error("Duplicate option labels");
      const answers =
        input.type === "single_choice"
          ? [input.correctAnswer]
          : input.correctAnswer;
      if (
        !isTextList(answers) ||
        !hasUniqueValues(answers) ||
        !answers.every((id) => ids.includes(id))
      ) {
        throw new Error("Correct answers must reference unique option IDs");
      }
      break;
    }
    case "true_false":
      if (typeof input.correctAnswer !== "boolean")
        throw new Error("Boolean solution required");
      break;
    case "fill_blank":
      if (!isTextList(input.correctAnswer))
        throw new Error("Accepted answers are required");
      break;
    default:
      throw new Error("Unsupported question type");
  }

  // All discriminants, common fields and type-specific fields were checked above.
  return input as Question;
}

/** Preserve punctuation and ё/е. Alternative spellings must be explicitly listed. */
function normalizeText(value: string) {
  return value
    .normalize("NFC")
    .trim()
    .replace(/\s+/gu, " ")
    .toLocaleLowerCase("ru-RU");
}

export function gradeAnswer(question: Question, answer: unknown): AnswerResult {
  parseQuestion(question);
  let correct: boolean;

  switch (question.type) {
    case "single_choice":
      if (
        typeof answer !== "string" ||
        !question.options.some((option) => option.id === answer)
      ) {
        return {
          status: "invalid",
          message: "Выбери один из предложенных вариантов.",
        };
      }
      correct = answer === question.correctAnswer;
      break;
    case "multiple_choice":
      if (
        !isTextList(answer) ||
        !hasUniqueValues(answer) ||
        !answer.every((id) =>
          question.options.some((option) => option.id === id),
        )
      ) {
        return {
          status: "invalid",
          message: "Выбери варианты из списка без повторений.",
        };
      }
      correct =
        answer.length === question.correctAnswer.length &&
        question.correctAnswer.every((id) => answer.includes(id));
      break;
    case "true_false":
      if (typeof answer !== "boolean") {
        return { status: "invalid", message: "Выбери «Правда» или «Ложь»." };
      }
      correct = answer === question.correctAnswer;
      break;
    case "fill_blank":
      if (!isText(answer)) {
        return { status: "invalid", message: "Введи ответ в пропуск." };
      }
      correct = question.correctAnswer.some(
        (accepted) => normalizeText(accepted) === normalizeText(answer),
      );
      break;
  }

  return { status: correct ? "correct" : "incorrect" };
}
