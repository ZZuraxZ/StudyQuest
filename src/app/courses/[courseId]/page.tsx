import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { Progress } from "@/components/progress";
import { getCourseProgress } from "@/lib/demo-courses";
import { requireCourse } from "@/lib/catalog";
import { getAppMode } from "@/lib/supabase/config";

type CoursePageProps = { params: Promise<{ courseId: string }> };

export async function generateMetadata({
  params,
}: CoursePageProps): Promise<Metadata> {
  const { courseId } = await params;
  const course = await requireCourse(courseId);
  return {
    title: course
      ? `${course.title} — StudyQuest`
      : "Предмет не найден — StudyQuest",
  };
}

export default async function CoursePage({ params }: CoursePageProps) {
  const { courseId } = await params;
  const course = await requireCourse(courseId);
  const progress = getCourseProgress(course);
  const isDemo = getAppMode() === "demo";
  const completedIds = new Set(
    course.completedTopicIds ??
      course.topics.slice(0, course.completedTopics).map((topic) => topic.id),
  );
  const nextTopic =
    course.topics.find(
      (topic) => !completedIds.has(topic.id) && topic.hasLesson,
    ) ?? course.topics.find((topic) => !completedIds.has(topic.id));

  return (
    <AppShell courseId={course.id}>
      <Link className="back-link" href="/">
        Все предметы
      </Link>
      <div className="course-heading">
        <span
          className={`subject-symbol subject-${course.id}`}
          aria-hidden="true"
        >
          {course.symbol}
        </span>
        <div>
          <p className="eyebrow">Твой предмет</p>
          <h1>{course.title}</h1>
          <p className="lead">{course.description}</p>
        </div>
      </div>
      <div className="course-layout">
        <section className="topic-section" aria-labelledby="topics-heading">
          <div className="section-heading">
            <h2 id="topics-heading">Путь подготовки</h2>
            <span className="muted">{course.topics.length} тем</span>
          </div>
          <p className="section-description">
            Темы идут в порядке конспекта. Открой тему, чтобы посмотреть её
            содержание.
          </p>
          <ol className="topic-list">
            {course.topics.map((topic, index) => {
              const completed = completedIds.has(topic.id);
              const current = topic.id === nextTopic?.id;
              return (
                <li
                  className={`topic-item ${completed ? "done" : ""} ${current ? "current" : ""}`}
                  key={topic.id}
                  id={topic.id}
                >
                  <span
                    className="topic-node"
                    aria-label={
                      completed
                        ? "Завершена"
                        : current
                          ? "Следующая тема"
                          : "Впереди"
                    }
                  >
                    {completed ? "✓" : index + 1}
                  </span>
                  <details className="topic-detail" open={current}>
                    <summary>
                      <span>
                        <span className="topic-title">{topic.title}</span>
                        <span className="topic-meta">
                          Страницы {topic.pages} · ~{topic.minutes} мин
                        </span>
                      </span>
                      <span className="topic-state">
                        {completed
                          ? "Пройдено"
                          : current
                            ? "Следующая"
                            : "Впереди"}
                      </span>
                      <span className="expand-indicator" aria-hidden="true">
                        +
                      </span>
                    </summary>
                    <div className="topic-body">
                      <p>{topic.description}</p>
                      {topic.hasLesson ? (
                        <Link
                          className="button button-lime topic-start"
                          href={`/courses/${course.id}/lessons/${topic.id}`}
                          prefetch={false}
                        >
                          {completed ? "Повторить урок" : "Открыть урок"}
                        </Link>
                      ) : (
                        <p className="topic-preview-note">
                          Задания для этой темы готовятся.
                        </p>
                      )}
                    </div>
                  </details>
                </li>
              );
            })}
          </ol>
        </section>
        <aside className="course-aside">
          <section className="panel">
            <h2>Прогресс подготовки</h2>
            <div className="large-progress">
              {progress}
              <span>%</span>
            </div>
            <Progress value={progress} label="Прогресс подготовки" />
            <p className="muted">
              Завершено тем — {course.completedTopics} из {course.topics.length}
            </p>
            {progress === 100 && (
              <p className="success-note">
                Все темы пройдены. Можно вернуться к любой и освежить материал.
              </p>
            )}
          </section>
          <section className="panel source-panel">
            <span className="file-label">Конспект</span>
            <h2>Материалы предмета</h2>
            {!isDemo && (
              <a className="button button-lime" href={`/api/courses/${encodeURIComponent(course.id)}/notes`} target="_blank" rel="noopener noreferrer">
                Открыть конспект ↗
              </a>
            )}
            <p>
              {isDemo
                ? "Страницы в темах показывают пример привязки к учебному материалу."
                : "В темах указаны номера страниц исходного PDF-конспекта."}
            </p>
            <p className="source-note">
              {isDemo
                ? "Это демонстрационный курс с учебными примерами."
                : "После проверки ответа нажми «Открыть в конспекте», чтобы перейти к странице источника в оригинальном PDF."}
            </p>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
