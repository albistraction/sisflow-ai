import { test } from "node:test";
import assert from "node:assert/strict";
import { winKey, screenSupport, startScreenSession } from "../src/screen.js";

test("maps KeyboardEvent.code to Windows virtual keys", () => {
  assert.deepEqual(winKey("KeyA"), { vk: 0x41, ext: 0 });
  assert.deepEqual(winKey("Digit7"), { vk: 0x37, ext: 0 });
  assert.deepEqual(winKey("F5"), { vk: 0x74, ext: 0 });
  assert.deepEqual(winKey("ArrowLeft"), { vk: 0x25, ext: 1 });
  assert.deepEqual(winKey("ControlRight"), { vk: 0xa3, ext: 1 });
  assert.deepEqual(winKey("IntlRo"), { vk: 0xc1, ext: 0 }); // ABNT2 "/?"
  assert.equal(winKey("Nope"), null);
});

test("screen sharing can be turned off per machine", () => {
  assert.equal(screenSupport({ screenSharing: false }).ok, false);
  assert.match(screenSupport({ screenSharing: false }).reason, /desativado/);
});

test("rejects a malformed offer before starting a browser", async () => {
  await assert.rejects(startScreenSession({ offer: { type: "answer", sdp: "x" }, log: () => {}, config: { browserPath: process.execPath } }), /Oferta WebRTC inválida/);
});
