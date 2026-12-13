import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownIcon, ArrowUpIcon, ArrowsClockwiseIcon, CheckCircleIcon, CircleNotchIcon, CopyIcon, KeyIcon, PlusIcon, StarIcon, TrashIcon, WarningIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  aiApi, errorMessage, PLACEHOLDERS, SPECIAL_FOLDERS, STEP_TYPES,
  type AdoConnectionView, type SpecialFolder, type StepType, type WorkflowStep, type WorkflowView,
} from "@/lib/ai";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { AdminOnly, ModeratorOrAbove } from "@/components/ProtectedComponent";
import { RepositoriesPanel } from "@/components/ai/RepositoriesPanel";
import { RemoteAccessSettings } from "@/components/ai/RemoteAccessSettings";

export default function AiSettings() {
  return (
    <div className="sf-page max-w-6xl">
      <div className="sf-page-header"><div><p className="sf-eyebrow">Esteira de IA</p><h1 className="text-2xl font-semibold">Configurar</h1><p className="text-sm text-muted-foreground">Tokens do runner, repositórios, Azure DevOps, workflows e acesso remoto às máquinas.</p></div></div>
      <Tabs defaultValue={new URLSearchParams(window.location.search).get("tab") ?? "tokens"}>
        <TabsList><TabsTrigger value="tokens">Tokens e runner</TabsTrigger><TabsTrigger value="repos">Repositórios</TabsTrigger><TabsTrigger value="ado">Azure DevOps</TabsTrigger><TabsTrigger value="workflows">Workflows</TabsTrigger><TabsTrigger value="remote">Acesso remoto</TabsTrigger></TabsList>
        <TabsContent value="tokens" className="mt-4"><TokensTab /></TabsContent>
        <TabsContent value="repos" className="mt-4"><RepositoriesPanel /></TabsContent>
        <TabsContent value="ado" className="mt-4"><AdoTab /></TabsContent>
        <TabsContent value="workflows" className="mt-4"><WorkflowsTab /></TabsContent>
        <TabsContent value="remote" className="mt-4"><RemoteAccessSettings /></TabsContent>
      </Tabs>
    </div>
  );
}

const ALL = "__all";
const NO_PROJECT = "__none";

function copy(text: string) { navigator.clipboard.writeText(text); toast.success("Copiado"); }

function Code({ children }: { children: string }) {
  return <div className="group relative"><pre className="overflow-auto rounded-md bg-zinc-950 p-3 text-xs text-zinc-100">{children}</pre><button type="button" onClick={() => copy(children)} className="absolute right-2 top-2 rounded bg-white/10 p-1 text-zinc-200 opacity-0 group-hover:opacity-100"><CopyIcon className="h-3.5 w-3.5" /></button></div>;
}

// ── Tokens ────────────────────────────────────────────────────────────────

function TokensTab() {
  const qc = useQueryClient();
  const { data: tokens = [] } = useQuery({ queryKey: ["ai-tokens"], queryFn: aiApi.tokens });
  const [name, setName] = useState("");
  const [tenantWide, setTenantWide] = useState(false);
  const [customerId, setCustomerId] = useState(ALL);
  const { data: customers = [] } = useQuery({ queryKey: ["ai-customers"], queryFn: aiApi.customers });
  const [issued, setIssued] = useState<string>();
  const create = useMutation({ mutationFn: () => aiApi.createToken({ name, tenantWide, customerId: customerId === ALL ? undefined : customerId }), onSuccess: (r) => { setIssued(r.plaintext); setName(""); qc.invalidateQueries({ queryKey: ["ai-tokens"] }); }, onError: (e) => toast.error(errorMessage(e)) });
  const revoke = useMutation({ mutationFn: aiApi.revokeToken, onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-tokens"] }) });
  const origin = window.location.origin;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
      <div className="space-y-4">
        <div className="sf-panel space-y-3 p-4">
          <h2 className="font-semibold">Gerar token do runner</h2>
          <p className="text-sm text-muted-foreground">O token só acessa a API do runner (<code>/agent/v1</code>): busca e executa os runs que você dá play. Ele não acessa o resto do SisFlow.</p>
          <div className="flex gap-2"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: notebook-trabalho" />
            <Select value={customerId} onValueChange={setCustomerId}><SelectTrigger className="w-56"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={ALL}>Todos os clientes</SelectItem>{customers.map((c) => <SelectItem key={c.id} value={c.id}>Cliente: {c.name}</SelectItem>)}</SelectContent></Select>
            <Button disabled={!name.trim() || create.isPending} onClick={() => create.mutate()}><KeyIcon className="mr-2 h-4 w-4" />Gerar</Button></div>
          <p className="text-xs text-muted-foreground">Com um cliente escolhido, este runner só executa cards dos projetos desse cliente, e o <code>repos scan</code> cria os projetos nele. Ex.: um token "Empresa" no notebook da VPN e outro "Pessoal" em casa.</p>
          <AdminOnly><label className="flex items-center gap-2 text-sm"><Switch checked={tenantWide} onCheckedChange={setTenantWide} />Runner compartilhado (executa runs de qualquer pessoa da organização)</label></AdminOnly>
        </div>
        {issued && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950">
            <div className="flex items-start gap-3"><WarningIcon className="mt-0.5 h-5 w-5 shrink-0" /><div className="min-w-0 flex-1 space-y-2"><p className="font-semibold">Copie agora — o token não será exibido de novo.</p><Code>{issued}</Code><p className="text-xs">Configure o runner:</p><Code>{`npx sisflow-agent login --url ${origin} --token ${issued}`}</Code></div></div>
          </div>
        )}
        <div className="divide-y rounded-xl border bg-card">
          {tokens.map((t) => (
            <div key={t.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <KeyIcon className="h-4 w-4 text-muted-foreground" />
              <div className="min-w-0 flex-1"><p className="font-medium">{t.name} {t.customerName && <Badge variant="secondary" className="ml-1">{t.customerName}</Badge>}{t.tenantWide && <Badge variant="outline" className="ml-1">compartilhado</Badge>}</p><p className="text-xs text-muted-foreground">{t.tokenPrefix}… · {t.lastUsedAt ? `usado ${new Date(t.lastUsedAt).toLocaleString("pt-BR")}${t.lastUsedHost ? ` por ${t.lastUsedHost}` : ""}` : "nunca usado"}</p></div>
              {t.revokedAt ? <Badge variant="secondary">revogado</Badge> : <Button variant="ghost" size="sm" className="text-destructive" onClick={() => revoke.mutate(t.id)}>Revogar</Button>}
            </div>
          ))}
          {!tokens.length && <p className="p-8 text-center text-sm text-muted-foreground">Nenhum token ainda.</p>}
        </div>
      </div>

      <aside className="sf-panel h-fit space-y-3 p-4 text-sm">
        <h2 className="font-semibold">Como rodar o monitor</h2>
        <p className="text-muted-foreground">O monitor roda na sua máquina, onde estão seus clones e o Claude Code logado. Ele busca os cards que você deu play e executa o workflow em um git worktree isolado.</p>
        <ol className="list-decimal space-y-3 pl-4">
          <li>Instale o runner (Node 20+), na pasta <code>agent/</code> do repositório: <Code>{"cd agent && npm install && npm link"}</Code></li>
          <li>Faça login com o token gerado: <Code>{`sisflow-agent login --url ${origin} --token sfa_...`}</Code></li>
          <li>Aponte para a pasta dos seus projetos: o runner acha os clones e cria/liga os projetos no SisFlow: <Code>{"sisflow-agent repos scan C:\\Projects"}</Code></li>
          <li>GitHub Enterprise na VPN? Faça login no gh uma vez: <Code>{"gh auth login --hostname github.suaempresa.com"}</Code></li>
          <li>Inicie o monitor e dê play nos cards: <Code>{"sisflow-agent monitor"}</Code></li>
          <li>Opcional — use o SisFlow de dentro do Claude Code (listar fila, dar play, comentar): <Code>{"sisflow-agent install-mcp"}</Code></li>
        </ol>
        <p className="text-xs text-muted-foreground">Repositório sem clone na máquina é clonado sozinho em <code>~/.sisflow/repos</code>. Rode <code>sisflow-agent doctor</code> para checar tudo.</p>
      </aside>
    </div>
  );
}

// ── Azure DevOps ──────────────────────────────────────────────────────────

const emptyAdo = { name: "", organizationUrl: "https://dev.azure.com/", projectName: "", personalAccessToken: "", defaultRepository: "", defaultTargetBranch: "main", activeState: "Active", reviewState: "", doneState: "", defaultQuery: "", projectId: "", boardTeam: "", boardName: "", syncEnabled: false as boolean, syncQuery: "" };

/** Project, team and board chosen from what the token can reach in Azure DevOps (nothing typed by hand). */
function AdoBoardPicker({ connectionId, form, set }: { connectionId?: string; form: typeof emptyAdo; set: (k: keyof typeof emptyAdo, v: string | boolean) => void }) {
  const [asked, setAsked] = useState(!!connectionId);
  const pat = form.personalAccessToken;
  const can = !!connectionId || (!!pat && form.organizationUrl.length > 22);
  const { data, isFetching, error } = useQuery({
    queryKey: ["ai-ado-discover", connectionId, form.organizationUrl, !!pat, form.projectName, form.boardTeam],
    queryFn: () => aiApi.adoDiscover({ connectionId: pat ? undefined : connectionId, organizationUrl: form.organizationUrl, personalAccessToken: pat || undefined, project: form.projectName || undefined, team: form.boardTeam || undefined }),
    enabled: asked && can, retry: false, staleTime: 60_000, placeholderData: (prev) => prev,
  });
  const NONE = "__none";
  const pick = (label: string, value: string, options: string[], onPick: (v: string) => void, empty: string) => (
    <F label={label}>
      <Select value={value || NONE} onValueChange={(v) => onPick(v === NONE ? "" : v)}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-72">
          <SelectItem value={NONE}>{empty}</SelectItem>
          {(value && !options.includes(value) ? [value, ...options] : options).map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
        </SelectContent>
      </Select>
    </F>
  );
  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex items-center gap-2">
        <p className="text-sm font-medium">Board do Azure DevOps</p>
        {isFetching && <CircleNotchIcon className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
        {!asked && <Button type="button" variant="outline" size="sm" className="ml-auto h-7" disabled={!can} onClick={() => setAsked(true)}>Listar projetos do token</Button>}
      </div>
      {!can && <p className="text-xs text-muted-foreground">Informe a URL da organização e o token para listar os projetos.</p>}
      {error && <p className="text-xs text-red-700">Não foi possível listar: {errorMessage(error)}</p>}
      {data && (
        <div className="grid grid-cols-3 gap-3">
          {pick("Projeto", form.projectName, data.projects, (v) => { set("projectName", v); set("boardTeam", ""); set("boardName", ""); }, "Escolha")}
          {pick("Time", form.boardTeam, data.teams, (v) => { set("boardTeam", v); set("boardName", ""); }, form.projectName ? "Sem board" : "Escolha o projeto")}
          {pick("Board", form.boardName, data.boards, (v) => set("boardName", v), form.boardTeam ? "Escolha" : "Escolha o time")}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Com time e board escolhidos, o board do SisFlow passa a ser o do Azure: mesmas colunas, raias, limites, tipos de item e estilos de card, lidos de lá.</p>
    </div>
  );
}

function AdoTab() {
  const qc = useQueryClient();
  const { data: connections = [] } = useQuery({ queryKey: ["ai-ado"], queryFn: aiApi.adoConnections });
  const [editing, setEditing] = useState<{ id?: string; form: typeof emptyAdo } | null>(null);
  const save = useMutation({
    mutationFn: () => aiApi.saveAdo(editing!.id, { ...editing!.form, projectId: editing!.form.projectId || undefined }),
    onSuccess: (c) => { qc.invalidateQueries({ queryKey: ["ai-ado"] }); setEditing(null); if (c.verified) toast.success("Azure DevOps conectado"); else toast.warning(`Salvo, mas o teste falhou: ${errorMessage(c.lastError)}`); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const test = useMutation({ mutationFn: aiApi.testAdo, onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-ado"] }) });
  const remove = useMutation({ mutationFn: aiApi.deleteAdo, onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-ado"] }) });
  const edit = (c: AdoConnectionView) => setEditing({ id: c.id, form: { ...emptyAdo, ...Object.fromEntries(Object.entries(c).filter(([k]) => k in emptyAdo).map(([k, v]) => [k, v ?? ""])), personalAccessToken: "" } as typeof emptyAdo });
  const set = (k: keyof typeof emptyAdo, v: string | boolean) => setEditing((e) => e && { ...e, form: { ...e.form, [k]: v } });
  const sync = useMutation({
    mutationFn: aiApi.syncAdo,
    onSuccess: (c) => { qc.invalidateQueries({ queryKey: ["ai-ado"] }); qc.invalidateQueries({ queryKey: ["board-query"] }); toast.success(`Sincronizado: ${c.syncStats ?? "ok"}`); },
    onError: (e) => { qc.invalidateQueries({ queryKey: ["ai-ado"] }); toast.error(errorMessage(e)); },
  });
  const f = editing?.form;
  const { data: projects = [] } = useQuery({ queryKey: ["ai-projects"], queryFn: aiApi.projects });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><div><h2 className="font-semibold">Organizações Azure DevOps</h2><p className="text-sm text-muted-foreground">Lista work items para dar play, comenta, move estados e abre PRs vinculados ao card.</p></div>
        <AdminOnly><Button size="sm" onClick={() => setEditing({ form: { ...emptyAdo } })}><PlusIcon className="mr-2 h-4 w-4" />Conectar</Button></AdminOnly></div>
      <div className="grid gap-3">
        {connections.map((c) => (
          <div key={c.id} className="sf-panel flex items-center gap-4 p-4">
            <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="font-semibold">{c.name}</p><Badge variant={c.verified ? "secondary" : "destructive"}>{c.verified ? <><CheckCircleIcon className="mr-1 h-3 w-3" />Conectado</> : errorMessage(c.lastError ?? "Atenção")}</Badge></div>
              <p className="truncate text-xs text-muted-foreground">{c.organizationUrl}/{c.projectName} · cards → {projects.find((p) => p.id === c.projectId)?.name ?? <span className="text-amber-700">escolha o projeto do SisFlow</span>} · estados: {c.activeState} / {c.reviewState || "-"} / {c.doneState || "-"}</p>
              <p className="mt-0.5 text-xs">{c.syncEnabled
                ? <span className={c.syncError ? "text-red-700" : "text-emerald-700"}>Board sincronizado{c.lastSyncedAt ? ` · última vez ${new Date(c.lastSyncedAt).toLocaleString("pt-BR")}` : " · aguardando a primeira sincronização"}{c.syncStats ? ` · ${c.syncStats}` : ""}{c.syncError ? ` · erro: ${errorMessage(c.syncError)}` : ""}</span>
                : <span className="text-muted-foreground">Board não sincronizado (ative em Editar)</span>}</p></div>
            <AdminOnly><Button variant="outline" size="sm" onClick={() => test.mutate(c.id)}><ArrowsClockwiseIcon className={`mr-1 h-3.5 w-3.5 ${test.isPending ? "animate-spin" : ""}`} />Testar</Button>{c.syncEnabled && <Button variant="outline" size="sm" disabled={sync.isPending} onClick={() => sync.mutate(c.id)}><ArrowsClockwiseIcon className={`mr-1 h-3.5 w-3.5 ${sync.isPending && sync.variables === c.id ? "animate-spin" : ""}`} />Sincronizar</Button>}<Button variant="outline" size="sm" onClick={() => edit(c)}>Editar</Button><Button variant="ghost" size="icon" onClick={() => remove.mutate(c.id)}><TrashIcon className="h-4 w-4" /></Button></AdminOnly>
          </div>
        ))}
        {!connections.length && <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">Nenhuma organização conectada.</div>}
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>{editing?.id ? "Editar" : "Conectar"} Azure DevOps</DialogTitle></DialogHeader>
          {f && <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3"><F label="Nome"><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Minha org" /></F><F label="Projeto do Azure DevOps"><Input value={f.projectName} onChange={(e) => set("projectName", e.target.value)} placeholder="escolha abaixo ou digite" /></F></div>
            <F label="URL da organização"><Input value={f.organizationUrl} onChange={(e) => set("organizationUrl", e.target.value)} placeholder="https://dev.azure.com/minha-org" /></F>
            <F label={editing?.id ? "Personal Access Token (deixe vazio para manter)" : "Personal Access Token"}><Input type="password" value={f.personalAccessToken} onChange={(e) => set("personalAccessToken", e.target.value)} /></F>
            <AdoBoardPicker connectionId={editing?.id} form={f} set={set} />
            <p className="text-xs text-muted-foreground">Escopos do PAT: Work Items (Read &amp; Write) e Code (Read &amp; Write) para abrir PRs. O token é criptografado e nunca volta pela API.</p>
            <F label="Projeto do SisFlow que recebe estes cards (define repositório e cliente)">
              <Select value={f.projectId || NO_PROJECT} onValueChange={(v) => set("projectId", v === NO_PROJECT ? "" : v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value={NO_PROJECT}>Nenhum (usar repositório padrão abaixo)</SelectItem>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.projectKey ? `${p.projectKey} · ` : ""}{p.name}</SelectItem>)}</SelectContent></Select>
            </F>
            <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">Legado: repositório Azure Repos sem projeto</summary>
              <div className="mt-2 grid grid-cols-2 gap-3"><F label="Repositório padrão"><Input value={f.defaultRepository} onChange={(e) => set("defaultRepository", e.target.value)} placeholder="nome-do-repo" /></F><F label="Branch alvo do PR"><Input value={f.defaultTargetBranch} onChange={(e) => set("defaultTargetBranch", e.target.value)} /></F></div>
            </details>
            <div className="grid grid-cols-3 gap-3"><F label="{active}"><Input value={f.activeState} onChange={(e) => set("activeState", e.target.value)} /></F><F label="{review}"><Input value={f.reviewState} onChange={(e) => set("reviewState", e.target.value)} placeholder="Resolved" /></F><F label="{done}"><Input value={f.doneState} onChange={(e) => set("doneState", e.target.value)} placeholder="Closed" /></F></div>
            <F label="Consulta WIQL da lista (opcional)"><Textarea rows={3} className="font-mono text-xs" value={f.defaultQuery} onChange={(e) => set("defaultQuery", e.target.value)} placeholder="SELECT [System.Id] FROM WorkItems WHERE [System.AssignedTo] = @me AND [System.State] = 'New'" /></F>
            <div className="space-y-2 rounded-md border p-3">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={!!f.syncEnabled} onChange={(e) => set("syncEnabled", e.target.checked)} />
                <span><span className="font-medium">Sincronizar com o board</span><span className="block text-xs text-muted-foreground">
                  Os itens do board do Azure escolhido acima (ou da consulta abaixo, se preenchida) viram itens do projeto do SisFlow e são atualizados a cada 2 minutos.
                  Mover o card muda a coluna no board do Azure.</span></span>
              </label>
              {f.syncEnabled && !f.projectId && <p className="text-xs text-amber-700">Escolha o projeto do SisFlow acima para sincronizar.</p>}
              {f.syncEnabled && <F label="Consulta WIQL da sincronização (opcional: substitui os itens do board)">
                <Textarea rows={3} className="font-mono text-xs" value={f.syncQuery} onChange={(e) => set("syncQuery", e.target.value)}
                  placeholder="SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.AreaPath] UNDER 'ERP - Senior\Meu time' AND [System.State] <> 'Closed'" />
              </F>}
            </div>
            <Button className="w-full" disabled={!f.name || !f.projectName || save.isPending} onClick={() => save.mutate()}>{save.isPending && <CircleNotchIcon className="mr-2 h-4 w-4 animate-spin" />}Salvar e testar</Button>
          </div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Workflows ─────────────────────────────────────────────────────────────

type Draft = { id?: string; name: string; description: string; steps: WorkflowStep[]; systemPrompt: string; mcpServers: string; allowedTools: string; model: string; permissionMode: string; branchPattern: string; keyPattern: string; githubMcp: boolean; sisflowMcp: boolean; useWorktree: boolean };

const toDraft = (w?: WorkflowView): Draft => ({
  id: w?.id, name: w?.name ?? "Novo workflow", description: w?.description ?? "", steps: w?.steps ?? [{ type: "AGENT", name: "Implementar", prompt: "Implemente o card {key}: {title}." }],
  systemPrompt: w?.systemPrompt ?? "", mcpServers: w?.mcpServers ? JSON.stringify({ mcpServers: w.mcpServers }, null, 2) : "",
  allowedTools: w?.allowedTools ?? "Read,Edit,Write,Glob,Grep,Bash,TodoWrite,WebFetch", model: w?.model ?? "", permissionMode: w?.permissionMode ?? "acceptEdits", branchPattern: w?.branchPattern ?? "ai/{key}-{slug}", keyPattern: w?.keyPattern ?? "",
  githubMcp: w?.githubMcp ?? false, sisflowMcp: w?.sisflowMcp ?? true, useWorktree: w?.useWorktree ?? true,
});

function WorkflowsTab() {
  const qc = useQueryClient();
  const { data: workflows = [] } = useQuery({ queryKey: ["ai-workflows"], queryFn: aiApi.workflows });
  const [draft, setDraft] = useState<Draft | null>(null);
  const save = useMutation({
    mutationFn: () => {
      let mcp: unknown = null;
      if (draft!.mcpServers.trim()) { try { mcp = JSON.parse(draft!.mcpServers); } catch { throw new Error("JSON de MCP inválido"); } }
      return aiApi.saveWorkflow(draft!.id, { ...draft, mcpServers: mcp });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ai-workflows"] }); setDraft(null); toast.success("Workflow salvo"); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const makeDefault = useMutation({ mutationFn: aiApi.defaultWorkflow, onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-workflows"] }) });
  const remove = useMutation({ mutationFn: aiApi.deleteWorkflow, onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-workflows"] }) });

  if (draft) return <WorkflowEditor draft={draft} setDraft={setDraft} onSave={() => save.mutate()} saving={save.isPending} onCancel={() => setDraft(null)} />;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><div><h2 className="font-semibold">Workflows</h2><p className="text-sm text-muted-foreground">O que acontece quando você dá play: passos do agente, commits, PR, comentários e estados.</p></div>
        <ModeratorOrAbove><Button size="sm" onClick={() => setDraft(toDraft())}><PlusIcon className="mr-2 h-4 w-4" />Novo workflow</Button></ModeratorOrAbove></div>
      <div className="grid gap-3 md:grid-cols-2">
        {workflows.map((w) => (
          <div key={w.id} className="sf-panel flex flex-col gap-3 p-4">
            <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><p className="font-semibold">{w.name} {w.isDefault && <Badge className="ml-1">padrão</Badge>}</p><p className="text-xs text-muted-foreground">{w.description}</p></div></div>
            <ol className="flex flex-wrap gap-1.5 text-[11px]">{w.steps.map((s, i) => <li key={i} className="rounded border bg-secondary/50 px-1.5 py-0.5">{i + 1}. {s.name}</li>)}</ol>
            <p className="text-[11px] text-muted-foreground">Permissão: {w.permissionMode} · {w.useWorktree === false ? "sem branch (só teste)" : <>branch {w.branchPattern}</>}{w.mcpServers ? ` · MCP: ${Object.keys(w.mcpServers).join(", ")}` : ""}</p>
            <ModeratorOrAbove><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setDraft(toDraft(w))}>Editar</Button><Button size="sm" variant="outline" onClick={() => setDraft({ ...toDraft(w), id: undefined, name: `${w.name} (cópia)` })}>Duplicar</Button>{!w.isDefault && <Button size="sm" variant="ghost" onClick={() => makeDefault.mutate(w.id)}><StarIcon className="mr-1 h-3.5 w-3.5" />Tornar padrão</Button>}<Button size="icon" variant="ghost" className="ml-auto" onClick={() => remove.mutate(w.id)}><TrashIcon className="h-4 w-4" /></Button></div></ModeratorOrAbove>
          </div>
        ))}
      </div>
    </div>
  );
}

const BRANCH_STEPS: StepType[] = ["GIT_COMMIT", "GIT_PUSH", "OPEN_PR", "PR_CHECKS"];

function WorkflowEditor({ draft, setDraft, onSave, saving, onCancel }: { draft: Draft; setDraft: (d: Draft) => void; onSave: () => void; saving: boolean; onCancel: () => void }) {
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft({ ...draft, [k]: v });
  const setStep = (i: number, patch: Partial<WorkflowStep>) => set("steps", draft.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i: number, d: number) => { const s = [...draft.steps]; const [x] = s.splice(i, 1); s.splice(i + d, 0, x); set("steps", s); };
  /** Adds a step at a position (default: the end). A custom step is an agent step with its own name and instructions. */
  const add = (type: StepType, at: number = draft.steps.length) => set("steps", [...draft.steps.slice(0, at), { type, name: type === "AGENT" ? "Nova etapa" : STEP_TYPES.find((t) => t.value === type)!.label, ...(type === "SET_STATE" ? { state: "{review}" } : {}), ...(type === "COMMENT" ? { message: "{summary}" } : {}), ...(type === "PR_CHECKS" ? { timeoutMinutes: 30 } : {}), ...(type === "FOLDER_ACCESS" ? { folder: "DOCUMENTS" as const } : {}), ...(type === "AGENT" ? { prompt: "" } : {}), ...(type === "OPEN_PR" ? { draft: true, message: "{summary}" } : {}) }, ...draft.steps.slice(at)]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h2 className="font-semibold">{draft.id ? "Editar workflow" : "Novo workflow"}</h2><div className="flex gap-2"><Button variant="outline" onClick={onCancel}>Cancelar</Button><Button onClick={onSave} disabled={saving || !draft.name.trim() || !draft.steps.length}>{saving && <CircleNotchIcon className="mr-2 h-4 w-4 animate-spin" />}Salvar</Button></div></div>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3"><F label="Nome"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></F><F label="Descrição"><Input value={draft.description} onChange={(e) => set("description", e.target.value)} /></F></div>
          {draft.steps.map((s, i) => (
            <Fragment key={i}>
            <div className="-my-1.5 flex justify-center">
              <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-[11px] text-muted-foreground" title="Criar uma etapa personalizada nesta posição" onClick={() => add("AGENT", i)}><PlusIcon className="h-3 w-3" />Etapa aqui</Button>
            </div>
            <div className="sf-panel space-y-2 p-3">
              <div className="flex items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span>
                <Select value={s.type} onValueChange={(v: StepType) => setStep(i, { type: v })}><SelectTrigger className="h-8 w-48"><SelectValue /></SelectTrigger><SelectContent>{STEP_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent></Select>
                <Input className="h-8 flex-1" value={s.name} onChange={(e) => setStep(i, { name: e.target.value })} />
                <Button size="icon" variant="ghost" className="h-8 w-8" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUpIcon className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" className="h-8 w-8" disabled={i === draft.steps.length - 1} onClick={() => move(i, 1)}><ArrowDownIcon className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => set("steps", draft.steps.filter((_, j) => j !== i))}><TrashIcon className="h-4 w-4" /></Button>
              </div>
              <p className="text-[11px] text-muted-foreground">{STEP_TYPES.find((t) => t.value === s.type)?.hint}</p>
              {s.type === "AGENT" && <>
                <Textarea rows={6} className="font-mono text-xs" value={s.prompt ?? ""} onChange={(e) => setStep(i, { prompt: e.target.value })} placeholder="Instruções desta etapa: o que o Claude deve fazer, como e o que entregar. Aceita os placeholders abaixo." />
                <div className="grid grid-cols-3 gap-2">
                  <Select value={s.permissionMode ?? "inherit"} onValueChange={(v) => setStep(i, { permissionMode: v === "inherit" ? undefined : v })}><SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="inherit">Permissão do workflow</SelectItem>{["acceptEdits", "auto", "plan", "dontAsk", "bypassPermissions"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select>
                  <Input className="h-8 text-xs" placeholder="Modelo (opcional)" value={s.model ?? ""} onChange={(e) => setStep(i, { model: e.target.value || undefined })} />
                  <Input className="h-8 text-xs" type="number" placeholder="Timeout (min)" value={s.timeoutMinutes ?? ""} onChange={(e) => setStep(i, { timeoutMinutes: e.target.value ? Number(e.target.value) : undefined })} />
                </div>
              </>}
              {s.type === "PR_CHECKS" && <Input className="h-8 w-56 text-xs" type="number" min={1} placeholder="Esperar a pipeline por até (min)" value={s.timeoutMinutes ?? ""} onChange={(e) => setStep(i, { timeoutMinutes: e.target.value ? Number(e.target.value) : undefined })} />}
              {s.type === "FOLDER_ACCESS" && <div className="grid grid-cols-[12rem_1fr] gap-2">
                <Select value={s.folder ?? "DOCUMENTS"} onValueChange={(v: SpecialFolder) => setStep(i, { folder: v })}><SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger><SelectContent>{SPECIAL_FOLDERS.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent></Select>
                <Input className="h-8 font-mono text-xs" placeholder="Subpasta (opcional), ex.: notas/xml" value={s.subfolder ?? ""} onChange={(e) => setStep(i, { subfolder: e.target.value || undefined })} />
              </div>}
              {s.type === "SHELL" && <Input className="font-mono text-xs" value={s.command ?? ""} onChange={(e) => setStep(i, { command: e.target.value })} placeholder="npm test" />}
              {(s.type === "GIT_COMMIT" || s.type === "COMMENT" || s.type === "OPEN_PR" || s.type === "APPROVAL") && <Textarea rows={s.type === "GIT_COMMIT" ? 1 : 3} className="text-xs" value={s.message ?? ""} onChange={(e) => setStep(i, { message: e.target.value })} placeholder={s.type === "OPEN_PR" ? "Descrição do PR: {summary}" : s.type === "GIT_COMMIT" ? "{key}: {title}" : "Mensagem"} />}
              {s.type === "OPEN_PR" && <Textarea rows={3} className="text-xs" value={s.prompt ?? ""} onChange={(e) => setStep(i, { prompt: e.target.value || undefined })} placeholder="Instruções para o Claude escrever a descrição do PR (opcional). Ex.: liste o que mudou, como testar e os riscos; em português; sem emojis. O texto entra no lugar de {summary}." />}
              {s.type === "GIT_COMMIT" && <p className="text-[11px] text-muted-foreground">Se o projeto define o próprio padrão de commit (commitlint, CONTRIBUTING, CLAUDE.md, .claude/rules), ele vale e esta mensagem é só a reserva.</p>}
              {s.type === "SET_STATE" && <Input value={s.state ?? ""} onChange={(e) => setStep(i, { state: e.target.value })} placeholder="{active} | {review} | {done} | nome exato" />}
              {s.type === "OPEN_PR" && <div className="flex items-center gap-4 text-xs"><label className="flex items-center gap-2"><Switch checked={s.draft !== false} onCheckedChange={(v) => setStep(i, { draft: v })} />PR em draft</label><Input className="h-8 w-48 text-xs" placeholder="Branch alvo (padrão: base)" value={s.targetBranch ?? ""} onChange={(e) => setStep(i, { targetBranch: e.target.value || undefined })} /></div>}
              {s.type === "AGENT" && <label className="flex items-center gap-2 text-xs text-muted-foreground" title="Sem isso, os passos de agente continuam a mesma conversa. Em uma sessão nova o agente recebe o contexto do card de novo e só sabe dos passos anteriores pelo que ficou no disco."><Switch checked={!!s.newSession} onCheckedChange={(v) => setStep(i, { newSession: v || undefined })} />Começar em uma sessão nova do Claude</label>}
              <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={!!s.continueOnError} onCheckedChange={(v) => setStep(i, { continueOnError: v })} />Continuar se este passo falhar</label>
            </div>
            </Fragment>
          ))}
          <div className="sf-panel space-y-2 p-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" onClick={() => add("AGENT")}><PlusIcon className="mr-1 h-3.5 w-3.5" />Etapa personalizada</Button>
              <p className="text-xs text-muted-foreground">Você dá o nome e escreve as instruções; o Claude executa no worktree do card. Crie quantas quiser, em qualquer posição.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Etapas prontas:</span>
              {STEP_TYPES.filter((t) => t.value !== "AGENT" && (draft.useWorktree || !BRANCH_STEPS.includes(t.value))).map((t) => <Button key={t.value} size="sm" variant="outline" className="h-7 text-xs" onClick={() => add(t.value)}><PlusIcon className="mr-1 h-3 w-3" />{t.label}</Button>)}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Placeholders: <code>{PLACEHOLDERS}</code></p>
        </div>
        <aside className="space-y-3">
          <div className="sf-panel space-y-3 p-4">
            <h3 className="text-sm font-semibold">Claude Code</h3>
            <F label="Modo de permissão"><Select value={draft.permissionMode} onValueChange={(v) => set("permissionMode", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["acceptEdits", "auto", "plan", "dontAsk", "bypassPermissions"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select></F>
            <F label="Ferramentas liberadas (--allowedTools)"><Input className="font-mono text-xs" value={draft.allowedTools} onChange={(e) => set("allowedTools", e.target.value)} /></F>
            <F label="Modelo padrão"><Input value={draft.model} onChange={(e) => set("model", e.target.value)} placeholder="ex.: opus, sonnet (vazio = padrão do CLI)" /></F>
            <label className="flex items-start gap-2 text-xs"><Switch checked={draft.useWorktree} onCheckedChange={(v) => set("useWorktree", v)} /><span><b>Trabalhar numa branch do repositório</b>: o run cria a branch do card num worktree. Desligado, o run não usa repositório nem branch: o Claude trabalha numa pasta vazia só do run (fluxos só de teste). Sem branch, os passos de commit, push, PR e pipeline do PR não são aceitos.</span></label>
            {draft.useWorktree && <F label="Padrão de branch"><Input className="font-mono text-xs" value={draft.branchPattern} onChange={(e) => set("branchPattern", e.target.value)} /></F>}
            <F label="Chave do card ({key})">
              <Input className="font-mono text-xs" maxLength={40} value={draft.keyPattern} onChange={(e) => set("keyPattern", e.target.value)} placeholder="automático: AB#{id} no Azure, SF-{code} no SisFlow" />
              <p className="mt-1 text-[11px] text-muted-foreground">Usada na branch, nos commits e no PR. Aceita {"{id}"} (id do work item no Azure, ou o código do SisFlow), {"{code}"} (código do SisFlow) e {"{project}"} (chave do projeto). Ex.: <code>AB#{"{id}"}</code>, <code>{"{project}"}-{"{code}"}</code>.</p>
            </F>
            <F label="Instruções de sistema (vão no início do 1º passo)"><Textarea rows={4} className="text-xs" value={draft.systemPrompt} onChange={(e) => set("systemPrompt", e.target.value)} placeholder="Padrões do time, regras de arquitetura…" /></F>
          </div>
          <div className="sf-panel space-y-2 p-4">
            <h3 className="text-sm font-semibold">Servidores MCP</h3>
            <label className="flex items-start gap-2 text-xs"><Switch checked={draft.sisflowMcp} onCheckedChange={(v) => set("sisflowMcp", v)} /><span><b>MCP do SisFlow</b>: o agente registra o progresso no app, comenta no card, faz perguntas a quem iniciou o run e consulta outros cards (pai, filhos, relacionados). Desligado, ele trabalha só com o contexto enviado no início.</span></label>
            <label className="flex items-start gap-2 text-xs"><Switch checked={draft.githubMcp} onCheckedChange={(v) => set("githubMcp", v)} /><span><b>MCP do GitHub</b>: dá ao agente o servidor MCP do GitHub (issues, PRs, reviews) com o token da sua conta Git. Só para contas com token salvo; o token vai para o runner durante o run.</span></label>
            <p className="text-xs text-muted-foreground">Formato do Claude Code. O MCP <code>sisflow</code> entra pela opção acima.</p>
            <Textarea rows={8} className="font-mono text-xs" value={draft.mcpServers} onChange={(e) => set("mcpServers", e.target.value)} placeholder={'{\n  "mcpServers": {\n    "playwright": { "command": "npx", "args": ["@playwright/mcp@latest"] }\n  }\n}'} />
          </div>
        </aside>
      </div>
    </div>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs">{label}</Label>{children}</div>;
}
