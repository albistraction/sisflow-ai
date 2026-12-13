import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowCounterClockwiseIcon, BookOpenIcon, CaretDownIcon, CaretRightIcon, CircleNotchIcon, ClockCounterClockwiseIcon, DatabaseIcon,
  FileTextIcon, FolderIcon, GearSixIcon, GitBranchIcon, GlobeIcon, LinkIcon, MagnifyingGlassIcon, PencilSimpleIcon, PlusIcon,
  PlayIcon, RocketLaunchIcon, TrashIcon, WarningIcon,
} from "@phosphor-icons/react";
import { api, KbDocument, KbDocumentSummary, KbSpace } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { useToast } from "@/hooks/use-toast";
import { aiApi, errorMessage as runError } from "@/lib/ai";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_MACHINE, MachinePicker, machineFields, type MachineChoice } from "@/components/ai/MachinePicker";
import { KbMarkdownView, kbMeta } from "./KbMarkdownView";

const ERRORS: Record<string, string> = {
  KB_DOCUMENT_CONFLICT: "Alguém salvou este documento depois que você abriu. Recarregue e aplique sua mudança de novo.",
  KB_DOCUMENT_EXISTS: "Já existe um documento nesse caminho.",
  KB_PATH_INVALID: "Caminho inválido: use pastas e um arquivo .md, sem .. nem barra no início.",
  KB_DOCUMENT_TOO_LARGE: "Documento grande demais (limite de 400 mil caracteres). Divida em partes.",
  KB_GIT_ROOT_INVALID: "Pasta do repositório inválida.",
  KB_PUBLIC_SLUG_TAKEN: "Esse endereço público já está em uso.",
  KB_PUBLIC_SLUG_REQUIRED: "Defina o endereço público antes de publicar.",
  FORBIDDEN: "Só moderadores podem fazer isso.",
  ACCESS_DENIED: "Só moderadores podem fazer isso.",
};
const message = (e: Error) => ERRORS[e.message] ?? e.message;

const SOURCES: Record<string, string> = { manual: "editado aqui", git: "Git", schema: "gerado do banco", ai: "IA" };

/** Skeletons of the built-in template (sisflow/padrao@1), for documents created in the app. */
const SKELETONS: Record<string, { label: string; path: string; body: (id: string) => string }> = {
  flow: {
    label: "Fluxo de negócio", path: "flows/{id}.md",
    body: (id) => `---\ntype: flow\nid: ${id}\nmodule: \nentrypoints: []\nconfidence: media\n---\n# ${id}\n\n## Em uma frase\n\n_Quem faz o quê e para quê._\n\n## Visão geral\n\n\`\`\`mermaid\nsequenceDiagram\n  actor Usuário\n  Usuário->>Sistema: ação\n\`\`\`\n\n## Linha do tempo\n\n### 1. Primeiro passo\n\n_O que acontece e por quê._\n\n- **Entra:** · **Lê:** · **Grava:**\n\n## Caminhos alternativos e erros\n\n| Situação | O que acontece |\n|---|---|\n\n## Efeitos colaterais\n\n<!-- kb:audience technical -->\n\n## Perguntas em aberto\n`,
  },
  module: {
    label: "Módulo", path: "modules/{id}.md",
    body: (id) => `---\ntype: module\nid: ${id}\ncovers: []\n---\n# ${id}\n\n## O que faz\n\n## Regras de negócio\n\n## Fluxos\n\n## Dados\n\n<!-- kb:audience technical -->\n\n## Integrações\n\n<!-- kb:audience technical -->\n\n## Histórico\n\n| Quando | O quê | Origem |\n|---|---|---|\n`,
  },
  decision: {
    label: "Decisão", path: "decisions/{id}.md",
    body: (id) => `---\ntype: decision\nid: ${id}\nstatus: aceita\ndate: ${new Date().toISOString().slice(0, 10)}\n---\n# ${id}\n\n## Contexto\n\n## Decisão\n\n## Por quê\n\n## Consequências\n`,
  },
  page: { label: "Página livre", path: "{id}.md", body: (id) => `# ${id}\n\n` },
};

type TreeNode = { name: string; path: string; children: Map<string, TreeNode>; doc?: KbDocumentSummary };

function buildTree(docs: KbDocumentSummary[]): TreeNode {
  const root: TreeNode = { name: "", path: "", children: new Map() };
  for (const d of docs) {
    const parts = d.path.split("/");
    let node = root;
    parts.forEach((part, i) => {
      const key = i === parts.length - 1 ? `\u0001${part}` : part; // folders before files
      if (!node.children.has(key)) node.children.set(key, { name: part, path: parts.slice(0, i + 1).join("/"), children: new Map() });
      node = node.children.get(key)!;
      if (i === parts.length - 1) node.doc = d;
    });
  }
  return root;
}

function Tree({ node, depth, selected, onSelect, open, toggle }: {
  node: TreeNode; depth: number; selected?: string; onSelect: (d: KbDocumentSummary) => void; open: Set<string>; toggle: (p: string) => void;
}) {
  const entries = [...node.children.entries()].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  return <>{entries.map(([, child]) => {
    if (child.doc) {
      const d = child.doc;
      return <button key={d.id} onClick={() => onSelect(d)} title={d.path}
        className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[13px] ${selected === d.id ? "bg-accent text-accent-foreground" : "hover:bg-secondary"}`}
        style={{ paddingLeft: 8 + depth * 14 }}>
        <FileTextIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{d.title || child.name}</span>
        {d.pendingExport && <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-warning" title="Ainda não está no Git" />}
        {d.visibility === "public" && <GlobeIcon className={`${d.pendingExport ? "" : "ml-auto"} h-3 w-3 shrink-0 text-muted-foreground`} />}
      </button>;
    }
    const isOpen = open.has(child.path);
    return <div key={child.path}>
      <button onClick={() => toggle(child.path)} className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[13px] font-medium hover:bg-secondary" style={{ paddingLeft: 4 + depth * 14 }}>
        {isOpen ? <CaretDownIcon className="h-3 w-3" /> : <CaretRightIcon className="h-3 w-3" />}
        <FolderIcon className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="truncate">{child.name}</span>
        <span className="ml-auto text-[10px] text-muted-foreground">{countDocs(child)}</span>
      </button>
      {isOpen && <Tree node={child} depth={depth + 1} selected={selected} onSelect={onSelect} open={open} toggle={toggle} />}
    </div>;
  })}</>;
}
const countDocs = (n: TreeNode): number => (n.doc ? 1 : 0) + [...n.children.values()].reduce((s, c) => s + countDocs(c), 0);

export function ProjectKnowledgeBase() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const spaces = useQuery({ queryKey: ["kb-spaces"], queryFn: api.kbSpaces });
  const [projectId, setProjectId] = useState<string>("");
  useEffect(() => {
    if (!projectId && spaces.data?.length) {
      const withDocs = spaces.data.find((s) => s.documentCount > 0);
      setProjectId((withDocs ?? spaces.data[0]).projectId);
    }
  }, [spaces.data, projectId]);
  const space = spaces.data?.find((s) => s.projectId === projectId);

  const docs = useQuery({ queryKey: ["kb-docs", projectId], queryFn: () => api.kbDocuments(projectId), enabled: !!projectId });
  const schemas = useQuery({ queryKey: ["kb-schemas", projectId], queryFn: () => api.kbSchemas(projectId), enabled: !!projectId });
  const [query, setQuery] = useState("");
  const search = useQuery({
    queryKey: ["kb-search", projectId, query], queryFn: () => api.kbSearch(query.trim(), projectId),
    enabled: !!projectId && query.trim().length >= 2,
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const doc = useQuery({ queryKey: ["kb-doc", projectId, selectedId], queryFn: () => api.kbDocument(projectId, selectedId!), enabled: !!projectId && !!selectedId });
  const tree = useMemo(() => buildTree(docs.data ?? []), [docs.data]);

  // Open the overview first, and the folders of the document being read.
  useEffect(() => {
    if (!docs.data) return;
    if (!selectedId || !docs.data.some((d) => d.id === selectedId)) {
      const first = docs.data.find((d) => d.path === "README.md") ?? docs.data.find((d) => d.path === "INDEX.md") ?? docs.data[0];
      setSelectedId(first?.id ?? null);
    }
  }, [docs.data, selectedId]);
  useEffect(() => {
    const p = doc.data?.path;
    if (!p) return;
    setOpen((prev) => {
      const next = new Set(prev);
      const parts = p.split("/");
      for (let i = 1; i < parts.length; i++) next.add(parts.slice(0, i).join("/"));
      return next;
    });
  }, [doc.data?.path]);

  const goTo = (path: string) => {
    const target = docs.data?.find((d) => d.path === path);
    if (target) { setSelectedId(target.id); setEditing(null); }
    else toast({ title: "Documento ainda não existe", description: path });
  };

  // Editing: null = reading; otherwise the draft.
  const [editing, setEditing] = useState<{ path: string; content: string; baseVersion?: number; isNew: boolean } | null>(null);
  const save = useMutation({
    mutationFn: () => api.kbSave(projectId, { path: editing!.path.trim(), content: editing!.content, baseVersion: editing!.baseVersion }),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ["kb-docs", projectId] });
      qc.invalidateQueries({ queryKey: ["kb-spaces"] });
      qc.setQueryData(["kb-doc", projectId, saved.id], saved);
      setSelectedId(saved.id);
      setEditing(null);
      toast({ title: "Documento salvo", description: "Vai para o repositório no próximo kb pull da esteira." });
    },
    onError: (e: Error) => toast({ title: "Não foi possível salvar", description: message(e), variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.kbDelete(projectId, id),
    onSuccess: () => {
      setSelectedId(null);
      qc.invalidateQueries({ queryKey: ["kb-docs", projectId] });
      qc.invalidateQueries({ queryKey: ["kb-spaces"] });
      toast({ title: "Documento removido" });
    },
    onError: (e: Error) => toast({ title: "Não foi possível remover", description: message(e), variant: "destructive" }),
  });

  const [newOpen, setNewOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const install = useMutation({
    mutationFn: api.kbInstallWorkflows,
    onSuccess: (r) => toast({
      title: r.created.length ? `${r.created.length} esteira(s) da KB criadas` : "As esteiras da KB já existem",
      description: [...r.created, ...r.existing].join(" · "),
    }),
    onError: (e: Error) => toast({ title: "Não foi possível instalar", description: message(e), variant: "destructive" }),
  });

  if (spaces.isLoading) return <div className="grid min-h-60 place-items-center text-muted-foreground"><CircleNotchIcon className="h-5 w-5 animate-spin" /></div>;
  if (!spaces.data?.length) return <div className="sf-panel p-8 text-center text-sm text-muted-foreground">Nenhum projeto neste workspace. Crie um em <Link className="text-primary underline" to="/app/projects">Projetos</Link>.</div>;

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <Select value={projectId} onValueChange={(v) => { setProjectId(v); setSelectedId(null); setEditing(null); setQuery(""); }}>
        <SelectTrigger className="h-9 w-[260px] bg-card"><SelectValue placeholder="Projeto" /></SelectTrigger>
        <SelectContent>{spaces.data.map((s) => <SelectItem key={s.projectId} value={s.projectId}>{s.projectName} <span className="text-muted-foreground">· {s.documentCount}</span></SelectItem>)}</SelectContent>
      </Select>
      <div className="relative min-w-[220px] flex-1">
        <MagnifyingGlassIcon className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar na documentação do projeto…" className="h-9 bg-card pl-9" />
      </div>
      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setNewOpen(true)} disabled={!projectId}><PlusIcon className="h-4 w-4" />Documento</Button>
      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setSettingsOpen(true)} disabled={!space}><GearSixIcon className="h-4 w-4" />Publicação</Button>
      <RunPipelineButton projectId={projectId} projectName={space?.projectName} />
      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => install.mutate()} disabled={install.isPending}>
        {install.isPending ? <CircleNotchIcon className="h-4 w-4 animate-spin" /> : <RocketLaunchIcon className="h-4 w-4" />}Esteiras da KB
      </Button>
    </div>

    {space && <SpaceStatus space={space} />}

    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="sf-panel h-fit max-h-[calc(100vh-14rem)] overflow-y-auto p-2 lg:sticky lg:top-20">
        {query.trim().length >= 2 ? (
          search.isLoading ? <p className="p-3 text-xs text-muted-foreground">Buscando…</p>
            : search.data?.length ? search.data.map((h) => <button key={h.documentId} onClick={() => { setSelectedId(h.documentId); setEditing(null); }}
              className={`block w-full rounded px-2 py-1.5 text-left hover:bg-secondary ${selectedId === h.documentId ? "bg-accent" : ""}`}>
              <span className="block truncate text-[13px] font-medium">{h.title}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{h.path}</span>
              {h.snippet && <span className="mt-0.5 line-clamp-2 block text-[11px] text-muted-foreground">{h.snippet}</span>}
            </button>) : <p className="p-3 text-xs text-muted-foreground">Nada encontrado.</p>
        ) : docs.isLoading ? <p className="p-3 text-xs text-muted-foreground">Carregando…</p>
          : docs.data?.length ? <Tree node={tree} depth={0} selected={selectedId ?? undefined} onSelect={(d) => { setSelectedId(d.id); setEditing(null); }}
            open={open} toggle={(p) => setOpen((prev) => { const n = new Set(prev); if (n.has(p)) n.delete(p); else n.add(p); return n; })} />
          : <p className="p-3 text-xs text-muted-foreground">Sem documentos ainda.</p>}
        {!!schemas.data?.length && <div className="mt-3 border-t pt-3">
          <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Bancos</p>
          {schemas.data.map((s) => <button key={s.databaseName} onClick={() => goTo(`database/${s.databaseName.toLowerCase()}/README.md`)}
            className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[13px] hover:bg-secondary">
            <DatabaseIcon className="h-3.5 w-3.5 text-muted-foreground" /><span className="truncate">{s.databaseName}</span>
            <span className="ml-auto text-[10px] text-muted-foreground">v{s.version} · {s.tableCount} tab.</span>
          </button>)}
        </div>}
      </aside>

      <article className="sf-panel min-h-[60vh] overflow-hidden">
        {editing ? <Editor editing={editing} setEditing={setEditing} saving={save.isPending} onSave={() => save.mutate()} />
          : !docs.isLoading && !docs.data?.length ? <EmptyKb />
          : doc.isLoading || !doc.data ? <div className="grid min-h-60 place-items-center text-muted-foreground"><CircleNotchIcon className="h-5 w-5 animate-spin" /></div>
          : <Reader doc={doc.data} onNavigate={goTo}
              onEdit={() => setEditing({ path: doc.data!.path, content: doc.data!.content, baseVersion: doc.data!.version, isNew: false })}
              onHistory={() => setHistoryOpen(true)}
              onDelete={() => { if (window.confirm(`Remover ${doc.data!.path}? ${doc.data!.source === "git" ? "Ele também sai do repositório no próximo kb pull." : ""}`)) remove.mutate(doc.data!.id); }} />}
      </article>
    </div>

    <NewDocumentDialog open={newOpen} onOpenChange={setNewOpen} onCreate={(path, content) => { setEditing({ path, content, isNew: true }); setNewOpen(false); }} />
    {space && <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} space={space} />}
    {doc.data && <HistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} doc={doc.data}
      onRestore={(content) => { setEditing({ path: doc.data!.path, content, baseVersion: doc.data!.version, isNew: false }); setHistoryOpen(false); }} />}
  </div>;
}

function SpaceStatus({ space }: { space: KbSpace }) {
  const publicUrl = space.publicEnabled && space.publicSlug ? `${window.location.origin}/p/${space.publicSlug}` : null;
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
    <span className="inline-flex items-center gap-1.5"><GitBranchIcon className="h-3.5 w-3.5" />
      {space.repositories.length ? `${space.repositories.join(", ")} · ${space.gitRoot}/` : "Sem repositório ligado (os documentos ficam só aqui)"}
    </span>
    <span>{space.lastSyncAt ? `Sincronizado ${new Date(space.lastSyncAt).toLocaleString("pt-BR")}${space.lastSyncCommit ? ` · ${space.lastSyncCommit.slice(0, 7)}` : ""}` : "Nunca sincronizado com o Git"}</span>
    {space.pendingExport > 0 && <span className="inline-flex items-center gap-1 text-warning"><WarningIcon className="h-3.5 w-3.5" />{space.pendingExport} edição(ões) ainda não estão no Git</span>}
    {publicUrl && <a href={publicUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline"><GlobeIcon className="h-3.5 w-3.5" />Página pública</a>}
  </div>;
}

function Reader({ doc, onNavigate, onEdit, onHistory, onDelete }: {
  doc: KbDocument; onNavigate: (p: string) => void; onEdit: () => void; onHistory: () => void; onDelete: () => void;
}) {
  const meta = kbMeta(doc.content);
  const crumbs = doc.path.split("/");
  return <>
    <header className="flex flex-wrap items-start gap-3 border-b bg-secondary/35 px-5 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] text-muted-foreground">{crumbs.join(" / ")}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {doc.docType && <Badge variant="secondary" className="text-[10px]">{doc.docType}</Badge>}
          <Badge variant="outline" className="text-[10px]">{SOURCES[doc.source] ?? doc.source}</Badge>
          {doc.visibility === "public" && <Badge variant="outline" className="gap-1 text-[10px]"><GlobeIcon className="h-3 w-3" />público</Badge>}
          {doc.pendingExport && <Badge variant="outline" className="border-warning/50 text-[10px] text-warning">ainda não está no Git</Badge>}
          {meta.confidence && <Badge variant="outline" className="text-[10px]">confiança {meta.confidence}</Badge>}
          <span className="text-[11px] text-muted-foreground">v{doc.version} · {new Date(doc.updatedAt).toLocaleString("pt-BR")}</span>
        </div>
      </div>
      <div className="flex gap-1">
        <Button size="sm" variant="ghost" className="h-8 gap-1.5" onClick={onEdit}><PencilSimpleIcon className="h-4 w-4" />Editar</Button>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onHistory} title="Histórico"><ClockCounterClockwiseIcon className="h-4 w-4" /></Button>
        <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive" onClick={onDelete} title="Remover"><TrashIcon className="h-4 w-4" /></Button>
      </div>
    </header>
    <div className="p-5 md:p-7"><KbMarkdownView content={doc.content} path={doc.path} onNavigate={onNavigate} /></div>
  </>;
}

function Editor({ editing, setEditing, saving, onSave }: {
  editing: { path: string; content: string; baseVersion?: number; isNew: boolean };
  setEditing: (e: { path: string; content: string; baseVersion?: number; isNew: boolean } | null) => void;
  saving: boolean; onSave: () => void;
}) {
  return <div className="space-y-3 p-5">
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-[260px] flex-1 space-y-1">
        <Label className="text-xs">Caminho na KB</Label>
        <Input value={editing.path} disabled={!editing.isNew} onChange={(e) => setEditing({ ...editing, path: e.target.value })} className="h-9 font-mono text-xs" />
      </div>
      <Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
      <Button onClick={onSave} disabled={saving || !editing.path.trim().toLowerCase().endsWith(".md") || !editing.content.trim()}>
        {saving && <CircleNotchIcon className="mr-2 h-4 w-4 animate-spin" />}Salvar
      </Button>
    </div>
    <p className="text-[11px] text-muted-foreground">
      Markdown com frontmatter. Diagramas em blocos <code>```mermaid</code>. <code>visibility: public</code> no frontmatter publica o documento na página pública.
      Trechos entre <code>&lt;!-- kb:gen:begin --&gt;</code> e <code>&lt;!-- kb:gen:end --&gt;</code> são regenerados a partir do banco: escreva fora deles.
    </p>
    <MarkdownEditor value={editing.content} onChange={(v) => setEditing({ ...editing, content: v })} minHeight="60vh" />
  </div>;
}

function EmptyKb() {
  return <div className="mx-auto max-w-xl space-y-4 p-8 text-sm">
    <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary"><BookOpenIcon className="h-5 w-5" /></span>
      <div><h2 className="text-base font-semibold">Este projeto ainda não tem documentação</h2><p className="text-muted-foreground">A documentação mora no repositório (docs/kb) e aparece aqui.</p></div></div>
    <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
      <li>No repositório: <code>sisflow-agent kb init --action</code></li>
      <li>Instale as <b>Esteiras da KB</b> (botão acima) e rode <b>KB · Documentar projeto do zero</b></li>
      <li>Depois do merge, a Action (ou <code>sisflow-agent kb sync</code>) traz tudo para cá</li>
    </ol>
    <Link to="/app/docs?s=kb-start" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"><LinkIcon className="h-4 w-4" />Guia: documentar um projeto do zero</Link>
  </div>;
}

function NewDocumentDialog({ open, onOpenChange, onCreate }: { open: boolean; onOpenChange: (o: boolean) => void; onCreate: (path: string, content: string) => void }) {
  const [kind, setKind] = useState("flow");
  const [id, setId] = useState("");
  const slug = id.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const sk = SKELETONS[kind];
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <DialogHeader><DialogTitle>Novo documento</DialogTitle><DialogDescription>Começa com as seções do modelo de documentação do projeto.</DialogDescription></DialogHeader>
      <div className="space-y-3">
        <div className="space-y-1"><Label>Tipo</Label>
          <Select value={kind} onValueChange={setKind}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(SKELETONS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1"><Label>Nome</Label><Input value={id} onChange={(e) => setId(e.target.value)} placeholder="Emissão de nota fiscal" />
          {slug && <p className="font-mono text-[11px] text-muted-foreground">{sk.path.replace("{id}", slug)}</p>}</div>
      </div>
      <DialogFooter><Button disabled={!slug} onClick={() => { onCreate(sk.path.replace("{id}", slug), sk.body(slug).replace(`# ${slug}`, `# ${id.trim()}`)); setId(""); }}>Escrever</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

function SettingsDialog({ open, onOpenChange, space }: { open: boolean; onOpenChange: (o: boolean) => void; space: KbSpace }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState({ ...space, publicSlug: space.publicSlug ?? "", publicTitle: space.publicTitle ?? "" });
  useEffect(() => { if (open) setForm({ ...space, publicSlug: space.publicSlug ?? "", publicTitle: space.publicTitle ?? "" }); }, [open, space]);
  const save = useMutation({
    mutationFn: () => api.kbUpdateSettings(space.projectId, {
      publicEnabled: form.publicEnabled, publicSlug: form.publicSlug || undefined, publicBusinessOnly: form.publicBusinessOnly,
      publicSchema: form.publicSchema, publicAll: form.publicAll, publicTitle: form.publicTitle || undefined, gitRoot: form.gitRoot, templateId: form.templateId,
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["kb-spaces"] }); onOpenChange(false); toast({ title: "Configuração salva" }); },
    onError: (e: Error) => toast({ title: "Não foi possível salvar", description: message(e), variant: "destructive" }),
  });
  const url = `${window.location.origin}/p/${form.publicSlug || "endereco"}`;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-lg">
      <DialogHeader><DialogTitle>Publicação e repositório · {space.projectName}</DialogTitle>
        <DialogDescription>A página pública não pede login. Escolha abaixo o que entra nela.</DialogDescription></DialogHeader>
      <div className="space-y-4">
        <label className="flex items-center justify-between gap-4"><span><span className="block text-sm font-medium">Página pública</span><span className="text-xs text-muted-foreground">{url}</span></span>
          <Switch checked={form.publicEnabled} onCheckedChange={(v) => setForm({ ...form, publicEnabled: v })} /></label>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><Label className="text-xs">Endereço</Label><Input value={form.publicSlug} onChange={(e) => setForm({ ...form, publicSlug: e.target.value.toLowerCase() })} placeholder="erp-acme" /></div>
          <div className="space-y-1"><Label className="text-xs">Título</Label><Input value={form.publicTitle} onChange={(e) => setForm({ ...form, publicTitle: e.target.value })} placeholder={space.projectName} /></div>
        </div>
        <label className="flex items-center justify-between gap-4"><span><span className="block text-sm font-medium">Publicar todos os documentos</span><span className="text-xs text-muted-foreground">Desligado, só entram os marcados com <code>visibility: public</code>. Ligado, entra tudo menos <code>visibility: private</code> e arquivos que começam com _.</span></span>
          <Switch checked={form.publicAll} onCheckedChange={(v) => setForm({ ...form, publicAll: v })} /></label>
        <label className="flex items-center justify-between gap-4"><span><span className="block text-sm font-medium">Só negócio</span><span className="text-xs text-muted-foreground">Esconde as seções técnicas (código, dados, integrações).</span></span>
          <Switch checked={form.publicBusinessOnly} onCheckedChange={(v) => setForm({ ...form, publicBusinessOnly: v })} /></label>
        <label className="flex items-center justify-between gap-4"><span><span className="block text-sm font-medium">Publicar o mapa do banco</span><span className="text-xs text-muted-foreground">Documentos de database/ marcados como públicos. Colunas com 🔒 nunca aparecem.</span></span>
          <Switch checked={form.publicSchema} onCheckedChange={(v) => setForm({ ...form, publicSchema: v })} /></label>
        <div className="grid grid-cols-2 gap-3 border-t pt-4">
          <div className="space-y-1"><Label className="text-xs">Pasta no repositório</Label><Input value={form.gitRoot} onChange={(e) => setForm({ ...form, gitRoot: e.target.value })} className="font-mono text-xs" /></div>
          <div className="space-y-1"><Label className="text-xs">Modelo de documentação</Label><Input value={form.templateId} onChange={(e) => setForm({ ...form, templateId: e.target.value })} className="font-mono text-xs" /></div>
        </div>
      </div>
      <DialogFooter><Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending && <CircleNotchIcon className="mr-2 h-4 w-4 animate-spin" />}Salvar</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

function HistoryDialog({ open, onOpenChange, doc, onRestore }: { open: boolean; onOpenChange: (o: boolean) => void; doc: KbDocument; onRestore: (content: string) => void }) {
  const versions = useQuery({ queryKey: ["kb-versions", doc.id], queryFn: () => api.kbVersions(doc.projectId, doc.id), enabled: open });
  const [picked, setPicked] = useState<number | null>(null);
  const content = useQuery({ queryKey: ["kb-version", doc.id, picked], queryFn: () => api.kbVersion(doc.projectId, doc.id, picked!), enabled: open && picked !== null });
  return <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setPicked(null); }}>
    <DialogContent className="max-w-4xl">
      <DialogHeader><DialogTitle>Histórico · {doc.title}</DialogTitle><DialogDescription>Versões anteriores guardadas a cada mudança (do app, do Git, do banco ou da IA).</DialogDescription></DialogHeader>
      <div className="grid max-h-[65vh] gap-3 md:grid-cols-[220px_minmax(0,1fr)]">
        <div className="space-y-1 overflow-y-auto">
          {versions.data?.length ? versions.data.map((v) => <button key={v.version} onClick={() => setPicked(v.version)}
            className={`block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-secondary ${picked === v.version ? "bg-accent" : ""}`}>
            <span className="font-medium">v{v.version}</span> · {SOURCES[v.source] ?? v.source}<span className="block text-muted-foreground">{new Date(v.createdAt).toLocaleString("pt-BR")}</span>
          </button>) : <p className="text-xs text-muted-foreground">{versions.isLoading ? "Carregando…" : "Nenhuma versão anterior."}</p>}
        </div>
        <div className="overflow-y-auto rounded border p-4">
          {content.data ? <KbMarkdownView content={content.data.content} path={doc.path} /> : <p className="text-xs text-muted-foreground">Escolha uma versão.</p>}
        </div>
      </div>
      {content.data && <DialogFooter><Button variant="outline" className="gap-1.5" onClick={() => onRestore(content.data!.content)}><ArrowCounterClockwiseIcon className="h-4 w-4" />Restaurar no editor</Button></DialogFooter>}
    </DialogContent>
  </Dialog>;
}

/** Runs a pipeline on the whole project, without a card (e.g. documenting the project from scratch). */
function RunPipelineButton({ projectId, projectName }: { projectId?: string; projectName?: string }) {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [workflowId, setWorkflowId] = useState<string>();
  const [title, setTitle] = useState("");
  const [extra, setExtra] = useState("");
  const [machine, setMachine] = useState<MachineChoice>(DEFAULT_MACHINE);
  const workflows = useQuery({ queryKey: ["ai-workflows"], queryFn: aiApi.workflows, enabled: open });
  useEffect(() => {
    if (!workflowId && workflows.data?.length)
      setWorkflowId((workflows.data.find((w) => /só no SisFlow/i.test(w.name)) ?? workflows.data.find((w) => /document/i.test(w.name)) ?? workflows.data.find((w) => w.isDefault) ?? workflows.data[0]).id);
  }, [workflows.data, workflowId]);
  const start = useMutation({
    mutationFn: () => aiApi.start({ projectId, workflowId, title: title.trim() || undefined, extraInstructions: extra.trim() || undefined, ...machineFields(machine) }),
    onSuccess: (run) => { setOpen(false); toast({ title: `Run enfileirado: ${run.itemKey}`, description: run.title }); navigate(`/app/ai/runs/${run.id}`); },
    onError: (e: Error) => toast({ title: "Não foi possível iniciar", description: runError(e), variant: "destructive" }),
  });
  return <>
    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setOpen(true)} disabled={!projectId}><PlayIcon className="h-4 w-4" />Rodar esteira</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rodar esteira sem card</DialogTitle>
          <DialogDescription>O run trabalha sobre o projeto {projectName ?? ""} inteiro, no repositório padrão dele. Sem card, não há comentários nem mudança de estado: o andamento fica no log do run.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Esteira</Label>
            <Select value={workflowId} onValueChange={setWorkflowId}>
              <SelectTrigger><SelectValue placeholder={workflows.isLoading ? "Carregando…" : "Escolha a esteira"} /></SelectTrigger>
              <SelectContent>{workflows.data?.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select></div>
          <MachinePicker value={machine} onChange={setMachine} projectId={projectId} />
          <div className="space-y-1.5"><Label>Título (opcional)</Label><Input value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Documentar o projeto do zero" /></div>
          <div className="space-y-1.5"><Label>Instruções extras (opcional)</Label><Textarea value={extra} maxLength={8000} rows={4} onChange={(e) => setExtra(e.target.value)} placeholder="Ex.: comece pelos módulos de faturamento" /></div>
        </div>
        <DialogFooter><Button onClick={() => start.mutate()} disabled={!workflowId || start.isPending} className="gap-1.5">
          {start.isPending ? <CircleNotchIcon className="h-4 w-4 animate-spin" /> : <PlayIcon className="h-4 w-4" />}Dar play</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
