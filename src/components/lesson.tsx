"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  checkDemo,
  saveAnswer,
  advanceAttempt,
  restartAttempt,
} from "@/app/lesson-actions";
import { checkLessonAnswer, type LessonFeedback } from "@/lib/learning/lesson";
import type { Question } from "@/lib/learning/questions";
import { Progress } from "@/components/progress";
import { completePersonalTopic } from "@/app/personal-courses/actions";
import { summarizeLesson } from "@/lib/learning/lesson-summary";
import {
  advanceDemo,
  isAnswer,
  recordDemoAnswer,
  restartDemo,
  type Answer,
  type LessonState,
} from "@/lib/learning/lesson-state";

const instructions = {
  single_choice: "Выбери один ответ",
  multiple_choice: "Выбери все правильные ответы",
  true_false: "Определи, верно ли утверждение",
  fill_blank: "Заполни пропуск",
};

export function Lesson({
  initialState,
  title,
  practice,
}: {
  initialState: LessonState;
  title: string;
  practice?: {
    questions: Question[];
    backHref: string;
    pdfHref: string;
    completion?: { courseId: string; topic: number; generation: number };
  };
}) {
  const [state, setState] = useState(initialState);
  const [draft, setDraft] = useState<Answer>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const { questions: round, index, finished, isReview } = state;
  const question = round[index];
  const checked = state.entries.find(
    (entry) => entry.questionId === question.id,
  );
  const feedback = checked?.feedback ?? null;
  const answer = checked?.answer ?? draft;
  const entries = state.entries.map((entry) => ({
    ...entry,
    question: round.find((q) => q.id === entry.questionId)!,
  }));
  const summary = summarizeLesson(
    entries.map((entry) => entry.feedback.status),
    isReview,
  );
  const mistakes = entries.filter(
    (entry) => entry.feedback.status === "incorrect",
  );
  const backUrl = practice?.backHref ?? `/courses/${state.courseId}#${state.topicId}`;

  useEffect(() => {
    heading.current?.focus();
  }, [index, finished, isReview, state.attemptId]);

  function answerLabel() {
    if (question.type === "fill_blank") return String(answer);
    if (question.type === "true_false") return answer ? "Правда" : "Ложь";
    const ids = Array.isArray(answer) ? answer : [answer];
    return question.options
      .filter((option) => ids.includes(option.id))
      .map((option) => option.text)
      .join("; ");
  }

  async function run(
    operation: () => Promise<
      LessonState | Extract<LessonFeedback, { status: "invalid" }>
    >,
  ) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const result = await operation();
      if ("status" in result) setError(result.message);
      else {
        setState(result);
        setDraft(undefined);
      }
    } catch {
      setError(practice ? "Не удалось выполнить действие. Попробуй ещё раз."
        : "Не удалось выполнить действие. Попробуй ещё раз или обнови страницу, чтобы восстановить урок.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (feedback || finished) return;
    void run(async () => {
      if (state.attemptId)
        return saveAnswer(state.attemptId, question.id, answer);
      const definition = practice?.questions.find(item => item.id === question.id);
      if (practice && !definition) throw new Error("Unknown practice question");
      const result = definition ? checkLessonAnswer(definition, answer) : await checkDemo(question.id, answer);
      if (result.status === "invalid") return result;
      if (!isAnswer(answer)) throw new Error("Invalid answer");
      return recordDemoAnswer(state, answer, answerLabel(), result);
    });
  }

  function next() {
    if (!feedback) return;
    void run(async () => {
      if (state.attemptId) return advanceAttempt(state.attemptId, question.id);
      const nextState = advanceDemo(state);
      const completion = practice?.completion;
      if (completion && nextState.finished && !state.isReview) {
        const xpAwarded = await completePersonalTopic(completion.courseId, completion.topic,
          completion.generation, state.entries.map(entry => entry.answer));
        return { ...nextState, xpAwarded };
      }
      return nextState;
    });
  }

  function restart(review: boolean) {
    void run(async () =>
      state.attemptId
        ? restartAttempt(state.attemptId, review)
        : restartDemo(state, review, initialState.questions),
    );
  }

  const options =
    question.type === "true_false"
      ? [
          { id: "true", text: "Правда" },
          { id: "false", text: "Ложь" },
        ]
      : question.type === "fill_blank"
        ? []
        : question.options;

  return (
    <main className="lesson-shell">
      <header className="lesson-header">
        <Link className="back-link" href={backUrl}>
          Вернуться к курсу
        </Link>
        <span className="demo-label">
          {practice ? "Практика по конспекту" : state.persisted ? "Урок" : "Демонстрационный урок"}
        </span>
      </header>
      {error && (
        <p className="lesson-error" role="alert">
          {error}
        </p>
      )}
      {finished ? (
        <section className="lesson-result lesson-step-enter">
          <span className="result-check" aria-hidden="true">
            ✓
          </span>
          <p className="eyebrow">{title}</p>
          <h1 ref={heading} tabIndex={-1}>
            {isReview ? "Повторение завершено" : "Урок завершён"}
          </h1>
          <p className="lead">
            {mistakes.length === 0
              ? practice ? "Все ответы верны." : "Все ответы верны. Отличная работа!"
              : "Ошибки помогают понять, к чему стоит вернуться."}
          </p>
          <dl className={practice && !practice.completion ? "result-stats practice-result-stats" : "result-stats"}>
            <div>
              <dt>Верных ответов</dt>
              <dd>
                {summary.correct} из {summary.total}
              </dd>
            </div>
            <div>
              <dt>Успешность</dt>
              <dd>{summary.percent}%</dd>
            </div>
            {(!practice || practice.completion) && <div>
              <dt>XP за попытку</dt>
              <dd>+{state.xpAwarded}</dd>
            </div>}
          </dl>
          <p className="lesson-note">
            {practice?.completion ? "Прогресс сохранён. XP начисляется за первое полное прохождение темы."
              : practice ? "Результат доступен до обновления страницы или выхода из практики." : state.persisted
              ? "XP начислен за первое полное завершение темы. Повторные прохождения и повтор ошибок — 0 XP. Результат сохранён."
              : "10 XP за правильный ответ в полном уроке. Повторение ошибок — 0 XP. Демонстрационная попытка доступна до обновления страницы."}
          </p>
          {mistakes.length > 0 && (
            <section className="mistake-list" aria-labelledby="mistakes-title">
              <h2 id="mistakes-title">Разберём ошибки</h2>
              {mistakes.map((entry) => (
                <article key={entry.question.id}>
                  <h3>{entry.question.prompt}</h3>
                  <p>Твой ответ — {entry.answerText}</p>
                  <p className="success-note">
                    Правильный ответ — {entry.feedback.correctAnswerText}
                  </p>
                  <p>{entry.feedback.explanation}</p>
                  {state.persisted && state.attemptId && (
                    <a className="button button-outline" target="_blank" rel="noopener noreferrer" href={`/api/attempts/${state.attemptId}/sources/${encodeURIComponent(entry.question.id)}`}>Открыть в конспекте ↗</a>
                  )}
                  {practice && (
                    <a className="button button-outline" target="_blank" rel="noopener noreferrer" href={`${practice.pdfHref}?page=${entry.feedback.source.pageStart}`}>Открыть в конспекте · стр. {entry.feedback.source.pageStart} ↗</a>
                  )}
                </article>
              ))}
            </section>
          )}
          <div className="lesson-actions">
            {mistakes.length > 0 && (
              <button
                className="button button-lime"
                disabled={pending}
                onClick={() => restart(true)}
              >
                Повторить ошибки
              </button>
            )}
            <button
              className="button button-secondary"
              disabled={pending}
              onClick={() => restart(false)}
            >
              Пройти заново
            </button>
            <Link className="button button-secondary" href={backUrl}>
              {practice ? "К личному курсу" : "К карте тем"}
            </Link>
          </div>
        </section>
      ) : (
        <>
          <div className="lesson-progress">
            <div>
              <span>{isReview ? "Повторение ошибок" : title}</span>
              <span>
                Вопрос {index + 1} из {round.length}
              </span>
            </div>
            <Progress
              value={Math.round((entries.length / round.length) * 100)}
              label="Прогресс урока"
            />
          </div>
          <section key={question.id} className="question-card lesson-step-enter" aria-labelledby="question-title">
            <p className="eyebrow">{instructions[question.type]}</p>
            <h1 id="question-title" ref={heading} tabIndex={-1}>
              {question.prompt}
            </h1>
            <form onSubmit={submit}>
              <fieldset
                disabled={pending || feedback !== null}
                className="answer-fields"
              >
                <legend className="sr-only">Твой ответ</legend>
                {question.type === "fill_blank" ? (
                  <label className="blank-label">
                    Ответ
                    <input
                      autoComplete="off"
                      maxLength={500}
                      value={typeof answer === "string" ? answer : ""}
                      onChange={(event) => setDraft(event.target.value)}
                      placeholder="Введи пропущенные слова"
                    />
                  </label>
                ) : (
                  options.map((option) => {
                    const selected =
                      question.type === "multiple_choice"
                        ? Array.isArray(answer) && answer.includes(option.id)
                        : question.type === "true_false"
                          ? answer === (option.id === "true")
                          : answer === option.id;
                    const correctOption = feedback?.correctOptionIds.includes(
                      option.id,
                    );
                    return (
                      <label
                        key={option.id}
                        className={`answer-option ${selected ? "chosen" : ""} ${correctOption ? "answer-correct" : ""} ${feedback && selected && !correctOption ? "answer-wrong" : ""}`}
                      >
                        <input
                          type={
                            question.type === "multiple_choice"
                              ? "checkbox"
                              : "radio"
                          }
                          name="answer"
                          value={option.id}
                          checked={selected}
                          onChange={() => {
                            if (question.type === "multiple_choice") {
                              const previous = Array.isArray(answer)
                                ? answer
                                : [];
                              setDraft(
                                selected
                                  ? previous.filter((id) => id !== option.id)
                                  : [...previous, option.id],
                              );
                            } else
                              setDraft(
                                question.type === "true_false"
                                  ? option.id === "true"
                                  : option.id,
                              );
                          }}
                        />
                        <span>{option.text}</span>
                        {feedback && (correctOption || selected) && (
                          <span className="answer-marker">
                            {correctOption
                              ? "✓ Верно"
                              : selected
                                ? "✕ Твой ответ"
                                : ""}
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </fieldset>
              {!feedback && (
                <button
                  className="button button-lime check-button"
                  type="submit"
                  disabled={pending}
                >
                  {pending ? "Проверяем…" : "Проверить"}
                </button>
              )}
            </form>
            {feedback && (
              <div
                className={`answer-feedback ${feedback.status}`}
                role="status"
              >
                <h2>
                  {feedback.status === "correct" ? "Верно" : "Пока не совсем"}
                </h2>
                {feedback.status === "incorrect" && (
                  <p>
                    <strong>
                      Правильный ответ — {feedback.correctAnswerText}
                    </strong>
                  </p>
                )}
                <p>{feedback.explanation}</p>
                {state.persisted && state.attemptId && (
                  <a className="button button-outline" target="_blank" rel="noopener noreferrer" href={`/api/attempts/${state.attemptId}/sources/${encodeURIComponent(question.id)}`}>Открыть в конспекте · стр. {feedback.source.pageStart} ↗</a>
                )}
                {practice && (
                  <a className="button button-outline" target="_blank" rel="noopener noreferrer" href={`${practice.pdfHref}?page=${feedback.source.pageStart}`}>Открыть в конспекте · стр. {feedback.source.pageStart} ↗</a>
                )}
                <details className="source-quote">
                  <summary>
                    Учебный фрагмент · страницы {feedback.source.pageStart}
                    {feedback.source.pageEnd !== feedback.source.pageStart
                      ? `–${feedback.source.pageEnd}`
                      : ""}
                  </summary>
                  <blockquote>{feedback.source.quote}</blockquote>
                  <p className="lesson-note">
                    {practice ? "Расшифровка личного конспекта." : state.persisted
                      ? "Фрагмент исходного конспекта."
                      : "Вручную подготовленный пример конспекта."}
                  </p>
                </details>
                <button
                  className="button button-lime"
                  disabled={pending}
                  onClick={next}
                >
                  {index === round.length - 1
                    ? "Посмотреть результат"
                    : "Следующий вопрос"}
                </button>
              </div>
            )}
          </section>
          <p className="lesson-note">
            {practice?.completion ? "XP и лучший результат сохраняются после завершения темы."
              : practice ? "Попытка доступна до обновления страницы или выхода из практики." : state.persisted
              ? "После проверки ответа урок сохраняется автоматически. Можно вернуться к нему позже."
              : "Демонстрационная попытка сбросится при обновлении страницы или выходе из урока."}
          </p>
        </>
      )}
    </main>
  );
}
