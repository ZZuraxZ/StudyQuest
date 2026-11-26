import { isUuid } from "@/lib/learning/lesson-state";
import { isPersonalPdf, MAX_PERSONAL_PDF_BYTES } from "@/lib/personal-courses/pdf";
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

export async function POST(request: Request, context: Context) {
  const origin = process.env.APP_URL;
  if (!origin || request.headers.get("origin") !== new URL(origin).origin) return notAvailable();
  const course = await openCourse(context);
  if (!course) return notAvailable();

  const redirect = (status: string) => new Response(null, {
    status: 303,
    headers: { ...privateHeaders, Location: `/personal-courses?status=${status}` },
  });
  const length = Number(request.headers.get("content-length"));
  const contentType = request.headers.get("content-type");
  if (!Number.isSafeInteger(length) || length < 1 || length > MAX_PERSONAL_PDF_BYTES + 16_384 ||
      !contentType?.startsWith("multipart/form-data;")) return redirect("invalid-pdf");

  const form = await request.formData().catch(() => null);
  const pdf = form?.get("pdf");
  if (!(pdf instanceof File) || pdf.size > MAX_PERSONAL_PDF_BYTES ||
      (pdf.type !== "application/pdf" && pdf.type !== "application/octet-stream")) return redirect("invalid-pdf");
  const bytes = await pdf.arrayBuffer();
  if (!isPersonalPdf(new Uint8Array(bytes))) return redirect("invalid-pdf");

  const result = await course.bucket.upload(course.path, bytes, { contentType: "application/pdf", upsert: false });
  return redirect(result.error ? "upload-failed" : "uploaded");
}
