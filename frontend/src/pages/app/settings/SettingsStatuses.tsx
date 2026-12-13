import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, TicketStatusConfig } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CircleNotchIcon, PencilSimpleIcon, PlusIcon, RadioButtonIcon, TrashIcon } from "@phosphor-icons/react";
import { useToast } from "@/hooks/use-toast";
import { ColorPicker } from "@/components/ColorPicker";

const emptyForm = { name: "", color: "#6366f1", isDefault: false, isClosed: false, sortOrder: 0, wipLimit: null as number | null, category: "UNSTARTED" as "BACKLOG" | "UNSTARTED" | "STARTED" | "COMPLETED" | "CANCELED" };

function FormFields({ f, set }: { f: typeof emptyForm; set: (v: typeof emptyForm) => void }) {
  return (
    <div className="space-y-4 pt-2">
      <div className="space-y-1.5">
        <Label>Nome</Label>
        <Input value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} placeholder="Aberto" />
      </div>
      <div className="space-y-1.5">
        <Label>Cor</Label>
        <ColorPicker value={f.color} onChange={(c) => set({ ...f, color: c })} label="" />
      </div>
      <div className="space-y-1.5">
        <Label>Ordem</Label>
        <Input type="number" value={f.sortOrder} onChange={(e) => set({ ...f, sortOrder: Number(e.target.value) })} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label>Etapa do fluxo</Label>
          <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={f.category} onChange={(e) => set({ ...f, category: e.target.value as typeof f.category })}>
            <option value="BACKLOG">Backlog</option><option value="UNSTARTED">A fazer</option><option value="STARTED">Em andamento</option><option value="COMPLETED">Concluído</option><option value="CANCELED">Cancelado</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>Limite de trabalho</Label>
          <Input type="number" min={1} value={f.wipLimit ?? ""} placeholder="Sem limite" onChange={(e) => set({ ...f, wipLimit: e.target.value ? Number(e.target.value) : null })} />
        </div>
      </div>
      <div className="flex items-center gap-6">
        <div className="flex items-center gap-2">
          <Checkbox id="isDefault" checked={f.isDefault} onCheckedChange={(v) => set({ ...f, isDefault: !!v })} />
          <Label htmlFor="isDefault">Padrão</Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="isClosed" checked={f.isClosed} onCheckedChange={(v) => set({ ...f, isClosed: !!v })} />
          <Label htmlFor="isClosed">Fechado</Label>
        </div>
      </div>
    </div>
  );
}

export default function SettingsStatuses() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<TicketStatusConfig | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ["ticket-statuses"], queryFn: api.listTicketStatuses });

  const createMutation = useMutation({
    mutationFn: api.createTicketStatus,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket-statuses"] });
      toast({ title: "Status criado!" });
      setOpen(false);
      setForm(emptyForm);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: typeof emptyForm }) => api.updateTicketStatus(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket-statuses"] });
      toast({ title: "Status atualizado!" });
      setEditing(null);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: api.deleteTicketStatus,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket-statuses"] });
      toast({ title: "Status removido!" });
    },
    onError: (e: Error) => {
      const msg = e.message.includes("409") || e.message.toLowerCase().includes("conflict")
        ? "Status em uso"
        : e.message;
      toast({ title: "Erro", description: msg, variant: "destructive" });
    },
  });

  const handleEdit = (s: TicketStatusConfig) => {
    setEditing(s);
    setForm({ name: s.name, color: s.color, isDefault: s.isDefault, isClosed: s.isClosed, sortOrder: s.sortOrder, wipLimit: s.wipLimit ?? null, category: s.category || (s.isClosed ? "COMPLETED" : "UNSTARTED") });
  };


  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">Configuração de status de tickets</p>
          <h1 className="text-4xl font-bold font-serif-display">Status</h1>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2"><PlusIcon className="h-4 w-4" /> Novo Status</Button>
          </DialogTrigger>
          <DialogContent className="border-border/60">
            <DialogHeader><DialogTitle className="font-serif-display text-2xl">Novo Status</DialogTitle></DialogHeader>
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
              <TableHead className="text-xs uppercase tracking-wider">Padrão</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Fechado</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Etapa / WIP</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Ordem</TableHead>
              <TableHead className="text-xs uppercase tracking-wider w-[100px]">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-12">
                <CircleNotchIcon className="h-5 w-5 animate-spin inline mr-2" /> Carregando...
              </TableCell></TableRow>
            )}
            {data?.map((s) => (
              <TableRow key={s.id} className="border-border/40 hover:bg-secondary/30">
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell>
                  <Badge style={{ backgroundColor: s.color, color: "#fff" }}>{s.color}</Badge>
                </TableCell>
                <TableCell>{s.isDefault ? "Sim" : "—"}</TableCell>
                <TableCell>{s.isClosed ? "Sim" : "—"}</TableCell>
                <TableCell><span className="text-xs">{s.category || "UNSTARTED"}{s.wipLimit ? ` · máx. ${s.wipLimit}` : ""}</span></TableCell>
                <TableCell className="font-mono text-sm">{s.sortOrder}</TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(s)}>
                      <PencilSimpleIcon className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate(s.id)}>
                      <TrashIcon className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {data && data.length === 0 && (
              <TableRow><TableCell colSpan={7} className="py-16">
                <div className="flex flex-col items-center gap-3 text-muted-foreground">
                  <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center">
                    <RadioButtonIcon className="h-5 w-5" />
                  </div>
                  <p className="text-sm">Nenhum status ainda.</p>
                </div>
              </TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Edit Dialog */}
      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="border-border/60">
          <DialogHeader><DialogTitle className="font-serif-display text-2xl">Editar Status</DialogTitle></DialogHeader>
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
