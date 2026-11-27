import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Progress } from "@/components/progress";
import { TopicRow } from "@/components/topic-row";
import { getPersonalNotes, getPersonalPilot, PERSONAL_NOTES_BUCKET, personalPdfPath } from "@/lib/personal-courses/pilot";
import { validateTopics } from "@/lib/learning/topic-structure";
import { formatPersonalTopics } from "@/lib/personal-courses/topic-editor";
import { MAX_PERSONAL_PDF_MIB } from "@/lib/personal-courses/pdf";
import { canProcessPersonalPdf } from "@/lib/personal-courses/processing";
import { personalGenerationEnabled } from "@/lib/personal-courses/generation-config";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createPersonalCourse } from "../personal-courses/actions";
import { TopicReviewForm } from "../personal-courses/topic-review-form";
import { TopicGeneration } from "../personal-courses/topic-generation";
import { PersonalPdfUpload } from "../personal-courses/pdf-upload";
import { PdfProcessForm } from "../personal-courses/pdf-process-form";
import { BrowserPdfProcessForm } from "../personal-courses/browser-pdf-process-form";
import { DeleteNoteButton } from "../personal-courses/delete-note-button";

const statusMessages: ReadonlyMap<string, string> = new Map([
  ["created", "Конспект добавлен. Теперь можно загрузить PDF."],
  ["pdf-processed", "Обработка завершена. Проверьте результат в карточке курса."],
  ["topics-confirmed", "Темы сохранены."],
  ["invalid-title", "Введите название длиной до 120 символов."],
  ["invalid-tag", "Введите тег длиной до 48 символов."],
  ["create-failed", "Курс не удалось создать. Обновите страницу и попробуйте ещё раз."],
]);

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ status?: string | string[]; tag?: string | string[] }> }) {
  const pilot = await getPersonalPilot();
  if (!pilot) notFound();
  const { url, key } = getSupabaseConfig();
  const generationEnabled = personalGenerationEnabled();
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
    const completed = progress.data.filter(item => item.course_id === course.id && item.topic <= topics.length);
    const completedTopics = new Set(completed.map(item => item.topic));
    const nextTopic = topics.findIndex((_, index) => !completedTopics.has(index + 1));
    const percent = topics.length ? Math.floor(100 * completed.length / topics.length) : 0;
    const hasPdf = pdf?.data === true;
    const status = topics.length > 0 && completed.length === topics.length ? "Завершён"
      : completed.length > 0 ? "В процессе"
      : topics.length > 0 ? "Темы подтверждены"
      : review?.status === "needs_review" ? "Темы на проверке"
      : review?.status === "failed" ? "Ошибка обработки"
      : pdf === null ? "Статус PDF недоступен"
      : hasPdf ? "Ожидает обработки" : "Ожидает конспект";
    return { ...course, path, hasPdf, pdfStatusUnavailable: pdf === null, review, topics, completed, completedTopics, nextTopic, percent, status };
  }));

  return (
    <AppShell personal selectedTag={selectedTag}>
      <div className="page-heading personal-course-heading">
        {selectedTag && <p className="eyebrow">Библиотека</p>}
        <h1>{selectedTag ?? "Библиотека"}</h1>
      </div>
      {message && <p role="status">{message}</p>}
      <details className="library-add-note" open={status === "invalid-title" || status === "invalid-tag" || status === "create-failed"}>
        <summary>Добавить конспект</summary>
        <form className="auth-form personal-course-create" action={createPersonalCourse}>
          <label>Название конспекта <input name="title" required maxLength={120} /></label>
          <label>Тег <input key={selectedTag} name="tag" list="personal-library-tags" defaultValue={selectedTag ?? ""} maxLength={48} placeholder="Выбрать или ввести новый" /></label>
          <datalist id="personal-library-tags">{tags.map(tag => <option key={tag} value={tag} />)}</datalist>
          <button className="button button-lime" type="submit">Создать конспект</button>
        </form>
        <p className="muted">Один PDF до {MAX_PERSONAL_PDF_MIB} МиБ на конспект</p>
      </details>
      {courses.length === 0 && <p>Здесь пока нет конспектов.</p>}
      {courses.map(course => (
        <details open className="personal-course" id={`course-${course.id}`} key={course.id}>
          <summary className="personal-note-summary">
            <span className="personal-course-card-header">
              <strong className="personal-note-title">{course.title}</strong>
              <strong>{course.completed.reduce((total, item) => total + item.xp_awarded, 0)} XP</strong>
              <span className="personal-note-chevron" aria-hidden="true">⌄</span>
            </span>
            <Progress value={course.percent} label={`Прогресс конспекта «${course.title}»`} />
          </summary>
          <div className="personal-note-body course-layout">
            <section className="topic-section" aria-labelledby={`topics-${course.id}`}>
              <div className="section-heading">
                <h3 id={`topics-${course.id}`}>Путь подготовки</h3>
                <span className="muted">{course.topics.length} тем</span>
              </div>
              {course.topics.length > 0 && <p className="section-description">Темы идут в порядке конспекта. Открой тему, чтобы перейти к заданиям.</p>}
            {course.hasPdf && !course.review && (canProcessPersonalPdf()
              ? <PdfProcessForm courseId={course.id} />
              : <BrowserPdfProcessForm courseId={course.id} />)}
            {course.review?.status === "failed" && <p>Не удалось обработать PDF. Проверьте, что файл открывается, доступен без пароля и содержит до 300 страниц.</p>}
            {course.review?.status === "needs_review" && course.review.page_count && (
              <TopicReviewForm
                courseId={course.id}
                initialTopics={formatPersonalTopics(validateTopics(course.review.draft_topics, course.review.page_count))}
                flaggedPages={course.review.flagged_pages}
              />
            )}
              {course.topics.length > 0 && (
                <ol className="topic-list">
                  {course.topics.map((topic, index) => {
                    const number = index + 1;
                    const completed = course.completedTopics.has(number);
                    return (
                      <TopicRow key={topic.firstPage} title={topic.title}
                        meta={`Страницы ${topic.firstPage}${topic.firstPage === topic.lastPage ? "" : `–${topic.lastPage}`}`}
                        number={number} completed={completed} current={index === course.nextTopic} lazy>
                        {generationEnabled
                          ? <TopicGeneration courseId={course.id} topic={number} completed={completed} />
                          : <p className="topic-preview-note">Генерация заданий на этом стенде пока недоступна.</p>}
                      </TopicRow>
                    );
                  })}
                </ol>
              )}
              {!generationEnabled && course.review?.status === "confirmed" && course.review.flagged_pages.length > 0 && (
                <p>Перед генерацией нужна проверенная расшифровка для страниц {course.review.flagged_pages.join(", ")}.</p>
              )}
            </section>
            <aside className="course-aside">
              <section className="panel">
                <h3>Прогресс подготовки</h3>
                <div className="large-progress">{course.percent}<span>%</span></div>
                <span className="demo-label">{course.status}</span>
                <p className="muted">Завершено тем — {course.completed.length} из {course.topics.length}</p>
              </section>
              <section className="panel source-panel">
                <span className="file-label">Конспект</span>
                <h3>Материалы предмета</h3>
                {course.pdfStatusUnavailable ? <p>Статус конспекта временно недоступен.</p> : course.hasPdf ? (
                  <>
                    <a className="button button-lime" href={`/personal-courses/${course.id}/pdf?page=1`} target="_blank" rel="noopener noreferrer">Открыть конспект ↗</a>
                    <p><a href={`/personal-courses/${course.id}/pdf`}>Скачать PDF</a></p>
                  </>
                ) : (
                  <PersonalPdfUpload courseId={course.id} path={course.path} url={url} publicKey={key} />
                )}
              </section>
              <DeleteNoteButton courseId={course.id} />
            </aside>
          </div>
        </details>
      ))}
    </AppShell>
  );
}
