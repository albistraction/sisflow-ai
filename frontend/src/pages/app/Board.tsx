import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentProject } from "@/lib/currentProject";
import { useNavigate } from "react-router-dom";
import { CircleNotchIcon, FloppyDiskIcon, FunnelIcon, MagnifyingGlassIcon, PlusIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { api, Ticket } from "@/lib/api";
import { aiApi } from "@/lib/ai";
import { AdoBoard, AdoBoardSwitcher } from "@/components/workitems/AdoBoard";
import { WorkItemDialog } from "@/components/workitems/WorkItemDialog";
import { AdminOnly } from "@/components/ProtectedComponent";
import { Avatar, adoTags, assigneeName, KINDS, KIND_META, PRIORITY_LABEL, StateDot, displayId, kindOf } from "@/components/workitems/workItemMeta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { CardPipeline } from "@/components/ai/PrPipeline";

export default function Board() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [draggedId, setDraggedId] = useState<string>();
  const [opened, setOpened] = useState<string>();
  const [project, setProject] = useCurrentProject();
  const [team, setTeam] = useState("all");
  const [sprint, setSprint] = useState("all");
  const [kind, setKind] = useState("all");
  const [priority, setPriority] = useState("all");
  const [label, setLabel] = useState("all");
  const [assignee, setAssignee] = useState("all");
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
    assignee !== "all" && `assignee=${assignee}`,
    search.trim() && `text=${search.trim().replaceAll(" ", "~")}`,
  ].filter(Boolean).join(" "), [project, team, sprint, kind, priority, label, assignee, search]);
  const query = savedQuery === "none" ? contextQuery : savedQueries.find((saved) => saved.id === savedQuery)?.queryText || contextQuery;
  const { data: page, isLoading } = useQuery({ queryKey: ["board-query", query], queryFn: () => api.runQuery(query), placeholderData: (previous) => previous });
  const items = page?.content ?? [];
  const activeFilterCount = [project, team, sprint, kind, priority, label, assignee].filter((value) => value !== "all").length + (search.trim() ? 1 : 0);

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
    setKind("all"); setPriority("all"); setLabel("all"); setAssignee("all"); setSavedQuery("none");
  };
  const orderedStatuses = statuses
    .filter((status) => !status.team || team === "all" || status.team.id === team)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const selectedProject = projects.find((entry) => entry.id === project);
  const selectedTeam = teams.find((entry) => entry.id === team);
  const selectedSprint = sprints.find((entry) => entry.id === sprint);

  const [filtersOpen, setFiltersOpen] = useState(activeFilterCount > 0);
  const [dropTarget, setDropTarget] = useState<string>();

  // A connection that mirrors an Azure DevOps team board replaces the SisFlow columns with that board's own definition.
  const { data: adoConnections = [] } = useQuery({ queryKey: ["ai-ado"], queryFn: aiApi.adoConnections, retry: false, staleTime: 60_000 });
  // connections that feed a SisFlow project can mirror a board; the one of the current project comes first
  const candidates = adoConnections.filter((c) => c.projectId && c.enabled);
  const connection = candidates.find((c) => c.projectId === project) ?? (project === "all" ? candidates[0] : undefined);
  const [view, setView] = useState(() => { try { return localStorage.getItem("sf.board") ?? "azure"; } catch { return "azure"; } });
  const chooseView = (v: string) => { setView(v); try { localStorage.setItem("sf.board", v); } catch { /* private mode */ } };
  const mirrored = !!(connection?.boardTeam && connection.boardName && connection.syncEnabled);
  const viewToggle = connection && (
    <div className="flex rounded-sm border bg-card p-0.5 text-xs" role="group" aria-label="Qual board mostrar">
      {[["azure", "Azure DevOps"], ["sisflow", "SisFlow"]].map(([v, l]) => (
        <button key={v} type="button" onClick={() => chooseView(v)} aria-pressed={view === v} className={`rounded-[2px] px-2.5 py-1 ${view === v ? "bg-secondary font-semibold" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
      ))}
    </div>
  );

  if (connection && view === "azure") {
    return (
      <div className="flex h-[calc(100svh-6.5rem)] min-h-[620px] flex-col gap-2 animate-fade-in">
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-auto min-w-0">
            <p className="px-2 text-xs text-muted-foreground">Boards</p>
            <AdminOnly fallback={<h1 className="px-2 text-base font-semibold">{connection.projectName} / {connection.boardTeam ?? "sem board"}</h1>}>
              <AdoBoardSwitcher key={`${connection.id}|${connection.projectName}|${connection.boardTeam}`} connection={connection} />
            </AdminOnly>
          </div>
          {viewToggle}
        </div>
        {mirrored ? <AdoBoard connection={connection} /> : (
          <div className="grid flex-1 place-items-center rounded-md border border-dashed p-8 text-center">
            <div><h2 className="text-base font-semibold">Escolha o board do Azure DevOps</h2>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">Selecione acima o projeto, o time e o board. As colunas, raias, limites e estilos de card vêm de lá.</p></div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100svh-6.5rem)] min-h-[620px] flex-col gap-2 animate-fade-in">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 mr-auto">
          <p className="truncate text-xs text-muted-foreground">{selectedProject?.name ?? "Todos os projetos"}<span className="mx-1.5 text-muted-foreground/50">/</span>Boards</p>
          <div className="flex items-baseline gap-2"><h1 className="text-xl font-semibold">{selectedTeam?.name ?? selectedProject?.name ?? "Board"}</h1><span className="text-xs text-muted-foreground">{page?.totalElements ?? 0} itens</span></div>
        </div>
        {viewToggle}
        <Button size="sm" onClick={() => navigate("/app/tickets/new")} className="h-8 gap-1.5"><PlusIcon className="h-4 w-4" />Novo item</Button>
        <Select value={savedQuery} onValueChange={setSavedQuery}>
          <SelectTrigger className="h-8 w-[160px] bg-card text-xs"><SelectValue placeholder="Minhas visões" /></SelectTrigger>
          <SelectContent><SelectItem value="none">Visão atual</SelectItem>{savedQueries.map((saved) => <SelectItem key={saved.id} value={saved.id}>{saved.name}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant="ghost" size="sm" onClick={() => saveQuery.mutate()} className="h-8 gap-1.5 text-xs" title="Salvar os filtros atuais como visão"><FloppyDiskIcon className="h-4 w-4" />Salvar visão</Button>
        <Button variant={filtersOpen ? "secondary" : "ghost"} size="icon" className="relative h-8 w-8" onClick={() => setFiltersOpen(!filtersOpen)} title="Filtros (como no Azure Boards)">
          <FunnelIcon className="h-4 w-4" />
          {activeFilterCount > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">{activeFilterCount}</span>}
        </Button>
      </div>

      {filtersOpen && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-sm border bg-card px-2 py-1.5">
          <div className="relative min-w-[200px] flex-1 lg:max-w-xs">
            <MagnifyingGlassIcon className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filtrar por palavra-chave" className="h-7 border-0 bg-transparent pl-8 pr-7 text-xs shadow-none focus-visible:ring-0" aria-label="Buscar no board" autoFocus />
            {search && <button onClick={() => setSearch("")} className="absolute right-2 top-1.5 text-muted-foreground hover:text-foreground" aria-label="Limpar busca"><XIcon className="h-3.5 w-3.5" /></button>}
          </div>
          <CompactFilter value={kind} set={setKind} label="Tipos" items={KINDS.map((entry) => [entry, KIND_META[entry].label])} />
          <CompactFilter value={assignee} set={setAssignee} label="Responsável" items={[["me", "Atribuídos a mim"]]} />
          <CompactFilter value={priority} set={setPriority} label="Prioridade" items={Object.entries(PRIORITY_LABEL)} />
          <CompactFilter value={label} set={setLabel} label="Tags" items={labels.map((entry) => [entry.id, entry.name])} />
          <CompactFilter value={project} set={(value) => { setProject(value); setSavedQuery("none"); }} label="Projeto" items={projects.map((entry) => [entry.id, `${entry.projectKey} · ${entry.name}`])} />
          <CompactFilter value={team} set={(value) => { setTeam(value); setSavedQuery("none"); }} label="Time" items={teams.map((entry) => [entry.id, entry.name])} />
          <CompactFilter value={sprint} set={(value) => { setSprint(value); setSavedQuery("none"); }} label="Sprint" items={sprints.filter((entry) => (project === "all" || entry.project?.id === project) && (team === "all" || entry.team?.id === team)).map((entry) => [entry.id, entry.name])} />
          {activeFilterCount > 0 && <Button variant="ghost" size="sm" onClick={reset} className="ml-auto h-7 gap-1 text-xs"><XIcon className="h-3.5 w-3.5" />Limpar</Button>}
        </div>
      )}

      {isLoading ? (
        <div className="grid flex-1 place-items-center"><div className="flex items-center gap-2 text-sm text-muted-foreground"><CircleNotchIcon className="h-4 w-4 animate-spin" />Carregando board…</div></div>
      ) : orderedStatuses.length === 0 ? (
        <div className="grid flex-1 place-items-center rounded-sm border border-dashed bg-card p-8 text-center"><div><h2 className="text-base font-semibold">Este time ainda não tem um fluxo</h2><p className="mt-1 max-w-sm text-sm text-muted-foreground">Configure as colunas (status) do time para usar o board.</p><Button variant="outline" size="sm" className="mt-4" onClick={() => navigate("/app/settings/statuses")}>Configurar colunas</Button></div></div>
      ) : (
        <div className="flex flex-1 gap-2 overflow-x-auto pb-1" role="region" aria-label="Quadro Kanban" tabIndex={0}>
          {orderedStatuses.map((status, index) => {
            const cards = items.filter((item) => item.status?.id === status.id || item.statusConfig?.id === status.id);
            const atLimit = Boolean(status.wipLimit && cards.length > status.wipLimit);
            return (
              <section key={status.id}
                onDragOver={(event) => { event.preventDefault(); if (dropTarget !== status.id) setDropTarget(status.id); }}
                onDragLeave={() => setDropTarget((t) => (t === status.id ? undefined : t))}
                onDrop={() => { if (draggedId) move.mutate({ id: draggedId, statusId: status.id }); setDraggedId(undefined); setDropTarget(undefined); }}
                className={`flex w-[300px] shrink-0 flex-col rounded-md transition-colors ${dropTarget === status.id ? "bg-primary/10" : "bg-muted/70"}`}>
                <header className="flex items-center gap-2 px-3 pb-1.5 pt-2.5">
                  <h2 className="truncate text-sm font-semibold">{status.name}</h2>
                  <span className={`text-xs tabular-nums ${atLimit ? "font-semibold text-red-700" : "text-muted-foreground"}`} title={status.wipLimit ? "Itens / limite de trabalho em andamento" : "Itens"}>
                    {cards.length}{status.wipLimit ? `/${status.wipLimit}` : ""}
                  </span>
                  {atLimit && <WarningIcon className="h-3.5 w-3.5 text-red-700" />}
                </header>
                {index === 0 && (
                  <button onClick={() => navigate("/app/tickets/new")} className="mx-2 mb-1 flex h-8 items-center gap-1.5 rounded-sm px-2 text-xs font-medium text-primary hover:bg-black/5">
                    <PlusIcon className="h-4 w-4" />Novo item
                  </button>
                )}
                <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2 pb-2">
                  {cards.map((item) => <WorkItemCard key={item.id} item={item} dragging={draggedId === item.id} onDragStart={() => setDraggedId(item.id)} onDragEnd={() => { setDraggedId(undefined); setDropTarget(undefined); }} onOpen={() => setOpened(item.id)} />)}
                </div>
              </section>
            );
          })}
        </div>
      )}
      <WorkItemDialog ticketId={opened} onClose={() => { setOpened(undefined); client.invalidateQueries({ queryKey: ["board-query"] }); }} />
      {move.isPending && <div className="fixed bottom-5 right-5 z-50 flex items-center rounded-sm border bg-card px-3 py-2 text-xs font-medium shadow-lg"><CircleNotchIcon className="mr-2 h-3.5 w-3.5 animate-spin text-primary" />Atualizando item…</div>}
    </div>
  );
}

function WorkItemCard({ item, dragging, onDragStart, onDragEnd, onOpen }: { item: Ticket; dragging: boolean; onDragStart: () => void; onDragEnd: () => void; onOpen: () => void }) {
  const meta = kindOf(item);
  const Icon = meta.icon;
  const who = assigneeName(item);
  const tags = item.labels?.length ? item.labels.map((l) => l.name) : adoTags(item);
  // The column already says where the item is; the ADO state only shows when it is a different one.
  const otherState = item.externalState && item.externalState.toLowerCase() !== item.status?.name?.toLowerCase() ? item.externalState : undefined;
  return (
    <article draggable onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={onOpen} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen()}
      className={`group cursor-pointer rounded-[3px] border border-l-4 border-black/[0.07] bg-card px-2.5 py-2 outline-none transition-shadow hover:shadow-[0_2px_8px_rgba(15,23,42,.12)] focus-visible:ring-2 focus-visible:ring-primary dark:border-white/10 ${dragging ? "opacity-40" : ""}`}
      style={{ borderLeftColor: meta.color }} aria-label={`Abrir ${displayId(item)}: ${item.title}`}>
      <p className="text-[13px] leading-[1.35]">
        <Icon className="mr-1 inline h-3.5 w-3.5 -translate-y-px" style={{ color: meta.color }} aria-label={meta.label} />
        <span className="mr-1.5 font-semibold tabular-nums">{displayId(item)}</span>
        <span className="group-hover:underline">{item.title}</span>
      </p>
      {item.parent && <p className="mt-1 truncate text-xs text-muted-foreground" title={item.parent.title}>{item.parent.title}</p>}
      <div className="mt-2 flex items-center gap-1.5 text-xs">
        <Avatar name={who} size={18} />
        <span className={`min-w-0 flex-1 truncate ${who ? "" : "text-muted-foreground"}`}>{who ?? "Sem responsável"}</span>
        {otherState && <span className="flex shrink-0 items-center gap-1 text-muted-foreground"><StateDot size={7} color={item.status?.color} />{otherState}</span>}
        {item.storyPoints != null && <span className="shrink-0 rounded-full bg-secondary px-1.5 font-medium tabular-nums" title="Story points">{item.storyPoints}</span>}
      </div>
      {tags.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {tags.slice(0, 4).map((t) => <span key={t} className="rounded-sm bg-secondary px-1.5 py-px text-[11px] text-secondary-foreground">{t}</span>)}
        </div>
      )}
      <CardPipeline ticketId={item.id} adoWorkItemId={Number(item.externalId) || undefined} />
    </article>
  );
}

function CompactFilter({ value, set, label, items }: { value: string; set: (value: string) => void; label: string; items: string[][] }) {
  return <Select value={value} onValueChange={set}><SelectTrigger className={`h-7 w-auto min-w-[110px] max-w-[190px] gap-1 border-0 bg-transparent px-2 text-xs shadow-none hover:bg-secondary ${value !== "all" ? "font-semibold text-primary" : ""}`}><SelectValue placeholder={label} /></SelectTrigger><SelectContent><SelectItem value="all">{label}</SelectItem>{items.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent></Select>;
}



