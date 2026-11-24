import { createHash } from "node:crypto";
import { readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseQuestion, type Question } from "../src/lib/learning/questions.ts";

export const MAX_PDF_BYTES = 50 * 1024 * 1024;
type Topic = { id: string; title: string; pageStart: number; pageEnd: number; minutes: number; questions: Question[] };
export type Course = { id: string; title: string; description: string; file: string; pages: number; topics: Topic[] };
type DocumentPlan = { course: Course; bytes: number; sha256: string; storagePath: string; documentId: string };
const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const integer = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const slug = (v: unknown): v is string => text(v) && /^[a-z][a-z0-9-]*$/.test(v);
const hash = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const uuid = (s: string) => { const h = hash(s); return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`; };
const quote = (s: string) => { if (s.includes("\0")) throw new Error("NUL is not allowed"); return "'" + s.replaceAll("'", "''") + "'"; };

export function parseManifest(input: unknown): Course[] {
  if (!record(input) || input.version !== 1 || !Array.isArray(input.courses) || !input.courses.length) throw new Error("Expected manifest version 1 with courses");
  const ids = new Set<string>();
  return Array.from(input.courses, (c: unknown) => {
    if (!record(c) || !slug(c.id) || ids.has(c.id) || !text(c.title) || typeof c.description !== "string" || !text(c.file) || !integer(c.pages) || !Array.isArray(c.topics)) throw new Error("Invalid or duplicate course");
    ids.add(c.id);
    const topics = new Set<string>();
    let previousEnd = 0;
    for (const t of Array.from(c.topics) as unknown[]) {
      if (!record(t) || !slug(t.id) || topics.has(t.id) || !text(t.title) || !integer(t.pageStart) || !integer(t.pageEnd) || t.pageStart <= previousEnd || t.pageEnd < t.pageStart || t.pageEnd > c.pages || !integer(t.minutes) || !Array.isArray(t.questions)) throw new Error("Invalid topic or overlapping page range");
      topics.add(t.id); previousEnd = t.pageEnd;
      const questions = new Set<string>();
      for (const q of Array.from(t.questions)) {
        const question = parseQuestion(q);
        if (question.topicId !== t.id || questions.has(question.id) || question.source.pageStart < t.pageStart || question.source.pageEnd > t.pageEnd) throw new Error("Invalid question topic, duplicate ID or source pages");
        questions.add(question.id);
      }
    }
    // Every nested field has been checked before accepting the external object.
    return c as Course;
  });
}

export function planDocument(course: Course, data: Buffer, pages: number): DocumentPlan {
  if (data.length > MAX_PDF_BYTES || !data.subarray(0, 8).toString("ascii").startsWith("%PDF-") || !data.subarray(-2048).includes(Buffer.from("%%EOF"))) throw new Error("Invalid PDF signature, trailer or size");
  if (pages !== course.pages) throw new Error(`Page count mismatch: ${course.id}`);
  const sha256 = hash(data);
  return { course, bytes: data.length, sha256, storagePath: `${course.id}/${sha256}.pdf`, documentId: uuid(`${course.id}/${sha256}`) };
}

/** Reviewable draft-only SQL. Run as a database administrator after Storage upload. */
export function draftSql(plans: DocumentPlan[]): string {
  const sql = ["begin;", "set local standard_conforming_strings = on;", "select pg_advisory_xact_lock(190621, 5);", "update storage.buckets set file_size_limit = 52428800 where id = 'studyquest-notes';"];
  function guard(table: string, where: string, expected: Record<string, unknown>) {
    sql.push(`do $guard$ begin if exists(select 1 from ${table} r where ${where} and not (to_jsonb(r) @> ${quote(JSON.stringify(expected))}::jsonb)) then raise exception 'Existing import differs; use an explicit revision'; end if; end $guard$;`);
  }
  for (const [position, p] of plans.entries()) {
    const c = p.course, id = quote(c.id);
    guard("public.courses", `id=${id}`, { title:c.title, description:c.description, position });
    // Prevent edits to a published course, and never replace existing catalogue data.
    sql.push(`do $guard$ begin if exists(select 1 from public.courses where id=${id} and status <> 'draft') then raise exception 'Import requires a draft course'; end if; end $guard$;`);
    sql.push(`insert into public.courses(id,title,description,position) values(${id},${quote(c.title)},${quote(c.description)},${position}) on conflict(id) do nothing;`);
    sql.push(`do $guard$ begin if not exists(select 1 from storage.objects where bucket_id='studyquest-notes' and name=${quote(p.storagePath)}) then raise exception 'Upload PDF before importing metadata'; end if; end $guard$;`);
    guard("public.documents", `id=${quote(p.documentId)}`, { course_id:c.id, storage_path:p.storagePath, title:c.title });
    sql.push(`insert into public.documents(id,course_id,storage_path,title) values(${quote(p.documentId)},${id},${quote(p.storagePath)},${quote(c.title)}) on conflict(id) do nothing;`);
    for (const [i,t] of c.topics.entries()) {
      guard("public.topics", `course_id=${id} and id=${quote(t.id)}`, { title:t.title, position:i, page_start:t.pageStart, page_end:t.pageEnd, minutes:t.minutes });
      sql.push(`insert into public.topics(id,course_id,title,position,page_start,page_end,minutes) values(${quote(t.id)},${id},${quote(t.title)},${i},${t.pageStart},${t.pageEnd},${t.minutes}) on conflict(course_id,id) do nothing;`);
      if (!t.questions.length) continue;
      // Same bundle -> same version; changed definitions must be explicitly versioned later.
      const versionId = uuid(`${c.id}/${t.id}/1`);
      guard("public.lesson_versions", `id=${quote(versionId)}`, { course_id:c.id, topic_id:t.id, title:t.title, version:1, status:"draft", is_active:false });
      sql.push(`do $guard$ begin if exists(select 1 from public.lesson_versions where id=${quote(versionId)}) and (select coalesce(jsonb_agg(definition order by position),'[]'::jsonb) from private.lesson_questions where version_id=${quote(versionId)}) <> ${quote(JSON.stringify(t.questions))}::jsonb then raise exception 'Question revision required'; end if; end $guard$;`);
      sql.push(`insert into public.lesson_versions(id,course_id,topic_id,version,title) values(${quote(versionId)},${id},${quote(t.id)},1,${quote(t.title)}) on conflict(id) do nothing;`);
      for (const [j,q] of t.questions.entries()) sql.push(`insert into private.lesson_questions(version_id,id,position,definition) values(${quote(versionId)},${quote(q.id)},${j},${quote(JSON.stringify(q))}::jsonb) on conflict(version_id,id) do nothing;`);
    }
  }
  // Quote DO bodies as SQL literals too: untrusted text may contain dollar delimiters.
  return sql.map(s => s.startsWith("do $guard$ ") ? `do ${quote(s.slice("do $guard$ ".length, -" $guard$;".length))};` : s).concat("commit;", "").join("\n");
}

async function main() {
  const [manifestPath, flag, output] = process.argv.slice(2);
  if (!manifestPath || (flag && (flag !== "--write-plan" || !output)) || process.argv.length > 5) throw new Error("Usage: pnpm catalog:check manifest.json [--write-plan .local/import.sql]");
  const courses = parseManifest(JSON.parse(await readFile(manifestPath, "utf8")));
  const plans: DocumentPlan[] = [];
  for (const c of courses) {
    const path = resolve(dirname(resolve(manifestPath)), c.file);
    if ((await stat(path)).size > MAX_PDF_BYTES) throw new Error(`PDF exceeds 50 MiB: ${c.id}`);
    const info = execFileSync(process.env.PDFINFO_BIN || "pdfinfo", [path], { encoding: "utf8", maxBuffer: 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    if (!/^Encrypted:\s+no\s*$/m.test(info) || /^JavaScript:\s+yes/m.test(info)) throw new Error(`Encrypted or active PDF: ${c.id}`);
    plans.push(planDocument(c, await readFile(path), Number(info.match(/^Pages:\s+(\d+)/m)?.[1])));
  }
  if (flag) { await mkdir(dirname(resolve(output)), { recursive: true }); await writeFile(output, draftSql(plans), { flag: "wx" }); }
  // Metadata only: no lecture text, definitions, paths or credentials in logs.
  console.log(JSON.stringify({ mode: "dry-run", documents: plans.map(p => ({ id: p.course.id, pages: p.course.pages, bytes: p.bytes, sha256: p.sha256, topics: p.course.topics.length, questions: p.course.topics.reduce((n,t) => n+t.questions.length,0) })), warnings: ["Manual source review required; no publication or remote writes performed"] }, null, 2));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(() => { console.error("Catalog validation failed. Check manifest, PDF files and pdfinfo availability; no remote writes performed."); process.exitCode = 1; });
