import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { COURSE_LIMIT, getPersonalPilot, PERSONAL_NOTES_BUCKET, personalPdfPath } from "@/lib/personal-courses/pilot";
import { validateTopics } from "@/lib/learning/topic-structure";
import { formatPersonalTopics } from "@/lib/personal-courses/topic-editor";
import { createPersonalCourse } from "./actions";
import { TopicReviewForm } from "./topic-review-form";

const statusMessages: ReadonlyMap<string, string> = new Map([
  ["created", "Курс создан. Теперь можно загрузить конспект."],
  ["uploaded", "Конспект загружен."],
  ["topics-confirmed", "Темы сохранены."],
  ["invalid-title", "Введите название длиной до 120 символов."],
  ["limit", "В пилоте можно создать до пяти курсов."],
  ["invalid-pdf", "Выберите PDF размером до 3 МиБ."],
  ["upload-failed", "Загрузка не завершилась. Обновите страницу и попробуйте ещё раз."],
  ["create-failed", "Курс не удалось создать. Обновите страницу и попробуйте ещё раз."],
]);

export default async function PersonalCoursesPage({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  const pilot = await getPersonalPilot();
  if (!pilot) notFound();
  const { status } = await searchParams;
  const message = typeof status === "string" ? statusMessages.get(status) : undefined;
  const result = await pilot.client.from("personal_courses").select("id, title").eq("owner_id", pilot.user.id).order("slot");
  if (result.error) throw new Error("Не удалось загрузить личные курсы");
  const reviews = await pilot.client.from("personal_pdf_reviews")
    .select("course_id, status, page_count, flagged_pages, draft_topics, confirmed_topics");
  if (reviews.error) throw new Error("Не удалось загрузить статус обработки PDF");
  const reviewsByCourse = new Map(reviews.data.map(review => [review.course_id, review]));

  const bucket = pilot.client.storage.from(PERSONAL_NOTES_BUCKET);
  const courses = await Promise.all(result.data.map(async course => {
    const pdf = await bucket.exists(personalPdfPath(pilot.user.id, course.id)).catch(() => null);
    return { ...course, hasPdf: pdf?.data === true, pdfStatusUnavailable: pdf === null, review: reviewsByCourse.get(course.id) };
  }));

  return (
    <AppShell>
      <div className="page-heading">
        <Link className="back-link" href="/">К общему каталогу</Link>
        <h1>Личные курсы</h1>
        <p className="lead">В пилоте доступно до пяти курсов и один PDF до 3 МиБ на курс.</p>
      </div>
      {message && <p role="status">{message}</p>}
      {courses.length < COURSE_LIMIT && (
        <form className="auth-form" action={createPersonalCourse}>
          <label>Название курса <input name="title" required maxLength={120} /></label>
          <button className="button button-lime" type="submit">Создать курс</button>
        </form>
      )}
      {courses.map(course => (
        <section className="page-heading" key={course.id}>
          <h2>{course.title}</h2>
          {course.pdfStatusUnavailable ? <p>Статус конспекта временно недоступен.</p> : course.hasPdf ? (
            <a className="button button-outline" href={`/personal-courses/${course.id}/pdf`}>Скачать конспект</a>
          ) : (
            <form className="auth-form" method="post" encType="multipart/form-data" action={`/personal-courses/${course.id}/pdf`}>
              <label>Конспект в PDF <input type="file" name="pdf" accept="application/pdf,.pdf" required /></label>
              <button className="button button-outline" type="submit">Загрузить конспект</button>
            </form>
          )}
          {course.hasPdf && !course.review && <p>Конспект ожидает обработки.</p>}
          {course.review?.status === "failed" && <p>Не удалось обработать PDF. Проверьте, что файл открывается, доступен без пароля и содержит до 300 страниц.</p>}
          {course.review?.status === "needs_review" && course.review.page_count && (
            <TopicReviewForm
              courseId={course.id}
              initialTopics={formatPersonalTopics(validateTopics(course.review.draft_topics, course.review.page_count))}
              flaggedPages={course.review.flagged_pages}
            />
          )}
          {course.review?.status === "confirmed" && course.review.page_count && (
            <>
              <h3>Подтверждённые темы</h3>
              <ol>
                {validateTopics(course.review.confirmed_topics, course.review.page_count).map(topic => (
                  <li key={topic.firstPage}>{topic.title} · PDF {topic.firstPage}{topic.lastPage !== topic.firstPage && `–${topic.lastPage}`}</li>
                ))}
              </ol>
              {course.review.flagged_pages.length > 0 && (
                <p>Перед генерацией нужна проверенная расшифровка для страниц {course.review.flagged_pages.join(", ")}.</p>
              )}
            </>
          )}
        </section>
      ))}
    </AppShell>
  );
}
