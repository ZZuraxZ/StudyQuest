import test from "node:test";
import assert from "node:assert/strict";
import { parseManifest, planDocument, draftSql, MAX_PDF_BYTES } from "../scripts/catalog-plan.ts";
import { demoQuestions } from "../src/lib/learning/demo-questions.ts";

const course = () => ({id:"algebra",title:"Algebra's notes",description:"Semester 1",file:"notes.pdf",pages:104,topics:[]});
const manifest = c => ({ version:1, courses:[c] });
const pdf = Buffer.from("%PDF-1.4\nexample\n%%EOF");
test("PDF identities are stable and content addressed", () => {
  const c = parseManifest(manifest(course()))[0];
  const a = planDocument(c,pdf,104);
  assert.deepEqual(a,planDocument(c,pdf,104));
  assert.notEqual(a.documentId,planDocument(c,Buffer.concat([pdf,Buffer.from("\n")]),104).documentId);
  assert.equal(MAX_PDF_BYTES,52428800);
  assert.throws(() => planDocument(c,pdf,103));
  assert.throws(() => planDocument(c,Buffer.from("<html>"),104));
  assert.throws(() => planDocument(c,Buffer.alloc(MAX_PDF_BYTES+1),104));
});
test("manifest rejects duplicate subjects, overlapping topics and wrong sources", () => {
  assert.throws(() => parseManifest({version:1,courses:[course(),course()]}));
  const topic = {id:"recursion",title:"Recursion",pageStart:1,pageEnd:22,minutes:10,questions:demoQuestions};
  const c = {...course(),topics:[topic]};
  assert.equal(parseManifest(manifest(c))[0].topics.length,1);
  assert.throws(() => parseManifest(manifest({...c,topics:[topic,{...topic,id:"other"}]})));
  assert.throws(() => parseManifest(manifest({...c,topics:[{...topic,pageEnd:1}]})));
  assert.throws(() => parseManifest(manifest({...c,topics:[{...topic,id:"wrong"}]})));
});
test("SQL is draft only, atomic and rejects changed existing definitions", () => {
  const sql = draftSql([planDocument(course(),pdf,104)]);
  assert.ok(sql.startsWith("begin;"));
  assert.ok(sql.endsWith("commit;\n"));
  assert.match(sql,/Algebra''s notes/);
  assert.match(sql,/Upload PDF before importing metadata/);
  assert.match(sql,/Existing import differs/);
  assert.doesNotMatch(sql,/set status\s*=\s*'published'|delete from|truncate/i);
});
