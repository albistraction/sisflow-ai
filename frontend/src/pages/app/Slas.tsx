import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, Sla } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CircleNotchIcon, ClockIcon, PlusIcon } from "@phosphor-icons/react";
import { useToast } from "@/hooks/use-toast";

interface SForm { name: string; responseTimeHours: number; resolutionTimeHours: number; autoEscalatePercent: number; }
const empty: SForm = { name: "", responseTimeHours: 4, resolutionTimeHours: 24, autoEscalatePercent: 80 };
const fromSla = (s: Sla): SForm => ({ name: s.name, responseTimeHours: s.responseTimeHours, resolutionTimeHours: s.resolutionTimeHours, autoEscalatePercent:s.autoEscalatePercent||80 });

function SlaForm({ values, onChange, readOnly }: { values: SForm; onChange?: (f: keyof SForm, v: string | number) => void; readOnly?: boolean }) {
  const ro = readOnly ? "bg-muted/30 cursor-default" : "";
  return (
    <div className="space-y-4 pt-2">
      <div className="space-y-1.5">
        <Label>Nome</Label>
        <Input value={values.name} onChange={(e) => onChange?.("name", e.target.value)} readOnly={readOnly} className={ro} placeholder="Premium 24/7" />
      </div>
      <div className="space-y-1.5"><Label>Escalar automaticamente ao consumir (%)</Label><Input type="number" min={1} max={100} value={values.autoEscalatePercent} onChange={(e)=>onChange?.("autoEscalatePercent",Number(e.target.value))} readOnly={readOnly} className={ro}/><p className="text-xs text-muted-foreground">Notifica responsável, leads, mantenedores e suporte antes do vencimento.</p></div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label>Resposta (h)</Label>
          <Input type="number" value={values.responseTimeHours} onChange={(e) => onChange?.("responseTimeHours", Number(e.target.value))} readOnly={readOnly} className={ro} />
        </div>
        <div className="space-y-1.5">
          <Label>Resolução (h)</Label>
          <Input type="number" value={values.resolutionTimeHours} onChange={(e) => onChange?.("resolutionTimeHours", Number(e.target.value))} readOnly={readOnly} className={ro} />
        </div>
      </div>
    </div>
  );
}

type Mode = "view" | "edit" | "new";

export default function Slas() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("new");
  const [selected, setSelected] = useState<Sla | null>(null);
  const [form, setForm] = useState<SForm>(empty);

  const { data, isLoading } = useQuery({ queryKey: ["slas"], queryFn: api.listSlas });

  const createMutation = useMutation({
    mutationFn: (f: SForm) => api.createSla(f),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["slas"] }); toast({ title: "SLA criado!" }); setOpen(false); },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, f }: { id: string; f: SForm }) => api.updateSla(id, f),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["slas"] }); toast({ title: "SLA atualizado!" }); setOpen(false); },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const isPending = createMutation.isPending || updateMutation.isPending;
  const setField = (key: keyof SForm, val: string | number) => setForm((p) => ({ ...p, [key]: val }));

  function openNew() { setMode("new"); setForm(empty); setSelected(null); setOpen(true); }
  function openView(s: Sla) { setMode("view"); setForm(fromSla(s)); setSelected(s); setOpen(true); }

  function handleSave() {
    if (mode === "edit" && selected) updateMutation.mutate({ id: selected.id, f: form });
    else createMutation.mutate(form);
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">Acordos de nível de serviço</p>
          <h1 className="text-4xl font-bold font-serif-display">SLAs</h1>
        </div>
        <Button className="gap-2" onClick={openNew}><PlusIcon className="h-4 w-4" /> Novo SLA</Button>
      </div>

      <Card className="border-border/60 bg-card/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wider">Nome</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Resposta</TableHead>
              <TableHead className="text-xs uppercase tracking-wider">Resolução</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-12"><CircleNotchIcon className="h-5 w-5 animate-spin inline mr-2" />Carregando...</TableCell></TableRow>}
            {data?.map((s) => (
              <TableRow key={s.id} className="border-border/40 hover:bg-secondary/30 cursor-pointer" onClick={() => openView(s)}>
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell><span className="font-mono text-sm">{s.responseTimeHours}h</span></TableCell>
                <TableCell><span className="font-mono text-sm">{s.resolutionTimeHours}h</span></TableCell>
              </TableRow>
            ))}
            {data && data.length === 0 && <TableRow><TableCell colSpan={3} className="py-16">
              <div className="flex flex-col items-center gap-3 text-muted-foreground">
                <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center"><ClockIcon className="h-5 w-5" /></div>
                <p className="text-sm">Nenhum SLA ainda.</p>
              </div>
            </TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-border/60">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl">
              {mode === "new" ? "Novo SLA" : mode === "edit" ? "Editar SLA" : selected?.name}
            </DialogTitle>
          </DialogHeader>
          <SlaForm values={form} onChange={mode !== "view" ? setField : undefined} readOnly={mode === "view"} />
          <DialogFooter className="gap-2 flex-wrap">
            {mode === "view" && <Button variant="outline" onClick={() => setMode("edit")}>Editar</Button>}
            {mode === "view" && <Button variant="outline" onClick={() => { setMode("new"); setSelected(null); }} disabled={isPending}>Novo</Button>}
            {(mode === "edit" || mode === "new") && (
              <>
                <Button variant="outline" onClick={() => mode === "edit" ? setMode("view") : setOpen(false)}>Cancelar</Button>
                {mode === "edit" && <Button variant="outline" onClick={() => { createMutation.mutate(form); }} disabled={!form.name || isPending}>Novo</Button>}
                <Button onClick={handleSave} disabled={!form.name || isPending}>
                  {isPending ? <><CircleNotchIcon className="h-4 w-4 animate-spin mr-2" />Salvando...</> : "Salvar"}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
