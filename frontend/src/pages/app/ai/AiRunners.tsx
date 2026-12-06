import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bot, Loader2, MonitorSmartphone } from "lucide-react";
import { aiApi } from "@/lib/ai";
import { RemoteAccessButton } from "@/components/ai/RemoteAccessButton";

/** Machines running sisflow-agent: online status, what they are doing, and remote access (RustDesk). */
export default function AiRunners() {
  const { data: runners = [], isLoading } = useQuery({ queryKey: ["ai-runners"], queryFn: aiApi.runners, refetchInterval: 15_000 });
  const { data: ra } = useQuery({ queryKey: ["ai-remote-access"], queryFn: aiApi.remoteAccess, staleTime: 5 * 60_000 });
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
      {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : !runners.length ? (
        <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">
          Nenhuma máquina conectada ainda. Rode <code className="rounded bg-muted px-1.5 py-0.5">sisflow-agent monitor</code> numa máquina (runner atualizado) e ela aparece aqui.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {runners.map((r) => (
            <div key={r.id} className="sf-panel flex flex-col gap-3 p-4">
              <div className="flex items-start gap-3">
                <MonitorSmartphone className={`mt-0.5 h-5 w-5 ${r.online ? "text-emerald-600" : "text-muted-foreground"}`} />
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
              {r.activeRunId && (
                <Link to={`/app/ai/runs/${r.activeRunId}`} className="flex items-center gap-2 rounded-md bg-primary/5 px-3 py-2 text-sm hover:bg-primary/10">
                  <Bot className="h-4 w-4 animate-pulse text-primary" /><span className="font-mono text-xs">{r.activeRunKey}</span><span className="truncate">{r.activeRunTitle}</span>
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
