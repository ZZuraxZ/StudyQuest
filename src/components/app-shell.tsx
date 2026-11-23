import Link from "next/link";
import type { ReactNode } from "react";
import { demoCourses } from "@/lib/demo-courses";

export function AppShell({
  children,
  courseId,
}: {
  children: ReactNode;
  courseId?: string;
}) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        К содержимому
      </a>
      <aside className="sidebar">
        <Link className="brand" href="/" aria-label="StudyQuest — главная">
          <span className="brand-mark" aria-hidden="true">
            q
          </span>
          studyquest.
        </Link>
        <nav aria-label="Основная навигация">
          <Link
            className={`nav-home ${courseId ? "" : "selected"}`}
            href="/"
            aria-current={courseId ? undefined : "page"}
          >
            Мои предметы
          </Link>
          <p className="nav-label">БИБЛИОТЕКА</p>
          {demoCourses.map((course) => (
            <Link
              className={`nav-course ${courseId === course.id ? "selected" : ""}`}
              href={`/courses/${course.id}`}
              key={course.id}
              aria-current={courseId === course.id ? "page" : undefined}
            >
              <span className="nav-symbol" aria-hidden="true">
                {course.symbol}
              </span>
              {course.title}
            </Link>
          ))}
        </nav>
        <div className="sidebar-note">
          <span className="demo-label">Демоверсия</span>
          <p>
            Знакомимся с будущим приложением. Предметы и прогресс — примеры.
          </p>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span>Твоё пространство для учёбы</span>
          <span className="demo-label">Демоверсия</span>
        </header>
        <main id="main" className="main-content">
          {children}
        </main>
      </div>
    </div>
  );
}
