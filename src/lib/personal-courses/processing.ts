import "server-only";

export function canProcessPersonalPdf() {
  return process.env.STUDYQUEST_PERSONAL_PDF_PROCESSING === "true" &&
    !process.env.VERCEL && Boolean(process.env.SUPABASE_SECRET_KEY);
}
