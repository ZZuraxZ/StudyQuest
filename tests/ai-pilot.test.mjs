import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { confirmedSource, generateDraft } from '../scripts/ai-pilot.ts';
import { basisWebProvider } from '../src/lib/ai/basisweb.ts';
import { validateGeneration } from '../src/lib/ai/generation.ts';
import { createAiReview } from '../scripts/ai-review.ts';

const quote = 'Последовательность называется возрастающей';
const source = { title: 'Последовательности', pages: [{ page: 2, text: `${quote}, если каждый следующий член больше предыдущего.` }] };
const types = ['single_choice', 'single_choice', 'single_choice', 'single_choice', 'multiple_choice', 'multiple_choice', 'true_false', 'true_false', 'fill_blank', 'fill_blank'];
const response = () => ({ questions: types.map((type, index) => ({
  type, prompt: `Вопрос ${index + 1}`, explanation: 'Разбор', difficulty: 'easy',
  source: { pageStart: 2, pageEnd: 2, quote },
  options: [{ id: 'a', text: 'Первый' }, { id: 'b', text: 'Второй' }],
  correctAnswer: { single_choice: 'a', multiple_choice: ['a', 'b'], true_false: true, fill_blank: ['возрастающая'] }[type],
})) });

test('generation checks mix, unique questions, exact source and answer schema', () => {
  const raw = response();
  const validate = () => validateGeneration(raw, source, 'run', 'topic');
  assert.equal(validate().length, 10);
  raw.questions[0].source.pageStart = 1;
  assert.throws(validate, /source_mismatch/);
  raw.questions[0].source.pageStart = 2;
  raw.questions[0].source.quote = 'Выдуманная цитата';
  assert.throws(validate, /source_mismatch/);
  raw.questions[0].source.quote = quote;
  raw.questions[0].correctAnswer = 'missing';
  assert.throws(validate, /option IDs/);
  raw.questions[0].correctAnswer = 'a';
  raw.questions[0].prompt = raw.questions[1].prompt;
  assert.throws(validate, /duplicate_prompt/);
  raw.questions.shift();
  assert.throws(validate, /invalid_question_count/);
});

test('pilot verifies confirmed snapshot, caches drafts and enforces a concurrent request quota', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studyquest-ai-'));
  try {
    const pdf = '%PDF-1.4\nfixture';
    const documentId = createHash('sha256').update(pdf).digest('hex');
    const snapshot = { id: documentId, pageCount: 2, topics: [{ title: source.title, firstPage: 1, lastPage: 2 }] };
    const revision = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
    await mkdir(join(root, documentId));
    const original = join(root, documentId, 'original.pdf');
    await writeFile(original, pdf);
    await writeFile(join(root, documentId, `topics.confirmed.${revision}.json`), JSON.stringify(snapshot));
    const inputPath = join(root, 'input.json');
    await writeFile(inputPath, JSON.stringify({ documentId, revision, topic: 1, generation: 1, pages: source.pages }));
    const input = await confirmedSource(inputPath, root);
    let calls = 0;
    const provider = async () => { calls++; return response(); };
    const output = join(root, 'output');
    const results = await Promise.allSettled([generateDraft(input, provider, output, 1), generateDraft(input, provider, output, 1)]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    const saved = await generateDraft(input, provider, output, 1);
    assert.equal(saved.reused, true);
    assert.equal(JSON.parse(await readFile(saved.path, 'utf8')).status, 'needs_review');
    const review = await createAiReview(inputPath, saved.path, root);
    assert.equal(review.questions, 10);
    assert.match(review.html, /AI-черновик для проверки/);
    assert.match(review.html, /original\.pdf#page=2/);
    const reviewDraft = JSON.parse(await readFile(saved.path, 'utf8'));
    reviewDraft.questions[0].prompt = '<script>alert(1)</script>';
    await writeFile(saved.path, JSON.stringify(reviewDraft));
    const changed = await createAiReview(inputPath, saved.path, root);
    assert.notEqual(changed.fingerprint, review.fingerprint);
    assert.match(changed.html, /&lt;script&gt;/);
    assert.doesNotMatch(changed.html, /<script>/);
    await writeFile(original, pdf + 'tampered');
    await assert.rejects(createAiReview(inputPath, saved.path, root), /original_hash_mismatch/);
    reviewDraft.questions[0].source.quote = 'Выдуманная цитата';
    await writeFile(saved.path, JSON.stringify(reviewDraft));
    await assert.rejects(createAiReview(inputPath, saved.path, root), /source_mismatch/);
    await assert.rejects(generateDraft({ ...input, generation: 2 }, provider, output, 1), /pilot_quota_exhausted/);
    assert.equal(calls, 1);
    const rerun = await generateDraft({ ...input, generation: 2 }, provider, output, 2);
    assert.notEqual(rerun.path, saved.path);
    assert.equal(calls, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('BasisWeb adapter checks endpoint and posts bounded requests without sending a real request', async () => {
  const provider = basisWebProvider('https://api.basisweb.ru/v1/chat/completions', 'fake', async (url, request) => {
    assert.equal(url.hostname, 'api.basisweb.ru');
    assert.equal(request.redirect, 'error');
    const body = JSON.parse(request.body);
    assert.equal(body.model, 'claude-sonnet-5.5');
    assert.equal(body.max_tokens, 4096);
    assert.deepEqual(JSON.parse(body.messages[1].content), source);
    const fence = String.fromCharCode(96).repeat(3);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: fence + 'json\n' + JSON.stringify(response()) + '\n' + fence } }] });
  });
  assert.equal((await provider(source)).questions.length, 10);
  assert.throws(() => basisWebProvider('https://api.basisweb.ru.example.com/v1/chat/completions', 'fake'));
});
