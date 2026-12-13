import fs from "node:fs";

/**
 * Minimal streaming XML reader: enough to walk the structure of very large files (millions of lines) without
 * loading them whole. Not a validating parser: it reports elements, attributes and text, and skips comments,
 * processing instructions and DOCTYPE. The encoding comes from the XML declaration (UTF-8 when absent), which
 * matters for legacy files declared ISO-8859-1 / windows-1252.
 */

const ENTITIES = { lt: "<", gt: ">", amp: "&", quot: "\"", apos: "'" };

export function decodeEntities(s) {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e] ?? m;
  });
}

const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

export function parseAttributes(src) {
  const attrs = [];
  for (const m of src.matchAll(ATTR)) attrs.push([m[1], decodeEntities(m[2] ?? m[3] ?? "")]);
  return attrs;
}

/** Encoding named in the XML declaration of the first bytes, as a TextDecoder label. */
export function sniffEncoding(head) {
  const m = /^\s*<\?xml[^>]*encoding\s*=\s*["']([\w.:-]+)["']/i.exec(head.toString("latin1"));
  if (!m) return head[0] === 0xff && head[1] === 0xfe ? "utf-16le" : "utf-8";
  const label = m[1].toLowerCase();
  try { new TextDecoder(label); return label; } catch { return "utf-8"; }
}

/** Index where a start tag that began at `from` ends (its '>'), skipping quoted attribute values; -1 if not in buf. */
function tagEnd(buf, from) {
  let quote = "";
  for (let i = from; i < buf.length; i++) {
    const c = buf[i];
    if (quote) { if (c === quote) quote = ""; } else if (c === "\"" || c === "'") quote = c;
    else if (c === ">") return i;
  }
  return -1;
}

/** Index of the '>' that closes a DOCTYPE, which may hold an internal subset in [ ]; -1 if not in buf. */
function doctypeEnd(buf, from) {
  let depth = 0;
  for (let i = from; i < buf.length; i++) {
    const c = buf[i];
    if (c === "[") depth++;
    else if (c === "]") depth--;
    else if (c === ">" && depth <= 0) return i;
  }
  return -1;
}

/**
 * Reads an XML file and calls the handlers in document order:
 *   open(name, attrs, line) · close(name) · text(string)
 * Text is decoded and passed as it comes (possibly in pieces); CDATA is passed as text.
 */
export async function readXml(file, { open, close, text }, { chunkSize = 1 << 20 } = {}) {
  const fd = await fs.promises.open(file, "r");
  try {
    const head = Buffer.alloc(512);
    const { bytesRead } = await fd.read(head, 0, 512, 0);
    const decoder = new TextDecoder(sniffEncoding(head.subarray(0, bytesRead)));
    let buf = "";
    let pos = 0;
    let line = 1;
    let counted = 0; // newlines in buf[0..counted) are already in `line`
    const advanceLine = (to) => {
      for (let i = buf.indexOf("\n", counted); i !== -1 && i < to; i = buf.indexOf("\n", i + 1)) line++;
      counted = Math.max(counted, to);
    };
    const emitText = (s) => { if (s && text) text(decodeEntities(s)); };

    // Consumes every complete construct in buf; returns when the next one is cut by the chunk boundary.
    const pump = (final) => {
      for (;;) {
        const lt = buf.indexOf("<", pos);
        if (lt === -1) {
          if (final) { emitText(buf.slice(pos)); pos = buf.length; }
          else { // keep a possible partial entity, emit the rest
            const amp = buf.lastIndexOf("&");
            const cut = amp >= pos && buf.indexOf(";", amp) === -1 ? amp : buf.length;
            emitText(buf.slice(pos, cut)); pos = cut;
          }
          return;
        }
        if (lt > pos) emitText(buf.slice(pos, lt));
        pos = lt;
        let end;
        if (buf.startsWith("<!--", lt)) {
          end = buf.indexOf("-->", lt + 4);
          if (end === -1) return;
          end += 3;
        } else if (buf.startsWith("<![CDATA[", lt)) {
          const close = buf.indexOf("]]>", lt + 9);
          if (close === -1) return;
          if (text) text(buf.slice(lt + 9, close));
          end = close + 3;
        } else if (buf.startsWith("<?", lt)) {
          end = buf.indexOf("?>", lt + 2);
          if (end === -1) return;
          end += 2;
        } else if (buf.startsWith("<!", lt)) {
          if (lt + 2 >= buf.length) return;
          end = doctypeEnd(buf, lt + 2);
          if (end === -1) return;
          end += 1;
        } else if (buf[lt + 1] === "/") {
          const gt = buf.indexOf(">", lt + 2);
          if (gt === -1) return;
          close?.(buf.slice(lt + 2, gt).trim());
          end = gt + 1;
        } else {
          const gt = tagEnd(buf, lt + 1);
          if (gt === -1) return;
          const selfClosing = buf[gt - 1] === "/";
          const body = buf.slice(lt + 1, selfClosing ? gt - 1 : gt);
          const nameEnd = body.search(/[\s/]|$/);
          const name = body.slice(0, nameEnd);
          advanceLine(lt);
          open?.(name, parseAttributes(body.slice(nameEnd)), line);
          if (selfClosing) close?.(name);
          end = gt + 1;
        }
        pos = end;
      }
    };

    const chunk = Buffer.alloc(chunkSize);
    for (;;) {
      const { bytesRead: n } = await fd.read(chunk, 0, chunkSize, null);
      const final = n === 0;
      const piece = final ? decoder.decode() : decoder.decode(chunk.subarray(0, n), { stream: true });
      advanceLine(pos);
      buf = buf.slice(pos) + piece;
      counted -= pos;
      if (counted < 0) counted = 0;
      pos = 0;
      pump(final);
      if (final) break;
    }
  } finally {
    await fd.close();
  }
}
