import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle, Bug, CalendarClock, Check, ChevronDown, CircleDot, FileText,
  Filter, GitPullRequest, GripVertical, Layers3, Lightbulb, Loader2,
  MessageSquareWarning, MoreHorizontal, Plus, RotateCcw, Save, Search,
  ShieldAlert, SlidersHorizontal, Sparkles, Users, X, Zap,
} from "lucide-react";
import { api, Ticket, TicketStatusConfig, WorkItemKind } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

const kindIcons: Record<string, typeof Bug> = {
  INITIATIVE: Layers3, EPIC: Sparkles, FEATURE: Lightbulb, STORY: FileText,
  TASK: CircleDot, BUG: Bug, INCIDENT: ShieldAlert, REQUEST: MessageSquareWarning,
  CHANGE: GitPullRequest,
};
const kinds: WorkItemKind[] = ["INITIATIVE", "EPIC", "FEATURE", "STORY", "TASK", "BUG", "INCIDENT", "REQUEST", "CHANGE"];
const kindNames: Record<WorkItemKind, string> = { INITIATIVE: "Iniciativa", EPIC: "Épico", FEATURE: "Feature", STORY: "História", TASK: "Tarefa", BUG: "Bug", INCIDENT: "Incidente", REQUEST: "Solicitação", CHANGE: "Mudança" };
const priorityNames = { critical: "Crítica", high: "Alta", medium: "Média", low: "Baixa" };
const priorityDots = { critical: "bg-red-500", high: "bg-orange-500", medium: "bg-blue-500", low: "bg-slate-400" };

export default function Board() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [draggedId, setDraggedId] = useState<string>();
  const [project, setProject] = useState("all");
  const [team, setTeam] = useState("all");
  const [sprint, setSprint] = useState("all");
  const [kind, setKind] = useState("all");
  const [priority, setPriority] = useState("all");
  const [label, setLabel] = useState("all");
  const [savedQuery, setSavedQuery] = useState("none");

  const { data: statuses = [] } = useQuery({ queryKey: ["ticket-statuses"], queryFn: api.listTicketStatuses });
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.listProjects });
  const { data: teams = [] } = useQuery({ queryKey: ["teams"], queryFn: api.listTeams });
  const { data: sprints = [] } = useQuery({ queryKey: ["sprints"], queryFn: api.listSprints });
  const { data: labels = [] } = useQuery({ queryKey: ["labels"], queryFn: api.listLabels });
  const { data: savedQueries = [] } = useQuery({ queryKey: ["saved-queries"], queryFn: api.listQueries });

  const contextQuery = useMemo(() => [
    project !== "all" && `project=${project}`,
    team !== "all" && `team=${team}`,
    sprint !== "all" && `sprint=${sprint}`,
    kind !== "all" && `kind=${kind}`,
    priority !== "all" && `priority=${priority}`,
    label !== "all" && `label=${label}`,
    search.trim() && `text=${search.trim().replaceAll(" ", "~")}`,
  ].filter(Boolean).join(" "), [project, team, sprint, kind, priority, label, search]);
  const query = savedQuery === "none" ? contextQuery : savedQueries.find((saved) => saved.id === savedQuery)?.queryText || contextQuery;
  const { data: page, isLoading } = useQuery({ queryKey: ["board-query", query], queryFn: () => api.runQuery(query), placeholderData: (previous) => previous });
  const items = page?.content ?? [];
  const activeFilterCount = [project, team, sprint, kind, priority, label].filter((value) => value !== "all").length + (search.trim() ? 1 : 0);

  const move = useMutation({
    mutationFn: ({ id, statusId }: { id: string; statusId: string }) => api.moveWorkItem(id, { statusId, sprintId: sprint !== "all" ? sprint : undefined }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["board-query"] }),
    onError: (error: Error) => toast({ title: "Não foi possível mover o item", description: error.message.includes("409") ? "O limite de trabalho desta coluna foi atingido." : error.message, variant: "destructive" }),
  });
  const saveQuery = useMutation({
    mutationFn: async () => {
      const name = window.prompt("Nome desta visão");
      if (!name) return;
      return api.createQuery({ name, queryText: contextQuery || "assignee=me", projectId: project !== "all" ? project : undefined, teamId: team !== "all" ? team : undefined, pinned: true });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["saved-queries"] }),
  });

  const reset = () => {
    setSearch(""); setProject("all"); setTeam("all"); setSprint("all");
    setKind("all"); setPriority("all"); setLabel("all"); setSavedQuery("none");
  };
  const orderedStatuses = statuses
    .filter((status) => !status.team || team === "all" || status.team.id === team)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const selectedProject = projects.find((entry) => entry.id === project);
  const selectedTeam = teams.find((entry) => entry.id === team);
  const selectedSprint = sprints.find((entry) => entry.id === sprint);

  return (
    <div className="flex h-[calc(100vh-6.5rem)] min-h-[620px] flex-col gap-3 animate-fade-in">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="min-w-0 xl:mr-auto">
          <div className="flex items-center gap-2"><p className="sf-eyebrow">Planejar</p><span className="text-muted-foreground/40">/</span><p className="truncate text-xs font-medium text-muted-foreground">{selectedProject?.name ?? "Todos os projetos"}</p></div>
          <div className="mt-1 flex items-center gap-2"><h1 className="text-2xl font-semibold">Boards</h1><Badge variant="secondary" className="h-6 font-normal">{page?.totalElements ?? 0} itens</Badge></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={savedQuery} onValueChange={setSavedQuery}>
            <SelectTrigger className="h-9 w-[170px] bg-card"><SelectValue placeholder="Minhas visões" /></SelectTrigger>
            <SelectContent><SelectItem value="none">Visão atual</SelectItem>{savedQueries.map((saved) => <SelectItem key={saved.id} value={saved.id}>{saved.name}</SelectItem>)}</SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={() => saveQuery.mutate()} className="h-9"><Save className="mr-1.5 h-4 w-4" />Salvar visão</Button>
          <Button size="sm" onClick={() => navigate("/app/tickets/new")} className="h-9"><Plus className="mr-1.5 h-4 w-4" />Novo item</Button>
        </div>
      </div>

      <div className="sf-toolbar">
        <div className="relative min-w-[220px] flex-1 lg:max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar neste board" className="h-9 bg-background pl-9 pr-8" aria-label="Buscar no board" />
          {search && <button onClick={() => setSearch("")} className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground" aria-label="Limpar busca"><X className="h-4 w-4" /></button>}
        </div>
        <CompactFilter value={project} set={(value) => { setProject(value); setSavedQuery("none"); }} label="Projeto" items={projects.map((entry) => [entry.id, `${entry.projectKey} · ${entry.name}`])} />
        <CompactFilter value={team} set={(value) => { setTeam(value); setSavedQuery("none"); }} label="Time" items={teams.map((entry) => [entry.id, entry.name])} />
        <CompactFilter value={sprint} set={(value) => { setSprint(value); setSavedQuery("none"); }} label="Sprint" items={sprints.filter((entry) => (project === "all" || entry.project?.id === project) && (team === "all" || entry.team?.id === team)).map((entry) => [entry.id, entry.name])} />

        <Popover>
          <PopoverTrigger asChild><Button variant="outline" size="sm" className={`h-9 gap-1.5 ${[kind, priority, label].some((value) => value !== "all") ? "border-primary bg-accent text-accent-foreground" : ""}`}><SlidersHorizontal className="h-4 w-4" />Mais filtros{activeFilterCount > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold leading-5 text-primary-foreground">{activeFilterCount}</span>}<ChevronDown className="h-3.5 w-3.5" /></Button></PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-4">
            <div className="mb-4 flex items-center justify-between"><div><h3 className="text-sm font-semibold">Filtrar board</h3><p className="text-xs text-muted-foreground">Combine campos para focar no trabalho certo.</p></div><Filter className="h-4 w-4 text-muted-foreground" /></div>
            <div className="space-y-3">
              <LabeledFilter label="Tipo" value={kind} set={setKind} items={kinds.map((entry) => [entry, kindNames[entry]])} />
              <LabeledFilter label="Prioridade" value={priority} set={setPriority} items={Object.entries(priorityNames)} />
              <LabeledFilter label="Label" value={label} set={setLabel} items={labels.map((entry) => [entry.id, entry.name])} />
            </div>
            <Button variant="ghost" size="sm" onClick={reset} className="mt-4 w-full"><RotateCcw className="mr-2 h-3.5 w-3.5" />Limpar todos os filtros</Button>
          </PopoverContent>
        </Popover>
      </div>

      {(selectedProject || selectedTeam || selectedSprint) && <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><span>Contexto:</span>{selectedProject && <ContextChip label={selectedProject.name} onClear={() => setProject("all")} />}{selectedTeam && <ContextChip label={selectedTeam.name} onClear={() => setTeam("all")} />}{selectedSprint && <ContextChip label={selectedSprint.name} onClear={() => setSprint("all")} />}</div>}

      {isLoading ? (
        <div className="grid flex-1 place-items-center rounded-lg border bg-card"><div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando board…</div></div>
      ) : orderedStatuses.length === 0 ? (
        <div className="grid flex-1 place-items-center rounded-lg border border-dashed bg-card p-8 text-center"><div><Columns3Empty /><h2 className="mt-3 text-base font-semibold">Este time ainda não tem um fluxo</h2><p className="mt-1 max-w-sm text-sm text-muted-foreground">Configure os status do time para começar a acompanhar o trabalho no board.</p><Button variant="outline" size="sm" className="mt-4" onClick={() => navigate("/app/settings/statuses")}>Configurar fluxo</Button></div></div>
      ) : (
        <div className="flex flex-1 gap-3 overflow-x-auto pb-2" role="region" aria-label="Quadro Kanban" tabIndex={0}>
          {orderedStatuses.map((status) => {
            const cards = items.filter((item) => item.status?.id === status.id || item.statusConfig?.id === status.id);
            const atLimit = Boolean(status.wipLimit && cards.length >= status.wipLimit);
            return (
              <section key={status.id} onDragOver={(event) => event.preventDefault()} onDrop={() => { if (draggedId) move.mutate({ id: draggedId, statusId: status.id }); setDraggedId(undefined); }} className="flex min-w-[292px] max-w-[360px] flex-1 flex-col rounded-lg border bg-secondary/55">
                <header className="flex min-h-12 items-center gap-2 border-b bg-card/70 px-3">
                  <span className="h-2.5 w-2.5 rounded-full ring-2 ring-white" style={{ backgroundColor: status.color }} />
                  <h2 className="text-xs font-semibold uppercase tracking-[0.08em]">{status.name}</h2>
                  <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${atLimit ? "bg-red-50 text-red-700" : "bg-secondary text-muted-foreground"}`}>{cards.length}{status.wipLimit ? ` / ${status.wipLimit}` : ""}</span>
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Opções da coluna ${status.name}`}><MoreHorizontal className="h-4 w-4" /></Button>
                </header>
                {atLimit && <div className="flex items-center gap-1.5 border-b bg-red-50 px-3 py-1.5 text-[11px] font-medium text-red-700"><AlertTriangle className="h-3.5 w-3.5" />Limite de trabalho atingido</div>}
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
                  {cards.map((item) => <WorkItemCard key={item.id} item={item} onDragStart={() => setDraggedId(item.id)} onOpen={() => navigate(`/app/tickets/${item.id}`)} />)}
                  {cards.length === 0 && <div className="grid h-24 place-items-center rounded-md border border-dashed border-border/80 bg-card/45 px-3 text-center text-xs text-muted-foreground">Arraste um item para cá</div>}
                  <button onClick={() => navigate("/app/tickets/new")} className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground hover:bg-card hover:text-foreground"><Plus className="h-3.5 w-3.5" />Adicionar item</button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <footer className="flex items-center justify-between text-[11px] text-muted-foreground"><span>{page?.totalElements ?? 0} itens neste contexto</span><span className="hidden sm:inline">Mostrando até 200 cartões para manter o board rápido</span></footer>
      {move.isPending && <div className="fixed bottom-5 right-5 z-50 flex items-center rounded-md border bg-card px-3 py-2 text-xs font-medium shadow-lg"><Zap className="mr-2 h-3.5 w-3.5 text-primary" />Atualizando item…</div>}
    </div>
  );
}

function WorkItemCard({ item, onDragStart, onOpen }: { item: Ticket; onDragStart: () => void; onOpen: () => void }) {
  const kind = item.workItemKind ?? "TASK";
  const Icon = kindIcons[item.cardIcon ?? kind ?? item.type] ?? CircleDot;
  const color = item.cardColor ?? item.status?.cardColor ?? item.status?.color ?? "#64748b";
  return (
    <article draggable onDragStart={onDragStart} className="group relative rounded-md border bg-card shadow-sm transition hover:border-primary/35 hover:shadow-md active:cursor-grabbing" style={{ borderLeftColor: color, borderLeftWidth: 3 }}>
      <button onClick={onOpen} className="w-full p-3 text-left" aria-label={`Abrir SF-${item.code}: ${item.title}`}>
        <div className="mb-2 flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <GripVertical className="-ml-1 h-3.5 w-3.5 cursor-grab opacity-0 transition-opacity group-hover:opacity-60" />
          <Icon className="h-3.5 w-3.5" style={{ color }} />
          <span className="font-mono font-medium">SF-{item.code ?? "—"}</span>
          <span className="truncate uppercase tracking-wide">{kindNames[kind] ?? item.type}</span>
          {item.storyPoints != null && <span className="ml-auto rounded bg-secondary px-1.5 py-0.5 font-semibold text-foreground" title="Story points">{item.storyPoints}</span>}
        </div>
        <h3 className="line-clamp-2 text-[13px] font-semibold leading-[1.35rem] text-foreground">{item.title}</h3>
        {!!item.labels?.length && <div className="mt-2 flex flex-wrap gap-1">{item.labels.slice(0, 3).map((entry) => <span key={entry.id} className="rounded-sm px-1.5 py-0.5 text-[9px] font-semibold" style={{ backgroundColor: `${entry.color}18`, color: entry.color }}>{entry.name}</span>)}</div>}
        <div className="mt-3 flex min-h-6 items-center gap-2 text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1" title={`Prioridade ${priorityNames[item.priority]}`}><span className={`h-2 w-2 rounded-full ${priorityDots[item.priority]}`} />{priorityNames[item.priority]}</span>
          {item.dueDate && <span className="flex items-center gap-1"><CalendarClock className="h-3 w-3" />{new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(new Date(item.dueDate))}</span>}
          {item.assignedTo?.name ? <span className="ml-auto grid h-6 w-6 place-items-center rounded-full bg-primary/10 text-[10px] font-bold text-primary" title={item.assignedTo.name}>{item.assignedTo.name.slice(0, 1).toUpperCase()}</span> : <span className="ml-auto flex items-center gap-1 text-amber-700"><Users className="h-3 w-3" />Sem dono</span>}
        </div>
      </button>
    </article>
  );
}

function CompactFilter({ value, set, label, items }: { value: string; set: (value: string) => void; label: string; items: string[][] }) {
  return <Select value={value} onValueChange={set}><SelectTrigger className={`h-9 w-[145px] bg-background ${value !== "all" ? "border-primary text-primary" : ""}`}><SelectValue placeholder={label} /></SelectTrigger><SelectContent><SelectItem value="all">{label}: todos</SelectItem>{items.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent></Select>;
}

function LabeledFilter({ label, value, set, items }: { label: string; value: string; set: (value: string) => void; items: string[][] }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-medium">{label}</span><Select value={value} onValueChange={set}><SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos</SelectItem>{items.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent></Select></label>;
}

function ContextChip({ label, onClear }: { label: string; onClear: () => void }) {
  return <span className="inline-flex items-center gap-1 rounded-full border bg-card py-1 pl-2.5 pr-1.5 font-medium text-foreground">{label}<button onClick={onClear} className="rounded-full p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label={`Remover filtro ${label}`}><X className="h-3 w-3" /></button></span>;
}

function Columns3Empty() {
  return <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-secondary text-muted-foreground"><Check className="h-5 w-5" /></span>;
}
