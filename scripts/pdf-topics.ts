import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { atomicJson, MAX_PAGES, QUEUE_ROOT } from './pdf-queue.ts';

import { validateTopics, proposeTopics } from '../src/lib/learning/topic-structure.ts';
export { validateTopics } from '../src/lib/learning/topic-structure.ts';

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid_structure');
  return value as Record<string, unknown>;
}

function pageNumber(value: unknown, limit: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > limit) throw new Error('invalid_page');
  return value;
}

export async function reviewStructure(command: 'draft' | 'confirm', id: string, root = QUEUE_ROOT) {
  if (!/^[a-f0-9]{64}$/u.test(id)) throw new Error('invalid_id');
  const directory = join(root, id);
  const job = object(JSON.parse(await readFile(join(directory, 'job.json'), 'utf8')));
  const pageCount = pageNumber(job.pages, MAX_PAGES);
  if (job.id !== id || job.completed !== pageCount || !['ready', 'needs_review'].includes(String(job.status))) throw new Error('extraction_incomplete');
  const pages = [];
  for (let page = 1; page <= pageCount; page++) {
    const result = object(JSON.parse(await readFile(join(directory, `page-${page}.json`), 'utf8')));
    if (result.page !== page || typeof result.text !== 'string' || !Array.isArray(result.warnings) ||
        !result.warnings.every(warning => warning === 'needs_ocr' || warning === 'encoding')) throw new Error('invalid_page_result');
    pages.push({ page, text: result.text, warnings: result.warnings as string[] });
  }
  const { topics, candidates } = proposeTopics(pages);
  const source = {
    id,
    pageCount,
    candidatePages: candidates,
    flaggedPages: pages.filter(page => page.warnings.length).map(({ page, warnings }) => ({ page, warnings })),
  };
  const draftPath = join(directory, 'topics.draft.json');
  if (command === 'draft') {
    await writeFile(draftPath, JSON.stringify({ ...source, acknowledgeTextIssues: false, topics }, null, 2), { flag: 'wx', mode: 0o600 });
    return { path: draftPath, proposedTopics: topics.length, flaggedPages: source.flaggedPages.length };
  }

  const draft = object(JSON.parse(await readFile(draftPath, 'utf8')));
  if (draft.id !== id || draft.pageCount !== pageCount) throw new Error('draft_source_mismatch');
  if (source.flaggedPages.length && draft.acknowledgeTextIssues !== true) throw new Error('text_issues_unacknowledged');
  const confirmed = { ...source, topics: validateTopics(draft.topics, pageCount) };
  const revision = createHash('sha256').update(JSON.stringify(confirmed)).digest('hex');
  const path = join(directory, `topics.confirmed.${revision}.json`);
  await atomicJson(path, confirmed);
  return { path, revision, confirmedTopics: confirmed.topics.length, flaggedPages: source.flaggedPages.length };
}
