"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { checkAnswer } from "@/app/courses/programming/lessons/recursion/actions";
import type { LessonFeedback, LessonQuestion } from "@/lib/learning/lesson";
import { Progress } from "@/components/progress";
import { summarizeLesson } from "@/lib/learning/lesson-summary";

type CheckedFeedback = Exclude<LessonFeedback, { status: "invalid" }>;
type Entry = {
  question: LessonQuestion;
  answerText: string;
  feedback: CheckedFeedback;
};
type Answer = string | string[] | boolean | undefined;

const instructions = {
  single_choice: "Выбери один ответ",
  multiple_choice: "Выбери все правильные ответы",
  true_false: "Определи, верно ли утверждение",
  fill_blank: "Заполни пропуск",
};

export function Lesson({ questions }: { questions: LessonQuestion[] }) {
  const [round, setRound] = useState(questions);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<Answer>();
  const [feedback, setFeedback] = useState<CheckedFeedback | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [finished, setFinished] = useState(false);
  const [isReview, setIsReview] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitted = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const question = round[index];
  const summary = summarizeLesson(
    entries.map((entry) => entry.feedback.status),
    isReview,
  );
  const mistakes = entries.filter(
    (entry) => entry.feedback.status === "incorrect",
  );

  useEffect(() => {
    heading.current?.focus();
  }, [index, finished, isReview]);

  function answerLabel() {
    if (question.type === "fill_blank") return String(answer);
    if (question.type === "true_false") return answer ? "Правда" : "Ложь";
    const ids = Array.isArray(answer) ? answer : [answer];
    return question.options
      .filter((option) => ids.includes(option.id))
      .map((option) => option.text)
      .join("; ");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitted.current || feedback) return;
    submitted.current = true;
    setPending(true);
    setError("");
    try {
      const result = await checkAnswer(question.id, answer);
      if (result.status === "invalid") {
        setError(result.message);
        submitted.current = false;
        return;
      }
      setFeedback(result);
      setEntries((previous) => [
        ...previous,
        { question, answerText: answerLabel(), feedback: result },
      ]);
    } catch {
      setError(
        "Не удалось проверить ответ. Проверь соединение и попробуй ещё раз.",
      );
      submitted.current = false;
    } finally {
      setPending(false);
    }
  }

  function next() {
    if (!feedback) return;
    if (index === round.length - 1) {
      setFinished(true);
      return;
    }
    setIndex(index + 1);
    setAnswer(undefined);
    setFeedback(null);
    submitted.current = false;
  }

  function restart(review: boolean) {
    setRound(review ? mistakes.map((entry) => entry.question) : questions);
    setIsReview(review);
    setIndex(0);
    setAnswer(undefined);
    setFeedback(null);
    setEntries([]);
    setError("");
    setFinished(false);
    submitted.current = false;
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
        <Link className="back-link" href="/courses/programming#recursion">
          Вернуться к курсу
        </Link>
        <span className="demo-label">Демонстрационный урок</span>
      </header>
      {finished ? (
        <section className="lesson-result">
          <span className="result-check" aria-hidden="true">
            ✓
          </span>
          <p className="eyebrow">РЕКУРСИЯ</p>
          <h1 ref={heading} tabIndex={-1}>
            {isReview ? "Повторение завершено" : "Урок завершён"}
          </h1>
          <p className="lead">
            {mistakes.length === 0
              ? "Все ответы верны. Отличная работа!"
              : "Ошибки помогают понять, к чему стоит вернуться."}
          </p>
          <dl className="result-stats">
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
            <div>
              <dt>XP за попытку</dt>
              <dd>+{summary.xp}</dd>
            </div>
          </dl>
          <p className="lesson-note">
            10 XP за правильный ответ в полном уроке. Повторение ошибок — 0 XP.
            Результат этой попытки доступен до обновления страницы.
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
                </article>
              ))}
            </section>
          )}
          <div className="lesson-actions">
            {mistakes.length > 0 && (
              <button
                className="button button-lime"
                onClick={() => restart(true)}
              >
                Повторить ошибки
              </button>
            )}
            <button
              className="button button-secondary"
              onClick={() => restart(false)}
            >
              Пройти заново
            </button>
            <Link
              className="button button-secondary"
              href="/courses/programming#structures"
            >
              К карте тем
            </Link>
          </div>
        </section>
      ) : (
        <>
          <div className="lesson-progress">
            <div>
              <span>{isReview ? "Повторение ошибок" : "Рекурсия"}</span>
              <span>
                Вопрос {index + 1} из {round.length}
              </span>
            </div>
            <Progress
              value={Math.round((entries.length / round.length) * 100)}
              label="Прогресс урока"
            />
          </div>
          <section className="question-card" aria-labelledby="question-title">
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
                      onChange={(event) => setAnswer(event.target.value)}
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
                              setAnswer(
                                selected
                                  ? previous.filter((id) => id !== option.id)
                                  : [...previous, option.id],
                              );
                            } else
                              setAnswer(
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
              {error && (
                <p className="lesson-error" role="alert">
                  {error}
                </p>
              )}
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
                  {feedback.status === "correct" ? "Верно!" : "Пока не совсем"}
                </h2>
                {feedback.status === "incorrect" && (
                  <p>
                    <strong>
                      Правильный ответ — {feedback.correctAnswerText}
                    </strong>
                  </p>
                )}
                <p>{feedback.explanation}</p>
                <details className="source-quote">
                  <summary>
                    Учебный фрагмент · страница {feedback.source.pageStart}
                  </summary>
                  <blockquote>{feedback.source.quote}</blockquote>
                  <p className="lesson-note">
                    Вручную подготовленный пример конспекта.
                  </p>
                </details>
                <button className="button button-lime" onClick={next}>
                  {index === round.length - 1
                    ? "Посмотреть результат"
                    : "Следующий вопрос"}
                </button>
              </div>
            )}
          </section>
          <p className="lesson-note">
            Текущая попытка сбросится при обновлении страницы или выходе из
            урока.
          </p>
        </>
      )}
    </main>
  );
}
