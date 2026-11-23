import Link from "next/link";

export default function NotFound() {
  return (
    <main className="not-found">
      <p className="eyebrow">404</p>
      <h1>Здесь пока пусто</h1>
      <p className="lead">Такой страницы нет. Вернёмся к твоим предметам?</p>
      <Link className="button button-lime" href="/">
        Мои предметы
      </Link>
    </main>
  );
}
