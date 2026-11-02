import test from "node:test";
import assert from "node:assert/strict";
import {
  addPending,
  readPending,
  flushPending,
  queueKey,
  clearConductQueues,
} from "../src/utils/conduct-queue.ts";
function storage() {
  const m = new Map();
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i],
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
  };
}
const row = () => ({
  id: "stable-id",
  revision: 2,
  payload: { id: "stable-id", points: 2 },
  queuedAt: Date.now(),
});
test("offline pending queue deduplicates stable ids and scopes organiser/event", () => {
  const s = storage(),
    key = queueKey("a", "2026");
  addPending(s, key, row());
  addPending(s, key, row());
  assert.equal(readPending(s, key).length, 1);
  assert.equal(readPending(s, queueKey("b", "2026")).length, 0);
});
test("network failure retains pending; successful retry removes only acknowledged records", async () => {
  const s = storage(),
    key = queueKey("a", "2026");
  addPending(s, key, row());
  await assert.rejects(
    flushPending(s, key, async () => {
      throw Error("offline");
    }),
  );
  assert.equal(readPending(s, key).length, 1);
  await flushPending(s, key, async (r) =>
    assert.equal(r.payload.id, "stable-id"),
  );
  assert.equal(readPending(s, key).length, 0);
});
test("expired confidential drafts are removed and logout clears conduct queues only", () => {
  const s = storage(),
    key = queueKey("a", "2026");
  addPending(s, key, row());
  assert.equal(readPending(s, key, Date.now() + 13 * 60 * 60 * 1000).length, 0);
  addPending(s, key, row());
  s.setItem("other", "keep");
  clearConductQueues(s);
  assert.equal(s.getItem(key), null);
  assert.equal(s.getItem("other"), "keep");
});
