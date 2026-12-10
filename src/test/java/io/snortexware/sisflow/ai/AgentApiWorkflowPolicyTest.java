package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.snortexware.sisflow.security.AgentTokenAuthFilter;
import io.snortexware.sisflow.services.AuthorizationService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Workflows hold shell commands and permission modes: an agent token changes them only for a moderator or above. */
class AgentApiWorkflowPolicyTest {
    private final AgentWorkflowService workflows = mock(AgentWorkflowService.class);
    private final AuthorizationService authorization = mock(AuthorizationService.class);
    private final AgentApiController controller = new AgentApiController(null, null, workflows, null, null, null, null, null, authorization);
    private final UUID tenant = UUID.randomUUID();
    private final UUID user = UUID.randomUUID();
    private final AiDtos.SaveWorkflowRequest body = new AiDtos.SaveWorkflowRequest("Fluxo", null,
            new ObjectMapper().createArrayNode(), null, null, null, null, null, null, null, null, null, null);

    private MockHttpServletRequest request() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setAttribute(AgentTokenAuthFilter.TOKEN_ATTRIBUTE,
                AgentToken.builder().id(UUID.randomUUID()).tenantId(tenant).userId(user).name("laptop").build());
        return request;
    }

    @Test void developerTokenCannotCreateOrUpdateWorkflows() {
        when(authorization.isModeratorOrAbove(user)).thenReturn(false);
        assertThatThrownBy(() -> controller.createWorkflow(request(), body))
                .isInstanceOfSatisfying(AiException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.FORBIDDEN));
        assertThatThrownBy(() -> controller.updateWorkflow(request(), UUID.randomUUID(), body))
                .isInstanceOfSatisfying(AiException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.FORBIDDEN));
        verify(workflows, never()).save(any(), any(), any(), any());
    }

    @Test void moderatorTokenSavesInItsOwnTenant() {
        when(authorization.isModeratorOrAbove(user)).thenReturn(true);
        UUID id = UUID.randomUUID();
        controller.createWorkflow(request(), body);
        controller.updateWorkflow(request(), id, body);
        verify(workflows).save(tenant, user, null, body);
        verify(workflows).save(tenant, user, id, body);
    }

    @Test void requestWithoutAgentTokenIsRefused() {
        assertThatThrownBy(() -> controller.createWorkflow(new MockHttpServletRequest(), body)).isInstanceOf(AiException.class);
        verifyNoInteractions(workflows);
    }
}
