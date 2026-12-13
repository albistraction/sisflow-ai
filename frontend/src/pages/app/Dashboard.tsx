import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRightIcon, CheckCircleIcon, ClockIcon, FolderSimpleIcon, HeadsetIcon, KanbanIcon, ListChecksIcon, PlusIcon, RadioButtonIcon, RocketLaunchIcon, TimerIcon, UserCircleMinusIcon, WarningIcon } from "@phosphor-icons/react";
import { api, Ticket } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

const priorityLabel = { critical: "Crítica", high: "Alta", medium: "Média", low: "Baixa" } as const;
const priorityClass = {
  critical: "bg-red-50 text-red-700 border-red-200",
  high: "bg-orange-50 text-orange-700 border-orange-200",
  medium: "bg-blue-50 text-blue-700 border-blue-200",
  low: "bg-slate-50 text-slate-600 border-slate-200",
} as const;

export default function Dashboard() {
  const overview = useQuery({ queryKey: ["analytics-overview"], queryFn: api.analyticsOverview });
  const tickets = useQuery({ queryKey: ["tickets"], queryFn: api.listTickets });
  const projects = useQuery({ queryKey: ["projects"], queryFn: api.listProjects });
  const sprints = useQuery({ queryKey: ["sprints"], queryFn: api.listSprints });

  const recentItems = [...(tickets.data ?? [])]
    .sort((a, b) => new Date(b.updatedAt ?? b.createdAt ?? 0).getTime() - new Date(a.updatedAt ?? a.createdAt ?? 0).getTime())
    .slice(0, 6);
  const activeSprint = sprints.data?.find((sprint) => sprint.state === "ACTIVE");
  const totalStatusItems = overview.data?.pointsByStatus.reduce((sum, status) => sum + status.items, 0) || 1;

  const metrics = [
    { label: "Em aberto", value: overview.data?.openItems, icon: RadioButtonIcon, helper: "Work items ativos", color: "text-blue-700 bg-blue-50" },
    { label: "Concluídos", value: overview.data?.completedThisWeek, icon: CheckCircleIcon, helper: "Nesta semana", color: "text-emerald-700 bg-emerald-50" },
    { label: "Atrasados", value: overview.data?.overdue, icon: WarningIcon, helper: "Precisam de atenção", color: "text-red-700 bg-red-50" },
    { label: "Sem responsável", value: overview.data?.unassigned, icon: UserCircleMinusIcon, helper: "Aguardando triagem", color: "text-amber-700 bg-amber-50" },
  ];

  return (
    <div className="sf-page animate-fade-in">
      <div className="sf-page-header">
        <div>
          <p className="sf-eyebrow">Workspace</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Bom trabalho hoje</h1>
          <p className="mt-1 text-sm text-muted-foreground">O que requer atenção agora, sem precisar procurar em vários lugares.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild><Link to="/app/board"><KanbanIcon className="mr-2 h-4 w-4" />Abrir board</Link></Button>
          <Button asChild><Link to="/app/tickets/new"><PlusIcon className="mr-2 h-4 w-4" />Novo item</Link></Button>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Indicadores principais">
        {metrics.map((metric) => (
          <Link key={metric.label} to="/app/tickets" className="sf-metric group">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">{metric.label}</p>
                {overview.isLoading ? <Skeleton className="mt-2 h-8 w-12" /> : <p className="mt-1 text-2xl font-semibold tabular-nums md:text-3xl">{metric.value ?? 0}</p>}
                <p className="mt-1 hidden text-xs text-muted-foreground sm:block">{metric.helper}</p>
              </div>
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-md ${metric.color}`}><metric.icon className="h-[18px] w-[18px]" /></span>
            </div>
          </Link>
        ))}
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.75fr)]">
        <section className="sf-panel overflow-hidden">
          <header className="flex items-center justify-between border-b px-4 py-3">
            <div><h2 className="text-sm font-semibold">Atualizados recentemente</h2><p className="text-xs text-muted-foreground">Continue de onde o time parou</p></div>
            <Button variant="ghost" size="sm" asChild className="h-8"><Link to="/app/tickets">Ver todos <ArrowRightIcon className="ml-1.5 h-3.5 w-3.5" /></Link></Button>
          </header>
          <div className="divide-y">
            {tickets.isLoading && Array.from({ length: 5 }).map((_, index) => <div key={index} className="flex items-center gap-3 p-4"><Skeleton className="h-7 w-7" /><Skeleton className="h-4 flex-1" /></div>)}
            {!tickets.isLoading && recentItems.map((item) => <WorkRow key={item.id} item={item} />)}
            {!tickets.isLoading && recentItems.length === 0 && <div className="p-10 text-center"><ListChecksIcon className="mx-auto mb-3 h-8 w-8 text-muted-foreground/45" /><p className="text-sm font-medium">Nenhum item por aqui ainda</p><p className="mt-1 text-xs text-muted-foreground">Crie o primeiro work item para começar.</p></div>}
          </div>
        </section>

        <div className="space-y-4">
          <section className="sf-panel p-4">
            <div className="flex items-center justify-between"><div><p className="sf-eyebrow">Sprint atual</p><h2 className="mt-1 text-base font-semibold">{activeSprint?.name ?? "Sem sprint ativa"}</h2></div><span className="grid h-9 w-9 place-items-center rounded-md bg-violet-50 text-violet-700"><TimerIcon className="h-[18px] w-[18px]" /></span></div>
            <p className="mt-2 text-sm text-muted-foreground">{activeSprint?.goal ?? "Ative uma sprint para acompanhar o objetivo e a capacidade do time."}</p>
            {activeSprint?.endsAt && <div className="mt-4 flex items-center gap-2 rounded-md bg-secondary px-3 py-2 text-xs"><ClockIcon className="h-4 w-4 text-muted-foreground" /><span>Termina em {new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(new Date(activeSprint.endsAt))}</span></div>}
            <Button variant="outline" size="sm" asChild className="mt-4 w-full"><Link to="/app/sprints">Planejar sprint</Link></Button>
          </section>

          <section className="sf-panel p-4">
            <div className="flex items-center justify-between"><div><p className="sf-eyebrow">Fluxo de trabalho</p><h2 className="mt-1 text-base font-semibold">Distribuição por status</h2></div><span className="text-xs text-muted-foreground">{overview.data?.openItems ?? 0} ativos</span></div>
            <div className="mt-4 space-y-3">
              {(overview.data?.pointsByStatus ?? []).slice(0, 5).map((status) => (
                <div key={status.name}>
                  <div className="mb-1.5 flex items-center justify-between text-xs"><span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: status.color }} />{status.name}</span><span className="font-medium tabular-nums">{status.items}</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full" style={{ width: `${Math.max(4, (status.items / totalStatusItems) * 100)}%`, backgroundColor: status.color }} /></div>
                </div>
              ))}
              {!overview.isLoading && !overview.data?.pointsByStatus.length && <p className="py-3 text-center text-xs text-muted-foreground">Os dados do fluxo aparecerão aqui.</p>}
            </div>
          </section>
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Atalhos">
        {[
          { label: "Projetos", detail: `${projects.data?.length ?? 0} no workspace`, icon: FolderSimpleIcon, to: "/app/projects" },
          { label: "Meu trabalho", detail: "Itens atribuídos a mim", icon: ListChecksIcon, to: "/app/queue" },
          { label: "Central de suporte", detail: "Filas, SLAs e clientes", icon: HeadsetIcon, to: "/app/support" },
          { label: "Entregas", detail: "Pipelines e ambientes", icon: RocketLaunchIcon, to: "/app/delivery" },
        ].map((shortcut) => <Link key={shortcut.label} to={shortcut.to} className="sf-panel flex items-center gap-3 p-3.5 transition-colors hover:border-primary/40 hover:bg-accent/30"><span className="grid h-9 w-9 place-items-center rounded-md bg-secondary text-muted-foreground"><shortcut.icon className="h-[18px] w-[18px]" /></span><span className="min-w-0"><span className="block text-sm font-semibold">{shortcut.label}</span><span className="block truncate text-xs text-muted-foreground">{shortcut.detail}</span></span><ArrowRightIcon className="ml-auto h-4 w-4 text-muted-foreground/60" /></Link>)}
      </section>
    </div>
  );
}

function WorkRow({ item }: { item: Ticket }) {
  const kind = item.workItemKind ?? item.type ?? "TASK";
  return (
    <Link to={`/app/tickets/${item.id}`} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 hover:bg-secondary/45 focus-visible:bg-secondary/45">
      <span className="grid h-7 w-7 place-items-center rounded" style={{ backgroundColor: `${item.cardColor ?? item.status?.color ?? "#64748b"}18`, color: item.cardColor ?? item.status?.color ?? "#64748b" }}><RadioButtonIcon className="h-4 w-4" /></span>
      <span className="min-w-0"><span className="flex items-center gap-2"><span className="font-mono text-[11px] text-muted-foreground">SF-{item.code ?? "—"}</span><span className="truncate text-sm font-medium">{item.title}</span></span><span className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground"><span>{kind}</span>{item.project?.name && <><span>·</span><span className="truncate">{item.project.name}</span></>}</span></span>
      <span className="flex items-center gap-2"><Badge variant="outline" className={`hidden h-6 text-[10px] font-medium sm:inline-flex ${priorityClass[item.priority]}`}>{priorityLabel[item.priority]}</Badge>{item.assignedTo?.name && <span className="grid h-7 w-7 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary" title={item.assignedTo.name}>{item.assignedTo.name.slice(0, 1).toUpperCase()}</span>}</span>
    </Link>
  );
}
