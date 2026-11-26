import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Progress } from "@/components/progress";
import { COURSE_LIMIT, getPersonalPilot, PERSONAL_NOTES_BUCKET, personalPdfPath } from "@/lib/personal-courses/pilot";
import { validateTopics } from "@/lib/learning/topic-structure";
import { formatPersonalTopics } from "@/lib/personal-courses/topic-editor";
import { MAX_PERSONAL_PDF_MIB } from "@/lib/personal-courses/pdf";
import { canProcessPersonalPdf } from "@/lib/personal-courses/processing";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createPersonalCourse } from "./actions";
import { TopicReviewForm } from "./topic-review-form";
import { TopicGeneration } from "./topic-generation";
import { PersonalPdfUpload } from "./pdf-upload";
import { PdfProcessForm } from "./pdf-process-form";

const statusMessages: ReadonlyMap<string, string> = new Map([
  ["created", "Курс создан. Теперь можно загрузить конспект."],
  ["pdf-processed", "Обработка завершена. Проверьте результат в карточке курса."],
  ["topics-confirmed", "Темы сохранены."],
  ["invalid-title", "Введите название длиной до 120 символов."],
  ["limit", "В пилоте можно создать до пяти курсов."],
  ["create-failed", "Курс не удалось создать. Обновите страницу и попробуйте ещё раз."],
]);

export default async function PersonalCoursesPage({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  const pilot = await getPersonalPilot();
  if (!pilot) notFound();
  const { url, key } = getSupabaseConfig();
  const generationEnabled = process.env.STUDYQUEST_PERSONAL_AI_API === "true" && process.env.BASISWEB_PILOT_APPROVED === "true";
  const { status } = await searchParams;
  const message = typeof status === "string" ? statusMessages.get(status) : undefined;
  const [result, progress] = await Promise.all([
    pilot.client.from("personal_courses").select("id, title").eq("owner_id", pilot.user.id).order("slot"),
    pilot.client.from("personal_topic_progress").select("course_id, topic, xp_awarded"),
  ]);
  if (result.error) throw new Error("Не удалось загрузить личные курсы");
  if (progress.error) throw new Error("Не удалось загрузить прогресс личных курсов");
  const reviews = await pilot.client.from("personal_pdf_reviews")
    .select("course_id, status, page_count, flagged_pages, draft_topics, confirmed_topics");
  if (reviews.error) throw new Error("Не удалось загрузить статус обработки PDF");
  const reviewsByCourse = new Map(reviews.data.map(review => [review.course_id, review]));

  const bucket = pilot.client.storage.from(PERSONAL_NOTES_BUCKET);
  const courses = await Promise.all(result.data.map(async course => {
    const path = personalPdfPath(pilot.user.id, course.id);
    const pdf = await bucket.exists(path).catch(() => null);
    const review = reviewsByCourse.get(course.id);
    const topics = review?.status === "confirmed" && review.page_count
      ? validateTopics(review.confirmed_topics, review.page_count) : [];
    const completed = progress.data.filter(item => item.course_id === course.id);
    const hasPdf = pdf?.data === true;
    const status = topics.length > 0 && completed.length === topics.length ? "Завершён"
      : completed.length > 0 ? "В процессе"
      : topics.length > 0 ? "Темы подтверждены"
      : review?.status === "needs_review" ? "Темы на проверке"
      : review?.status === "failed" ? "Ошибка обработки"
      : pdf === null ? "Статус PDF недоступен"
      : hasPdf ? "Ожидает обработки" : "Ожидает конспект";
    return { ...course, path, hasPdf, pdfStatusUnavailable: pdf === null, review, topics, completed, status };
  }));

  return (
    <AppShell personal>
      <div className="page-heading personal-course-heading">
        <p className="eyebrow">Библиотека</p>
        <h1>Личные курсы</h1>
        <p className="lead">В пилоте доступно до пяти курсов и один PDF до {MAX_PERSONAL_PDF_MIB} МиБ на курс.</p>
      </div>
      {message && <p role="status">{message}</p>}
      {courses.length < COURSE_LIMIT && (
        <form className="auth-form personal-course-create" action={createPersonalCourse}>
          <label>Название курса <input name="title" required maxLength={120} /></label>
          <button className="button button-lime" type="submit">Создать курс</button>
        </form>
      )}
      {courses.map(course => (
        <section className="personal-course" id={`course-${course.id}`} key={course.id}>
          <header className="personal-course-card-header">
            <h2>{course.title}</h2>
            <span className="demo-label">{course.status}</span>
          </header>
          <div className="personal-course-progress">
            <p><strong>{course.completed.reduce((total, item) => total + item.xp_awarded, 0)} XP</strong>
              {course.topics.length > 0 && <span>{course.completed.length} из {course.topics.length} тем завершено</span>}
            </p>
            {course.topics.length > 0 && <Progress value={Math.round(100 * course.completed.length / course.topics.length)} label={`Прогресс курса «${course.title}»`} />}
          </div>
          {course.pdfStatusUnavailable ? <p>Статус конспекта временно недоступен.</p> : course.hasPdf ? (
            <a className="button button-outline" href={`/personal-courses/${course.id}/pdf`}>Скачать конспект</a>
          ) : (
            <PersonalPdfUpload path={course.path} url={url} publicKey={key} />
          )}
          {course.hasPdf && !course.review && (canProcessPersonalPdf()
            ? <PdfProcessForm courseId={course.id} />
            : <p>Конспект ожидает обработки.</p>)}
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
              <h3 className="personal-course-topics-heading">Подтверждённые темы</h3>
              {generationEnabled ? (
                <TopicGeneration courseId={course.id} topics={course.topics} completed={course.completed.map(item => item.topic)} />
              ) : <ol>
                {course.topics.map((topic, index) => (
                  <li key={topic.firstPage}>{topic.title} · PDF {topic.firstPage}{topic.lastPage !== topic.firstPage && `–${topic.lastPage}`} · {course.completed.some(item => item.topic === index + 1) ? "Пройдена" : "Не пройдена"}</li>
                ))}
              </ol>}
              {!generationEnabled && course.review.flagged_pages.length > 0 && (
                <p>Перед генерацией нужна проверенная расшифровка для страниц {course.review.flagged_pages.join(", ")}.</p>
              )}
            </>
          )}
        </section>
      ))}
    </AppShell>
  );
}
