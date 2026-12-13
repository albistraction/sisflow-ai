package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Set;

/**
 * Workflow step contract shared with the runner (agent/src/steps.js).
 *
 * <ul>
 *   <li>AGENT — runs Claude Code headless in the task worktree with {@code prompt}. AGENT steps share one Claude session;
 *       {@code newSession} starts this step in a fresh one, which gets the card context again and nothing of what came before.</li>
 *   <li>SHELL — runs {@code command} in the worktree (runner must opt in with allowShell).</li>
 *   <li>GIT_COMMIT / GIT_PUSH — commit all changes with {@code message} / push the task branch.</li>
 *   <li>OPEN_PR — opens a pull request (Azure DevOps via the server, or gh/az CLI locally). {@code draft}, {@code targetBranch}.</li>
 *   <li>SET_STATE — moves the source card: ADO state or SisFlow status. {@code state} accepts {active} {review} {done}.</li>
 *   <li>COMMENT — posts {@code message} on the source card.</li>
 *   <li>APPROVAL — pauses until someone approves the run in the app.</li>
 *   <li>FOLDER_ACCESS — lets the AGENT steps after it read and edit a folder outside the project: one of the user's special
 *       folders on the runner machine ({@code folder}: DOCUMENTS, DOWNLOADS, DESKTOP, PICTURES, VIDEOS, MUSIC, HOME), optionally
 *       a {@code subfolder} inside it, or REPO: another repository the runner maps, named in {@code subfolder}. The runner
 *       resolves the folder for whoever runs it and passes it to Claude with --add-dir.</li>
 *   <li>PR_CHECKS — follows the pipeline of the pull request on the runner (gh / az) until it ends; fails when the pipeline fails,
 *       is skipped when the PR has none. {@code timeoutMinutes} caps the wait.</li>
 * </ul>
 * Text fields accept placeholders: {key} {title} {branch} {baseBranch} {repository} {prUrl} {summary} {workItemId}.
 */
public final class WorkflowDefinition {
    private WorkflowDefinition() {}

    public static final Set<String> STEP_TYPES = Set.of("AGENT", "SHELL", "GIT_COMMIT", "GIT_PUSH", "OPEN_PR", "SET_STATE", "COMMENT", "APPROVAL", "PR_CHECKS", "FOLDER_ACCESS");
    /** Steps that need the run's branch: refused in a workflow without worktree. */
    public static final Set<String> BRANCH_STEPS = Set.of("GIT_COMMIT", "GIT_PUSH", "OPEN_PR", "PR_CHECKS");
    public static final Set<String> SPECIAL_FOLDERS = Set.of("DOCUMENTS", "DOWNLOADS", "DESKTOP", "PICTURES", "VIDEOS", "MUSIC", "HOME", "REPO");
    /** A path inside a special folder: relative, no drive or root, no "." / ".." segments, no characters Windows forbids. */
    private static final java.util.regex.Pattern SUBFOLDER = java.util.regex.Pattern.compile("[^<>:\"|?*\\x00-\\x1f]{1,255}");
    public static final Set<String> PERMISSION_MODES = Set.of("acceptEdits", "auto", "plan", "manual", "dontAsk", "bypassPermissions");

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Step(String type, String name, String prompt, String command, String message, String state,
                       Boolean draft, String targetBranch, String permissionMode, String model, Integer maxTurns,
                       Boolean continueOnError, Integer timeoutMinutes, Boolean newSession,
                       String folder, String subfolder) {}

    public static List<Step> parseAndValidate(ObjectMapper mapper, JsonNode stepsNode) {
        if (stepsNode == null || !stepsNode.isArray() || stepsNode.isEmpty()) throw AiException.badRequest("WORKFLOW_STEPS_REQUIRED");
        if (stepsNode.size() > 30) throw AiException.badRequest("WORKFLOW_TOO_MANY_STEPS");
        List<Step> steps;
        try {
            steps = mapper.convertValue(stepsNode, new TypeReference<List<Step>>() {});
        } catch (IllegalArgumentException e) {
            throw AiException.badRequest("WORKFLOW_STEPS_INVALID");
        }
        for (Step s : steps) {
            if (s.type() == null || !STEP_TYPES.contains(s.type())) throw AiException.badRequest("WORKFLOW_STEP_TYPE_INVALID");
            if (s.name() == null || s.name().isBlank() || s.name().length() > 120) throw AiException.badRequest("WORKFLOW_STEP_NAME_INVALID");
            if (len(s.prompt()) > 20000 || len(s.command()) > 2000 || len(s.message()) > 8000 || len(s.state()) > 80
                    || len(s.targetBranch()) > 255 || len(s.model()) > 80) throw AiException.badRequest("WORKFLOW_STEP_TOO_LONG");
            if ("AGENT".equals(s.type()) && (s.prompt() == null || s.prompt().isBlank())) throw AiException.badRequest("WORKFLOW_AGENT_PROMPT_REQUIRED");
            if ("SHELL".equals(s.type()) && (s.command() == null || s.command().isBlank())) throw AiException.badRequest("WORKFLOW_SHELL_COMMAND_REQUIRED");
            if ("SET_STATE".equals(s.type()) && (s.state() == null || s.state().isBlank())) throw AiException.badRequest("WORKFLOW_STATE_REQUIRED");
            if ("COMMENT".equals(s.type()) && (s.message() == null || s.message().isBlank())) throw AiException.badRequest("WORKFLOW_COMMENT_REQUIRED");
            if ("FOLDER_ACCESS".equals(s.type())) {
                if (s.folder() == null || !SPECIAL_FOLDERS.contains(s.folder())) throw AiException.badRequest("WORKFLOW_FOLDER_INVALID");
                if (s.subfolder() != null && !s.subfolder().isBlank() && !validSubfolder(s.subfolder())) throw AiException.badRequest("WORKFLOW_SUBFOLDER_INVALID");
                // REPO opens another repository the runner maps; subfolder names it (slug, owner/name or name).
                if ("REPO".equals(s.folder()) && (s.subfolder() == null || s.subfolder().isBlank())) throw AiException.badRequest("WORKFLOW_SUBFOLDER_INVALID");
            }
            if (s.permissionMode() != null && !PERMISSION_MODES.contains(s.permissionMode())) throw AiException.badRequest("WORKFLOW_PERMISSION_MODE_INVALID");
            if (s.maxTurns() != null && (s.maxTurns() < 1 || s.maxTurns() > 500)) throw AiException.badRequest("WORKFLOW_MAX_TURNS_INVALID");
            if (s.timeoutMinutes() != null && (s.timeoutMinutes() < 1 || s.timeoutMinutes() > 600)) throw AiException.badRequest("WORKFLOW_TIMEOUT_INVALID");
        }
        return steps;
    }

    /** Validates the optional MCP server map, in Claude Code's {"mcpServers": {...}} or bare {...} format. */
    public static JsonNode parseMcpServers(ObjectMapper mapper, JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode()) return null;
        if (node.isTextual()) {
            if (node.asText().isBlank()) return null;
            try { node = mapper.readTree(node.asText()); } catch (Exception e) { throw AiException.badRequest("WORKFLOW_MCP_INVALID_JSON"); }
        }
        if (node.has("mcpServers")) node = node.get("mcpServers");
        if (!node.isObject() || node.size() > 20) throw AiException.badRequest("WORKFLOW_MCP_INVALID");
        if (node.toString().length() > 20000) throw AiException.badRequest("WORKFLOW_MCP_TOO_LARGE");
        node.fields().forEachRemaining(e -> {
            if (!e.getKey().matches("[A-Za-z0-9_-]{1,60}") || !e.getValue().isObject()) throw AiException.badRequest("WORKFLOW_MCP_INVALID");
            if ("sisflow".equals(e.getKey())) throw AiException.badRequest("WORKFLOW_MCP_RESERVED_NAME");
        });
        return node;
    }

    /** A workflow without worktree has no branch to commit, push or open a PR from. */
    public static void requireBranchSteps(List<Step> steps, boolean useWorktree) {
        if (!useWorktree && steps.stream().anyMatch(s -> BRANCH_STEPS.contains(s.type()))) throw AiException.badRequest("WORKFLOW_STEP_NEEDS_BRANCH");
    }

    /** Relative path below the special folder; "/" or "\\" separate parts. Never leaves the folder. */
    static boolean validSubfolder(String v) {
        String t = v.trim();
        if (!SUBFOLDER.matcher(t).matches() || t.startsWith("/") || t.startsWith("\\")) return false;
        for (String part : t.split("[/\\\\]+")) {
            String p = part.trim();
            if (p.isEmpty() || p.equals(".") || p.equals("..") || p.endsWith(".")) return false;
        }
        return true;
    }

    private static int len(String v) { return v == null ? 0 : v.length(); }

    // ── Built-in templates seeded for every tenant ────────────────────────────

    public record Template(String name, String description, boolean isDefault, String permissionMode, String allowedTools, List<Step> steps) {}

    /** Headless runs cannot answer permission prompts: tools the agent may use without asking. */
    /** A key pattern: text with {id}, {code} and {project}, and at least one of the first two so cards do not share a key. */
    public static final java.util.regex.Pattern KEY_PATTERN = java.util.regex.Pattern.compile("(?=.*\\{(id|code)\\})([A-Za-z0-9#._ -]|\\{(id|code|project)\\}){1,40}");

    /**
     * The card's key for a run. {id} is the Azure DevOps work item id when the card comes from Azure, else the SisFlow
     * code; {code} is always the SisFlow code (the id for cards that only exist in Azure); {project} the project key.
     * Without a pattern: AB#id for Azure cards, SF-code otherwise.
     */
    public static String itemKey(String pattern, Long azureId, Long code, String projectKey) {
        String id = String.valueOf(azureId != null ? azureId : code);
        String own = String.valueOf(code != null ? code : azureId);
        if (pattern == null || pattern.isBlank()) return azureId != null ? "AB#" + id : "SF-" + own;
        String key = pattern.trim().replace("{id}", id).replace("{code}", own)
                .replace("{project}", projectKey == null ? "" : projectKey.replaceAll("[^A-Za-z0-9]", ""));
        key = key.replaceAll("^[ ._-]+", "").trim();
        return key.length() <= 60 ? key : key.substring(0, 60);
    }

    public static final String DEFAULT_ALLOWED_TOOLS = "Read,Edit,Write,Glob,Grep,Bash,TodoWrite,WebFetch";

    private static final String IMPLEMENT = """
            Você é um engenheiro de software sênior trabalhando no card {key}: {title}.

            Leia o contexto completo do card (descrição e critérios de aceite) fornecido abaixo e implemente a mudança neste repositório.
            - Explore apenas o necessário do código antes de editar; siga os padrões existentes (leia AGENTS.md / CLAUDE.md se existirem).
            - Faça a menor mudança correta que atenda aos critérios de aceite.
            - Adicione ou ajuste testes automatizados que cubram o comportamento.
            - Não faça commit nem push: os próximos passos do workflow cuidam disso.
            - Use a ferramenta MCP sisflow_log para registrar decisões importantes.
            Ao final, responda com um resumo curto (até 10 linhas) do que mudou e como validar.
            """;
    private static final String VERIFY = """
            Revise o diff atual (git diff) do card {key} como um revisor exigente.
            - Rode o build e os testes relevantes do projeto e corrija o que falhar.
            - Procure bugs, casos de borda não tratados, segredos expostos e código morto; corrija o que encontrar.
            - Não amplie o escopo além do card.
            Responda com o resultado dos testes e um resumo final das mudanças, pronto para a descrição do PR.
            """;
    private static final String PLAN = """
            Analise o card {key}: {title} e o código deste repositório SEM editar arquivos.
            Produza um plano de implementação objetivo em markdown: arquivos a alterar, abordagem, riscos e como testar.
            """;

    public static List<Template> templates() {
        Step activate = new Step("SET_STATE", "Mover card para em andamento", null, null, null, "{active}", null, null, null, null, null, true, null, null, null, null);
        Step implement = new Step("AGENT", "Implementar", IMPLEMENT, null, null, null, null, null, null, null, null, null, 60, null, null, null);
        Step verify = new Step("AGENT", "Testar e revisar", VERIFY, null, null, null, null, null, null, null, null, null, 45, null, null, null);
        Step commit = new Step("GIT_COMMIT", "Commit", null, null, "{key}: {title}", null, null, null, null, null, null, null, null, null, null, null);
        Step push = new Step("GIT_PUSH", "Push da branch", null, null, null, null, null, null, null, null, null, null, null, null, null, null);
        Step pr = new Step("OPEN_PR", "Abrir pull request", null, null, "{summary}", null, true, null, null, null, null, null, null, null, null, null);
        Step comment = new Step("COMMENT", "Comentar no card", null, null, "🤖 PR aberto pela esteira de IA: {prUrl}\n\n{summary}", null, null, null, null, null, null, true, null, null, null, null);
        Step review = new Step("SET_STATE", "Mover card para revisão", null, null, null, "{review}", null, null, null, null, null, true, null, null, null, null);
        Step plan = new Step("AGENT", "Planejar", PLAN, null, null, null, null, null, "plan", null, null, null, 30, null, null, null);
        Step planComment = new Step("COMMENT", "Publicar plano no card", null, null, "🤖 Plano proposto pela IA:\n\n{summary}", null, null, null, null, null, null, true, null, null, null, null);
        Step checks = new Step("PR_CHECKS", "Acompanhar pipeline do PR", null, null, null, null, null, null, null, null, null, null, 30, null, null, null);
        Step approval = new Step("APPROVAL", "Aguardar aprovação do plano", null, null, "Aprove o plano para continuar", null, null, null, null, null, null, null, null, null, null, null);
        return List.of(
                new Template("Desenvolver e abrir PR", "Implementa, testa, faz commit/push, abre PR em draft e move o card para revisão.",
                        true, "acceptEdits", DEFAULT_ALLOWED_TOOLS, List.of(activate, implement, verify, commit, push, pr, comment, review, checks)),
                new Template("Planejar, aprovar e desenvolver", "Gera um plano, publica no card, espera aprovação no app e então implementa e abre PR.",
                        false, "acceptEdits", DEFAULT_ALLOWED_TOOLS, List.of(activate, plan, planComment, approval, implement, verify, commit, push, pr, comment, review, checks)),
                new Template("Somente implementar", "Implementa e faz commit local, sem push nem PR. Bom para revisar antes de publicar.",
                        false, "acceptEdits", DEFAULT_ALLOWED_TOOLS, List.of(implement, verify, commit))
        );
    }
}
