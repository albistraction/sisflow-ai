import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowSquareOutIcon, ArrowsLeftRightIcon, CaretRightIcon, CircleNotchIcon, DotsThreeIcon, PaperPlaneRightIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { api, type Priority, type Ticket, type TicketType } from "@/lib/api";
import { aiApi } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { TicketGitLink, TicketPlayButton } from "@/components/ai/TicketAiPanel";
import { Avatar, KINDS, KIND_META, PRIORITY_LABEL, StateDot, adoTags, assigneeName, displayId, kindOf } from "./workItemMeta";
import { AdoFieldsSection, DevelopmentLinks, RelatedWork, adoRichFields, isAdo, layoutGroups, useAdoFieldDefs, useAdoLayout, useAdoUpdate } from "./AdoPanels";
import { RichText } from "./RichText";
import { Field, Group, QUIET, QUIET_SELECT } from "./fields";

const NONE = "__none";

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

/** Type and id, the title, then one strip with who has it, where it is in the flow, and where it belongs. */
export function WorkItemHeader({ ticket, onTransfer, onEditAll }: { ticket: Ticket; onTransfer: () => void; onEditAll: () => void }) {
  const meta = kindOf(ticket);
  const Icon = meta.icon;
  const patch = usePatch(ticket);
  const ado = isAdo(ticket);
  const adoUpdate = useAdoUpdate(ticket);
  const fields = ticket.externalFields ?? {};
  const tags = adoTags(ticket);
  const [title, setTitle] = useState(ticket.title);
  useEffect(() => setTitle(ticket.title), [ticket.title]);

  const { data: statuses = [] } = useQuery({ queryKey: ["ticket-statuses"], queryFn: api.listTicketStatuses });
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: api.listProjects });
  const { data: sprints = [] } = useQuery({ queryKey: ["sprints"], queryFn: api.listSprints });
  const { data: users = [] } = useQuery({ queryKey: ["admin-users"], queryFn: api.listUsers, retry: false, staleTime: 300_000, enabled: !ado });
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: api.getMe, staleTime: 300_000 });
  const { data: adoStates = [] } = useQuery({ queryKey: ["ado-states", ticket.id, ticket.externalType], queryFn: () => aiApi.adoItemStates(ticket.id), enabled: ado, staleTime: 600_000, retry: false });
  const { data: adoPeople = [] } = useQuery({ queryKey: ["ado-people", ticket.id], queryFn: () => aiApi.adoItemPeople(ticket.id), enabled: ado, staleTime: 300_000, retry: false });

  const people = new Map<string, string>();
  if (ticket.assignedTo) people.set(ticket.assignedTo.id, ticket.assignedTo.name);
  if (me) people.set(me.id, me.name);
  for (const u of users) if (u?.id && u?.name && u.userType !== "end_user") people.set(u.id, u.name);
  const flow = statuses.filter((s) => !s.team || s.team.id === ticket.team?.id).sort((a, b) => a.sortOrder - b.sortOrder);
  const projectSprints = sprints.filter((s) => !ticket.project || !s.project || s.project.id === ticket.project.id);
  const who = assigneeName(ticket);
  const adoOptions = !who || adoPeople.some((p) => p.name === who) ? adoPeople : [{ name: who, email: ticket.externalAssigneeEmail }, ...adoPeople];
  const stateDiffers = ado && ticket.externalState && ticket.externalState.toLowerCase() !== ticket.status?.name?.toLowerCase();
  const areaPath = typeof fields["System.AreaPath"] === "string" ? String(fields["System.AreaPath"]) : undefined;
  const iterationPath = typeof fields["System.IterationPath"] === "string" ? String(fields["System.IterationPath"]) : undefined;
  const busy = patch.isPending || adoUpdate.isPending;

  const saveTitle = () => {
    const t = title.trim();
    if (!t) return setTitle(ticket.title);
    if (t === ticket.title) return;
    if (ado) adoUpdate.mutate({ "System.Title": t }); else patch.mutate({ title: t });
  };
  const assigneeTrigger = (
    <SelectTrigger className={`${QUIET_SELECT} w-auto max-w-[240px]`} aria-label="Responsável">
      <span><Avatar name={who} size={20} /><span className={`truncate ${who ? "" : "text-muted-foreground"}`}>{who ?? "Sem responsável"}</span></span>
    </SelectTrigger>
  );

  return (
    <header className="border-l-[5px] pl-4" style={{ borderLeftColor: meta.color }}>
      <div className="flex items-center gap-2 text-[13px]">
        <Icon className="h-4 w-4 shrink-0" style={{ color: meta.color }} />
        <span className="text-muted-foreground">{ado ? ticket.externalType ?? meta.label : meta.label}</span>
        <span className="font-semibold tabular-nums">{displayId(ticket)}</span>
        {busy && <CircleNotchIcon className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-label="Salvando" />}
        <div className="ml-auto flex items-center gap-1">
          {ado && ticket.externalUrl && (
            <Button asChild variant="ghost" size="sm" className="h-8 gap-1.5 text-[13px] font-normal text-muted-foreground hover:text-foreground">
              <a href={ticket.externalUrl} target="_blank" rel="noreferrer" title={ticket.externalSyncedAt ? `Sincronizado em ${new Date(ticket.externalSyncedAt).toLocaleString("pt-BR")}` : undefined}>Azure DevOps<ArrowSquareOutIcon className="h-3.5 w-3.5" /></a>
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Mais ações"><DotsThreeIcon className="h-4 w-4" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={onEditAll}><PencilSimpleIcon className="mr-2 h-4 w-4" />Editar ficha completa</DropdownMenuItem>
              <DropdownMenuItem onClick={onTransfer}><ArrowsLeftRightIcon className="mr-2 h-4 w-4" />Transferir</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <TicketPlayButton ticketId={ticket.id} title={ticket.title} />
        </div>
      </div>

      <textarea value={title} rows={1} aria-label="Título" onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))} onBlur={saveTitle}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } if (e.key === "Escape") { setTitle(ticket.title); e.currentTarget.blur(); } }}
        className="-ml-1.5 mt-0.5 block w-full resize-none rounded-sm border border-transparent bg-transparent px-1.5 py-0.5 text-[22px] font-semibold leading-snug outline-none [field-sizing:content] hover:border-border focus:border-primary" />

      <div className="-ml-1.5 mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5">
        {ado ? (
          <Select value={who ?? NONE} onValueChange={(v) => adoUpdate.mutate({ "System.AssignedTo": v === NONE ? "" : adoPeople.find((p) => p.name === v)?.email ?? v })}>
            {assigneeTrigger}
            <SelectContent>
              <SelectItem value={NONE}>Sem responsável</SelectItem>
              {adoOptions.map((p) => <SelectItem key={p.name} value={p.name}><span className="flex items-center gap-2"><Avatar name={p.name} size={18} />{p.name}</span></SelectItem>)}
            </SelectContent>
          </Select>
        ) : (
          <Select value={ticket.assignedTo?.id ?? NONE} onValueChange={(v) => patch.mutate(v === NONE ? { clearAssignee: true } : { assignedToId: v })}>
            {assigneeTrigger}
            <SelectContent>
              <SelectItem value={NONE}>Sem responsável</SelectItem>
              {[...people].map(([id, name]) => <SelectItem key={id} value={id}><span className="flex items-center gap-2"><Avatar name={name} size={18} />{name}{me?.id === id ? " (eu)" : ""}</span></SelectItem>)}
            </SelectContent>
          </Select>
        )}

        {ado && adoStates.length > 0 ? (
          <Select value={ticket.externalState ?? ""} onValueChange={(v) => adoUpdate.mutate({ "System.State": v })}>
            <SelectTrigger className={`${QUIET_SELECT} w-auto`} aria-label="Estado">
              <span><StateDot color={adoColor(adoStates.find((x) => x.name === ticket.externalState)?.color) ?? ticket.status?.color} />{ticket.externalState}</span>
            </SelectTrigger>
            <SelectContent>{adoStates.map((x) => <SelectItem key={x.name} value={x.name}><span className="flex items-center gap-2"><StateDot color={adoColor(x.color)} />{x.name}</span></SelectItem>)}</SelectContent>
          </Select>
        ) : (
          <Select value={ticket.status?.id} onValueChange={(v) => patch.mutate({ statusId: v })}>
            <SelectTrigger className={`${QUIET_SELECT} w-auto`} aria-label="Estado" title={stateDiffers ? `No Azure DevOps este item está em "${ticket.externalState}"` : undefined}>
              <span><StateDot color={ticket.status?.color} />{ticket.status?.name}{stateDiffers && <span className="text-muted-foreground">({ticket.externalState})</span>}</span>
            </SelectTrigger>
            <SelectContent>{flow.map((x) => <SelectItem key={x.id} value={x.id}><span className="flex items-center gap-2"><StateDot color={x.color} />{x.name}</span></SelectItem>)}</SelectContent>
          </Select>
        )}

        {ado ? (
          <>
            {areaPath && <PathChip label="Área" value={areaPath} />}
            {iterationPath && <PathChip label="Iteração" value={iterationPath} />}
          </>
        ) : (
          <>
            <Select value={ticket.project?.id ?? NONE} onValueChange={(v) => patch.mutate(v === NONE ? { clearProject: true } : { projectId: v })}>
              <SelectTrigger className={`${QUIET_SELECT} w-auto max-w-[220px]`} aria-label="Projeto"><span><span className="text-muted-foreground">Área</span><SelectValue /></span></SelectTrigger>
              <SelectContent><SelectItem value={NONE}>Sem projeto</SelectItem>{projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={ticket.sprint?.id ?? NONE} onValueChange={(v) => patch.mutate(v === NONE ? { clearSprint: true } : { sprintId: v })}>
              <SelectTrigger className={`${QUIET_SELECT} w-auto max-w-[220px]`} aria-label="Sprint"><span><span className="text-muted-foreground">Iteração</span><SelectValue /></span></SelectTrigger>
              <SelectContent><SelectItem value={NONE}>Backlog</SelectItem>{projectSprints.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
            </Select>
          </>
        )}
        {tags.map((t) => <span key={t} className="ml-1 rounded-sm bg-secondary px-1.5 py-0.5 text-[12px] text-secondary-foreground">{t}</span>)}
      </div>
    </header>
  );
}

const adoColor = (c?: string) => (c ? `#${c.replace(/^#/, "").slice(-6)}` : undefined);

function PathChip({ label, value }: { label: string; value: string }) {
  const leaf = value.split("\\").pop() ?? value;
  return <span className="flex h-7 max-w-[260px] items-center gap-1.5 px-1.5 text-[13px]" title={value}><span className="text-muted-foreground">{label}</span><span className="truncate">{leaf}</span></span>;
}

/** The item itself: what it says on the left, what it is on the right. */
export function WorkItemDetails({ ticket }: { ticket: Ticket }) {
  const patch = usePatch(ticket);
  const classic = useClassicUpdate(ticket);
  const ado = isAdo(ticket);
  const adoUpdate = useAdoUpdate(ticket);
  const { data: customers = [] } = useQuery({ queryKey: ["customers"], queryFn: api.listCustomers });
  const { data: slas = [] } = useQuery({ queryKey: ["slas"], queryFn: api.listSlas });
  const { data: defs = [], isLoading: defsLoading } = useAdoFieldDefs(ticket);
  const { data: layout, isLoading: layoutLoading } = useAdoLayout(ticket);
  const groups = layoutGroups(layout, defs);
  const fromLayout = ado && groups.length > 0;
  const { data: children = [] } = useQuery({ queryKey: ["work-item-children", ticket.id], queryFn: () => api.listChildren(ticket.id), enabled: !ado });
  const [points, setPoints] = useState(ticket.storyPoints?.toString() ?? "");
  useEffect(() => setPoints(ticket.storyPoints?.toString() ?? ""), [ticket.storyPoints]);

  const has = (ref: string) => defs.some((d) => d.referenceName === ref);
  const saving = patch.isPending || adoUpdate.isPending;
  /** Linked items write to Azure DevOps (the next pull would undo a local-only edit); others save in SisFlow. */
  const save = (local: Record<string, unknown>, adoRef: string, adoValue?: unknown) =>
    ado ? adoUpdate.mutate({ [adoRef]: adoValue === undefined ? Object.values(local)[0] : adoValue }) : patch.mutate(local);
  const isBug = ticket.workItemKind === "BUG" || ticket.workItemKind === "INCIDENT";
  const showRepro = isBug || !!ticket.reproductionSteps;
  const showAc = !ado || has("Microsoft.VSTS.Common.AcceptanceCriteria") || !!ticket.acceptanceCriteria;
  const standardRich = ["System.Description", "Microsoft.VSTS.Common.AcceptanceCriteria", "Microsoft.VSTS.TCM.ReproSteps"];
  const customRich = ado ? adoRichFields(ticket, defs).filter((d) => !standardRich.includes(d.referenceName) && typeof ticket.externalFields?.[d.referenceName] === "string") : [];
  const pointsRef = has("Microsoft.VSTS.Scheduling.Effort") && !has("Microsoft.VSTS.Scheduling.StoryPoints") ? "Microsoft.VSTS.Scheduling.Effort" : "Microsoft.VSTS.Scheduling.StoryPoints";
  const ADO_PRIORITY: Record<string, number> = { critical: 1, high: 1, medium: 2, low: 3 };
  const ext = ticket.externalFields ?? {};
  const createdBy = String(ext["System.CreatedBy"] ?? ticket.createdBy?.name ?? "");
  const createdAt = typeof ext["System.CreatedDate"] === "string" ? String(ext["System.CreatedDate"]) : ticket.createdAt;
  const changedBy = typeof ext["System.ChangedBy"] === "string" ? String(ext["System.ChangedBy"]) : "";
  const changedAt = typeof ext["System.ChangedDate"] === "string" ? String(ext["System.ChangedDate"]) : ticket.updatedAt;
  const adoHtml = (ref: string) => { const h = (ext["__html"] as Record<string, string> | undefined)?.[ref]; return typeof h === "string" && h.trim() ? h : undefined; };
  const hasRelated = (ticket.externalRelations ?? []).some((r) => r.id) || !!ticket.parent || children.length > 0;

  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-7">
        <RichField title="Descrição" value={ticket.description} html={adoHtml("System.Description")} itemUrl={ticket.externalUrl} onSave={(v) => save({ description: v }, "System.Description")} saving={saving} />
        {showRepro && <RichField title="Passos para reproduzir" value={ticket.reproductionSteps} html={adoHtml("Microsoft.VSTS.TCM.ReproSteps")} itemUrl={ticket.externalUrl} onSave={(v) => save({ reproductionSteps: v }, "Microsoft.VSTS.TCM.ReproSteps")} saving={saving} />}
        {showAc && <RichField title="Critérios de aceite" value={ticket.acceptanceCriteria} html={adoHtml("Microsoft.VSTS.Common.AcceptanceCriteria")} itemUrl={ticket.externalUrl} onSave={(v) => save({ acceptanceCriteria: v }, "Microsoft.VSTS.Common.AcceptanceCriteria")} saving={saving} />}
        {customRich.map((d) => <RichField key={d.referenceName} title={d.name} value={String(ticket.externalFields?.[d.referenceName] ?? "")} html={adoHtml(d.referenceName)} itemUrl={ticket.externalUrl} readOnly={d.readOnly} onSave={(nv) => adoUpdate.mutate({ [d.referenceName]: nv })} saving={saving} />)}
        {ticket.resolutionSummary && <RichField title="Resolução" value={ticket.resolutionSummary} onSave={(v) => patch.mutate({ resolutionSummary: v })} saving={saving} />}
        <Discussion ticketId={ticket.id} />
        <p className="text-xs text-muted-foreground">
          {createdBy && <>Criado por {createdBy}{createdAt ? ` em ${new Date(createdAt).toLocaleDateString("pt-BR")}` : ""}. </>}
          {changedAt && <>Última alteração{changedBy ? ` por ${changedBy}` : ""} em {new Date(changedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}.</>}
        </p>
      </div>

      <aside className="space-y-5 lg:border-l lg:pl-6">
        {!fromLayout && <Group id="planning" title="Planejamento">
          <Field label={pointsRef.endsWith("Effort") ? "Esforço" : "Story points"}>
            <input type="number" min={0} value={points} placeholder="—" className={QUIET} onChange={(e) => setPoints(e.target.value)}
              onBlur={() => { const n = points === "" ? null : Number(points); if (n != null && n >= 0 && n !== ticket.storyPoints) save({ storyPoints: n }, pointsRef, n); }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
          </Field>
          <Field label="Prioridade">
            <Select value={ticket.priority} onValueChange={(v) => save({ priority: v as Priority }, "Microsoft.VSTS.Common.Priority", ADO_PRIORITY[v])}>
              <SelectTrigger className={QUIET_SELECT}><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(PRIORITY_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          {!ado && (
            <Field label="Tipo">
              <Select value={ticket.workItemKind ?? "TASK"} onValueChange={(v) => patch.mutate({ workItemKind: v })}>
                <SelectTrigger className={QUIET_SELECT}><SelectValue /></SelectTrigger>
                <SelectContent>{KINDS.map((k) => { const M = KIND_META[k]; return <SelectItem key={k} value={k}><span className="flex items-center gap-2"><M.icon className="h-3.5 w-3.5" style={{ color: M.color }} />{M.label}</span></SelectItem>; })}</SelectContent>
              </Select>
            </Field>
          )}
          {!ado && (
            <Field label="Entrega">
              <input type="date" value={ticket.dueDate?.slice(0, 10) ?? ""} className={QUIET} onChange={(e) => e.target.value && patch.mutate({ dueDate: e.target.value })} />
            </Field>
          )}
        </Group>}

        {ado && <AdoFieldsSection ticket={ticket} defs={defs} groups={groups} loading={defsLoading || layoutLoading} />}

        {hasRelated && <Group id="related" title="Trabalho relacionado"><RelatedWork ticket={ticket} localChildren={children} /></Group>}

        <Group id="dev" title="Desenvolvimento">
          <div className="-mt-1.5 pl-[18px]"><TicketGitLink ticketId={ticket.id} branch={ticket.sourceBranch} pullRequestUrl={ticket.githubPullRequestUrl} /></div>
          <DevelopmentLinks ticket={ticket} />
        </Group>

        <Group id="service" title="Atendimento" defaultOpen={!ado}>
          <Field label="Cliente">
            <Select value={ticket.customer?.id ?? ""} onValueChange={(v) => classic.mutate({ customerId: v })}>
              <SelectTrigger className={QUIET_SELECT}><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>{customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="SLA">
            <Select value={ticket.sla?.id ?? ""} onValueChange={(v) => classic.mutate({ slaId: v })}>
              <SelectTrigger className={QUIET_SELECT}><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>{slas.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Categoria">
            <Select value={ticket.type} onValueChange={(v) => classic.mutate({ type: v as TicketType })}>
              <SelectTrigger className={QUIET_SELECT}><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="bug">Bug</SelectItem><SelectItem value="support">Suporte</SelectItem><SelectItem value="improvement">Melhoria</SelectItem></SelectContent>
            </Select>
          </Field>
          {ticket.team && <Field label="Time"><span className="block truncate px-1.5 text-[13px]">{ticket.team.name}</span></Field>}
          {!!ticket.labels?.length && <div className="flex flex-wrap gap-1 pl-[18px] pt-1">{ticket.labels.map((l) => <span key={l.id} className="rounded-sm bg-secondary px-1.5 py-0.5 text-[12px]">{l.name}</span>)}</div>}
        </Group>
      </aside>
    </div>
  );
}

function RichField({ title, value, html, onSave, saving, readOnly, itemUrl }: { title: string; value?: string; html?: string; onSave: (v: string) => void; saving: boolean; readOnly?: boolean; itemUrl?: string }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const start = () => { if (readOnly) return; setDraft(value ?? ""); setEditing(true); };
  return (
    <section>
      <div className="mb-2 flex items-baseline gap-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {!editing && !readOnly && !!value?.trim() && <button type="button" onClick={start} className="text-xs text-muted-foreground hover:text-primary hover:underline">Editar</button>}
      </div>
      {editing ? (
        <div className="space-y-2">
          <textarea autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Markdown: # título, - lista, **negrito**, | tabela |"
            onKeyDown={(e) => { if (e.key === "Escape") setEditing(false); if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { onSave(draft); setEditing(false); } }}
            className="block min-h-[180px] w-full resize-y rounded-sm border border-primary bg-background px-3 py-2 font-mono text-[13px] leading-relaxed outline-none [field-sizing:content]" />
          <div className="flex items-center gap-2">
            <Button size="sm" className="h-8" disabled={saving} onClick={() => { onSave(draft); setEditing(false); }}>Salvar</Button>
            <Button size="sm" variant="ghost" className="h-8" onClick={() => setEditing(false)}>Cancelar</Button>
            <span className="text-xs text-muted-foreground">Ctrl+Enter salva</span>
          </div>
        </div>
      ) : value?.trim() ? (
        <div onDoubleClick={start}><RichText value={value} html={html} itemUrl={itemUrl} /></div>
      ) : (
        <button type="button" onClick={start} disabled={readOnly} className="text-[13px] text-muted-foreground hover:text-primary">{readOnly ? "Vazio" : `Adicionar ${title.toLowerCase()}`}</button>
      )}
    </section>
  );
}

/** Comments on the item: notes for the team, or replies the customer receives. */
function Discussion({ ticketId }: { ticketId: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: items = [], isLoading } = useQuery({ queryKey: ["interactions", ticketId], queryFn: () => api.listInteractions(ticketId) });
  const [message, setMessage] = useState("");
  const [internal, setInternal] = useState(true);
  const post = useMutation({
    mutationFn: () => api.postInteraction(ticketId, { message, isInternal: internal }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["interactions", ticketId] }); setMessage(""); },
    onError: (e: Error) => toast({ title: "Não foi possível enviar", description: e.message, variant: "destructive" }),
  });
  return (
    <section>
      <h2 className="mb-3 text-[15px] font-semibold">Discussão{items.length > 0 && <span className="ml-1.5 font-normal text-muted-foreground">{items.length}</span>}</h2>
      <div className="rounded-sm border focus-within:border-primary">
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={2}
          placeholder={internal ? "Comentar para a equipe" : "Responder ao cliente"}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && message.trim()) post.mutate(); }}
          className="block w-full resize-none bg-transparent px-3 py-2 text-sm outline-none [field-sizing:content]" />
        <div className="flex items-center gap-3 border-t bg-muted/40 px-2 py-1.5 text-xs">
          <label className="flex cursor-pointer items-center gap-1.5"><input type="radio" name={`aud-${ticketId}`} checked={internal} onChange={() => setInternal(true)} />Só a equipe</label>
          <label className="flex cursor-pointer items-center gap-1.5"><input type="radio" name={`aud-${ticketId}`} checked={!internal} onChange={() => setInternal(false)} />O cliente recebe</label>
          <Button size="sm" className="ml-auto h-7 gap-1.5" disabled={!message.trim() || post.isPending} onClick={() => post.mutate()}>
            {post.isPending ? <CircleNotchIcon className="h-3.5 w-3.5 animate-spin" /> : <PaperPlaneRightIcon className="h-3.5 w-3.5" />}{internal ? "Comentar" : "Responder"}
          </Button>
        </div>
      </div>
      {isLoading && <p className="mt-3 text-xs text-muted-foreground">Carregando comentários…</p>}
      <ol className="mt-4 space-y-4">
        {[...items].reverse().map((i) => (
          <li key={i.id} className="flex gap-2.5">
            <Avatar name={i.user?.name} size={26} />
            <div className="min-w-0 flex-1">
              <p className="text-[13px]">
                <span className="font-semibold">{i.user?.name ?? "Sistema"}</span>
                <span className="ml-2 text-xs text-muted-foreground">{i.createdAt ? new Date(i.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : ""}</span>
                {!i.isInternal && <span className="ml-2 rounded-sm bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-900">{i.authorType === "CUSTOMER" ? "do cliente" : "enviado ao cliente"}</span>}
              </p>
              <div className="mt-0.5"><RichText value={i.message} /></div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
