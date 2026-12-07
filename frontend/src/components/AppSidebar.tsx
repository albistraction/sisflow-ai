import { useState } from "react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3, BookOpen, Bot, Check, MonitorSmartphone, SlidersHorizontal, Boxes, ChevronDown, ChevronsLeft, ChevronsRight, CircleDot, Clock3, Columns3,
  FolderGit2, GitBranch, Headphones, LayoutDashboard, LibraryBig, ListTodo, ListTree,
  Rocket, Settings2, Shield, Tags, Timer, Users, UsersRound, Workflow,
} from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { api } from "@/lib/api";
import { useCurrentProject } from "@/lib/currentProject";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, useSidebar } from "@/components/ui/sidebar";
import { AdminOnly, ModeratorOrAbove, ProtectedComponent } from "@/components/ProtectedComponent";

type NavigationItem = {
  title: string;
  url: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  adminOnly?: boolean;
  moderatorOnly?: boolean;
};
/** A hub group as in the Azure DevOps navigation: a coloured icon, and its hubs listed under it while it is open. */
type HubGroup = { label: string; icon: typeof LayoutDashboard; color: string; items: NavigationItem[]; gate?: "member" | "moderator" | "admin" };

const hubGroups: HubGroup[] = [
  { label: "Início", icon: LayoutDashboard, color: "#0078d4", items: [{ title: "Início", url: "/app", icon: LayoutDashboard, end: true }] },
  {
    label: "Planejar", icon: Columns3, color: "#009f7f",
    items: [
      { title: "Boards", url: "/app/board", icon: Columns3 },
      { title: "Backlogs", url: "/app/backlog", icon: ListTree },
      { title: "Sprints", url: "/app/sprints", icon: Timer },
      { title: "Roadmap", url: "/app/roadmap", icon: Boxes },
    ],
  },
  {
    label: "Executar", icon: ListTodo, color: "#d83b01",
    items: [
      { title: "Work items", url: "/app/tickets", icon: CircleDot },
      { title: "Meu trabalho", url: "/app/queue", icon: ListTodo },
      { title: "Timesheet", url: "/app/timesheet", icon: Clock3 },
    ],
  },
  {
    label: "Esteira de IA", icon: Bot, color: "#8764b8",
    items: [
      { title: "Runs de IA", url: "/app/ai", icon: Bot, end: true },
      { title: "Máquinas", url: "/app/ai/machines", icon: MonitorSmartphone },
      { title: "Configurar IA", url: "/app/ai/settings", icon: SlidersHorizontal },
    ],
  },
  {
    label: "Operar", icon: Rocket, color: "#0078d4",
    items: [
      { title: "Suporte", url: "/app/support", icon: Headphones },
      { title: "Entregas", url: "/app/delivery", icon: Rocket },
      { title: "Relatórios", url: "/app/reports", icon: BarChart3 },
    ],
  },
  {
    label: "Organização", icon: UsersRound, color: "#c239b3", gate: "member",
    items: [
      { title: "Projetos", url: "/app/projects", icon: FolderGit2, adminOnly: true },
      { title: "Clientes", url: "/app/customers", icon: Users, adminOnly: true },
      { title: "Sistemas", url: "/app/systems", icon: Boxes, adminOnly: true },
      { title: "Times", url: "/app/teams", icon: UsersRound, moderatorOnly: true },
      { title: "SLAs", url: "/app/slas", icon: Clock3, moderatorOnly: true },
      { title: "Grupos", url: "/app/groups", icon: Workflow, moderatorOnly: true },
    ],
  },
  {
    label: "Configurações", icon: Settings2, color: "#69797e", gate: "moderator",
    items: [
      { title: "Fluxos e status", url: "/app/settings/statuses", icon: Workflow, moderatorOnly: true },
      { title: "Prioridades", url: "/app/settings/priorities", icon: CircleDot, moderatorOnly: true },
      { title: "Tipos de item", url: "/app/settings/types", icon: Settings2, moderatorOnly: true },
      { title: "Labels", url: "/app/settings/labels", icon: Tags, moderatorOnly: true },
      { title: "Git, Jenkins e CI/CD", url: "/app/settings/integrations", icon: GitBranch, adminOnly: true },
    ],
  },
  { label: "Acesso e permissões", icon: Shield, color: "#69797e", gate: "admin", items: [{ title: "Acesso e permissões", url: "/app/admin/permissions", icon: Shield, adminOnly: true }] },
];

const isActive = (item: NavigationItem, pathname: string) => pathname === item.url || (!item.end && pathname.startsWith(`${item.url}/`));
const ROW = "relative flex h-10 w-full items-center text-left text-sm text-sidebar-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-sidebar-ring";
const BAR = "before:absolute before:inset-y-0 before:left-0 before:z-10 before:w-[3px]";
const ICON = "grid w-12 shrink-0 place-items-center";

/** One hub row: the 48px icon column that stays when the bar is collapsed, then the name. */
function Hub({ item, collapsed, pathname }: { item: NavigationItem; collapsed: boolean; pathname: string }) {
  const active = isActive(item, pathname);
  const link = (
    <NavLink key={item.url} to={item.url} end={item.end} title={collapsed ? item.title : undefined}
      className={`${ROW} ${active ? `bg-sidebar-accent ${BAR} before:bg-sidebar-primary` : ""}`}>
      <span className={ICON}><item.icon className="h-4 w-4" aria-hidden="true" /></span>
      {!collapsed && <span className="truncate pr-1">{item.title}</span>}
    </NavLink>
  );
  if (item.adminOnly) return <AdminOnly>{link}</AdminOnly>;
  if (item.moderatorOnly) return <ModeratorOrAbove>{link}</ModeratorOrAbove>;
  return link;
}

function Group({ group, collapsed, pathname }: { group: HubGroup; collapsed: boolean; pathname: string }) {
  const active = group.items.some((item) => isActive(item, pathname));
  const single = group.items.length === 1;
  // Open while one of its hubs is the current page, unless the user opened or closed it by hand.
  const [chosen, setChosen] = useState<boolean>();
  const open = !single && (chosen ?? active);
  const inside = <>
    <span className={ICON}><group.icon className="h-5 w-5" style={{ color: group.color }} aria-hidden="true" /></span>
    {!collapsed && <span className="truncate pr-1">{group.label}</span>}
  </>;
  const content = (
    <div className={`relative ${open ? "bg-sidebar-accent/50" : ""} ${active ? `${BAR} ${single ? "before:bg-sidebar-primary" : "before:bg-sidebar-foreground/25"}` : ""}`}>
      {single
        ? <NavLink to={group.items[0].url} end={group.items[0].end} title={collapsed ? group.label : undefined} className={`${ROW} ${active ? "bg-sidebar-accent font-semibold" : ""}`}>{inside}</NavLink>
        : <button type="button" onClick={() => setChosen(!open)} aria-expanded={open} title={collapsed ? group.label : undefined} className={`${ROW} ${active ? "font-semibold" : ""}`}>{inside}</button>}
      {open && group.items.map((item) => <Hub key={item.url} item={item} collapsed={collapsed} pathname={pathname} />)}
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
  const Collapse = collapsed ? ChevronsRight : ChevronsLeft;

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="gap-0 p-0">
        <Link to="/app" className={`flex h-12 items-center overflow-hidden ${collapsed ? "justify-center" : "px-3.5"}`}>
          <Logo markOnly={collapsed} height={collapsed ? 22 : 26} className="text-sidebar-accent-foreground" />
        </Link>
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
                <ChevronDown className="mx-3 h-3.5 w-3.5 shrink-0 text-sidebar-foreground/60" />
              </>}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-[70vh] w-64 overflow-y-auto">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Filtra board, itens, backlog e sprints</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => setCurrentProject("all")} className="gap-2">
              <Check className={`h-3.5 w-3.5 ${!currentProject ? "opacity-100" : "opacity-0"}`} />Todos os projetos
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {projects.filter((p) => p.status !== "archived").map((p) => (
              <DropdownMenuItem key={p.id} onClick={() => setCurrentProject(p.id)} className="gap-2">
                <Check className={`h-3.5 w-3.5 shrink-0 ${currentProject?.id === p.id ? "opacity-100" : "opacity-0"}`} />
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
        <Hub item={{ title: "Documentação", url: "/app/docs", icon: BookOpen }} collapsed={collapsed} pathname={pathname} />
        <Hub item={{ title: "Base de conhecimento", url: "/app/knowledge-base", icon: LibraryBig }} collapsed={collapsed} pathname={pathname} />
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
