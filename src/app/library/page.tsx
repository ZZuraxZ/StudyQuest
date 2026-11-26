import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Progress } from "@/components/progress";
import { COURSE_LIMIT, getPersonalNotes, getPersonalPilot, PERSONAL_NOTES_BUCKET, personalPdfPath } from "@/lib/personal-courses/pilot";
import { validateTopics } from "@/lib/learning/topic-structure";
import { formatPersonalTopics } from "@/lib/personal-courses/topic-editor";
import { MAX_PERSONAL_PDF_MIB } from "@/lib/personal-courses/pdf";
import { canProcessPersonalPdf } from "@/lib/personal-courses/processing";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createPersonalCourse } from "../personal-courses/actions";
import { TopicReviewForm } from "../personal-courses/topic-review-form";
import { TopicGeneration } from "../personal-courses/topic-generation";
import { PersonalPdfUpload } from "../personal-courses/pdf-upload";
import { PdfProcessForm } from "../personal-courses/pdf-process-form";

const statusMessages: ReadonlyMap<string, string> = new Map([
  ["created", "Конспект добавлен. Теперь можно загрузить PDF."],
  ["pdf-processed", "Обработка завершена. Проверьте результат в карточке курса."],
  ["topics-confirmed", "Темы сохранены."],
  ["invalid-title", "Введите название длиной до 120 символов."],
  ["invalid-tag", "Введите тег длиной до 48 символов."],
  ["limit", "В пилоте можно создать до пяти курсов."],
  ["create-failed", "Курс не удалось создать. Обновите страницу и попробуйте ещё раз."],
]);

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ status?: string | string[]; tag?: string | string[] }> }) {
  const pilot = await getPersonalPilot();
  if (!pilot) notFound();
  const { url, key } = getSupabaseConfig();
  const generationEnabled = process.env.STUDYQUEST_PERSONAL_AI_API === "true" && process.env.BASISWEB_PILOT_APPROVED === "true";
  const { status, tag } = await searchParams;
  const selectedTag = typeof tag === "string" ? tag : undefined;
  const message = typeof status === "string" ? statusMessages.get(status) : undefined;
  const [notes, progress] = await Promise.all([
    getPersonalNotes(),
    pilot.client.from("personal_topic_progress").select("course_id, topic, xp_awarded"),
  ]);
  if (progress.error) throw new Error("Не удалось загрузить прогресс личных курсов");
  const reviews = await pilot.client.from("personal_pdf_reviews")
    .select("course_id, status, page_count, flagged_pages, draft_topics, confirmed_topics");
  if (reviews.error) throw new Error("Не удалось загрузить статус обработки PDF");
  const reviewsByCourse = new Map(reviews.data.map(review => [review.course_id, review]));

  const bucket = pilot.client.storage.from(PERSONAL_NOTES_BUCKET);
  const tags = [...new Set(notes.map(note => note.tag))].sort((a, b) => a.localeCompare(b, "ru"));
  const courses = await Promise.all(notes.filter(note => selectedTag === undefined || note.tag === selectedTag).map(async course => {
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
    <AppShell personal selectedTag={selectedTag}>
      <div className="page-heading personal-course-heading">
        {selectedTag && <p className="eyebrow">Библиотека</p>}
        <h1>{selectedTag ?? "Библиотека"}</h1>
        <p className="lead">До пяти личных конспектов. Один PDF до {MAX_PERSONAL_PDF_MIB} МиБ на конспект.</p>
      </div>
      {message && <p role="status">{message}</p>}
      {notes.length < COURSE_LIMIT && (
        <form className="auth-form personal-course-create" action={createPersonalCourse}>
          <label>Название конспекта <input name="title" required maxLength={120} /></label>
          <label>Тег <input key={selectedTag} name="tag" list="personal-library-tags" defaultValue={selectedTag ?? ""} maxLength={48} placeholder="Выбрать или ввести новый" /></label>
          <datalist id="personal-library-tags">{tags.map(tag => <option key={tag} value={tag} />)}</datalist>
          <button className="button button-lime" type="submit">Добавить конспект</button>
        </form>
      )}
      {courses.length === 0 && <p>Здесь пока нет конспектов.</p>}
      {courses.map(course => (
        <details open className="personal-course" id={`course-${course.id}`} key={course.id}>
          <summary className="personal-note-summary">
            <span className="personal-course-card-header">
              <strong className="personal-note-title">{course.title}</strong>
              <strong>{course.completed.reduce((total, item) => total + item.xp_awarded, 0)} XP</strong>
              <span className="personal-note-chevron" aria-hidden="true">⌄</span>
            </span>
            <Progress value={course.topics.length ? Math.round(100 * course.completed.length / course.topics.length) : 0} label={`Прогресс конспекта «${course.title}»`} />
          </summary>
          <div className="personal-note-body">
            <div className="personal-course-card-header">
              <span className="demo-label">{course.status}</span>
              {course.topics.length > 0 && <span>{course.completed.length} из {course.topics.length} тем завершено</span>}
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
          </div>
        </details>
      ))}
    </AppShell>
  );
}
