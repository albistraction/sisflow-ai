import { useEffect, useId, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Drops the YAML frontmatter and the HTML comments (kb:gen markers, audience markers) before rendering. */
export function kbBody(content: string): string {
  return content
    .replace(/^﻿?---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, "")
    .replace(/<!--[\s\S]*?-->/g, "");
}

/** The frontmatter as flat key/values, for the header of a document. */
export function kbMeta(content: string): Record<string, string> {
  const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---/.exec(content);
  if (!m) return {};
  const out: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (kv && kv[2] && !kv[2].startsWith("|") && !kv[2].startsWith(">")) out[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

/** Resolves a link written in a document (relative to it) to a KB path, or null for anything else. */
export function resolveKbLink(fromPath: string, href: string): string | null {
  if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("#") || href.startsWith("/")) return null;
  const clean = href.split("#")[0];
  if (!clean.toLowerCase().endsWith(".md")) return null;
  const parts = fromPath.split("/").slice(0, -1);
  for (const seg of decodeURIComponent(clean).split("/")) {
    if (seg === "..") { if (!parts.length) return null; parts.pop(); }
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

let mermaidLoader: Promise<typeof import("mermaid").default> | null = null;
function loadMermaid() {
  mermaidLoader ??= import("mermaid").then((m) => {
    const dark = document.documentElement.classList.contains("dark");
    // strict: no HTML labels, no click handlers, no scripts — documents can be written by anyone on the project.
    m.default.initialize({ startOnLoad: false, securityLevel: "strict", theme: dark ? "dark" : "default", fontFamily: "inherit" });
    return m.default;
  });
  return mermaidLoader;
}

function Mermaid({ code }: { code: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = `kb-mmd-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadMermaid()
      .then((mermaid) => mermaid.render(id, code))
      .then(({ svg }) => { if (!cancelled && ref.current) { ref.current.innerHTML = svg; setError(null); } })
      .catch((e: Error) => { if (!cancelled) setError(e.message || "Diagrama inválido"); });
    return () => { cancelled = true; };
  }, [code, id]);
  if (error) return <pre className="text-xs"><code>{code}</code>{"\n\n"}<span className="text-destructive">Diagrama inválido: {error}</span></pre>;
  return <div ref={ref} className="not-prose my-4 flex justify-center overflow-x-auto rounded-md border bg-background p-3 [&_svg]:max-w-full" />;
}

interface Props {
  content: string;
  /** Path of the document being shown: relative links are resolved against it. */
  path: string;
  onNavigate?: (path: string) => void;
}

export function KbMarkdownView({ content, path, onNavigate }: Props) {
  return (
    <div className="prose prose-sm max-w-none break-words dark:prose-invert prose-headings:scroll-mt-20 prose-table:text-xs prose-th:text-left prose-td:align-top prose-pre:bg-secondary prose-pre:text-foreground">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          code({ className, children, ...rest }) {
            const lang = /language-(\w+)/.exec(className || "")?.[1];
            if (lang === "mermaid") return <Mermaid code={String(children).trim()} />;
            return <code className={className} {...rest}>{children}</code>;
          },
          pre({ children, ...rest }) {
            const child = Array.isArray(children) ? children[0] : children;
            // A mermaid block renders its own container instead of a <pre>.
            if (child && typeof child === "object" && "props" in child && /language-mermaid/.test(String((child as { props: { className?: string } }).props.className))) return <>{children}</>;
            return <pre {...rest}>{children}</pre>;
          },
          a({ href, children }) {
            const target = href ? resolveKbLink(path, href) : null;
            if (target && onNavigate) {
              return <a href={`#${target}`} onClick={(e) => { e.preventDefault(); onNavigate(target); }}>{children}</a>;
            }
            const external = !!href && /^https?:/i.test(href);
            return <a href={href} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer nofollow" : undefined}>{children}</a>;
          },
        }}
      >
        {kbBody(content)}
      </ReactMarkdown>
    </div>
  );
}
