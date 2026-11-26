import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { confirmedSource } from './ai-pilot.ts';
import { checkPdf, MAX_BYTES, QUEUE_ROOT } from './pdf-queue.ts';
import { renderLessonReview } from './catalog-review.ts';
import { record, validateGeneration } from '../src/lib/ai/generation.ts';

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export async function createAiReview(inputPath: string, draftPath: string, root = QUEUE_ROOT) {
  const input = await confirmedSource(inputPath, root);
  const { documentId, revision, topic, generation, source } = input;
  if ((await stat(draftPath)).size > 512_000) throw new Error('draft_too_large');
  const draft = record(JSON.parse(await readFile(draftPath, 'utf8')));
  if (draft.status !== 'needs_review' || draft.documentId !== documentId || draft.revision !== revision ||
      draft.topic !== topic || draft.generation !== generation || draft.sourceHash !== digest(source)) {
    throw new Error('draft_source_mismatch');
  }
  const topicId = `${documentId}:${revision}:${topic}`;
  const questions = validateGeneration(draft, source, digest(draft), topicId);
  const original = join(root, documentId, 'original.pdf');
  if ((await stat(original)).size > MAX_BYTES || checkPdf(await readFile(original)) !== documentId) {
    throw new Error('original_hash_mismatch');
  }
  const fingerprint = digest({ source, questions });
  const html = renderLessonReview(source.title, original, fingerprint, questions);
  const path = resolve('.local/ai-pilot', `review-${fingerprint}.html`);
  return { html, path, fingerprint, questions: questions.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [input, draft, personalQueue, extra] = process.argv.slice(2);
  if (!input || !draft || extra) {
    console.error('Usage: node scripts/ai-review.ts input.json draft.json [queue-root]');
    process.exitCode = 1;
  } else {
    try {
      const { html, ...summary } = await createAiReview(input, draft, personalQueue ? resolve(personalQueue) : QUEUE_ROOT);
      await mkdir(dirname(summary.path), { recursive: true, mode: 0o700 });
      try {
        await writeFile(summary.path, html, { flag: 'wx', mode: 0o600 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || await readFile(summary.path, 'utf8') !== html) throw error;
      }
      console.log(JSON.stringify(summary));
    } catch {
      console.error('AI review failed. Check the draft, source input and original PDF.');
      process.exitCode = 1;
    }
  }
}
