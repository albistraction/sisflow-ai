import { inProject, useCurrentProject } from "@/lib/currentProject";
import { useQuery } from "@tanstack/react-query";
import { api, Priority, TicketStatus } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CircleNotchIcon, PencilSimpleIcon, PlusIcon, TicketIcon } from "@phosphor-icons/react";
import { useNavigate } from "react-router-dom";
import { OnboardingTutorial, TutorialReopenButton } from "@/components/OnboardingTutorial";

const priorityClass: Record<Priority, string> = {
  low: "bg-muted text-muted-foreground border-border",
  medium: "bg-info/10 text-info border-info/30",
  high: "bg-warning/10 text-warning border-warning/30",
  critical: "bg-destructive/10 text-destructive border-destructive/30",
};

const statusClass: Record<TicketStatus, string> = {
  open: "bg-info/10 text-info border-info/30",
  in_progress: "bg-warning/10 text-warning border-warning/30",
  waiting_customer: "bg-muted text-muted-foreground border-border",
  closed: "bg-success/10 text-success border-success/30",
};

const statusLabel: Record<TicketStatus, string> = {
  open: "Aberto",
  in_progress: "Em andamento",
  waiting_customer: "Aguardando",
  closed: "Fechado",
};

export default function Tickets() {
  const navigate = useNavigate();

  const [currentProject] = useCurrentProject();
  const { data: allTickets, isLoading, error } = useQuery({ queryKey: ["tickets"], queryFn: api.listTickets });
  const data = allTickets?.filter((t) => inProject(currentProject, t.project?.id));
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: api.getMe });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">Gestão de chamados</p>
          <h1 className="text-4xl font-bold font-serif-display">Tickets</h1>
        </div>
        <div className="flex items-center gap-2">
          <TutorialReopenButton />
          <Button onClick={() => navigate("/app/tickets/new")} className="gap-2">
            <PlusIcon className="h-4 w-4" /> Novo Ticket
          </Button>
        </div>
      </div>

      <OnboardingTutorial role={me?.role} />

      <Card className="border-border/60 bg-card/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wider w-[80px]">#</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Título</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Status</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Prioridade</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Tipo</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Cliente</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Criado</TableHead>
              <TableHead className="text-xs uppercase tracking-wider w-[60px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-12">
                <CircleNotchIcon className="h-5 w-5 animate-spin inline mr-2" /> Carregando...
              </TableCell></TableRow>
            )}
            {error && (
              <TableRow><TableCell colSpan={8} className="text-center text-destructive py-8">{(error as Error).message}</TableCell></TableRow>
            )}
            {data?.map((t) => (
              <TableRow
                key={t.id}
                className="border-border/40 hover:bg-secondary/30 cursor-pointer"
                onClick={() => navigate(`/app/tickets/${t.id}`)}
              >
                <TableCell className="font-mono text-xs text-muted-foreground">#{t.code ?? "—"}</TableCell>
                <TableCell className="font-medium">{t.title}</TableCell>
                <TableCell>
                  <Badge variant="outline" style={{ backgroundColor: `${t.status.color}20`, color: t.status.color, borderColor: `${t.status.color}50` }}>{t.status.name}</Badge>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={priorityClass[t.priority]}>{t.priority}</Badge>
                </TableCell>
                <TableCell className="capitalize text-muted-foreground">{t.type}</TableCell>
                <TableCell>{t.customer?.name ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {t.createdAt ? new Date(t.createdAt).toLocaleDateString("pt-BR") : "—"}
                </TableCell>
                <TableCell>
                  {/* Pencil navigates to detail page in edit mode */}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/app/tickets/${t.id}?edit=true`);
                    }}
                  >
                    <PencilSimpleIcon className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {data && data.length === 0 && (
              <TableRow><TableCell colSpan={8} className="py-16">
                <div className="flex flex-col items-center gap-3 text-muted-foreground">
                  <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center">
                    <TicketIcon className="h-5 w-5" />
                  </div>
                  <p className="text-sm">Nenhum ticket ainda.</p>
                  <Button size="sm" variant="outline" onClick={() => navigate("/app/tickets/new")} className="gap-2">
                    <PlusIcon className="h-3 w-3" /> Criar o primeiro
                  </Button>
                </div>
              </TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
