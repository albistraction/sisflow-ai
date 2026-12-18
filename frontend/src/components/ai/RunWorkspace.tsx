import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ArrowsClockwiseIcon, ChatCircleTextIcon, CaretDownIcon, CaretRightIcon, CircleNotchIcon, FileIcon, FloppyDiskIcon, FolderIcon, FolderOpenIcon, GitCommitIcon, PencilSimpleIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { aiApi, errorMessage, workspaceCall, type DiffSnapshot, type FileResult, type RunView, type RunnerView, type TreeEntry, type TreeResult } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DiffView } from "./DiffView";

const STATUS_COLOR: Record<string, string> = { A: "text-emerald-600", M: "text-amber-600", D: "text-red-600" };

/** "Alterações" tab: the last diff the runner saved, refreshable live from the machine. */
export function RunChanges({ run, runner, onOpenFile }: { run: RunView; runner?: RunnerView | null; onOpenFile: (path: string) => void }) {
  const { data: saved, isLoading } = useQuery({ queryKey: ["ai-run-diff", run.id], queryFn: () => aiApi.runDiff(run.id), refetchInterval: 15_000 });
  const [live, setLive] = useState<DiffSnapshot | null>(null);
  const refresh = useMutation({
    mutationFn: () => workspaceCall<DiffSnapshot>(run.id, "diff"),
    onSuccess: (d) => setLive(d),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const diff = live ?? saved;
  return (
    <div className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {diff ? <>Branch <span className="font-mono">{diff.branch}</span> comparada com <span className="font-mono">{diff.base}</span>
            {live ? " · ao vivo da máquina" : diff.capturedAt ? ` · salvo em ${new Date(diff.capturedAt).toLocaleString("pt-BR")}` : ""}
            {diff.uncommitted ? ` · ${diff.uncommitted} arquivo(s) sem commit` : ""}</> : null}
        </span>
        <Button size="sm" variant="outline" onClick={() => refresh.mutate()} disabled={refresh.isPending || !runner?.online}
          title={runner?.online ? "Pede o diff atual à máquina do runner" : "A máquina do runner está offline"}>
          {refresh.isPending ? <CircleNotchIcon className="mr-2 h-4 w-4 animate-spin" /> : <ArrowsClockwiseIcon className="mr-2 h-4 w-4" />}Atualizar da máquina
        </Button>
      </div>
      {isLoading ? <CircleNotchIcon className="h-4 w-4 animate-spin" />
        : diff ? <DiffView patch={diff.patch} files={diff.files} truncated={diff.truncated} onOpenFile={onOpenFile} />
        : <p className="text-sm text-muted-foreground">Ainda não há diff deste run. Ele aparece depois do primeiro passo que mexe no código (runner atualizado).</p>}
    </div>
  );
}

/** "Arquivos" tab: the run's worktree on the runner — browse, read, edit, save, commit + push. */
export function RunFiles({ run, runner, openPath }: { run: RunView; runner?: RunnerView | null; openPath?: string | null }) {
  const qc = useQueryClient();
  const [dirs, setDirs] = useState<Record<string, TreeResult>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set([""]));
  const [loadingDir, setLoadingDir] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<FileResult | null>(null);
  const [loadingFile, setLoadingFile] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [commitOpen, setCommitOpen] = useState(false);
  const [message, setMessage] = useState(`${run.itemKey}: ajustes pelo SisFlow`);
  const terminal = !["QUEUED", "CLAIMED", "RUNNING", "WAITING_APPROVAL"].includes(run.status);
  const { data: diff } = useQuery({ queryKey: ["ai-run-diff", run.id], queryFn: () => aiApi.runDiff(run.id) });

  const loadDir = async (path: string) => {
    setLoadingDir(path);
    try {
      const t = await workspaceCall<TreeResult>(run.id, "tree", { path });
      setDirs((d) => ({ ...d, [path]: t }));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoadingDir(null);
    }
  };
  const openFile = async (path: string) => {
    if (editing && !confirm("Descartar a edição atual?")) return;
    setEditing(false);
    setLoadingFile(path);
    try {
      setFile(await workspaceCall<FileResult>(run.id, "file", { path }));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoadingFile(null);
    }
  };
  useEffect(() => { loadDir(""); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [run.id]);
  useEffect(() => {
    if (!openPath) return;
    const parts = openPath.split("/");
    const parents = parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join("/"));
    setExpanded((e) => new Set([...e, ...parents]));
    parents.forEach((p) => { if (!dirs[p]) loadDir(p); });
    openFile(openPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openPath]);

  const toggle = (path: string) => {
    const next = new Set(expanded);
    if (next.has(path)) next.delete(path); else { next.add(path); if (!dirs[path]) loadDir(path); }
    setExpanded(next);
  };
  const refreshAll = () => { setDirs({}); Array.from(expanded).forEach(loadDir); };

  const save = useMutation({
    mutationFn: () => workspaceCall(run.id, "write", { path: file!.path, content: draft }),
    onSuccess: () => {
      setFile({ ...file!, content: draft, live: true });
      setEditing(false);
      toast.success("Arquivo salvo na máquina do runner");
      refreshAll();
      qc.invalidateQueries({ queryKey: ["ai-run-diff", run.id] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const commit = useMutation({
    mutationFn: () => workspaceCall<{ committed: boolean; pushed: boolean; sha: string }>(run.id, "commit", { message, push: true }),
    onSuccess: (r) => {
      setCommitOpen(false);
      toast.success(r.committed ? `Commit ${r.sha}${r.pushed ? " enviado" : ""}` : r.pushed ? "Nada novo para commitar; branch enviada" : "Nada novo para commitar");
      refreshAll();
      qc.invalidateQueries({ queryKey: ["ai-run-diff", run.id] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const root = dirs[""];
  const fileDiff = file && diff?.files.some((f) => f.path === file.path);
  return (
    <div className="grid min-h-[60vh] lg:grid-cols-[280px_1fr]">
      <div className="border-b lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between border-b px-3 py-2 text-xs">
          <span className="text-muted-foreground">{root ? (root.live ? "Worktree na máquina" : "Branch (worktree removido)") : "Arquivos"}</span>
          <div className="flex gap-1">
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={refreshAll} title="Recarregar"><ArrowsClockwiseIcon className="h-3.5 w-3.5" /></Button>
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={!terminal} onClick={() => setCommitOpen(true)}
              title={terminal ? "git add -A, commit e push da branch" : "Espere o run terminar"}><GitCommitIcon className="mr-1 h-3.5 w-3.5" />Commit</Button>
          </div>
        </div>
        <div className="max-h-[70vh] overflow-auto p-1.5 text-sm">
          {error && !root && (
            <div className="space-y-2 p-2 text-xs">
              <p className="text-red-700">{error}</p>
              {!runner?.online && <p className="text-muted-foreground">Os arquivos são lidos direto da máquina que rodou o card. Enquanto ela estiver offline, veja o diff salvo em <b>Alterações</b>.</p>}
              <Button size="sm" variant="outline" onClick={() => loadDir("")}>Tentar de novo</Button>
            </div>
          )}
          {!root && !error && <p className="flex items-center gap-2 p-2 text-xs text-muted-foreground"><CircleNotchIcon className="h-3.5 w-3.5 animate-spin" />Pedindo os arquivos à máquina…</p>}
          {root && <TreeLevel path="" dirs={dirs} expanded={expanded} loadingDir={loadingDir} selected={file?.path} onToggle={toggle} onOpen={openFile} depth={0} />}
        </div>
      </div>

      <div className="min-w-0">
        {loadingFile ? <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><CircleNotchIcon className="h-4 w-4 animate-spin" />Abrindo {loadingFile}…</p>
          : !file ? <p className="p-4 text-sm text-muted-foreground">Escolha um arquivo à esquerda.</p>
          : (
            <div className="flex h-full flex-col">
              <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-xs">
                <span className="min-w-0 flex-1 truncate font-mono">{file.path}</span>
                {file.live === false && <span className="text-muted-foreground">(da branch)</span>}
                {!editing && file.content !== undefined && (
                  <Button size="sm" variant="outline" className="h-7" disabled={!terminal} title={terminal ? "Editar na máquina do runner" : "Espere o run terminar"}
                    onClick={() => { setDraft(file.content ?? ""); setEditing(true); }}><PencilSimpleIcon className="mr-1.5 h-3.5 w-3.5" />Editar</Button>
                )}
                {editing && (
                  <>
                    <Button size="sm" variant="ghost" className="h-7" onClick={() => setEditing(false)}><XIcon className="mr-1.5 h-3.5 w-3.5" />Cancelar</Button>
                    <Button size="sm" className="h-7" onClick={() => save.mutate()} disabled={save.isPending}>
                      {save.isPending ? <CircleNotchIcon className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <FloppyDiskIcon className="mr-1.5 h-3.5 w-3.5" />}Salvar
                    </Button>
                  </>
                )}
              </div>
              {file.binary ? <p className="p-4 text-sm text-muted-foreground">Arquivo binário ({file.size} bytes).</p>
                : file.tooLarge ? <p className="p-4 text-sm text-muted-foreground">Arquivo grande demais para abrir no app ({Math.round(file.size / 1024)} KB).</p>
                : editing ? (
                  <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck={false}
                    onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save.mutate(); } }}
                    className="min-h-[60vh] flex-1 resize-none rounded-none border-0 font-mono text-[12px] leading-5 focus-visible:ring-0" />
                ) : (
                  <div className="max-h-[70vh] overflow-auto">
                    <CodeView text={file.content ?? ""} />
                    {fileDiff && diff && (
                      <div className="border-t p-3">
                        <p className="mb-2 text-xs font-semibold text-muted-foreground">Alterações neste arquivo (último diff salvo)</p>
                        <DiffView patch={diff.patch} files={diff.files} only={file.path} />
                      </div>
                    )}
                  </div>
                )}
            </div>
          )}
      </div>

      <Dialog open={commitOpen} onOpenChange={setCommitOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Commit e push</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Faz <code>git add -A</code>, commit e push da branch <span className="font-mono">{run.branchName}</span> na máquina do runner. Se já houver PR, ele é atualizado.</p>
          <Input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCommitOpen(false)}>Cancelar</Button>
            <Button onClick={() => commit.mutate()} disabled={commit.isPending || !message.trim()}>
              {commit.isPending && <CircleNotchIcon className="mr-2 h-4 w-4 animate-spin" />}Commit e push
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TreeLevel({ path, dirs, expanded, loadingDir, selected, onToggle, onOpen, depth }: {
  path: string; dirs: Record<string, TreeResult>; expanded: Set<string>; loadingDir: string | null; selected?: string;
  onToggle: (p: string) => void; onOpen: (p: string) => void; depth: number;
}) {
  const level = dirs[path];
  if (!level) return loadingDir === path ? <p className="py-1 text-xs text-muted-foreground" style={{ paddingLeft: depth * 12 + 24 }}>carregando…</p> : null;
  return (
    <ul>
      {level.entries.map((e: TreeEntry) => {
        const open = expanded.has(e.path);
        return (
          <li key={e.path}>
            <button type="button" onClick={() => (e.type === "dir" ? onToggle(e.path) : onOpen(e.path))}
              className={`flex w-full items-center gap-1 rounded px-1.5 py-0.5 text-left hover:bg-muted ${selected === e.path ? "bg-muted font-medium" : ""}`}
              style={{ paddingLeft: depth * 12 + 6 }}>
              {e.type === "dir" ? (open ? <CaretDownIcon className="h-3.5 w-3.5 shrink-0" /> : <CaretRightIcon className="h-3.5 w-3.5 shrink-0" />) : <span className="w-3.5 shrink-0" />}
              {e.type === "dir" ? (open ? <FolderOpenIcon className="h-3.5 w-3.5 shrink-0 text-sky-600" /> : <FolderIcon className="h-3.5 w-3.5 shrink-0 text-sky-600" />)
                : <FileIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
              <span className={`truncate ${e.status ? STATUS_COLOR[e.status] ?? "" : ""}`}>{e.name}</span>
              {e.status && e.type === "file" && <span className={`ml-auto pl-1 text-[10px] font-semibold ${STATUS_COLOR[e.status] ?? ""}`}>{e.status}</span>}
            </button>
            {e.type === "dir" && open && <TreeLevel path={e.path} dirs={dirs} expanded={expanded} loadingDir={loadingDir} selected={selected} onToggle={onToggle} onOpen={onOpen} depth={depth + 1} />}
          </li>
        );
      })}
    </ul>
  );
}

function CodeView({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <table className="w-full border-collapse font-mono text-[12px] leading-5">
      <tbody>
        {lines.map((l, i) => (
          <tr key={i}>
            <td className="w-12 select-none border-r px-2 text-right align-top text-muted-foreground/70">{i + 1}</td>
            <td className="whitespace-pre px-3">{l}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** "Pedir ajuste": a new run on the same branch, worktree and Claude session with one instruction. */
export function FollowUpButton({ run }: { run: RunView }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [commitAndPush, setCommitAndPush] = useState(true);
  const send = useMutation({
    mutationFn: () => aiApi.followUp(run.id, { instruction, commitAndPush }),
    onSuccess: (r) => { setOpen(false); setInstruction(""); qc.invalidateQueries({ queryKey: ["ai-runs"] }); navigate(`/app/ai/runs/${r.id}`); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}><ChatCircleTextIcon className="mr-2 h-4 w-4" />Pedir ajuste</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader><DialogTitle>Pedir ajuste à IA</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">O agente continua na mesma branch (<span className="font-mono">{run.branchName}</span>), com o mesmo worktree e a mesma conversa. Se já houver PR, ele é atualizado.</p>
          <Textarea rows={6} value={instruction} onChange={(e) => setInstruction(e.target.value)} maxLength={8000}
            placeholder="Ex.: o botão de sair precisa pedir confirmação antes; ajuste também o teste." autoFocus />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={commitAndPush} onChange={(e) => setCommitAndPush(e.target.checked)} />Fazer commit e push no final</label>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={() => send.mutate()} disabled={send.isPending || !instruction.trim()}>
              {send.isPending && <CircleNotchIcon className="mr-2 h-4 w-4 animate-spin" />}Enviar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
