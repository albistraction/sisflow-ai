import { inProject, useCurrentProject } from "@/lib/currentProject";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, Sprint } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { CalendarDotsIcon, CheckCircleIcon, PlayIcon, PlusIcon } from "@phosphor-icons/react";

export default function Sprints() {
  const client = useQueryClient(); const [open, setOpen] = useState(false); const [name, setName] = useState(""); const [goal, setGoal] = useState("");
  const [currentProject] = useCurrentProject();
  const { data: allSprints = [] } = useQuery({ queryKey: ["sprints"], queryFn: api.listSprints });
  const sprints = allSprints.filter((s) => !s.project || inProject(currentProject, s.project.id));
  const create = useMutation({ mutationFn: () => api.createSprint({ name, goal }), onSuccess: () => { client.invalidateQueries({ queryKey: ["sprints"] }); setOpen(false); setName(""); setGoal(""); } });
  const change = useMutation({ mutationFn: ({ id, state }: { id: string; state: Sprint["state"] }) => api.changeSprintState(id, state), onSuccess: () => client.invalidateQueries({ queryKey: ["sprints"] }) });
  return <div className="mx-auto max-w-5xl space-y-5"><div className="flex items-end justify-between"><div><h1 className="text-2xl font-semibold">Sprints</h1><p className="text-sm text-muted-foreground">Set a short goal, focus, learn, repeat.</p></div>
    <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm"><PlusIcon className="mr-2 h-4 w-4" />New sprint</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Plan a sprint</DialogTitle></DialogHeader><div className="space-y-4"><div><Label>Name</Label><Input className="mt-1.5" value={name} onChange={(e) => setName(e.target.value)} placeholder="Sprint 12" /></div><div><Label>Goal</Label><Input className="mt-1.5" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Ship team invitations" /></div><Button disabled={!name || create.isPending} onClick={() => create.mutate()} className="w-full">Create sprint</Button></div></DialogContent></Dialog></div>
    <div className="grid gap-3">{sprints.map((sprint) => <div key={sprint.id} className="flex items-center gap-4 rounded-lg border bg-card p-4"><div className="grid h-10 w-10 place-items-center rounded-lg bg-blue-50 text-blue-600"><CalendarDotsIcon className="h-5 w-5" /></div><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><h2 className="font-medium">{sprint.name}</h2><Badge variant={sprint.state === "ACTIVE" ? "default" : "secondary"}>{sprint.state.toLowerCase()}</Badge></div><p className="truncate text-sm text-muted-foreground">{sprint.goal || "No sprint goal yet"}</p></div>{sprint.state === "PLANNED" && <Button size="sm" variant="outline" onClick={() => change.mutate({ id: sprint.id, state: "ACTIVE" })}><PlayIcon className="mr-2 h-4 w-4" />Start</Button>}{sprint.state === "ACTIVE" && <Button size="sm" onClick={() => change.mutate({ id: sprint.id, state: "COMPLETED" })}><CheckCircleIcon className="mr-2 h-4 w-4" />Complete</Button>}</div>)}{sprints.length === 0 && <div className="rounded-lg border border-dashed p-12 text-center text-sm text-muted-foreground">Plan your first sprint when the backlog is ready.</div>}</div>
  </div>;
}
