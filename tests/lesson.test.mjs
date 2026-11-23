import assert from "node:assert/strict";
import test from "node:test";
import {
  checkDemoAnswer,
  getLessonQuestions,
} from "../src/lib/learning/lesson.ts";
import { summarizeLesson } from "../src/lib/learning/lesson-summary.ts";

test("initial lesson payload contains no solutions or explanations", () => {
  const questions = getLessonQuestions();
  assert.equal(questions.length, 4);
  for (const question of questions) {
    assert.equal("correctAnswer" in question, false);
    assert.equal("explanation" in question, false);
    assert.equal("source" in question, false);
  }
  assert.equal(questions[0].options.length, 3);
});

test("grading returns feedback and correct choices only after an answer", () => {
  const result = checkDemoAnswer("recursion-conditions", ["file"]);
  assert.equal(result.status, "incorrect");
  assert.deepEqual(result.correctOptionIds, ["base-case", "convergence"]);
  assert.ok(result.explanation.length > 0);
  assert.equal(result.source.pageStart, 22);
});

test("unknown questions and invalid answers do not reveal solutions", () => {
  for (const result of [
    checkDemoAnswer("unknown", "anything"),
    checkDemoAnswer("recursion-base-case", undefined),
  ]) {
    assert.equal(result.status, "invalid");
    assert.equal("correctAnswerText" in result, false);
  }
});

test("all four answer types can be completed through lesson grading", () => {
  const answers = ["self-call", ["convergence", "base-case"], false, "СТЕКЕ"];
  const statuses = getLessonQuestions().map(
    (question, index) => checkDemoAnswer(question.id, answers[index]).status,
  );
  assert.deepEqual(summarizeLesson(statuses), {
    total: 4,
    correct: 4,
    percent: 100,
    xp: 40,
  });
});

test("summary counts mixed results and awards no XP during mistake review", () => {
  assert.deepEqual(
    summarizeLesson(["incorrect", "correct", "correct", "incorrect"]),
    { total: 4, correct: 2, percent: 50, xp: 20 },
  );
  assert.deepEqual(summarizeLesson(["correct", "correct"], true), {
    total: 2,
    correct: 2,
    percent: 100,
    xp: 0,
  });
  assert.deepEqual(summarizeLesson([]), {
    total: 0,
    correct: 0,
    percent: 0,
    xp: 0,
  });
  assert.equal(summarizeLesson(["incorrect"]).xp, 0);
});
