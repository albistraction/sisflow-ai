import { BugIcon, ChatCenteredDotsIcon, CheckCircleIcon, CrownIcon, FileTextIcon, GitPullRequestIcon, ShieldWarningIcon, StackIcon, TrophyIcon } from "@phosphor-icons/react";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { Ticket, WorkItemKind } from "@/lib/api";

/** Work item types: one color per type (left border of cards, form header), Azure Boards style. */
export const KIND_META: Record<WorkItemKind, { label: string; color: string; icon: PhosphorIcon }> = {
  INITIATIVE: { label: "Iniciativa", color: "#E06C00", icon: StackIcon },
  EPIC: { label: "Épico", color: "#FF7B00", icon: CrownIcon },
  FEATURE: { label: "Feature", color: "#773B93", icon: TrophyIcon },
  STORY: { label: "História", color: "#009CCC", icon: FileTextIcon },
  TASK: { label: "Tarefa", color: "#F2CB1D", icon: CheckCircleIcon },
  BUG: { label: "Bug", color: "#CC293D", icon: BugIcon },
  INCIDENT: { label: "Incidente", color: "#B4009E", icon: ShieldWarningIcon },
  REQUEST: { label: "Solicitação", color: "#339947", icon: ChatCenteredDotsIcon },
  CHANGE: { label: "Mudança", color: "#5C2D91", icon: GitPullRequestIcon },
};
export const KINDS = Object.keys(KIND_META) as WorkItemKind[];

export function kindOf(item: Pick<Ticket, "workItemKind">) {
  return KIND_META[item.workItemKind ?? "TASK"] ?? KIND_META.TASK;
}

/** Azure DevOps type name (Epic, Feature, User Story, Product Backlog Item…) → SisFlow kind. */
export function kindFromAdoType(type?: string): WorkItemKind {
  const t = (type ?? "").toLowerCase();
  if (t.includes("bug")) return "BUG";
  if (t === "epic") return "EPIC";
  if (t === "feature") return "FEATURE";
  if (t.includes("story") || t.includes("backlog item") || t === "requirement") return "STORY";
  if (t.includes("incident") || t === "issue" || t === "impediment") return "INCIDENT";
  if (t.includes("change")) return "CHANGE";
  return "TASK";
}

/** Who the item is assigned to: the SisFlow user, else the name it has in Azure DevOps. */
export function assigneeName(item: Pick<Ticket, "assignedTo" | "externalAssigneeName">) {
  return item.assignedTo?.name ?? item.externalAssigneeName ?? undefined;
}

export function adoTags(item: Pick<Ticket, "externalFields">): string[] {
  const raw = item.externalFields?.["System.Tags"];
  return typeof raw === "string" ? raw.split(";").map((t) => t.trim()).filter(Boolean) : [];
}

/** The id people know the item by: the Azure DevOps id for synced items, else SF-<code>. */
export function displayId(item: Pick<Ticket, "externalSource" | "externalId" | "code">) {
  return item.externalSource === "ADO" && item.externalId ? item.externalId : `SF-${item.code ?? "—"}`;
}

export const PRIORITY_LABEL: Record<string, string> = { critical: "Crítica", high: "Alta", medium: "Média", low: "Baixa" };
export const PRIORITY_NUMBER: Record<string, number> = { critical: 1, high: 1, medium: 2, low: 3 };

export function initials(name?: string) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

const AVATAR_COLORS = ["#0078D4", "#8764B8", "#038387", "#CA5010", "#498205", "#C239B3", "#986F0B", "#4F6BED"];
export function avatarColor(seed?: string) {
  let h = 0;
  for (const c of seed ?? "") h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function Avatar({ name, size = 20 }: { name?: string; size?: number }) {
  return (
    <span className="inline-grid shrink-0 place-items-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.42), backgroundColor: name ? avatarColor(name) : "#a19f9d" }}>
      {name ? initials(name) : "?"}
    </span>
  );
}

export function StateDot({ color, size = 9 }: { color?: string; size?: number }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, backgroundColor: color ?? "#a19f9d" }} />;
}
