import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PencilSimpleIcon, PlusIcon, TagIcon, TrashIcon } from "@phosphor-icons/react";
import { api, WorkLabel } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

const blank = { name: "", color: "#64748b", description: "" };

export default function SettingsLabels() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<WorkLabel | null>(null);
  const [form, setForm] = useState(blank);
  const { data: labels = [], isLoading } = useQuery({ queryKey: ["labels"], queryFn: api.listLabels });
  const close = () => { setOpen(false); setEditing(null); setForm(blank); };
  const save = useMutation({
    mutationFn: () => editing ? api.updateLabel(editing.id, form) : api.createLabel(form),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["labels"] }); toast({ title: editing ? "Label atualizada" : "Label criada" }); close(); },
    onError: (error: Error) => toast({ title: "Não foi possível salvar", description: error.message, variant: "destructive" }),
  });
  const remove = useMutation({ mutationFn: api.deleteLabel, onSuccess: () => queryClient.invalidateQueries({ queryKey: ["labels"] }) });
  const edit = (item: WorkLabel) => { setEditing(item); setForm({ name: item.name, color: item.color, description: item.description || "" }); setOpen(true); };

  return <div className="mx-auto max-w-4xl space-y-6">
    <div className="flex items-end justify-between"><div><p className="text-sm text-muted-foreground">Organize work across boards and reports</p><h1 className="text-3xl font-semibold">Labels</h1></div><Button onClick={() => setOpen(true)}><PlusIcon className="mr-2 h-4 w-4" />New label</Button></div>
    <Card className="divide-y overflow-hidden">
      {isLoading && <p className="p-8 text-center text-sm text-muted-foreground">Loading…</p>}
      {!isLoading && labels.length === 0 && <div className="p-10 text-center"><TagIcon className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-medium">No labels yet</p><p className="text-sm text-muted-foreground">Create labels such as bug, frontend, blocked, or customer.</p></div>}
      {labels.map((item) => <div key={item.id} className="flex items-center gap-4 p-4"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: item.color }} /><div className="min-w-0 flex-1"><p className="font-medium">{item.name}</p><p className="truncate text-sm text-muted-foreground">{item.description || "No description"}</p></div><Button size="icon" variant="ghost" onClick={() => edit(item)}><PencilSimpleIcon className="h-4 w-4" /></Button><Button size="icon" variant="ghost" onClick={() => remove.mutate(item.id)}><TrashIcon className="h-4 w-4 text-destructive" /></Button></div>)}
    </Card>
    <Dialog open={open} onOpenChange={(value) => !value && close()}><DialogContent><DialogHeader><DialogTitle>{editing ? "Edit label" : "New label"}</DialogTitle></DialogHeader><div className="space-y-4"><div><Label>Name</Label><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Bug" /></div><div><Label>Color</Label><Input type="color" value={form.color} onChange={(event) => setForm({ ...form, color: event.target.value })} className="h-10 p-1" /></div><div><Label>Description</Label><Input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="What this label means" /></div></div><DialogFooter><Button onClick={() => save.mutate()} disabled={!form.name.trim() || save.isPending}>Save</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}
