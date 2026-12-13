import { useEffect, useState } from "react";
import { DEFAULT_MACHINE, MachinePicker, machineFields, type MachineChoice } from "./MachinePicker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { CircleNotchIcon, FolderSimpleIcon, PlayIcon, WarningIcon } from "@phosphor-icons/react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { aiApi, errorMessage, PROVIDER_LABEL, type StartRunInput } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const NONE = "__none";
const LEGACY = "__legacy";

/** "Play" a card: choose the workflow; the repository comes from the card's project (overridable). */
export function PlayDialog({ open, onOpenChange, source, title }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: { ticketId: string } | { adoConnectionId: string; adoWorkItemId: number };
  title: string;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: workflows = [] } = useQuery({ queryKey: ["ai-workflows"], queryFn: aiApi.workflows, enabled: open });
  const { data: connections = [] } = useQuery({ queryKey: ["ai-ado"], queryFn: aiApi.adoConnections, enabled: open });
  const isTicket = "ticketId" in source;
  const { data: preview, isLoading: previewLoading } = useQuery({
    queryKey: ["ai-preview", isTicket ? source.ticketId : source.adoConnectionId],
    queryFn: () => aiApi.preview(source), enabled: open,
  });
  const [repositoryId, setRepositoryId] = useState("");
  useEffect(() => {
    if (preview && !repositoryId) setRepositoryId(preview.defaultRepositoryId ?? (preview.repositories.length ? preview.repositories[0].id : LEGACY));
  }, [preview, repositoryId]);
  const chosenRepo = preview?.repositories.find((r) => r.id === repositoryId);
  const [workflowId, setWorkflowId] = useState("");
  const [adoConnectionId, setAdoConnectionId] = useState(isTicket ? NONE : source.adoConnectionId);
  const [repository, setRepository] = useState("");
  const [baseBranch, setBaseBranch] = useState("");
  const [extra, setExtra] = useState("");
  const [machine, setMachine] = useState<MachineChoice>(DEFAULT_MACHINE);

  useEffect(() => {
    if (!workflowId && workflows.length) setWorkflowId((workflows.find((w) => w.isDefault) ?? workflows[0]).id);
  }, [workflows, workflowId]);
  const connection = connections.find((c) => c.id === adoConnectionId);
  useEffect(() => {
    if (connection && repositoryId === LEGACY) { setRepository((r) => r || connection.defaultRepository || ""); setBaseBranch((b) => b || connection.defaultTargetBranch || ""); }
  }, [connection, repositoryId]);

  const selected = workflows.find((w) => w.id === workflowId);
  const start = useMutation({
    mutationFn: () => {
      const legacy = repositoryId === LEGACY || !repositoryId;
      const body: StartRunInput = {
        workflowId, extraInstructions: extra || undefined, baseBranch: baseBranch || undefined,
        repositoryId: legacy ? undefined : repositoryId, repository: legacy ? repository || undefined : undefined,
        ...machineFields(machine),
      };
      if (isTicket) Object.assign(body, { ticketId: source.ticketId, adoConnectionId: adoConnectionId === NONE ? undefined : adoConnectionId });
      else Object.assign(body, { adoConnectionId: source.adoConnectionId, adoWorkItemId: source.adoWorkItemId });
      return aiApi.start(body);
    },
    onSuccess: (run) => {
      qc.invalidateQueries({ queryKey: ["ai-runs"] });
      onOpenChange(false);
      toast.success(`${run.itemKey} na fila`, { description: "O monitor do seu runner vai assumir em instantes.", action: { label: "Acompanhar", onClick: () => navigate(`/app/ai/runs/${run.id}`) } });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><PlayIcon className="h-4 w-4 text-primary" />Desenvolver com IA</DialogTitle>
          <DialogDescription className="line-clamp-2">{title}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Workflow</Label>
            <Select value={workflowId} onValueChange={setWorkflowId}>
              <SelectTrigger><SelectValue placeholder="Carregando…" /></SelectTrigger>
              <SelectContent>{workflows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}{w.isDefault ? " · padrão" : ""}</SelectItem>)}</SelectContent>
            </Select>
            {selected && (
              <ol className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                {selected.steps.map((s, i) => <li key={i} className="rounded border bg-secondary/50 px-1.5 py-0.5">{i + 1}. {s.name}</li>)}
              </ol>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>Repositório</Label>
            {previewLoading ? <p className="text-sm text-muted-foreground">Resolvendo o projeto do card…</p> : (
              <>
                {preview?.projectName && <p className="text-xs text-muted-foreground">Projeto {preview.projectName}{preview.customerName ? ` · cliente ${preview.customerName}` : ""}</p>}
                {!!preview?.repositories.length && (
                  <Select value={repositoryId} onValueChange={setRepositoryId}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {preview.repositories.map((r) => <SelectItem key={r.id} value={r.id}>{r.fullName} · {PROVIDER_LABEL[r.provider]}{r.isDefault ? " · padrão" : ""}</SelectItem>)}
                      <SelectItem value={LEGACY}>Outro (informar manualmente)</SelectItem>
                    </SelectContent>
                  </Select>
                )}
                {chosenRepo && (
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><FolderSimpleIcon className="h-3.5 w-3.5" />{chosenRepo.slug} · PR {chosenRepo.pullRequestVia === "SERVER" ? "aberto pelo servidor" : "aberto pelo gh do runner"}</p>
                )}
                {preview?.message && (
                  <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                    <WarningIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{preview.message} <Link className="underline" to="/app/ai/settings?tab=repos" onClick={() => onOpenChange(false)}>Configurar repositórios</Link></span>
                  </div>
                )}
              </>
            )}
          </div>
          {repositoryId === LEGACY && (
            <>
              {isTicket && (
                <div className="space-y-1.5">
                  <Label>Conexão Azure DevOps (PR legado)</Label>
                  <Select value={adoConnectionId} onValueChange={setAdoConnectionId}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Nenhuma — PR via gh/az no runner</SelectItem>
                      {connections.map((c) => <SelectItem key={c.id} value={c.id}>{c.name} · {c.projectName}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1.5"><Label>Repositório (nome ou host/owner/repo)</Label><Input value={repository} onChange={(e) => setRepository(e.target.value)} placeholder="github.com/org/repo" /></div>
            </>
          )}
          <MachinePicker value={machine} onChange={setMachine} />
          <div className="space-y-1.5"><Label>Branch base</Label><Input value={baseBranch} onChange={(e) => setBaseBranch(e.target.value)} placeholder={chosenRepo?.defaultBranch ?? "main"} /></div>
          <div className="space-y-1.5">
            <Label>Instruções extras (opcional)</Label>
            <Textarea rows={3} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Ex.: não altere a API pública; use o padrão do módulo X…" />
          </div>
          <Button className="w-full gap-2" disabled={!workflowId || start.isPending} onClick={() => start.mutate()}>
            {start.isPending ? <CircleNotchIcon className="h-4 w-4 animate-spin" /> : <PlayIcon className="h-4 w-4" />}Dar play
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
