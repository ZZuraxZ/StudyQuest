import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { confirmedSource, generateDraft } from '../scripts/ai-pilot.ts';
import { basisWebProvider, basisWebTranscriber } from '../src/lib/ai/basisweb.ts';
import { validateGeneration, validateModelGeneration } from '../src/lib/ai/generation.ts';
import { createAiReview } from '../scripts/ai-review.ts';
import { preparePersonalAiInput } from '../scripts/personal-ai-prepare.ts';
import { generatePersonalLesson, latestPersonalDraft } from '../src/lib/personal-courses/ai-pipeline.ts';

const quote = 'Последовательность называется возрастающей';
const source = { title: 'Последовательности', pages: [{ page: 2, text: `${quote}, если каждый следующий член больше предыдущего.` }] };
const types = ['single_choice', 'single_choice', 'single_choice', 'single_choice', 'multiple_choice', 'multiple_choice', 'true_false', 'true_false', 'fill_blank', 'fill_blank'];
const response = () => ({ questions: types.map((type, index) => ({
  type, prompt: `Вопрос ${index + 1}`, explanation: 'Разбор', difficulty: 'easy',
  source: { pageStart: 2, pageEnd: 2, quote },
  options: [{ id: 'a', text: 'Первый' }, { id: 'b', text: 'Второй' }],
  correctAnswer: { single_choice: 'a', multiple_choice: ['a', 'b'], true_false: true, fill_blank: ['возрастающая'] }[type],
})) });
const modelResponse = (startFragmentId = 'p2-f1', endFragmentId = startFragmentId) => ({
  questions: response().questions.map(question => ({
    ...question,
    options: question.options.map(option => option.text),
    prompt: question.type === 'fill_blank' ? question.prompt + ' _____' : question.prompt,
    correctAnswer: { single_choice: '0', multiple_choice: [0, '1'], true_false: true, fill_blank: ['возрастающая'] }[question.type],
    source: { startFragmentId, endFragmentId },
  })),
});

test('personal transcript is bound to the course, original PDF and confirmed topic', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studyquest-personal-ai-'));
  try {
    const courseId = 'fad06860-ac4a-4701-9423-55c7748e50d1';
    const pdf = '%PDF-1.4\n%%EOF';
    const sourceSha256 = createHash('sha256').update(pdf).digest('hex');
    const directory = join(root, courseId, 'queue', sourceSha256);
    await mkdir(directory, { recursive: true });
    const original = join(directory, 'original.pdf');
    await writeFile(original, pdf);
    const review = {
      course_id: courseId, source_sha256: sourceSha256, status: 'confirmed', page_count: 2,
      confirmed_topics: [
        { title: 'Введение', firstPage: 1, lastPage: 1 },
        { title: source.title, firstPage: 2, lastPage: 2 },
      ],
    };
    const transcript = { courseId, sourceSha256, topic: 2, generation: 1, pages: source.pages };
    const prepared = await preparePersonalAiInput(transcript, review, root);
    assert.deepEqual(await confirmedSource(prepared.inputPath, prepared.queueRoot), {
      documentId: sourceSha256, revision: prepared.revision, topic: 2, generation: 1, source,
    });
    assert.deepEqual(await preparePersonalAiInput(transcript, review, root), prepared);
    await assert.rejects(preparePersonalAiInput(transcript, { ...review, status: 'needs_review' }, root), /personal_topics_not_confirmed/);
    await assert.rejects(preparePersonalAiInput(transcript, { ...review, course_id: 'another-course' }, root), /transcript_source_mismatch/);
    await assert.rejects(preparePersonalAiInput({ ...transcript, topic: 1 }, review, root), /invalid_source_page/);
    await writeFile(original, pdf.replace('1.4', '1.7'));
    await assert.rejects(preparePersonalAiInput(transcript, review, root), /original_hash_mismatch/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('personal generation transcribes flagged pages once and shares the paid call budget', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studyquest-personal-generation-'));
  try {
    const courseId = 'fad06860-ac4a-4701-9423-55c7748e50d1';
    const pdf = '%PDF-1.4\n%%EOF';
    const id = createHash('sha256').update(pdf).digest('hex');
    const directory = join(root, courseId, 'queue', id);
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, 'original.pdf'), pdf);
    await writeFile(join(directory, 'page-1.json'), JSON.stringify({ page: 1, warnings: [], text: source.pages[0].text }));
    await writeFile(join(directory, 'page-2.json'), JSON.stringify({ page: 2, warnings: ['needs_ocr'], text: '' }));
    const review = {
      course_id: courseId, source_sha256: id, status: 'confirmed', page_count: 2, flagged_pages: [2],
      confirmed_topics: [{ title: source.title, firstPage: 1, lastPage: 2 }],
    };
    let recognized = 0, generated = 0, retried = 0;
    const options = {
      root, outputRoot: join(root, 'runs'), maxCalls: 3,
      async render(_original, page) { assert.equal(page, 2); return Buffer.from('image'); },
      async transcribe() { recognized++; return '[неразборчиво]\n' + source.pages[0].text; },
      async generate(input) {
        generated++;
        assert.deepEqual(input.pages, [{ page: 1, text: source.pages[0].text }, source.pages[0]]);
        return modelResponse('p1-f99', 'p2-f1');
      },
      async retrySourceReferences() {
        retried++;
        return modelResponse();
      },
    };
    const first = await generatePersonalLesson(review, 1, 1, options);
    assert.equal(first.questions.length, 10);
    assert.deepEqual(first.transcribedPages, [2]);
    assert.equal((await generatePersonalLesson(review, 1, 1, options)).reused, true);
    await assert.rejects(generatePersonalLesson(review, 1, 2, options), /pilot_quota_exhausted/);
    assert.deepEqual([recognized, generated, retried], [1, 1, 1]);
    const batches = [];
    const recovered = await generatePersonalLesson(review, 1, 2, {
      ...options,
      maxCalls: 8,
      async generate() { return { questions: [] }; },
      async generateByType(_source, type) {
        batches.push(type);
        return { questions: modelResponse().questions.filter(question => question.type === type) };
      },
    });
    assert.equal(recovered.questions.length, 10);
    assert.deepEqual(batches, ['single_choice', 'multiple_choice', 'true_false', 'fill_blank']);
    assert.deepEqual(await latestPersonalDraft(review, 1, options.outputRoot), { generation: 2, questions: recovered.questions });
    assert.equal(await latestPersonalDraft({ ...review, course_id: 'different-course' }, 1, options.outputRoot), null);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('BasisWeb OCR sends a private image and preserves plain text with formulas', async () => {
  const image = Buffer.from('test image');
  const transcribe = basisWebTranscriber('https://api.basisweb.ru/v1/chat/completions', 'fake', async (_url, request) => {
    const body = JSON.parse(request.body);
    assert.equal(body.messages[1].content[0].image_url.url, 'data:image/jpeg;base64,' + image.toString('base64'));
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: source.pages[0].text } }] });
  });
  assert.equal(await transcribe(image), source.pages[0].text);
});

test('model positions become server IDs and invalid or ambiguous answers are rejected', () => {
  const raw = modelResponse();
  const validate = () => validateModelGeneration(raw, source, 'run', 'topic');
  assert.equal(validate()[0].correctAnswer, 'opt1');
  assert.deepEqual(validate()[4].correctAnswer, ['opt1', 'opt2']);
  raw.questions[0].correctAnswer = '2';
  assert.throws(validate, /invalid_answer_index/);
  raw.questions[0].correctAnswer = 0;
  raw.questions[4].correctAnswer = [0, '0'];
  assert.throws(validate, /invalid_answer_index/);
  raw.questions[4].correctAnswer = [0, 1];
  raw.questions[9].prompt += ' и _____';
  assert.throws(validate, /invalid_blank_count/);
});

test('model selects existing fragment ranges and the server preserves the source order', () => {
  const text = 'Первая формула: y = ρ·sin φ.\nВторая формула: x = ρ·cos φ.';
  const input = { ...source, pages: [{ page: 2, text }, { page: 3, text }] };
  const raw = modelResponse('p2-f1', 'p2-f2');
  Object.assign(raw.questions[0].source, { quote: 'Подменённая цитата', pageStart: 7 });
  const [question] = validateModelGeneration(raw, input, 'run', 'topic');
  assert.deepEqual(question.source, { fragmentId: 'topic:p2-f1:p2-f2', pageStart: 2, pageEnd: 2, quote: text });
  assert.deepEqual(validateModelGeneration(modelResponse('p2-f2', 'p2-f1'), input, 'run', 'topic')[0].source, question.source);
  const across = validateModelGeneration(modelResponse('p2-f1', 'p3-f1'), input, 'run', 'topic');
  assert.equal(across[0].source.pageEnd, 3);
  assert.match(across[0].source.quote, /\n\[…]\n/);
  assert.equal(validateGeneration({ questions: across }, input, 'run', 'topic')[0].source.pageEnd, 3);
  across[0].source.quote = across[0].source.quote.replace('Вторая формула', 'Выдуманный фрагмент') + '\nВыдуманный фрагмент';
  assert.throws(() => validateGeneration({ questions: across }, input, 'run', 'topic'), /source_mismatch/);
  for (const [start, end] of [['p2-f1', 'p2-f99']]) {
    assert.throws(() => validateModelGeneration(modelResponse(start, end), input, 'run', 'topic'), /invalid_source_fragments/);
  }
  raw.questions[0].source = response().questions[0].source;
  assert.throws(() => validateModelGeneration(raw, input, 'run', 'topic'), /invalid_source_fragments/);
});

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
    const provider = async () => { calls++; return modelResponse(); };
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
    assert.deepEqual(JSON.parse(body.messages[1].content), {
      title: source.title,
      pages: [{ page: 2, fragments: [{ id: 'p2-f1', text: source.pages[0].text }] }],
    });
    const fence = String.fromCharCode(96).repeat(3);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: fence + 'json\n' + JSON.stringify(modelResponse()) + '\n' + fence } }] });
  });
  assert.equal((await provider(source)).questions.length, 10);
  assert.throws(() => basisWebProvider('https://api.basisweb.ru.example.com/v1/chat/completions', 'fake'));
});
