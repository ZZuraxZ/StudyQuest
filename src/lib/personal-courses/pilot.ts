import "server-only";
import { cache } from "react";
import { getAppMode } from "@/lib/supabase/config";
import { createSupabaseClient } from "@/lib/supabase/server";

export { PERSONAL_NOTES_BUCKET, personalPdfPath } from "./pdf";
export const COURSE_LIMIT = 5;

export const getPersonalPilot = cache(async () => {
  if (process.env.STUDYQUEST_PERSONAL_PILOT !== "true" || getAppMode() !== "supabase") return null;
  const client = await createSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return null;
  const access = await client.rpc("has_personal_course_pilot_access");
  if (access.error || access.data !== true) return null;
  return { client, user };
});

export const getPersonalNotes = cache(async () => {
  const pilot = await getPersonalPilot();
  if (!pilot) return [];
  const result = await pilot.client.from("personal_courses").select("id, title, tag, slot")
    .eq("owner_id", pilot.user.id).order("slot");
  if (result.error) throw new Error("Не удалось загрузить библиотеку конспектов");
  return result.data;
});
