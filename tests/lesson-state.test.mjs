import assert from "node:assert/strict";
import test from "node:test";
import {
  getLessonQuestions,
  checkDemoAnswer,
} from "../src/lib/learning/lesson.ts";
import {
  createDemoState,
  recordDemoAnswer,
  advanceDemo,
  restartDemo,
  parseLessonState,
} from "../src/lib/learning/lesson-state.ts";

const questions = getLessonQuestions();
const answers = ["self-call", ["base-case", "convergence"], false, "стеке"];
function finish(mistake = false) {
  let state = createDemoState(questions);
  for (let i = 0; i < questions.length; i++) {
    const answer = mistake && i === 0 ? "file" : answers[i];
    state = recordDemoAnswer(
      state,
      answer,
      String(answer),
      checkDemoAnswer(questions[i].id, answer),
    );
    state = advanceDemo(state);
  }
  return state;
}
function persisted(state) {
  return {
    ...state,
    persisted: true,
    attemptId: "10000000-0000-4000-8000-000000000001",
    versionId: "20000000-0000-4000-8000-000000000001",
  };
}

test("demo progression requires an answer and retains the first submitted answer", () => {
  const initial = createDemoState(questions);
  assert.equal(advanceDemo(initial), initial);
  const saved = recordDemoAnswer(
    initial,
    "file",
    "Файл",
    checkDemoAnswer(questions[0].id, "file"),
  );
  assert.equal(
    recordDemoAnswer(
      saved,
      "self-call",
      "Рекурсия",
      checkDemoAnswer(questions[0].id, "self-call"),
    ),
    saved,
  );
  assert.equal(advanceDemo(saved).index, 1);
});

test("demo review includes mistakes only and full retry restores all questions", () => {
  const done = finish(true);
  assert.equal(done.finished, true);
  assert.equal(done.xpAwarded, 30);
  const review = restartDemo(done, true, questions);
  assert.deepEqual(
    review.questions.map((q) => q.id),
    [questions[0].id],
  );
  const checked = recordDemoAnswer(
    review,
    "self-call",
    "Рекурсия",
    checkDemoAnswer(questions[0].id, "self-call"),
  );
  const reviewDone = advanceDemo(checked);
  assert.equal(reviewDone.xpAwarded, 0);
  const retry = restartDemo(reviewDone, false, questions);
  assert.equal(retry.questions.length, 4);
  assert.equal(retry.index, 0);
  assert.equal(retry.entries.length, 0);
});

test("a saved checked answer and completed result round-trip through JSON", () => {
  let state = createDemoState(questions);
  state = recordDemoAnswer(
    state,
    "self-call",
    "Рекурсия",
    checkDemoAnswer(questions[0].id, "self-call"),
  );
  const restored = parseLessonState(
    JSON.parse(JSON.stringify(persisted(state))),
  );
  assert.equal(restored.index, 0);
  assert.equal(restored.entries[0].answer, "self-call");
  assert.equal(restored.entries[0].feedback.status, "correct");
  const result = parseLessonState(
    JSON.parse(JSON.stringify(persisted(finish()))),
  );
  assert.equal(result.finished, true);
  assert.equal(result.xpAwarded, 40);
});

test("invalid snapshots, out-of-order answers and leaked solutions are rejected", () => {
  const initial = persisted(createDemoState(questions));
  const saved = persisted(
    recordDemoAnswer(
      initial,
      "file",
      "Файл",
      checkDemoAnswer(questions[0].id, "file"),
    ),
  );
  for (const value of [
    null,
    {},
    { ...initial, index: -1 },
    { ...initial, index: 9 },
    { ...initial, questions: [] },
    { ...initial, finished: true },
    {
      ...initial,
      questions: [
        { ...questions[0], correctAnswer: "self-call" },
        ...questions.slice(1),
      ],
    },
    {
      ...saved,
      entries: [{ ...saved.entries[0], questionId: questions[1].id }],
    },
    { ...initial, index: 2 },
    { ...initial, questions: [questions[0], questions[0]] },
  ]) {
    assert.throws(() => parseLessonState(value));
  }
});
