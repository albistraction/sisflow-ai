import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleNotchIcon, GitBranchIcon, GitCommitIcon, GitPullRequestIcon, LinkSimpleIcon } from "@phosphor-icons/react";
import type { ExternalRelation, Ticket } from "@/lib/api";
import { aiApi, type AdoFieldDef, type AdoFormLayout } from "@/lib/ai";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { KIND_META, StateDot, kindFromAdoType } from "./workItemMeta";
import { Field, Group, QUIET, QUIET_SELECT } from "./fields";

export const isAdo = (t: Ticket) => t.externalSource === "ADO" && !!t.externalId;

/** Writes fields to the linked Azure DevOps item; the server pulls it back and returns the updated ticket. */
export function useAdoUpdate(ticket: Ticket) {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (fields: Record<string, unknown>) => aiApi.adoItemUpdate(ticket.id, fields),
    onSuccess: (updated) => {
      qc.setQueryData(["ticket", ticket.id], updated);
      qc.invalidateQueries({ queryKey: ["board-query"] });
    },
    onError: (e: Error) => toast({ title: "O Azure DevOps recusou a alteração", description: e.message, variant: "destructive" }),
  });
}

export function useAdoFieldDefs(ticket: Ticket) {
  return useQuery({ queryKey: ["ado-fields", ticket.id, ticket.externalType], queryFn: () => aiApi.adoItemFields(ticket.id), enabled: isAdo(ticket), staleTime: 10 * 60_000, retry: false });
}

/** Only for the fallback without the ADO form layout: shown elsewhere in the form, or bookkeeping that nobody edits. */
const HIDDEN = new Set([
  "System.Id", "System.Title", "System.State", "System.AssignedTo", "System.WorkItemType", "System.AreaPath", "System.IterationPath",
  "System.Reason", "System.Tags", "System.Description", "System.History", "System.Parent", "System.CreatedBy", "System.CreatedDate",
  "System.ChangedBy", "System.ChangedDate", "System.BoardColumn", "System.BoardColumnDone", "System.BoardLane", "System.TeamProject",
  "System.Watermark", "System.Rev", "System.RevisedDate", "System.AuthorizedAs", "System.AuthorizedDate", "System.NodeName",
  "System.AreaId", "System.IterationId", "System.AreaLevel1", "System.IterationLevel1", "System.CommentCount", "System.PersonId",
  "System.ExternalLinkCount", "System.HyperLinkCount", "System.AttachedFileCount", "System.RelatedLinkCount", "System.RemoteLinkCount",
  "Microsoft.VSTS.Common.AcceptanceCriteria", "Microsoft.VSTS.TCM.ReproSteps", "Microsoft.VSTS.Scheduling.StoryPoints",
  "Microsoft.VSTS.Common.Priority", "Microsoft.VSTS.Common.StateChangeDate", "Microsoft.VSTS.Common.StackRank",
  "Microsoft.VSTS.Common.BacklogPriority", "Microsoft.VSTS.Common.ActivatedDate", "Microsoft.VSTS.Common.ActivatedBy",
  "Microsoft.VSTS.Common.ClosedDate", "Microsoft.VSTS.Common.ClosedBy", "Microsoft.VSTS.Common.ResolvedDate", "Microsoft.VSTS.Common.ResolvedBy",
  "Microsoft.VSTS.TCM.SystemInfo",
]);
const isCustom = (ref: string) => !ref.startsWith("System.") && !ref.startsWith("Microsoft.");
const hidden = (ref: string) => ref.startsWith("__") || HIDDEN.has(ref) || ref.startsWith("WEF_") || ref.includes("Kanban.");

/** Custom HTML/Markdown fields of the item: rendered as rich text sections on the left of the form. */
export function adoRichFields(ticket: Ticket, defs: AdoFieldDef[] = []) {
  return defs.filter((d) => d.type === "html" && !hidden(d.referenceName));
}

const filled = (v: unknown) => v !== undefined && v !== null && v !== "";

export function useAdoLayout(ticket: Ticket) {
  return useQuery({ queryKey: ["ado-layout", ticket.id, ticket.externalType], queryFn: () => aiApi.adoItemLayout(ticket.id), enabled: isAdo(ticket), staleTime: 10 * 60_000, retry: false });
}

export interface LayoutGroup { id: string; label: string; controls: { ref: string; label?: string }[] }
/** Groups of the ADO form (custom pages only), keeping just the controls that are fields of the item type. */
export function layoutGroups(layout: AdoFormLayout | null | undefined, defs: AdoFieldDef[]): LayoutGroup[] {
  const known = new Set(defs.map((d) => d.referenceName));
  const out: LayoutGroup[] = [];
  for (const page of layout?.pages ?? []) {
    if (page.pageType !== "custom" || page.visible === false) continue;
    for (const section of page.sections ?? []) for (const g of section.groups ?? []) {
      if (g.visible === false) continue;
      const controls = (g.controls ?? []).filter((c) => c.visible !== false && known.has(c.id)).map((c) => ({ ref: c.id, label: c.label }));
      if (controls.length) out.push({ id: g.id, label: g.label, controls });
    }
  }
  return out;
}

/**
 * Side column of a linked item. With the ADO form layout: the same groups and fields, in the same order, as the form in
 * Azure DevOps. Without it (token cannot read the process): one list of the fields that have a value.
 */
export function AdoFieldsSection({ ticket, defs, groups, loading }: { ticket: Ticket; defs: AdoFieldDef[]; groups: LayoutGroup[]; loading: boolean }) {
  const update = useAdoUpdate(ticket);
  const [showEmpty, setShowEmpty] = useState<Record<string, boolean>>({});
  const values = ticket.externalFields ?? {};
  if (loading) return <p className="flex items-center gap-2 pl-[18px] text-xs text-muted-foreground"><CircleNotchIcon className="h-3.5 w-3.5 animate-spin" />Lendo o formulário do Azure DevOps…</p>;
  const byRef = new Map(defs.map((d) => [d.referenceName, d]));
  const row = (d: AdoFieldDef, label?: string) => <AdoField key={d.referenceName} def={d} label={label} value={values[d.referenceName]} saving={update.isPending} onSave={(v) => update.mutate({ [d.referenceName]: v })} />;
  const list = groups.length
    ? groups.map((g) => ({ id: g.id, label: g.label, fields: g.controls.map((c) => ({ def: byRef.get(c.ref)!, label: c.label })).filter((x) => x.def && x.def.type !== "html") }))
    : [{ id: "all", label: "Campos", fields: defs.filter((d) => d.type !== "html" && !hidden(d.referenceName)).map((def) => ({ def, label: undefined as string | undefined })) }];
  return (
    <>
      {list.map((g) => {
        const present = g.fields.filter((x) => filled(values[x.def.referenceName]) || x.def.required);
        const empty = g.fields.filter((x) => !filled(values[x.def.referenceName]) && !x.def.required && !x.def.readOnly);
        if (!present.length && !empty.length) return null;
        const open = showEmpty[g.id];
        return (
          <Group key={g.id} id={`ado-${g.label}`} title={g.label}>
            {present.map((x) => row(x.def, x.label))}
            {open && empty.map((x) => row(x.def, x.label))}
            {empty.length > 0 && (
              <button type="button" onClick={() => setShowEmpty((s) => ({ ...s, [g.id]: !open }))} className="ml-[18px] mt-1 text-xs text-muted-foreground hover:text-primary hover:underline">
                {open ? "Ocultar campos vazios" : `Mostrar ${empty.length} ${empty.length === 1 ? "campo vazio" : "campos vazios"}`}
              </button>
            )}
          </Group>
        );
      })}
    </>
  );
}

function display(def: AdoFieldDef, value: unknown) {
  if (!filled(value)) return "";
  if (def.type === "dateTime" && typeof value === "string") return new Date(value).toLocaleDateString("pt-BR");
  if (def.type === "boolean") return value ? "Sim" : "Não";
  if (typeof value === "number") return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(value);
  return String(value);
}

function AdoField({ def, label: layoutLabel, value, onSave, saving }: { def: AdoFieldDef; label?: string; value: unknown; onSave: (v: unknown) => void; saving: boolean }) {
  const initial = def.type === "dateTime" && typeof value === "string" ? value.slice(0, 10) : value == null ? "" : String(value);
  const [draft, setDraft] = useState(initial);
  useEffect(() => setDraft(initial), [initial]);
  const label = layoutLabel || def.name;
  const hint = `${def.name}${def.helpText ? `: ${def.helpText}` : ""}`;

  if (def.readOnly || def.identity) {
    const text = display(def, value);
    return <Field label={label} title={hint}><span className="block truncate px-1.5 py-1" title={text}>{text || "—"}</span></Field>;
  }
  if (def.allowedValues.length > 0 || def.type === "boolean") {
    const options = def.type === "boolean" ? ["true", "false"] : def.allowedValues;
    const none = "__none";
    return (
      <Field label={label} title={hint}>
        <Select value={draft === "" ? none : draft} disabled={saving} onValueChange={(v) => {
          const next = v === none ? "" : v;
          setDraft(next);
          onSave(def.type === "boolean" ? next === "true" : def.type === "integer" || def.type === "double" ? (next === "" ? null : Number(next)) : next);
        }}>
          <SelectTrigger className={QUIET_SELECT}><SelectValue placeholder="—" /></SelectTrigger>
          <SelectContent>
            {!def.required && <SelectItem value={none}>—</SelectItem>}
            {options.map((o) => <SelectItem key={o} value={o}>{def.type === "boolean" ? (o === "true" ? "Sim" : "Não") : o}</SelectItem>)}
          </SelectContent>
        </Select>
      </Field>
    );
  }
  const numeric = def.type === "integer" || def.type === "double";
  const commit = () => {
    if (draft === initial) return;
    if (numeric) onSave(draft === "" ? null : Number(draft));
    else if (def.type === "dateTime") onSave(draft ? new Date(draft + "T12:00:00Z").toISOString() : null);
    else onSave(draft);
  };
  return (
    <Field label={label} title={hint}>
      <input className={QUIET} type={numeric ? "number" : def.type === "dateTime" ? "date" : "text"} step={def.type === "double" ? "any" : undefined}
        value={draft} placeholder="—" disabled={saving} title={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setDraft(initial); }} />
    </Field>
  );
}

const REL_GROUPS: [ExternalRelation["rel"][], string][] = [
  [["parent"], "Pai"], [["child"], "Filhos"], [["related"], "Relacionados"], [["predecessor"], "Predecessores"],
  [["successor"], "Sucessores"], [["duplicate", "duplicateOf"], "Duplicados"], [["other"], "Outros vínculos"],
];

/** Parent / children / related items, Azure Boards style; synced items open in SisFlow, the rest in Azure DevOps. */
export function RelatedWork({ ticket, localChildren }: { ticket: Ticket; localChildren: Ticket[] }) {
  const navigate = useNavigate();
  const rels = ticket.externalRelations ?? [];
  const groups = REL_GROUPS.map(([kinds, label]) => [label, rels.filter((r) => kinds.includes(r.rel) && r.id)] as const).filter(([, list]) => list.length);
  const localOnly = !isAdo(ticket);
  if (!groups.length && !(localOnly && (ticket.parent || localChildren.length))) return null;

  const Row = ({ r }: { r: ExternalRelation }) => {
    const M = KIND_META[kindFromAdoType(r.type)];
    const open = () => (r.ticketId ? navigate(`/app/tickets/${r.ticketId}`) : window.open(r.url, "_blank", "noopener"));
    return (
      <button onClick={open} className="flex w-full items-center gap-1.5 rounded-sm py-1 pl-[18px] pr-1 text-left text-[13px] hover:bg-secondary" title={r.ticketId ? "Abrir no SisFlow" : "Abrir no Azure DevOps"}>
        <M.icon className="h-3.5 w-3.5 shrink-0" style={{ color: M.color }} />
        <span className="font-semibold">{r.id}</span>
        <span className="min-w-0 flex-1 truncate">{r.title ?? r.name}</span>
        {r.state && <span className="shrink-0" title={r.state}><StateDot size={8} color={stateColor(r.state)} /></span>}
        
      </button>
    );
  };

  return (
    <div className="space-y-1.5">
      {groups.map(([label, list]) => (
        <div key={label}>
          <p className="pl-[18px] text-xs text-muted-foreground">{label}{list.length > 1 ? ` (${list.length})` : ""}</p>
          {list.map((r) => <Row key={`${r.rel}-${r.id}`} r={r} />)}
        </div>
      ))}
      {localOnly && ticket.parent && (
        <div><p className="pl-[18px] text-xs text-muted-foreground">Pai</p>
          <Row r={{ rel: "parent", name: "", id: ticket.parent.code, title: ticket.parent.title, type: ticket.parent.workItemKind, state: ticket.parent.status?.name, ticketId: ticket.parent.id }} /></div>
      )}
      {localOnly && localChildren.length > 0 && (
        <div><p className="pl-[18px] text-xs text-muted-foreground">Filhos ({localChildren.length})</p>
          {localChildren.map((c) => <Row key={c.id} r={{ rel: "child", name: "", id: c.code, title: c.title, type: c.workItemKind, state: c.status?.name, ticketId: c.id }} />)}</div>
      )}
    </div>
  );
}

function stateColor(state: string) {
  const s = state.toLowerCase();
  if (/(done|closed|completed|conclu|fechad)/.test(s)) return "#339947";
  if (/(removed|cancel)/.test(s)) return "#a19f9d";
  if (/(new|proposed|to do|novo|backlog)/.test(s)) return "#b2b2b2";
  if (/(resolved|review|test|valid)/.test(s)) return "#8764b8";
  return "#007acc";
}

/** Pull requests, branches, commits and hyperlinks linked in Azure DevOps. */
export function DevelopmentLinks({ ticket }: { ticket: Ticket }) {
  const [all, setAll] = useState(false);
  // pull requests and branches first, commits and plain links after
  const rank = (r: ExternalRelation) => ((r.title ?? "").startsWith("Pull request") ? 0 : (r.title ?? "").startsWith("Branch") ? 1 : r.rel === "hyperlink" ? 3 : 2);
  const links = (ticket.externalRelations ?? []).filter((r) => r.rel === "artifact" || r.rel === "hyperlink").sort((a, b) => rank(a) - rank(b));
  if (!links.length) return null;
  const icon = (r: ExternalRelation) => {
    const t = r.title ?? "";
    if (t.startsWith("Pull request")) return <GitPullRequestIcon className="h-3.5 w-3.5" />;
    if (t.startsWith("Branch")) return <GitBranchIcon className="h-3.5 w-3.5" />;
    if (t.startsWith("Commit")) return <GitCommitIcon className="h-3.5 w-3.5" />;
    return <LinkSimpleIcon className="h-3.5 w-3.5" />;
  };
  const shown = all ? links : links.slice(0, 6);
  return (
    <div className="space-y-0.5">
      {shown.map((r, i) => (
        <a key={i} href={r.url} target="_blank" rel="noreferrer" title={r.title ?? r.url} className="flex items-center gap-1.5 rounded-sm py-1 pl-[18px] pr-1 text-[13px] hover:bg-secondary">
          <span className="shrink-0 text-muted-foreground">{icon(r)}</span><span className="truncate">{r.title ?? r.url}</span>
        </a>
      ))}
      {links.length > 6 && (
        <button type="button" onClick={() => setAll(!all)} className="ml-[18px] mt-1 text-xs text-muted-foreground hover:text-primary hover:underline">
          {all ? "Mostrar menos" : `Mostrar todos os ${links.length} vínculos`}
        </button>
      )}
    </div>
  );
}
