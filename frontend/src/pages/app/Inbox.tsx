import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { BellIcon, ChecksIcon } from "@phosphor-icons/react";
import { api, type AppNotification } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { NOTIFICATION_ICONS, notificationTarget, useNotificationActions } from "@/components/NotificationBell";

export default function Inbox() {
  const navigate = useNavigate();
  const { data = [] } = useQuery({ queryKey: ["notifications"], queryFn: api.listNotifications, refetchInterval: 30_000 });
  const { read, all } = useNotificationActions();
  const open = (n: AppNotification) => {
    if (!n.readAt) read.mutate(n.id);
    const to = notificationTarget(n);
    if (to) navigate(to);
  };
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Notificações</h1>
          <p className="text-sm text-muted-foreground">Atribuições, comentários, mudanças de status e o andamento das tarefas da IA.</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => all.mutate()}><ChecksIcon className="mr-2 h-4 w-4" />Marcar todas como lidas</Button>
      </div>
      <div className="overflow-hidden rounded-lg border bg-card">
        {data.map((n) => {
          const Icon = NOTIFICATION_ICONS[n.type] || BellIcon;
          return (
            <button key={n.id} onClick={() => open(n)} className={`flex w-full gap-3 border-b p-4 text-left last:border-0 hover:bg-secondary/35 ${n.readAt ? "" : "bg-primary/5"}`}>
              <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${n.readAt ? "bg-secondary text-muted-foreground" : "bg-primary/15 text-primary"}`}><Icon className="h-4 w-4" /></div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><p className="truncate text-sm font-medium">{n.title}</p>{!n.readAt && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}</div>
                {n.body && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{n.body}</p>}
                <p className="mt-1 text-xs text-muted-foreground">{new Date(n.createdAt).toLocaleString("pt-BR")}</p>
              </div>
            </button>
          );
        })}
        {data.length === 0 && <div className="grid place-items-center gap-2 p-16 text-sm text-muted-foreground"><BellIcon className="h-7 w-7" /><span>Tudo em dia.</span></div>}
      </div>
    </div>
  );
}
