import { demoQuestions } from "./demo-questions.ts";
import { gradeAnswer, type Question } from "./questions.ts";

type WithoutSolution<T> = T extends Question
  ? Omit<T, "correctAnswer" | "explanation" | "source">
  : never;

export type LessonQuestion = WithoutSolution<Question>;
export type LessonFeedback =
  | { status: "invalid"; message: string }
  | {
      status: "correct" | "incorrect";
      explanation: string;
      correctAnswerText: string;
      correctOptionIds: string[];
      source: Question["source"];
    };

export function getLessonQuestions(): LessonQuestion[] {
  return toLessonQuestions(demoQuestions);
}

export function toLessonQuestions(questions: Question[]): LessonQuestion[] {
  return questions.map((question) => {
    // Return only public fields. Explanations and source quotes arrive after grading.
    const { id, topicId, prompt, difficulty, type } = question;
    const common = { id, topicId, prompt, difficulty };
    switch (type) {
      case "single_choice":
      case "multiple_choice":
        return { ...common, type, options: question.options };
      default:
        return { ...common, type };
    }
  });
}

export function checkDemoAnswer(
  questionId: unknown,
  answer: unknown,
): LessonFeedback {
  const question = demoQuestions.find((item) => item.id === questionId);
  if (!question)
    return {
      status: "invalid",
      message: "Вопрос не найден. Вернись к курсу и открой урок заново.",
    };
  return checkLessonAnswer(question, answer);
}

export function checkLessonAnswer(question: Question, answer: unknown): LessonFeedback {
  const result = gradeAnswer(question, answer);
  if (result.status === "invalid") return result;

  let correctAnswerText: string;
  let correctOptionIds: string[] = [];
  switch (question.type) {
    case "single_choice":
      correctOptionIds = [question.correctAnswer];
      correctAnswerText = question.options.find(
        (option) => option.id === question.correctAnswer,
      )!.text;
      break;
    case "multiple_choice":
      correctOptionIds = question.correctAnswer;
      correctAnswerText = question.options
        .filter((option) => correctOptionIds.includes(option.id))
        .map((option) => option.text)
        .join("; ");
      break;
    case "true_false":
      correctAnswerText = question.correctAnswer ? "Правда" : "Ложь";
      correctOptionIds = [String(question.correctAnswer)];
      break;
    case "fill_blank":
      correctAnswerText = question.correctAnswer.join(" / ");
      break;
  }
  return {
    ...result,
    explanation: question.explanation,
    correctAnswerText,
    correctOptionIds,
    source: question.source,
  };
}
