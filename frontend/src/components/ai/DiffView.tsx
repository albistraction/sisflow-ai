import { useMemo, useState } from "react";
import { CaretDownIcon, CaretRightIcon, FileMinusIcon, FilePlusIcon, FileTextIcon } from "@phosphor-icons/react";
import type { DiffFile } from "@/lib/ai";

interface Line { kind: "ctx" | "add" | "del" | "hunk" | "meta"; text: string; oldNo?: number; newNo?: number }
interface FilePatch { path: string; lines: Line[]; binary: boolean }

/** Splits a unified `git diff` into files and numbered lines. */
export function parsePatch(patch: string): FilePatch[] {
  const files: FilePatch[] = [];
  let cur: FilePatch | null = null;
  let oldNo = 0;
  let newNo = 0;
  let inHunk = false;
  for (const raw of patch.split("\n")) {
    if (raw.startsWith("diff --git ")) {
      const m = raw.match(/^diff --git a\/(.+) b\/(.+)$/);
      cur = { path: m ? m[2] : raw.slice(11), lines: [], binary: false };
      files.push(cur);
      inHunk = false;
      continue;
    }
    if (!cur) continue;
    if (raw.startsWith("@@")) {
      const m = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/);
      oldNo = m ? Number(m[1]) : 0;
      newNo = m ? Number(m[2]) : 0;
      inHunk = true;
      cur.lines.push({ kind: "hunk", text: raw });
      continue;
    }
    if (!inHunk) {
      if (raw.startsWith("Binary files")) cur.binary = true;
      continue;
    }
    if (raw.startsWith("+")) cur.lines.push({ kind: "add", text: raw.slice(1), newNo: newNo++ });
    else if (raw.startsWith("-")) cur.lines.push({ kind: "del", text: raw.slice(1), oldNo: oldNo++ });
    else if (raw.startsWith("\\")) cur.lines.push({ kind: "meta", text: raw.slice(2) });
    else if (raw.startsWith(" ")) cur.lines.push({ kind: "ctx", text: raw.slice(1), oldNo: oldNo++, newNo: newNo++ });
  }
  return files;
}

const STATUS_LABEL: Record<string, string> = { A: "novo", M: "alterado", D: "removido" };

export function DiffView({ patch, files, truncated, onOpenFile, only }: {
  patch: string; files?: DiffFile[]; truncated?: boolean; onOpenFile?: (path: string) => void; only?: string;
}) {
  const parsed = useMemo(() => parsePatch(patch || ""), [patch]);
  const meta = useMemo(() => new Map((files ?? []).map((f) => [f.path, f])), [files]);
  const shown = only ? parsed.filter((f) => f.path === only) : parsed;
  const adds = (files ?? []).reduce((n, f) => n + (f.additions ?? 0), 0);
  const dels = (files ?? []).reduce((n, f) => n + (f.deletions ?? 0), 0);

  if (!parsed.length) return <p className="p-4 text-sm text-muted-foreground">Nenhuma alteração em relação à branch base.</p>;
  return (
    <div className="space-y-3">
      {!only && (
        <div className="rounded-md border bg-muted/30 p-3 text-xs">
          <p className="mb-2 font-medium">{parsed.length} arquivo(s) · <span className="text-emerald-700">+{adds}</span> <span className="text-red-700">−{dels}</span></p>
          <ul className="grid gap-1 sm:grid-cols-2">
            {parsed.map((f) => {
              const m = meta.get(f.path);
              const Icon = m?.status === "A" ? FilePlusIcon : m?.status === "D" ? FileMinusIcon : FileTextIcon;
              return (
                <li key={f.path} className="flex min-w-0 items-center gap-1.5">
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${m?.status === "A" ? "text-emerald-600" : m?.status === "D" ? "text-red-600" : "text-amber-600"}`} />
                  <a href={`#diff-${encodeURIComponent(f.path)}`} className="truncate font-mono hover:underline">{f.path}</a>
                  {m && <span className="shrink-0 text-muted-foreground">+{m.additions ?? 0} −{m.deletions ?? 0}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {shown.map((f) => <FileDiff key={f.path} file={f} meta={meta.get(f.path)} onOpenFile={onOpenFile} />)}
      {truncated && <p className="text-xs text-amber-700">O diff foi cortado por ser muito grande; abra os arquivos na aba Arquivos.</p>}
    </div>
  );
}

const MAX_LINES = 1500;

function FileDiff({ file, meta, onOpenFile }: { file: FilePatch; meta?: DiffFile; onOpenFile?: (path: string) => void }) {
  const [open, setOpen] = useState(file.lines.length < 800);
  const [all, setAll] = useState(false);
  const lines = all ? file.lines : file.lines.slice(0, MAX_LINES);
  return (
    <div id={`diff-${encodeURIComponent(file.path)}`} className="overflow-hidden rounded-md border">
      <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
          {open ? <CaretDownIcon className="h-3.5 w-3.5 shrink-0" /> : <CaretRightIcon className="h-3.5 w-3.5 shrink-0" />}
          <span className="truncate font-mono font-medium">{file.path}</span>
          {meta && <span className="shrink-0 rounded bg-background px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">{STATUS_LABEL[meta.status] ?? meta.status}</span>}
          {meta && <span className="shrink-0"><span className="text-emerald-700">+{meta.additions ?? 0}</span> <span className="text-red-700">−{meta.deletions ?? 0}</span></span>}
        </button>
        {onOpenFile && meta?.status !== "D" && <button type="button" className="shrink-0 text-primary hover:underline" onClick={() => onOpenFile(file.path)}>Abrir arquivo</button>}
      </div>
      {open && (file.binary ? <p className="p-3 text-xs text-muted-foreground">Arquivo binário.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse font-mono text-[12px] leading-5">
            <tbody>
              {lines.map((l, i) => l.kind === "hunk" ? (
                <tr key={i} className="bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300"><td colSpan={3} className="px-3 py-0.5">{l.text}</td></tr>
              ) : (
                <tr key={i} className={l.kind === "add" ? "bg-emerald-50 dark:bg-emerald-950/30" : l.kind === "del" ? "bg-red-50 dark:bg-red-950/30" : ""}>
                  <td className="w-10 select-none border-r px-2 text-right text-muted-foreground/70">{l.oldNo ?? ""}</td>
                  <td className="w-10 select-none border-r px-2 text-right text-muted-foreground/70">{l.newNo ?? ""}</td>
                  <td className="whitespace-pre px-3">
                    <span className={`select-none ${l.kind === "add" ? "text-emerald-700" : l.kind === "del" ? "text-red-700" : "text-transparent"}`}>{l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "}</span>
                    {l.kind === "meta" ? <span className="italic text-muted-foreground">{l.text}</span> : l.text}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!all && file.lines.length > MAX_LINES && (
            <button type="button" className="w-full border-t py-1.5 text-xs text-primary hover:bg-muted/50" onClick={() => setAll(true)}>
              Mostrar mais {file.lines.length - MAX_LINES} linhas
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
