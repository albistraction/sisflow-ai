function normalizeBaseUrl(url: string): string {
  if (url.startsWith("/")) return url.replace(/\/$/, "");
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return `https://${url}`;
  }
  return url;
}

const raw = import.meta.env.VITE_API_BASE_URL;
if (!raw) throw new Error("VITE_API_BASE_URL is not set");
const BASE_URL = normalizeBaseUrl(raw);

export type Priority = "low" | "medium" | "high" | "critical";
export type TicketType = "bug" | "support" | "improvement";
export type TicketStatus = "open" | "in_progress" | "waiting_customer" | "closed";
export type CustomerStatus = "active" | "inactive";
export type Role = "admin" | "agent" | "client";
export type ProjectStatus = "active" | "inactive" | "archived";
export type SystemStatus = "active" | "inactive" | "maintenance";

export interface UserProfile {
  id: string;
  name?: string;
  avatarUrl?: string;
  role?: Role;
  createdAt?: string;
}

export interface Customer {
  id: string;
  name: string;
  tradeName?: string;
  document: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  logoUrl?: string;
  notes?: string;
  status?: CustomerStatus;
  createdAt?: string;
}

export interface Sla {
  id: string;
  name: string;
  responseTimeHours: number;
  resolutionTimeHours: number;
  firstResponseMinutes?: number;
  resolutionMinutes?: number;
  autoEscalatePercent: number;
}

export interface Category {
  id: string;
  name: string;
  type: "ticket" | "knowledge";
}

export interface AgentGroup {
  id: string;
  name: string;
  description?: string;
  members: UserProfile[];
  createdAt?: string;
}

export interface TicketStatusConfig {
  id: string;
  name: string;
  color: string;
  isDefault: boolean;
  isClosed: boolean;
  sortOrder: number;
  wipLimit?: number;
  category?: "BACKLOG" | "UNSTARTED" | "STARTED" | "COMPLETED" | "CANCELED";
  team?: Team;
  cardColor?: string;
  icon?: string;
  pauseSla?: boolean;
}

export interface TicketPriorityConfig {
  id: string;
  name: string;
  color: string;
  slaMultiplier: number;
  sortOrder: number;
}

export interface TicketTypeConfig {
  id: string;
  name: string;
  icon?: string;
  description?: string;
}

export interface TimeEntry {
  id: string;
  ticket?: Ticket;
  user: UserProfile;
  hours: number;
  description?: string;
  createdAt?: string;
  workDate: string;
  updatedAt?: string;
}

export interface TicketInteraction {
  id: string;
  user: UserProfile;
  message: string;
  isInternal: boolean;
  createdAt?: string;
  channel?: "PORTAL" | "EMAIL" | "INTERNAL" | "API";
  authorType?: "CUSTOMER" | "AGENT" | "SYSTEM";
  deliveredAt?: string;
  editedAt?: string;
  replyTo?: TicketInteraction;
}

export interface KnowledgeBaseArticle {
  id: string;
  title: string;
  content: string;
  isPublished: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuditEvent {
  id: string;
  actor: UserProfile;
  action: string;
  oldValue?: string;
  newValue?: string;
  createdAt?: string;
}

export interface UpdateProfileRequest {
  name: string;
  avatarUrl?: string;
}

export interface CreateAgentGroupRequest {
  name: string;
  description?: string;
}

export interface LogTimeRequest {
  hours: number;
  description?: string;
}

export interface CreateInteractionRequest {
  message: string;
  isInternal: boolean;
}

export interface TransferTicketRequest {
  targetAgentId: string;
  reason?: string;
}

export interface CreateTicketStatusRequest {
  name: string;
  color: string;
  isDefault: boolean;
  isClosed: boolean;
  sortOrder: number;
  wipLimit?: number | null;
  category?: "BACKLOG" | "UNSTARTED" | "STARTED" | "COMPLETED" | "CANCELED";
}

export interface CreateTicketPriorityRequest {
  name: string;
  color: string;
  slaMultiplier: number;
  sortOrder: number;
}

export interface CreateTicketTypeRequest {
  name: string;
  icon?: string;
  description?: string;
}

export interface CreateKnowledgeBaseRequest {
  title: string;
  content: string;
  isPublished: boolean;
}

export interface ExternalRelation {
  rel: "parent" | "child" | "related" | "predecessor" | "successor" | "duplicate" | "duplicateOf" | "artifact" | "hyperlink" | "attachment" | "other";
  name: string; id?: number; url?: string; title?: string; type?: string; state?: string; assignedTo?: string; ticketId?: string;
}
export interface Ticket {
  id: string;
  code?: number;
  title: string;
  description?: string;
  privateNotes?: string;
  status: TicketStatusConfig;
  priority: Priority;
  type: TicketType;
  customer?: Customer;
  createdBy?: UserProfile;
  assignedTo?: UserProfile;
  sla?: Sla;
  categories?: Category[];
  createdAt?: string;
  closedAt?: string;
  group?: AgentGroup;
  statusConfig?: TicketStatusConfig;
  priorityConfig?: TicketPriorityConfig;
  typeConfig?: TicketTypeConfig;
  sprint?: Sprint;
  storyPoints?: number;
  boardOrder?: number;
  parent?: Ticket;
  labels?: WorkLabel[];
  dueDate?: string;
  startDate?: string;
  estimateMinutes?: number;
  health?: "ON_TRACK" | "AT_RISK" | "OFF_TRACK";
  archivedAt?: string;
  sourceBranch?: string;
  githubPullRequestUrl?: string;
  externalSource?: string; externalId?: string; externalUrl?: string; externalState?: string; externalSyncedAt?: string;
  externalType?: string; externalAssigneeName?: string; externalAssigneeEmail?: string;
  /** Every field of the linked Azure DevOps item (reference name → value). */
  externalFields?: Record<string, unknown>;
  externalRelations?: ExternalRelation[];
  updatedAt?: string;
  project?: Project;
  team?: Team;
  workItemKind?: WorkItemKind;
  cardColor?: string;
  cardIcon?: string;
  rank?: number;
  severity?: "SEV1"|"SEV2"|"SEV3"|"SEV4";
  impact?: "EXTENSIVE"|"SIGNIFICANT"|"MODERATE"|"MINOR";
  environmentName?: string;
  reproductionSteps?: string;
  acceptanceCriteria?: string;
  resolutionSummary?: string;
  firstResponseAt?: string;
  escalatedAt?: string;
}
export interface Team { id:string;name:string;slug:string;description?:string;color:string;icon:string;defaultWipLimit?:number;active:boolean; }
export type WorkItemKind="INITIATIVE"|"EPIC"|"FEATURE"|"STORY"|"TASK"|"BUG"|"INCIDENT"|"REQUEST"|"CHANGE";
export interface Paged<T>{content:T[];totalElements:number;totalPages:number;number:number;size:number;}
export interface QueryDefinition{id:string;name:string;description?:string;queryText:string;columnsJson:string;shared:boolean;pinned:boolean;team?:Team;project?:Project;owner:UserProfile;}

export interface WorkLabel { id: string; name: string; color: string; description?: string; }
export interface WorkItemRelation { id: string; source: Ticket; target: Ticket; relationType: "BLOCKS" | "RELATES_TO" | "DUPLICATES"; createdBy?: UserProfile; createdAt?: string; }
export interface AppNotification { id: string; actor?: UserProfile; ticket?: Ticket; type: string; title: string; body?: string; linkUrl?: string; readAt?: string; createdAt: string; }
export interface SearchResult { id: string; code: number; title: string; status?: string; statusColor?: string; priority: Priority; type: TicketType; assignee?: string; project?: string; dueDate?: string; }
export interface AnalyticsOverview { openItems: number; completedThisWeek: number; overdue: number; unassigned: number; pointsByStatus: Array<{name:string;color:string;items:number;points:number}>; weeklyThroughput: Array<{day:string;completed:number}>; activeSprint?: Record<string, unknown>; }
export interface SavedView { id:string; name:string; viewType:"LIST"|"BOARD"|"ROADMAP"; filtersJson:string; shared:boolean; owner:UserProfile; }

export interface Sprint {
  id: string;
  name: string;
  goal?: string;
  state: "PLANNED" | "ACTIVE" | "COMPLETED";
  startsAt?: string;
  endsAt?: string;
  project?: Project;
  team?: Team;
}

export interface ScmIntegration {
  id: string;
  provider: "GITHUB" | "GITLAB";
  baseUrl?: string;
  repositoryOwner: string;
  repositoryName: string;
  enabled: boolean;
  project?: Project;
}

export interface JenkinsConnection {
  id: string;
  projectId: string;
  projectName: string;
  name: string;
  baseUrl: string;
  username: string;
  enabled: boolean;
  verified: boolean;
  version?: string;
  lastError?: string;
  lastCheckedAt?: string;
  webhookSecret?: string;
}

export interface JenkinsJob { fullName: string; name: string; url?: string; color: string; }
export interface JenkinsRun {
  id: string; external_id?: string; status: string; branch?: string; commit_sha?: string;
  commit_message?: string; actor?: string; url?: string; queued_at?: string; started_at?: string;
  finished_at?: string; duration_seconds?: number; test_total?: number; test_failed?: number;
  coverage_percent?: number; linked_work_items?: number;
}

export interface CreateTicketRequest {
  title: string;
  description?: string;
  priority: Priority;
  type: TicketType;
  customerId?: string;
  slaId?: string;
  projectId?: string;
  sprintId?: string;
  parentId?: string;
  assignedToId?: string;
  storyPoints?: number;
  estimateMinutes?: number;
  startDate?: string;
  dueDate?: string;
  health?: "ON_TRACK" | "AT_RISK" | "OFF_TRACK";
  teamId?: string;
  workItemKind?: WorkItemKind;
  cardColor?: string;
  cardIcon?: string;
  severity?: "SEV1"|"SEV2"|"SEV3"|"SEV4";
  impact?: "EXTENSIVE"|"SIGNIFICANT"|"MODERATE"|"MINOR";
  environmentName?: string;
  reproductionSteps?: string;
  acceptanceCriteria?: string;
}

export interface CreateCustomerRequest {
  name: string;
  tradeName?: string;
  document: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  logoUrl?: string;
  notes?: string;
}

export interface CreateSlaRequest {
  name: string;
  responseTimeHours: number;
  resolutionTimeHours: number;
  autoEscalatePercent?: number;
}

export interface SyncRequest {
  name?: string;
  avatarUrl?: string;
}

export interface UpdateCustomerRequest {
  name: string;
  tradeName?: string;
  document: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  logoUrl?: string;
  notes?: string;
}

export interface UpdateSlaRequest {
  name: string;
  responseTimeHours: number;
  resolutionTimeHours: number;
  autoEscalatePercent?: number;
}

export interface UpdateTicketRequest {
  title: string;
  code?: number;
  description?: string;
  privateNotes?: string;
  priority: Priority;
  type: TicketType;
  statusId: string;
  customerId: string;
  slaId: string;
}

export type AccessType = "vpn" | "link" | "ip" | "credential" | "other";
export type HomologationStatus = "pending" | "approved" | "rejected";

export interface Homologation {
  id: string;
  user: UserProfile;
  status: HomologationStatus;
  comment?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TicketAttachment {
  id: string;
  uploadedBy: UserProfile;
  fileName: string;
  fileUrl: string;
  fileSize?: number;
  mimeType?: string;
  createdAt?: string;
}

export interface CustomerAccess {
  id: string;
  label: string;
  type: AccessType;
  value: string;
  username?: string;
  password?: string;
  notes?: string;
  createdAt?: string;
}

export interface CreateCustomerAccessRequest {
  label: string;
  type: AccessType;
  value: string;
  username?: string;
  password?: string;
  notes?: string;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  system: System;
  githubRepository?: string;
  githubOwner?: string;
  pullRequestStatus?: TicketStatusConfig;
  status: ProjectStatus;
  createdAt?: string;
  updatedAt?: string;
  projectKey: string;
  color: string;
  icon: string;
  defaultTeam?: Team;
  supportEnabled: boolean;
  deliveryEnabled: boolean;
}

export interface System {
  id: string;
  name: string;
  description?: string;
  customer: Customer;
  version?: string;
  url?: string;
  status: SystemStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface GithubConfiguration {
  id: string;
  project: Project;
  webhookSecret?: string;
  enabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateProjectRequest {
  name: string;
  description?: string;
  systemId: string;
  githubRepository?: string;
  githubOwner?: string;
  pullRequestStatusId?: string;
  projectKey?: string;
  color?: string;
  icon?: string;
  defaultTeamId?: string;
  supportEnabled?: boolean;
  deliveryEnabled?: boolean;
}

export interface UpdateProjectRequest {
  name: string;
  description?: string;
  githubRepository?: string;
  githubOwner?: string;
  pullRequestStatusId?: string;
  status?: ProjectStatus;
  projectKey?: string;
  color?: string;
  icon?: string;
  defaultTeamId?: string;
  supportEnabled?: boolean;
  deliveryEnabled?: boolean;
}

export interface CreateSystemRequest {
  name: string;
  description?: string;
  customerId: string;
  version?: string;
  url?: string;
}

export interface UpdateSystemRequest {
  name: string;
  description?: string;
  version?: string;
  url?: string;
  status?: SystemStatus;
}

export interface CreateUserForCustomerRequest {
  userId: string;
  role?: Role;
}

export interface UpdateUserForCustomerRequest {
  name?: string;
  avatarUrl?: string;
  role?: Role;
  customerId?: string;
}

export interface CreateGithubConfigurationRequest {
  projectId: string;
  webhookSecret?: string;
  enabled?: boolean;
}

export interface UpdateGithubConfigurationRequest {
  webhookSecret?: string;
  enabled?: boolean;
}

export interface Permission {
  id: string;
  code: string;
  name: string;
  description?: string;
  category?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RoleEntity {
  id: string;
  code: string;
  name: string;
  description?: string;
  hierarchyLevel: number;
  permissions?: Permission[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CreatePermissionRequest {
  code: string;
  name: string;
  description?: string;
  category?: string;
}

export interface UpdatePermissionRequest {
  name: string;
  description?: string;
  category?: string;
}

export interface CreateRoleRequest {
  code: string;
  name: string;
  description?: string;
  hierarchyLevel: number;
}

export interface UpdateRoleRequest {
  name: string;
  description?: string;
  hierarchyLevel: number;
}

/**
 * Returns the URL as-is if it already points to the backend, otherwise
 * converts a legacy Supabase Storage URL to a backend proxy URL.
 */
export function translateError(code: string): string {
  switch (code) {
    case "AUTH_INVALID_CREDENTIALS": return "E-mail ou senha incorretos.";
    case "AUTH_EMAIL_NOT_CONFIRMED": return "E-mail não confirmado. Verifique sua caixa de entrada.";
    case "AUTH_TOKEN_INVALID": return "Link inválido ou expirado.";

    case "NOT_FOUND": return "Recurso não encontrado.";
    case "CONFLICT": return "Este registro já existe.";
    case "FORBIDDEN": return "Você não tem permissão para realizar esta ação.";
    case "UNAUTHORIZED": return "Sessão expirada. Faça login novamente.";
    case "VALIDATION_ERROR": return "Dados inválidos. Verifique os campos e tente novamente.";
    case "BAD_REQUEST": return "Requisição inválida.";
    case "FILE_TYPE_NOT_ALLOWED": return "Tipo de arquivo não permitido.";
    case "FILE_TOO_LARGE": return "Arquivo muito grande.";
    case "INTERNAL_ERROR": return "Erro interno. Tente novamente em instantes.";
    default: return "Ocorreu um erro inesperado.";
  }
}


/**
 * Uploads a file to the backend and returns its public URL.
 */
export async function uploadFile(file: File, bucket = "avatars"): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  form.append("bucket", bucket);
  const res = await fetch(`${BASE_URL}/files/upload`, {
    method: "POST",
    credentials: "include",
    body: form,
  });
  if (!res.ok) throw new Error(await res.text().catch(() => `Erro ${res.status}`));
  const { url } = await res.json();
  return url;
}


// ── Project knowledge base (docs/kb in the repository, mirrored and edited here) ──
export interface KbSpace {
  projectId: string; projectName: string; projectKey: string; documentCount: number; pendingExport: number;
  templateId: string; gitRoot: string; publicEnabled: boolean; publicSlug?: string | null; publicBusinessOnly: boolean;
  publicSchema: boolean; publicAll: boolean; publicTitle?: string | null; lastSyncCommit?: string | null; lastSyncAt?: string | null; repositories: string[];
}
export interface KbDocumentSummary {
  id: string; path: string; title: string; docType?: string | null; summary?: string | null; visibility: "private" | "public";
  source: "manual" | "git" | "schema" | "ai"; version: number; pendingExport: boolean; updatedAt: string;
}
export interface KbDocument extends KbDocumentSummary { projectId: string; gitCommit?: string | null; content: string }
export interface KbVersion { version: number; title: string; source: string; authorId?: string | null; createdAt: string }
export interface KbVersionContent { version: number; title: string; content: string; source: string; createdAt: string }
export interface KbSearchHit { projectId: string; projectName: string; documentId: string; path: string; title: string; docType?: string | null; summary?: string | null; snippet?: string | null }
export interface KbSchema { databaseName: string; version: number; adapter?: string | null; sourceCommit?: string | null; tableCount: number; changes?: string | null; createdAt: string }
export interface KbSettings { publicEnabled?: boolean; publicSlug?: string; publicBusinessOnly?: boolean; publicSchema?: boolean; publicAll?: boolean; publicTitle?: string; templateId?: string; gitRoot?: string }
export interface KbPublicSpace { title: string; projectName: string; businessOnly: boolean; documents: Array<{ path: string; title: string; docType?: string | null }> }
export interface KbPublicDocument { path: string; title: string; docType?: string | null; body: string; updatedAt: string }

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers, credentials: "include" });

  // Authentication lives in HttpOnly cookies; JavaScript never handles bearer tokens.
  if (res.status === 401 && !path.startsWith("/auth/")) {
    throw new Error("UNAUTHORIZED");
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    try {
      const json = JSON.parse(text);
      // Backend returns { code, status } — use code if present, else fall back
      const msg = json.code || json.detail || json.message || json.error || `Erro ${res.status}`;
      throw new Error(msg);
    } catch (e) {
      if (e instanceof SyntaxError) throw new Error(text || `Erro ${res.status}`);
      throw e;
    }
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

async function apiFetchText(path: string): Promise<string> {
  const res = await fetch(`${BASE_URL}${path}`, { credentials: "include" });
  if (res.status === 401) throw new Error("UNAUTHORIZED");
  if (!res.ok) throw new Error((await res.text().catch(() => "")) || `Erro ${res.status}`);
  return res.text();
}

export const api = {
  get: async <T = any>(path: string) => ({ data: await apiFetch<T>(path) }),
  post: async <T = any>(path: string, body?: unknown) => ({ data: await apiFetch<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }) }),
  patch: async <T = any>(path: string, body?: unknown) => ({ data: await apiFetch<T>(path, { method: "PATCH", body: body === undefined ? undefined : JSON.stringify(body) }) }),
  put: async <T = any>(path: string, body?: unknown) => ({ data: await apiFetch<T>(path, { method: "PUT", body: body === undefined ? undefined : JSON.stringify(body) }) }),
  delete: async <T = any>(path: string) => ({ data: await apiFetch<T>(path, { method: "DELETE" }) }),
  health: () => apiFetch<Record<string, unknown>>("/health"),

  // ── Auth (proxied through backend — no Supabase URLs exposed) ──────────────
  login: (email: string, password: string) =>
    apiFetch<{ status: "authenticated"; expiresIn: number }>("/auth/login", {
      method: "POST", body: JSON.stringify({ email, password }),
    }),
  register: (fullName: string, organizationName: string, email: string, password: string) =>
    apiFetch<{ status: string; workspaceSlug: string }>("/auth/register", {
      method: "POST", body: JSON.stringify({ fullName, organizationName, email, password }),
    }),
  resetPassword: (email: string) =>
    apiFetch<{ status: string }>("/auth/reset-password", {
      method: "POST", body: JSON.stringify({ email }),
    }),
  confirmResetPassword: (token: string, password: string) =>
    apiFetch<void>("/auth/reset-password/confirm", {
      method: "POST", body: JSON.stringify({ token, password }),
    }),
  confirmEmail: (token: string) => apiFetch<{ status: "authenticated"; expiresIn: number }>(`/auth/confirm-email?token=${encodeURIComponent(token)}`),
  refreshSession: () => apiFetch<{ status: "authenticated"; expiresIn: number }>("/auth/refresh", { method: "POST" }),
  logout: () => apiFetch<void>("/auth/logout", { method: "POST" }),

  listTickets: () => apiFetch<Ticket[]>("/tickets"),
  runQuery: (query:string,page=0,size=200) => apiFetch<Paged<Ticket>>(`/queries/run?q=${encodeURIComponent(query)}&page=${page}&size=${size}`),
  listQueries:()=>apiFetch<QueryDefinition[]>("/queries"),
  createQuery:(body:{name:string;description?:string;queryText:string;columnsJson?:string;shared?:boolean;pinned?:boolean;teamId?:string;projectId?:string})=>apiFetch<QueryDefinition>("/queries",{method:"POST",body:JSON.stringify(body)}),
  deleteQuery:(id:string)=>apiFetch<void>(`/queries/${id}`,{method:"DELETE"}),
  listTeams:()=>apiFetch<Team[]>("/teams"),
  createTeam:(body:{name:string;slug?:string;description?:string;color?:string;icon?:string;defaultWipLimit?:number})=>apiFetch<Team>("/teams",{method:"POST",body:JSON.stringify(body)}),
  updateTeam:(id:string,body:Record<string,unknown>)=>apiFetch<Team>(`/teams/${id}`,{method:"PUT",body:JSON.stringify(body)}),
  listTeamMembers:(id:string)=>apiFetch<any[]>(`/teams/${id}/members`),
  setTeamMember:(id:string,body:{userId:string;role:string;capacityHours?:number})=>apiFetch<void>(`/teams/${id}/members`,{method:"PUT",body:JSON.stringify(body)}),
  removeTeamMember:(id:string,userId:string)=>apiFetch<void>(`/teams/${id}/members/${userId}`,{method:"DELETE"}),
  listTeamProjects:(id:string)=>apiFetch<any[]>(`/teams/${id}/projects`),
  attachTeamProject:(id:string,projectId:string,role="CONTRIBUTOR")=>apiFetch<void>(`/teams/${id}/projects/${projectId}?role=${role}`,{method:"PUT"}),
  detachTeamProject:(id:string,projectId:string)=>apiFetch<void>(`/teams/${id}/projects/${projectId}`,{method:"DELETE"}),
  supportQueue:(teamId?:string,projectId?:string)=>apiFetch<any[]>(`/support/queue?${teamId?`teamId=${teamId}&`:""}${projectId?`projectId=${projectId}`:""}`),
  supportReply:(id:string,message:string)=>apiFetch<TicketInteraction>(`/support/items/${id}/reply`,{method:"POST",body:JSON.stringify({message})}),
  supportNote:(id:string,message:string)=>apiFetch<TicketInteraction>(`/support/items/${id}/notes`,{method:"POST",body:JSON.stringify({message})}),
  claimSupport:(id:string)=>apiFetch<Ticket>(`/support/items/${id}/claim`,{method:"PUT"}),
  escalateSupport:(id:string,message?:string)=>apiFetch<Ticket>(`/support/items/${id}/escalate`,{method:"PUT",body:message?JSON.stringify({message}):undefined}),
  deliveryOverview:(projectId:string)=>apiFetch<any>(`/delivery/overview?projectId=${projectId}`),
  createEnvironment:(body:Record<string,unknown>)=>apiFetch<any>("/delivery/environments",{method:"POST",body:JSON.stringify(body)}),
  requestDeployment:(body:Record<string,unknown>)=>apiFetch<any>("/delivery/deployments",{method:"POST",body:JSON.stringify(body)}),
  decideDeployment:(id:string,status:"APPROVED"|"REJECTED",comment?:string)=>apiFetch<any>(`/delivery/deployments/${id}/decision`,{method:"PUT",body:JSON.stringify({status,comment})}),
  rollbackDeployment:(id:string,notes?:string)=>apiFetch<any>(`/delivery/deployments/${id}/rollback`,{method:"POST",body:JSON.stringify({notes})}),
  getTicket: (id: string) => apiFetch<Ticket>(`/tickets/${id}`),
  checkTicketCode: (code: number, excludeId?: string) =>
    apiFetch<boolean>(`/tickets/check-code?code=${code}${excludeId ? `&excludeId=${excludeId}` : ""}`),
  createTicket: (body: CreateTicketRequest) =>
    apiFetch<Ticket>("/tickets", { method: "POST", body: JSON.stringify(body) }),
  updateTicket: (id: string, body: UpdateTicketRequest) =>
    apiFetch<Ticket>(`/tickets/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  moveWorkItem: (id: string, body: { statusId: string; sprintId?: string; boardOrder?: number }) =>
    apiFetch<Ticket>(`/board/items/${id}/move`, { method: "PUT", body: JSON.stringify(body) }),
  listSprints: () => apiFetch<Sprint[]>("/sprints"),
  createSprint: (body: { name: string; goal?: string; projectId?: string; teamId?: string; startsAt?: string; endsAt?: string }) =>
    apiFetch<Sprint>("/sprints", { method: "POST", body: JSON.stringify(body) }),
  changeSprintState: (id: string, state: Sprint["state"]) =>
    apiFetch<Sprint>(`/sprints/${id}/state`, { method: "PUT", body: JSON.stringify({ state }) }),
  listIntegrations: () => apiFetch<ScmIntegration[]>("/integrations"),
  createIntegration: (body: { provider: "GITHUB" | "GITLAB"; projectId?: string; baseUrl?: string; repositoryOwner: string; repositoryName: string; accessToken?: string; webhookSecret?: string }) =>
    apiFetch<ScmIntegration>("/integrations", { method: "POST", body: JSON.stringify(body) }),
  deleteIntegration: (id: string) => apiFetch<void>(`/integrations/${id}`, { method: "DELETE" }),
  listJenkinsConnections: () => apiFetch<JenkinsConnection[]>("/jenkins/connections"),
  createJenkinsConnection: (body: {projectId:string;name:string;baseUrl:string;username:string;apiToken:string;webhookSecret?:string}) =>
    apiFetch<JenkinsConnection>("/jenkins/connections", {method:"POST",body:JSON.stringify(body)}),
  testJenkinsConnection: (id:string) => apiFetch<JenkinsConnection>(`/jenkins/connections/${id}/test`, {method:"POST"}),
  discoverJenkinsJobs: (id:string) => apiFetch<JenkinsJob[]>(`/jenkins/connections/${id}/jobs`),
  registerJenkinsJob: (connectionId:string,body:{fullName:string;displayName:string;defaultBranch?:string}) =>
    apiFetch<any>(`/jenkins/connections/${connectionId}/jobs`, {method:"POST",body:JSON.stringify({...body,connectionId})}),
  deleteJenkinsConnection: (id:string) => apiFetch<void>(`/jenkins/connections/${id}`, {method:"DELETE"}),
  triggerJenkinsPipeline: (id:string,body:{parameters?:Record<string,string>;workItemIds?:string[]}) =>
    apiFetch<JenkinsRun>(`/jenkins/pipelines/${id}/trigger`, {
      method:"POST",
      headers:{"Idempotency-Key":crypto.randomUUID()},
      body:JSON.stringify(body),
    }),
  syncJenkinsPipeline: (id:string) => apiFetch<JenkinsRun[]>(`/jenkins/pipelines/${id}/sync`, {method:"POST"}),
  listJenkinsRuns: (id:string) => apiFetch<JenkinsRun[]>(`/jenkins/pipelines/${id}/runs`),
  jenkinsRunLog: (id:string) => apiFetchText(`/jenkins/runs/${id}/log`),
  patchWorkItem: (id: string, body: Record<string, unknown>) => apiFetch<Ticket>(`/work-items/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  listChildren: (id: string) => apiFetch<Ticket[]>(`/work-items/${id}/children`),
  search: (q: string) => apiFetch<SearchResult[]>(`/search?q=${encodeURIComponent(q)}`),
  roadmap: () => apiFetch<Ticket[]>("/work-items/roadmap"),
  analyticsOverview: () => apiFetch<AnalyticsOverview>("/analytics/overview"),
  listLabels: () => apiFetch<WorkLabel[]>("/labels"),
  createLabel: (body: {name:string;color:string;description?:string}) => apiFetch<WorkLabel>("/labels", {method:"POST",body:JSON.stringify(body)}),
  updateLabel: (id:string, body:{name:string;color:string;description?:string}) => apiFetch<WorkLabel>(`/labels/${id}`, {method:"PUT",body:JSON.stringify(body)}),
  deleteLabel: (id:string) => apiFetch<void>(`/labels/${id}`, {method:"DELETE"}),
  attachLabel: (labelId:string,ticketId:string) => apiFetch<Ticket>(`/labels/${labelId}/items/${ticketId}`, {method:"PUT"}),
  detachLabel: (labelId:string,ticketId:string) => apiFetch<Ticket>(`/labels/${labelId}/items/${ticketId}`, {method:"DELETE"}),
  listRelations: (ticketId:string) => apiFetch<WorkItemRelation[]>(`/work-items/${ticketId}/relations`),
  createRelation: (ticketId:string,body:{targetTicketId:string;relationType:WorkItemRelation["relationType"]}) => apiFetch<WorkItemRelation>(`/work-items/${ticketId}/relations`,{method:"POST",body:JSON.stringify(body)}),
  deleteRelation: (ticketId:string,id:string) => apiFetch<void>(`/work-items/${ticketId}/relations/${id}`,{method:"DELETE"}),
  subscription: (ticketId:string) => apiFetch<{subscribed:boolean}>(`/work-items/${ticketId}/subscription`),
  subscribe: (ticketId:string) => apiFetch<void>(`/work-items/${ticketId}/subscription`,{method:"PUT"}),
  unsubscribe: (ticketId:string) => apiFetch<void>(`/work-items/${ticketId}/subscription`,{method:"DELETE"}),
  listNotifications: () => apiFetch<AppNotification[]>("/notifications"),
  unreadNotificationCount: () => apiFetch<{count:number}>("/notifications/unread-count"),
  markNotificationRead: (id:string) => apiFetch<AppNotification>(`/notifications/${id}/read`,{method:"PUT"}),
  markAllNotificationsRead: () => apiFetch<{updated:number}>("/notifications/read-all",{method:"PUT"}),
  weekTimesheet: (start:string,userId?:string) => apiFetch<TimeEntry[]>(`/timesheet/week?start=${start}${userId?`&userId=${userId}`:""}`),
  createTimesheetEntry: (body:{ticketId:string;hours:number;description?:string;workDate:string}) => apiFetch<TimeEntry>("/timesheet",{method:"POST",body:JSON.stringify(body)}),
  updateTimesheetEntry: (id:string,body:{hours:number;description?:string;workDate:string}) => apiFetch<TimeEntry>(`/timesheet/${id}`,{method:"PUT",body:JSON.stringify(body)}),
  deleteTimesheetEntry: (id:string) => apiFetch<void>(`/timesheet/${id}`,{method:"DELETE"}),
  listSavedViews: () => apiFetch<SavedView[]>("/views"),
  createSavedView: (body:{name:string;viewType:"LIST"|"BOARD"|"ROADMAP";filtersJson:string;shared?:boolean}) => apiFetch<SavedView>("/views",{method:"POST",body:JSON.stringify(body)}),
  deleteSavedView: (id:string) => apiFetch<void>(`/views/${id}`,{method:"DELETE"}),

  listCustomers: () => apiFetch<Customer[]>("/customers"),
  createCustomer: (body: CreateCustomerRequest) =>
    apiFetch<Customer>("/customers", { method: "POST", body: JSON.stringify(body) }),
  updateCustomer: (id: string, body: UpdateCustomerRequest) =>
    apiFetch<Customer>(`/customers/${id}`, { method: "PUT", body: JSON.stringify(body) }),

  listSlas: () => apiFetch<Sla[]>("/slas"),
  createSla: (body: CreateSlaRequest) =>
    apiFetch<Sla>("/slas", { method: "POST", body: JSON.stringify(body) }),
  updateSla: (id: string, body: UpdateSlaRequest) =>
    apiFetch<Sla>(`/slas/${id}`, { method: "PUT", body: JSON.stringify(body) }),

  listUserProfile: (customerId: string) => apiFetch<UserProfile[]>(`/profile/customer/${customerId}`),
  getMe: () => apiFetch<UserProfile>("/profile/me"),
  getMyRoles: () => apiFetch<any[]>("/profile/me/roles"),
  syncProfile: (body: SyncRequest) =>
    apiFetch<UserProfile>("/profile/sync", { method: "POST", body: JSON.stringify(body) }),
  updateProfile: (body: UpdateProfileRequest) =>
    apiFetch<UserProfile>("/profile/me", { method: "PUT", body: JSON.stringify(body) }),

  // Time entries
  listTimeEntries: (ticketId: string) => apiFetch<TimeEntry[]>(`/tickets/${ticketId}/time-entries`),
  logTime: (ticketId: string, body: LogTimeRequest) =>
    apiFetch<TimeEntry>(`/tickets/${ticketId}/time-entries`, { method: "POST", body: JSON.stringify(body) }),
  deleteTimeEntry: (ticketId: string, entryId: string) =>
    apiFetch<void>(`/tickets/${ticketId}/time-entries/${entryId}`, { method: "DELETE" }),

  // Interactions
  listInteractions: (ticketId: string) => apiFetch<TicketInteraction[]>(`/tickets/${ticketId}/interactions`),
  postInteraction: (ticketId: string, body: CreateInteractionRequest) =>
    apiFetch<TicketInteraction>(`/tickets/${ticketId}/interactions`, { method: "POST", body: JSON.stringify(body) }),

  // Agent groups
  listAgentGroups: () => apiFetch<AgentGroup[]>("/agent-groups"),
  createAgentGroup: (body: CreateAgentGroupRequest) =>
    apiFetch<AgentGroup>("/agent-groups", { method: "POST", body: JSON.stringify(body) }),
  updateAgentGroup: (id: string, body: CreateAgentGroupRequest) =>
    apiFetch<AgentGroup>(`/agent-groups/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteAgentGroup: (id: string) => apiFetch<void>(`/agent-groups/${id}`, { method: "DELETE" }),
  addGroupMember: (groupId: string, userId: string) =>
    apiFetch<void>(`/agent-groups/${groupId}/members`, { method: "POST", body: JSON.stringify({ userId }) }),
  removeGroupMember: (groupId: string, userId: string) =>
    apiFetch<void>(`/agent-groups/${groupId}/members/${userId}`, { method: "DELETE" }),

  // Queue
  getMyQueue: () => apiFetch<Ticket[]>("/tickets/my-queue"),

  // Transfer
  transferTicket: (ticketId: string, body: TransferTicketRequest) =>
    apiFetch<Ticket>(`/tickets/${ticketId}/transfer`, { method: "POST", body: JSON.stringify(body) }),

  // Parametric config - statuses
  listTicketStatuses: () => apiFetch<TicketStatusConfig[]>("/ticket-statuses"),
  createTicketStatus: (body: CreateTicketStatusRequest) =>
    apiFetch<TicketStatusConfig>("/ticket-statuses", { method: "POST", body: JSON.stringify(body) }),
  updateTicketStatus: (id: string, body: CreateTicketStatusRequest) =>
    apiFetch<TicketStatusConfig>(`/ticket-statuses/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteTicketStatus: (id: string) => apiFetch<void>(`/ticket-statuses/${id}`, { method: "DELETE" }),

  // Parametric config - priorities
  listTicketPriorities: () => apiFetch<TicketPriorityConfig[]>("/ticket-priorities"),
  createTicketPriority: (body: CreateTicketPriorityRequest) =>
    apiFetch<TicketPriorityConfig>("/ticket-priorities", { method: "POST", body: JSON.stringify(body) }),
  updateTicketPriority: (id: string, body: CreateTicketPriorityRequest) =>
    apiFetch<TicketPriorityConfig>(`/ticket-priorities/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteTicketPriority: (id: string) => apiFetch<void>(`/ticket-priorities/${id}`, { method: "DELETE" }),

  // Parametric config - types
  listTicketTypes: () => apiFetch<TicketTypeConfig[]>("/ticket-types"),
  createTicketType: (body: CreateTicketTypeRequest) =>
    apiFetch<TicketTypeConfig>("/ticket-types", { method: "POST", body: JSON.stringify(body) }),
  updateTicketType: (id: string, body: CreateTicketTypeRequest) =>
    apiFetch<TicketTypeConfig>(`/ticket-types/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteTicketType: (id: string) => apiFetch<void>(`/ticket-types/${id}`, { method: "DELETE" }),

  // Project knowledge base
  kbSpaces: () => apiFetch<KbSpace[]>("/kb/spaces"),
  kbSpace: (projectId: string) => apiFetch<KbSpace>(`/kb/projects/${projectId}`),
  kbUpdateSettings: (projectId: string, body: KbSettings) => apiFetch<KbSpace>(`/kb/projects/${projectId}/settings`, { method: "PUT", body: JSON.stringify(body) }),
  kbDocuments: (projectId: string) => apiFetch<KbDocumentSummary[]>(`/kb/projects/${projectId}/documents`),
  kbDocument: (projectId: string, id: string) => apiFetch<KbDocument>(`/kb/projects/${projectId}/documents/${id}`),
  kbSave: (projectId: string, body: { path: string; content: string; baseVersion?: number }) =>
    apiFetch<KbDocument>(`/kb/projects/${projectId}/documents`, { method: "PUT", body: JSON.stringify(body) }),
  kbDelete: (projectId: string, id: string) => apiFetch<void>(`/kb/projects/${projectId}/documents/${id}`, { method: "DELETE" }),
  kbVersions: (projectId: string, id: string) => apiFetch<KbVersion[]>(`/kb/projects/${projectId}/documents/${id}/versions`),
  kbVersion: (projectId: string, id: string, version: number) => apiFetch<KbVersionContent>(`/kb/projects/${projectId}/documents/${id}/versions/${version}`),
  kbSchemas: (projectId: string) => apiFetch<KbSchema[]>(`/kb/projects/${projectId}/schemas`),
  kbSearch: (q: string, projectId?: string) => apiFetch<KbSearchHit[]>(`/kb/search?q=${encodeURIComponent(q)}${projectId ? `&projectId=${projectId}` : ""}`),
  kbInstallWorkflows: () => apiFetch<{ created: string[]; existing: string[] }>("/kb/workflows/install", { method: "POST" }),
  kbPublicSpace: (slug: string) => apiFetch<KbPublicSpace>(`/public/kb/${encodeURIComponent(slug)}`),
  kbPublicDocument: (slug: string, path: string) => apiFetch<KbPublicDocument>(`/public/kb/${encodeURIComponent(slug)}/document?path=${encodeURIComponent(path)}`),

  // Knowledge base
  listArticles: (q?: string) =>
    apiFetch<KnowledgeBaseArticle[]>(`/knowledge-base${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  createArticle: (body: CreateKnowledgeBaseRequest) =>
    apiFetch<KnowledgeBaseArticle>("/knowledge-base", { method: "POST", body: JSON.stringify(body) }),
  updateArticle: (id: string, body: CreateKnowledgeBaseRequest) =>
    apiFetch<KnowledgeBaseArticle>(`/knowledge-base/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteArticle: (id: string) => apiFetch<void>(`/knowledge-base/${id}`, { method: "DELETE" }),
  listTicketArticles: (ticketId: string) =>
    apiFetch<KnowledgeBaseArticle[]>(`/tickets/${ticketId}/knowledge-base`),
  linkArticle: (ticketId: string, articleId: string) =>
    apiFetch<void>(`/tickets/${ticketId}/knowledge-base/${articleId}`, { method: "POST" }),
  unlinkArticle: (ticketId: string, articleId: string) =>
    apiFetch<void>(`/tickets/${ticketId}/knowledge-base/${articleId}`, { method: "DELETE" }),

  // Audit
  listAuditEvents: (ticketId: string) => apiFetch<AuditEvent[]>(`/tickets/${ticketId}/audit`),

  // Customer accesses
  listCustomerAccesses: (customerId: string) => apiFetch<CustomerAccess[]>(`/customers/${customerId}/accesses`),
  createCustomerAccess: (customerId: string, body: CreateCustomerAccessRequest) =>
    apiFetch<CustomerAccess>(`/customers/${customerId}/accesses`, { method: "POST", body: JSON.stringify(body) }),
  deleteCustomerAccess: (customerId: string, id: string) =>
    apiFetch<void>(`/customers/${customerId}/accesses/${id}`, { method: "DELETE" }),

  // Customer users
  listCustomerUsers: (customerId: string) => apiFetch<UserProfile[]>(`/profile/customer/${customerId}`),
  createCustomerUser: (customerId: string, body: CreateUserForCustomerRequest) =>
    apiFetch<UserProfile>(`/profile/customer/${customerId}`, { method: "POST", body: JSON.stringify(body) }),
  updateCustomerUser: (userId: string, body: UpdateUserForCustomerRequest) =>
    apiFetch<UserProfile>(`/profile/${userId}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteCustomerUser: (userId: string) =>
    apiFetch<void>(`/profile/${userId}`, { method: "DELETE" }),

  // Homologations
  listHomologations: (ticketId: string) => apiFetch<Homologation[]>(`/tickets/${ticketId}/homologations`),
  assignHomologator: (ticketId: string, userId: string) =>
    apiFetch<Homologation>(`/tickets/${ticketId}/homologations`, { method: "POST", body: JSON.stringify({ userId }) }),
  decideHomologation: (ticketId: string, id: string, status: HomologationStatus, comment?: string) =>
    apiFetch<Homologation>(`/tickets/${ticketId}/homologations/${id}/decision`, { method: "PUT", body: JSON.stringify({ status, comment }) }),
  removeHomologator: (ticketId: string, id: string) =>
    apiFetch<void>(`/tickets/${ticketId}/homologations/${id}`, { method: "DELETE" }),

  // Attachments
  listAttachments: (ticketId: string) => apiFetch<TicketAttachment[]>(`/tickets/${ticketId}/attachments`),
  createAttachment: (ticketId: string, body: { fileName: string; fileUrl: string; fileSize?: number; mimeType?: string }) =>
    apiFetch<TicketAttachment>(`/tickets/${ticketId}/attachments`, { method: "POST", body: JSON.stringify(body) }),
  deleteAttachment: (ticketId: string, id: string) =>
    apiFetch<void>(`/tickets/${ticketId}/attachments/${id}`, { method: "DELETE" }),

  // Projects
  listProjects: () => apiFetch<Project[]>("/projects"),
  getProject: (id: string) => apiFetch<Project>(`/projects/${id}`),
  listProjectsBySystem: (systemId: string) => apiFetch<Project[]>(`/projects/system/${systemId}`),
  createProject: (body: CreateProjectRequest) =>
    apiFetch<Project>("/projects", { method: "POST", body: JSON.stringify(body) }),
  updateProject: (id: string, body: UpdateProjectRequest) =>
    apiFetch<Project>(`/projects/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteProject: (id: string) => apiFetch<void>(`/projects/${id}`, { method: "DELETE" }),

  // Systems
  listSystems: () => apiFetch<System[]>("/systems"),
  getSystem: (id: string) => apiFetch<System>(`/systems/${id}`),
  listSystemsByCustomer: (customerId: string) => apiFetch<System[]>(`/systems/customer/${customerId}`),
  createSystem: (body: CreateSystemRequest) =>
    apiFetch<System>("/systems", { method: "POST", body: JSON.stringify(body) }),
  updateSystem: (id: string, body: UpdateSystemRequest) =>
    apiFetch<System>(`/systems/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteSystem: (id: string) => apiFetch<void>(`/systems/${id}`, { method: "DELETE" }),

  // GitHub Configurations
  listGithubConfigurations: () => apiFetch<GithubConfiguration[]>("/github-configurations"),
  getGithubConfiguration: (id: string) => apiFetch<GithubConfiguration>(`/github-configurations/${id}`),
  getGithubConfigurationByProject: (projectId: string) => apiFetch<GithubConfiguration>(`/github-configurations/project/${projectId}`),
  createGithubConfiguration: (body: CreateGithubConfigurationRequest) =>
    apiFetch<GithubConfiguration>("/github-configurations", { method: "POST", body: JSON.stringify(body) }),
  updateGithubConfiguration: (id: string, body: UpdateGithubConfigurationRequest) =>
    apiFetch<GithubConfiguration>(`/github-configurations/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteGithubConfiguration: (id: string) => apiFetch<void>(`/github-configurations/${id}`, { method: "DELETE" }),

  // User Management (Admin only)
  listUsers: () => apiFetch<any[]>("/admin/users"),
  getUserRoles: () => apiFetch<any[]>("/admin/users/roles"),
  createUser: (body: { email: string; name: string; password: string }) =>
    apiFetch<{ id: string; email: string; name: string }>("/admin/users", { method: "POST", body: JSON.stringify(body) }),
  assignUserRole: (userId: string, roleId: string) =>
    apiFetch<any>(`/admin/users/${userId}/roles/${roleId}`, { method: "POST" }),
  removeUserRole: (userId: string, roleId: string) =>
    apiFetch<any>(`/admin/users/${userId}/roles/${roleId}`, { method: "DELETE" }),
  updateUser: (userId: string, body: { name?: string; avatarUrl?: string }) =>
    apiFetch<any>(`/admin/users/${userId}`, { method: "PUT", body: JSON.stringify(body) }),

  // Permissions Management (Admin only)
  listPermissions: () => apiFetch<Permission[]>("/api/v1/permissions"),
  getPermission: (id: string) => apiFetch<Permission>(`/api/v1/permissions/${id}`),
  getPermissionsByCategory: (category: string) => apiFetch<Permission[]>(`/api/v1/permissions/category/${category}`),
  createPermission: (body: CreatePermissionRequest) =>
    apiFetch<Permission>("/api/v1/permissions", { method: "POST", body: JSON.stringify(body) }),
  updatePermission: (id: string, body: UpdatePermissionRequest) =>
    apiFetch<Permission>(`/api/v1/permissions/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deletePermission: (id: string) => apiFetch<void>(`/api/v1/permissions/${id}`, { method: "DELETE" }),

  // Roles Management (Admin only)
  listRoles: () => apiFetch<RoleEntity[]>("/api/v1/roles"),
  getRole: (id: string) => apiFetch<RoleEntity>(`/api/v1/roles/${id}`),
  getRoleByCode: (code: string) => apiFetch<RoleEntity>(`/api/v1/roles/code/${code}`),
  createRole: (body: CreateRoleRequest) =>
    apiFetch<RoleEntity>("/api/v1/roles", { method: "POST", body: JSON.stringify(body) }),
  updateRole: (id: string, body: UpdateRoleRequest) =>
    apiFetch<RoleEntity>(`/api/v1/roles/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteRole: (id: string) => apiFetch<void>(`/api/v1/roles/${id}`, { method: "DELETE" }),

  // Role Permissions Management (Admin only)
  getRolePermissions: (roleId: string) => apiFetch<Permission[]>(`/api/v1/roles/${roleId}/permissions`),
  grantPermissionToRole: (roleId: string, permissionId: string) =>
    apiFetch<void>(`/api/v1/roles/${roleId}/permissions/${permissionId}`, { method: "POST" }),
  revokePermissionFromRole: (roleId: string, permissionId: string) =>
    apiFetch<void>(`/api/v1/roles/${roleId}/permissions/${permissionId}`, { method: "DELETE" }),
};
