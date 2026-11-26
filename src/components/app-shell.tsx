import Link from "next/link";
import type { ReactNode } from "react";
import { getCourses, getIsAdmin } from "@/lib/catalog";
import { getAppMode } from "@/lib/supabase/config";
import { signOut } from "@/app/login/actions";
import { getPersonalPilot, getPersonalNotes } from "@/lib/personal-courses/pilot";

export async function AppShell({
  children,
  courseId,
  personal = false,
  selectedTag,
}: {
  children: ReactNode;
  courseId?: string;
  personal?: boolean;
  selectedTag?: string;
}) {
  const [courses, admin, personalPilot] = await Promise.all([getCourses(), getIsAdmin(), getPersonalPilot()]);
  const demo = getAppMode() === "demo";
  const home = !courseId && !personal;
  const tags = [...new Set((await getPersonalNotes()).map(note => note.tag))]
    .sort((a, b) => a.localeCompare(b, "ru"));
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
            className={`nav-home ${home ? "selected" : ""}`}
            href="/"
            aria-current={home ? "page" : undefined}
          >
            Мои предметы
          </Link>
          <p className="nav-label">Библиотека</p>
          {courses.map((course) => (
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
          {tags.map(tag => (
            <Link className={`nav-course nav-personal ${personal && tag === selectedTag ? "selected" : ""}`}
              key={tag} href={`/library?tag=${encodeURIComponent(tag)}`}
              aria-current={personal && tag === selectedTag ? "page" : undefined}>
              <span className="nav-symbol" aria-hidden="true">§</span>
              {tag}
            </Link>
          ))}
          {personalPilot && <Link className={`nav-course nav-personal ${personal && selectedTag === undefined ? "selected" : ""}`}
            href="/library" aria-current={personal && selectedTag === undefined ? "page" : undefined}>
            <span className="nav-symbol" aria-hidden="true">+</span>
            {tags.length ? "Все конспекты" : "Добавить конспект"}
          </Link>}
        </nav>
        <div className="sidebar-note">
          <span className="demo-label">
            {demo ? "Демоверсия" : "Общий каталог"}
          </span>
          <p>
            {demo
              ? "Знакомимся с будущим приложением. Предметы и прогресс — примеры."
              : "Предметы и конспекты подготовлены владельцем StudyQuest."}
          </p>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span>Твоё пространство для учёбы</span>
          <div className="account-actions">
            {admin && <span className="demo-label">Администратор</span>}
            {demo ? (
              <Link href="/login">Вход</Link>
            ) : (
              <form action={signOut}>
                <button type="submit">Выйти</button>
              </form>
            )}
          </div>
        </header>
        <main id="main" className="main-content">
          {children}
        </main>
      </div>
    </div>
  );
}
