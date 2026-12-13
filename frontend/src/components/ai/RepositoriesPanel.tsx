import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowSquareOutIcon, ArrowsClockwiseIcon, CheckCircleIcon, CircleNotchIcon, FolderSimpleIcon, GitBranchIcon, HardDrivesIcon, LaptopIcon, LinkSimpleIcon, MagnifyingGlassIcon, PlusIcon, StarIcon, TrashIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  aiApi, errorMessage, PROVIDER_LABEL, settle,
  type GitAccountView, type RemoteRepo, type RepositoryView,
} from "@/lib/ai";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const NEW_PROJECT = "__new";

/** Git accounts of the user + repositories linked to projects (list from the account, create, or paste a URL). */
export function RepositoriesPanel() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <RepositoriesList />
      <GitAccounts />
    </div>
  );
}

// ── Repositories ──────────────────────────────────────────────────────────

function RepositoriesList() {
  const qc = useQueryClient();
  const { data: repos = [], isLoading } = useQuery({ queryKey: ["ai-repos"], queryFn: aiApi.repositories });
  const { data: projects = [] } = useQuery({ queryKey: ["ai-projects"], queryFn: aiApi.projects });
  const [adding, setAdding] = useState(false);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["ai-repos"] }); qc.invalidateQueries({ queryKey: ["ai-projects"] }); };
  const update = useMutation({ mutationFn: (v: { id: string; body: Parameters<typeof aiApi.updateRepository>[1] }) => aiApi.updateRepository(v.id, v.body), onSuccess: refresh, onError: (e) => toast.error(errorMessage(e)) });
  const remove = useMutation({ mutationFn: aiApi.deleteRepository, onSuccess: refresh, onError: (e) => toast.error(errorMessage(e)) });

  const groups = useMemo(() => {
    const map = new Map<string, { title: string; items: RepositoryView[] }>();
    for (const r of repos) {
      const key = r.projectId ?? "none";
      const title = r.projectId ? `${r.projectKey} · ${r.projectName}${r.customerName ? ` — ${r.customerName}` : ""}` : "Sem projeto";
      if (!map.has(key)) map.set(key, { title, items: [] });
      map.get(key)!.items.push(r);
    }
    return [...map.values()];
  }, [repos]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Repositórios</h2>
          <p className="text-sm text-muted-foreground">Cada projeto tem seus repositórios; o play usa o padrão do projeto do card. O jeito mais rápido é rodar <code>sisflow-agent repos scan</code> na sua máquina.</p>
        </div>
        <Button size="sm" onClick={() => setAdding(true)}><PlusIcon className="mr-2 h-4 w-4" />Adicionar</Button>
      </div>
      {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {!isLoading && !repos.length && (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          Nenhum repositório ligado. Rode <code>sisflow-agent repos scan C:\pasta-dos-projetos</code> ou clique em Adicionar.
        </div>
      )}
      {groups.map((g) => (
        <div key={g.title} className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</p>
          <div className="divide-y rounded-xl border bg-card">
            {g.items.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <FolderSimpleIcon className="h-4 w-4 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 font-medium">
                    {r.fullName}
                    <Badge variant="outline">{PROVIDER_LABEL[r.provider]}</Badge>
                    {r.isDefault && <Badge>padrão</Badge>}
                    {r.pullRequestVia === "SERVER" && <Badge variant="secondary" title="O servidor abre o PR com o token salvo"><HardDrivesIcon className="mr-1 h-3 w-3" />PR pelo servidor</Badge>}
                    {r.pullRequestVia === "RUNNER" && <Badge variant="secondary" title="O runner abre o PR com o gh local"><LaptopIcon className="mr-1 h-3 w-3" />PR pelo runner (gh)</Badge>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{r.host} · <GitBranchIcon className="inline h-3 w-3" /> {r.defaultBranch}</p>
                </div>
                <Select value={r.projectId ?? ""} onValueChange={(v) => update.mutate({ id: r.id, body: { projectId: v } })}>
                  <SelectTrigger className="h-8 w-48 text-xs"><SelectValue placeholder="Ligar a um projeto" /></SelectTrigger>
                  <SelectContent>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.projectKey ? `${p.projectKey} · ` : ""}{p.name}</SelectItem>)}</SelectContent>
                </Select>
                {r.projectId && !r.isDefault && <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: r.id, body: { makeDefault: true } })}><StarIcon className="mr-1 h-3.5 w-3.5" />Padrão</Button>}
                {r.webUrl && <a href={r.webUrl} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground"><ArrowSquareOutIcon className="h-4 w-4" /></a>}
                <Button size="icon" variant="ghost" onClick={() => remove.mutate(r.id)}><TrashIcon className="h-4 w-4" /></Button>
              </div>
            ))}
          </div>
        </div>
      ))}
      <AddRepositoryDialog open={adding} onOpenChange={setAdding} onDone={refresh} />
    </div>
  );
}

function ProjectPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data: projects = [] } = useQuery({ queryKey: ["ai-projects"], queryFn: aiApi.projects });
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger><SelectValue placeholder="Projeto" /></SelectTrigger>
      <SelectContent>
        <SelectItem value={NEW_PROJECT}>＋ Criar projeto com o nome do repositório</SelectItem>
        {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.projectKey ? `${p.projectKey} · ` : ""}{p.name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function CustomerPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data: customers = [] } = useQuery({ queryKey: ["ai-customers"], queryFn: aiApi.customers });
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger><SelectValue placeholder="Cliente (padrão: o da organização)" /></SelectTrigger>
      <SelectContent>{customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
    </Select>
  );
}

function useSources() {
  const { data: accounts = [] } = useQuery({ queryKey: ["ai-git-accounts"], queryFn: aiApi.gitAccounts });
  const { data: connections = [] } = useQuery({ queryKey: ["ai-ado"], queryFn: aiApi.adoConnections });
  return [
    ...accounts.map((a) => ({ value: `git:${a.id}`, label: `${a.name}${a.login ? ` (${a.login})` : ""}`, runner: a.executor === "RUNNER" || !a.hasToken })),
    ...connections.map((c) => ({ value: `ado:${c.id}`, label: `Azure Repos · ${c.name} / ${c.projectName}`, runner: false })),
  ];
}

function AddRepositoryDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const sources = useSources();
  const [tab, setTab] = useState("list");
  const [source, setSource] = useState("");
  const [project, setProject] = useState(NEW_PROJECT);
  const [customer, setCustomer] = useState("");
  const [filter, setFilter] = useState("");
  const [remote, setRemote] = useState<RemoteRepo[] | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [url, setUrl] = useState("");
  const [newName, setNewName] = useState("");
  const [newOwner, setNewOwner] = useState("");
  const [isPrivate, setIsPrivate] = useState(true);
  const src = sources.find((s) => s.value === source);
  const target = () => (project === NEW_PROJECT ? { createProject: true, customerId: customer || undefined } : { projectId: project });

  const list = useMutation({
    mutationFn: async () => (await settle(await aiApi.remoteRepos(source), () => setWaiting(true))).repos ?? [],
    onSuccess: (r) => { setRemote(r); setWaiting(false); },
    onError: (e) => { setWaiting(false); toast.error(errorMessage(e)); },
  });
  const link = useMutation({
    mutationFn: (r: { remoteUrl: string; defaultBranch?: string }) => {
      const [kind, id] = source.split(":");
      return aiApi.linkRepository({ ...r, ...target(), ...(kind === "git" ? { gitAccountId: id } : kind === "ado" ? { adoConnectionId: id } : {}) });
    },
    onSuccess: (r) => { toast.success(`${r.fullName} ligado a ${r.projectName ?? "sem projeto"}`); onDone(); setRemote((list) => list && list.map((x) => x.slug === r.slug ? { ...x, linkedRepositoryId: r.id, linkedProjectId: r.projectId } : x)); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const create = useMutation({
    mutationFn: async () => settle(await aiApi.createRemoteRepo(source, { name: newName.trim(), owner: newOwner.trim() || undefined, isPrivate, ...target() }), () => setWaiting(true)),
    onSuccess: (r) => { setWaiting(false); toast.success(`Repositório ${r.repo?.fullName} criado${r.linked ? ` e ligado a ${r.linked.projectName}` : ""}`); onDone(); onOpenChange(false); },
    onError: (e) => { setWaiting(false); toast.error(errorMessage(e)); },
  });

  const shown = (remote ?? []).filter((r) => !filter || r.fullName.toLowerCase().includes(filter.toLowerCase()));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Adicionar repositório</DialogTitle>
          <DialogDescription>Escolha da sua conta, crie um novo ou cole a URL de clone.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label className="text-xs">Projeto do SisFlow</Label><ProjectPicker value={project} onChange={setProject} /></div>
          {project === NEW_PROJECT && <div className="space-y-1.5"><Label className="text-xs">Cliente do novo projeto</Label><CustomerPicker value={customer} onChange={setCustomer} /></div>}
        </div>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList><TabsTrigger value="list">Da minha conta</TabsTrigger><TabsTrigger value="create">Criar novo</TabsTrigger><TabsTrigger value="url">Colar URL</TabsTrigger></TabsList>
          {(tab === "list" || tab === "create") && (
            <div className="mt-3 space-y-1.5">
              <Label className="text-xs">Conta</Label>
              <Select value={source} onValueChange={(v) => { setSource(v); setRemote(null); }}>
                <SelectTrigger><SelectValue placeholder={sources.length ? "Escolha a conta Git ou conexão Azure DevOps" : "Cadastre uma conta Git ao lado"} /></SelectTrigger>
                <SelectContent>{sources.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
              </Select>
              {src?.runner && <p className="text-xs text-muted-foreground"><LaptopIcon className="mr-1 inline h-3 w-3" />Esta conta é acessada pelo seu runner (gh local). Deixe o <code>sisflow-agent monitor</code> rodando numa máquina com acesso ao host.</p>}
            </div>
          )}
          <TabsContent value="list" className="space-y-3">
            <Button variant="outline" className="w-full" disabled={!source || list.isPending} onClick={() => list.mutate()}>
              {list.isPending ? <CircleNotchIcon className="mr-2 h-4 w-4 animate-spin" /> : <ArrowsClockwiseIcon className="mr-2 h-4 w-4" />}
              {waiting ? "Aguardando o runner…" : remote ? "Atualizar lista" : "Listar repositórios"}
            </Button>
            {remote && (
              <>
                <div className="relative"><MagnifyingGlassIcon className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Filtrar" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
                <div className="max-h-80 divide-y overflow-auto rounded-lg border">
                  {shown.map((r) => (
                    <div key={r.slug} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <div className="min-w-0 flex-1"><p className="truncate font-medium">{r.fullName} {r.isPrivate && <Badge variant="outline" className="ml-1">privado</Badge>}</p>{r.description && <p className="truncate text-xs text-muted-foreground">{r.description}</p>}</div>
                      {r.linkedRepositoryId
                        ? <Badge variant="secondary"><CheckCircleIcon className="mr-1 h-3 w-3" />ligado</Badge>
                        : <Button size="sm" variant="outline" disabled={link.isPending} onClick={() => link.mutate({ remoteUrl: r.cloneUrl || r.webUrl || "", defaultBranch: r.defaultBranch })}><LinkSimpleIcon className="mr-1 h-3.5 w-3.5" />Ligar</Button>}
                    </div>
                  ))}
                  {!shown.length && <p className="p-6 text-center text-sm text-muted-foreground">Nenhum repositório.</p>}
                </div>
              </>
            )}
          </TabsContent>
          <TabsContent value="create" className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label className="text-xs">Nome</Label><Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="meu-novo-repo" /></div>
              {!source.startsWith("ado:") && <div className="space-y-1.5"><Label className="text-xs">Organização (vazio = sua conta)</Label><Input value={newOwner} onChange={(e) => setNewOwner(e.target.value)} placeholder="minha-org" /></div>}
            </div>
            {!source.startsWith("ado:") && <label className="flex items-center gap-2 text-sm"><Switch checked={isPrivate} onCheckedChange={setIsPrivate} />Privado</label>}
            <Button className="w-full" disabled={!source || !/^[A-Za-z0-9_.-]{1,100}$/.test(newName.trim()) || create.isPending} onClick={() => create.mutate()}>
              {create.isPending && <CircleNotchIcon className="mr-2 h-4 w-4 animate-spin" />}{waiting ? "Aguardando o runner…" : "Criar e ligar"}
            </Button>
          </TabsContent>
          <TabsContent value="url" className="space-y-3">
            <div className="space-y-1.5"><Label className="text-xs">URL de clone</Label><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/org/repo.git · git@github.empresa.com:time/api.git · https://dev.azure.com/org/proj/_git/repo" /></div>
            <Button className="w-full" disabled={!url.trim() || link.isPending} onClick={() => link.mutate({ remoteUrl: url.trim() }, { onSuccess: () => { setUrl(""); onOpenChange(false); } })}>
              {link.isPending && <CircleNotchIcon className="mr-2 h-4 w-4 animate-spin" />}Ligar
            </Button>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

// ── Git accounts ──────────────────────────────────────────────────────────

function GitAccounts() {
  const qc = useQueryClient();
  const { data: accounts = [] } = useQuery({ queryKey: ["ai-git-accounts"], queryFn: aiApi.gitAccounts });
  const [editing, setEditing] = useState<{ id?: string; name: string; host: string; token: string } | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["ai-git-accounts"] }); qc.invalidateQueries({ queryKey: ["ai-repos"] }); };
  const save = useMutation({
    mutationFn: () => aiApi.saveGitAccount(editing!.id, { name: editing!.name || undefined, host: editing!.host, token: editing!.token || undefined }),
    onSuccess: (a) => {
      refresh(); setEditing(null);
      if (a.executor === "RUNNER") toast.success(`${a.host} será acessado pelo seu runner`, { description: `Na máquina com VPN: gh auth login --hostname ${a.host}` });
      else if (a.verified) toast.success(`Conectado como ${a.login}`); else toast.warning(errorMessage(a.lastError ?? "Não verificado"));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const test = useMutation({ mutationFn: aiApi.testGitAccount, onSuccess: refresh });
  const remove = useMutation({ mutationFn: aiApi.deleteGitAccount, onSuccess: refresh });
  const isGithubCom = (h: string) => /^(www\.|api\.)?github\.com$/i.test(h.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, ""));

  return (
    <aside className="space-y-3">
      <div className="sf-panel space-y-3 p-4">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Minhas contas Git</h2><Button size="sm" variant="outline" onClick={() => setEditing({ name: "", host: "github.com", token: "" })}><PlusIcon className="mr-1 h-3.5 w-3.5" />Conta</Button></div>
        <p className="text-xs text-muted-foreground">github.com: o token fica criptografado e o servidor lista repositórios e abre PRs. GitHub Enterprise na VPN: nada é salvo; o seu runner faz tudo com o <code>gh</code> local. Dá para ter mais de uma conta no mesmo host, com nomes diferentes, e escolher em <b>Máquinas</b> qual cada runner usa.</p>
        <div className="divide-y rounded-lg border">
          {accounts.map((a: GitAccountView) => (
            <div key={a.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              {a.executor === "SERVER" ? <HardDrivesIcon className="h-4 w-4 text-muted-foreground" /> : <LaptopIcon className="h-4 w-4 text-muted-foreground" />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{a.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {a.executor === "RUNNER" ? `via runner · gh auth login --hostname ${a.host}` : a.verified ? `✔ ${a.login}` : a.hasToken ? errorMessage(a.lastError ?? "não verificado") : "sem token (PR pelo gh do runner)"}
                </p>
              </div>
              {a.executor === "SERVER" && <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => test.mutate(a.id)}><ArrowsClockwiseIcon className="h-3.5 w-3.5" /></Button>}
              <Button size="sm" variant="ghost" className="h-7" onClick={() => setEditing({ id: a.id, name: a.name, host: a.host, token: "" })}>Editar</Button>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => remove.mutate(a.id)}><TrashIcon className="h-3.5 w-3.5" /></Button>
            </div>
          ))}
          {!accounts.length && <p className="p-4 text-center text-xs text-muted-foreground">Nenhuma conta. Contas de GitHub Enterprise também são criadas pelo <code>repos scan</code>.</p>}
        </div>
      </div>
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editing?.id ? "Editar" : "Nova"} conta Git</DialogTitle></DialogHeader>
          {editing && <div className="space-y-3">
            <div className="space-y-1.5"><Label className="text-xs">Host</Label><Input value={editing.host} onChange={(e) => setEditing({ ...editing, host: e.target.value })} placeholder="github.com ou github.empresa.com" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Nome (opcional)</Label><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="GitHub pessoal" /></div>
            {isGithubCom(editing.host) ? (
              <div className="space-y-1.5">
                <Label className="text-xs">{editing.id ? "Token (vazio = manter)" : "Personal access token"}</Label>
                <Input type="password" value={editing.token} onChange={(e) => setEditing({ ...editing, token: e.target.value })} placeholder="github_pat_… ou ghp_…" />
                <p className="text-xs text-muted-foreground">Fine-grained: Contents, Pull requests e Administration (criar repos) com leitura e escrita. Clássico: escopo <code>repo</code>.</p>
              </div>
            ) : (
              <p className="rounded-md bg-secondary/60 p-3 text-xs">Hosts fora do github.com são acessados pelo runner, que pode estar na VPN. Na máquina do trabalho rode <code>gh auth login --hostname {editing.host || "github.empresa.com"}</code> e mantenha o <code>sisflow-agent monitor</code> aberto.</p>
            )}
            <Button className="w-full" disabled={!editing.host.trim() || save.isPending} onClick={() => save.mutate()}>{save.isPending && <CircleNotchIcon className="mr-2 h-4 w-4 animate-spin" />}Salvar</Button>
          </div>}
        </DialogContent>
      </Dialog>
    </aside>
  );
}
