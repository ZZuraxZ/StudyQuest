import { parseQuestion } from "./questions.ts";

// Authored demonstration excerpt, independent of any uploaded PDF.
const source = {
  fragmentId: "demo-recursion-1",
  quote:
    "Рекурсия — это вызов функцией самой себя. Базовый случай завершает рекурсивные вызовы. При каждом вызове аргумент должен приближаться к базовому случаю. Вызовы хранятся в стеке вызовов.",
  pageStart: 22,
  pageEnd: 22,
};

const base = { topicId: "recursion", difficulty: "easy", source };

export const demoQuestions = [
  parseQuestion({
    ...base,
    id: "recursion-definition",
    type: "single_choice",
    prompt: "Что называется рекурсией?",
    options: [
      { id: "self-call", text: "Вызов функцией самой себя" },
      { id: "file", text: "Запись результата в файл" },
      { id: "variable", text: "Объявление переменной" },
    ],
    correctAnswer: "self-call",
    explanation:
      "В демонстрационном фрагменте рекурсия определяется как вызов функцией самой себя.",
  }),
  parseQuestion({
    ...base,
    id: "recursion-conditions",
    type: "multiple_choice",
    prompt: "Какие условия завершения рекурсии названы в конспекте?",
    options: [
      { id: "base-case", text: "Наличие базового случая" },
      { id: "convergence", text: "Приближение аргумента к базовому случаю" },
      { id: "file", text: "Сохранение каждого вызова в файл" },
    ],
    correctAnswer: ["base-case", "convergence"],
    explanation:
      "Базовый случай завершает вызовы, а изменение аргумента позволяет до него дойти.",
  }),
  parseQuestion({
    ...base,
    id: "recursion-base-case",
    type: "true_false",
    prompt:
      "Базовый случай нужен, чтобы продолжать рекурсивные вызовы бесконечно.",
    correctAnswer: false,
    explanation: "Базовый случай завершает рекурсивные вызовы.",
  }),
  parseQuestion({
    ...base,
    id: "recursion-stack",
    type: "fill_blank",
    prompt: "Рекурсивные вызовы хранятся в ___.",
    correctAnswer: ["стеке вызовов", "стеке"],
    explanation:
      "Вызовы хранятся в стеке вызовов. Принимается также краткая формулировка «стеке».",
  }),
];
