import assert from "node:assert/strict";
import test from "node:test";
import { authHeaders } from "../src/officer/lib/auth-headers.ts";

test("production requests use only the Bearer token", () => {
  assert.deepEqual(authHeaders("session", 34, "test-token"), { Authorization: "Bearer test-token" });
});

test("missing sessions and unknown modes cannot fall back to demo identity", () => {
  for (const mode of ["session", "checking", "error"]) {
    assert.throws(() => authHeaders(mode, 34), /Sign in/);
  }
});

test("demo requests and public requests retain their separate authentication behavior", () => {
  assert.deepEqual(authHeaders("demo", 34), { "X-Demo-User": "34" });
  assert.deepEqual(authHeaders("session", null), {});
});
