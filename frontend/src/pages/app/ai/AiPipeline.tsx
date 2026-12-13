import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowSquareOutIcon, ArrowsClockwiseIcon, GearSixIcon, PlayIcon, RobotIcon } from "@phosphor-icons/react";
import { aiApi, ACTIVE_STATUSES, errorMessage, type AdoWorkItem } from "@/lib/ai";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PlayDialog } from "@/components/ai/PlayDialog";
import { RunRow } from "@/components/ai/RunBits";

export default function AiPipeline() {
  const { data: runs = [], isLoading } = useQuery({ queryKey: ["ai-runs"], queryFn: () => aiApi.runs(), refetchInterval: 4000 });
  const active = runs.filter((r) => ACTIVE_STATUSES.includes(r.status));
  const history = runs.filter((r) => !ACTIVE_STATUSES.includes(r.status));
  const { data: tokens = [] } = useQuery({ queryKey: ["ai-tokens"], queryFn: aiApi.tokens });
  const lastSeen = tokens.filter((t) => !t.revokedAt && t.lastUsedAt).sort((a, b) => b.lastUsedAt!.localeCompare(a.lastUsedAt!))[0];
  const runnerOnline = lastSeen && Date.now() - new Date(lastSeen.lastUsedAt!).getTime() < 2 * 60_000;

  return (
    <div className="sf-page max-w-6xl">
      <div className="sf-page-header">
        <div>
          <p className="sf-eyebrow">Esteira de IA</p>
          <h1 className="text-2xl font-semibold">Runs de desenvolvimento</h1>
          <p className="text-sm text-muted-foreground">Dê play em um card e acompanhe o agente implementar, testar e abrir o PR.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${runnerOnline ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "text-muted-foreground"}`}>
            <span className={`h-2 w-2 rounded-full ${runnerOnline ? "bg-emerald-500" : "bg-slate-300"}`} />
            {runnerOnline ? `Runner online · ${lastSeen?.lastUsedHost ?? lastSeen?.name}` : "Nenhum runner ativo"}
          </span>
          <Button asChild variant="outline" size="sm"><Link to="/app/ai/settings"><GearSixIcon className="mr-2 h-4 w-4" />Configurar</Link></Button>
        </div>
      </div>

      <Tabs defaultValue="runs">
        <TabsList><TabsTrigger value="runs">Runs {active.length > 0 && <Badge className="ml-2 h-5 px-1.5">{active.length}</Badge>}</TabsTrigger><TabsTrigger value="ado">Azure DevOps</TabsTrigger></TabsList>
        <TabsContent value="runs" className="mt-4 space-y-6">
          {!runnerOnline && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              Para os runs saírem da fila, rode o monitor na sua máquina: <code className="rounded bg-white px-1.5 py-0.5">npx sisflow-agent monitor</code> — veja o passo a passo em <Link className="underline" to="/app/ai/settings">Configurar → Tokens</Link>.
            </div>
          )}
          <section>
            <h2 className="mb-2 text-sm font-semibold text-muted-foreground">Em andamento</h2>
            <div className="divide-y rounded-xl border bg-card">{active.map((r) => <RunRow key={r.id} run={r} />)}{!active.length && <p className="p-8 text-center text-sm text-muted-foreground">{isLoading ? "Carregando…" : "Nada rodando agora."}</p>}</div>
          </section>
          <section>
            <h2 className="mb-2 text-sm font-semibold text-muted-foreground">Histórico</h2>
            <div className="divide-y rounded-xl border bg-card">{history.map((r) => <RunRow key={r.id} run={r} />)}{!history.length && <p className="p-8 text-center text-sm text-muted-foreground">Sem runs concluídos ainda.</p>}</div>
          </section>
        </TabsContent>
        <TabsContent value="ado" className="mt-4"><AdoBoard /></TabsContent>
      </Tabs>
    </div>
  );
}

function AdoBoard() {
  const { data: connections = [] } = useQuery({ queryKey: ["ai-ado"], queryFn: aiApi.adoConnections });
  const [connectionId, setConnectionId] = useState("");
  const current = connections.find((c) => c.id === connectionId) ?? connections[0];
  const items = useQuery({ queryKey: ["ai-ado-items", current?.id], queryFn: () => aiApi.adoWorkItems(current!.id), enabled: !!current });
  const [playing, setPlaying] = useState<AdoWorkItem | null>(null);

  if (!connections.length) return <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">Conecte uma organização do Azure DevOps em <Link className="underline" to="/app/ai/settings">Configurar → Azure DevOps</Link>.</div>;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Select value={current?.id} onValueChange={setConnectionId}>
          <SelectTrigger className="w-72"><SelectValue /></SelectTrigger>
          <SelectContent>{connections.map((c) => <SelectItem key={c.id} value={c.id}>{c.name} · {c.projectName}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={() => items.refetch()}><ArrowsClockwiseIcon className={`mr-2 h-4 w-4 ${items.isFetching ? "animate-spin" : ""}`} />Atualizar</Button>
        <span className="text-xs text-muted-foreground">Consulta: {current?.defaultQuery ? "personalizada" : "abertos atribuídos a mim"}</span>
      </div>
      {items.error && <p className="text-sm text-destructive">{errorMessage(items.error)}</p>}
      <div className="divide-y rounded-xl border bg-card">
        {(items.data ?? []).map((wi) => (
          <div key={wi.id} className="flex items-center gap-3 px-4 py-3 text-sm">
            <span className="w-16 font-mono text-xs text-muted-foreground">#{wi.id}</span>
            <Badge variant="outline" className="shrink-0">{wi.type}</Badge>
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{wi.title}</span><span className="block truncate text-xs text-muted-foreground">{wi.state}{wi.assignedTo ? ` · ${wi.assignedTo}` : ""}{wi.iterationPath ? ` · ${wi.iterationPath}` : ""}</span></span>
            {current && <a className="text-muted-foreground hover:text-foreground" target="_blank" rel="noreferrer" href={`${current.organizationUrl}/${encodeURIComponent(current.projectName)}/_workitems/edit/${wi.id}`}><ArrowSquareOutIcon className="h-4 w-4" /></a>}
            <Button size="sm" className="gap-1.5" onClick={() => setPlaying(wi)}><PlayIcon className="h-3.5 w-3.5" />Play</Button>
          </div>
        ))}
        {items.isLoading && <p className="p-8 text-center text-sm text-muted-foreground">Buscando work items…</p>}
        {items.data && !items.data.length && <p className="p-8 text-center text-sm text-muted-foreground"><RobotIcon className="mx-auto mb-2 h-5 w-5" />Nenhum work item na consulta.</p>}
      </div>
      {playing && current && <PlayDialog open onOpenChange={(o) => !o && setPlaying(null)} source={{ adoConnectionId: current.id, adoWorkItemId: playing.id }} title={`#${playing.id} · ${playing.title}`} />}
    </div>
  );
}
