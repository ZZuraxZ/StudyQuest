import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { CourseLibrary } from "@/components/course-library";
import { getCourses } from "@/lib/catalog";
import { getAppMode } from "@/lib/supabase/config";

export default async function HomePage() {
  const courses = await getCourses();
  const demo = getAppMode() === "demo";
  const completedTopics = courses.reduce(
    (sum, course) => sum + course.completedTopics,
    0,
  );
  const totalTopics = courses.reduce(
    (sum, course) => sum + course.topics.length,
    0,
  );
  const completedCourses = courses.filter(
    (course) =>
      course.topics.length > 0 &&
      course.completedTopics === course.topics.length,
  ).length;

  return (
    <AppShell>
      <div className="page-heading">
        <p className="eyebrow">ГОТОВИМСЯ К СЕССИИ</p>
        <h1>Учёба в твоём темпе</h1>
        <p className="lead">
          Одна тема за другой — и сложное становится понятным.
        </p>
      </div>
      {demo && (
        <div className="overview-grid">
          <section className="continue-card" aria-labelledby="continue-heading">
            <div className="continue-copy">
              <span className="dark-label">ПРОДОЛЖИТЬ ПОДГОТОВКУ</span>
              <p className="continue-subject">Программирование · тема 3 из 5</p>
              <h2 id="continue-heading">Рекурсия</h2>
              <p>
                Разберём, как функция вызывает сама себя и когда ей пора
                остановиться.
              </p>
              <Link
                className="button button-lime"
                href="/courses/programming/lessons/recursion"
              >
                Продолжить урок
              </Link>
            </div>
            <div className="recursion-art" aria-hidden="true">
              <div>
                <div>
                  <div>
                    <span>f(x)</span>
                  </div>
                </div>
              </div>
            </div>
          </section>
          <section
            className="overview-stats"
            aria-labelledby="progress-heading"
          >
            <span className="eyebrow" id="progress-heading">
              ТВОЙ ПРОГРЕСС
            </span>
            <div className="stat-line">
              <strong>
                {completedTopics}
                <span> / {totalTopics}</span>
              </strong>
              <p>тем завершено</p>
            </div>
            <div className="stat-divider" />
            <div className="stat-line">
              <strong>
                {completedCourses}
                <span> / {courses.length}</span>
              </strong>
              <p>предмет пройден целиком</p>
            </div>
            <span className="stats-caption">Демонстрационные результаты</span>
          </section>
        </div>
      )}
      <CourseLibrary courses={courses} />
    </AppShell>
  );
}
