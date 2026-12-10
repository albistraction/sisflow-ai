package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
public class AgentWorkflowService {
    private final AgentWorkflowRepository workflows;
    private final ObjectMapper mapper;

    public AgentWorkflowService(AgentWorkflowRepository workflows, ObjectMapper mapper) {
        this.workflows = workflows;
        this.mapper = mapper;
    }

    /** Seeds the built-in templates the first time a tenant opens the pipeline. */
    @Transactional
    public List<AgentWorkflow> list(UUID tenantId, UUID userId) {
        if (workflows.countByTenantId(tenantId) == 0) {
            for (WorkflowDefinition.Template t : WorkflowDefinition.templates()) {
                workflows.save(AgentWorkflow.builder().tenantId(tenantId).name(t.name()).description(t.description())
                        .steps(write(t.steps())).permissionMode(t.permissionMode()).allowedTools(t.allowedTools()).branchPattern("ai/{key}-{slug}")
                        .isDefault(t.isDefault()).createdBy(userId).build());
            }
        }
        return workflows.findByTenantIdOrderByNameAsc(tenantId);
    }

    public AgentWorkflow get(UUID tenantId, UUID id) {
        return workflows.findByIdAndTenantId(id, tenantId).orElseThrow(() -> AiException.notFound("WORKFLOW"));
    }

    public AgentWorkflow resolveForRun(UUID tenantId, UUID userId, UUID id) {
        if (id != null) return get(tenantId, id);
        return list(tenantId, userId).stream().filter(AgentWorkflow::isDefault).findFirst()
                .orElseGet(() -> list(tenantId, userId).stream().findFirst().orElseThrow(() -> AiException.notFound("WORKFLOW")));
    }

    @Transactional
    public AgentWorkflow save(UUID tenantId, UUID userId, UUID id, AiDtos.SaveWorkflowRequest req) {
        List<WorkflowDefinition.Step> steps = WorkflowDefinition.parseAndValidate(mapper, req.steps());
        JsonNode mcp = WorkflowDefinition.parseMcpServers(mapper, req.mcpServers());
        String mode = req.permissionMode() == null || req.permissionMode().isBlank() ? "acceptEdits" : req.permissionMode();
        if (!WorkflowDefinition.PERMISSION_MODES.contains(mode)) throw AiException.badRequest("WORKFLOW_PERMISSION_MODE_INVALID");
        String pattern = req.branchPattern() == null || req.branchPattern().isBlank() ? "ai/{key}-{slug}" : req.branchPattern().trim();
        if (!pattern.matches("[A-Za-z0-9._/{}-]+")) throw AiException.badRequest("WORKFLOW_BRANCH_PATTERN_INVALID");

        AgentWorkflow wf = id == null ? AgentWorkflow.builder().tenantId(tenantId).createdBy(userId).build() : get(tenantId, id);
        if (workflows.findByTenantIdOrderByNameAsc(tenantId).stream()
                .anyMatch(o -> o.getName().equalsIgnoreCase(req.name().trim()) && !o.getId().equals(wf.getId())))
            throw AiException.conflict("WORKFLOW_NAME_TAKEN");
        wf.setName(req.name().trim());
        wf.setDescription(blankToNull(req.description()));
        wf.setSteps(write(steps));
        wf.setSystemPrompt(blankToNull(req.systemPrompt()));
        wf.setMcpServers(mcp == null ? null : mcp.toString());
        wf.setAllowedTools(blankToNull(req.allowedTools()));
        wf.setModel(blankToNull(req.model()));
        wf.setPermissionMode(mode);
        wf.setBranchPattern(pattern);
        String keyPattern = blankToNull(req.keyPattern());
        if (keyPattern != null && !WorkflowDefinition.KEY_PATTERN.matcher(keyPattern.trim()).matches()) throw AiException.badRequest("WORKFLOW_KEY_PATTERN_INVALID");
        wf.setKeyPattern(keyPattern == null ? null : keyPattern.trim());
        wf.setGithubMcp(Boolean.TRUE.equals(req.githubMcp()));
        wf.setSisflowMcp(!Boolean.FALSE.equals(req.sisflowMcp()));
        boolean useWorktree = !Boolean.FALSE.equals(req.useWorktree());
        WorkflowDefinition.requireBranchSteps(steps, useWorktree);
        wf.setUseWorktree(useWorktree);
        return workflows.save(wf);
    }

    @Transactional
    public void makeDefault(UUID tenantId, UUID id) {
        AgentWorkflow target = get(tenantId, id);
        for (AgentWorkflow wf : workflows.findByTenantIdOrderByNameAsc(tenantId)) {
            boolean shouldBeDefault = wf.getId().equals(target.getId());
            if (wf.isDefault() != shouldBeDefault) { wf.setDefault(shouldBeDefault); workflows.save(wf); }
        }
    }

    @Transactional
    public void delete(UUID tenantId, UUID id) {
        workflows.delete(get(tenantId, id));
    }

    public List<WorkflowDefinition.Step> steps(AgentWorkflow wf) {
        try {
            return List.of(mapper.readValue(wf.getSteps(), WorkflowDefinition.Step[].class));
        } catch (Exception e) {
            throw new IllegalStateException("Stored workflow is invalid", e);
        }
    }

    public AiDtos.WorkflowView view(AgentWorkflow wf) {
        return new AiDtos.WorkflowView(wf.getId(), wf.getName(), wf.getDescription(), steps(wf), wf.getSystemPrompt(),
                readTree(wf.getMcpServers()), wf.getAllowedTools(), wf.getModel(), wf.getPermissionMode(), wf.getBranchPattern(),
                wf.isDefault(), wf.isGithubMcp(), wf.getUpdatedAt(), wf.getKeyPattern(), wf.isSisflowMcp(), wf.isUseWorktree());
    }

    /** Immutable copy stored on the run so later edits never change a run in flight. */
    public String snapshot(AgentWorkflow wf) {
        ObjectNode node = mapper.createObjectNode();
        node.put("name", wf.getName());
        node.set("steps", mapper.valueToTree(steps(wf)));
        node.put("systemPrompt", wf.getSystemPrompt());
        node.set("mcpServers", readTree(wf.getMcpServers()));
        node.put("allowedTools", wf.getAllowedTools());
        node.put("model", wf.getModel());
        node.put("permissionMode", wf.getPermissionMode());
        node.put("branchPattern", wf.getBranchPattern());
        node.put("githubMcp", wf.isGithubMcp());
        node.put("sisflowMcp", wf.isSisflowMcp());
        node.put("useWorktree", wf.isUseWorktree());
        return node.toString();
    }

    JsonNode readTree(String json) {
        if (json == null || json.isBlank()) return null;
        try { return mapper.readTree(json); } catch (Exception e) { return null; }
    }

    private String write(Object value) {
        try { return mapper.writeValueAsString(value); } catch (Exception e) { throw new IllegalStateException(e); }
    }

    private static String blankToNull(String v) { return v == null || v.isBlank() ? null : v.trim(); }
}
