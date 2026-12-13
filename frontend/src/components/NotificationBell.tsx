import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { BellIcon, ChatTextIcon, ChecksIcon, FlowArrowIcon, GitPullRequestIcon, RobotIcon, UserPlusIcon } from "@phosphor-icons/react";
import { api, type AppNotification } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export const NOTIFICATION_ICONS: Record<string, typeof BellIcon> = { ASSIGNED: UserPlusIcon, COMMENTED: ChatTextIcon, MENTIONED: ChatTextIcon, STATUS_CHANGED: FlowArrowIcon, INTEGRATION: GitPullRequestIcon, AI_RUN: RobotIcon };

/** Where a notification leads: its own in-app link (AI runs) or the ticket. Only paths inside the app are followed. */
export function notificationTarget(n: AppNotification): string | undefined {
  if (n.linkUrl && /^\/app\/[\w\-/]*$/.test(n.linkUrl)) return n.linkUrl;
  return n.ticket?.id ? `/app/tickets/${n.ticket.id}` : undefined;
}

export function useNotificationActions() {
  const client = useQueryClient();
  const refresh = () => { client.invalidateQueries({ queryKey: ["notifications"] }); client.invalidateQueries({ queryKey: ["notification-count"] }); };
  const read = useMutation({ mutationFn: api.markNotificationRead, onSuccess: refresh });
  const all = useMutation({ mutationFn: api.markAllNotificationsRead, onSuccess: refresh });
  return { read, all };
}

/** The bell: unread count and the latest notifications (task status, errors and questions from the AI runs included). */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { data: count } = useQuery({ queryKey: ["notification-count"], queryFn: api.unreadNotificationCount, refetchInterval: 15_000 });
  const { data = [] } = useQuery({ queryKey: ["notifications"], queryFn: api.listNotifications, refetchInterval: open ? 15_000 : false, enabled: open });
  const { read, all } = useNotificationActions();
  const unread = count?.count ?? 0;
  const go = (n: AppNotification) => {
    if (!n.readAt) read.mutate(n.id);
    const to = notificationTarget(n);
    setOpen(false);
    if (to) navigate(to);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-9 w-9" aria-label={unread ? `Notificações: ${unread} não lida(s)` : "Notificações"}>
          <BellIcon className="h-[18px] w-[18px]" />
          {unread > 0 && <span className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-destructive px-1 text-center text-[9px] font-bold leading-4 text-white">{Math.min(unread, 99)}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px] max-w-[calc(100vw-1rem)] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-semibold">Notificações</span>
          <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" onClick={() => all.mutate()} disabled={!unread}><ChecksIcon className="h-3.5 w-3.5" />Marcar todas como lidas</Button>
        </div>
        <div className="max-h-[420px] overflow-auto">
          {data.slice(0, 12).map((n) => {
            const Icon = NOTIFICATION_ICONS[n.type] || BellIcon;
            return (
              <button key={n.id} onClick={() => go(n)} className={`flex w-full gap-2.5 border-b px-3 py-2.5 text-left last:border-0 hover:bg-accent ${n.readAt ? "" : "bg-primary/5"}`}>
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${n.readAt ? "text-muted-foreground" : "text-primary"}`} />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-sm ${n.readAt ? "" : "font-semibold"}`}>{n.title}</span>
                  {n.body && <span className="line-clamp-2 text-xs text-muted-foreground">{n.body}</span>}
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">{new Date(n.createdAt).toLocaleString("pt-BR")}</span>
                </span>
              </button>
            );
          })}
          {data.length === 0 && <p className="px-3 py-10 text-center text-sm text-muted-foreground">Nada por aqui.</p>}
        </div>
        <Link to="/app/inbox" onClick={() => setOpen(false)} className="block border-t px-3 py-2 text-center text-xs font-medium text-primary hover:underline">Ver todas</Link>
      </PopoverContent>
    </Popover>
  );
}
