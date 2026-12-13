import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, TicketPriorityConfig } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CircleNotchIcon, FireIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useToast } from "@/hooks/use-toast";
import { ColorPicker } from "@/components/ColorPicker";

const emptyForm = { name: "", color: "#f59e0b", slaMultiplier: 1.0, sortOrder: 0 };

function FormFields({ f, set }: { f: typeof emptyForm; set: (v: typeof emptyForm) => void }) {
  return (
    <div className="space-y-4 pt-2">
      <div className="space-y-1.5">
        <Label>Nome</Label>
        <Input value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} placeholder="Alta" />
      </div>
      <div className="space-y-1.5">
        <Label>Cor</Label>
        <ColorPicker value={f.color} onChange={(c) => set({ ...f, color: c })} label="" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label>Multiplicador SLA</Label>
          <Input type="number" step="0.1" value={f.slaMultiplier} onChange={(e) => set({ ...f, slaMultiplier: Number(e.target.value) })} />
        </div>
        <div className="space-y-1.5">
          <Label>Ordem</Label>
          <Input type="number" value={f.sortOrder} onChange={(e) => set({ ...f, sortOrder: Number(e.target.value) })} />
        </div>
      </div>
    </div>
  );
}

export default function SettingsPriorities() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<TicketPriorityConfig | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ["ticket-priorities"], queryFn: api.listTicketPriorities });

  const createMutation = useMutation({
    mutationFn: api.createTicketPriority,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket-priorities"] });
      toast({ title: "Prioridade criada!" });
      setOpen(false);
      setForm(emptyForm);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: typeof emptyForm }) => api.updateTicketPriority(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket-priorities"] });
      toast({ title: "Prioridade atualizada!" });
      setEditing(null);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: api.deleteTicketPriority,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket-priorities"] });
      toast({ title: "Prioridade removida!" });
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const handleEdit = (p: TicketPriorityConfig) => {
    setEditing(p);
    setForm({ name: p.name, color: p.color, slaMultiplier: p.slaMultiplier, sortOrder: p.sortOrder });
  };


  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">Configuração de prioridades de tickets</p>
          <h1 className="text-4xl font-bold font-serif-display">Prioridades</h1>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2"><PlusIcon className="h-4 w-4" /> Nova Prioridade</Button>
          </DialogTrigger>
          <DialogContent className="border-border/60">
            <DialogHeader><DialogTitle className="font-serif-display text-2xl">Nova Prioridade</DialogTitle></DialogHeader>
            <FormFields f={form} set={setForm} />
            <DialogFooter>
              <Button onClick={() => createMutation.mutate(form)} disabled={!form.name || createMutation.isPending}>
                {createMutation.isPending ? "Salvando..." : "Salvar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <Card className="border-border/60 bg-card/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wider">Nome</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Cor</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Mult. SLA</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Ordem</TableHead>
              <TableHead className="text-xs uppercase tracking-wider w-[100px]">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-12">
                <CircleNotchIcon className="h-5 w-5 animate-spin inline mr-2" /> Carregando...
              </TableCell></TableRow>
            )}
            {data?.map((p) => (
              <TableRow key={p.id} className="border-border/40 hover:bg-secondary/30">
                <TableCell className="font-medium">{p.name}</TableCell>
                <TableCell>
                  <Badge style={{ backgroundColor: p.color, color: "#fff" }}>{p.color}</Badge>
                </TableCell>
                <TableCell className="font-mono text-sm">{p.slaMultiplier}x</TableCell>
                <TableCell className="font-mono text-sm">{p.sortOrder}</TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(p)}>
                      <PencilSimpleIcon className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate(p.id)}>
                      <TrashIcon className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {data && data.length === 0 && (
              <TableRow><TableCell colSpan={5} className="py-16">
                <div className="flex flex-col items-center gap-3 text-muted-foreground">
                  <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center">
                    <FireIcon className="h-5 w-5" />
                  </div>
                  <p className="text-sm">Nenhuma prioridade ainda.</p>
                </div>
              </TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Edit Dialog */}
      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="border-border/60">
          <DialogHeader><DialogTitle className="font-serif-display text-2xl">Editar Prioridade</DialogTitle></DialogHeader>
          <FormFields f={form} set={setForm} />
          <DialogFooter>
            <Button onClick={() => editing && updateMutation.mutate({ id: editing.id, data: form })} disabled={!form.name || updateMutation.isPending}>
              {updateMutation.isPending ? <><CircleNotchIcon className="h-4 w-4 animate-spin mr-2" />Salvando...</> : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
