import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDownIcon, ArrowUpIcon, CircleNotchIcon, DevicesIcon, KeyIcon, ListNumbersIcon, RobotIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { aiApi, errorMessage, type GitAccountView, type RunnerView } from "@/lib/ai";
import { api as appApi } from "@/lib/api";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RemoteAccessButton } from "@/components/ai/RemoteAccessButton";

/** Machines running sisflow-agent: online status, what they are doing, and remote access (RustDesk). */
export default function AiRunners() {
  const { data: runners = [], isLoading } = useQuery({ queryKey: ["ai-runners"], queryFn: aiApi.runners, refetchInterval: 15_000 });
  const { data: ra } = useQuery({ queryKey: ["ai-remote-access"], queryFn: aiApi.remoteAccess, staleTime: 5 * 60_000 });
  const { data: accounts = [] } = useQuery({ queryKey: ["ai-git-accounts"], queryFn: aiApi.gitAccounts, staleTime: 60_000 });
  return (
    <div className="sf-page max-w-6xl">
      <div className="sf-page-header">
        <div>
          <p className="sf-eyebrow">Esteira de IA</p>
          <h1 className="text-2xl font-semibold">Máquinas</h1>
          <p className="text-sm text-muted-foreground">Os runners que executam os cards. Cada run vai para a máquina escolhida no play (por padrão, a primeira da sua ordem); se ela estiver cheia ou desligada, a próxima da sua ordem pega.</p>
        </div>
      </div>
      {!ra?.configured && (
        <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          O servidor RustDesk privado ainda não foi configurado. <Link className="underline" to="/app/ai/settings?tab=remote">Configurar acesso remoto</Link>
        </p>
      )}
      {isLoading ? <CircleNotchIcon className="h-5 w-5 animate-spin" /> : !runners.length ? (
        <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">
          Nenhuma máquina conectada ainda. Rode <code className="rounded bg-muted px-1.5 py-0.5">sisflow-agent monitor</code> numa máquina (runner atualizado) e ela aparece aqui.
        </div>
      ) : (<>
        <MachineOrder runners={runners} />
        <ProjectDefaults runners={runners} />
        <div className="grid gap-3 md:grid-cols-2">
          {[...runners].sort((a, b) => (a.position ?? 99) - (b.position ?? 99)).map((r) => (
            <div key={r.id} className="sf-panel flex flex-col gap-3 p-4">
              <div className="flex items-start gap-3">
                <DevicesIcon className={`mt-0.5 h-5 w-5 ${r.online ? "text-emerald-600" : "text-muted-foreground"}`} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">{r.name}<span className={`text-xs font-normal ${r.online ? "text-emerald-700" : "text-muted-foreground"}`}>● {r.online ? "online" : "offline"}</span>
                    {r.position === 0 && <Badge variant="secondary" className="text-[10px]">Padrão</Badge>}
                    {r.shared && <Badge variant="outline" className="text-[10px]">Compartilhada</Badge>}
                    <span className="text-xs font-normal text-muted-foreground">{r.busyRuns}/{r.maxRuns} runs</span></p>
                  <p className="text-xs text-muted-foreground">
                    {[r.os, r.version && `agent ${r.version}`, `token "${r.tokenName}"`, r.customerName && `cliente ${r.customerName}`, !r.mine && r.ownerName].filter(Boolean).join(" · ")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    RustDesk: {r.rustdeskId ? <span className="font-mono">{r.rustdeskId}</span> : "não detectado"}
                    {r.lastSeenAt && !r.online && ` · visto ${new Date(r.lastSeenAt).toLocaleString("pt-BR")}`}
                  </p>
                </div>
                <RemoteAccessButton runner={r} />
              </div>
              {r.mine && <RunnerLimit runner={r} />}
              {r.mine && <RunnerGitAccounts runner={r} accounts={accounts} />}
              {r.activeRunId && (
                <Link to={`/app/ai/runs/${r.activeRunId}`} className="flex items-center gap-2 rounded-md bg-primary/5 px-3 py-2 text-sm hover:bg-primary/10">
                  <RobotIcon className="h-4 w-4 animate-pulse text-primary" /><span className="font-mono text-xs">{r.activeRunKey}</span><span className="truncate">{r.activeRunTitle}</span>
                </Link>
              )}
            </div>
          ))}
        </div>
      </>)}
    </div>
  );
}

/** My machines in order of preference: the first is my default; when the chosen one is full or offline, the next takes the run. */
function MachineOrder({ runners }: { runners: RunnerView[] }) {
  const qc = useQueryClient();
  const mine = runners.filter((r) => r.position != null).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const others = runners.filter((r) => r.position == null);
  const save = useMutation({
    mutationFn: aiApi.setRunnerOrder,
    onSuccess: (data) => { qc.setQueryData(["ai-runners"], data); toast.success("Ordem das máquinas salva"); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (!mine.length) return null;
  const move = (i: number, d: number) => {
    const ids = mine.map((r) => r.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    save.mutate(ids);
  };
  return (
    <div className="sf-panel mb-4 p-4">
      <p className="flex items-center gap-1.5 text-sm font-medium"><ListNumbersIcon className="h-4 w-4" />Sua ordem de preferência</p>
      <p className="mb-3 text-xs text-muted-foreground">A primeira é a sua máquina padrão no play. Se a escolhida estiver cheia ou desligada, a próxima livre que tenha acesso ao projeto pega o run. Máquinas compartilhadas com a empresa só pegam seus runs se estiverem nesta lista ou forem escolhidas no play.</p>
      <ol className="space-y-1.5">
        {mine.map((r, i) => (
          <li key={r.id} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <span className="w-5 text-xs text-muted-foreground">{i + 1}.</span>
            <span className="flex-1 truncate font-medium">{r.name}{r.shared && <span className="font-normal text-muted-foreground"> · compartilhada{r.ownerName ? ` por ${r.ownerName}` : ""}</span>}</span>
            {i === 0 && <Badge variant="secondary" className="text-[10px]">Padrão</Badge>}
            <span className={`text-xs ${r.online ? "text-emerald-700" : "text-muted-foreground"}`}>{r.online ? "ligada" : "desligada"} · {r.busyRuns}/{r.maxRuns}</span>
            <Button size="icon" variant="ghost" className="h-7 w-7" disabled={i === 0 || save.isPending} onClick={() => move(i, -1)} title="Subir"><ArrowUpIcon className="h-3.5 w-3.5" /></Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" disabled={i === mine.length - 1 || save.isPending} onClick={() => move(i, 1)} title="Descer"><ArrowDownIcon className="h-3.5 w-3.5" /></Button>
          </li>
        ))}
      </ol>
      {others.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{others.length} máquina(s) de outras pessoas não podem rodar seus runs (o token delas não é compartilhado com a empresa).</p>}
    </div>
  );
}

/** My default machine per project: comes before my general order when I press Play without choosing a machine. */
function ProjectDefaults({ runners }: { runners: RunnerView[] }) {
  const qc = useQueryClient();
  const mine = runners.filter((r) => r.position != null).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const { data: defaults = [] } = useQuery({ queryKey: ["ai-runner-project-defaults"], queryFn: aiApi.runnerProjectDefaults });
  const { data: projects = [] } = useQuery({ queryKey: ["kb-spaces"], queryFn: appApi.kbSpaces, staleTime: 60_000 });
  const [projectId, setProjectId] = useState("");
  const save = useMutation({
    mutationFn: ({ project, runner }: { project: string; runner: string | null }) => aiApi.setRunnerProjectDefault(project, runner),
    onSuccess: (data) => { qc.setQueryData(["ai-runner-project-defaults"], data); setProjectId(""); toast.success("Padrão por projeto salvo"); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (mine.length < 2) return null; // with one machine there is nothing to choose
  const free = projects.filter((p) => !defaults.some((d) => d.projectId === p.projectId));
  return (
    <div className="sf-panel mb-4 p-4">
      <p className="text-sm font-medium">Padrão por projeto</p>
      <p className="mb-3 text-xs text-muted-foreground">Ex.: projetos da empresa na máquina da empresa. Vale antes da ordem acima quando você dá play sem escolher a máquina; se ela estiver cheia ou desligada, a ordem acima decide quem pega.</p>
      <div className="space-y-1.5">
        {defaults.map((d) => (
          <div key={d.projectId} className="flex items-center gap-2 text-sm">
            <span className="flex-1 truncate">{d.projectName}</span>
            <Select value={d.runnerId} onValueChange={(v) => save.mutate({ project: d.projectId, runner: v === "none" ? null : v })} disabled={save.isPending}>
              <SelectTrigger className="h-8 w-56 text-xs" aria-label={`Máquina padrão de ${d.projectName}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {mine.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                <SelectItem value="none">Remover (usar a ordem)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ))}
        {free.length > 0 && (
          <div className="flex items-center gap-2 text-sm">
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger className="h-8 flex-1 text-xs" aria-label="Projeto"><SelectValue placeholder="Adicionar projeto…" /></SelectTrigger>
              <SelectContent>{free.map((p) => <SelectItem key={p.projectId} value={p.projectId}>{p.projectName}</SelectItem>)}</SelectContent>
            </Select>
            <Select value="" onValueChange={(v) => save.mutate({ project: projectId, runner: v })} disabled={!projectId || save.isPending}>
              <SelectTrigger className="h-8 w-56 text-xs" aria-label="Máquina"><SelectValue placeholder="Máquina…" /></SelectTrigger>
              <SelectContent>{mine.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
      </div>
    </div>
  );
}

/** How many runs this machine executes at the same time (each in its own worktree). */
function RunnerLimit({ runner }: { runner: RunnerView }) {
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (n: number) => aiApi.setRunnerMaxRuns(runner.id, n),
    onSuccess: (data) => { qc.setQueryData(["ai-runners"], data); toast.success(`${runner.name}: até ${data.find((r) => r.id === runner.id)?.maxRuns} run(s) ao mesmo tempo`); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="flex items-center gap-2 border-t pt-3 text-xs">
      <span className="flex-1 text-muted-foreground">Runs ao mesmo tempo nesta máquina</span>
      <Select value={String(runner.maxRuns)} onValueChange={(v) => save.mutate(Number(v))} disabled={save.isPending}>
        <SelectTrigger className="h-8 w-20 text-xs" aria-label={`Runs ao mesmo tempo em ${runner.name}`}><SelectValue /></SelectTrigger>
        <SelectContent>{Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

/** Which of my Git accounts this machine uses on each host: the token sent to it for git, gh and the pull request. */
function RunnerGitAccounts({ runner, accounts }: { runner: RunnerView; accounts: GitAccountView[] }) {
  const qc = useQueryClient();
  const chosen = runner.gitAccounts ?? {};
  const save = useMutation({
    mutationFn: (ids: string[]) => aiApi.setRunnerGitAccounts(runner.id, ids),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ai-runners"] }); toast.success(`Conta Git de ${runner.name} atualizada`); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const hosts = [...new Set(accounts.map((a) => a.host))].sort();
  if (!hosts.length) return null;
  const pick = (host: string, accountId: string) => {
    const next = { ...chosen };
    if (accountId === "default") delete next[host]; else next[host] = accountId;
    save.mutate(Object.values(next));
  };
  return (
    <div className="space-y-1.5 border-t pt-3">
      <p className="flex items-center gap-1.5 text-xs font-medium"><KeyIcon className="h-3.5 w-3.5" />Conta Git usada nesta máquina</p>
      {hosts.map((host) => {
        const options = accounts.filter((a) => a.host === host);
        return (
          <div key={host} className="flex items-center gap-2 text-xs">
            <span className="w-32 shrink-0 truncate text-muted-foreground" title={host}>{host}</span>
            <Select value={chosen[host] ?? "default"} onValueChange={(v) => pick(host, v)} disabled={save.isPending}>
              <SelectTrigger className="h-8 flex-1 text-xs" aria-label={`Conta Git para ${host}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Padrão ({options[0].name}{options[0].login ? ` · ${options[0].login}` : ""})</SelectItem>
                {options.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}{a.login ? ` · ${a.login}` : ""}{a.executor === "RUNNER" ? " · gh local" : !a.hasToken ? " · sem token" : ""}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        );
      })}
    </div>
  );
}
