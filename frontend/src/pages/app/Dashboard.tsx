import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { KanbanIcon, ListChecksIcon, PlusIcon } from "@phosphor-icons/react";
import { api, Ticket } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const priorityLabel = { critical: "Crítica", high: "Alta", medium: "Média", low: "Baixa" } as const;
/** Priority is text first; colour only where it changes a decision (critical and high). */
const priorityClass = {
  critical: "text-destructive font-medium",
  high: "text-warning font-medium",
  medium: "text-muted-foreground",
  low: "text-muted-foreground",
} as const;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "termina hoje", "termina amanhã", "termina em 4 dias", "terminou há 2 dias". */
function sprintEnds(endsAt: string) {
  const days = Math.ceil((new Date(endsAt).getTime() - Date.now()) / 86_400_000);
  if (days === 0) return "termina hoje";
  if (days === 1) return "termina amanhã";
  if (days > 1) return `termina em ${days} dias`;
  return `terminou há ${plural(-days, "dia", "dias")}`;
}

/** The page title states what needs attention, instead of greeting the person. */
function headline(overdue: number, unassigned: number) {
  if (overdue && unassigned) return `${plural(overdue, "item atrasado", "itens atrasados")} e ${plural(unassigned, "sem responsável", "sem responsável")}`;
  if (overdue) return `${plural(overdue, "item atrasado", "itens atrasados")} pede${overdue === 1 ? "" : "m"} atenção`;
  if (unassigned) return `${plural(unassigned, "item espera", "itens esperam")} um responsável`;
  return "Nada atrasado e nada sem dono";
}

export default function Dashboard() {
  const overview = useQuery({ queryKey: ["analytics-overview"], queryFn: api.analyticsOverview });
  const tickets = useQuery({ queryKey: ["tickets"], queryFn: api.listTickets });
  const sprints = useQuery({ queryKey: ["sprints"], queryFn: api.listSprints });

  const recentItems = [...(tickets.data ?? [])]
    .sort((a, b) => new Date(b.updatedAt ?? b.createdAt ?? 0).getTime() - new Date(a.updatedAt ?? a.createdAt ?? 0).getTime())
    .slice(0, 7);
  const activeSprint = sprints.data?.find((sprint) => sprint.state === "ACTIVE");
  const statuses = [...(overview.data?.pointsByStatus ?? [])].sort((a, b) => b.items - a.items);
  const totalStatusItems = statuses.reduce((sum, status) => sum + status.items, 0) || 1;
  const o = overview.data;

  const metrics = [
    { label: "Atrasados", value: o?.overdue, context: "Prazo vencido, ainda abertos", urgent: (o?.overdue ?? 0) > 0 },
    { label: "Sem responsável", value: o?.unassigned, context: "Aguardando triagem", urgent: false },
    { label: "Em aberto", value: o?.openItems, context: "Work items ativos no workspace", urgent: false },
    { label: "Concluídos", value: o?.completedThisWeek, context: "Desde segunda-feira", urgent: false },
  ];

  return (
    <div className="sf-page animate-fade-in">
      <div className="sf-page-header">
        <div className="min-w-0">
          {overview.isLoading
            ? <Skeleton className="h-8 w-80 max-w-full" />
            : <h1 className="text-2xl font-semibold md:text-[28px] md:leading-9">{headline(o?.overdue ?? 0, o?.unassigned ?? 0)}</h1>}
          <p className="mt-1 text-sm text-muted-foreground">
            {o ? `${plural(o.openItems, "item aberto", "itens abertos")} no workspace, ${plural(o.completedThisWeek, "concluído", "concluídos")} nesta semana.` : "\u00a0"}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" asChild><Link to="/app/board"><KanbanIcon aria-hidden="true" />Abrir board</Link></Button>
          <Button asChild><Link to="/app/tickets/new"><PlusIcon aria-hidden="true" />Novo item</Link></Button>
        </div>
      </div>

      {/* KPI = label + number + context. No decorative icons; colour only on a real alert, with words. */}
      <section className="grid grid-cols-2 overflow-hidden rounded-lg border bg-card shadow-[var(--shadow-sm)] lg:grid-cols-4" aria-label="Indicadores">
        {metrics.map((metric, index) => (
          <Link key={metric.label} to="/app/tickets"
            className={`group px-4 py-4 outline-none hover:bg-secondary/50 focus-visible:bg-secondary/60 sm:px-5 ${index % 2 ? "border-l" : ""} ${index > 1 ? "border-t lg:border-t-0" : ""} ${index === 2 ? "lg:border-l" : ""}`}>
            <p className="text-[13px] font-medium text-muted-foreground">{metric.label}</p>
            {overview.isLoading
              ? <Skeleton className="mt-2 h-8 w-12" />
              : <p className={`mt-1 text-[28px] font-semibold leading-9 tabular-nums ${metric.urgent ? "text-destructive" : ""}`}>{metric.value ?? 0}</p>}
            <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">{metric.urgent ? "Prazo vencido: priorize estes" : metric.context}</p>
          </Link>
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(300px,0.7fr)]">
        <section className="sf-panel overflow-hidden" aria-labelledby="recent-title">
          <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
            <h2 id="recent-title" className="text-sm font-semibold">Atualizados recentemente</h2>
            <Link to="/app/tickets" className="rounded-sm text-[13px] font-medium text-primary hover:underline">Ver todos os itens</Link>
          </header>
          <div className="divide-y">
            {tickets.isLoading && Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 px-4 py-3"><Skeleton className="h-4 w-14" /><Skeleton className="h-4 flex-1" /><Skeleton className="h-4 w-12" /></div>
            ))}
            {!tickets.isLoading && recentItems.map((item) => <WorkRow key={item.id} item={item} />)}
            {!tickets.isLoading && recentItems.length === 0 && (
              <div className="px-6 py-12">
                <ListChecksIcon className="mb-3 h-7 w-7 text-muted-foreground" aria-hidden="true" />
                <p className="text-sm font-medium">O workspace ainda não tem work items</p>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">Crie o primeiro item ou importe do Azure DevOps em Configurar IA. Ele aparece aqui e no board.</p>
                <Button size="sm" asChild className="mt-4"><Link to="/app/tickets/new"><PlusIcon aria-hidden="true" />Criar o primeiro item</Link></Button>
              </div>
            )}
          </div>
        </section>

        <div className="space-y-6">
          <section className="sf-panel p-4" aria-labelledby="sprint-title">
            <p className="sf-eyebrow">Sprint atual</p>
            {sprints.isLoading ? <Skeleton className="mt-2 h-5 w-40" /> : (
              <h2 id="sprint-title" className="mt-0.5 text-base font-semibold">{activeSprint?.name ?? "Nenhuma sprint ativa"}</h2>
            )}
            {activeSprint?.endsAt && <p className="mt-0.5 text-[13px] text-muted-foreground">{sprintEnds(activeSprint.endsAt)}</p>}
            <p className="mt-3 text-sm text-muted-foreground">{activeSprint?.goal ?? "Inicie uma sprint para acompanhar o objetivo e a capacidade do time aqui."}</p>
            <Button variant="outline" size="sm" asChild className="mt-4"><Link to="/app/sprints">{activeSprint ? "Abrir sprint" : "Planejar sprint"}</Link></Button>
          </section>

          <section className="sf-panel p-4" aria-labelledby="flow-title">
            <h2 id="flow-title" className="text-base font-semibold">
              {statuses[0] ? `A maior parte está em ${statuses[0].name}` : "Itens por status"}
            </h2>
            <p className="mt-0.5 text-[13px] text-muted-foreground">Itens abertos por status, do maior para o menor</p>
            <div className="mt-4 space-y-3">
              {statuses.slice(0, 6).map((status) => (
                <div key={status.name}>
                  <div className="mb-1 flex items-center justify-between gap-3 text-[13px]">
                    <span className="truncate">{status.name}</span>
                    <span className="font-medium tabular-nums">{status.items}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-sm bg-secondary">
                    <div className="h-full w-full origin-left rounded-sm" style={{ transform: `scaleX(${Math.max(0.03, status.items / totalStatusItems)})`, backgroundColor: status.color }} />
                  </div>
                </div>
              ))}
              {overview.isLoading && Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-6 w-full" />)}
              {!overview.isLoading && !statuses.length && <p className="text-sm text-muted-foreground">Quando houver itens abertos, a distribuição aparece aqui.</p>}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function WorkRow({ item }: { item: Ticket }) {
  const kind = item.workItemKind ?? item.type ?? "TASK";
  const color = item.cardColor ?? item.status?.color ?? "#64748b";
  return (
    <Link to={`/app/tickets/${item.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 outline-none hover:bg-secondary/50 focus-visible:bg-secondary/60">
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span className="sf-code shrink-0 text-xs text-muted-foreground">SF-{item.code ?? "—"}</span>
          <span className="truncate text-sm font-medium">{item.title}</span>
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className="h-2 w-2 shrink-0 rounded-[2px]" style={{ backgroundColor: color }} aria-hidden="true" />
          <span className="shrink-0">{item.status?.name ?? kind}</span>
          {item.project?.name && <span className="truncate">em {item.project.name}</span>}
        </span>
      </span>
      <span className="flex items-center gap-3 text-xs">
        <span className={`hidden sm:inline ${priorityClass[item.priority]}`}>{priorityLabel[item.priority]}</span>
        {item.assignedTo?.name
          ? <span className="grid h-7 w-7 place-items-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground" title={item.assignedTo.name}>{item.assignedTo.name.slice(0, 1).toUpperCase()}</span>
          : <span className="grid h-7 w-7 place-items-center rounded-full border border-dashed text-[11px] text-muted-foreground" title="Sem responsável">?</span>}
      </span>
    </Link>
  );
}
