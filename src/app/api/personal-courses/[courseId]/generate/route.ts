import { getPersonalPilot } from "@/lib/personal-courses/pilot";
import { basisWebProvider, basisWebTranscriber } from "@/lib/ai/basisweb";
import { generatePersonalLesson, latestPersonalDraft } from "@/lib/personal-courses/ai-pipeline";
import { isUuid } from "@/lib/learning/lesson-state";
import { generateCloudDraft, loadCloudDraft } from "@/lib/personal-courses/cloud-generation";
import { personalGenerationEnabled } from "@/lib/personal-courses/generation-config";

export const runtime = "nodejs";
export const maxDuration = 300;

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

type Context = { params: Promise<{ courseId: string }> };

async function ownedPilot({ params }: Context) {
  if (!personalGenerationEnabled()) {
    return null;
  }
  const { courseId } = await params;
  if (!isUuid(courseId)) return null;
  const pilot = await getPersonalPilot();
  if (!pilot) return null;
  const course = await pilot.client.from("personal_courses").select("id")
    .eq("id", courseId).eq("owner_id", pilot.user.id).maybeSingle();
  return course.error || !course.data ? null : { client: pilot.client, courseId, ownerId: pilot.user.id };
}

async function confirmedReview(pilot: NonNullable<Awaited<ReturnType<typeof ownedPilot>>>) {
  const review = await pilot.client.from("personal_pdf_reviews")
    .select("course_id, status, source_sha256, page_count, flagged_pages, confirmed_topics")
    .eq("course_id", pilot.courseId).maybeSingle();
  return review.error || review.data?.status !== "confirmed" ? null : review.data;
}

export async function GET(request: Request, context: Context) {
  const pilot = await ownedPilot(context);
  if (!pilot) return error("generation_unavailable", 404);
  const topic = Number(new URL(request.url).searchParams.get("topic"));
  if (!Number.isSafeInteger(topic) || topic < 1) return error("invalid_generation_request", 400);
  const review = await confirmedReview(pilot);
  if (!review) return error("personal_topics_not_confirmed", 409);
  try {
    const draft = process.env.VERCEL
      ? await loadCloudDraft(pilot.client, review, topic) : await latestPersonalDraft(review, topic);
    return Response.json({ draft }, { headers: noStore });
  } catch {
    return error("draft_unavailable", 500);
  }
}

export async function POST(request: Request, context: Context) {
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== new URL(process.env.APP_URL ?? request.url).origin) {
    return error("generation_unavailable", 404);
  }
  const pilot = await ownedPilot(context);
  if (!pilot) return error("generation_unavailable", 404);
  const input = await readOptions(request);
  if (!input) return error("invalid_generation_request", 400);
  const review = await confirmedReview(pilot);
  if (!review) return error("personal_topics_not_confirmed", 409);

  try {
    if (process.env.VERCEL) {
      const result = await generateCloudDraft(pilot.client, pilot.ownerId, review, input.topic, input.generation);
      return Response.json({ ...result, status: "needs_review" }, { headers: noStore });
    }
    const endpoint = process.env.BASISWEB_CHAT_ENDPOINT ?? "";
    const key = process.env.BASISWEB_API_KEY ?? "";
    const generate = basisWebProvider(endpoint, key);
    const result = await generatePersonalLesson(review, input.topic, input.generation, {
      transcribe: basisWebTranscriber(endpoint, key),
      generate,
      retrySourceReferences: source => generate(source, "sources"),
      generateByType: generate,
      maxCalls: Number(process.env.BASISWEB_PILOT_MAX_CALLS),
    });
    return Response.json({ ...result, generation: input.generation }, { headers: noStore });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "";
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === "EEXIST" || message === "generation_source_changed") return error("generation_conflict", 409);
    if (code === "ENOENT") return error("local_pdf_not_processed", 409);
    if (message === "pilot_quota_exhausted") return error(message, 429);
    if (["unknown_topic", "topic_too_large", "source_too_large", "invalid_generation_request", "original_hash_mismatch"].includes(message)) return error(message, 422);
    if (["invalid_ocr_text", "pdf_render_failed", "pdf_read_failed", "budget_unavailable", "original_unavailable", "invalid_model_json", "invalid_source_fragments", "invalid_answer_index",
      "invalid_blank_count", "invalid_question_count", "invalid_question_mix", "invalid_model_options", "output_token_limit"].includes(message)) {
      return error(message, 502);
    }
    if (/^provider_http_[1-5]\d\d$/u.test(message)) return error(message, 502);
    return error("generation_failed", 502);
  }
}
