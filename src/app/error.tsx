"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="not-found">
      <h1>Не удалось открыть страницу</h1>
      <p className="lead">
        Проверь подключение и настройку проекта. Можно попробовать ещё раз.
      </p>
      <button className="button button-lime" onClick={reset}>
        Повторить
      </button>
    </main>
  );
}
