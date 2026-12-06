package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.snortexware.sisflow.services.SecretCryptoService;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AiPipelineUnitTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test void branchNameIsSafeAndReadable() {
        assertThat(AgentRunService.branchName("ai/{key}-{slug}", "AB#1234", "Corrigir cálculo de ICMS na NF-e!!"))
                .isEqualTo("ai/ab1234-corrigir-calculo-de-icms-na-nf-e");
        assertThat(AgentRunService.branchName("feature/{id}", "SF-77", "x")).isEqualTo("feature/77");
        assertThat(AgentRunService.branchName("ai/{key}-{slug}", "SF-1", "$(rm -rf /); `id`")).matches("[A-Za-z0-9._/-]+");
    }

    @Test void adoHostsAreAllowListed() throws Exception {
        AdoClient client = new AdoClient(mapper, new SecretCryptoService("0123456789abcdef0123456789abcdef"), "ado.corp.local");
        assertThat(client.normalizeOrganizationUrl("https://dev.azure.com/acme/")).isEqualTo("https://dev.azure.com/acme");
        assertThat(client.normalizeOrganizationUrl("https://acme.visualstudio.com")).isEqualTo("https://acme.visualstudio.com");
        assertThat(client.normalizeOrganizationUrl("https://ado.corp.local/tfs/Default")).isEqualTo("https://ado.corp.local/tfs/Default");
        assertThatThrownBy(() -> client.normalizeOrganizationUrl("http://dev.azure.com/acme")).hasMessageContaining("ADO_URL_INVALID");
        assertThatThrownBy(() -> client.normalizeOrganizationUrl("https://169.254.169.254/latest")).hasMessageContaining("ADO_HOST_NOT_ALLOWED");
        assertThatThrownBy(() -> client.normalizeOrganizationUrl("https://dev.azure.com.evil.io/acme")).hasMessageContaining("ADO_HOST_NOT_ALLOWED");
        assertThatThrownBy(() -> client.normalizeOrganizationUrl("https://user:pw@dev.azure.com/acme")).hasMessageContaining("ADO_URL_INVALID");
    }

    @Test void adoCommentsEscapeHtml() {
        assertThat(AdoClient.markdownToHtml("<script>x</script>\nok")).isEqualTo("&lt;script&gt;x&lt;/script&gt;<br/>ok<br/>");
        assertThat(AdoClient.htmlToText("<div>Linha 1</div><ul><li>a</li></ul>&nbsp;&amp;")).contains("Linha 1").contains("- a").contains("&");
    }

    @Test void builtInTemplatesAreValid() {
        for (WorkflowDefinition.Template t : WorkflowDefinition.templates()) {
            assertThat(WorkflowDefinition.parseAndValidate(mapper, mapper.valueToTree(t.steps()))).hasSameSizeAs(t.steps());
        }
    }

    @Test void workflowValidationRejectsBadSteps() throws Exception {
        assertThatThrownBy(() -> WorkflowDefinition.parseAndValidate(mapper, mapper.readTree("[]"))).hasMessage("WORKFLOW_STEPS_REQUIRED");
        assertThatThrownBy(() -> WorkflowDefinition.parseAndValidate(mapper, mapper.readTree("[{\"type\":\"RM\",\"name\":\"x\"}]")))
                .hasMessage("WORKFLOW_STEP_TYPE_INVALID");
        assertThatThrownBy(() -> WorkflowDefinition.parseAndValidate(mapper, mapper.readTree("[{\"type\":\"AGENT\",\"name\":\"x\"}]")))
                .hasMessage("WORKFLOW_AGENT_PROMPT_REQUIRED");
    }

    @Test void mcpConfigAcceptsClaudeFormatAndReservesSisflowName() throws Exception {
        assertThat(WorkflowDefinition.parseMcpServers(mapper, mapper.readTree("{\"mcpServers\":{\"pw\":{\"command\":\"npx\"}}}")).has("pw")).isTrue();
        assertThatThrownBy(() -> WorkflowDefinition.parseMcpServers(mapper, mapper.readTree("{\"sisflow\":{\"command\":\"x\"}}")))
                .hasMessage("WORKFLOW_MCP_RESERVED_NAME");
    }
}
