import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reviewStructure, validateTopics } from '../scripts/pdf-topics.ts';
import { formatPersonalTopics, parsePersonalTopics } from '../src/lib/personal-courses/topic-editor.ts';

test('personal topic editor keeps complete, ordered page ranges', () => {
  const topics = parsePersonalTopics('1 Введение\n2–3 Комплексные числа', 3);
  assert.equal(formatPersonalTopics(topics), '1 Введение\n2-3 Комплексные числа');
  assert.throws(() => parsePersonalTopics('2-3 Последующие страницы\n1 Введение', 3), /out_of_order_topics/);
  assert.throws(() => parsePersonalTopics('1-2 Первая тема\n2-3 Вторая тема', 3), /overlapping_pages/);
  assert.throws(() => parsePersonalTopics('1-2 Первая тема', 3), /unassigned_pages/);
});

test('PDF structure proposes boundaries, preserves review warnings and confirms edited order', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studyquest-topics-'));
  const id = 'a'.repeat(64);
  const directory = join(root, id);
  const write = (file, data) => writeFile(join(directory, file), JSON.stringify(data));
  try {
    await mkdir(directory);
    await write('job.json', { id, pages: 3, completed: 2, status: 'queued' });
    await assert.rejects(reviewStructure('draft', id, root), /extraction_incomplete/);
    await write('job.json', { id, pages: 3, completed: 3, status: 'needs_review' });
    await write('page-1.json', { page: 1, text: 'Введение', warnings: [] });
    await write('page-2.json', { page: 2, text: 'Глава 2. Ряды\nУчебный текст', warnings: [] });
    await write('page-3.json', { page: 3, text: '', warnings: ['needs_ocr'] });

    const created = await reviewStructure('draft', id, root);
    const draft = JSON.parse(await readFile(created.path, 'utf8'));
    assert.deepEqual(draft.candidatePages, [2]);
    assert.deepEqual(draft.flaggedPages, [{ page: 3, warnings: ['needs_ocr'] }]);
    assert.deepEqual(draft.topics.map(({ firstPage, lastPage }) => [firstPage, lastPage]), [[1, 1], [2, 3]]);
    await assert.rejects(reviewStructure('draft', id, root), { code: 'EEXIST' });
    await assert.rejects(reviewStructure('confirm', id, root), /text_issues_unacknowledged/);

    draft.acknowledgeTextIssues = true;
    draft.topics = [
      { title: 'Ряды', firstPage: 2, lastPage: 2 },
      { title: 'Продолжение', firstPage: 3, lastPage: 3 },
      { title: 'Введение', firstPage: 1, lastPage: 1 },
    ];
    await write('topics.draft.json', draft);
    const confirmed = await reviewStructure('confirm', id, root);
    assert.deepEqual(await reviewStructure('confirm', id, root), confirmed);
    assert.deepEqual(JSON.parse(await readFile(confirmed.path, 'utf8')).topics, draft.topics);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('PDF structure rejects lost, overlapping and out-of-range pages', () => {
  const topic = { title: 'Тема', firstPage: 1, lastPage: 2 };
  assert.throws(() => validateTopics([topic], 3), /unassigned_pages/);
  assert.throws(() => validateTopics([topic, { ...topic, firstPage: 2, lastPage: 3 }], 3), /overlapping_pages/);
  assert.throws(() => validateTopics([{ ...topic, lastPage: 4 }], 3), /invalid_page/);
});
