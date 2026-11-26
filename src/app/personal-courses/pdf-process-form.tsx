"use client";

import { useActionState } from "react";
import { processPersonalPdf } from "./actions";

export function PdfProcessForm({ courseId }: { courseId: string }) {
  const [state, action, pending] = useActionState(processPersonalPdf, { error: "" });

  return (
    <form className="auth-form" action={action}>
      <input type="hidden" name="courseId" value={courseId} />
      <button className="button button-lime" type="submit" disabled={pending}>
        {pending ? "Обрабатываем конспект…" : "Обработать конспект"}
      </button>
      {state.error && !pending && <p role="alert">{state.error}</p>}
    </form>
  );
}
