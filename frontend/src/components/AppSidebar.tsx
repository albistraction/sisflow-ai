import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3, BookOpen, Bot, Check, MonitorSmartphone, SlidersHorizontal, Boxes, ChevronDown, CircleDot, Clock3, Columns3,
  FolderGit2, GitBranch, Headphones, LayoutDashboard, ListTodo, ListTree,
  Rocket, Settings2, Shield, Tags, Timer, Users, UsersRound, Workflow,
} from "lucide-react";
import { Link, NavLink } from "react-router-dom";
import { api } from "@/lib/api";
import { useCurrentProject } from "@/lib/currentProject";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";
import { AdminOnly, ModeratorOrAbove, ProtectedComponent } from "@/components/ProtectedComponent";

type NavigationItem = {
  title: string;
  url: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  adminOnly?: boolean;
  moderatorOnly?: boolean;
};

const navigationGroups: Array<{ label: string; items: NavigationItem[] }> = [
  {
    label: "Visão geral",
    items: [{ title: "Início", url: "/app", icon: LayoutDashboard, end: true }],
  },
  {
    label: "Planejar",
    items: [
      { title: "Boards", url: "/app/board", icon: Columns3 },
      { title: "Backlogs", url: "/app/backlog", icon: ListTree },
      { title: "Sprints", url: "/app/sprints", icon: Timer },
      { title: "Roadmap", url: "/app/roadmap", icon: Boxes },
    ],
  },
  {
    label: "Executar",
    items: [
      { title: "Work items", url: "/app/tickets", icon: CircleDot },
      { title: "Meu trabalho", url: "/app/queue", icon: ListTodo },
      { title: "Timesheet", url: "/app/timesheet", icon: Clock3 },
    ],
  },
  {
    label: "Esteira de IA",
    items: [
      { title: "Runs de IA", url: "/app/ai", icon: Bot, end: true },
      { title: "Máquinas", url: "/app/ai/machines", icon: MonitorSmartphone },
      { title: "Configurar IA", url: "/app/ai/settings", icon: SlidersHorizontal },
    ],
  },
  {
    label: "Operar",
    items: [
      { title: "Suporte", url: "/app/support", icon: Headphones },
      { title: "Entregas", url: "/app/delivery", icon: Rocket },
      { title: "Relatórios", url: "/app/reports", icon: BarChart3 },
    ],
  },
];

const managementItems: NavigationItem[] = [
  { title: "Projetos", url: "/app/projects", icon: FolderGit2, adminOnly: true },
  { title: "Clientes", url: "/app/customers", icon: Users, adminOnly: true },
  { title: "Sistemas", url: "/app/systems", icon: Boxes, adminOnly: true },
  { title: "Times", url: "/app/teams", icon: UsersRound, moderatorOnly: true },
  { title: "SLAs", url: "/app/slas", icon: Clock3, moderatorOnly: true },
  { title: "Grupos", url: "/app/groups", icon: Workflow, moderatorOnly: true },
];

const configurationItems: NavigationItem[] = [
  { title: "Fluxos e status", url: "/app/settings/statuses", icon: Workflow, moderatorOnly: true },
  { title: "Prioridades", url: "/app/settings/priorities", icon: CircleDot, moderatorOnly: true },
  { title: "Tipos de item", url: "/app/settings/types", icon: Settings2, moderatorOnly: true },
  { title: "Labels", url: "/app/settings/labels", icon: Tags, moderatorOnly: true },
  { title: "Git, Jenkins e CI/CD", url: "/app/settings/integrations", icon: GitBranch, adminOnly: true },
];

function NavItems({ items, collapsed }: { items: NavigationItem[]; collapsed: boolean }) {
  return (
    <SidebarMenu className={collapsed ? "gap-0.5" : "gap-0.5 px-2"}>
      {items.map((item) => {
        const content = (
          <SidebarMenuItem key={item.title}>
            <SidebarMenuButton asChild tooltip={item.title} className="h-9">
              <NavLink
                to={item.url}
                end={item.end}
                className={({ isActive }) => [
                  "flex items-center gap-2.5 rounded-md text-[13px] transition-colors",
                  collapsed ? "justify-center" : "px-2.5",
                  isActive
                    ? "bg-sidebar-primary/15 font-semibold text-sidebar-primary before:absolute before:left-0 before:h-5 before:w-0.5 before:rounded-r before:bg-sidebar-primary"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                ].join(" ")}
              >
                <item.icon className="h-[17px] w-[17px] shrink-0" aria-hidden="true" />
                {!collapsed && <span>{item.title}</span>}
              </NavLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );

        if (item.adminOnly) return <AdminOnly key={item.title}>{content}</AdminOnly>;
        if (item.moderatorOnly) return <ModeratorOrAbove key={item.title}>{content}</ModeratorOrAbove>;
        return content;
      })}
    </SidebarMenu>
  );
}

function ExpandableGroup({ label, icon: Icon, items, collapsed, initiallyOpen = false }: {
  label: string;
  icon: typeof Settings2;
  items: NavigationItem[];
  collapsed: boolean;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);

  return (
    <SidebarGroup className="py-1">
      {collapsed ? (
        <SidebarMenuButton tooltip={label} onClick={() => setOpen((value) => !value)} className="mx-auto h-9 justify-center">
          <Icon className="h-[17px] w-[17px]" />
        </SidebarMenuButton>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="mx-2 flex h-8 w-[calc(100%-1rem)] items-center gap-2 rounded-md px-2 text-xs font-semibold text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-white"
          aria-expanded={open}
        >
          <Icon className="h-4 w-4" />
          <span>{label}</span>
          <ChevronDown className={`ml-auto h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      )}
      {(open || collapsed) && <SidebarGroupContent><NavItems items={items} collapsed={collapsed} /></SidebarGroupContent>}
    </SidebarGroup>
  );
}

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.listProjects, staleTime: 60_000 });
  const [currentProjectId, setCurrentProject] = useCurrentProject();
  const currentProject = projects.find((project) => project.id === currentProjectId);

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="border-b border-sidebar-border p-0">
        <Link to="/app" className={`flex h-14 items-center gap-2.5 overflow-hidden ${collapsed ? "justify-center" : "px-4"}`}>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-[#0078d4] shadow-sm">
            <Workflow className="h-[18px] w-[18px] text-white" />
          </span>
          {!collapsed && <span className="text-[15px] font-bold tracking-tight text-white">SisFlow</span>}
        </Link>
        {!collapsed && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="m-2 mt-0 flex w-[calc(100%-1rem)] items-center gap-2 rounded-md border border-sidebar-border bg-sidebar-accent/60 px-2.5 py-2 text-left hover:bg-sidebar-accent">
                <span className="grid h-7 w-7 place-items-center rounded bg-primary/20 text-xs font-bold text-sidebar-primary">
                  {(currentProject?.projectKey ?? "SF").slice(0, 2).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] text-sidebar-foreground/60">Projeto atual</span>
                  <span className="block truncate text-xs font-semibold text-white">{currentProject?.name ?? "Todos os projetos"}</span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-sidebar-foreground/60" />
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
        )}
      </SidebarHeader>

      <SidebarContent className="py-2">
        {navigationGroups.map((group) => (
          <SidebarGroup key={group.label} className="py-1">
            {!collapsed && <SidebarGroupLabel className="h-7 px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-sidebar-foreground/45">{group.label}</SidebarGroupLabel>}
            <SidebarGroupContent><NavItems items={group.items} collapsed={collapsed} /></SidebarGroupContent>
          </SidebarGroup>
        ))}

        <ProtectedComponent minHierarchyLevel={2}>
          <ExpandableGroup label="Organização" icon={UsersRound} items={managementItems} collapsed={collapsed} />
        </ProtectedComponent>
        <ModeratorOrAbove>
          <ExpandableGroup label="Configurações" icon={Settings2} items={configurationItems} collapsed={collapsed} />
        </ModeratorOrAbove>
        <AdminOnly>
          <SidebarGroup className="py-1"><SidebarGroupContent><NavItems items={[{ title: "Acesso e permissões", url: "/app/admin/permissions", icon: Shield, adminOnly: true }]} collapsed={collapsed} /></SidebarGroupContent></SidebarGroup>
        </AdminOnly>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-2">
        <NavItems items={[{ title: "Documentação", url: "/app/docs", icon: BookOpen }, { title: "Base de conhecimento", url: "/app/knowledge-base", icon: BookOpen }]} collapsed={collapsed} />
      </SidebarFooter>
    </Sidebar>
  );
}
