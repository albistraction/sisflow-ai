import { useState, useRef } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient, QueryClient } from "@tanstack/react-query";
import { api, Priority, TicketStatus, TicketType, Ticket, uploadFile } from "@/lib/api";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ArrowLeft,
  Loader2,
  Send,
  Clock,
  Trash2,
  Link,
  Unlink,
  ArrowRightLeft,
  Pencil,
  Building2,
  CheckCircle2,
  AlertCircle,
  ArrowRightCircle,
  UserCheck,
  Timer,
  FileText,
  Paperclip,
  XCircle,
  StickyNote,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { useTicketStatuses } from "@/hooks/use-ticket-statuses";
import { WorkItemPlanning } from "@/components/WorkItemPlanning";
import { TicketAiRuns, TicketGitLink, TicketPlayButton } from "@/components/ai/TicketAiPanel";

const priorityClass: Record<Priority, string> = {
  low: "bg-muted text-muted-foreground border-border",
  medium: "bg-info/10 text-info border-info/30",
  high: "bg-warning/10 text-warning border-warning/30",
  critical: "bg-destructive/10 text-destructive border-destructive/30",
};

// ── Audit helpers ─────────────────────────────────────────────────────────────
const auditLabels: Record<string, string> = {
  TICKET_CREATED: "Ticket criado",
  STATUS_CHANGED: "Status alterado",
  PRIORITY_CHANGED: "Prioridade alterada",
  TYPE_CHANGED: "Tipo alterado",
  ASSIGNED_TO_CHANGED: "Atribuição alterada",
  GROUP_CHANGED: "Grupo alterado",
  TRANSFERRED: "Ticket transferido",
  TIME_LOGGED: "Tempo registrado",
  SLA_CHANGED: "SLA alterado",
};

const statusLabels: Record<string, string> = {
  open: "Aberto", in_progress: "Em andamento", waiting_customer: "Aguardando cliente", closed: "Fechado",
};
const priorityLabels: Record<string, string> = {
  low: "Baixa", medium: "Média", high: "Alta", critical: "Crítica",
};
const typeLabels: Record<string, string> = {
  bug: "Bug", support: "Suporte", improvement: "Melhoria",
};

function auditLabel(action: string) { return auditLabels[action] ?? action; }

function auditValueLabel(action: string, value: string) {
  if (action === "STATUS_CHANGED") return statusLabels[value] ?? value;
  if (action === "PRIORITY_CHANGED") return priorityLabels[value] ?? value;
  if (action === "TYPE_CHANGED") return typeLabels[value] ?? value;
  if (action === "TIME_LOGGED") return `${value}h`;
  return value;
}

function auditIcon(action: string) {
  const cls = "h-4 w-4";
  if (action === "TICKET_CREATED") return <FileText className={`${cls} text-primary`} />;
  if (action === "STATUS_CHANGED") return <CheckCircle2 className={`${cls} text-info`} />;
  if (action === "PRIORITY_CHANGED") return <AlertCircle className={`${cls} text-warning`} />;
  if (action === "TRANSFERRED" || action === "ASSIGNED_TO_CHANGED") return <UserCheck className={`${cls} text-success`} />;
  if (action === "TIME_LOGGED") return <Timer className={`${cls} text-muted-foreground`} />;
  return <ArrowRightCircle className={`${cls} text-muted-foreground`} />;
}

// ── CustomerNotesPopover ──────────────────────────────────────────────────────
function CustomerNotesPopover({ notes }: { notes: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5 shrink-0">
          <StickyNote className="h-3.5 w-3.5" />
          Obs. cliente
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 max-h-64 overflow-y-auto" align="end">
        <p className="text-xs text-muted-foreground uppercase tracking-wider mb-2">Observações do cliente</p>
        <div className="prose prose-invert prose-sm max-w-none text-sm text-muted-foreground whitespace-pre-wrap">
          {notes}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ── TicketAttachments component ───────────────────────────────────────────────
function TicketAttachments({ ticketId, qc, toast }: {
  ticketId: string;
  qc: QueryClient;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const { data: attachments, isLoading } = useQuery({
    queryKey: ["attachments", ticketId],
    queryFn: () => api.listAttachments(ticketId),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteAttachment(ticketId, id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["attachments", ticketId] }); toast({ title: "Anexo removido!" }); },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fileUrl = await uploadFile(file, "attachments");
      await api.createAttachment(ticketId, { fileName: file.name, fileUrl, fileSize: file.size, mimeType: file.type });
      qc.invalidateQueries({ queryKey: ["attachments", ticketId] });
      toast({ title: "Anexo enviado!" });
    } catch (err: any) {
      toast({ title: "Erro no upload", description: err.message, variant: "destructive" });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function formatSize(bytes?: number) {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function fileIcon(mime?: string) {
    if (!mime) return "📎";
    if (mime.startsWith("image/")) return "🖼️";
    if (mime.includes("pdf")) return "📄";
    if (mime.includes("zip") || mime.includes("rar")) return "🗜️";
    if (mime.includes("word") || mime.includes("document")) return "📝";
    if (mime.includes("sheet") || mime.includes("excel")) return "📊";
    return "📎";
  }

  return (
    <Card className="border-border/60 bg-card/50">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="font-serif-display text-lg">Anexos</CardTitle>
        <Button variant="outline" size="sm" className="gap-2" disabled={uploading} onClick={() => fileRef.current?.click()}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
          {uploading ? "Enviando..." : "Anexar arquivo"}
        </Button>
        <input ref={fileRef} type="file" className="hidden" onChange={handleUpload} />
      </CardHeader>
      <CardContent className="space-y-2">
        {isLoading && <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</div>}
        {attachments?.length === 0 && <p className="text-sm text-muted-foreground">Nenhum anexo ainda.</p>}
        {attachments?.map((a) => (
          <div key={a.id} className="flex items-center justify-between rounded-lg border border-border/40 bg-secondary/20 px-3 py-2 text-sm">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-lg shrink-0">{fileIcon(a.mimeType)}</span>
              <div className="min-w-0">
                <a href={a.fileUrl} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-primary truncate block">
                  {a.fileName}
                </a>
                <p className="text-xs text-muted-foreground">
                  {formatSize(a.fileSize)} · {a.uploadedBy?.name ?? "—"} · {a.createdAt ? new Date(a.createdAt).toLocaleDateString("pt-BR") : ""}
                </p>
              </div>
            </div>
            <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-destructive/70 hover:text-destructive" onClick={() => deleteMutation.mutate(a.id)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// ── TicketHomologationTab component ───────────────────────────────────────────
function TicketHomologationTab({ ticketId, qc, toast }: {
  ticketId: string;
  qc: QueryClient;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  const [newUserId, setNewUserId] = useState("");
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});

  const { data: homologations, isLoading } = useQuery({
    queryKey: ["homologations", ticketId],
    queryFn: () => api.listHomologations(ticketId),
  });

  const assignMutation = useMutation({
    mutationFn: () => api.assignHomologator(ticketId, newUserId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["homologations", ticketId] }); toast({ title: "Homologador atribuído!" }); setNewUserId(""); },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, status, comment }: { id: string; status: "approved" | "rejected"; comment?: string }) =>
      api.decideHomologation(ticketId, id, status, comment),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["homologations", ticketId] }); toast({ title: "Decisão registrada!" }); },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => api.removeHomologator(ticketId, id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["homologations", ticketId] }); toast({ title: "Homologador removido!" }); },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const statusBadge = (status: string) => {
    if (status === "approved") return <Badge variant="outline" className="bg-success/10 text-success border-success/30">Aprovado</Badge>;
    if (status === "rejected") return <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/30">Rejeitado</Badge>;
    return <Badge variant="outline" className="bg-warning/10 text-warning border-warning/30">Pendente</Badge>;
  };

  return (
    <div className="space-y-4">
      <Card className="border-border/60 bg-card/50">
        <CardHeader>
          <CardTitle className="font-serif-display text-lg">Homologadores</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading && <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</div>}
          {homologations?.length === 0 && <p className="text-sm text-muted-foreground">Nenhum homologador atribuído.</p>}
          {homologations?.map((h) => (
            <div key={h.id} className="rounded-lg border border-border/40 bg-secondary/20 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm">{h.user?.name ?? h.user?.id}</span>
                  {statusBadge(h.status)}
                </div>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive/70 hover:text-destructive" onClick={() => removeMutation.mutate(h.id)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
              {h.comment && <p className="text-xs text-muted-foreground italic">"{h.comment}"</p>}
              {h.status === "pending" && (
                <div className="space-y-2 pt-1 border-t border-border/40">
                  <Input
                    placeholder="Comentário (opcional)"
                    value={commentMap[h.id] ?? ""}
                    onChange={(e) => setCommentMap((m) => ({ ...m, [h.id]: e.target.value }))}
                    className="text-xs h-8"
                  />
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" className="gap-1.5 text-success border-success/30 hover:bg-success/10"
                      onClick={() => decideMutation.mutate({ id: h.id, status: "approved", comment: commentMap[h.id] })}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Aprovar
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10"
                      onClick={() => decideMutation.mutate({ id: h.id, status: "rejected", comment: commentMap[h.id] })}>
                      <XCircle className="h-3.5 w-3.5" /> Rejeitar
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-border/60 bg-card/50">
        <CardHeader>
          <CardTitle className="font-serif-display text-base">Atribuir Homologador</CardTitle>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Input value={newUserId} onChange={(e) => setNewUserId(e.target.value)} placeholder="ID do usuário (UUID)" className="flex-1" />
          <Button size="sm" disabled={!newUserId.trim() || assignMutation.isPending} onClick={() => assignMutation.mutate()} className="gap-2">
            {assignMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserCheck className="h-4 w-4" />}
            Atribuir
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

// ── TicketNotes component ─────────────────────────────────────────────────────
function TicketNotes({ ticket, ticketId, qc, toast }: {
  ticket: Ticket;
  ticketId: string;
  qc: QueryClient;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  const [notes, setNotes] = useState(ticket.privateNotes ?? "");
  const [editing, setEditing] = useState(false);

  const saveMutation = useMutation({
    mutationFn: () => api.updateTicket(ticketId, {
      title: ticket.title,
      description: ticket.description,
      privateNotes: notes,
      statusId: ticket.status?.id ?? "",
      priority: ticket.priority,
      type: ticket.type,
      customerId: ticket.customer?.id ?? "",
      slaId: ticket.sla?.id ?? "",
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket", ticketId] });
      qc.invalidateQueries({ queryKey: ["tickets"] });
      toast({ title: "Notas salvas!" });
      setEditing(false);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  return (
    <Card className="border-border/60 bg-card/50">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="font-serif-display text-lg">Notas Internas</CardTitle>
        {!editing && (
          <Button variant="outline" size="sm" className="gap-2" onClick={() => setEditing(true)}>
            <Pencil className="h-4 w-4" /> Editar
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <MarkdownEditor
          value={notes}
          onChange={setNotes}
          readOnly={!editing}
          placeholder="Notas internas do ticket (visível apenas para agentes)..."
          rows={10}
        />
        {editing && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => { setNotes(ticket.privateNotes ?? ""); setEditing(false); }}>Cancelar</Button>
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Salvando...</> : "Salvar"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── TicketOverview with inline edit ──────────────────────────────────────────
function TicketOverview({ ticket, ticketId, qc, toast, onTransfer, autoEdit = false }: {
  ticket: Ticket;
  ticketId: string;
  qc: QueryClient;
  toast: ReturnType<typeof useToast>["toast"];
  onTransfer: () => void;
  autoEdit?: boolean;
}) {
  const { statuses, getStatusLabel, getStatusClass } = useTicketStatuses();
  const [editing, setEditing] = useState(autoEdit);
  const [title, setTitle] = useState(ticket.title);
  const [code, setCode] = useState<string>(String(ticket.code ?? ""));
  const [codeError, setCodeError] = useState<string | null>(null);
  const [description, setDescription] = useState(ticket.description ?? "");
  const [status, setStatus] = useState<string>(ticket.status?.id ?? "");
  const [priority, setPriority] = useState<Priority>(ticket.priority);
  const [type, setType] = useState<TicketType>(ticket.type);
  const [customerId, setCustomerId] = useState(ticket.customer?.id ?? "");
  const [slaId, setSlaId] = useState(ticket.sla?.id ?? "");

  const { data: customers } = useQuery({ queryKey: ["customers"], queryFn: api.listCustomers });
  const { data: slas } = useQuery({ queryKey: ["slas"], queryFn: api.listSlas });

  const updateMutation = useMutation({
    mutationFn: () => api.updateTicket(ticketId, { title, description, statusId: status, priority, type, customerId, slaId, code: code ? Number(code) : undefined }),    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket", ticketId] });
      qc.invalidateQueries({ queryKey: ["tickets"] });
      toast({ title: "Ticket atualizado!" });
      setEditing(false);
    },
    onError: (e: Error) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const selectedCustomer = customers?.find((c) => c.id === customerId) ?? ticket.customer;

  return (
    <Card className="border-border/60 bg-card/50">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="font-serif-display">Detalhes do Ticket</CardTitle>
        <div className="flex gap-2">
          {!editing && (
            <Button variant="outline" size="sm" className="gap-2" onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> Editar
            </Button>
          )}
          <Button variant="outline" size="sm" className="gap-2" onClick={onTransfer}>
            <ArrowRightLeft className="h-4 w-4" /> Transferir
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {editing ? (
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-4">
              <div className="col-span-3 space-y-1.5">
                <Label>Título</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Código #</Label>
                <div className="relative">
                  <Input
                    value={code}
                    onChange={async (e) => {
                      const val = e.target.value.replace(/\D/g, "");
                      setCode(val);
                      setCodeError(null);
                      if (val && Number(val) !== ticket.code) {
                        const available = await api.checkTicketCode(Number(val), ticketId);
                        if (!available) setCodeError("Código já em uso");
                      }
                    }}
                    className={codeError ? "border-destructive" : ""}
                    placeholder="1001"
                  />
                  {codeError && <p className="text-xs text-destructive mt-1">{codeError}</p>}
                </div>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Descrição</Label>
              <MarkdownEditor value={description} onChange={setDescription} placeholder="Descreva o problema em detalhes..." rows={5} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {statuses?.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                          {s.name}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Prioridade</Label>
                <Select value={priority} onValueChange={(v) => setPriority(v as Priority)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Baixa</SelectItem>
                    <SelectItem value="medium">Média</SelectItem>
                    <SelectItem value="high">Alta</SelectItem>
                    <SelectItem value="critical">Crítica</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Tipo</Label>
                <Select value={type} onValueChange={(v) => setType(v as TicketType)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bug">Bug</SelectItem>
                    <SelectItem value="support">Suporte</SelectItem>
                    <SelectItem value="improvement">Melhoria</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Cliente</Label>
                <Select value={customerId} onValueChange={setCustomerId}>
                  <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>
                    {customers?.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        <div className="flex items-center gap-2">
                          {c.logoUrl && <img src={c.logoUrl} alt="" className="h-4 w-4 rounded object-cover" />}
                          {c.name}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>SLA</Label>
                <Select value={slaId} onValueChange={setSlaId}>
                  <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>
                    {slas?.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditing(false)}>Cancelar</Button>
              <Button onClick={() => updateMutation.mutate()} disabled={!title || !customerId || !slaId || !!codeError || updateMutation.isPending}>
                {updateMutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Salvando...</> : "Salvar"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 text-sm">
            {/* Customer with logo + notes button */}
            <div className="col-span-2 flex items-center gap-3 p-3 rounded-lg bg-secondary/20 border border-border/40">
              <div className="h-10 w-10 rounded-lg border border-border/40 bg-secondary/40 flex items-center justify-center overflow-hidden shrink-0">
                {selectedCustomer?.logoUrl
                  ? <img src={selectedCustomer.logoUrl} alt="" className="h-full w-full object-cover" />
                  : <Building2 className="h-5 w-5 text-muted-foreground/40" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-muted-foreground uppercase tracking-wider">Cliente</p>
                <p className="font-medium">{selectedCustomer?.name ?? "—"}</p>
                {selectedCustomer?.tradeName && <p className="text-xs text-muted-foreground">{selectedCustomer.tradeName}</p>}
              </div>
              {selectedCustomer?.notes && (
                <CustomerNotesPopover notes={selectedCustomer.notes} />
              )}
            </div>
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs uppercase tracking-wider">Código</p>
              <p className="font-mono font-medium">#{ticket.code ?? "—"}</p>
            </div>
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs uppercase tracking-wider">Status</p>
              <Badge variant="outline" style={{ backgroundColor: `${ticket.status.color}20`, color: ticket.status.color, borderColor: `${ticket.status.color}50` }}>{ticket.status.name}</Badge>
            </div>
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs uppercase tracking-wider">Prioridade</p>
              <Badge variant="outline" className={priorityClass[ticket.priority]}>{ticket.priority}</Badge>
            </div>
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs uppercase tracking-wider">Tipo</p>
              <p className="capitalize">{ticket.type}</p>
            </div>
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs uppercase tracking-wider">SLA</p>
              <p>{ticket.sla?.name ?? "—"}</p>
            </div>
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs uppercase tracking-wider">Atribuído a</p>
              <p>{ticket.assignedTo?.name ?? "—"}</p>
            </div>
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs uppercase tracking-wider">Grupo</p>
              <p>{ticket.group?.name ?? "—"}</p>
            </div>
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs uppercase tracking-wider">Criado em</p>
              <p>{ticket.createdAt ? new Date(ticket.createdAt).toLocaleDateString("pt-BR") : "—"}</p>
            </div>
            {ticket.description && (
              <div className="col-span-2 space-y-1">
                <p className="text-muted-foreground text-xs uppercase tracking-wider">Descrição</p>
                <MarkdownEditor value={ticket.description} readOnly />
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function TicketDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const autoEdit = searchParams.get("edit") === "true";
  const qc = useQueryClient();
  const { toast } = useToast();

  // ── Ticket ──────────────────────────────────────────────────────────────────
  const { data: ticket, isLoading: ticketLoading } = useQuery({
    queryKey: ["ticket", id],
    queryFn: () => api.getTicket(id!),
    enabled: !!id,
  });

  // ── Transfer dialog ──────────────────────────────────────────────────────────
  const [transferOpen, setTransferOpen] = useState(false);
  const [targetAgentId, setTargetAgentId] = useState("");
  const [transferReason, setTransferReason] = useState("");

  const transferMutation = useMutation({
    mutationFn: () =>
      api.transferTicket(id!, { targetAgentId, reason: transferReason || undefined }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket", id] });
      toast({ title: "Ticket transferido!" });
      setTransferOpen(false);
      setTargetAgentId("");
      setTransferReason("");
    },
    onError: (e: Error) =>
      toast({ title: "Erro ao transferir", description: e.message, variant: "destructive" }),
  });

  // ── Interactions ─────────────────────────────────────────────────────────────
  const { data: interactions, isLoading: interactionsLoading } = useQuery({
    queryKey: ["interactions", id],
    queryFn: () => api.listInteractions(id!),
    enabled: !!id,
  });

  const [message, setMessage] = useState("");
  const [isInternal, setIsInternal] = useState(false);

  const postInteraction = useMutation({
    mutationFn: () => api.postInteraction(id!, { message, isInternal }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["interactions", id] });
      setMessage("");
    },
    onError: (e: Error) =>
      toast({ title: "Erro ao enviar", description: e.message, variant: "destructive" }),
  });

  // ── Time entries ─────────────────────────────────────────────────────────────
  const { data: timeEntries, isLoading: timeLoading } = useQuery({
    queryKey: ["time-entries", id],
    queryFn: () => api.listTimeEntries(id!),
    enabled: !!id,
  });

  const [logHours, setLogHours] = useState("");
  const [logDesc, setLogDesc] = useState("");

  const logTimeMutation = useMutation({
    mutationFn: () =>
      api.logTime(id!, { hours: parseFloat(logHours), description: logDesc || undefined }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-entries", id] });
      setLogHours("");
      setLogDesc("");
      toast({ title: "Tempo registrado!" });
    },
    onError: (e: Error) =>
      toast({ title: "Erro ao registrar", description: e.message, variant: "destructive" }),
  });

  const deleteTimeMutation = useMutation({
    mutationFn: (entryId: string) => api.deleteTimeEntry(id!, entryId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-entries", id] });
      toast({ title: "Entrada removida!" });
    },
    onError: (e: Error) =>
      toast({ title: "Erro ao remover", description: e.message, variant: "destructive" }),
  });

  // ── Articles ─────────────────────────────────────────────────────────────────
  const { data: articles, isLoading: articlesLoading } = useQuery({
    queryKey: ["ticket-articles", id],
    queryFn: () => api.listTicketArticles(id!),
    enabled: !!id,
  });

  const [linkArticleId, setLinkArticleId] = useState("");

  const linkMutation = useMutation({
    mutationFn: () => api.linkArticle(id!, linkArticleId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket-articles", id] });
      setLinkArticleId("");
      toast({ title: "Artigo vinculado!" });
    },
    onError: (e: Error) =>
      toast({ title: "Erro ao vincular", description: e.message, variant: "destructive" }),
  });

  const unlinkMutation = useMutation({
    mutationFn: (articleId: string) => api.unlinkArticle(id!, articleId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket-articles", id] });
      toast({ title: "Artigo desvinculado!" });
    },
    onError: (e: Error) =>
      toast({ title: "Erro ao desvincular", description: e.message, variant: "destructive" }),
  });

  // ── Audit ─────────────────────────────────────────────────────────────────────
  const { data: auditEvents, isLoading: auditLoading } = useQuery({
    queryKey: ["audit", id],
    queryFn: () => api.listAuditEvents(id!),
    enabled: !!id,
  });

  // ── Render ────────────────────────────────────────────────────────────────────
  if (ticketLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" /> Carregando...
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="max-w-4xl mx-auto space-y-4">
        <Button variant="ghost" onClick={() => navigate("/app/tickets")} className="gap-2">
          <ArrowLeft className="h-4 w-4" /> Voltar para Tickets
        </Button>
        <p className="text-muted-foreground">Ticket não encontrado.</p>
      </div>
    );
  }

  const totalHours = timeEntries?.reduce((sum, e) => sum + e.hours, 0) ?? 0;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <Button
          variant="ghost"
          onClick={() => navigate("/app/tickets")}
          className="gap-2 mb-3 -ml-2 text-muted-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Voltar para Tickets
        </Button>
        <div className="flex items-center gap-3">
          {ticket.code && (
            <span className="font-mono text-sm text-muted-foreground bg-secondary/60 px-2 py-0.5 rounded">
              #{ticket.code}
            </span>
          )}
          <h1 className="text-3xl font-bold font-serif-display">{ticket.title}</h1>
          <div className="ml-auto"><TicketPlayButton ticketId={ticket.id} title={ticket.title} /></div>
        </div>
        <TicketGitLink ticketId={ticket.id} branch={ticket.sourceBranch} pullRequestUrl={ticket.githubPullRequestUrl} />
      </div>

      {/* Tabs */}
      <Tabs defaultValue="overview">
        <TabsList className="mb-4 flex-wrap h-auto gap-1">
          <TabsTrigger value="overview">Visão Geral</TabsTrigger>
          <TabsTrigger value="planning">Planning</TabsTrigger>
          <TabsTrigger value="chat">Chat</TabsTrigger>
          <TabsTrigger value="time">Tempo</TabsTrigger>
          <TabsTrigger value="notes">Notas</TabsTrigger>
          <TabsTrigger value="attachments">Anexos</TabsTrigger>
          <TabsTrigger value="homologation">Homologação</TabsTrigger>
          <TabsTrigger value="docs">Docs</TabsTrigger>
          <TabsTrigger value="audit">Auditoria</TabsTrigger>
          <TabsTrigger value="ai">IA</TabsTrigger>
        </TabsList>
        <TabsContent value="ai"><TicketAiRuns ticketId={ticket.id} /></TabsContent>

        {/* ── Overview ── */}
        <TabsContent value="overview">
          <TicketOverview ticket={ticket} ticketId={id!} qc={qc} toast={toast} onTransfer={() => setTransferOpen(true)} autoEdit={autoEdit} />
        </TabsContent>

        <TabsContent value="planning">
          <WorkItemPlanning ticket={ticket} />
        </TabsContent>

        {/* ── Chat ── */}
        <TabsContent value="chat">
          <Card className="border-border/60 bg-card/50">
            <CardContent className="p-4 space-y-4">
              {/* Message list */}
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {interactionsLoading && (
                  <div className="flex items-center gap-2 text-muted-foreground py-4">
                    <Loader2 className="h-4 w-4 animate-spin" /> Carregando...
                  </div>
                )}
                {interactions?.length === 0 && (
                  <p className="text-muted-foreground text-sm py-4">Nenhuma mensagem ainda.</p>
                )}
                {interactions?.map((i) => (
                  <div
                    key={i.id}
                    className={`rounded-lg p-3 text-sm ${
                      i.isInternal
                        ? "bg-yellow-500/10 border border-yellow-500/20"
                        : "bg-secondary/40"
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium">{i.user?.name ?? "—"}</span>
                      {i.isInternal && (
                        <Badge variant="outline" className="text-xs bg-yellow-500/10 text-yellow-600 border-yellow-500/30">
                          Interno
                        </Badge>
                      )}
                      {!i.isInternal && i.authorType && <Badge variant="outline" className="text-xs">{i.authorType === "CUSTOMER" ? "Cliente" : "Atendimento"}</Badge>}
                      {i.channel && <span className="text-[10px] uppercase text-muted-foreground">{i.channel}</span>}
                      <span className="text-xs text-muted-foreground ml-auto">
                        {i.createdAt ? new Date(i.createdAt).toLocaleString("pt-BR") : ""}
                      </span>
                    </div>
                    <p className="text-muted-foreground">{i.message}</p>
                  </div>
                ))}
              </div>

              {/* Compose */}
              <div className="border-t border-border/60 pt-4 space-y-2">
                <Textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={isInternal ? "Nota visível somente para sua equipe..." : "Resposta que o cliente receberá..."}
                  rows={3}
                />
                <div className="flex items-center gap-2">
                  <Button
                    variant={isInternal ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => setIsInternal(!isInternal)}
                  >
                    {isInternal ? "Nota interna" : "Responder cliente"}
                  </Button>
                  <Button
                    size="sm"
                    className="gap-2 ml-auto"
                    disabled={!message.trim() || postInteraction.isPending}
                    onClick={() => postInteraction.mutate()}
                  >
                    {postInteraction.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Enviar
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Time ── */}
        <TabsContent value="time">
          <div className="space-y-4">
            <Card className="border-border/60 bg-card/50">
              <CardHeader>
                <CardTitle className="font-serif-display text-lg flex items-center gap-2">
                  <Clock className="h-5 w-5" />
                  Total: {totalHours.toFixed(1)}h
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {timeLoading && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Carregando...
                  </div>
                )}
                {timeEntries?.length === 0 && (
                  <p className="text-muted-foreground text-sm">Nenhum registro de tempo.</p>
                )}
                {timeEntries?.map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between rounded-lg bg-secondary/30 px-3 py-2 text-sm"
                  >
                    <div>
                      <span className="font-medium">{e.user?.name ?? "—"}</span>
                      <span className="text-muted-foreground mx-2">·</span>
                      <span className="font-mono">{e.hours}h</span>
                      {e.description && (
                        <span className="text-muted-foreground ml-2">{e.description}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <span className="text-xs">
                        {e.createdAt ? new Date(e.createdAt).toLocaleDateString("pt-BR") : ""}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive/70 hover:text-destructive"
                        onClick={() => deleteTimeMutation.mutate(e.id)}
                        disabled={deleteTimeMutation.isPending}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Log time form */}
            <Card className="border-border/60 bg-card/50">
              <CardHeader>
                <CardTitle className="font-serif-display text-base">Registrar Tempo</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Horas</Label>
                    <Input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={logHours}
                      onChange={(e) => setLogHours(e.target.value)}
                      placeholder="1.5"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Descrição (opcional)</Label>
                    <Input
                      value={logDesc}
                      onChange={(e) => setLogDesc(e.target.value)}
                      placeholder="O que foi feito..."
                    />
                  </div>
                </div>
                <Button
                  size="sm"
                  disabled={!logHours || parseFloat(logHours) <= 0 || logTimeMutation.isPending}
                  onClick={() => logTimeMutation.mutate()}
                  className="gap-2"
                >
                  {logTimeMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Registrar
                </Button>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* ── Notes ── */}
        <TabsContent value="notes">
          <TicketNotes ticket={ticket} ticketId={id!} qc={qc} toast={toast} />
        </TabsContent>

        {/* ── Attachments ── */}
        <TabsContent value="attachments">
          <TicketAttachments ticketId={id!} qc={qc} toast={toast} />
        </TabsContent>

        {/* ── Homologation ── */}
        <TabsContent value="homologation">
          <TicketHomologationTab ticketId={id!} qc={qc} toast={toast} />
        </TabsContent>

        {/* ── Docs ── */}
        <TabsContent value="docs">          <div className="space-y-4">
            <Card className="border-border/60 bg-card/50">
              <CardHeader>
                <CardTitle className="font-serif-display text-lg">Artigos Vinculados</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {articlesLoading && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Carregando...
                  </div>
                )}
                {articles?.length === 0 && (
                  <p className="text-muted-foreground text-sm">Nenhum artigo vinculado.</p>
                )}
                {articles?.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-lg bg-secondary/30 px-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{a.title}</span>
                      <Badge
                        variant="outline"
                        className={
                          a.isPublished
                            ? "bg-success/10 text-success border-success/30 text-xs"
                            : "bg-muted text-muted-foreground text-xs"
                        }
                      >
                        {a.isPublished ? "Publicado" : "Rascunho"}
                      </Badge>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive/70 hover:text-destructive"
                      onClick={() => unlinkMutation.mutate(a.id)}
                      disabled={unlinkMutation.isPending}
                    >
                      <Unlink className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Link article */}
            <Card className="border-border/60 bg-card/50">
              <CardHeader>
                <CardTitle className="font-serif-display text-base">Vincular Artigo</CardTitle>
              </CardHeader>
              <CardContent className="flex gap-2">
                <Input
                  value={linkArticleId}
                  onChange={(e) => setLinkArticleId(e.target.value)}
                  placeholder="ID do artigo (UUID)"
                  className="flex-1"
                />
                <Button
                  size="sm"
                  disabled={!linkArticleId.trim() || linkMutation.isPending}
                  onClick={() => linkMutation.mutate()}
                  className="gap-2"
                >
                  {linkMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Link className="h-4 w-4" />
                  )}
                  Vincular
                </Button>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* ── Audit ── */}
        <TabsContent value="audit">
          <Card className="border-border/60 bg-card/50">
            <CardHeader>
              <CardTitle className="font-serif-display text-lg">Histórico de Auditoria</CardTitle>
            </CardHeader>
            <CardContent>
              {auditLoading && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Carregando...
                </div>
              )}
              {auditEvents?.length === 0 && (
                <p className="text-muted-foreground text-sm">Nenhum evento de auditoria.</p>
              )}
              <div className="space-y-0">
                {auditEvents?.map((ev, idx) => (
                  <div key={ev.id} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <div className="mt-1.5 shrink-0">{auditIcon(ev.action)}</div>
                      {idx < (auditEvents?.length ?? 0) - 1 && (
                        <div className="w-px flex-1 bg-border/60 my-1" />
                      )}
                    </div>
                    <div className="pb-4 text-sm">
                      <p className="font-medium">{auditLabel(ev.action)}</p>
                      {(ev.oldValue || ev.newValue) && (
                        <p className="text-muted-foreground text-xs mt-0.5">
                          {ev.oldValue && <span className="line-through mr-1 text-destructive/70">{auditValueLabel(ev.action, ev.oldValue)}</span>}
                          {ev.oldValue && ev.newValue && <span className="mx-1">→</span>}
                          {ev.newValue && <span className="text-success">{auditValueLabel(ev.action, ev.newValue)}</span>}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground mt-0.5">
                        <span className="font-medium">{ev.actor?.name ?? "Sistema"}</span>
                        {" · "}
                        {ev.createdAt ? new Date(ev.createdAt).toLocaleString("pt-BR") : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Transfer Dialog */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className="border-border/60">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-xl">Transferir Ticket</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>ID do Agente de Destino</Label>
              <Input
                value={targetAgentId}
                onChange={(e) => setTargetAgentId(e.target.value)}
                placeholder="UUID do agente"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Motivo (opcional)</Label>
              <Textarea
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                placeholder="Motivo da transferência..."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferOpen(false)}>
              Cancelar
            </Button>
            <Button
              disabled={!targetAgentId.trim() || transferMutation.isPending}
              onClick={() => transferMutation.mutate()}
            >
              {transferMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Transferir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
