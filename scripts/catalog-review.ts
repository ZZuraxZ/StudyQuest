import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseManifest, type Course } from "./catalog-plan.ts";
import { gradeAnswer, type Question } from "../src/lib/learning/questions.ts";

const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const range = (start: number, end: number) => start === end ? String(start) : `${start}–${end}`;

/** Readiness is stricter than the preparatory manifest, which may contain no lessons. */
export function assertReviewReady(courses: Course[], expectedQuestions = 10) {
  for (const c of courses) {
    if (!c.topics.length) throw new Error("Course has no topics");
    let end = 0;
    for (const t of c.topics) {
      if (t.pageStart !== end + 1) throw new Error("Topic coverage has a gap");
      end = t.pageEnd;
      if (t.questions.length !== expectedQuestions) throw new Error("Unexpected question count");
      const prompts = new Set<string>();
      for (const q of t.questions) {
        const prompt = q.prompt.normalize("NFC").trim().replace(/\s+/gu, " ");
        if (prompts.has(prompt)) throw new Error("Duplicate question prompt");
        prompts.add(prompt);
        const answers = q.type === "fill_blank" ? q.correctAnswer : [q.correctAnswer];
        for (const a of answers) if (gradeAnswer(q, a).status !== "correct") throw new Error("Solution rejected by grader");
      }
    }
    if (end !== c.pages) throw new Error("Topic coverage ends before PDF");
  }
}

export function reviewFingerprint(courses: Course[]) {
  // Local paths are excluded; moving originals does not change the reviewed material.
  return createHash("sha256").update(JSON.stringify(courses.map(c => ({ id:c.id, title:c.title, description:c.description, pages:c.pages, topics:c.topics })))).digest("hex");
}

function solution(q: Question): string {
  switch (q.type) {
    case "true_false": return q.correctAnswer ? "Правда" : "Ложь";
    case "fill_blank": return q.correctAnswer.join(" / ");
    case "single_choice": return q.options.find(o => o.id === q.correctAnswer)!.text;
    case "multiple_choice": return q.options.filter(o => q.correctAnswer.includes(o.id)).map(o => o.text).join("; ");
  }
}

const reviewStyle = `body{font:17px/1.65 system-ui,sans-serif;background:#f5f5f1;color:#242823;margin:0}main{max-width:1000px;margin:auto;padding:32px 20px}h1,h2,h3{line-height:1.25}header{background:#252b27;color:#fff;padding:24px;border-radius:16px}header strong{color:#c7ef6b}a{color:#31531a;overflow-wrap:anywhere}nav,article{background:#fff;padding:24px;margin:24px 0;border:1px solid #dde1d5;border-radius:12px}summary{cursor:pointer;font-weight:650}li{margin:8px 0}blockquote{border-left:3px solid #9fbd64;margin:16px 0;padding-left:16px}code{overflow-wrap:anywhere;font-size:13px}.muted{color:#5b6258}.answer{background:#eef5e1;padding:12px;border-radius:8px}section{scroll-margin-top:20px}@media print{details:not([open])> :not(summary){display:block}article{break-inside:avoid}body{background:#fff}header{background:#fff;color:#242823}}`;

function questionCards(questions: Question[], pdfUrl: string): string {
  const types = { single_choice:"Один вариант", multiple_choice:"Все подходящие варианты", true_false:"Правда или ложь", fill_blank:"Короткий ответ" };
  return questions.map((q,i)=>`<article><p class="muted">${i+1}/${questions.length} · ${types[q.type]} · <code>${escape(q.id)}</code></p><h4>${escape(q.prompt)}</h4>${"options" in q?`<ol type="A">${q.options.map(o=>`<li>${escape(o.text)}</li>`).join("")}</ol>`:""}<details><summary>Ответ и объяснение</summary><p class="answer"><strong>${escape(solution(q))}</strong></p><p>${escape(q.explanation)}</p></details><details><summary>Источник: PDF ${range(q.source.pageStart,q.source.pageEnd)}</summary><blockquote>${escape(q.source.quote)}</blockquote><a href="${escape(pdfUrl)}#page=${q.source.pageStart}" target="_blank" rel="noopener">Открыть оригинал на странице ${q.source.pageStart}</a></details></article>`).join("");
}

export function renderLessonReview(title: string, pdf: string, fingerprint: string, questions: Question[]): string {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>StudyQuest — проверка AI-черновика</title><style>${reviewStyle}</style></head><body><main>
<header><h1>${escape(title)}</h1><p><strong>${questions.length} заданий</strong> · AI-черновик для проверки</p></header>
<p>Сверьте ответ, объяснение и цитату каждого задания с оригиналом PDF.</p>
<details><summary>Отпечаток проверяемого содержимого</summary><code>${escape(fingerprint)}</code></details>
${questionCards(questions, pathToFileURL(pdf).href)}
</main></body></html>`;
}

export function renderReview(courses: Course[], manifestDirectory: string): string {
  assertReviewReady(courses);
  const topics = courses.flatMap(c => c.topics);
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"><title>StudyQuest — проверка каталога</title><style>
${reviewStyle}</style></head><body><main><header><h1>Стартовый каталог StudyQuest</h1><p><strong>${courses.length} предмета · ${topics.length} блок · ${topics.reduce((n,t)=>n+t.questions.length,0)} вопросов</strong></p><p>Черновик для проверки владельцем. По 10 вопросов в каждом блоке. Публикация ещё не выполнена.</p></header>
<p>Проверьте границы тем, формулировки, решения и источники. Это короткие проверочные уроки по разделам, а не полный набор доказательств из конспектов. Обозначения и сокращения источников приведены к печатной форме. Номера относятся к страницам PDF, не к рукописной нумерации.</p>
<p>Ссылки на оригинал работают при открытии этой страницы как локального HTML в браузере. Для перехода через просмотрщик ОС может потребоваться открыть PDF и ввести указанный номер страницы.</p>
<details><summary>Отпечаток проверяемого содержимого</summary><code>${reviewFingerprint(courses)}</code><p>При изменении тем, вопросов или решений отпечаток изменится.</p></details>
<nav aria-label="Содержание">${courses.map(c=>`<h2>${escape(c.title)}</h2><ol>${c.topics.map(t=>`<li><a href="#${c.id}-${t.id}">${escape(t.title)}</a> <span class="muted">· PDF ${range(t.pageStart,t.pageEnd)} · 10 вопросов</span></li>`).join("")}</ol>`).join("")}</nav>
${courses.map(c=>`<section><h2>${escape(c.title)}</h2>${c.topics.map(t=>`<section id="${c.id}-${t.id}"><h3>${escape(t.title)}</h3><p class="muted">PDF ${range(t.pageStart,t.pageEnd)} · ${t.questions.length} вопросов</p>${questionCards(t.questions, pathToFileURL(resolve(manifestDirectory,c.file)).href)}</section>`).join("")}</section>`).join("")}
</main></body></html>`;
}

async function main() {
  const [manifestPath, output] = process.argv.slice(2);
  if (!manifestPath || !output || process.argv.length !== 4) throw new Error("Usage: pnpm catalog:review manifest.json output.html");
  const courses = parseManifest(JSON.parse(await readFile(manifestPath,"utf8")));
  const html = renderReview(courses,dirname(resolve(manifestPath)));
  await mkdir(dirname(resolve(output)),{recursive:true});
  await writeFile(output,html,{flag:"wx"});
  console.log(JSON.stringify({mode:"local-review",courses:courses.length,topics:courses.reduce((n,c)=>n+c.topics.length,0),questions:courses.reduce((n,c)=>n+c.topics.reduce((sum,t)=>sum+t.questions.length,0),0),fingerprint:reviewFingerprint(courses)}));
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch(()=>{console.error("Catalog review failed. Validate the manifest and ensure every block contains 10 questions; no remote writes performed.");process.exitCode=1;});
