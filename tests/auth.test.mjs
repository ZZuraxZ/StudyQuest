import assert from "node:assert/strict";
import test from "node:test";
import { resolveMode } from "../src/lib/supabase/config.ts";
import { validateCredentials } from "../src/lib/auth/validation.ts";
import { getCourseProgress } from "../src/lib/demo-courses.ts";

test("missing connection uses the local demo; partial configuration fails closed", () => {
  assert.equal(resolveMode({}), "demo");
  assert.equal(
    resolveMode({ url: "https://test.supabase.co", key: "public-key" }),
    "supabase",
  );
  assert.throws(() => resolveMode({ url: "https://test.supabase.co" }));
  assert.throws(() => resolveMode({ mode: "supabase" }));
  assert.throws(() => resolveMode({ mode: "unknown" }));
});

test("credentials reject missing fields and invalid email, preserving password contents", () => {
  assert.equal(
    validateCredentials("student@example.com", "password-123", true),
    null,
  );
  assert.equal(
    validateCredentials(" student@example.com ", " password ", true),
    null,
  );
  for (const [email, password] of [
    [null, "password"],
    ["broken-email", "password"],
    ["a@b.co", null],
    ["a@b.co", "short"],
    ["a@b.co", "x".repeat(129)],
  ]) {
    assert.equal(typeof validateCredentials(email, password, true), "string");
  }
  assert.equal(validateCredentials("a@b.co", "short", false), null);
});

test("an empty course has zero progress", () => {
  assert.equal(getCourseProgress({ topics: [], completedTopics: 0 }), 0);
});
