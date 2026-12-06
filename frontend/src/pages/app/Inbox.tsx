import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Bell, CheckCheck, GitPullRequest, MessageSquare, UserPlus, Workflow } from "lucide-react";
import { useNavigate } from "react-router-dom";

const icons: Record<string, typeof Bell> = { ASSIGNED: UserPlus, COMMENTED: MessageSquare, STATUS_CHANGED: Workflow, INTEGRATION: GitPullRequest };
export default function Inbox() {
  const client=useQueryClient();const navigate=useNavigate();const {data=[]}=useQuery({queryKey:["notifications"],queryFn:api.listNotifications,refetchInterval:30_000});
  const read=useMutation({mutationFn:api.markNotificationRead,onSuccess:()=>{client.invalidateQueries({queryKey:["notifications"]});client.invalidateQueries({queryKey:["notification-count"]});}});
  const all=useMutation({mutationFn:api.markAllNotificationsRead,onSuccess:()=>{client.invalidateQueries({queryKey:["notifications"]});client.invalidateQueries({queryKey:["notification-count"]});}});
  const open=(id:string,ticket?:string)=>{if(!data.find(n=>n.id===id)?.readAt)read.mutate(id);if(ticket)navigate(`/app/tickets/${ticket}`);};
  return <div className="mx-auto max-w-4xl space-y-5"><div className="flex items-end justify-between"><div><h1 className="text-2xl font-semibold">Inbox</h1><p className="text-sm text-muted-foreground">Assignments, comments, status changes, and repository activity.</p></div><Button size="sm" variant="outline" onClick={()=>all.mutate()}><CheckCheck className="mr-2 h-4 w-4"/>Mark all read</Button></div><div className="overflow-hidden rounded-xl border bg-card">{data.map(n=>{const Icon=icons[n.type]||Bell;return <button key={n.id} onClick={()=>open(n.id,n.ticket?.id)} className={`flex w-full gap-3 border-b p-4 text-left last:border-0 hover:bg-secondary/35 ${!n.readAt?"bg-blue-50/60":""}`}><div className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${!n.readAt?"bg-blue-100 text-blue-700":"bg-secondary text-muted-foreground"}`}><Icon className="h-4 w-4"/></div><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="truncate text-sm font-medium">{n.title}</p>{!n.readAt&&<span className="h-2 w-2 rounded-full bg-blue-600"/>}</div>{n.body&&<p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{n.body}</p>}<p className="mt-1 text-xs text-muted-foreground">{new Date(n.createdAt).toLocaleString()}</p></div></button>})}{data.length===0&&<div className="grid place-items-center gap-2 p-16 text-sm text-muted-foreground"><Bell className="h-7 w-7"/><span>You’re all caught up.</span></div>}</div></div>;
}
