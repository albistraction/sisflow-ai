import { useQuery } from "@tanstack/react-query";
import { api, Priority, TicketStatus } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CircleNotchIcon, ListChecksIcon } from "@phosphor-icons/react";
import { useNavigate } from "react-router-dom";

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

export default function Queue() {
  const navigate = useNavigate();
  const { data, isLoading, error } = useQuery({ queryKey: ["my-queue"], queryFn: api.getMyQueue });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <p className="text-sm text-muted-foreground mb-1">Tickets atribuídos a você</p>
        <h1 className="text-4xl font-bold font-serif-display">Minha Fila</h1>
      </div>

      <Card className="border-border/60 bg-card/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wider">Título</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Status</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Prioridade</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Tipo</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Cliente</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Criado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground py-12">
                  <CircleNotchIcon className="h-5 w-5 animate-spin inline mr-2" /> Carregando...
                </TableCell>
              </TableRow>
            )}
            {error && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-destructive py-8">
                  {(error as Error).message}
                </TableCell>
              </TableRow>
            )}
            {data?.map((t) => (
              <TableRow
                key={t.id}
                className="border-border/40 hover:bg-secondary/30 cursor-pointer"
                onClick={() => navigate(`/app/tickets/${t.id}`)}
              >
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
                  {t.createdAt ? new Date(t.createdAt).toLocaleDateString() : "—"}
                </TableCell>
              </TableRow>
            ))}
            {data && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-16">
                  <div className="flex flex-col items-center gap-3 text-muted-foreground">
                    <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center">
                      <ListChecksIcon className="h-5 w-5" />
                    </div>
                    <p className="text-sm">Nenhum ticket na sua fila.</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
