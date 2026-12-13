import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { GitBranchIcon, GitPullRequestIcon, GithubLogoIcon, PlayIcon, RobotIcon } from "@phosphor-icons/react";
import { aiApi, ACTIVE_STATUSES } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { PlayDialog } from "./PlayDialog";
import { RunRow } from "./RunBits";
import { RunPipeline, RunQuestions } from "./PrPipeline";

/** Play button for the ticket header. */
export function TicketPlayButton({ ticketId, title }: { ticketId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const { data: runs = [] } = useQuery({ queryKey: ["ai-runs", ticketId], queryFn: () => aiApi.runs(ticketId), refetchInterval: 5000 });
  const active = runs.find((r) => ACTIVE_STATUSES.includes(r.status));
  return (
    <>
      <Button size="sm" className="gap-2" disabled={!!active} onClick={() => setOpen(true)} title={active ? "Já existe um run ativo" : "Desenvolver com IA"}>
        {active ? <RobotIcon className="h-4 w-4 animate-pulse" /> : <PlayIcon className="h-4 w-4" />}{active ? "IA trabalhando…" : "Play"}
      </Button>
      <PlayDialog open={open} onOpenChange={setOpen} source={{ ticketId }} title={title} />
    </>
  );
}

/** Card ↔ code link: the project's repository, the card's branch and its pull request. */
export function TicketGitLink({ ticketId, branch, pullRequestUrl }: { ticketId: string; branch?: string; pullRequestUrl?: string }) {
  const { data: preview } = useQuery({ queryKey: ["ai-preview", ticketId], queryFn: () => aiApi.preview({ ticketId }), staleTime: 60_000 });
  const { data: runs = [] } = useQuery({ queryKey: ["ai-runs", ticketId], queryFn: () => aiApi.runs(ticketId), refetchInterval: 5000 });
  const latest = runs[0];
  const repo = preview?.repositories.find((r) => r.id === (latest?.repositoryId ?? preview?.defaultRepositoryId)) ?? preview?.repositories[0];
  const pr = pullRequestUrl || runs.find((r) => r.pullRequestUrl)?.pullRequestUrl;
  const br = branch || latest?.branchName;
  const prNumber = pr?.match(/(?:pull|pullrequest)\/(\d+)/)?.[1];
  if (!preview) return null;
  const linkCls = "inline-flex items-center gap-1 hover:text-foreground hover:underline";
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {repo ? (
        <a href={repo.webUrl} target="_blank" rel="noreferrer" className={linkCls} title={`Repositório do projeto ${preview.projectName ?? ""}`}>
          <GithubLogoIcon className="h-3.5 w-3.5" />{repo.fullName}
        </a>
      ) : (
        <Link to="/app/ai/settings?tab=repos" className={linkCls}><GithubLogoIcon className="h-3.5 w-3.5" />Ligar repositório ao projeto</Link>
      )}
      {br && (repo?.webUrl
        ? <a href={repo.provider === "AZURE_REPOS" ? `${repo.webUrl}?version=GB${encodeURIComponent(br)}` : `${repo.webUrl}/tree/${br}`} target="_blank" rel="noreferrer" className={`${linkCls} font-mono`}><GitBranchIcon className="h-3.5 w-3.5" />{br}</a>
        : <span className="inline-flex items-center gap-1 font-mono"><GitBranchIcon className="h-3.5 w-3.5" />{br}</span>)}
      {pr && <a href={pr} target="_blank" rel="noreferrer" className={`${linkCls} text-emerald-700 dark:text-emerald-400`}><GitPullRequestIcon className="h-3.5 w-3.5" />PR{prNumber ? ` #${prNumber}` : ""}</a>}
    </div>
  );
}

/** Runs history tab for a ticket. */
export function TicketAiRuns({ ticketId }: { ticketId: string }) {
  const { data: runs = [] } = useQuery({ queryKey: ["ai-runs", ticketId], queryFn: () => aiApi.runs(ticketId), refetchInterval: 5000 });
  if (!runs.length) return <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">Nenhum run de IA neste card. Use o botão Play para começar.</div>;
  const active = runs.find((r) => ACTIVE_STATUSES.includes(r.status));
  const withPr = runs.find((r) => r.pullRequestUrl);
  return (
    <div>
      {active && <RunQuestions runId={active.id} live />}
      {withPr && <RunPipeline runId={withPr.id} pullRequestUrl={withPr.pullRequestUrl} live={ACTIVE_STATUSES.includes(withPr.status)} />}
      <div className="divide-y rounded-xl border">{runs.map((r) => <RunRow key={r.id} run={r} />)}</div>
    </div>
  );
}
