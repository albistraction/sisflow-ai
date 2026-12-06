import { useQuery } from "@tanstack/react-query";
import { api, TicketStatus } from "@/lib/api";
import { useMemo } from "react";

export function useTicketStatuses() {
  const { data: statuses, isLoading } = useQuery({
    queryKey: ["ticket-statuses"],
    queryFn: api.listTicketStatuses,
  });

  const statusMap = useMemo(() => {
    if (!statuses) return {};
    const map: Record<string, { name: string; color: string; isClosed: boolean }> = {};
    statuses.forEach((s) => {
      // Normalizar o nome para o formato usado no enum (lowercase com underscore)
      const key = s.name.toLowerCase().replace(/\s+/g, "_");
      map[key] = {
        name: s.name,
        color: s.color,
        isClosed: s.isClosed,
      };
    });
    return map;
  }, [statuses]);

  const getStatusLabel = (status: TicketStatus | string) => {
    return statusMap[status]?.name ?? status;
  };

  const getStatusColor = (status: TicketStatus | string) => {
    return statusMap[status]?.color ?? "#6B7280";
  };

  const getStatusClass = (status: TicketStatus | string) => {
    const color = getStatusColor(status);
    const isClosed = statusMap[status]?.isClosed;
    
    // Gerar classes baseadas na cor
    if (isClosed) {
      return "bg-success/10 text-success border-success/30";
    }
    
    // Fallback para cores padrão baseadas no status
    if (status === "open") return "bg-info/10 text-info border-info/30";
    if (status === "in_progress") return "bg-warning/10 text-warning border-warning/30";
    if (status === "waiting_customer") return "bg-muted text-muted-foreground border-border";
    
    return "bg-secondary/50 text-secondary-foreground border-border";
  };

  return {
    statuses: statuses ?? [],
    statusMap,
    getStatusLabel,
    getStatusColor,
    getStatusClass,
    isLoading,
  };
}
