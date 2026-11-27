"use client";

import { useState, type ReactNode } from "react";

export function TopicRow({ id, title, meta, number, completed, current, lazy = false, children }: {
  id?: string;
  title: string;
  meta: string;
  number: number;
  completed: boolean;
  current: boolean;
  lazy?: boolean;
  children: ReactNode;
}) {
  const [opened, setOpened] = useState(current);
  return (
    <li className={`topic-item ${completed ? "done" : ""} ${current ? "current" : ""}`} id={id}>
      <span className="topic-node" aria-hidden="true">{completed ? "✓" : number}</span>
      <details className="topic-detail" open={current}
        onToggle={lazy ? event => { if (event.currentTarget.open) setOpened(true); } : undefined}>
        <summary>
          <span>
            <span className="topic-title">{title}</span>
            <span className="topic-meta">{meta}</span>
          </span>
          <span className="topic-state">{completed ? "Пройдено" : current ? "Следующая" : "Впереди"}</span>
          <span className="expand-indicator" aria-hidden="true">+</span>
        </summary>
        {(!lazy || opened) && <div className="topic-body">{children}</div>}
      </details>
    </li>
  );
}
