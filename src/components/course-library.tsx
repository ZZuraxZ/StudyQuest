"use client";

import { useState } from "react";
import Link from "next/link";
import { demoCourses, getCourseProgress } from "@/lib/demo-courses";
import { Progress } from "@/components/progress";

const filters = [
  { id: "all", label: "Все предметы" },
  { id: "active", label: "В процессе" },
  { id: "completed", label: "Завершённые" },
] as const;

export function CourseLibrary() {
  const [filter, setFilter] = useState<(typeof filters)[number]["id"]>("all");
  const courses = demoCourses.filter((course) => {
    if (filter === "active")
      return (
        course.completedTopics > 0 &&
        course.completedTopics < course.topics.length
      );
    if (filter === "completed")
      return course.completedTopics === course.topics.length;
    return true;
  });

  return (
    <section className="library" aria-labelledby="library-heading">
      <div className="section-heading">
        <h2 id="library-heading">Мои предметы</h2>
        <span className="muted">{demoCourses.length} предмета</span>
      </div>
      <div className="filters" role="group" aria-label="Фильтр предметов">
        {filters.map((item) => (
          <button
            key={item.id}
            className={filter === item.id ? "active" : ""}
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <p className="sr-only" role="status">
        Показано предметов — {courses.length}
      </p>
      <div className="course-grid">
        {courses.map((course) => {
          const progress = getCourseProgress(course);
          return (
            <Link
              href={`/courses/${course.id}`}
              className="course-card"
              key={course.id}
            >
              <div className="card-top">
                <span
                  className={`subject-symbol subject-${course.id}`}
                  aria-hidden="true"
                >
                  {course.symbol}
                </span>
                <span
                  className={`status-pill ${progress === 100 ? "complete" : ""}`}
                >
                  {progress === 100
                    ? "Завершён"
                    : progress === 0
                      ? "Новый"
                      : "В процессе"}
                </span>
              </div>
              <h3>{course.title}</h3>
              <p>{course.description}</p>
              <div className="card-progress">
                <span>
                  {course.completedTopics} из {course.topics.length} тем
                </span>
                <strong>{progress}%</strong>
              </div>
              <Progress
                value={progress}
                label={`Прогресс по предмету «${course.title}»`}
              />
              <span className="card-link">Открыть предмет</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
