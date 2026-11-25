import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { enqueue, work, checkPdf, pageQuality } from '../scripts/pdf-queue.ts';

function fixture() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << >> >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << >> >>'];
  let s = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((o,i) => { offsets.push(s.length); s += `${i+1} 0 obj\n${o}\nendobj\n`; });
  const start = s.length;
  s += 'xref\n0 5\n0000000000 65535 f \n';
  for (const n of offsets.slice(1)) s += `${String(n).padStart(10,'0')} 00000 n \n`;
  s += `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  return s;
}
test('PDF queue deduplicates, resumes page checkpoint, flags scans and skips finished jobs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studyquest-pdf-'));
  try {
    const file = join(root, 'source.pdf'); await writeFile(file, fixture());
    const queue = join(root, 'queue');
    const first = await enqueue(file, queue);
    assert.equal((await enqueue(file, queue)).id, first.id);
    const batch = await work(queue, 1, true);
    assert.equal(batch.completed, 1); assert.equal(batch.status, 'queued');
    const saved = await readFile(join(queue, first.id, 'page-1.json'), 'utf8');
    const done = await work(queue, 1, true);
    assert.equal(done.completed, 2); assert.equal(done.status, 'needs_review');
    assert.equal(done.flagged, 2); assert.equal(done.uploaded, false);
    assert.equal(await readFile(join(queue, first.id, 'page-1.json'), 'utf8'), saved);
    assert.equal(await work(queue, 1, true), null);
    await writeFile(join(queue, 'worker.lock'), String(process.pid));
    await assert.rejects(work(queue, 1, true), /worker_busy/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('rejects invalid PDF and flags broken text without accepting it as reliable', () => {
  assert.throws(() => checkPdf(Buffer.from('hello')));
  assert.deepEqual(pageQuality(''), ['needs_ocr']);
  assert.ok(pageQuality('bad \ufffd').includes('encoding'));
});
