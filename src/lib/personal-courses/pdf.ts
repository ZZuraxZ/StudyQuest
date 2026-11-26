export const MAX_PERSONAL_PDF_MIB = 50;
export const MAX_PERSONAL_PDF_BYTES = MAX_PERSONAL_PDF_MIB * 1024 * 1024;
export const PERSONAL_NOTES_BUCKET = "studyquest-personal-notes";
const PDF_TRAILER_BYTES = 2048;

export function personalPdfPath(ownerId: string, courseId: string) {
  return `${ownerId}/${courseId}/original.pdf`;
}

export function isPersonalPdf(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_PERSONAL_PDF_BYTES) return false;
  const decoder = new TextDecoder();
  return hasPdfMarkers(decoder.decode(bytes.subarray(0, 5)), decoder.decode(bytes.subarray(-PDF_TRAILER_BYTES)));
}

export async function isPersonalPdfFile(file: File) {
  if (!file.size || file.size > MAX_PERSONAL_PDF_BYTES ||
      !["application/pdf", "application/octet-stream", ""].includes(file.type)) return false;
  const [header, trailer] = await Promise.all([
    file.slice(0, 5).text(),
    file.slice(Math.max(0, file.size - PDF_TRAILER_BYTES)).text(),
  ]);
  return hasPdfMarkers(header, trailer);
}

function hasPdfMarkers(header: string, trailer: string) {
  return header === "%PDF-" && trailer.includes("%%EOF");
}
