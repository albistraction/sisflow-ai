import { useEffect } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronRight, HelpCircle, LogOut, Plus } from "lucide-react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { AppSidebar } from "@/components/AppSidebar";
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
  const { data: notificationCount } = useQuery({
    queryKey: ["notification-count"],
    queryFn: api.unreadNotificationCount,
    refetchInterval: 30_000,
  });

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
        <div className="flex min-h-screen w-full bg-background">
          <AppSidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="sticky top-0 z-30 flex h-14 items-center border-b bg-card/95 px-3 backdrop-blur md:px-5">
              <SidebarTrigger className="mr-1 h-9 w-9" aria-label="Abrir ou recolher navegação" />
              <nav className="hidden min-w-0 items-center gap-1.5 text-sm sm:flex" aria-label="Breadcrumb">
                <Link to="/app" className="font-medium text-muted-foreground hover:text-foreground">SisFlow</Link>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60" />
                <span className="text-muted-foreground">{page.area}</span>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60" />
                <span className="truncate font-semibold text-foreground">{page.title}</span>
              </nav>
              <span className="truncate text-sm font-semibold sm:hidden">{page.title}</span>

              <div className="ml-auto flex items-center gap-1.5">
                <GlobalSearch />
                <Button size="sm" asChild className="hidden h-9 gap-1.5 px-3 lg:flex">
                  <Link to="/app/tickets/new"><Plus className="h-4 w-4" />Novo item</Link>
                </Button>
                <Button variant="ghost" size="icon" asChild className="hidden h-9 w-9 sm:inline-flex">
                  <Link to="/app/docs" aria-label="Ajuda e documentação"><HelpCircle className="h-[18px] w-[18px]" /></Link>
                </Button>
                <Button variant="ghost" size="icon" asChild className="relative h-9 w-9">
                  <Link to="/app/inbox" aria-label="Notificações">
                    <Bell className="h-[18px] w-[18px]" />
                    {(notificationCount?.count ?? 0) > 0 && <span className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-destructive px-1 text-center text-[9px] font-bold leading-4 text-white">{Math.min(notificationCount?.count ?? 0, 99)}</span>}
                  </Link>
                </Button>
                <Button variant="ghost" size="sm" asChild className="h-9 gap-2 px-1.5 sm:px-2">
                  <Link to="/app/profile">
                    <Avatar className="h-7 w-7"><AvatarImage src={me?.avatarUrl} /><AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">{me?.name?.[0]?.toUpperCase() ?? "S"}</AvatarFallback></Avatar>
                    <span className="hidden max-w-28 truncate text-xs font-medium xl:block">{me?.name ?? "Minha conta"}</span>
                  </Link>
                </Button>
                <Button variant="ghost" size="icon" onClick={handleLogout} className="hidden h-9 w-9 text-muted-foreground hover:text-destructive sm:inline-flex" aria-label="Sair">
                  <LogOut className="h-4 w-4" />
                </Button>
              </div>
            </header>
            <main key={location.pathname} className="min-w-0 flex-1 overflow-hidden p-3 md:p-5 lg:p-6">
              <Outlet />
            </main>
          </div>
        </div>
      </SidebarProvider>
    </ProtectedComponent>
  );
}
