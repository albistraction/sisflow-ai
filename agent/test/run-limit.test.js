import { test } from "node:test";
import assert from "node:assert/strict";
import { runLimit } from "../src/monitor.js";

test("runs at the same time come from the app; a local concurrency only caps them", () => {
  assert.equal(runLimit({ concurrency: 0 }), 1);                      // before the first hello
  assert.equal(runLimit({ concurrency: 0, serverMaxRuns: 3 }), 3);    // set in Máquinas
  assert.equal(runLimit({ concurrency: 2, serverMaxRuns: 3 }), 2);    // local cap
  assert.equal(runLimit({ concurrency: 4, serverMaxRuns: 3 }), 3);
  assert.equal(runLimit({ concurrency: 2 }), 2);                      // server without limits
});
