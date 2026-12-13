import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { EyeIcon, PencilSimpleIcon } from "@phosphor-icons/react";

interface MarkdownEditorProps {
  value: string;
  onChange?: (v: string) => void;
  readOnly?: boolean;
  placeholder?: string;
  minHeight?: string;
  rows?: number;
}

export function MarkdownEditor({ value, onChange, readOnly, placeholder, minHeight, rows }: MarkdownEditorProps) {
  const computedMinHeight = minHeight ?? (rows ? `${rows * 1.5}rem` : "160px");
  const [preview, setPreview] = useState(!!readOnly);

  const proseClass = "prose prose-invert prose-sm max-w-none w-full overflow-auto break-words";

  if (readOnly) {
    return (
      <div
        className={`${proseClass} rounded-lg border border-border/40 bg-muted/20 p-4`}
        style={{ minHeight: computedMinHeight, maxHeight: "60vh", overflowY: "auto" }}
      >
        {value ? (
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{value}</ReactMarkdown>
        ) : (
          <p className="text-muted-foreground text-sm italic">Sem conteúdo</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1.5 w-full">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">Markdown</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 gap-1.5 text-xs"
          onClick={() => setPreview((v) => !v)}
        >
          {preview ? <PencilSimpleIcon className="h-3 w-3" /> : <EyeIcon className="h-3 w-3" />}
          {preview ? "Editar" : "Preview"}
        </Button>
      </div>
      {preview ? (
        <div
          className={`${proseClass} rounded-lg border border-border/40 bg-muted/20 p-4 cursor-text`}
          style={{ minHeight: computedMinHeight, maxHeight: "60vh", overflowY: "auto" }}
          onClick={() => setPreview(false)}
        >
          {value ? (
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{value}</ReactMarkdown>
          ) : (
            <p className="text-muted-foreground text-sm italic">Clique para editar...</p>
          )}
        </div>
      ) : (
        <textarea
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          placeholder={placeholder ?? "Escreva em Markdown..."}
          className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm font-mono shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-y"
          style={{ minHeight: computedMinHeight, maxHeight: "60vh" }}
        />
      )}
    </div>
  );
}
