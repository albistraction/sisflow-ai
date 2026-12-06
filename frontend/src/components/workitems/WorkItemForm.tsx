import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, ExternalLink, Loader2, Pencil } from "lucide-react";
import { api, type Priority, type Ticket, type TicketType } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { useToast } from "@/hooks/use-toast";
import { TicketGitLink, TicketPlayButton } from "@/components/ai/TicketAiPanel";
import { Avatar, KINDS, KIND_META, PRIORITY_LABEL, StateDot, displayId, kindOf } from "./workItemMeta";

const NONE = "__none";
const fieldTrigger = "h-8 w-full justify-start gap-2 [&>span]:flex [&>span]:items-center [&>span]:gap-2 border-transparent bg-transparent px-1.5 text-sm shadow-none hover:border-border focus:border-[#0078d4] [&>svg:last-child]:ml-auto [&>svg:last-child]:opacity-0 hover:[&>svg:last-child]:opacity-50";

function usePatch(ticket: Ticket) {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patchWorkItem(ticket.id, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ticket", ticket.id] });
      qc.invalidateQueries({ queryKey: ["board-query"] });
      qc.invalidateQueries({ queryKey: ["audit", ticket.id] });
    },
    onError: (e: Error) => toast({ title: "Não foi possível salvar", description: e.message.includes("409") ? "O limite de trabalho da coluna foi atingido." : e.message, variant: "destructive" }),
  });
}

/** Fields that only the classic ticket update accepts (customer, SLA, ticket type). */
function useClassicUpdate(ticket: Ticket) {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (over: { customerId?: string; slaId?: string; type?: TicketType }) => api.updateTicket(ticket.id, {
      title: ticket.title, description: ticket.description, statusId: ticket.status.id, priority: ticket.priority, type: ticket.type,
      customerId: ticket.customer?.id ?? "", slaId: ticket.sla?.id ?? "", ...over,
    }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ticket", ticket.id] }),
    onError: (e: Error) => toast({ title: "Não foi possível salvar", description: e.message, variant: "destructive" }),
  });
}

/** Work item header in the Azure Boards layout: type band, id + title, then assignee / state / area / iteration. */
export function WorkItemHeader({ ticket, onTransfer, onEditAll }: { ticket: Ticket; onTransfer: () => void; onEditAll: () => void }) {
  const meta = kindOf(ticket);
  const Icon = meta.icon;
  const patch = usePatch(ticket);
  const [title, setTitle] = useState(ticket.title);
  useEffect(() => setTitle(ticket.title), [ticket.title]);

  const { data: statuses = [] } = useQuery({ queryKey: ["ticket-statuses"], queryFn: api.listTicketStatuses });
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.listProjects });
  const { data: sprints = [] } = useQuery({ queryKey: ["sprints"], queryFn: api.listSprints });
  const { data: users = [] } = useQuery({ queryKey: ["admin-users"], queryFn: api.listUsers, retry: false, staleTime: 300_000 });
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: api.getMe, staleTime: 300_000 });

  const people = new Map<string, string>();
  if (ticket.assignedTo) people.set(ticket.assignedTo.id, ticket.assignedTo.name);
  if (me) people.set(me.id, me.name);
  for (const u of users) if (u?.id && u?.name && u.userType !== "end_user") people.set(u.id, u.name);
  const flow = statuses.filter((s) => !s.team || s.team.id === ticket.team?.id).sort((a, b) => a.sortOrder - b.sortOrder);
  const projectSprints = sprints.filter((s) => !ticket.project || !s.project || s.project.id === ticket.project.id);

  const saveTitle = () => {
    const t = title.trim();
    if (!t) return setTitle(ticket.title);
    if (t !== ticket.title) patch.mutate({ title: t });
  };

  return (
    <div className="rounded-sm border bg-card shadow-sm" style={{ borderTop: `4px solid ${meta.color}` }}>
      <div className="px-4 pt-2.5">
        <div className="flex items-center gap-2 text-xs">
          <Icon className="h-4 w-4" style={{ color: meta.color }} />
          <span className="font-semibold uppercase tracking-wide">{meta.label}</span>
          <span className="font-semibold">{displayId(ticket)}</span>
          {ticket.externalSource === "ADO" && <span className="text-muted-foreground">· SF-{ticket.code}</span>}
          {patch.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
          <div className="ml-auto flex items-center gap-1">
            {ticket.externalSource === "ADO" && ticket.externalUrl && (
              <Button asChild variant="ghost" size="sm" className="h-7 gap-1.5 text-xs">
                <a href={ticket.externalUrl} target="_blank" rel="noreferrer" title={ticket.externalSyncedAt ? `Sincronizado em ${new Date(ticket.externalSyncedAt).toLocaleString("pt-BR")}` : undefined}><ExternalLink className="h-3.5 w-3.5" />Abrir no Azure DevOps</a>
              </Button>
            )}
            <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-xs" onClick={onTransfer}><ArrowRightLeft className="h-3.5 w-3.5" />Transferir</Button>
            <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-xs" onClick={onEditAll}><Pencil className="h-3.5 w-3.5" />Editar ficha</Button>
            <TicketPlayButton ticketId={ticket.id} title={ticket.title} />
          </div>
        </div>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setTitle(ticket.title); (e.target as HTMLInputElement).blur(); } }}
          aria-label="Título" className="-mx-1.5 mt-1 h-auto border-transparent bg-transparent px-1.5 py-1 text-xl font-semibold shadow-none md:text-xl hover:border-border focus-visible:border-[#0078d4] focus-visible:ring-0" />
      </div>

      <div className="mt-1 grid grid-cols-1 gap-x-6 gap-y-1 border-t px-4 py-2 sm:grid-cols-2 lg:grid-cols-4">
        <HeaderField label="Responsável">
          <Select value={ticket.assignedTo?.id ?? NONE} onValueChange={(v) => patch.mutate(v === NONE ? { clearAssignee: true } : { assignedToId: v })}>
            <SelectTrigger className={fieldTrigger}><span className="flex min-w-0 items-center gap-2"><Avatar name={ticket.assignedTo?.name} size={22} /><span className="truncate">{ticket.assignedTo?.name ?? "Não atribuído"}</span></span></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Não atribuído</SelectItem>
              {[...people].map(([id, name]) => <SelectItem key={id} value={id}><span className="flex items-center gap-2"><Avatar name={name} size={18} />{name}{me?.id === id ? " (eu)" : ""}</span></SelectItem>)}
            </SelectContent>
          </Select>
        </HeaderField>
        <HeaderField label="Estado">
          <Select value={ticket.status?.id} onValueChange={(v) => patch.mutate({ statusId: v })}>
            <SelectTrigger className={fieldTrigger}><span className="flex items-center gap-2"><StateDot color={ticket.status?.color} />{ticket.status?.name}</span></SelectTrigger>
            <SelectContent>{flow.map((s) => <SelectItem key={s.id} value={s.id}><span className="flex items-center gap-2"><StateDot color={s.color} />{s.name}</span></SelectItem>)}</SelectContent>
          </Select>
          {ticket.externalState && ticket.externalState !== ticket.status?.name && <p className="px-1.5 text-[11px] text-muted-foreground">No Azure DevOps: {ticket.externalState}</p>}
        </HeaderField>
        <HeaderField label="Área (projeto)">
          <Select value={ticket.project?.id ?? NONE} onValueChange={(v) => patch.mutate(v === NONE ? { clearProject: true } : { projectId: v })}>
            <SelectTrigger className={fieldTrigger}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={NONE}>Sem projeto</SelectItem>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
          </Select>
        </HeaderField>
        <HeaderField label="Iteração (sprint)">
          <Select value={ticket.sprint?.id ?? NONE} onValueChange={(v) => patch.mutate(v === NONE ? { clearSprint: true } : { sprintId: v })}>
            <SelectTrigger className={fieldTrigger}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={NONE}>Backlog (sem sprint)</SelectItem>{projectSprints.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
          </Select>
        </HeaderField>
      </div>
    </div>
  );
}

function HeaderField({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><p className="px-1.5 text-[11px] text-muted-foreground">{label}</p>{children}</div>;
}

/** "Detalhes" page of the form: rich text on the left (+ discussion), field groups on the right. */
export function WorkItemDetails({ ticket, discussion }: { ticket: Ticket; discussion: ReactNode }) {
  const patch = usePatch(ticket);
  const classic = useClassicUpdate(ticket);
  const { data: customers = [] } = useQuery({ queryKey: ["customers"], queryFn: api.listCustomers });
  const { data: slas = [] } = useQuery({ queryKey: ["slas"], queryFn: api.listSlas });
  const [points, setPoints] = useState(ticket.storyPoints?.toString() ?? "");
  useEffect(() => setPoints(ticket.storyPoints?.toString() ?? ""), [ticket.storyPoints]);
  const isBug = ticket.workItemKind === "BUG" || ticket.workItemKind === "INCIDENT";

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-4">
        <RichField title="Descrição" value={ticket.description} onSave={(v) => patch.mutate({ description: v })} saving={patch.isPending} />
        {isBug && <RichField title="Passos para reproduzir" value={ticket.reproductionSteps} onSave={(v) => patch.mutate({ reproductionSteps: v })} saving={patch.isPending} />}
        <RichField title="Critérios de aceite" value={ticket.acceptanceCriteria} onSave={(v) => patch.mutate({ acceptanceCriteria: v })} saving={patch.isPending} />
        {ticket.resolutionSummary && <RichField title="Resolução" value={ticket.resolutionSummary} onSave={(v) => patch.mutate({ resolutionSummary: v })} saving={patch.isPending} />}
        <Section title="Discussão">{discussion}</Section>
      </div>

      <div className="space-y-4">
        <Section title="Planejamento">
          <SideField label="Story points">
            <Input type="number" min={0} value={points} onChange={(e) => setPoints(e.target.value)} onBlur={() => { const n = points === "" ? null : Number(points); if (n != null && n >= 0 && n !== ticket.storyPoints) patch.mutate({ storyPoints: n }); }} className="h-8" />
          </SideField>
          <SideField label="Prioridade">
            <Select value={ticket.priority} onValueChange={(v) => patch.mutate({ priority: v as Priority })}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(PRIORITY_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </SideField>
          <SideField label="Tipo de item">
            <Select value={ticket.workItemKind ?? "TASK"} onValueChange={(v) => patch.mutate({ workItemKind: v })}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>{KINDS.map((k) => { const M = KIND_META[k]; return <SelectItem key={k} value={k}><span className="flex items-center gap-2"><M.icon className="h-3.5 w-3.5" style={{ color: M.color }} />{M.label}</span></SelectItem>; })}</SelectContent>
            </Select>
          </SideField>
          <SideField label="Entrega">
            <Input type="date" value={ticket.dueDate?.slice(0, 10) ?? ""} onChange={(e) => e.target.value && patch.mutate({ dueDate: e.target.value })} className="h-8" />
          </SideField>
        </Section>

        <Section title="Classificação">
          <SideField label="Cliente">
            <Select value={ticket.customer?.id ?? ""} onValueChange={(v) => classic.mutate({ customerId: v })}>
              <SelectTrigger className="h-8"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>{customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </SideField>
          <SideField label="SLA">
            <Select value={ticket.sla?.id ?? ""} onValueChange={(v) => classic.mutate({ slaId: v })}>
              <SelectTrigger className="h-8"><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>{slas.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
            </Select>
          </SideField>
          <SideField label="Categoria">
            <Select value={ticket.type} onValueChange={(v) => classic.mutate({ type: v as TicketType })}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="bug">Bug</SelectItem><SelectItem value="support">Suporte</SelectItem><SelectItem value="improvement">Melhoria</SelectItem></SelectContent>
            </Select>
          </SideField>
          {ticket.group && <ReadField label="Grupo" value={ticket.group.name} />}
          {ticket.team && <ReadField label="Time" value={ticket.team.name} />}
        </Section>

        <Section title="Desenvolvimento">
          <div className="-mt-2"><TicketGitLink ticketId={ticket.id} branch={ticket.sourceBranch} pullRequestUrl={ticket.githubPullRequestUrl} /></div>
          {ticket.externalSource === "ADO" && ticket.externalUrl && (
            <a href={ticket.externalUrl} target="_blank" rel="noreferrer" className="mt-2 flex items-center gap-1.5 text-xs text-[#0078d4] hover:underline">
              <ExternalLink className="h-3.5 w-3.5" />Item #{ticket.externalId} no Azure DevOps{ticket.externalState ? ` · ${ticket.externalState}` : ""}
            </a>
          )}
        </Section>

        {(ticket.parent || !!ticket.labels?.length) && (
          <Section title="Trabalho relacionado">
            {ticket.parent && <p className="flex items-center gap-1.5 text-xs"><span className="text-muted-foreground">Pai:</span><span className="font-semibold">{displayId(ticket.parent)}</span><span className="truncate">{ticket.parent.title}</span></p>}
            {!!ticket.labels?.length && <div className="mt-2 flex flex-wrap gap-1">{ticket.labels.map((l) => <span key={l.id} className="rounded-sm bg-[#eaeaea] px-1.5 py-px text-[11px] dark:bg-muted">{l.name}</span>)}</div>}
          </Section>
        )}

        <Section title="Detalhes">
          <ReadField label="Criado por" value={ticket.createdBy?.name ?? "—"} />
          <ReadField label="Criado em" value={ticket.createdAt ? new Date(ticket.createdAt).toLocaleString("pt-BR") : "—"} />
          {ticket.updatedAt && <ReadField label="Alterado em" value={new Date(ticket.updatedAt).toLocaleString("pt-BR")} />}
          {ticket.closedAt && <ReadField label="Fechado em" value={new Date(ticket.closedAt).toLocaleString("pt-BR")} />}
        </Section>
      </div>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 border-b pb-1 text-sm font-semibold">{title}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function SideField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-2 text-xs"><span className="text-muted-foreground">{label}</span>{children}</label>;
}

function ReadField({ label, value }: { label: string; value: string }) {
  return <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2 text-xs"><span className="text-muted-foreground">{label}</span><span className="truncate">{value}</span></div>;
}

function RichField({ title, value, onSave, saving }: { title: string; value?: string; onSave: (v: string) => void; saving: boolean }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  return (
    <Section title={title}>
      {editing ? (
        <div className="space-y-2">
          <MarkdownEditor value={draft} onChange={setDraft} rows={6} />
          <div className="flex gap-2">
            <Button size="sm" className="h-7" disabled={saving} onClick={() => { onSave(draft); setEditing(false); }}>Salvar</Button>
            <Button size="sm" variant="ghost" className="h-7" onClick={() => { setDraft(value ?? ""); setEditing(false); }}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <div role="button" tabIndex={0} onClick={() => { setDraft(value ?? ""); setEditing(true); }} onKeyDown={(e) => { if (e.key === "Enter") { setDraft(value ?? ""); setEditing(true); } }}
          className="cursor-text rounded-sm border border-transparent px-1 hover:border-border" title="Clique para editar">
          {value?.trim() ? <MarkdownEditor key={value} value={value} readOnly /> : <p className="py-2 text-sm text-muted-foreground">Clique para adicionar.</p>}
        </div>
      )}
    </Section>
  );
}
