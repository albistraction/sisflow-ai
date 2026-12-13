import { inProject, useCurrentProject } from "@/lib/currentProject";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DotsSixVerticalIcon, PlusIcon } from "@phosphor-icons/react";
import { useNavigate } from "react-router-dom";

export default function Backlog() {
  const navigate = useNavigate();
  const [currentProject] = useCurrentProject();
  const { data: allItems = [] } = useQuery({ queryKey: ["tickets"], queryFn: api.listTickets });
  const items = allItems.filter((item) => inProject(currentProject, item.project?.id));
  const backlog = items.filter((item) => !item.sprint || item.sprint.state === "PLANNED");
  return <div className="mx-auto max-w-5xl space-y-5">
    <div className="flex items-end justify-between"><div><h1 className="text-2xl font-semibold">Backlog</h1><p className="text-sm text-muted-foreground">Prioritize the next most valuable work.</p></div><Button size="sm" onClick={() => navigate("/app/tickets/new")}><PlusIcon className="mr-2 h-4 w-4" />New item</Button></div>
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="grid grid-cols-[28px_90px_1fr_120px_90px] border-b bg-secondary/60 px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"><span /><span>Key</span><span>Title</span><span>Status</span><span>Priority</span></div>
      {backlog.map((item) => <button key={item.id} onClick={() => navigate(`/app/tickets/${item.id}`)} className="grid w-full grid-cols-[28px_90px_1fr_120px_90px] items-center border-b px-3 py-3 text-left text-sm last:border-0 hover:bg-secondary/35">
        <DotsSixVerticalIcon className="h-4 w-4 text-muted-foreground/50" /><span className="font-mono text-xs text-muted-foreground">SF-{item.code}</span><span className="truncate pr-4 font-medium">{item.title}</span><Badge variant="outline" className="w-fit" style={{ color: item.status?.color }}>{item.status?.name}</Badge><span className="capitalize text-muted-foreground">{item.priority}</span>
      </button>)}
      {backlog.length === 0 && <div className="p-12 text-center text-sm text-muted-foreground">Your backlog is clear.</div>}
    </div>
  </div>;
}
