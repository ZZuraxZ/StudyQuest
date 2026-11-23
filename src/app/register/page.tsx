import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { getAppMode } from "@/lib/supabase/config";
import { createSupabaseClient } from "@/lib/supabase/server";

export default async function RegisterPage() {
  if (getAppMode() === "demo") redirect("/login");
  const supabase = await createSupabaseClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) redirect("/");
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <p className="eyebrow">STUDYQUEST</p>
        <h1>Начнём учиться</h1>
        <p className="lead">
          Общие предметы и конспекты, твой личный прогресс.
        </p>
        <AuthForm mode="register" />
      </section>
    </main>
  );
}
