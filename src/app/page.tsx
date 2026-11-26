import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { CourseLibrary } from "@/components/course-library";
import { getCourses, getMyProgress } from "@/lib/catalog";
import { getAppMode } from "@/lib/supabase/config";
import { getPersonalPilot } from "@/lib/personal-courses/pilot";

export default async function HomePage() {
  const [courses, progress, personalPilot] = await Promise.all([
    getCourses(),
    getMyProgress(),
    getPersonalPilot(),
  ]);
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
  const totalXp = progress.reduce((sum, item) => sum + item.xp_awarded, 0);
  const course =
    courses.find((item) =>
      item.topics.some(
        (topic) =>
          topic.hasLesson && !item.completedTopicIds?.includes(topic.id),
      ),
    ) ?? courses.find((item) => item.topics.some((topic) => topic.hasLesson));
  const topic =
    course?.topics.find(
      (item) => item.hasLesson && !course.completedTopicIds?.includes(item.id),
    ) ?? course?.topics.find((item) => item.hasLesson);

  return (
    <AppShell>
      <div className="page-heading">
        <p className="eyebrow">Подготовка к сессии</p>
        <h1>От конспекта к решённой теме</h1>
        <p className="lead">
          Выбери предмет, повтори материал и проверь себя в коротком уроке
        </p>
        {personalPilot && <Link className="button button-outline" href="/personal-courses">Личные курсы</Link>}
      </div>
      {totalTopics > 0 && (
        <div className={`overview-grid ${topic ? "" : "stats-only"}`}>
          {topic && course && (
            <section
              className="continue-card"
              aria-labelledby="continue-heading"
            >
              <div className="continue-copy">
                <span className="dark-label">Следующая тема</span>
                <p className="continue-subject">
                  {course.title} · тема {course.topics.indexOf(topic) + 1} из{" "}
                  {course.topics.length}
                </p>
                <h2 id="continue-heading">{topic.title}</h2>
                <p>{topic.description}</p>
                <Link
                  className="button button-lime"
                  prefetch={false}
                  href={`/courses/${course.id}/lessons/${topic.id}`}
                >
                  Продолжить урок
                </Link>
              </div>
            </section>
          )}
          <section
            className="overview-stats"
            aria-labelledby="progress-heading"
          >
            <span className="eyebrow" id="progress-heading">
              Твой прогресс
            </span>
            <div className="stat-line">
              <strong>
                {completedTopics}
                <span> / {totalTopics}</span>
              </strong>
              <p>Тем завершено</p>
            </div>
            <div className="stat-divider" />
            <div className="stat-line">
              <strong>
                {completedCourses}
                <span> / {courses.length}</span>
              </strong>
              <p>Предметов завершено</p>
            </div>
            {!demo && (
              <>
                <div className="stat-divider" />
                <div className="stat-line">
                  <strong>
                    {totalXp}
                    <span> XP</span>
                  </strong>
                  <p>Всего опыта</p>
                </div>
              </>
            )}
            <span className="stats-caption">
              {demo
                ? "Демонстрационные результаты"
                : "Прогресс сохранён в аккаунте"}
            </span>
          </section>
        </div>
      )}
      <CourseLibrary courses={courses} />
    </AppShell>
  );
}
