import assert from "node:assert/strict";
import test from "node:test";
import { gradeAnswer, parseQuestion } from "../src/lib/learning/questions.ts";
import { demoQuestions } from "../src/lib/learning/demo-questions.ts";

const [single, multiple, boolean, blank] = demoQuestions;

test("sparse arrays cannot bypass validation", () => {
  assert.throws(() => parseQuestion({ ...blank, correctAnswer: new Array(1) }));
  const options = [single.options[0]];
  options.length = 2;
  assert.throws(() => parseQuestion({ ...single, options }));
  assert.equal(gradeAnswer(multiple, new Array(1)).status, "invalid");
});

test("demonstration questions cover all four types and have valid sources", () => {
  assert.deepEqual(
    demoQuestions.map((question) => question.type),
    ["single_choice", "multiple_choice", "true_false", "fill_blank"],
  );
  for (const question of demoQuestions)
    assert.equal(parseQuestion(question), question);
});

test("single choice compares IDs, including a valid wrong choice", () => {
  assert.equal(gradeAnswer(single, "self-call").status, "correct");
  assert.equal(gradeAnswer(single, "file").status, "incorrect");
});

test("multiple choice compares exact sets independent of order", () => {
  assert.equal(
    gradeAnswer(multiple, ["convergence", "base-case"]).status,
    "correct",
  );
  assert.equal(gradeAnswer(multiple, ["base-case"]).status, "incorrect");
  assert.equal(
    gradeAnswer(multiple, ["base-case", "convergence", "file"]).status,
    "incorrect",
  );
  assert.equal(gradeAnswer(multiple, ["file"]).status, "incorrect");
});

test("false is a valid answer, not an empty response", () => {
  assert.equal(gradeAnswer(boolean, false).status, "correct");
  assert.equal(gradeAnswer(boolean, true).status, "incorrect");
});

test("blank accepts explicit alternatives, case and whitespace variations", () => {
  for (const answer of [
    "стеке",
    "СТЕКЕ ВЫЗОВОВ",
    "  Стеке\n\t вызовов  ",
    "стеке\u00a0вызовов",
  ]) {
    assert.equal(gradeAnswer(blank, answer).status, "correct");
  }
  for (const answer of ["очереди", "стеке!", "stack", "в стеке"]) {
    assert.equal(gradeAnswer(blank, answer).status, "incorrect");
  }
});

test("normalization handles Unicode without replacing ё with е", () => {
  const question = { ...blank, correctAnswer: ["ёлка"] };
  assert.equal(gradeAnswer(question, "е\u0308лка").status, "correct");
  assert.equal(gradeAnswer(question, "елка").status, "incorrect");
});

const invalidAnswers = [
  [single, ["self-call"]],
  [single, "unknown"],
  [single, ""],
  [multiple, []],
  [multiple, ["base-case", "base-case"]],
  [multiple, ["base-case", "unknown"]],
  [multiple, "base-case"],
  [multiple, [null]],
  [boolean, "false"],
  [boolean, 0],
  [blank, "  \n"],
  [blank, 42],
  [blank, ["стеке"]],
];
for (const [question, answer] of invalidAnswers) {
  test(`${question.type} rejects malformed answer ${JSON.stringify(answer)}`, () => {
    const result = gradeAnswer(question, answer);
    assert.equal(result.status, "invalid");
    assert.ok(result.message.length > 0);
  });
}

test("missing responses are invalid for every question type", () => {
  for (const question of demoQuestions) {
    for (const answer of [undefined, null, {}]) {
      assert.equal(gradeAnswer(question, answer).status, "invalid");
    }
  }
});

test("validation rejects incomplete or unsupported definitions", () => {
  for (const value of [
    null,
    [],
    {},
    { ...single, type: "free_text" },
    { ...single, prompt: " " },
    { ...single, explanation: "" },
    { ...single, topicId: null },
    { ...single, difficulty: "unknown" },
  ]) {
    assert.throws(() => parseQuestion(value));
  }
});

test("validation rejects broken page references", () => {
  for (const source of [
    null,
    { ...single.source, pageStart: 0 },
    { ...single.source, pageStart: 23 },
    { ...single.source, pageEnd: 22.5 },
    { ...single.source, pageEnd: Infinity },
    { ...single.source, quote: "" },
    { ...single.source, fragmentId: "" },
  ]) {
    assert.throws(() => parseQuestion({ ...single, source }));
  }
});

test("choice definitions require distinct options and valid solutions", () => {
  for (const question of [
    { ...single, options: [] },
    { ...single, options: [single.options[0]] },
    { ...single, options: [single.options[0], single.options[0]] },
    {
      ...single,
      options: [
        { id: "a", text: "Ответ" },
        { id: "b", text: " ОТВЕТ " },
      ],
    },
    { ...single, correctAnswer: "unknown" },
    { ...single, correctAnswer: ["self-call"] },
    { ...multiple, correctAnswer: [] },
    { ...multiple, correctAnswer: ["base-case", "base-case"] },
    { ...boolean, correctAnswer: "false" },
    { ...blank, correctAnswer: [] },
    { ...blank, correctAnswer: ["  "] },
  ]) {
    assert.throws(() => parseQuestion(question));
  }
});

test("grading rejects invalid question definitions before evaluating an answer", () => {
  assert.throws(() =>
    gradeAnswer({ ...single, correctAnswer: "unknown" }, "self-call"),
  );
});

test("repeated grading produces the same result without modifying inputs", () => {
  const question = structuredClone(multiple);
  const before = structuredClone(question);
  const answer = ["convergence", "base-case"];
  assert.deepEqual(
    gradeAnswer(question, answer),
    gradeAnswer(question, answer),
  );
  assert.deepEqual(question, before);
  assert.deepEqual(answer, ["convergence", "base-case"]);
});
