import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowsClockwiseIcon, CaretDownIcon, CaretLeftIcon, CaretRightIcon, CaretUpIcon, CircleNotchIcon, InfoIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { api, type Ticket } from "@/lib/api";
import { aiApi, type AdoBoardColumn, type AdoBoardDefinition, type AdoCardRule, type AdoConnectionView } from "@/lib/ai";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Avatar, KIND_META, kindFromAdoType } from "./workItemMeta";
import { WorkItemDialog } from "./WorkItemDialog";
import { CardPipeline } from "@/components/ai/PrPipeline";

type Def = AdoBoardDefinition & { fieldNames?: Record<string, string>; types?: Record<string, { color?: string }>;
  teamFieldValues?: { field?: { referenceName: string }; values?: { value: string; includeChildren?: boolean }[] } };
type Slot = { column: string; done?: boolean; lane?: string };

const f = (item: Ticket, ref?: string) => (ref ? item.externalFields?.[ref] : undefined);
const enabled = (r: AdoCardRule) => r.isEnabled === true || String(r.isEnabled).toLowerCase() === "true";

/** A card rule value: plain text, or the @Today macro with an optional offset in days. */
function ruleValue(raw: string): string | number {
  const today = raw.trim().match(/^@today\s*(?:([+-])\s*(\d+))?$/i);
  if (today) return new Date(new Date().setHours(0, 0, 0, 0)).getTime() + (today[1] === "-" ? -1 : 1) * Number(today[2] ?? 0) * 86_400_000;
  return raw;
}

/** Evaluates a card style rule (the clauses ADO stores) against an item's fields. Unknown macros never match. */
function matches(rule: AdoCardRule, item: Ticket): boolean {
  const clauses = [...(rule.clauses ?? [])].sort((a, b) => a.index - b.index);
  if (!clauses.length) return false;
  let result: boolean | undefined;
  for (const c of clauses) {
    const actual = f(item, c.fieldName);
    const expected = ruleValue(c.value ?? "");
    let ok: boolean;
    if (typeof expected === "string" && expected.startsWith("@")) ok = false;
    else {
      const isTags = c.fieldName === "System.Tags";
      const a = actual == null ? "" : String(actual);
      const tags = a.split(";").map((t) => t.trim().toLowerCase());
      const asNumber = (v: unknown) => (typeof expected === "number" ? new Date(String(v)).getTime() : Number(v));
      const numeric = typeof expected === "number" || (a !== "" && !Number.isNaN(Number(a)) && !Number.isNaN(Number(expected)));
      const cmp = numeric ? asNumber(actual) - (typeof expected === "number" ? expected : Number(expected)) : a.localeCompare(String(expected), undefined, { sensitivity: "accent" });
      const has = isTags ? tags.includes(String(expected).toLowerCase()) : a.toLowerCase().includes(String(expected).toLowerCase());
      switch (c.operator.toLowerCase().replace(/\s+/g, "")) {
        case "=": ok = cmp === 0; break;
        case "<>": case "!=": ok = cmp !== 0; break;
        case ">": ok = cmp > 0; break;
        case "<": ok = cmp < 0; break;
        case ">=": ok = cmp >= 0; break;
        case "<=": ok = cmp <= 0; break;
        case "contains": ok = has; break;
        case "notcontains": case "doesnotcontain": ok = !has; break;
        default: ok = false;
      }
    }
    result = result === undefined ? ok : c.logicalOperator?.toUpperCase() === "OR" ? result || ok : result && ok;
  }
  return !!result;
}

/** The team board of Azure DevOps, drawn from its own definition: columns, split columns, limits, lanes, card rules and card fields. */
export function AdoBoard({ connection }: { connection: AdoConnectionView }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [opened, setOpened] = useState<string>();
  const [dragged, setDragged] = useState<Ticket>();
  const [over, setOver] = useState<string>();
  const [closedLanes, setClosedLanes] = useState<Record<string, boolean>>({});
  const [foldedColumns, setFoldedColumns] = useState<Record<string, boolean>>({});

  const { data: def, isLoading: defLoading, error: defError, refetch, isFetching } = useQuery({ queryKey: ["ado-board", connection.id], queryFn: () => aiApi.adoBoard(connection.id) as Promise<Def | null>, staleTime: 5 * 60_000 });
  const { data: items = [], isLoading: itemsLoading } = useQuery({
    queryKey: ["board-query", "ado", connection.id, connection.projectId],
    queryFn: async () => {
      const all: Ticket[] = [];
      for (let page = 0; page < 10; page++) {
        const res = await api.runQuery(`project=${connection.projectId}`, page, 200);
        all.push(...res.content);
        if (page + 1 >= res.totalPages) break;
      }
      return all;
    },
    enabled: !!connection.projectId, refetchInterval: 60_000,
  });

  const move = useMutation({
    mutationFn: ({ item, slot }: { item: Ticket; slot: Slot }) => aiApi.adoItemMove(item.id, slot),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["board-query"] }),
    onError: (e: Error) => toast({ title: "O Azure DevOps não aceitou mover o card", description: e.message, variant: "destructive" }),
  });

  const model = useMemo(() => {
    if (!def?.board) return null;
    const columns = def.board.columns ?? [];
    const lanes = (def.board.rows ?? []).map((r) => r.name ?? "");
    const fields = def.board.fields;
    const types = new Set(columns.flatMap((c) => Object.keys(c.stateMappings ?? {})));
    const orderField = def.backlog?.backlogFields?.typeFields?.Order;
    const columnOf = (item: Ticket): AdoBoardColumn | undefined => {
      const name = f(item, fields?.columnField?.referenceName) ?? f(item, "System.BoardColumn");
      return columns.find((c) => c.name === name) ?? columns.find((c) => c.stateMappings?.[item.externalType ?? ""] === item.externalState);
    };
    const needle = search.trim().toLowerCase();
    const areaField = def.teamFieldValues?.field?.referenceName;
    const areas = def.teamFieldValues?.values ?? [];
    const inTeam = (i: Ticket) => {
      const project = f(i, "System.TeamProject");
      if (project && project !== connection.projectName) return false;
      const area = String(f(i, areaField) ?? "");
      return !areaField || !areas.length || areas.some((a) => area === a.value || (a.includeChildren && area.startsWith(`${a.value}\\`)));
    };
    const cards = items
      .filter((i) => i.externalSource === "ADO" && types.has(i.externalType ?? "") && inTeam(i))
      .filter((i) => !needle || `${i.externalId} ${i.title} ${i.externalAssigneeName ?? ""} ${f(i, "System.Tags") ?? ""}`.toLowerCase().includes(needle))
      .map((item) => {
        const column = columnOf(item);
        const lane = String(f(item, fields?.rowField?.referenceName) ?? f(item, "System.BoardLane") ?? "");
        return { item, column: column?.name, done: !!(f(item, fields?.doneField?.referenceName) ?? f(item, "System.BoardColumnDone")), lane: lanes.includes(lane) ? lane : lanes[0] ?? "" };
      })
      .filter((c) => c.column)
      .sort((a, b) => Number(f(a.item, orderField) ?? Infinity) - Number(f(b.item, orderField) ?? Infinity));
    const laneColors = Object.fromEntries((def.board.rows ?? []).map((r) => [r.name ?? "", hex(r.color)]));
    return { columns, lanes: lanes.length ? lanes : [""], laneColors, cards, fill: (def.cardRules?.rules?.fill ?? []).filter(enabled), tagStyle: (def.cardRules?.rules?.tagStyle ?? []).filter(enabled) };
  }, [def, items, search, connection.projectName]);

  if (defLoading || itemsLoading) return <div className="grid flex-1 place-items-center text-sm text-muted-foreground"><span className="flex items-center gap-2"><CircleNotchIcon className="h-4 w-4 animate-spin" />Lendo o board do Azure DevOps…</span></div>;
  if (!model) return <div className="grid flex-1 place-items-center rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground"><div><p className="font-medium text-foreground">Não foi possível ler o board do Azure DevOps</p><p className="mt-1">{defError instanceof Error ? defError.message : "Confira o time e o board na conexão."}</p><Button variant="outline" size="sm" className="mt-3" onClick={() => refetch()}>Tentar de novo</Button></div></div>;

  // Laid out as the Azure board is: 220–350px columns, and the incoming and outgoing columns beside the lanes, not inside them.
  const laned = model.lanes.length > 1;
  const outside = (c: AdoBoardColumn) => c.columnType !== "inProgress";
  let line = 1;
  const placed = model.columns.map((c) => {
    const folded = outside(c) && !!foldedColumns[c.id];
    const start = line;
    line += c.isSplit && !folded ? 2 : 1;
    return { c, folded, start, end: line };
  });
  const inner = placed.filter((p) => !outside(p.c));
  const laneSpan = inner.length ? `${inner[0].start} / ${inner[inner.length - 1].end}` : "1 / -1";
  const template = placed.map((p) => (p.folded ? "40px" : p.c.isSplit ? "minmax(220px, 350px) minmax(220px, 350px)" : "minmax(220px, 350px)")).join(" ");
  const rows = `auto ${laned ? `repeat(${model.lanes.length * 2}, auto) ` : ""}1fr`;
  const slotKey = (s: Slot) => `${s.lane}|${s.column}|${s.done ? 1 : 0}`;
  const drop = (slot: Slot) => {
    setOver(undefined);
    if (!dragged) return;
    const column = model.columns.find((c) => c.name === slot.column);
    if (!column?.stateMappings?.[dragged.externalType ?? ""]) { toast({ title: `"${slot.column}" não aceita ${dragged.externalType}`, description: "No Azure DevOps essa coluna não tem estado mapeado para esse tipo de item." }); return; }
    move.mutate({ item: dragged, slot });
    setDragged(undefined);
  };
  const fold = (id: string) => setFoldedColumns((s) => ({ ...s, [id]: !s[id] }));

  /** The drop cells of one column in one grid row: one, or Doing and Done when the column is split. */
  const cells = (p: (typeof placed)[number], gridRow: string, lane?: string, minHeight?: boolean) => {
    if (p.folded) return [
      <div key={`${lane}|${p.c.id}`} className="mr-1 border-t-2 border-border bg-muted pt-3 text-center text-sm" style={{ gridColumn: p.start, gridRow }}>
        <span className="whitespace-nowrap [writing-mode:vertical-rl]">{p.c.name}</span>
      </div>,
    ];
    return (p.c.isSplit ? [false, true] : [undefined]).map((done, i) => {
      const slot: Slot = { column: p.c.name, done, lane };
      const key = slotKey(slot);
      const cell = model.cards.filter((k) => k.column === p.c.name && (lane === undefined || k.lane === lane) && (done === undefined || k.done === done));
      const split = done === undefined ? "mr-1" : done ? "mr-1 pl-0.5" : "border-r border-dotted border-r-foreground/70 pr-0.5";
      return (
        <div key={key} onDragOver={(e) => { e.preventDefault(); if (over !== key) setOver(key); }} onDragLeave={() => setOver((o) => (o === key ? undefined : o))} onDrop={() => drop(slot)}
          className={`flex min-w-0 flex-col border-t-2 border-t-border pb-2 ${split} ${minHeight ? "min-h-[150px]" : ""} ${over === key ? "bg-accent" : "bg-muted"}`} style={{ gridColumn: p.start + i, gridRow }}>
          {done !== undefined && <span className="p-2 pb-0">{done ? "Done" : "Doing"}</span>}
          {cell.map(({ item }) => <Card key={item.id} item={item} def={def as Def} fill={model.fill} tagStyle={model.tagStyle} dragging={dragged?.id === item.id}
            onDragStart={() => setDragged(item)} onDragEnd={() => { setDragged(undefined); setOver(undefined); }} onOpen={() => setOpened(item.id)} />)}
        </div>
      );
    });
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <div className="relative w-64">
          <MagnifyingGlassIcon className="absolute left-2.5 top-[7px] h-3.5 w-3.5 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filtrar por palavra-chave" aria-label="Filtrar o board"
            className="h-7 w-full rounded-sm border bg-card pl-8 pr-7 text-xs outline-none focus:border-primary" />
          {search && <button onClick={() => setSearch("")} className="absolute right-2 top-2 text-muted-foreground hover:text-foreground" aria-label="Limpar"><XIcon className="h-3.5 w-3.5" /></button>}
        </div>
        <span className="text-xs text-muted-foreground">{model.cards.length} itens</span>
        <Button variant="ghost" size="sm" className="ml-auto h-7 gap-1.5 text-xs" onClick={() => aiApi.adoBoard(connection.id, true).then(() => { qc.invalidateQueries({ queryKey: ["ado-board", connection.id] }); })} title="Ler de novo a definição do board no Azure DevOps">
          <ArrowsClockwiseIcon className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />Atualizar definição
        </Button>
        {move.isPending && <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><CircleNotchIcon className="h-3.5 w-3.5 animate-spin" />Movendo no Azure…</span>}
      </div>

      <div className="min-h-0 flex-1 overflow-auto bg-background" role="region" aria-label={`Board ${def?.boardName} do time ${def?.team}`}>
        <div className="grid min-h-full px-4 text-xs" style={{ gridTemplateColumns: template, gridTemplateRows: rows }}>
          <div className="sticky top-0 z-10 bg-background" style={{ gridColumn: "1 / -1", gridRow: 1 }} />
          {placed.map((p) => {
            const c = p.c;
            if (p.folded) return (
              <div key={c.id} className="sticky top-0 z-20 mr-1 grid place-items-center bg-background pb-1 pt-4" style={{ gridColumn: p.start, gridRow: 1 }}>
                <button type="button" onClick={() => fold(c.id)} aria-expanded={false} aria-label={`Expandir a coluna ${c.name}`} title={c.name}><CaretRightIcon className="h-4 w-4" /></button>
              </div>
            );
            const count = model.cards.filter((k) => k.column === c.name).length;
            const overLimit = !!c.itemLimit && count > c.itemLimit;
            return (
              <div key={c.id} className="sticky top-0 z-20 mr-1 flex min-w-0 items-start justify-between gap-2 bg-background px-4 pb-1 pt-4 text-base" style={{ gridColumn: `${p.start} / ${p.end}`, gridRow: 1 }}>
                <span className="flex min-w-0 items-center gap-1">
                  <h2 className="font-normal [overflow-wrap:anywhere]">{c.name}</h2>
                  {c.description && <span title={c.description} className="shrink-0"><InfoIcon className="h-3.5 w-3.5" aria-label="Definição da coluna" /></span>}
                </span>
                {outside(c) ? (
                  <button type="button" onClick={() => fold(c.id)} aria-expanded aria-label={`Recolher a coluna ${c.name}`} className="shrink-0 self-center"><CaretLeftIcon className="h-4 w-4" /></button>
                ) : (
                  <span className="shrink-0 whitespace-nowrap">
                    <span className={`text-lg leading-none ${overLimit ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>{count}</span>
                    {!!c.itemLimit && <><span className="text-sm">/</span><span className="text-xs">{c.itemLimit}</span></>}
                  </span>
                )}
              </div>
            );
          })}

          {placed.flatMap((p) => (!laned ? cells(p, "2") : outside(p.c) ? cells(p, "2 / -1") : []))}

          {laned && model.lanes.map((lane, i) => {
            const closed = closedLanes[lane];
            const color = model.laneColors[lane];
            const Chevron = closed ? CaretUpIcon : CaretDownIcon;
            return (
              <div key={lane || "__default"} className="contents">
                <button type="button" onClick={() => setClosedLanes((s) => ({ ...s, [lane]: !s[lane] }))} aria-expanded={!closed}
                  className={`mr-1 mt-1 flex items-center px-2 py-1 text-left text-xs ${color ? "" : lane ? "bg-primary/15" : "bg-secondary"}`}
                  style={{ gridColumn: laneSpan, gridRow: 2 + 2 * i, backgroundColor: color, color: color ? (isDark(color) ? "#fff" : "#000") : undefined }}>
                  <span className="sticky left-2 inline-flex max-w-[250px] items-center gap-1.5">
                    <Chevron className="h-3 w-3 shrink-0" weight="bold" /><span className="truncate">{lane || "Padrão"}</span>
                  </span>
                </button>
                {!closed && inner.flatMap((p) => cells(p, String(3 + 2 * i), lane, true).map((el) => <div key={el.key} className="contents [&>*]:mt-1">{el}</div>))}
              </div>
            );
          })}
        </div>
      </div>
      <WorkItemDialog ticketId={opened} onClose={() => { setOpened(undefined); qc.invalidateQueries({ queryKey: ["board-query"] }); }} />
    </>
  );
}

const hex = (color?: string) => (color ? `#${color.replace(/^#/, "").slice(-6)}` : undefined);
const isDark = (color: string) => { const n = parseInt(color.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 150; };

function Card({ item, def, fill, tagStyle, dragging, onDragStart, onDragEnd, onOpen }: { item: Ticket; def: Def; fill: AdoCardRule[]; tagStyle: AdoCardRule[]; dragging: boolean; onDragStart: () => void; onDragEnd: () => void; onOpen: () => void }) {
  const type = item.externalType ?? "";
  const color = hex(def.types?.[type]?.color) ?? KIND_META[kindFromAdoType(type)].color;
  const Icon = KIND_META[kindFromAdoType(type)].icon;
  const rule = fill.find((r) => matches(r, item));
  const s = rule?.settings ?? {};
  const shown = def.cardSettings?.cards?.[type] ?? [];
  const has = (ref: string) => shown.length === 0 || shown.some((x) => x.fieldIdentifier === ref);
  const fields = shown.length ? shown.filter((x) => x.fieldIdentifier && !["System.Id", "System.Title", "System.AssignedTo", "System.Tags"].includes(x.fieldIdentifier)) : [{ fieldIdentifier: "System.Parent" }];
  const tags = has("System.Tags") ? String(f(item, "System.Tags") ?? "").split(";").map((t) => t.trim()).filter(Boolean) : [];
  const who = item.externalAssigneeName ?? item.assignedTo?.name;
  const text = (v: unknown) => (typeof v === "number" ? new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(v) : /^\d{4}-\d\d-\d\dT/.test(String(v)) ? new Date(String(v)).toLocaleDateString("pt-BR") : String(v));
  const parentType = item.parent?.externalType ?? "";
  const ParentIcon = KIND_META[kindFromAdoType(parentType)].icon;
  return (
    <article draggable onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={onOpen} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen()}
      className={`group mx-2 mt-2 flex min-w-0 cursor-pointer rounded bg-card text-card-foreground shadow-[0_3.2px_7.2px_0_rgba(0,0,0,.132),0_.6px_1.8px_0_rgba(0,0,0,.108)] outline-none focus-visible:ring-2 focus-visible:ring-primary ${dragging ? "opacity-40" : ""}`}
      style={{ backgroundColor: s["background-color"] || undefined, color: s["background-color"] ? "#201f1e" : undefined }} title={rule ? `Estilo "${rule.name}" do board` : undefined}>
      <div className="w-1 shrink-0 rounded-l" style={{ backgroundColor: color }} />
      <div className="min-w-0 flex-1 rounded-r border border-l-0 border-black/10 p-3 group-focus:border-primary dark:border-white/10">
        <p className="leading-[1.4] [overflow-wrap:anywhere]" style={{ color: s["title-color"] || undefined, fontWeight: s["title-font-weight"] || undefined, fontStyle: s["title-font-style"] || undefined, textDecoration: s["title-text-decoration"] || undefined }}>
          <Icon className="mr-2 inline h-3.5 w-3.5 -translate-y-px" style={{ color }} aria-label={type} />
          {has("System.Id") && <span className="mr-2 font-semibold tabular-nums">{item.externalId}</span>}
          <span className="hover:underline">{item.title}</span>
        </p>
        {has("System.AssignedTo") && (
          <div className="mt-1.5 flex items-center gap-2">
            <Avatar name={who} size={20} /><span className={`truncate ${who ? "" : "opacity-60"}`}>{who ?? "Unassigned"}</span>
          </div>
        )}
        <div className="mt-0.5">
          {fields.map((x) => {
            const ref = x.fieldIdentifier!;
            if (ref === "System.Parent") return item.parent && (
              <div key={ref} className="mt-1.5 flex items-center">
                <span className="mr-1 w-2/5 shrink-0 truncate py-px opacity-60">Parent</span>
                <span className="flex min-w-0 flex-1 items-center" title={item.parent.title}>
                  <ParentIcon className="h-3.5 w-3.5 shrink-0" style={{ color: hex(def.types?.[parentType]?.color) ?? KIND_META[kindFromAdoType(parentType)].color }} aria-label={parentType || undefined} />
                  <span className="truncate pl-1">{item.parent.title}</span>
                </span>
              </div>
            );
            const v = f(item, ref);
            const empty = v === undefined || v === null || v === "";
            if (empty && String("showEmptyFields" in x ? x.showEmptyFields : "").toLowerCase() !== "true") return null;
            return (
              <div key={ref} className="mt-1.5 flex items-center">
                <span className="mr-1 w-2/5 shrink-0 truncate py-px opacity-60">{def.fieldNames?.[ref] ?? ref}</span>
                <span className="min-w-0 flex-1 truncate py-px pl-0.5">{empty ? "" : text(v)}</span>
              </div>
            );
          })}
        </div>
        {tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {tags.map((t) => {
              const ts = tagStyle.find((r) => r.name.toLowerCase() === t.toLowerCase())?.settings;
              return <span key={t} className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[11px] dark:bg-white/10" style={ts ? { backgroundColor: ts["background-color"], color: ts.color } : undefined}>{t}</span>;
            })}
          </div>
        )}
        <CardPipeline ticketId={item.id} adoWorkItemId={Number(item.externalId) || undefined} />
      </div>
    </article>
  );
}

/**
 * Project → team → board, as in the Azure DevOps header: lists what the connection's token reaches and switches the
 * mirrored board. The choice belongs to the connection, so it changes the board for everyone in the workspace.
 */
export function AdoBoardSwitcher({ connection }: { connection: AdoConnectionView }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [project, setProject] = useState(connection.projectName);
  const [team, setTeam] = useState(connection.boardTeam ?? "");
  const { data, isFetching, error } = useQuery({
    queryKey: ["ai-ado-discover", connection.id, project, team],
    queryFn: () => aiApi.adoDiscover({ connectionId: connection.id, project: project || undefined, team: team || undefined }),
    retry: false, staleTime: 5 * 60_000, placeholderData: (prev) => prev,
  });
  const select = useMutation({
    mutationFn: async (board: string) => {
      const saved = await aiApi.selectAdoBoard(connection.id, { project, team, board });
      await aiApi.syncAdo(connection.id).catch(() => undefined); // the scheduled sync retries; the board still opens
      return saved;
    },
    onSuccess: () => { for (const key of [["ai-ado"], ["ado-board"], ["board-query"]]) qc.invalidateQueries({ queryKey: key }); },
    onError: (e: Error) => toast({ title: "Não foi possível abrir esse board", description: e.message, variant: "destructive" }),
  });
  const current = project === connection.projectName && team === (connection.boardTeam ?? "") ? connection.boardName ?? "" : "";
  const trigger = "h-7 w-auto max-w-[230px] gap-1.5 border-transparent bg-transparent px-2 text-[13px] font-medium shadow-none hover:bg-secondary focus:ring-0";
  const withCurrent = (list: string[] | undefined, value: string) => (value && !(list ?? []).includes(value) ? [value, ...(list ?? [])] : list ?? []);
  return (
    <div className="flex flex-wrap items-center gap-0.5 text-[13px]" aria-label="Board do Azure DevOps">
      <Select value={project} onValueChange={(v) => { setProject(v); setTeam(""); }}>
        <SelectTrigger className={trigger} aria-label="Projeto do Azure DevOps"><SelectValue placeholder="Projeto" /></SelectTrigger>
        <SelectContent className="max-h-80">{withCurrent(data?.projects, project).map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
      </Select>
      <span className="text-muted-foreground/60">/</span>
      <Select value={team} onValueChange={setTeam} disabled={!project}>
        <SelectTrigger className={trigger} aria-label="Time"><SelectValue placeholder="Escolha o time" /></SelectTrigger>
        <SelectContent className="max-h-80">{withCurrent(data?.teams, team).map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
      </Select>
      <span className="text-muted-foreground/60">/</span>
      <Select value={current} onValueChange={(v) => select.mutate(v)} disabled={!team || select.isPending}>
        <SelectTrigger className={trigger} aria-label="Board"><SelectValue placeholder="Escolha o board" /></SelectTrigger>
        <SelectContent>{withCurrent(data?.boards, current).map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent>
      </Select>
      {(isFetching || select.isPending) && <CircleNotchIcon className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
      {select.isPending && <span className="text-xs text-muted-foreground">Lendo o board e sincronizando…</span>}
      {error && <span className="text-xs text-destructive" title={error instanceof Error ? error.message : undefined}>Não foi possível listar do Azure</span>}
    </div>
  );
}
