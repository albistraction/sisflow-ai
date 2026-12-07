import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** "AB#123" (and "#123" at a word start) → link to that work item, when the item lives in Azure DevOps. */
function linkWorkItems(markdown: string, itemUrl?: string) {
  const base = itemUrl?.match(/^(.*\/_workitems\/edit\/)\d+/)?.[1];
  if (!base) return markdown;
  return markdown.split(/(```[\s\S]*?```|`[^`\n]*`|\[[^\]]*\]\([^)]*\))/g)
    .map((part, i) => (i % 2 ? part : part.replace(/\bAB#(\d{2,})\b/g, (_, id) => `[AB#${id}](${base}${id})`)))
    .join("");
}

/**
 * Rich text of a work item. `html` is the field exactly as Azure DevOps formats it, already sanitized by the server
 * (formatting tags only, filtered inline styles); without it the Markdown value is rendered.
 */
export function RichText({ value, html, itemUrl }: { value: string; html?: string; itemUrl?: string }) {
  if (html) return <div className="wi-prose wi-html" dangerouslySetInnerHTML={{ __html: html }} />;
  return (
    <div className="wi-prose">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ node: _n, ...p }) => <a {...p} target="_blank" rel="noreferrer" /> }}>
        {linkWorkItems(value, itemUrl)}
      </ReactMarkdown>
    </div>
  );
}
