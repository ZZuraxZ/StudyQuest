import { mkdir, readFile, writeFile, rename, open, unlink, readdir, stat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const QUEUE_ROOT = resolve('.local/pdf-queue');
export const MAX_BYTES = 50 * 1024 * 1024;
export const MAX_PAGES = 300;
const VERSION = 'pdfjs-text-v1';
type Job = { id: string; version: string; status: 'queued' | 'processing' | 'needs_review' | 'ready' | 'failed'; pages: number; completed: number; flagged: number; attempts: number; uploaded: boolean; elapsedMs: number; peakRssBytes: number; error: string | null };
export async function atomicJson(path: string, value: unknown) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(value), { mode: 0o600 });
  await rename(temporary, path);
}
export function checkPdf(bytes: Uint8Array) {
  if (bytes.length === 0 || bytes.length > MAX_BYTES || Buffer.from(bytes.subarray(0, 5)).toString() !== '%PDF-') throw new Error('invalid_pdf');
  return createHash('sha256').update(bytes).digest('hex');
}
export function pageQuality(text: string) {
  const warnings: string[] = [];
  if (text.trim().length < 40) warnings.push('needs_ocr');
  if (text.includes('\ufffd')) warnings.push('encoding');
  return warnings;
}
function validateJob(value: unknown, id: string): Job {
  const j = value as Job;
  if (!j || j.id !== id || j.version !== VERSION || !['queued','processing','needs_review','ready','failed'].includes(j.status) || !Number.isInteger(j.pages) || !Number.isInteger(j.completed) || j.completed < 0 || j.completed > j.pages || j.pages > MAX_PAGES || !Number.isInteger(j.attempts)) throw new Error('invalid_checkpoint');
  return j;
}
export async function enqueue(file: string, root = QUEUE_ROOT) {
  if ((await stat(file)).size > MAX_BYTES) throw new Error('invalid_pdf');
  const bytes = await readFile(file);
  const id = checkPdf(bytes);
  const directory = join(root, id);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  // Exclusive creation prevents two producers from overwriting a checkpoint.
  const original = await open(join(directory, 'original.pdf'), 'wx', 0o600).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e; return null; });
  if (original) { try { await original.writeFile(bytes); } finally { await original.close(); } }
  const state = join(directory, 'job.json');
  try { return validateJob(JSON.parse(await readFile(state, 'utf8')), id); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  const job: Job = { id, version: VERSION, status: 'queued', pages: 0, completed: 0, flagged: 0, attempts: 0, uploaded: false, elapsedMs: 0, peakRssBytes: 0, error: null };
  const handle = await open(state, 'wx', 0o600).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e; return null; });
  if (handle) { try { await handle.writeFile(JSON.stringify(job)); } finally { await handle.close(); } }
  return validateJob(JSON.parse(await readFile(state, 'utf8')), id);
}
async function upload(id: string, bytes: Buffer) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('missing_server_credentials');
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const storage = client.storage.from('studyquest-notes');
  const path = `processing/${id}.pdf`;
  const existing = await storage.download(path);
  if (existing.error) {
    const result = await storage.upload(path, bytes, { contentType: 'application/pdf', upsert: false });
    if (result.error) throw new Error('upload_failed');
  }
  const result = await storage.download(path);
  if (!result.data || checkPdf(Buffer.from(await result.data.arrayBuffer())) !== id) throw new Error('upload_verification_failed');
}
export async function work(root = QUEUE_ROOT, maxPages = 10, localOnly = false) {
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > MAX_PAGES) throw new Error('invalid_batch');
  await mkdir(root, { recursive: true, mode: 0o700 });
  // OS PID distinguishes a crashed worker from a live worker; never steal a live lock.
  const lockPath = join(root, 'worker.lock');
  try {
    const pid = Number(await readFile(lockPath, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('invalid_lock');
    try { process.kill(pid, 0); throw new Error('worker_busy'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ESRCH') throw e; }
    await unlink(lockPath);
  } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  const lock = await open(lockPath, 'wx', 0o600);
  try {
    await lock.writeFile(String(process.pid));
    for (const id of (await readdir(root)).filter(id => /^[a-f0-9]{64}$/.test(id)).sort()) {
      const directory = join(root, id), state = join(directory, 'job.json');
      const job = validateJob(JSON.parse(await readFile(state, 'utf8')), id);
      if (['ready', 'needs_review', 'failed'].includes(job.status)) continue;
      const started = performance.now();
      job.attempts++; job.status = 'processing';
      await atomicJson(state, job);
      let pdf: Awaited<ReturnType<typeof import('pdfjs-dist/legacy/build/pdf.mjs')['getDocument']>['promise']> | undefined;
      let loading: ReturnType<typeof import('pdfjs-dist/legacy/build/pdf.mjs')['getDocument']> | undefined;
      try {
        const bytes = await readFile(join(directory, 'original.pdf'));
        if (checkPdf(bytes) !== id) throw new Error('hash_mismatch');
        const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
        loading = getDocument({ data: new Uint8Array(bytes), verbosity: 0, useSystemFonts: false, stopAtErrors: true });
        pdf = await loading.promise;
        if (pdf.numPages > MAX_PAGES) throw new Error('page_limit');
        job.pages = pdf.numPages;
        if (!job.uploaded && !localOnly) { await upload(id, bytes); job.uploaded = true; }
        const end = Math.min(job.pages, job.completed + maxPages);
        while (job.completed < end) {
          const pageNumber = job.completed + 1;
          const page = await pdf.getPage(pageNumber);
          const content = await page.getTextContent();
          const blocks = content.items.filter(item => 'str' in item).map(item => ({ text: item.str, transform: item.transform, width: item.width, height: item.height, endOfLine: item.hasEOL }));
          const text = blocks.map(b => b.text + (b.endOfLine ? '\n' : ' ')).join('');
          const warnings = pageQuality(text);
          await atomicJson(join(directory, `page-${pageNumber}.json`), { page: pageNumber, text, blocks, warnings });
          job.completed++; if (warnings.length) job.flagged++;
          job.peakRssBytes = Math.max(job.peakRssBytes, process.memoryUsage().rss);
          await atomicJson(state, job); page.cleanup();
        }
        job.status = job.completed === job.pages ? (job.flagged ? 'needs_review' : 'ready') : 'queued';
        job.error = null;
      } catch { job.status = 'failed'; job.error = 'processing_failed'; }
      finally { await loading?.destroy(); job.elapsedMs += Math.round(performance.now() - started); await atomicJson(state, job); }
      return job;
    }
    return null;
  } finally { await lock.close(); await unlink(lockPath); }
}
async function main() {
  const [command, value, mode] = process.argv.slice(2);
  if (command === 'enqueue' && value) console.log(JSON.stringify(await enqueue(resolve(value))));
  else if (command === 'work') {
    // PDF parsers can emit document contents in warnings; keep their output private.
    const originalLog = console.log, originalWarn = console.warn;
    let result;
    try { console.log = () => {}; console.warn = () => {}; result = await work(QUEUE_ROOT, value ? Number(value) : 10, mode === '--local-only'); }
    finally { console.log = originalLog; console.warn = originalWarn; }
    console.log(JSON.stringify(result));
  } else if ((command === 'draft' || command === 'confirm') && value) {
    const { reviewStructure } = await import('./pdf-topics.ts');
    console.log(JSON.stringify(await reviewStructure(command, value)));
  } else if (command === 'status') {
    for (const id of (await readdir(QUEUE_ROOT)).filter(id => /^[a-f0-9]{64}$/.test(id))) console.log(JSON.stringify(validateJob(JSON.parse(await readFile(join(QUEUE_ROOT, id, 'job.json'), 'utf8')), id)));
  } else if (command === 'retry' && value && /^[a-f0-9]{64}$/.test(value)) {
    // Retry is an offline administrative operation; do not race a worker.
    try { await stat(join(QUEUE_ROOT, 'worker.lock')); throw new Error('worker_busy'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
    const state = join(QUEUE_ROOT, value, 'job.json');
    const job = validateJob(JSON.parse(await readFile(state, 'utf8')), value);
    if (job.status !== 'failed' || job.attempts >= 3) throw new Error('retry_limit');
    job.status = 'queued'; job.error = null; await atomicJson(state, job);
    console.log(JSON.stringify(job));
  } else throw new Error('usage');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch(() => { console.error('PDF queue failed. Check command, local checkpoint and server credentials.'); process.exitCode = 1; });
