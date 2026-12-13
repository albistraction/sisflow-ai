import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowSquareOutIcon, ArrowsClockwiseIcon, ChatCircleTextIcon, CheckIcon, CircleNotchIcon, GitPullRequestIcon, MinusIcon, PaperPlaneRightIcon, ProhibitIcon, XIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { aiApi, errorMessage, type PrPipeline, type PrPipelineView, type PrStage, type PrStageStatus } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const LOOK: Record<PrStageStatus, { label: string; node: string; line: string; text: string }> = {
  SUCCESS: { label: "passou", node: "border-emerald-600 bg-emerald-600 text-white", line: "bg-emerald-600", text: "text-emerald-700 dark:text-emerald-400" },
  FAILED: { label: "falhou", node: "border-red-600 bg-red-600 text-white", line: "bg-red-600", text: "text-red-700 dark:text-red-400" },
  CANCELED: { label: "cancelado", node: "border-red-600 bg-card text-red-600", line: "bg-red-600", text: "text-red-700 dark:text-red-400" },
  RUNNING: { label: "rodando", node: "border-sky-600 bg-card text-sky-600", line: "bg-sky-600", text: "text-sky-700 dark:text-sky-400" },
  PENDING: { label: "aguardando", node: "border-muted-foreground/40 bg-card text-muted-foreground", line: "bg-muted-foreground/30", text: "text-muted-foreground" },
  SKIPPED: { label: "pulado", node: "border-muted-foreground/40 bg-muted text-muted-foreground", line: "bg-muted-foreground/30", text: "text-muted-foreground" },
};
const OVERALL: Record<string, { label: string; cls: string }> = {
  SUCCESS: { label: "Pipeline passou", cls: "text-emerald-700 dark:text-emerald-400" },
  FAILED: { label: "Pipeline falhou", cls: "text-red-700 dark:text-red-400" },
  RUNNING: { label: "Pipeline rodando", cls: "text-sky-700 dark:text-sky-400" },
};

function StageIcon({ status, className }: { status: PrStageStatus; className: string }) {
  if (status === "SUCCESS") return <CheckIcon className={className} weight="bold" />;
  if (status === "FAILED") return <XIcon className={className} weight="bold" />;
  if (status === "RUNNING") return <CircleNotchIcon className={`${className} animate-spin`} weight="bold" />;
  if (status === "CANCELED") return <ProhibitIcon className={className} weight="bold" />;
  if (status === "SKIPPED") return <MinusIcon className={className} weight="bold" />;
  return null;
}

const duration = (s?: number) => (s == null ? "" : s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}min ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}min`);
const known = (s: string): PrStageStatus => (s in LOOK ? (s as PrStageStatus) : "PENDING");

/**
 * One pipeline as a stage view: a node per stage joined by lines, coloured by how the stage ended.
 * `compact` fits a board card (nodes only, names on hover); the full form puts the name under each node.
 */
export function StageLine({ stages, compact }: { stages: PrStage[]; compact?: boolean }) {
  if (compact) {
    return (
      <ol className="flex min-w-0 flex-wrap items-center gap-y-1" aria-label="Stages da pipeline">
        {stages.map((s, i) => {
          const st = known(s.status);
          return (
            <li key={i} className="flex items-center">
              {i > 0 && <span className={`h-0.5 w-2.5 ${LOOK[st].line}`} aria-hidden />}
              <span className={`grid h-3.5 w-3.5 place-items-center rounded-full border-[1.5px] ${LOOK[st].node}`} title={`${s.name}: ${LOOK[st].label}${s.durationSec != null ? ` (${duration(s.durationSec)})` : ""}`}>
                <StageIcon status={st} className="h-2 w-2" />
                <span className="sr-only">{s.name}: {LOOK[st].label}</span>
              </span>
            </li>
          );
        })}
      </ol>
    );
  }
  return (
    <ol className="flex min-w-0 items-start overflow-x-auto pb-1">
      {stages.map((s, i) => {
        const st = known(s.status);
        const node = (
          <span className={`relative z-10 grid h-7 w-7 place-items-center rounded-full border-2 ${LOOK[st].node}`}><StageIcon status={st} className="h-3.5 w-3.5" /></span>
        );
        return (
          <li key={i} className="relative flex w-28 shrink-0 flex-col items-center px-1 text-center">
            {i > 0 && <span className={`absolute right-1/2 top-[13px] h-0.5 w-full ${LOOK[st].line}`} aria-hidden />}
            {s.url ? <a href={s.url} target="_blank" rel="noreferrer" title="Abrir o log deste stage" className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary">{node}</a> : node}
            <span className="mt-1.5 line-clamp-2 text-xs leading-tight [overflow-wrap:anywhere]" title={s.name}>{s.name}</span>
            <span className={`text-[11px] ${LOOK[st].text}`}>{LOOK[st].label}{s.durationSec != null ? ` · ${duration(s.durationSec)}` : ""}</span>
          </li>
        );
      })}
    </ol>
  );
}

const hasPipeline = (v?: PrPipelineView | null): v is PrPipelineView => !!v && v.status !== "NONE" && (v.pipelines?.length ?? 0) > 0;

/** Latest pull request pipeline of every card, shared by all cards on the board. */
export function usePrPipelines() {
  return useQuery({ queryKey: ["ai-pr-pipelines"], queryFn: aiApi.prPipelines, refetchInterval: 30_000, staleTime: 15_000 });
}

/** The pipeline of a card's pull request, on the board card. Renders nothing when the PR has no pipeline. */
export function CardPipeline({ ticketId, adoWorkItemId }: { ticketId?: string; adoWorkItemId?: number }) {
  const { data = [] } = usePrPipelines();
  const view = data.find((p) => (ticketId && p.ticketId === ticketId) || (adoWorkItemId != null && p.adoWorkItemId === adoWorkItemId));
  if (!hasPipeline(view)) return null;
  const overall = OVERALL[view.status] ?? OVERALL.RUNNING;
  const shown = view.pipelines.slice(0, 3);
  return (
    <div className="mt-2 border-t border-black/10 pt-2 dark:border-white/10" title={`Pipeline do pull request · lida em ${new Date(view.updatedAt).toLocaleString("pt-BR")}`}>
      <p className={`mb-1 flex items-center gap-1 text-[11px] font-semibold ${overall.cls}`}><GitPullRequestIcon className="h-3 w-3" />{overall.label}</p>
      <div className="space-y-1">
        {shown.map((p, i) => (
          <div key={i} className="flex min-w-0 items-center gap-2">
            {view.pipelines.length > 1 && <span className="w-2/5 shrink-0 truncate text-[11px] opacity-70" title={p.name}>{p.name}</span>}
            <StageLine stages={p.stages} compact />
          </div>
        ))}
        {view.pipelines.length > shown.length && <p className="text-[11px] opacity-60">+{view.pipelines.length - shown.length} pipeline(s)</p>}
      </div>
    </div>
  );
}

/** Full stage view of a run's pull request, with "refresh" (the runner reads it again). */
export function RunPipeline({ runId, pullRequestUrl, live }: { runId: string; pullRequestUrl?: string; live?: boolean }) {
  const qc = useQueryClient();
  const { data: view } = useQuery({ queryKey: ["ai-pr-pipeline", runId], queryFn: () => aiApi.prPipeline(runId), refetchInterval: (q) => (live || q.state.data?.status === "RUNNING" ? 10_000 : 60_000), enabled: !!pullRequestUrl });
  const refresh = useMutation({
    mutationFn: () => aiApi.refreshPrPipeline(runId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ai-pr-pipeline", runId] }); qc.invalidateQueries({ queryKey: ["ai-pr-pipelines"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (!pullRequestUrl) return null;
  const overall = view ? OVERALL[view.status] : undefined;
  return (
    <section className="sf-panel mb-6 p-4">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <GitPullRequestIcon className="h-4 w-4" />Pipeline do pull request
          {overall && <span className={`text-xs font-medium ${overall.cls}`}>· {overall.label.replace("Pipeline ", "")}</span>}
        </h2>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {view?.updatedAt && <span>lida em {new Date(view.updatedAt).toLocaleString("pt-BR")}</span>}
          <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={() => refresh.mutate()} disabled={refresh.isPending} title="Pede ao runner para ler a pipeline de novo">
            <ArrowsClockwiseIcon className={`h-3.5 w-3.5 ${refresh.isPending ? "animate-spin" : ""}`} />Atualizar
          </Button>
        </div>
      </header>
      {hasPipeline(view) ? (
        <div className="space-y-4">
          {view.pipelines.map((p: PrPipeline, i) => (
            <div key={i}>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium">
                {p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">{p.name}<ArrowSquareOutIcon className="h-3 w-3" /></a> : p.name}
              </p>
              <StageLine stages={p.stages} />
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{view ? "Este pull request não tem pipeline." : "O runner ainda não leu a pipeline deste pull request. Use Atualizar (a máquina do runner precisa estar online)."}</p>
      )}
    </section>
  );
}

/** Questions Claude asked during the run; the open one gets an answer box. */
export function RunQuestions({ runId, live }: { runId: string; live?: boolean }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const { data: questions = [] } = useQuery({ queryKey: ["ai-run-questions", runId], queryFn: () => aiApi.questions(runId), refetchInterval: live ? 4000 : false });
  const answer = useMutation({
    mutationFn: (questionId: string) => aiApi.answerQuestion(runId, questionId, text.trim()),
    onSuccess: () => { setText(""); qc.invalidateQueries({ queryKey: ["ai-run-questions", runId] }); toast.success("Resposta enviada ao Claude"); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const open = live ? questions.find((q) => !q.answered) : undefined;
  if (!open) return null;
  return (
    <section className="mb-6 rounded-lg border border-amber-400/70 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><ChatCircleTextIcon className="h-4 w-4" />Claude tem uma dúvida e está esperando sua resposta</h2>
      <p className="mt-2 whitespace-pre-wrap text-sm">{open.question}</p>
      <form className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); if (text.trim()) answer.mutate(open.id); }}>
        <Textarea rows={2} maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Sua resposta…" aria-label="Resposta para o Claude" className="bg-background text-foreground"
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) answer.mutate(open.id); }} />
        <Button type="submit" size="sm" disabled={!text.trim() || answer.isPending} className="shrink-0"><PaperPlaneRightIcon className="mr-2 h-4 w-4" />Responder</Button>
      </form>
    </section>
  );
}
