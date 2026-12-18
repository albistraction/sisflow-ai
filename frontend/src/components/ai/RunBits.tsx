import { Link } from "react-router-dom";
import { CircleNotchIcon, GitPullRequestIcon, RobotIcon } from "@phosphor-icons/react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ACTIVE_STATUSES, STATUS_CLASS, STATUS_LABEL, type RunStatus, type RunView } from "@/lib/ai";

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const active = status === "RUNNING" || status === "CLAIMED";
  return (
    <span className={`inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs font-medium ${STATUS_CLASS[status]}`}>
      {active && <CircleNotchIcon className="h-3 w-3 animate-spin" />}{STATUS_LABEL[status]}
    </span>
  );
}

export function RunProgress({ run }: { run: RunView }) {
  const done = run.status === "SUCCEEDED" ? run.totalSteps : ACTIVE_STATUSES.includes(run.status) ? run.currentStep : run.currentStep;
  const pct = run.totalSteps ? Math.round((done / run.totalSteps) * 100) : 0;
  const bar = run.status === "FAILED" ? "bg-red-500" : run.status === "SUCCEEDED" ? "bg-emerald-500" : run.status === "WAITING_APPROVAL" ? "bg-amber-500" : "bg-primary";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-secondary"><div className={`h-full w-full origin-left ${bar} transition-transform duration-slow ease-in-out`} style={{ transform: `scaleX(${pct / 100})` }} /></div>
      <span className="text-[11px] text-muted-foreground">{run.stepNames[Math.min(run.currentStep, run.totalSteps - 1)] ?? "-"}</span>
    </div>
  );
}

export function RunRow({ run }: { run: RunView }) {
  return (
    <Link to={`/app/ai/runs/${run.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-secondary/40">
      <RobotIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="w-20 shrink-0 font-mono text-xs text-muted-foreground">{run.itemKey}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{run.title}</span>
        <span className="block truncate text-xs text-muted-foreground">{run.workflowName} · {run.branchName}{run.runnerHost ? ` · ${run.runnerHost}` : ""}</span>
      </span>
      <RunProgress run={run} />
      {run.pullRequestUrl && <GitPullRequestIcon className="h-4 w-4 text-emerald-600" />}
      <RunStatusBadge status={run.status} />
      <span className="hidden w-28 text-right text-xs text-muted-foreground md:block">{formatDistanceToNow(new Date(run.createdAt), { addSuffix: true, locale: ptBR })}</span>
    </Link>
  );
}
