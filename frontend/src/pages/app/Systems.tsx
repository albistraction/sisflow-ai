import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, System, SystemStatus } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CircleNotchIcon, HardDrivesIcon, PlusIcon } from "@phosphor-icons/react";
import { useToast } from "@/hooks/use-toast";
import { Textarea } from "@/components/ui/textarea";

interface SForm {
  name: string;
  description: string;
  customerId: string;
  version: string;
  url: string;
  status: SystemStatus;
}

const empty: SForm = {
  name: "",
  description: "",
  customerId: "",
  version: "",
  url: "",
  status: "active",
};

function fromSystem(s: System): SForm {
  return {
    name: s.name,
    description: s.description ?? "",
    customerId: s.customer.id,
    version: s.version ?? "",
    url: s.url ?? "",
    status: s.status,
  };
}

type Mode = "view" | "edit" | "new";

export default function Systems() {
  const qc = useQueryClient();
  const { toast } = useToast();

  const [mode, setMode] = useState<Mode>("new");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<System | null>(null);
  const [form, setForm] = useState<SForm>(empty);

  const { data, isLoading } = useQuery({ queryKey: ["systems"], queryFn: api.listSystems });
  const { data: customers } = useQuery({ queryKey: ["customers"], queryFn: api.listCustomers });

  const canSubmit = (f: SForm) => f.name.trim() !== "" && f.customerId !== "";

  const createMutation = useMutation({
    mutationFn: (f: SForm) =>
      api.createSystem({
        name: f.name,
        description: f.description || undefined,
        customerId: f.customerId,
        version: f.version || undefined,
        url: f.url || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["systems"] });
      toast({ title: "Sistema criado!" });
      setOpen(false);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, f }: { id: string; f: SForm }) =>
      api.updateSystem(id, {
        name: f.name,
        description: f.description || undefined,
        version: f.version || undefined,
        url: f.url || undefined,
        status: f.status,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["systems"] });
      toast({ title: "Sistema atualizado!" });
      setOpen(false);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteSystem(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["systems"] });
      toast({ title: "Sistema removido!" });
      setOpen(false);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  function openNew() {
    setMode("new");
    setForm(empty);
    setSelected(null);
    setOpen(true);
  }

  function openView(s: System) {
    setMode("view");
    setForm(fromSystem(s));
    setSelected(s);
    setOpen(true);
  }

  function startEdit() {
    setMode("edit");
  }

  function handleSave() {
    if (mode === "edit" && selected) updateMutation.mutate({ id: selected.id, f: form });
    else createMutation.mutate(form);
  }

  const setField = (key: keyof SForm, val: string) => setForm((p) => ({ ...p, [key]: val }));
  const isPending = createMutation.isPending || updateMutation.isPending;
  const dialogTitle = mode === "new" ? "Novo Sistema" : mode === "edit" ? "Editar Sistema" : selected?.name || "Sistema";

  const statusLabel: Record<SystemStatus, string> = {
    active: "Ativo",
    inactive: "Inativo",
    maintenance: "Manutenção",
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">Gestão de sistemas</p>
          <h1 className="text-4xl font-bold font-serif-display">Sistemas</h1>
        </div>
        <Button className="gap-2" onClick={openNew}>
          <PlusIcon className="h-4 w-4" /> Novo Sistema
        </Button>
      </div>

      <Card className="border-border/60 bg-card/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wider">Nome</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Cliente</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Versão</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">URL</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-12">
                  <CircleNotchIcon className="h-5 w-5 animate-spin inline mr-2" />
                  Carregando...
                </TableCell>
              </TableRow>
            )}
            {data?.map((s) => (
              <TableRow key={s.id} className="border-border/40 hover:bg-secondary/30 cursor-pointer" onClick={() => openView(s)}>
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell className="text-muted-foreground">{s.customer.name}</TableCell>
                <TableCell className="text-muted-foreground text-sm font-mono">{s.version || "—"}</TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="hover:underline" onClick={(e) => e.stopPropagation()}>
                      {s.url}
                    </a>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    className={
                      s.status === "active"
                        ? "bg-success/10 text-success border-success/30"
                        : s.status === "maintenance"
                        ? "bg-warning/10 text-warning border-warning/30"
                        : "bg-muted text-muted-foreground"
                    }
                  >
                    {statusLabel[s.status]}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
            {data && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-16">
                  <div className="flex flex-col items-center gap-3 text-muted-foreground">
                    <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center">
                      <HardDrivesIcon className="h-5 w-5" />
                    </div>
                    <p className="text-sm">Nenhum sistema cadastrado.</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-border/60 max-w-2xl" aria-describedby="system-dialog-description">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl">{dialogTitle}</DialogTitle>
            <p id="system-dialog-description" className="sr-only">
              Formulário para {mode === "new" ? "criar novo" : mode === "edit" ? "editar" : "visualizar"} sistema
            </p>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>Nome *</Label>
              <Input
                value={form.name}
                onChange={(e) => setField("name", e.target.value)}
                placeholder="Nome do sistema"
                readOnly={mode === "view"}
                className={mode === "view" ? "bg-muted/30 cursor-default" : ""}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Descrição</Label>
              <Textarea
                value={form.description}
                onChange={(e) => setField("description", e.target.value)}
                placeholder="Descrição do sistema"
                readOnly={mode === "view"}
                className={mode === "view" ? "bg-muted/30 cursor-default" : ""}
                rows={3}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Cliente *</Label>
              <Select value={form.customerId} onValueChange={(v) => setField("customerId", v)} disabled={mode === "view"}>
                <SelectTrigger className={mode === "view" ? "bg-muted/30 cursor-default" : ""}>
                  <SelectValue placeholder="Selecione o cliente" />
                </SelectTrigger>
                <SelectContent>
                  {customers?.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Versão</Label>
                <Input
                  value={form.version}
                  onChange={(e) => setField("version", e.target.value)}
                  placeholder="1.0.0"
                  readOnly={mode === "view"}
                  className={mode === "view" ? "bg-muted/30 cursor-default" : ""}
                />
              </div>

              <div className="space-y-1.5">
                <Label>URL</Label>
                <Input
                  value={form.url}
                  onChange={(e) => setField("url", e.target.value)}
                  placeholder="https://sistema.exemplo.com"
                  readOnly={mode === "view"}
                  className={mode === "view" ? "bg-muted/30 cursor-default" : ""}
                />
              </div>
            </div>

            {mode !== "new" && (
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={form.status} onValueChange={(v) => setField("status", v as SystemStatus)} disabled={mode === "view"}>
                  <SelectTrigger className={mode === "view" ? "bg-muted/30 cursor-default" : ""}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Ativo</SelectItem>
                    <SelectItem value="inactive">Inativo</SelectItem>
                    <SelectItem value="maintenance">Manutenção</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 flex-wrap">
            {mode === "view" && (
              <>
                <Button variant="outline" onClick={startEdit}>
                  Editar
                </Button>
                <Button variant="destructive" onClick={() => selected && deleteMutation.mutate(selected.id)} disabled={deleteMutation.isPending}>
                  {deleteMutation.isPending ? <CircleNotchIcon className="h-4 w-4 animate-spin mr-2" /> : null}
                  Excluir
                </Button>
              </>
            )}
            {(mode === "edit" || mode === "new") && (
              <>
                <Button variant="outline" onClick={() => (mode === "edit" ? setMode("view") : setOpen(false))}>
                  Cancelar
                </Button>
                <Button onClick={handleSave} disabled={!canSubmit(form) || isPending}>
                  {isPending ? (
                    <>
                      <CircleNotchIcon className="h-4 w-4 animate-spin mr-2" />
                      Salvando...
                    </>
                  ) : (
                    "Salvar"
                  )}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
