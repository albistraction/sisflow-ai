import { Fragment, useState, type ReactNode } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useQuery } from "@tanstack/react-query";
import { BookOpenIcon, BooksIcon, CaretDoubleLeftIcon, CaretDoubleRightIcon, CaretDownIcon, ChartBarIcon, CheckIcon, ClockIcon, CubeIcon, DevicesIcon, FlowArrowIcon, FolderSimpleIcon, GearSixIcon, GitBranchIcon, HeadsetIcon, KanbanIcon, ListChecksIcon, RadioButtonIcon, RobotIcon, RocketLaunchIcon, ShieldIcon, SlidersHorizontalIcon, SquaresFourIcon, TagIcon, TimerIcon, TreeStructureIcon, UsersIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { api } from "@/lib/api";
import { useCurrentProject } from "@/lib/currentProject";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { AdminOnly, ModeratorOrAbove, ProtectedComponent } from "@/components/ProtectedComponent";

export type NavigationItem = {
  title: string;
  url: string;
  icon: typeof SquaresFourIcon;
  end?: boolean;
  adminOnly?: boolean;
  moderatorOnly?: boolean;
};
/** A hub group as in the Azure DevOps navigation: an icon, and its hubs listed under it while it is open. */
export type HubGroup = { label: string; icon: typeof SquaresFourIcon; items: NavigationItem[]; gate?: "member" | "moderator" | "admin" };

export const hubGroups: HubGroup[] = [
  { label: "Início", icon: SquaresFourIcon, items: [{ title: "Início", url: "/app", icon: SquaresFourIcon, end: true }] },
  {
    label: "Planejar", icon: KanbanIcon,
    items: [
      { title: "Boards", url: "/app/board", icon: KanbanIcon },
      { title: "Backlogs", url: "/app/backlog", icon: TreeStructureIcon },
      { title: "Sprints", url: "/app/sprints", icon: TimerIcon },
      { title: "Roadmap", url: "/app/roadmap", icon: CubeIcon },
    ],
  },
  {
    label: "Executar", icon: ListChecksIcon,
    items: [
      { title: "Work items", url: "/app/tickets", icon: RadioButtonIcon },
      { title: "Meu trabalho", url: "/app/queue", icon: ListChecksIcon },
      { title: "Timesheet", url: "/app/timesheet", icon: ClockIcon },
    ],
  },
  {
    label: "Esteira de IA", icon: RobotIcon,
    items: [
      { title: "Runs de IA", url: "/app/ai", icon: RobotIcon, end: true },
      { title: "Máquinas", url: "/app/ai/machines", icon: DevicesIcon },
      { title: "Configurar IA", url: "/app/ai/settings", icon: SlidersHorizontalIcon },
    ],
  },
  {
    label: "Operar", icon: RocketLaunchIcon,
    items: [
      { title: "Suporte", url: "/app/support", icon: HeadsetIcon },
      { title: "Entregas", url: "/app/delivery", icon: RocketLaunchIcon },
      { title: "Relatórios", url: "/app/reports", icon: ChartBarIcon },
    ],
  },
  {
    label: "Organização", icon: UsersThreeIcon, gate: "member",
    items: [
      { title: "Projetos", url: "/app/projects", icon: FolderSimpleIcon, adminOnly: true },
      { title: "Clientes", url: "/app/customers", icon: UsersIcon, adminOnly: true },
      { title: "Sistemas", url: "/app/systems", icon: CubeIcon, adminOnly: true },
      { title: "Times", url: "/app/teams", icon: UsersThreeIcon, moderatorOnly: true },
      { title: "SLAs", url: "/app/slas", icon: ClockIcon, moderatorOnly: true },
      { title: "Grupos", url: "/app/groups", icon: FlowArrowIcon, moderatorOnly: true },
    ],
  },
  {
    label: "Configurações", icon: GearSixIcon, gate: "moderator",
    items: [
      { title: "Fluxos e status", url: "/app/settings/statuses", icon: FlowArrowIcon, moderatorOnly: true },
      { title: "Prioridades", url: "/app/settings/priorities", icon: RadioButtonIcon, moderatorOnly: true },
      { title: "Tipos de item", url: "/app/settings/types", icon: GearSixIcon, moderatorOnly: true },
      { title: "Labels", url: "/app/settings/labels", icon: TagIcon, moderatorOnly: true },
      { title: "Git, Jenkins e CI/CD", url: "/app/settings/integrations", icon: GitBranchIcon, adminOnly: true },
    ],
  },
  { label: "Acesso e permissões", icon: ShieldIcon, gate: "admin", items: [{ title: "Acesso e permissões", url: "/app/admin/permissions", icon: ShieldIcon, adminOnly: true }] },
];

const isActive = (item: NavigationItem, pathname: string) => pathname === item.url || (!item.end && pathname.startsWith(`${item.url}/`));

/** The group and hub a path belongs to (the most specific hub wins), for the top bar's breadcrumb. */
export function locateHub(pathname: string): { group: HubGroup; item: NavigationItem } | undefined {
  let found: { group: HubGroup; item: NavigationItem } | undefined;
  for (const group of hubGroups) {
    for (const item of group.items) {
      if (isActive(item, pathname) && (!found || item.url.length > found.item.url.length)) found = { group, item };
    }
  }
  return found;
}
const ROW = "relative flex h-10 w-full items-center text-left text-sm text-sidebar-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-sidebar-ring";
const BAR = "before:absolute before:inset-y-0 before:left-0 before:z-10 before:w-[3px]";
const ICON = "grid w-12 shrink-0 place-items-center";

/**
 * One hub row. At the top level (the footer) it keeps the 48px icon column that stays when the bar is collapsed;
 * nested under an open group it is indented past the group's guide line, smaller and quieter than its parent,
 * and the current page lights up its stretch of the guide line.
 */
function Hub({ item, collapsed, pathname, nested = false }: { item: NavigationItem; collapsed: boolean; pathname: string; nested?: boolean }) {
  const active = isActive(item, pathname);
  const indented = nested && !collapsed;
  const iconClass = cn("h-4 w-4 shrink-0", active ? "text-sidebar-primary" : nested && "text-sidebar-foreground/55");
  const link = (
    <NavLink key={item.url} to={item.url} end={item.end} title={collapsed ? item.title : undefined}
      className={cn(ROW,
        indented && "h-8 gap-2.5 pl-10 text-[13px]",
        nested && !active && "text-sidebar-foreground/70 hover:text-sidebar-foreground",
        active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
        active && (indented ? "before:absolute before:inset-y-1 before:left-[23px] before:z-10 before:w-[3px] before:rounded-full before:bg-sidebar-primary" : `${BAR} before:bg-sidebar-primary`))}>
      {indented
        ? <item.icon className={iconClass} weight={active ? "fill" : "regular"} aria-hidden="true" />
        : <span className={ICON}><item.icon className={iconClass} weight={active ? "fill" : "regular"} aria-hidden="true" /></span>}
      {!collapsed && <span className="truncate pr-1">{item.title}</span>}
    </NavLink>
  );
  return gated(item, link);
}

function gated(item: NavigationItem, node: ReactNode) {
  if (item.adminOnly) return <AdminOnly>{node}</AdminOnly>;
  if (item.moderatorOnly) return <ModeratorOrAbove>{node}</ModeratorOrAbove>;
  return node;
}

/**
 * The collapsed bar shows only the group icons. As in Azure DevOps, clicking one opens its hubs in a panel to the
 * right of the bar, with their names, instead of stacking more bare icons under it.
 */
function Flyout({ group, pathname, trigger }: { group: HubGroup; pathname: string; trigger: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start" sideOffset={6} className="w-56">
        <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {group.items.map((item) => {
          const active = isActive(item, pathname);
          return <Fragment key={item.url}>{gated(item,
            <DropdownMenuItem asChild>
              <NavLink to={item.url} end={item.end} className={cn("flex cursor-pointer items-center gap-2.5", active && "font-medium text-primary")}>
                <item.icon className="h-4 w-4 shrink-0" weight={active ? "fill" : "regular"} aria-hidden="true" />
                {item.title}
              </NavLink>
            </DropdownMenuItem>)}</Fragment>;
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Group({ group, collapsed, pathname }: { group: HubGroup; collapsed: boolean; pathname: string }) {
  const active = group.items.some((item) => isActive(item, pathname));
  const single = group.items.length === 1;
  // Open while one of its hubs is the current page, unless the user opened or closed it by hand.
  const [chosen, setChosen] = useState<boolean>();
  const open = !single && !collapsed && (chosen ?? active);
  // An open group, or the one holding the current page, reads as selected: accent icon and bar, strong label.
  const marked = active || open;
  const inside = <>
    <span className={ICON}><group.icon className={cn("h-5 w-5", marked ? "text-sidebar-primary" : "text-sidebar-foreground/70")} weight={marked ? "fill" : "regular"} aria-hidden="true" /></span>
    {!collapsed && <span className="min-w-0 flex-1 truncate pr-1">{group.label}</span>}
    {!collapsed && !single && <CaretDownIcon className={cn("mr-3 h-3.5 w-3.5 shrink-0 text-sidebar-foreground/60 transition-transform", open && "rotate-180")} aria-hidden="true" />}
  </>;
  const content = (
    <div className={cn("relative", open && "bg-sidebar-accent/50 pb-1", marked && `${BAR} before:bg-sidebar-primary`)}>
      {single
        ? <NavLink to={group.items[0].url} end={group.items[0].end} title={collapsed ? group.label : undefined} className={cn(ROW, active && "bg-sidebar-accent font-semibold text-sidebar-accent-foreground")}>{inside}</NavLink>
        : collapsed
          ? <Flyout group={group} pathname={pathname} trigger={<button type="button" title={group.label} className={cn(ROW, marked && "font-semibold text-sidebar-accent-foreground")}>{inside}</button>} />
          : <button type="button" onClick={() => setChosen(!open)} aria-expanded={open} className={cn(ROW, marked && "font-semibold text-sidebar-accent-foreground")}>{inside}</button>}
      {open && (
        <div className="relative">
          {/* Guide line from the parent's icon down through its hubs. */}
          {!collapsed && <span className="pointer-events-none absolute bottom-1 left-6 top-0 w-px bg-sidebar-foreground/20" aria-hidden="true" />}
          {group.items.map((item) => <Hub key={item.url} item={item} collapsed={collapsed} pathname={pathname} nested />)}
        </div>
      )}
    </div>
  );
  if (group.gate === "admin") return <AdminOnly>{content}</AdminOnly>;
  if (group.gate === "moderator") return <ModeratorOrAbove>{content}</ModeratorOrAbove>;
  if (group.gate === "member") return <ProtectedComponent minHierarchyLevel={2}>{content}</ProtectedComponent>;
  return content;
}

const Separator = () => <div className="mx-2.5 h-px shrink-0 bg-sidebar-border" />;

export function AppSidebar() {
  const { state, toggleSidebar } = useSidebar();
  const collapsed = state === "collapsed";
  const { pathname } = useLocation();
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.listProjects, staleTime: 60_000 });
  const [currentProjectId, setCurrentProject] = useCurrentProject();
  const currentProject = projects.find((project) => project.id === currentProjectId);
  const Collapse = collapsed ? CaretDoubleRightIcon : CaretDoubleLeftIcon;

  return (
    <Sidebar collapsible="icon" className="top-12 h-[calc(100svh-3rem)] border-r border-sidebar-border">
      {/* Starts under the page's top bar (h-12), which holds the logo. */}
      <SidebarHeader className="gap-0 p-0">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={ROW} title={collapsed ? currentProject?.name ?? "Todos os projetos" : "Trocar de projeto"}>
              <span className={ICON}>
                <span className="grid h-6 w-6 place-items-center rounded bg-sidebar-primary text-[10px] font-bold text-sidebar-primary-foreground">
                  {(currentProject?.projectKey ?? "SF").slice(0, 2).toUpperCase()}
                </span>
              </span>
              {!collapsed && <>
                <span className="min-w-0 flex-1 truncate font-bold">{currentProject?.name ?? "Todos os projetos"}</span>
                <CaretDownIcon className="mx-3 h-3.5 w-3.5 shrink-0 text-sidebar-foreground/60" />
              </>}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-[70vh] w-64 overflow-y-auto">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Filtra board, itens, backlog e sprints</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => setCurrentProject("all")} className="gap-2">
              <CheckIcon className={`h-3.5 w-3.5 ${!currentProject ? "opacity-100" : "opacity-0"}`} />Todos os projetos
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {projects.filter((p) => p.status !== "archived").map((p) => (
              <DropdownMenuItem key={p.id} onClick={() => setCurrentProject(p.id)} className="gap-2">
                <CheckIcon className={`h-3.5 w-3.5 shrink-0 ${currentProject?.id === p.id ? "opacity-100" : "opacity-0"}`} />
                <span className="w-20 shrink-0 truncate font-mono text-[11px] text-muted-foreground">{p.projectKey}</span>
                <span className="truncate">{p.name}</span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild><Link to="/app/projects">Gerenciar projetos</Link></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Separator />
      </SidebarHeader>

      <SidebarContent className="gap-0 py-1">
        {hubGroups.map((group) => <Group key={group.label} group={group} collapsed={collapsed} pathname={pathname} />)}
      </SidebarContent>

      <SidebarFooter className="gap-0 p-0">
        <Separator />
        <Hub item={{ title: "Documentação", url: "/app/docs", icon: BookOpenIcon }} collapsed={collapsed} pathname={pathname} />
        <Hub item={{ title: "Base de conhecimento", url: "/app/knowledge-base", icon: BooksIcon }} collapsed={collapsed} pathname={pathname} />
        <div className={`flex items-center py-1 ${collapsed ? "flex-col gap-1" : "pl-2 pr-1"}`}>
          <div className="min-w-0 flex-1"><ThemeToggle collapsed={collapsed} /></div>
          <button type="button" onClick={toggleSidebar} aria-label={collapsed ? "Expandir o menu" : "Recolher o menu"} title={collapsed ? "Expandir o menu" : "Recolher o menu"}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
            <Collapse className="h-4 w-4" />
          </button>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
