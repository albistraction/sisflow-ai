import { describe, expect, it } from "vitest";
import { parsePatch } from "@/components/ai/DiffView";
import { rustdeskAppLink, rustdeskWebLink } from "@/lib/ai";

const patch = `diff --git a/src/a.txt b/src/a.txt
index 1..2 100644
--- a/src/a.txt
+++ b/src/a.txt
@@ -1,2 +1,3 @@ header
 um
+dois
 tres
diff --git a/novo.txt b/novo.txt
new file mode 100644
--- /dev/null
+++ b/novo.txt
@@ -0,0 +1 @@
+novo
`;

describe("parsePatch", () => {
  it("splits files and numbers old/new lines", () => {
    const files = parsePatch(patch);
    expect(files.map((f) => f.path)).toEqual(["src/a.txt", "novo.txt"]);
    const a = files[0].lines;
    expect(a[0].kind).toBe("hunk");
    expect(a.slice(1).map((l) => `${l.kind}:${l.oldNo ?? ""}:${l.newNo ?? ""}:${l.text}`)).toEqual(["ctx:1:1:um", "add::2:dois", "ctx:2:3:tres"]);
    expect(files[1].lines.filter((l) => l.kind === "add").map((l) => l.newNo)).toEqual([1]);
  });
});

describe("RustDesk links", () => {
  const ra = { configured: true, webClientUrl: "https://rd.example.com/web", idServer: "rd.example.com", publicKey: "k+=" };
  it("uses the default template", () => expect(rustdeskWebLink(ra, "123 456")).toBe("https://rd.example.com/web/#/123%20456"));
  it("fills custom placeholders", () =>
    expect(rustdeskWebLink({ ...ra, linkTemplate: "{webClient}/?id={id}&server={idServer}&key={key}" }, "1"))
      .toBe("https://rd.example.com/web/?id=1&server=rd.example.com&key=k%2B%3D"));
  it("needs a web client and an id", () => { expect(rustdeskWebLink({ configured: false }, "1")).toBeNull(); expect(rustdeskWebLink(ra, undefined)).toBeNull(); });
  it("app link", () => expect(rustdeskAppLink("123")).toBe("rustdesk://123"));
});
