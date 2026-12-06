package io.snortexware.sisflow.security;

import io.snortexware.sisflow.ai.AgentToken;
import io.snortexware.sisflow.ai.AgentTokenService;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

/**
 * Authenticates the local runner / MCP server with an agent token ("sfa_...").
 * Agent tokens are accepted ONLY on /agent/v1/** and that API accepts ONLY agent tokens,
 * so a leaked runner token can never drive the regular product API and a browser cookie can never drive the runner API.
 */
@Component
public class AgentTokenAuthFilter extends OncePerRequestFilter {
    public static final String AGENT_PATH = "/agent/v1/";
    public static final String TOKEN_ATTRIBUTE = "sisflow.agentToken";

    private final AgentTokenService tokenService;
    private final UserProfileRepository users;
    private final TenantContext tenantContext;

    public AgentTokenAuthFilter(AgentTokenService tokenService, UserProfileRepository users, TenantContext tenantContext) {
        this.tokenService = tokenService;
        this.users = users;
        this.tenantContext = tenantContext;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        String bearer = header != null && header.startsWith("Bearer ") ? header.substring(7).trim() : null;
        boolean agentPath = request.getRequestURI().startsWith(AGENT_PATH);
        boolean agentToken = AgentTokenService.looksLikeAgentToken(bearer);

        if (!agentPath && !agentToken) {
            chain.doFilter(request, response);
            return;
        }
        if (!agentPath) {
            GlobalExceptionHandler.writeError(response, HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN);
            return;
        }
        if (!agentToken) {
            GlobalExceptionHandler.writeError(response, HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED);
            return;
        }

        AgentToken token = tokenService.resolve(bearer).orElse(null);
        if (token == null || users.findByIdAndTenant_Id(token.getUserId(), token.getTenantId()).isEmpty()) {
            GlobalExceptionHandler.writeError(response, HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_TOKEN_INVALID);
            return;
        }

        try {
            tokenService.touch(token, request.getHeader("X-Sisflow-Runner"));
            SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                    token.getUserId(), null, List.of(new SimpleGrantedAuthority("ROLE_AGENT"))));
            tenantContext.setCurrentUser(token.getUserId());
            tenantContext.setCurrentTenant(token.getTenantId());
            request.setAttribute(TOKEN_ATTRIBUTE, token);
            chain.doFilter(request, response);
        } finally {
            tenantContext.clear();
            SecurityContextHolder.clearContext();
        }
    }
}
