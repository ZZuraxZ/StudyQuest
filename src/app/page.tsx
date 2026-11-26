import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { CourseLibrary } from "@/components/course-library";
import { Progress } from "@/components/progress";
import { getPersonalTagProgress } from "@/lib/personal-courses/pilot";
import { getCourses, getMyProgress } from "@/lib/catalog";
import { getAppMode } from "@/lib/supabase/config";

export default async function HomePage() {
  const [courses, progress, tags] = await Promise.all([
    getCourses(),
    getMyProgress(),
    getPersonalTagProgress(),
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
      {tags && (
        <section className="library" aria-labelledby="tag-progress-heading">
          <div className="section-heading">
            <h2 id="tag-progress-heading">Прогресс по тегам</h2>
          </div>
          {tags.length === 0 ? (
            <Link className="button button-outline" href="/library">Добавить конспект с тегом</Link>
          ) : (
            <div className="course-grid">
              {tags.map(tag => {
                const percent = tag.total ? Math.floor(100 * tag.completed / tag.total) : 0;
                return (
                  <Link className="course-card tag-progress-card" key={tag.title} href={`/library?tag=${encodeURIComponent(tag.title)}`}>
                    <div className="card-top">
                      <span className="subject-symbol" aria-hidden="true">§</span>
                      <span className={`status-pill ${percent === 100 ? "complete" : ""}`}>
                        {percent === 100 ? "Завершён" : tag.completed ? "В процессе" : "Новый"}
                      </span>
                    </div>
                    <h3>{tag.title}</h3>
                    <p>Конспектов: {tag.notes} · {tag.xp} XP</p>
                    <div className="card-progress">
                      <span>{tag.completed} из {tag.total} тем</span>
                      <strong>{percent}%</strong>
                    </div>
                    <Progress value={percent} label={`Прогресс по тегу «${tag.title}»`} />
                    <span className="card-link">Открыть конспекты</span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}
    </AppShell>
  );
}
