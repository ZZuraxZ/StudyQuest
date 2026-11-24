import test from "node:test";
import assert from "node:assert/strict";
import { parseManifest } from "../scripts/catalog-plan.ts";
import { assertReviewReady, renderReview, reviewFingerprint } from "../scripts/catalog-review.ts";
import { demoQuestions } from "../src/lib/learning/demo-questions.ts";

function fixture() {
  return parseManifest({version:1,courses:[{id:"review-fixture",title:"Synthetic notes",description:"",file:"notes.pdf",pages:22,topics:[{id:"recursion",title:"Recursion",pageStart:1,pageEnd:22,minutes:12,questions:Array.from({length:10},(_,i)=>({...demoQuestions[i%4],id:`question-${i}`,prompt:`${demoQuestions[i%4].prompt} (${i})`}))}]}]});
}
test("readiness requires ten questions per block, full coverage and valid solutions",()=>{
  assert.doesNotThrow(()=>assertReviewReady(fixture()));
  const short=fixture();short[0].topics[0].questions.pop();
  assert.throws(()=>assertReviewReady(short),/count/);
  const gap=fixture();gap[0].topics[0].pageStart=2;
  assert.throws(()=>assertReviewReady(gap),/gap/);
  const end=fixture();end[0].pages=23;
  assert.throws(()=>assertReviewReady(end),/before PDF/);
  const duplicate=fixture();duplicate[0].topics[0].questions[1].prompt=duplicate[0].topics[0].questions[0].prompt;
  assert.throws(()=>assertReviewReady(duplicate),/Duplicate/);
});
test("review escapes untrusted text and includes solutions and original page links",()=>{
  const courses=fixture();
  courses[0].topics[0].questions[0].prompt='<script>alert("x")</script>';
  const html=renderReview(courses,"C:/synthetic");
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('Ответ и объяснение'));
  assert.ok(html.includes('#page=22'));
  assert.ok(html.includes('default-src &#39;none&#39;') || html.includes("default-src 'none'"));
  assert.ok(html.includes('Вызов функцией самой себя'));
  assert.equal((html.match(/<article>/g)||[]).length,10);
});
test("review fingerprint tracks content while allowing relocated originals",()=>{
  const courses=fixture(), before=reviewFingerprint(courses);
  courses[0].file="moved.pdf";
  assert.equal(reviewFingerprint(courses),before);
  courses[0].topics[0].questions[0].explanation+=" Revised.";
  assert.notEqual(reviewFingerprint(courses),before);
});
