import "server-only";

export function personalGenerationEnabled() {
  return process.env.STUDYQUEST_PERSONAL_AI_API === "true" &&
    process.env.BASISWEB_PILOT_APPROVED === "true" &&
    (!process.env.VERCEL || Boolean(process.env.SUPABASE_SECRET_KEY && process.env.BASISWEB_API_KEY));
}
