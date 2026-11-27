"use client";

import { useState, useTransition } from "react";
import { deletePersonalCourse } from "./actions";

export function DeleteNoteButton({ courseId }: { courseId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(false);
  return (
    <div className="personal-note-delete">
      <button className="button button-outline" type="button" disabled={pending} onClick={() => {
        if (!window.confirm("Удалить конспект вместе с PDF, заданиями и прогрессом?")) return;
        setError(false);
        startTransition(async () => {
          try {
            setError(!await deletePersonalCourse(courseId));
          } catch {
            setError(true);
          }
        });
      }}>{pending ? "Удаляем…" : "Удалить конспект"}</button>
      {error && <p role="alert">Не удалось удалить конспект. Попробуйте ещё раз.</p>}
    </div>
  );
}
