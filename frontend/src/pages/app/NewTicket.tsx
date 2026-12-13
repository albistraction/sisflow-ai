import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { useNavigate } from "react-router-dom";
import { api, CreateTicketRequest, Priority, TicketType } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

export default function NewTicket() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState<CreateTicketRequest>({ title: "", description: "", priority: "medium", type: "improvement", health: "ON_TRACK" });
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.listProjects });
  const { data: sprints = [] } = useQuery({ queryKey: ["sprints"], queryFn: api.listSprints });
  const mutation = useMutation({
    mutationFn: api.createTicket,
    onSuccess: (ticket) => {
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
      queryClient.invalidateQueries({ queryKey: ["board"] });
      toast({ title: "Work item created" });
      navigate(`/app/tickets/${ticket.id}`);
    },
    onError: (error: Error) => toast({ title: "Could not create work item", description: error.message, variant: "destructive" }),
  });
  const submit = (event: React.FormEvent) => { event.preventDefault(); if (form.title.trim().length >= 2) mutation.mutate(form); };

  return <div className="mx-auto max-w-3xl space-y-6">
    <header><button onClick={() => navigate(-1)} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="h-3 w-3" />Back</button><p className="text-sm text-muted-foreground">Capture the outcome first; refine it with the team later.</p><h1 className="text-3xl font-semibold">New work item</h1></header>
    <Card><CardContent className="p-6"><form onSubmit={submit} className="space-y-5">
      <div className="space-y-1.5"><Label>Title</Label><Input autoFocus value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="What needs to happen?" /></div>
      <div className="space-y-1.5"><Label>Description</Label><Textarea rows={5} value={form.description || ""} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Context, acceptance criteria, links…" /></div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5"><Label>Type</Label><Select value={form.type} onValueChange={(value) => setForm({ ...form, type: value as TicketType })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="improvement">Improvement</SelectItem><SelectItem value="bug">Bug</SelectItem><SelectItem value="support">Support</SelectItem></SelectContent></Select></div>
        <div className="space-y-1.5"><Label>Priority</Label><Select value={form.priority} onValueChange={(value) => setForm({ ...form, priority: value as Priority })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="low">Low</SelectItem><SelectItem value="medium">Medium</SelectItem><SelectItem value="high">High</SelectItem><SelectItem value="critical">Critical</SelectItem></SelectContent></Select></div>
        <div className="space-y-1.5"><Label>Health</Label><Select value={form.health} onValueChange={(value) => setForm({ ...form, health: value as CreateTicketRequest["health"] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ON_TRACK">On track</SelectItem><SelectItem value="AT_RISK">At risk</SelectItem><SelectItem value="OFF_TRACK">Off track</SelectItem></SelectContent></Select></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Project</Label><Select value={form.projectId || "none"} onValueChange={(value) => setForm({ ...form, projectId: value === "none" ? undefined : value })}><SelectTrigger><SelectValue placeholder="No project" /></SelectTrigger><SelectContent><SelectItem value="none">No project</SelectItem>{projects.map((project) => <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1.5"><Label>Sprint</Label><Select value={form.sprintId || "backlog"} onValueChange={(value) => setForm({ ...form, sprintId: value === "backlog" ? undefined : value })}><SelectTrigger><SelectValue placeholder="Backlog" /></SelectTrigger><SelectContent><SelectItem value="backlog">Backlog</SelectItem>{sprints.filter((sprint) => sprint.state !== "COMPLETED").map((sprint) => <SelectItem key={sprint.id} value={sprint.id}>{sprint.name}</SelectItem>)}</SelectContent></Select></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5"><Label>Story points</Label><Input type="number" min={0} value={form.storyPoints ?? ""} onChange={(event) => setForm({ ...form, storyPoints: event.target.value ? Number(event.target.value) : undefined })} placeholder="3" /></div>
        <div className="space-y-1.5"><Label>Estimate (minutes)</Label><Input type="number" min={0} value={form.estimateMinutes ?? ""} onChange={(event) => setForm({ ...form, estimateMinutes: event.target.value ? Number(event.target.value) : undefined })} placeholder="120" /></div>
        <div className="space-y-1.5"><Label>Due date</Label><Input type="date" value={form.dueDate || ""} onChange={(event) => setForm({ ...form, dueDate: event.target.value || undefined })} /></div>
      </div>
      <div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" onClick={() => navigate(-1)}>Cancel</Button><Button type="submit" disabled={form.title.trim().length < 2 || mutation.isPending}>{mutation.isPending ? "Creating…" : "Create work item"}</Button></div>
    </form></CardContent></Card>
  </div>;
}
