import { createHash } from 'node:crypto';
import { mkdir, readFile, rmdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BASISWEB_MODEL, basisWebProvider, OUTPUT_TOKENS } from '../src/lib/ai/basisweb.ts';
import { PROMPT_VERSION, record, validateModelGeneration, validateSource, type LessonSource } from '../src/lib/ai/generation.ts';
import { atomicJson, MAX_PAGES, QUEUE_ROOT } from './pdf-queue.ts';
import { validateTopics } from './pdf-topics.ts';

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function localJson(path: string, maxBytes: number): Promise<unknown> {
  if ((await stat(path)).size > maxBytes) throw new Error('local_input_too_large');
  return JSON.parse(await readFile(path, 'utf8')) as unknown;
}

export async function confirmedSource(file: string, root = QUEUE_ROOT) {
  const input = record(await localJson(file, 100_000));
  const { documentId, revision, topic, generation } = input;
  if (typeof documentId !== 'string' || !/^[a-f0-9]{64}$/u.test(documentId) ||
      typeof revision !== 'string' || !/^[a-f0-9]{64}$/u.test(revision) ||
      typeof topic !== 'number' || !Number.isSafeInteger(topic) || topic < 1 ||
      typeof generation !== 'number' || !Number.isSafeInteger(generation) || generation < 1) throw new Error('invalid_request');
  const snapshot = record(await localJson(join(root, documentId, `topics.confirmed.${revision}.json`), 250_000));
  const { pageCount } = snapshot;
  if (snapshot.id !== documentId || digest(snapshot) !== revision ||
      typeof pageCount !== 'number' || !Number.isInteger(pageCount) || pageCount < 1 || pageCount > MAX_PAGES) {
    throw new Error('invalid_snapshot');
  }
  const selected = validateTopics(snapshot.topics, pageCount)[topic - 1];
  if (!selected) throw new Error('unknown_topic');
  const source = validateSource(input.pages, selected.firstPage, selected.lastPage, selected.title);
  return { documentId, revision, topic, generation, source };
}

export async function generateDraft(
  input: Awaited<ReturnType<typeof confirmedSource>>,
  provider: (source: LessonSource) => Promise<unknown>,
  outputRoot: string,
  maxCalls: number,
  retryValidation?: (source: LessonSource, reason: 'sources' | 'count') => Promise<unknown>,
) {
  assertCallLimit(maxCalls);
  const { documentId, revision, topic, generation, source } = input;
  const topicId = `${documentId}:${revision}:${topic}`;
  const metadata = { documentId, revision, topic, generation, promptVersion: PROMPT_VERSION, model: BASISWEB_MODEL };
  const runId = digest(metadata);
  const sourceHash = digest(source);
  const runs = join(outputRoot, 'runs');
  await mkdir(runs, { recursive: true });
  const directory = join(runs, runId);
  const path = join(directory, 'draft.json');

  try {
    const saved = record(await localJson(path, 512_000));
    if (saved.sourceHash !== sourceHash) throw new Error('generation_source_changed');
    return { path, reused: true };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  await mkdir(directory);
  try {
    await reserveBasisWebCall(outputRoot, maxCalls);
  } catch (error) {
    await rmdir(directory);
    throw error;
  }
  let raw = await provider(source);
  let questions;
  try {
    try {
      questions = validateModelGeneration(raw, source, runId, topicId);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const reason = message === 'invalid_source_fragments' ? 'sources'
        : ['invalid_question_count', 'invalid_question_mix'].includes(message) ? 'count' : undefined;
      if (!retryValidation || !reason) throw error;
      raw = await retryValidation(source, reason);
      questions = validateModelGeneration(raw, source, runId, topicId);
    }
  } catch (error) {
    await atomicJson(join(directory, 'rejected.json'), { ...metadata, sourceHash, status: 'rejected', response: raw });
    throw error;
  }
  await atomicJson(path, { ...metadata, sourceHash, status: 'needs_review', questions });
  return { path, reused: false };
}

function assertCallLimit(maxCalls: number) {
  if (!Number.isInteger(maxCalls) || maxCalls < 1 || maxCalls > 50) throw new Error('invalid_call_limit');
}

export async function reserveBasisWebCall(outputRoot: string, maxCalls: number) {
  assertCallLimit(maxCalls);
  const budget = join(outputRoot, 'budget');
  await mkdir(budget, { recursive: true });
  for (let slot = 1; slot <= maxCalls; slot++) {
    try {
      await mkdir(join(budget, String(slot)));
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  throw new Error('pilot_quota_exhausted');
}

async function main() {
  const [mode, inputFile, personalQueue, extra] = process.argv.slice(2);
  if (extra || !inputFile || !['prepare', 'generate'].includes(mode)) throw new Error('usage');
  const input = await confirmedSource(resolve(inputFile), personalQueue ? resolve(personalQueue) : QUEUE_ROOT);
  if (mode === 'prepare') {
    console.log(JSON.stringify({ topic: input.topic, generation: input.generation, pages: input.source.pages.map(page => page.page), outputTokenLimit: OUTPUT_TOKENS }));
    return;
  }
  if (process.env.BASISWEB_PILOT_APPROVED !== 'true') throw new Error('pilot_disabled');
  const provider = basisWebProvider(process.env.BASISWEB_CHAT_ENDPOINT ?? '', process.env.BASISWEB_API_KEY ?? '');
  console.log(JSON.stringify(await generateDraft(input, provider, resolve('.local/ai-pilot'), Number(process.env.BASISWEB_PILOT_MAX_CALLS))));
}

const publicErrorCodes = new Set([
  'usage', 'pilot_disabled', 'invalid_provider_config', 'invalid_call_limit', 'pilot_quota_exhausted',
  'generation_source_changed', 'invalid_request', 'invalid_snapshot', 'unknown_topic', 'invalid_source_pages',
  'invalid_source_page', 'source_too_large', 'local_input_too_large', 'invalid_object', 'invalid_provider_response',
  'provider_response_too_large', 'output_token_limit', 'incomplete_generation', 'invalid_model_json',
  'invalid_question_count', 'invalid_source_fragments', 'duplicate_prompt', 'invalid_question_mix',
  'invalid_blank_count', 'invalid_model_options', 'invalid_answer_index',
]);

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : '';
    const code = publicErrorCodes.has(message) || /^provider_http_[1-5]\d\d$/u.test(message) ? message : 'pilot_failed';
    console.error(`AI pilot failed (${code}).`);
    process.exitCode = 1;
  });
}
