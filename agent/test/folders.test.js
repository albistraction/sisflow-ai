import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveFolderAccess, specialFolderPath } from "../src/folders.js";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "sf-folders-"));
fs.mkdirSync(path.join(home, "Downloads", "notas", "xml"), { recursive: true });
const opts = { platform: "linux", home, lookup: () => null };

test("special folders resolve for the user running the runner", () => {
  assert.equal(specialFolderPath("HOME", opts), home);
  assert.equal(specialFolderPath("DOWNLOADS", opts), path.join(home, "Downloads"));
  assert.equal(specialFolderPath("VIDEOS", { ...opts, platform: "darwin" }), path.join(home, "Movies"));
  // Windows: where the folder really is (OneDrive, another drive) wins over the default name.
  assert.equal(specialFolderPath("DOCUMENTS", { ...opts, lookup: () => "D:\\OneDrive\\Documentos" }), "D:\\OneDrive\\Documentos");
  assert.throws(() => specialFolderPath("SYSTEM32", opts), /desconhecida/);
});

test("a subfolder opens only an existing folder inside the special folder", () => {
  assert.equal(resolveFolderAccess({ folder: "DOWNLOADS" }, opts), path.join(home, "Downloads"));
  assert.equal(resolveFolderAccess({ folder: "DOWNLOADS", subfolder: "notas/xml" }, opts), path.join(home, "Downloads", "notas", "xml"));
  for (const bad of ["..", "notas/../../..", "/etc", "C:\\Windows"]) {
    assert.throws(() => resolveFolderAccess({ folder: "DOWNLOADS", subfolder: bad }, opts), /inválida|sai de/, bad);
  }
  assert.throws(() => resolveFolderAccess({ folder: "DOWNLOADS", subfolder: "nao-existe" }, opts), /não existe/);
});
