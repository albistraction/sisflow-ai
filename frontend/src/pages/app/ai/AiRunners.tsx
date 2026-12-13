import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CircleNotchIcon, DevicesIcon, KeyIcon, RobotIcon } from "@phosphor-icons/react";
import { aiApi, errorMessage, type GitAccountView, type RunnerView } from "@/lib/ai";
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
          <p className="text-sm text-muted-foreground">Os runners que executam os cards. Arquivos, diffs e ajustes ficam em cada run; o acesso remoto é para quando algo der errado.</p>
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
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {runners.map((r) => (
            <div key={r.id} className="sf-panel flex flex-col gap-3 p-4">
              <div className="flex items-start gap-3">
                <DevicesIcon className={`mt-0.5 h-5 w-5 ${r.online ? "text-emerald-600" : "text-muted-foreground"}`} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium">{r.name}<span className={`text-xs font-normal ${r.online ? "text-emerald-700" : "text-muted-foreground"}`}>● {r.online ? "online" : "offline"}</span></p>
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
              {r.mine && <RunnerGitAccounts runner={r} accounts={accounts} />}
              {r.activeRunId && (
                <Link to={`/app/ai/runs/${r.activeRunId}`} className="flex items-center gap-2 rounded-md bg-primary/5 px-3 py-2 text-sm hover:bg-primary/10">
                  <RobotIcon className="h-4 w-4 animate-pulse text-primary" /><span className="font-mono text-xs">{r.activeRunKey}</span><span className="truncate">{r.activeRunTitle}</span>
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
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
