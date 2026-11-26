import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { COURSE_LIMIT, getPersonalPilot, PERSONAL_NOTES_BUCKET, personalPdfPath } from "@/lib/personal-courses/pilot";
import { createPersonalCourse } from "./actions";

const statusMessages: ReadonlyMap<string, string> = new Map([
  ["created", "Курс создан. Теперь можно загрузить конспект."],
  ["uploaded", "Конспект загружен."],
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

  const bucket = pilot.client.storage.from(PERSONAL_NOTES_BUCKET);
  const courses = await Promise.all(result.data.map(async course => {
    const pdf = await bucket.exists(personalPdfPath(pilot.user.id, course.id)).catch(() => null);
    return { ...course, hasPdf: pdf?.data === true, pdfStatusUnavailable: pdf === null };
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
        </section>
      ))}
    </AppShell>
  );
}
