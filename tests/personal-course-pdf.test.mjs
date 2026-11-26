import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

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
const { GET, POST } = await import("../src/app/personal-courses/[courseId]/pdf/route.ts");
hooks.deregister();

test("personal PDF route checks origin and ownership before writing to private Storage", async () => {
  const originalAppUrl = process.env.APP_URL;
  const origin = "http://localhost:3000";
  process.env.APP_URL = origin;
  const courseId = "fad06860-ac4a-4701-9423-55c7748e50d1";
  const context = { params: Promise.resolve({ courseId }) };
  const url = `${origin}/personal-courses/${courseId}/pdf`;
  let visible = true;
  let uploads = 0;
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
            async upload(path, bytes, options) {
              assert.equal(path, expectedPath);
              assert.equal(Buffer.from(bytes).subarray(0, 5).toString(), "%PDF-");
              assert.deepEqual(options, { contentType: "application/pdf", upsert: false });
              uploads++;
              return { error: null };
            },
            async createSignedUrl(path, ttl, options) {
              assert.equal(path, expectedPath);
              assert.equal(ttl, 60);
              assert.deepEqual(options, { download: "notes.pdf" });
              return { data: { signedUrl: "https://storage.example/notes?token=fake" } };
            },
          };
        },
      },
    },
  });
  async function upload(contents, from = origin) {
    const form = new FormData();
    form.set("pdf", new File([contents], "test.pdf", { type: "application/pdf" }));
    const encoded = new Response(form);
    const body = await encoded.arrayBuffer();
    return POST(new Request(url, {
      method: "POST",
      headers: { origin: from, "content-length": String(body.byteLength), "content-type": encoded.headers.get("content-type") },
      body,
    }), context);
  }
  try {
    const fixture = "%PDF-1.4\n%%EOF";
    assert.equal((await upload(fixture, "https://elsewhere.example")).status, 404);
    assert.equal((await upload("not a PDF")).headers.get("location"), "/personal-courses?status=invalid-pdf");
    visible = false;
    assert.equal((await upload(fixture)).status, 404);
    assert.equal((await GET(new Request(url), context)).status, 404);
    visible = true;
    const saved = await upload(fixture);
    assert.equal(saved.status, 303);
    assert.equal(saved.headers.get("location"), "/personal-courses?status=uploaded");
    assert.equal(uploads, 1);
    const download = await GET(new Request(url), context);
    assert.equal(download.status, 303);
    assert.equal(download.headers.get("cache-control"), "private, no-store");
  } finally {
    if (originalAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = originalAppUrl;
  }
});
