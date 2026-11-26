import { getPersonalPilot } from "@/lib/personal-courses/pilot";
import { basisWebProvider, basisWebTranscriber } from "@/lib/ai/basisweb";
import { generatePersonalLesson } from "@/lib/personal-courses/ai-pipeline";
import { isUuid } from "@/lib/learning/lesson-state";

export const runtime = "nodejs";

const noStore = { "Cache-Control": "private, no-store" };
const error = (code: string, status: number) => Response.json({ error: code }, { status, headers: noStore });

async function readOptions(request: Request): Promise<{ topic: number; generation: number } | null> {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  try {
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 4096) return null;
      chunks.push(value);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || body.allowProvider !== true ||
        !Number.isSafeInteger(body.topic) || body.topic < 1 ||
        !Number.isSafeInteger(body.generation) || body.generation < 1) return null;
    return { topic: body.topic, generation: body.generation };
  } catch {
    return null;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  if (process.env.STUDYQUEST_PERSONAL_AI_API !== "true" || process.env.BASISWEB_PILOT_APPROVED !== "true") {
    return error("generation_unavailable", 404);
  }
  const { courseId } = await params;
  const origin = request.headers.get("origin");
  if (!isUuid(courseId) || (origin !== null && origin !== new URL(process.env.APP_URL ?? request.url).origin)) {
    return error("generation_unavailable", 404);
  }
  const pilot = await getPersonalPilot();
  if (!pilot) return error("generation_unavailable", 404);
  const course = await pilot.client.from("personal_courses").select("id")
    .eq("id", courseId).eq("owner_id", pilot.user.id).maybeSingle();
  if (course.error || !course.data) return error("generation_unavailable", 404);

  const input = await readOptions(request);
  if (!input) return error("invalid_generation_request", 400);
  const review = await pilot.client.from("personal_pdf_reviews")
    .select("course_id, status, source_sha256, page_count, flagged_pages, confirmed_topics")
    .eq("course_id", courseId).maybeSingle();
  if (review.error || review.data?.status !== "confirmed") return error("personal_topics_not_confirmed", 409);

  try {
    const endpoint = process.env.BASISWEB_CHAT_ENDPOINT ?? "";
    const key = process.env.BASISWEB_API_KEY ?? "";
    const generate = basisWebProvider(endpoint, key);
    const result = await generatePersonalLesson(review.data, input.topic, input.generation, {
      transcribe: basisWebTranscriber(endpoint, key),
      generate,
      retrySourceReferences: source => generate(source, "sources"),
      generateByType: generate,
      maxCalls: Number(process.env.BASISWEB_PILOT_MAX_CALLS),
    });
    return Response.json(result, { headers: noStore });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "";
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === "EEXIST" || message === "generation_source_changed") return error("generation_conflict", 409);
    if (code === "ENOENT") return error("local_pdf_not_processed", 409);
    if (message === "pilot_quota_exhausted") return error(message, 429);
    if (["unknown_topic", "topic_too_large", "source_too_large"].includes(message)) return error(message, 422);
    if (["invalid_ocr_text", "pdf_render_failed", "invalid_model_json", "invalid_source_fragments", "invalid_answer_index",
      "invalid_blank_count", "invalid_question_count", "invalid_question_mix", "invalid_model_options", "output_token_limit"].includes(message)) {
      return error(message, 502);
    }
    if (/^provider_http_[1-5]\d\d$/u.test(message)) return error(message, 502);
    return error("generation_failed", 502);
  }
}
