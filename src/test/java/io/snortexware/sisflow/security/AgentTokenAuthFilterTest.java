package io.snortexware.sisflow.security;

import io.snortexware.sisflow.ai.AgentToken;
import io.snortexware.sisflow.ai.AgentTokenService;
import io.snortexware.sisflow.entities.UserProfile;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AgentTokenAuthFilterTest {
    private final AgentTokenService tokens = mock(AgentTokenService.class);
    private final UserProfileRepository users = mock(UserProfileRepository.class);
    private final TenantContext context = new TenantContext();
    private final AgentTokenAuthFilter filter = new AgentTokenAuthFilter(tokens, users, context);

    @Test void regularRequestsPassThroughUntouched() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/tickets");
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, new MockHttpServletResponse(), chain);
        assertThat(chain.getRequest()).isNotNull();
    }

    @Test void agentTokenIsRejectedOutsideAgentApi() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/tickets");
        request.addHeader("Authorization", "Bearer sfa_abc");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        assertThat(response.getStatus()).isEqualTo(403);
        assertThat(chain.getRequest()).isNull();
    }

    @Test void agentApiRejectsSessionJwt() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/agent/v1/runs/claim");
        request.addHeader("Authorization", "Bearer eyJhbGciOiJIUzI1NiJ9.x.y");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        assertThat(response.getStatus()).isEqualTo(401);
        assertThat(chain.getRequest()).isNull();
    }

    @Test void agentApiRejectsUnknownToken() throws Exception {
        when(tokens.resolve(anyString())).thenReturn(Optional.empty());
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/agent/v1/runs/claim");
        request.addHeader("Authorization", "Bearer sfa_unknown");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        assertThat(response.getStatus()).isEqualTo(401);
    }

    @Test void validTokenSetsTenantContextAndIsClearedAfterwards() throws Exception {
        UUID tenant = UUID.randomUUID();
        UUID user = UUID.randomUUID();
        AgentToken token = AgentToken.builder().id(UUID.randomUUID()).tenantId(tenant).userId(user).name("laptop")
                .tokenPrefix("sfa_x").tokenHash("h").createdAt(OffsetDateTime.now()).build();
        when(tokens.resolve("sfa_valid")).thenReturn(Optional.of(token));
        when(users.findByIdAndTenant_Id(user, tenant)).thenReturn(Optional.of(new UserProfile()));
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/agent/v1/runs/claim");
        request.addHeader("Authorization", "Bearer sfa_valid");
        UUID[] seen = new UUID[2];
        filter.doFilter(request, new MockHttpServletResponse(), (req, res) -> {
            seen[0] = context.getCurrentTenant();
            seen[1] = context.getCurrentUser();
        });
        assertThat(seen).containsExactly(tenant, user);
        assertThat(context.getCurrentTenant()).isNull();
    }
}
