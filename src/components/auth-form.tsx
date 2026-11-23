"use client";

import Link from "next/link";
import { useActionState } from "react";
import { authenticate, type AuthState } from "@/app/login/actions";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(
    authenticate,
    {},
  );
  const register = mode === "register";
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="mode" value={mode} />
      <label>
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
        />
      </label>
      <label>
        Пароль
        <input
          name="password"
          type="password"
          autoComplete={register ? "new-password" : "current-password"}
          required
          minLength={register ? 8 : 1}
          maxLength={128}
        />
      </label>
      {register && (
        <p className="muted">От 8 символов. После регистрации проверь почту.</p>
      )}
      {state.error && (
        <p className="lesson-error" role="alert">
          {state.error}
        </p>
      )}
      {state.message && (
        <p className="success-note" role="status">
          {state.message}
        </p>
      )}
      <button className="button button-lime" disabled={pending}>
        {pending ? "Подожди…" : register ? "Создать аккаунт" : "Войти"}
      </button>
      <Link className="auth-switch" href={register ? "/login" : "/register"}>
        {register ? "Уже есть аккаунт? Войти" : "Создать аккаунт"}
      </Link>
    </form>
  );
}
