import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { getAppMode } from "@/lib/supabase/config";
import { createSupabaseClient } from "@/lib/supabase/server";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const { notice } = await searchParams;
  const demo = getAppMode() === "demo";
  if (!demo) {
    const supabase = await createSupabaseClient();
    const { data } = await supabase.auth.getUser();
    if (data.user) redirect("/");
  }
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <p className="eyebrow">STUDYQUEST</p>
        <h1>С возвращением</h1>
        <p className="lead">Войди, чтобы открыть учебный каталог.</p>
        {notice === "confirm_failed" && (
          <p className="lesson-error" role="alert">
            Ссылка подтверждения недействительна или истекла. Попробуй войти,
            если почта уже подтверждена.
          </p>
        )}
        {demo ? (
          <>
            <p className="lesson-note">
              Сейчас включена демоверсия. Для регистрации и входа нужно
              настроить проект Supabase.
            </p>
            <Link className="button button-lime" href="/">
              Открыть демоверсию
            </Link>
          </>
        ) : (
          <AuthForm mode="login" />
        )}
      </section>
    </main>
  );
}
