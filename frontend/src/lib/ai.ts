import { api, type Ticket } from "@/lib/api";

/** A team board exactly as Azure DevOps defines it (raw API objects). */
export interface AdoBoardColumn { id: string; name: string; itemLimit?: number; columnType: "incoming" | "inProgress" | "outgoing"; isSplit?: boolean; stateMappings: Record<string, string>; description?: string }
export interface AdoCardRule { name: string; isEnabled: string | boolean; filter?: string; clauses?: { fieldName: string; index: number; logicalOperator: string; operator: string; value: string }[]; settings: Record<string, string> }
export interface AdoBoardDefinition {
  team: string; boardName: string;
  board: { name: string; columns: AdoBoardColumn[]; rows: { id: string; name: string | null; color?: string }[];
    fields: { columnField: { referenceName: string }; rowField: { referenceName: string }; doneField: { referenceName: string } } };
  cardSettings?: { cards?: Record<string, { fieldIdentifier?: string; displayFormat?: string; displayType?: string; showEmptyFields?: string }[]> };
  cardRules?: { rules?: { fill?: AdoCardRule[]; tagStyle?: AdoCardRule[] } };
  backlog?: { backlogFields?: { typeFields?: Record<string, string> } };
}
/** The work item form as the ADO process defines it. */
export interface AdoFormLayout {
  pages?: { id: string; label: string; pageType: string; visible?: boolean; sections?: { id: string; groups?: { id: string; label: string; visible?: boolean;
    controls?: { id: string; label?: string; controlType?: string; visible?: boolean; readOnly?: boolean }[] }[] }[] }[];
}

/** A field of the Azure DevOps work item type. */
export interface AdoFieldDef {
  referenceName: string; name: string; type: string; readOnly: boolean; required: boolean;
  allowedValues: string[]; helpText?: string; identity: boolean;
}

export type RunStatus = "QUEUED" | "CLAIMED" | "RUNNING" | "WAITING_APPROVAL" | "SUCCEEDED" | "FAILED" | "CANCELED";
export type StepType = "AGENT" | "SHELL" | "GIT_COMMIT" | "GIT_PUSH" | "OPEN_PR" | "SET_STATE" | "COMMENT" | "APPROVAL" | "PR_CHECKS" | "FOLDER_ACCESS";
export type SpecialFolder = "DOCUMENTS" | "DOWNLOADS" | "DESKTOP" | "PICTURES" | "VIDEOS" | "MUSIC" | "HOME" | "REPO";

export interface AgentTokenView {
  id: string; name: string; tokenPrefix: string; tenantWide: boolean; customerId?: string; customerName?: string;
  lastUsedAt?: string; lastUsedHost?: string;
  expiresAt?: string; revokedAt?: string; createdAt: string;
}
export interface AdoConnectionView {
  id: string; name: string; organizationUrl: string; projectName: string; defaultRepository?: string; defaultTargetBranch: string;
  boardTeam?: string; boardName?: string;
  activeState: string; reviewState?: string; doneState?: string; defaultQuery?: string; enabled: boolean; verified: boolean;
  lastError?: string; lastCheckedAt?: string; projectId?: string;
  syncEnabled: boolean; syncQuery?: string; lastSyncedAt?: string; syncError?: string; syncStats?: string;
}
export type RepoProvider = "GITHUB" | "GITHUB_ENTERPRISE" | "AZURE_REPOS" | "GITLAB";
export interface GitAccountView {
  id: string; name: string; provider: "GITHUB" | "GITHUB_ENTERPRISE"; host: string; executor: "SERVER" | "RUNNER";
  hasToken: boolean; login?: string; verified: boolean; lastError?: string; createdAt: string;
}
export interface RepositoryView {
  id: string; provider: RepoProvider; host: string; owner: string; name: string; fullName: string; slug: string; cloneUrl?: string;
  webUrl?: string; defaultBranch: string; isDefault: boolean; projectId?: string; projectName?: string; projectKey?: string;
  customerId?: string; customerName?: string; gitAccountId?: string; adoConnectionId?: string; pullRequestVia?: "SERVER" | "RUNNER" | null;
  createdAt: string;
}
export interface RemoteRepo {
  fullName: string; name: string; cloneUrl?: string; webUrl?: string; defaultBranch: string; isPrivate: boolean; description?: string;
  slug: string; linkedRepositoryId?: string; linkedProjectId?: string;
}
export interface RemoteResult {
  status: "DONE" | "PENDING" | "FAILED" | "EXPIRED"; commandId?: string; repos?: RemoteRepo[]; repo?: RemoteRepo;
  linked?: RepositoryView; error?: string;
}
export interface RunPreview {
  projectId?: string; projectName?: string; customerName?: string; repositories: RepositoryView[]; defaultRepositoryId?: string; message?: string;
}
export interface NamedRef { id: string; name: string; projectKey?: string }
export interface AdoWorkItem {
  id: number; type: string; title: string; state: string; assignedTo?: string; tags?: string; areaPath?: string;
  iterationPath?: string; url?: string; priority?: number;
}
export interface WorkflowStep {
  type: StepType; name: string; prompt?: string; command?: string; message?: string; state?: string; draft?: boolean;
  targetBranch?: string; permissionMode?: string; model?: string; maxTurns?: number; continueOnError?: boolean; timeoutMinutes?: number; newSession?: boolean;
  folder?: SpecialFolder; subfolder?: string;
}
export interface WorkflowView {
  id: string; name: string; description?: string; steps: WorkflowStep[]; systemPrompt?: string; mcpServers?: Record<string, unknown> | null;
  allowedTools?: string; model?: string; permissionMode: string; branchPattern: string; keyPattern?: string; isDefault: boolean; githubMcp?: boolean; sisflowMcp?: boolean; useWorktree?: boolean; updatedAt?: string;
}
export interface RunView {
  id: string; workflowName: string; workflowId?: string; source: "SISFLOW" | "ADO" | "PROJECT"; ticketId?: string; adoConnectionId?: string;
  adoWorkItemId?: number; itemKey: string; title: string; repository?: string; baseBranch?: string; branchName?: string;
  status: RunStatus; currentStep: number; totalSteps: number; stepNames: string[]; runnerHost?: string; heartbeatAt?: string;
  pullRequestUrl?: string; resultSummary?: string; errorMessage?: string; createdAt: string; finishedAt?: string; sourceUrl?: string;
  repositoryId?: string; retryOfRunId?: string; resumeFromStep?: number;
  targetRunnerId?: string; targetRunnerName?: string; allowFallback?: boolean;
}
export type PrStageStatus = "SUCCESS" | "FAILED" | "RUNNING" | "PENDING" | "SKIPPED" | "CANCELED";
export interface PrStage { name: string; status: PrStageStatus; url?: string; durationSec?: number }
export interface PrPipeline { name: string; status: "SUCCESS" | "FAILED" | "RUNNING"; url?: string; stages: PrStage[] }
/** Pipeline of a card's pull request, as the runner last read it. */
export interface PrPipelineView {
  runId: string; ticketId?: string; adoWorkItemId?: number; itemKey: string; pullRequestUrl?: string;
  status: "SUCCESS" | "FAILED" | "RUNNING" | "NONE"; updatedAt: string; pipelines: PrPipeline[];
}
export interface QuestionView { id: string; runId: string; stepIndex?: number; question: string; answer?: string; answered: boolean; askedAt: string; answeredAt?: string }
export interface RunEvent { id: number; stepIndex?: number; level: string; kind: string; message: string; createdAt: string }
export interface StartRunInput {
  workflowId?: string; ticketId?: string; adoConnectionId?: string; adoWorkItemId?: number; repository?: string; repositoryId?: string;
  baseBranch?: string; extraInstructions?: string;
  /** Run without a card: the project to work on (e.g. documenting it) and an optional title. */
  projectId?: string; title?: string;
  /** Machine: runnerId, or anyRunner (first available of mine); neither = my default. allowFallback: another of mine when it is full/offline. */
  runnerId?: string; anyRunner?: boolean; allowFallback?: boolean;
}

// ── Remote workspace / machines ────────────────────────────────────────────
/** My default machine for one project (comes before my general order in Play). */
export interface RunnerProjectDefault { projectId: string; projectName: string; runnerId: string; runnerName: string }
export interface RunnerView {
  id: string; name: string; hostname?: string; os?: string; version?: string; rustdeskId?: string; online: boolean; lastSeenAt?: string;
  tokenName: string; customerName?: string; ownerName?: string; mine: boolean; activeRunId?: string; activeRunKey?: string; activeRunTitle?: string;
  /** host → Git account chosen for this machine (own machines only). */
  gitAccounts?: Record<string, string>;
  /** Runs at the same time; runs it is busy with; place in my order (0 = my default; null = I cannot use it); shared with the tenant. */
  maxRuns: number; busyRuns: number; position?: number | null; shared: boolean;
}
export interface RemoteAccess {
  idServer?: string; relayServer?: string; apiServer?: string; publicKey?: string; webClientUrl?: string; linkTemplate?: string;
  configString?: string; configured: boolean;
}
export type WorkspaceOp = "tree" | "file" | "diff" | "write" | "commit";
export interface CommandView { id: string; type: string; status: "PENDING" | "CLAIMED" | "DONE" | "FAILED" | "EXPIRED"; result?: unknown; error?: string }
export interface TreeEntry { name: string; path: string; type: "dir" | "file"; size?: number | null; status?: "A" | "M" | "D" | null }
export interface TreeResult { live: boolean; path: string; entries: TreeEntry[] }
export interface FileResult { path: string; size: number; content?: string; binary?: boolean; tooLarge?: boolean; live?: boolean }
export interface DiffFile { path: string; status: "A" | "M" | "D" | string; additions?: number; deletions?: number; binary?: boolean }
export interface DiffSnapshot {
  base?: string; branch?: string; head?: string; live?: boolean; uncommitted?: number; files: DiffFile[]; patch: string; truncated?: boolean;
  capturedAt?: string;
}

const j = <T,>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export const aiApi = {
  runners: () => j<RunnerView[]>(api.get("/ai/runners")),
  runnerOf: (runId: string) => j<RunnerView | "">(api.get(`/ai/runs/${runId}/runner`)).then((r) => (r ? r : null)),
  setRunnerMaxRuns: (runnerId: string, maxRuns: number) => j<RunnerView[]>(api.put(`/ai/runners/${runnerId}/max-runs`, { maxRuns })),
  runnerProjectDefaults: () => j<RunnerProjectDefault[]>(api.get("/ai/runners/project-defaults")),
  setRunnerProjectDefault: (projectId: string, runnerId: string | null) => j<RunnerProjectDefault[]>(api.put(`/ai/runners/project-defaults/${projectId}`, { runnerId })),
  setRunnerOrder: (runnerIds: string[]) => j<RunnerView[]>(api.put("/ai/runners/order", { runnerIds })),
  setRunnerGitAccounts: (runnerId: string, accountIds: string[]) => j<Record<string, string>>(api.put(`/ai/runners/${runnerId}/git-accounts`, { accountIds })),
  remoteAccess: () => j<RemoteAccess>(api.get("/ai/remote-access")),
  saveRemoteAccess: (body: Partial<RemoteAccess>) => j<RemoteAccess>(api.put("/ai/remote-access", body)),
  workspaceStart: (runId: string, op: WorkspaceOp, body?: { path?: string; content?: string; message?: string; push?: boolean }) =>
    j<CommandView>(api.post(`/ai/runs/${runId}/workspace/${op}`, body ?? {})),
  screenStart: (runnerId: string, sdp: string) => j<CommandView>(api.post(`/ai/runners/${runnerId}/screen`, { sdp })),
  workspaceCommand: (id: string) => j<CommandView>(api.get(`/ai/workspace-commands/${id}`)),
  runDiff: (runId: string) => j<DiffSnapshot | "">(api.get(`/ai/runs/${runId}/diff`)).then((d) => (d ? d : null)),
  followUp: (runId: string, body: { instruction: string; commitAndPush?: boolean }) => j<RunView>(api.post(`/ai/runs/${runId}/followup`, body)),
  tokens: () => j<AgentTokenView[]>(api.get("/ai/tokens")),
  createToken: (body: { name: string; tenantWide?: boolean; expiresInDays?: number; customerId?: string }) =>
    j<{ token: AgentTokenView; plaintext: string }>(api.post("/ai/tokens", body)),
  revokeToken: (id: string) => j<void>(api.delete(`/ai/tokens/${id}`)),

  adoConnections: () => j<AdoConnectionView[]>(api.get("/ai/ado/connections")),
  saveAdo: (id: string | undefined, body: Record<string, unknown>) =>
    j<AdoConnectionView>(id ? api.put(`/ai/ado/connections/${id}`, body) : api.post("/ai/ado/connections", body)),
  adoDiscover: (body: { connectionId?: string; organizationUrl?: string; personalAccessToken?: string; project?: string; team?: string }) =>
    j<{ projects: string[]; teams: string[]; boards: string[] }>(api.post("/ai/ado/discover", body)),
  selectAdoBoard: (connectionId: string, body: { project: string; team: string; board: string }) => j<AdoConnectionView>(api.put(`/ai/ado/connections/${connectionId}/board`, body)),
  adoBoard: (connectionId: string, refresh = false) => j<AdoBoardDefinition | null>(api.get(`/ai/ado/connections/${connectionId}/board${refresh ? "?refresh=true" : ""}`)),
  adoItemStates: (ticketId: string) => j<{ name: string; category: string; color?: string }[]>(api.get(`/ai/ado/items/${ticketId}/states`)),
  adoItemLayout: (ticketId: string) => j<AdoFormLayout | null>(api.get(`/ai/ado/items/${ticketId}/layout`)),
  adoItemMove: (ticketId: string, body: { column: string; done?: boolean; lane?: string }) => j<Ticket>(api.post(`/ai/ado/items/${ticketId}/move`, body)),
  adoItemFields: (ticketId: string) => j<AdoFieldDef[]>(api.get(`/ai/ado/items/${ticketId}/fields`)),
  adoItemPeople: (ticketId: string) => j<{ name: string; email?: string }[]>(api.get(`/ai/ado/items/${ticketId}/people`)),
  adoItemUpdate: (ticketId: string, fields: Record<string, unknown>) => j<Ticket>(api.patch(`/ai/ado/items/${ticketId}`, { fields })),
  syncAdo: (id: string) => j<AdoConnectionView>(api.post(`/ai/ado/connections/${id}/sync`)),
  testAdo: (id: string) => j<AdoConnectionView>(api.post(`/ai/ado/connections/${id}/test`)),
  deleteAdo: (id: string) => j<void>(api.delete(`/ai/ado/connections/${id}`)),
  adoWorkItems: (id: string, wiql?: string) =>
    j<AdoWorkItem[]>(api.get(`/ai/ado/connections/${id}/work-items?top=100${wiql ? `&wiql=${encodeURIComponent(wiql)}` : ""}`)),

  customers: () => j<NamedRef[]>(api.get("/customers")),
  projects: () => j<NamedRef[]>(api.get("/projects")),

  gitAccounts: () => j<GitAccountView[]>(api.get("/ai/git-accounts")),
  saveGitAccount: (id: string | undefined, body: { name?: string; host: string; token?: string }) =>
    j<GitAccountView>(id ? api.put(`/ai/git-accounts/${id}`, body) : api.post("/ai/git-accounts", body)),
  testGitAccount: (id: string) => j<GitAccountView>(api.post(`/ai/git-accounts/${id}/test`)),
  deleteGitAccount: (id: string) => j<void>(api.delete(`/ai/git-accounts/${id}`)),
  /** source: "git:<accountId>" or "ado:<connectionId>" */
  remoteRepos: (source: string) => {
    const [kind, id] = source.split(":");
    return j<RemoteResult>(api.post(kind === "ado" ? `/ai/ado/connections/${id}/remote-repos` : `/ai/git-accounts/${id}/remote-repos`));
  },
  createRemoteRepo: (source: string, body: { name: string; owner?: string; isPrivate?: boolean; description?: string; projectId?: string; createProject?: boolean; customerId?: string }) => {
    const [kind, id] = source.split(":");
    return j<RemoteResult>(api.post(kind === "ado" ? `/ai/ado/connections/${id}/remote-repos/create` : `/ai/git-accounts/${id}/remote-repos/create`, body));
  },
  runnerCommand: (id: string) => j<RemoteResult>(api.get(`/ai/runner-commands/${id}`)),

  repositories: () => j<RepositoryView[]>(api.get("/ai/repositories")),
  linkRepository: (body: { remoteUrl: string; projectId?: string; createProject?: boolean; customerId?: string; gitAccountId?: string; adoConnectionId?: string; defaultBranch?: string; makeDefault?: boolean }) =>
    j<RepositoryView>(api.post("/ai/repositories", body)),
  updateRepository: (id: string, body: { projectId?: string; defaultBranch?: string; makeDefault?: boolean }) =>
    j<RepositoryView>(api.put(`/ai/repositories/${id}`, body)),
  deleteRepository: (id: string) => j<void>(api.delete(`/ai/repositories/${id}`)),
  preview: (source: { ticketId: string } | { adoConnectionId: string; adoWorkItemId?: number }) =>
    j<RunPreview>(api.get(`/ai/runs/preview?${"ticketId" in source ? `ticketId=${source.ticketId}` : `adoConnectionId=${source.adoConnectionId}`}`)),

  workflows: () => j<WorkflowView[]>(api.get("/ai/workflows")),
  saveWorkflow: (id: string | undefined, body: Record<string, unknown>) =>
    j<WorkflowView>(id ? api.put(`/ai/workflows/${id}`, body) : api.post("/ai/workflows", body)),
  defaultWorkflow: (id: string) => j<void>(api.post(`/ai/workflows/${id}/default`)),
  deleteWorkflow: (id: string) => j<void>(api.delete(`/ai/workflows/${id}`)),

  runs: (ticketId?: string) => j<RunView[]>(api.get(`/ai/runs${ticketId ? `?ticketId=${ticketId}` : "?limit=100"}`)),
  run: (id: string) => j<RunView>(api.get(`/ai/runs/${id}`)),
  events: (id: string, after = 0) => j<RunEvent[]>(api.get(`/ai/runs/${id}/events?after=${after}`)),
  start: (body: StartRunInput) => j<RunView>(api.post("/ai/runs", body)),
  cancel: (id: string) => j<RunView>(api.post(`/ai/runs/${id}/cancel`)),
  approve: (id: string) => j<RunView>(api.post(`/ai/runs/${id}/approve`)),
  prPipelines: () => j<PrPipelineView[]>(api.get("/ai/pr-pipelines")),
  prPipeline: (id: string) => j<PrPipelineView | "">(api.get(`/ai/runs/${id}/pr-pipeline`)).then((r) => (r ? r : null)),
  /** Asks the runner to read the pipeline again and waits for it. */
  refreshPrPipeline: async (id: string) => {
    let c = await j<CommandView>(api.post(`/ai/runs/${id}/pr-pipeline/refresh`));
    const started = Date.now();
    while ((c.status === "PENDING" || c.status === "CLAIMED") && Date.now() - started < 120_000) {
      await new Promise((r) => setTimeout(r, 1500));
      c = await aiApi.workspaceCommand(c.id);
    }
    if (c.status !== "DONE") throw new Error(c.error || "A máquina do runner não respondeu.");
  },
  questions: (id: string) => j<QuestionView[]>(api.get(`/ai/runs/${id}/questions`)),
  answerQuestion: (id: string, questionId: string, answer: string) => j<QuestionView>(api.post(`/ai/runs/${id}/questions/${questionId}/answer`, { answer })),
  /** Continues from the failed step; restart=true runs the whole workflow again. */
  retry: (id: string, restart = false) => j<RunView>(api.post(`/ai/runs/${id}/retry${restart ? "?restart=true" : ""}`)),
};

export const ACTIVE_STATUSES: RunStatus[] = ["QUEUED", "CLAIMED", "RUNNING", "WAITING_APPROVAL"];

export const STATUS_LABEL: Record<RunStatus, string> = {
  QUEUED: "Na fila", CLAIMED: "Assumido", RUNNING: "Executando", WAITING_APPROVAL: "Aguardando aprovação",
  SUCCEEDED: "Concluído", FAILED: "Falhou", CANCELED: "Cancelado",
};

export const STATUS_CLASS: Record<RunStatus, string> = {
  QUEUED: "bg-slate-100 text-slate-700 border-slate-200",
  CLAIMED: "bg-sky-50 text-sky-700 border-sky-200",
  RUNNING: "bg-blue-50 text-blue-700 border-blue-200",
  WAITING_APPROVAL: "bg-amber-50 text-amber-800 border-amber-200",
  SUCCEEDED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  FAILED: "bg-red-50 text-red-700 border-red-200",
  CANCELED: "bg-zinc-100 text-zinc-600 border-zinc-200",
};

export const STEP_TYPES: Array<{ value: StepType; label: string; hint: string }> = [
  { value: "AGENT", label: "Etapa personalizada (Claude)", hint: "O Claude executa as instruções desta etapa no worktree do card. Dê o nome que quiser." },
  { value: "SHELL", label: "Comando shell", hint: "Roda um comando no worktree (o runner precisa de allowShell=true)." },
  { value: "GIT_COMMIT", label: "Commit", hint: "git add -A e commit com a mensagem." },
  { value: "GIT_PUSH", label: "Push", hint: "Envia a branch do card para origin." },
  { value: "OPEN_PR", label: "Abrir PR", hint: "Abre PR no Azure DevOps (ou via gh/az no runner)." },
  { value: "SET_STATE", label: "Mover card", hint: "Muda o estado no ADO ou o status no SisFlow. Use {active}, {review}, {done} ou o nome." },
  { value: "COMMENT", label: "Comentar no card", hint: "Publica a mensagem no card de origem." },
  { value: "APPROVAL", label: "Aguardar aprovação", hint: "Pausa até alguém aprovar o run no app." },
  { value: "FOLDER_ACCESS", label: "Liberar pasta", hint: "Deixa os passos do Claude que vêm depois lerem e editarem uma pasta do usuário fora do projeto, na máquina do runner. Escolha a pasta e, se quiser, uma subpasta dentro dela. A pasta precisa existir." },
  { value: "PR_CHECKS", label: "Pipeline do PR", hint: "O runner acompanha a pipeline do pull request (gh / az) até terminar: falha o run se ela falhar, é pulado se o PR não tiver pipeline. O timeout limita a espera." },
];

export const SPECIAL_FOLDERS: Array<{ value: SpecialFolder; label: string }> = [
  { value: "DOCUMENTS", label: "Documentos" },
  { value: "DOWNLOADS", label: "Downloads" },
  { value: "DESKTOP", label: "Área de trabalho" },
  { value: "PICTURES", label: "Imagens" },
  { value: "VIDEOS", label: "Vídeos" },
  { value: "MUSIC", label: "Músicas" },
  { value: "HOME", label: "Pasta do usuário" },
  { value: "REPO", label: "Outro repositório mapeado no runner (informe-o na subpasta)" },
];

export const PLACEHOLDERS = "{key} {id} {title} {branch} {baseBranch} {repository} {workItemId} {summary} {prUrl} {runUrl}";

/** Waits for a runner command (GitHub Enterprise behind a VPN) to finish. */
export async function settle(first: RemoteResult, onPending?: () => void): Promise<RemoteResult> {
  let r = first;
  for (let i = 0; r.status === "PENDING" && r.commandId && i < 60; i++) {
    onPending?.();
    await new Promise((res) => setTimeout(res, 2000));
    r = await aiApi.runnerCommand(r.commandId);
  }
  if (r.status !== "DONE") throw new Error(r.error || (r.status === "PENDING" ? "O runner não respondeu a tempo." : r.status));
  return r;
}

/** Asks the run's runner for something in its worktree and waits for the answer (the machine must be online). */
export async function workspaceCall<T>(runId: string, op: WorkspaceOp, body?: { path?: string; content?: string; message?: string; push?: boolean }): Promise<T> {
  let c = await aiApi.workspaceStart(runId, op, body);
  const started = Date.now();
  while ((c.status === "PENDING" || c.status === "CLAIMED") && Date.now() - started < 130_000) {
    await new Promise((r) => setTimeout(r, Date.now() - started < 10_000 ? 700 : 2000));
    c = await aiApi.workspaceCommand(c.id);
  }
  if (c.status !== "DONE") throw new Error(c.error || (c.status === "FAILED" ? "Falha no runner" : "A máquina do runner não respondeu."));
  return c.result as T;
}

/** Runner versions from 0.3.0 serve WebRTC screen sessions. */
export function runnerHasScreen(r?: RunnerView | null): boolean {
  if (!r?.version) return false;
  const [a, b] = r.version.split(".").map((n) => parseInt(n, 10) || 0);
  return a > 0 || b >= 3;
}

/** Sends the offer through the runner command queue and waits for the machine's SDP answer. */
export async function screenAnswer(runnerId: string, sdp: string): Promise<RTCSessionDescriptionInit> {
  let c = await aiApi.screenStart(runnerId, sdp);
  const started = Date.now();
  while ((c.status === "PENDING" || c.status === "CLAIMED") && Date.now() - started < 60_000) {
    await new Promise((r) => setTimeout(r, 500));
    c = await aiApi.workspaceCommand(c.id);
  }
  if (c.status !== "DONE") throw new Error(c.error || "A máquina não respondeu.");
  return (c.result as { answer: RTCSessionDescriptionInit }).answer;
}

/** Link to open a RustDesk session in the browser (private server web client), from the admin's template. */
export function rustdeskWebLink(ra: RemoteAccess | undefined, id?: string): string | null {
  if (!ra?.webClientUrl || !id) return null;
  const template = ra.linkTemplate || "{webClient}/#/{id}";
  const vars: Record<string, string> = { webClient: ra.webClientUrl, id: encodeURIComponent(id),
    idServer: encodeURIComponent(ra.idServer ?? ""), key: encodeURIComponent(ra.publicKey ?? "") };
  return template.replace(/\{(webClient|id|idServer|key)\}/g, (_, k: string) => vars[k]);
}
export const rustdeskAppLink = (id: string) => `rustdesk://${encodeURIComponent(id)}`;

export const PROVIDER_LABEL: Record<RepoProvider, string> = {
  GITHUB: "GitHub", GITHUB_ENTERPRISE: "GitHub Enterprise", AZURE_REPOS: "Azure Repos", GITLAB: "GitLab",
};

export function errorMessage(e: unknown): string {
  const code = e instanceof Error ? e.message : String(e);
  const map: Record<string, string> = {
    RUNNER_NOT_FOUND: "Máquina não encontrada ou você não pode usá-la.",
    RUNNER: "Máquina não encontrada ou você não pode usá-la.",
    RUN_ALREADY_ACTIVE: "Já existe um run ativo para este card (ou, sem card, para este projeto com o mesmo workflow).",
    ADO_UNAUTHORIZED: "O PAT do Azure DevOps é inválido ou expirou.",
    ADO_FORBIDDEN: "O PAT não tem permissão para esta operação.",
    ADO_NOT_FOUND: "Organização, projeto ou work item não encontrado no Azure DevOps.",
    ADO_HOST_NOT_ALLOWED: "Host não permitido. Use dev.azure.com, *.visualstudio.com ou configure ADO_ALLOWED_HOSTS.",
    ADO_URL_INVALID: "URL da organização inválida (ex.: https://dev.azure.com/minha-org).",
    ADO_PAT_REQUIRED: "Informe o Personal Access Token.",
    WORKFLOW_NAME_TAKEN: "Já existe um workflow com esse nome.",
    GITHUB_UNAUTHORIZED: "Token do GitHub inválido ou expirado.",
    GITHUB_FORBIDDEN: "O token do GitHub não tem permissão (escopo repo).",
    GITHUB_TOKEN_REQUIRED: "Salve um token do GitHub na conta Git para fazer isso pelo servidor.",
    GITHUB_UNREACHABLE: "O servidor não alcança o GitHub.",
    GIT_HOST_INVALID: "Host inválido (ex.: github.com ou github.empresa.com).",
    GIT_HOST_NOT_ALLOWED: "Host não liberado para o servidor; ele será acessado pelo runner.",
    REPOSITORY_URL_INVALID: "URL não reconhecida. Use a URL de clone (https ou ssh) do GitHub, GitHub Enterprise ou Azure Repos.",
    CUSTOMER_REQUIRED: "Cadastre um cliente antes.",
    PULL_REQUEST_VIA_RUNNER: "Este repositório abre PR pelo gh do runner.",
    FORBIDDEN: "Você não tem permissão para esta ação.",
    RUN_NOT_ON_A_RUNNER: "Este run ainda não foi executado por nenhuma máquina.",
    RUN_STILL_ACTIVE: "O run ainda está em andamento; espere terminar.",
    WORKSPACE_PATH_INVALID: "Caminho inválido.",
    DIFF_TOO_LARGE: "O diff é grande demais para guardar.",
  };
  return map[code] ?? code;
}
