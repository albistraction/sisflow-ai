import { useEffect } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PlusIcon, QuestionIcon, SignOutIcon } from "@phosphor-icons/react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { AppSidebar } from "@/components/AppSidebar";
import { Logo } from "@/components/Logo";
import { useCurrentProject } from "@/lib/currentProject";
import { NotificationBell } from "@/components/NotificationBell";
import { GlobalSearch } from "@/components/GlobalSearch";
import { ProtectedComponent } from "@/components/ProtectedComponent";
import { api } from "@/lib/api";
import { useRole } from "@/hooks/useRole";

const pages: Record<string, { title: string; area: string }> = {
  "/app": { title: "Início", area: "Visão geral" },
  "/app/board": { title: "Boards", area: "Planejar" },
  "/app/backlog": { title: "Backlogs", area: "Planejar" },
  "/app/sprints": { title: "Sprints", area: "Planejar" },
  "/app/roadmap": { title: "Roadmap", area: "Planejar" },
  "/app/reports": { title: "Relatórios", area: "Analisar" },
  "/app/timesheet": { title: "Timesheet", area: "Executar" },
  "/app/inbox": { title: "Caixa de entrada", area: "Pessoal" },
  "/app/tickets": { title: "Work items", area: "Executar" },
  "/app/tickets/new": { title: "Novo work item", area: "Executar" },
  "/app/customers": { title: "Clientes", area: "Organização" },
  "/app/projects": { title: "Projetos", area: "Organização" },
  "/app/teams": { title: "Times", area: "Organização" },
  "/app/support": { title: "Suporte", area: "Operar" },
  "/app/delivery": { title: "Entregas", area: "Operar" },
  "/app/queue": { title: "Meu trabalho", area: "Executar" },
  "/app/profile": { title: "Perfil", area: "Pessoal" },
  "/app/docs": { title: "Documentação", area: "Ajuda" },
};

export default function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const page = pages[location.pathname] ?? (location.pathname.startsWith("/app/tickets/")
    ? { title: "Work item", area: "Executar" }
    : { title: "SisFlow", area: "Workspace" });
  const { data: me, error: meError } = useQuery({ queryKey: ["me"], queryFn: api.getMe, retry: false });
  const { error: rolesError } = useRole();
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.listProjects, staleTime: 60_000 });
  const [currentProjectId] = useCurrentProject();
  const projectName = projects.find((project) => project.id === currentProjectId)?.name ?? "Todos os projetos";
  useEffect(() => {
    if (meError?.message === "UNAUTHORIZED" || rolesError === "UNAUTHORIZED") navigate("/", { replace: true });
  }, [meError, rolesError, navigate]);

  useEffect(() => { document.title = `${page.title} · SisFlow`; }, [page.title]);

  const handleLogout = async () => {
    await api.logout().catch(() => undefined);
    navigate("/", { replace: true });
  };

  return (
    <ProtectedComponent>
      <SidebarProvider>
        {/* As in Azure DevOps: one top bar across the whole page (logo, then where you are), the sidebar under it. */}
        <div className="flex min-h-screen w-full flex-col bg-background">
          <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center border-b bg-card px-3 md:px-4">
            <SidebarTrigger className="mr-1 h-9 w-9 md:hidden" aria-label="Abrir navegação" />
            <Link to="/app" className="shrink-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Logo height={22} wordScale={0.82} className="text-foreground" />
            </Link>
            <nav className="ml-4 hidden min-w-0 items-center gap-2 text-sm text-muted-foreground sm:flex" aria-label="Breadcrumb">
              <span aria-hidden="true">/</span>
              <span className="truncate">{projectName}</span>
              <span aria-hidden="true">/</span>
              <span className="truncate">{page.area}</span>
              <span aria-hidden="true">/</span>
              <span className="truncate text-foreground">{page.title}</span>
            </nav>

            <div className="ml-auto flex items-center gap-1.5">
              <GlobalSearch />
              <Button size="sm" asChild className="hidden h-9 gap-1.5 px-3 lg:flex">
                <Link to="/app/tickets/new"><PlusIcon className="h-4 w-4" />Novo item</Link>
              </Button>
              <Button variant="ghost" size="icon" asChild className="hidden h-9 w-9 sm:inline-flex">
                <Link to="/app/docs" aria-label="Ajuda e documentação"><QuestionIcon className="h-[18px] w-[18px]" /></Link>
              </Button>
              <NotificationBell />
              <Button variant="ghost" size="sm" asChild className="h-9 gap-2 px-1.5 sm:px-2">
                <Link to="/app/profile">
                  <Avatar className="h-7 w-7"><AvatarImage src={me?.avatarUrl} /><AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">{me?.name?.[0]?.toUpperCase() ?? "S"}</AvatarFallback></Avatar>
                  <span className="hidden max-w-28 truncate text-xs font-medium xl:block">{me?.name ?? "Minha conta"}</span>
                </Link>
              </Button>
              <Button variant="ghost" size="icon" onClick={handleLogout} className="hidden h-9 w-9 text-muted-foreground hover:text-destructive sm:inline-flex" aria-label="Sair">
                <SignOutIcon className="h-4 w-4" />
              </Button>
            </div>
            </header>
            <div className="flex min-h-0 flex-1">
              <AppSidebar />
              <main key={location.pathname} className="min-w-0 flex-1 overflow-hidden p-3 md:p-5 lg:p-6">
                <Outlet />
              </main>
            </div>
          </div>
      </SidebarProvider>
    </ProtectedComponent>
  );
}
