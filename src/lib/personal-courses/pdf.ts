export const MAX_PERSONAL_PDF_BYTES = 3 * 1024 * 1024;

export function isPersonalPdf(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_PERSONAL_PDF_BYTES) return false;
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-" &&
    buffer.subarray(-2048).includes("%%EOF");
}
