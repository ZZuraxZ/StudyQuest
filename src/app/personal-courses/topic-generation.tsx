"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { parseQuestion, type Question } from "@/lib/learning/questions";

const errors = new Map([
  ["generation_unavailable", "Генерация для этого курса недоступна."],
  ["generation_conflict", "Для курса уже запущена генерация. Дождитесь её завершения."],
  ["local_pdf_not_processed", "Файлы обработки PDF недоступны. Проверьте статус обработки."],
  ["pilot_quota_exhausted", "Лимит вызовов BasisWeb исчерпан."],
  ["topic_too_large", "Для одного набора тема может занимать до 20 страниц."],
  ["source_too_large", "Текст темы превышает лимит генерации."],
  ["original_unavailable", "Не удалось скачать оригинал PDF из хранилища."],
  ["original_hash_mismatch", "PDF изменился после подтверждения тем."],
  ["pdf_read_failed", "Сервер не смог прочитать PDF."],
  ["pdf_render_failed", "Сервер не смог подготовить страницу для распознавания."],
  ["budget_unavailable", "Сервер не смог проверить лимит генерации."],
  ["invalid_ocr_text", "BasisWeb не удалось распознать текст страницы."],
  ["provider_http_401", "BasisWeb не принял серверный ключ."],
  ["provider_http_403", "BasisWeb отклонил доступ по серверному ключу."],
  ["provider_http_429", "BasisWeb временно ограничил число запросов."],
]);

function answer(question: Question) {
  if (question.type === "true_false") return question.correctAnswer ? "Правда" : "Ложь";
  if (question.type === "fill_blank") return question.correctAnswer.join(" / ");
  const ids = Array.isArray(question.correctAnswer) ? question.correctAnswer : [question.correctAnswer];
  return question.options.filter(option => ids.includes(option.id)).map(option => option.text).join(", ");
}

function readQuestions(value: unknown) {
  if (!Array.isArray(value) || value.length !== 10) throw new Error("invalid_draft");
  return value.map(parseQuestion);
}

export function TopicGeneration({ courseId, topic, completed }: { courseId: string; topic: number; completed: boolean }) {
  const endpoint = `/api/personal-courses/${courseId}/generate`;
  const [questions, setQuestions] = useState<Question[]>([]);
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${endpoint}?topic=${topic}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("draft_unavailable");
        const result = await response.json();
        if (!controller.signal.aborted && result.draft) setQuestions(readQuestions(result.draft.questions));
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Не удалось открыть сохранённый черновик.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [endpoint, topic]);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consent || busy || loading) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, generation: Date.now(), allowProvider: true }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(errors.get(result.error) ?? "Не удалось получить проверенный набор. Попробуйте снова.");
        return;
      }
      setQuestions(readQuestions(result.questions));
    } catch {
      setError("Не удалось получить ответ сервера. Проверьте подключение.");
    } finally {
      setConsent(false);
      setBusy(false);
    }
  }

  return (
    <div className="personal-generation">
      <form className="auth-form" onSubmit={generate}>
        <label className="topic-acknowledgement">
          <input type="checkbox" checked={consent} disabled={busy || loading}
            onChange={event => setConsent(event.target.checked)} />
          Разрешаю отправить страницы и текст темы в BasisWeb. Генерация расходует токены.
        </label>
        <button className="button button-lime" type="submit" disabled={!consent || busy || loading}>
          {busy ? "Готовим задания…" : questions.length ? "Сгенерировать новый набор" : "Сгенерировать задания"}
        </button>
        {loading && <p role="status">Ищем сохранённый набор…</p>}
        {busy && <p role="status">Распознаём страницы без текста и проверяем задания. Это может занять несколько минут.</p>}
        {error && <p role="alert">{error}</p>}
      </form>
      {questions.length > 0 && (
        <section className="generation-preview" aria-label="Черновик заданий">
          <header className="generation-preview-heading">
            <div>
              <h4>Практика по теме</h4>
              <span>{questions.length} заданий по конспекту{completed ? " · Тема пройдена" : ""}</span>
            </div>
            <Link className="button button-lime" href={`/personal-courses/${courseId}/practice/${topic}`} prefetch={false}>
              Начать практику
            </Link>
          </header>
          <details className="generation-draft" key={topic}>
          <summary>Черновик для сверки ответов и формул</summary>
          <ol className="generation-question-list">
            {questions.map((question, index) => (
              <li key={question.id}>
                <details>
                  <summary><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>{question.prompt}</summary>
                  <div className="generation-question-body">
                    {"options" in question && <ul>{question.options.map(option => <li key={option.id}>{option.text}</li>)}</ul>}
                    <p><strong>Ответ</strong> {answer(question)}</p>
                    <p>{question.explanation}</p>
                    <figure className="generation-source">
                      <figcaption>PDF · {question.source.pageStart === question.source.pageEnd ? "страница" : "страницы"} {question.source.pageStart}{question.source.pageEnd !== question.source.pageStart && `–${question.source.pageEnd}`}</figcaption>
                      <blockquote>{question.source.quote}</blockquote>
                    </figure>
                  </div>
                </details>
              </li>
            ))}
          </ol>
          </details>
        </section>
      )}
    </div>
  );
}
