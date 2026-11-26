"use client";

import { useActionState, useState } from "react";
import { confirmPersonalTopics } from "./actions";

export function TopicReviewForm({ courseId, initialTopics, flaggedPages }: {
  courseId: string; initialTopics: string; flaggedPages: number[];
}) {
  const [topics, setTopics] = useState(initialTopics);
  const [state, action, pending] = useActionState(confirmPersonalTopics, { error: "" });

  return (
    <form className="auth-form" action={action}>
      <input type="hidden" name="courseId" value={courseId} />
      <label>
        Темы и страницы PDF
        <textarea name="topics" rows={6} maxLength={54_000} value={topics} onChange={event => setTopics(event.target.value)} required />
      </label>
      <p>Одна тема на строку, например «1-3 Комплексные числа». Укажите все страницы по порядку.</p>
      {flaggedPages.length > 0 && (
        <>
          <p>Проверьте текст на страницах {flaggedPages.join(", ")}. Для сканов понадобится расшифровка.</p>
          <label className="topic-acknowledgement">
            <input type="checkbox" name="acknowledge" required /> Я сверил границы тем с оригиналом
          </label>
        </>
      )}
      {state.error && <p role="alert">{state.error}</p>}
      <button className="button button-lime" type="submit" disabled={pending}>Подтвердить темы</button>
    </form>
  );
}
