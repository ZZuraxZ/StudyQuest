import { isUuid } from "@/lib/learning/lesson-state";
import { getPersonalPilot, PERSONAL_NOTES_BUCKET, personalPdfPath } from "@/lib/personal-courses/pilot";

type Context = { params: Promise<{ courseId: string }> };
const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const notAvailable = () => new Response("Конспект недоступен", { status: 404, headers: privateHeaders });

async function openCourse({ params }: Context) {
  const { courseId } = await params;
  if (!isUuid(courseId)) return null;
  const pilot = await getPersonalPilot();
  if (!pilot) return null;
  const course = await pilot.client.from("personal_courses").select("id").eq("id", courseId).eq("owner_id", pilot.user.id).maybeSingle();
  if (course.error || !course.data) return null;
  return {
    bucket: pilot.client.storage.from(PERSONAL_NOTES_BUCKET),
    path: personalPdfPath(pilot.user.id, course.data.id),
  };
}

export async function GET(_request: Request, context: Context) {
  const course = await openCourse(context);
  if (!course) return notAvailable();
  const signed = await course.bucket.createSignedUrl(course.path, 60, { download: "notes.pdf" });
  if (signed.error) return notAvailable();
  return new Response(null, { status: 303, headers: { ...privateHeaders, Location: signed.data.signedUrl } });
}
