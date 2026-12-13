import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { ArrowCounterClockwiseIcon, ArrowLeftIcon, ArrowSquareOutIcon, CaretDownIcon, CheckCircleIcon, CheckIcon, CircleIcon, CircleNotchIcon, GitBranchIcon, GitPullRequestIcon, ProhibitIcon, SquareIcon, XCircleIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { aiApi, ACTIVE_STATUSES, errorMessage, type RunEvent } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { RunStatusBadge } from "@/components/ai/RunBits";
import { RunPipeline, RunQuestions } from "@/components/ai/PrPipeline";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RemoteAccessButton } from "@/components/ai/RemoteAccessButton";
import { FollowUpButton, RunChanges, RunFiles } from "@/components/ai/RunWorkspace";

export default function AiRunDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: run } = useQuery({
    queryKey: ["ai-run", id], queryFn: () => aiApi.run(id),
    refetchInterval: (q) => (q.state.data && !ACTIVE_STATUSES.includes(q.state.data.status) ? false : 2500),
  });
  const [events, setEvents] = useState<RunEvent[]>([]);
  const lastId = useRef(0);
  const [showDebug, setShowDebug] = useState(false);
  const [tab, setTab] = useState("activity");
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [filesSeen, setFilesSeen] = useState(false);
  useEffect(() => { if (tab === "files") setFilesSeen(true); }, [tab]);
  const { data: runner } = useQuery({ queryKey: ["ai-run-runner", id], queryFn: () => aiApi.runnerOf(id), refetchInterval: 30_000, enabled: !!id });
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => { setEvents([]); lastId.current = 0; }, [id]);
  const isActive = run ? ACTIVE_STATUSES.includes(run.status) : true;
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const next = await aiApi.events(id, lastId.current);
        if (next.length && !stop) { lastId.current = next[next.length - 1].id; setEvents((prev) => [...prev, ...next]); }
      } catch { /* transient */ }
    };
    tick();
    const t = setInterval(tick, isActive ? 2000 : 15000);
    return () => { stop = true; clearInterval(t); };
  }, [id, isActive]);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [events.length]);

  const act = (fn: () => Promise<unknown>, ok: string) => ({ mutationFn: fn, onSuccess: () => { qc.invalidateQueries({ queryKey: ["ai-run", id] }); qc.invalidateQueries({ queryKey: ["ai-runs"] }); toast.success(ok); }, onError: (e: unknown) => toast.error(errorMessage(e)) });
  const cancel = useMutation(act(() => aiApi.cancel(id), "Run cancelado"));
  const approve = useMutation(act(() => aiApi.approve(id), "Aprovado — o runner vai continuar"));
  const retry = useMutation({ mutationFn: (restart: boolean) => aiApi.retry(id, restart), onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["ai-runs"] }); navigate(`/app/ai/runs/${r.id}`); }, onError: (e) => toast.error(errorMessage(e)) });

  if (!run) return <div className="sf-page"><CircleNotchIcon className="h-5 w-5 animate-spin" /></div>;
  const stepState = (i: number) => {
    const evs = events.filter((e) => e.stepIndex === i && e.kind.startsWith("STEP_"));
    const last = evs[evs.length - 1]?.kind;
    if (last === "STEP_SUCCEEDED") return "done";
    if (last === "STEP_FAILED") return "failed";
    if (last === "STEP_SKIPPED") return "skipped";
    if (last === "STEP_STARTED") return run.status === "WAITING_APPROVAL" ? "waiting" : isActive ? "running" : "failed";
    return "pending";
  };
  const visible = events.filter((e) => showDebug || e.level !== "DEBUG");

  return (
    <div className="sf-page max-w-6xl">
      <Link to="/app/ai" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="h-4 w-4" />Esteira de IA</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2"><span className="font-mono text-sm text-muted-foreground">{run.itemKey}</span><RunStatusBadge status={run.status} /></div>
          <h1 className="mt-1 text-2xl font-semibold">{run.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span>Workflow: {run.workflowName}</span>
            {run.branchName && <span className="inline-flex items-center gap-1"><GitBranchIcon className="h-3.5 w-3.5" />{run.branchName}{run.baseBranch ? ` ← ${run.baseBranch}` : ""}</span>}
            {run.repository && <span>Repo: {run.repository}</span>}
            {run.runnerHost ? <span>Runner: {run.runnerHost}</span> : run.targetRunnerName && <span>Máquina: {run.targetRunnerName}</span>}
            {run.retryOfRunId && <Link to={`/app/ai/runs/${run.retryOfRunId}`} className="underline">{run.resumeFromStep ? `Continuação (do passo ${run.resumeFromStep + 1})` : "Nova tentativa"} de um run anterior</Link>}
            {run.sourceUrl && <a href={run.sourceUrl} target={run.source === "ADO" ? "_blank" : undefined} rel="noreferrer" className="inline-flex items-center gap-1 underline">Abrir card<ArrowSquareOutIcon className="h-3 w-3" /></a>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <RemoteAccessButton runner={runner} />
          {!isActive && run.branchName && <FollowUpButton run={run} />}
          {run.pullRequestUrl && <Button asChild size="sm" variant="outline"><a href={run.pullRequestUrl} target="_blank" rel="noreferrer"><GitPullRequestIcon className="mr-2 h-4 w-4 text-emerald-600" />Ver PR</a></Button>}
          {run.status === "WAITING_APPROVAL" && <Button size="sm" onClick={() => approve.mutate()} disabled={approve.isPending}><CheckIcon className="mr-2 h-4 w-4" />Aprovar e continuar</Button>}
          {isActive && <Button size="sm" variant="outline" onClick={() => cancel.mutate()} disabled={cancel.isPending}><SquareIcon className="mr-2 h-4 w-4" />Cancelar</Button>}
          {!isActive && (run.status === "SUCCEEDED"
            ? <Button size="sm" variant="outline" onClick={() => retry.mutate(true)} disabled={retry.isPending}><ArrowCounterClockwiseIcon className="mr-2 h-4 w-4" />Rodar de novo</Button>
            : <div className="flex">
                <Button size="sm" variant="outline" className="rounded-r-none" onClick={() => retry.mutate(false)} disabled={retry.isPending}
                  title={`Continua do passo "${run.stepNames[run.currentStep] ?? ""}", reaproveitando o que já foi feito`}>
                  <ArrowCounterClockwiseIcon className="mr-2 h-4 w-4" />Tentar novamente
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button size="sm" variant="outline" className="rounded-l-none border-l-0 px-2" disabled={retry.isPending} aria-label="Mais opções de nova tentativa"><CaretDownIcon className="h-4 w-4" /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => retry.mutate(false)}>Continuar do passo “{run.stepNames[run.currentStep] ?? run.currentStep + 1}”</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => retry.mutate(true)}>Recomeçar do primeiro passo</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>)}
        </div>
      </div>

      <RunQuestions runId={run.id} live={isActive} />
      <RunPipeline runId={run.id} pullRequestUrl={run.pullRequestUrl} live={isActive} />

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <aside className="sf-panel h-fit p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Passos</h2>
          <ol className="space-y-2.5">
            {run.stepNames.map((name, i) => {
              const s = stepState(i);
              const Icon = s === "done" ? CheckCircleIcon : s === "failed" ? XCircleIcon : s === "skipped" ? ProhibitIcon : s === "running" ? CircleNotchIcon : CircleIcon;
              const color = s === "done" ? "text-emerald-600" : s === "failed" ? "text-red-600" : s === "running" ? "text-primary animate-spin" : s === "waiting" ? "text-amber-500" : "text-muted-foreground/50";
              return <li key={i} className="flex items-center gap-2 text-sm"><Icon className={`h-4 w-4 shrink-0 ${color}`} /><span className={s === "pending" ? "text-muted-foreground" : ""}>{name}</span></li>;
            })}
          </ol>
          {run.errorMessage && <p className="mt-4 rounded-md bg-red-50 p-2 text-xs text-red-700">{run.errorMessage}</p>}
        </aside>

        <Tabs value={tab} onValueChange={setTab} className="sf-panel min-w-0">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
            <TabsList className="h-8">
              <TabsTrigger value="activity" className="text-xs">Atividade</TabsTrigger>
              <TabsTrigger value="changes" className="text-xs">Alterações</TabsTrigger>
              <TabsTrigger value="files" className="text-xs">Arquivos</TabsTrigger>
            </TabsList>
            {runner && <span className={`text-xs ${runner.online ? "text-emerald-700" : "text-muted-foreground"}`}>● {runner.name} {runner.online ? "online" : "offline"}</span>}
            {tab === "activity" && <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={showDebug} onChange={(e) => setShowDebug(e.target.checked)} />Mostrar ferramentas e git</label>}
          </header>
          <TabsContent value="activity" className="mt-0">
          <div className="max-h-[65vh] space-y-2 overflow-auto p-4 text-sm">
            {visible.map((e) => <EventLine key={e.id} event={e} />)}
            {!visible.length && <p className="text-muted-foreground">Aguardando atividade…</p>}
            {isActive && <p className="flex items-center gap-2 text-xs text-muted-foreground"><CircleNotchIcon className="h-3 w-3 animate-spin" />{run.status === "QUEUED" ? (run.targetRunnerName ? `Na fila — esperando a máquina ${run.targetRunnerName}${run.allowFallback ? " (ou outra sua, se ela estiver cheia ou desligada)" : ""}` : "Na fila — esperando um runner assumir") : "Trabalhando…"}</p>}
            <div ref={bottom} />
          </div>
          {run.resultSummary && !isActive && (
            <div className="border-t p-4"><h3 className="mb-2 text-sm font-semibold">Resumo</h3><div className="prose prose-sm max-w-none dark:prose-invert"><ReactMarkdown>{run.resultSummary}</ReactMarkdown></div></div>
          )}
          </TabsContent>
          <TabsContent value="changes" className="mt-0">
            <RunChanges run={run} runner={runner} onOpenFile={(p) => { setOpenPath(p); setTab("files"); }} />
          </TabsContent>
          <TabsContent value="files" className="mt-0" forceMount hidden={tab !== "files"}>
            {filesSeen ? <RunFiles run={run} runner={runner} openPath={openPath} /> : null}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function EventLine({ event }: { event: RunEvent }) {
  const time = new Date(event.createdAt).toLocaleTimeString("pt-BR");
  const tone = event.level === "ERROR" ? "border-red-300 bg-red-50/60" : event.level === "WARN" ? "border-amber-300 bg-amber-50/60" : event.kind === "AGENT_TEXT" ? "border-primary/30 bg-primary/5" : event.level === "DEBUG" ? "border-transparent text-muted-foreground" : "border-border";
  const markdown = event.kind === "AGENT_TEXT" || event.kind.startsWith("STEP_");
  return (
    <div className={`rounded-md border-l-2 px-3 py-1.5 ${tone}`}>
      <div className="flex gap-2">
        <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{time}</span>
        <div className={`min-w-0 flex-1 break-words ${event.level === "DEBUG" ? "font-mono text-xs" : ""}`}>
          {markdown ? <div className="prose prose-sm max-w-none dark:prose-invert"><ReactMarkdown>{event.message}</ReactMarkdown></div> : <span className="whitespace-pre-wrap">{event.message}</span>}
        </div>
      </div>
    </div>
  );
}
