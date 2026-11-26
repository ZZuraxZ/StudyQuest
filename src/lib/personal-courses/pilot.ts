import "server-only";
import { cache } from "react";
import { getAppMode } from "@/lib/supabase/config";
import { createSupabaseClient } from "@/lib/supabase/server";

export const PERSONAL_NOTES_BUCKET = "studyquest-personal-notes";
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

export function personalPdfPath(ownerId: string, courseId: string) {
  return `${ownerId}/${courseId}/original.pdf`;
}
