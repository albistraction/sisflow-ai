import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, TicketTypeConfig } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CircleNotchIcon, PencilSimpleIcon, PlusIcon, TagIcon, TrashIcon } from "@phosphor-icons/react";
import { useToast } from "@/hooks/use-toast";

const emptyForm = { name: "", icon: "", description: "" };

function FormFields({ f, set }: { f: typeof emptyForm; set: (v: typeof emptyForm) => void }) {
  return (
    <div className="space-y-4 pt-2">
      <div className="space-y-1.5">
        <Label>Nome</Label>
        <Input value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} placeholder="Bug" />
      </div>
      <div className="space-y-1.5">
        <Label>Ícone (Phosphor)</Label>
        <Input value={f.icon} onChange={(e) => set({ ...f, icon: e.target.value })} placeholder="bug" />
      </div>
      <div className="space-y-1.5">
        <Label>Descrição</Label>
        <Input value={f.description} onChange={(e) => set({ ...f, description: e.target.value })} placeholder="Descrição do tipo" />
      </div>
    </div>
  );
}

export default function SettingsTypes() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<TicketTypeConfig | null>(null);

  const { data, isLoading } = useQuery({ queryKey: ["ticket-types"], queryFn: api.listTicketTypes });

  const createMutation = useMutation({
    mutationFn: api.createTicketType,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket-types"] });
      toast({ title: "Tipo criado!" });
      setOpen(false);
      setForm(emptyForm);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: typeof emptyForm }) => api.updateTicketType(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket-types"] });
      toast({ title: "Tipo atualizado!" });
      setEditing(null);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: api.deleteTicketType,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket-types"] });
      toast({ title: "Tipo removido!" });
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const handleEdit = (t: TicketTypeConfig) => {
    setEditing(t);
    setForm({ name: t.name, icon: t.icon ?? "", description: t.description ?? "" });
  };


  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">Configuração de tipos de tickets</p>
          <h1 className="text-4xl font-bold font-serif-display">Tipos</h1>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2"><PlusIcon className="h-4 w-4" /> Novo Tipo</Button>
          </DialogTrigger>
          <DialogContent className="border-border/60">
            <DialogHeader><DialogTitle className="font-serif-display text-2xl">Novo Tipo</DialogTitle></DialogHeader>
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
              <TableHead className="text-xs uppercase tracking-wider">Ícone</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Descrição</TableHead>
              <TableHead className="text-xs uppercase tracking-wider w-[100px]">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground py-12">
                <CircleNotchIcon className="h-5 w-5 animate-spin inline mr-2" /> Carregando...
              </TableCell></TableRow>
            )}
            {data?.map((t) => (
              <TableRow key={t.id} className="border-border/40 hover:bg-secondary/30">
                <TableCell className="font-medium">{t.name}</TableCell>
                <TableCell className="font-mono text-sm text-muted-foreground">{t.icon ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">{t.description ?? "—"}</TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(t)}>
                      <PencilSimpleIcon className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate(t.id)}>
                      <TrashIcon className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {data && data.length === 0 && (
              <TableRow><TableCell colSpan={4} className="py-16">
                <div className="flex flex-col items-center gap-3 text-muted-foreground">
                  <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center">
                    <TagIcon className="h-5 w-5" />
                  </div>
                  <p className="text-sm">Nenhum tipo ainda.</p>
                </div>
              </TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Edit Dialog */}
      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="border-border/60">
          <DialogHeader><DialogTitle className="font-serif-display text-2xl">Editar Tipo</DialogTitle></DialogHeader>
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
