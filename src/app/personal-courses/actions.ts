"use server";

import { notFound, redirect } from "next/navigation";
import { COURSE_LIMIT, getPersonalPilot } from "@/lib/personal-courses/pilot";

export async function createPersonalCourse(form: FormData) {
  const pilot = await getPersonalPilot();
  if (!pilot) notFound();
  const rawTitle = form.get("title");
  const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
  if (!title || title.length > 120 || title.includes("\0")) redirect("/personal-courses?status=invalid-title");

  const existing = await pilot.client.from("personal_courses").select("slot").eq("owner_id", pilot.user.id);
  if (existing.error) redirect("/personal-courses?status=create-failed");
  const used = new Set(existing.data.map(course => course.slot));
  const slot = Array.from({ length: COURSE_LIMIT }, (_, index) => index + 1).find(index => !used.has(index));
  if (!slot) redirect("/personal-courses?status=limit");
  const created = await pilot.client.from("personal_courses").insert({ title, slot });
  if (created.error) redirect("/personal-courses?status=create-failed");
  redirect("/personal-courses?status=created");
}
