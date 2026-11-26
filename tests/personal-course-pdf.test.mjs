import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { isPersonalPdf, isPersonalPdfFile, MAX_PERSONAL_PDF_MIB } from "../src/lib/personal-courses/pdf.ts";

const stub = "data:text/javascript," + encodeURIComponent(`
  export let pilot;
  export function setPilot(value) { pilot = value; }
  export async function getPersonalPilot() { return pilot; }
  export const PERSONAL_NOTES_BUCKET = "studyquest-personal-notes";
  export function personalPdfPath(owner, course) { return owner + "/" + course + "/original.pdf"; }
`);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/personal-courses/pilot") return { url: stub, shortCircuit: true };
    if (specifier.startsWith("@/lib/")) {
      return { url: new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { setPilot } = await import(stub);
const { GET } = await import("../src/app/personal-courses/[courseId]/pdf/route.ts");
hooks.deregister();

test("personal PDF download requires an owned course and returns a private redirect", async () => {
  const origin = "http://localhost:3000";
  const courseId = "fad06860-ac4a-4701-9423-55c7748e50d1";
  const context = { params: Promise.resolve({ courseId }) };
  const url = `${origin}/personal-courses/${courseId}/pdf`;
  let visible = true;
  let signedOptions;
  const expectedPath = `owner/${courseId}/original.pdf`;
  setPilot({
    user: { id: "owner" },
    client: {
      from(table) {
        assert.equal(table, "personal_courses");
        return {
          select() { return this; },
          eq() { return this; },
          async maybeSingle() { return { data: visible ? { id: courseId } : null }; },
        };
      },
      storage: {
        from(name) {
          assert.equal(name, "studyquest-personal-notes");
          return {
            async createSignedUrl(path, ttl, options) {
              assert.equal(path, expectedPath);
              assert.equal(ttl, 60);
              signedOptions = options;
              return { data: { signedUrl: "https://storage.example/notes?token=fake" } };
            },
          };
        },
      },
    },
  });
  visible = false;
  assert.equal((await GET(new Request(url), context)).status, 404);
  visible = true;
  const download = await GET(new Request(url), context);
  assert.equal(download.status, 303);
  assert.deepEqual(signedOptions, { download: "notes.pdf" });
  assert.equal(download.headers.get("cache-control"), "private, no-store");
  const preview = await GET(new Request(url + "?page=2"), context);
  assert.equal(preview.status, 303);
  assert.equal(new URL(preview.headers.get("location")).hash, "#page=2");
  assert.equal(signedOptions, undefined);
  assert.equal((await GET(new Request(url + "?page=301"), context)).status, 404);
});

test("PDF checks accept files larger than 3 MiB and stop at the 50 MiB limit", async () => {
  const block = new Blob([new Uint8Array(1024 * 1024)]);
  const createPdf = count => new File(["%PDF-1.4\n", ...Array(count).fill(block), "%%EOF"], "test.pdf", { type: "application/pdf" });
  const large = createPdf(4);
  assert.equal(await isPersonalPdfFile(large), true);
  assert.equal(isPersonalPdf(new Uint8Array(await large.arrayBuffer())), true);
  assert.equal(await isPersonalPdfFile(createPdf(MAX_PERSONAL_PDF_MIB)), false);
  assert.equal(await isPersonalPdfFile(new File(["%PDF-1.4"], "incomplete.pdf")), false);
});
