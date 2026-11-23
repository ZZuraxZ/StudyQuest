"use server";

import { redirect } from "next/navigation";
import { createSupabaseClient } from "@/lib/supabase/server";
import { getAppMode } from "@/lib/supabase/config";
import { validateCredentials } from "@/lib/auth/validation";

export type AuthState = { error?: string; message?: string };

export async function authenticate(
  _previous: AuthState,
  form: FormData,
): Promise<AuthState> {
  if (getAppMode() === "demo")
    return { error: "Для входа требуется подключить Supabase." };
  const mode = form.get("mode");
  if (mode !== "login" && mode !== "register")
    return { error: "Неизвестное действие." };
  const email = form.get("email");
  const password = form.get("password");
  const validation = validateCredentials(email, password, mode === "register");
  if (validation) return { error: validation };
  const supabase = await createSupabaseClient();
  const credentials = {
    email: (email as string).trim(),
    password: password as string,
  };
  try {
    if (mode === "register") {
      const appUrl = process.env.APP_URL || "http://localhost:3000";
      const { data, error } = await supabase.auth.signUp({
        ...credentials,
        options: {
          emailRedirectTo: new URL("/auth/confirm", appUrl).toString(),
        },
      });
      if (error)
        return {
          error: "Регистрация не завершена. Проверь данные или попробуй позже.",
        };
      if (!data.session)
        return {
          message:
            "Проверь почту и подтверди регистрацию. Если аккаунт уже существует, перейди ко входу.",
        };
    } else {
      const { error } = await supabase.auth.signInWithPassword(credentials);
      if (error)
        return {
          error:
            "Вход не выполнен. Проверь email, пароль и подтверждение почты.",
        };
    }
  } catch {
    return { error: "Сервис входа недоступен. Попробуй ещё раз позже." };
  }
  redirect("/");
}

export async function signOut() {
  if (getAppMode() === "supabase") {
    const supabase = await createSupabaseClient();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw new Error("Не удалось выйти. Попробуй ещё раз.");
  }
  redirect("/login");
}
