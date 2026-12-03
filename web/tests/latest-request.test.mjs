import assert from "node:assert/strict";
import test from "node:test";
import { LatestRequest } from "../src/officer/lib/latest-request.ts";

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test("a late old-persona response cannot replace the latest response", async () => {
  const requests = new LatestRequest();
  const old = deferred();
  const seen = [];
  const first = requests.run(() => old.promise, (value) => seen.push(value), assert.fail);
  await requests.run(async () => "new persona", (value) => seen.push(value), assert.fail);
  old.resolve("old persona");
  await first;
  assert.deepEqual(seen, ["new persona"]);
});

test("late errors and successes are ignored after unmount or identity change", async () => {
  for (const fail of [false, true]) {
    const requests = new LatestRequest();
    const pending = deferred();
    const task = requests.run(() => pending.promise, assert.fail, assert.fail);
    requests.invalidate();
    if (fail) pending.reject(new Error("Old identity forbidden"));
    else pending.resolve("old case");
    await task;
  }
});

test("a current failure is still shown", async () => {
  const requests = new LatestRequest();
  const seen = [];
  await requests.run(async () => { throw new Error("offline"); }, assert.fail,
    (error) => seen.push(error.message));
  assert.deepEqual(seen, ["offline"]);
});
