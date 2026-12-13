package io.snortexware.sisflow.security;

import io.snortexware.sisflow.services.AuthorizationService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Set;
import java.util.UUID;

/**
 * Coarse function-level authorization for administration endpoints.
 * Object-level authorization remains in domain services because it needs the loaded tenant-scoped object.
 */
@Component
public class EndpointPolicyFilter extends OncePerRequestFilter {
    private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS");
    private final TenantContext tenantContext;
    private final AuthorizationService authorization;

    public EndpointPolicyFilter(TenantContext tenantContext, AuthorizationService authorization) {
        this.tenantContext = tenantContext;
        this.authorization = authorization;
    }

    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI();
        UUID userId = tenantContext.getCurrentUser();
        boolean safe = SAFE_METHODS.contains(request.getMethod());

        boolean adminRequired = (path.equals("/integrations") || path.startsWith("/integrations/"))
                && !path.startsWith("/integrations/webhooks/")
                || path.equals("/jenkins/connections") || path.startsWith("/jenkins/connections/")
                || !safe && (path.equals("/delivery/environments") || path.equals("/delivery/pipelines"))
                || path.equals("/ai/ado/connections") && !safe
                || path.startsWith("/ai/ado/connections/") && !safe && !path.endsWith("/remote-repos");
        boolean moderatorRequired = !safe && (path.equals("/teams") || path.startsWith("/teams/")
                || path.equals("/sprints") || path.startsWith("/sprints/")
                || path.equals("/labels") || path.matches("/labels/[^/]+$")
                || path.startsWith("/support/items/") && (path.endsWith("/escalate") || path.endsWith("/resolve"))
                || path.equals("/ai/workflows") || path.startsWith("/ai/workflows/"));
        boolean developerRequired = path.equals("/support") || path.startsWith("/support/")
                || path.equals("/delivery") || path.startsWith("/delivery/")
                || path.equals("/jenkins/pipelines") || path.startsWith("/jenkins/pipelines/")
                || path.equals("/jenkins/runs") || path.startsWith("/jenkins/runs/")
                || path.startsWith("/ai/")
                || path.equals("/kb") || path.startsWith("/kb/");

        boolean allowed = !adminRequired && !moderatorRequired && !developerRequired
                || adminRequired && authorization.isAdminOrAbove(userId)
                || moderatorRequired && authorization.isModeratorOrAbove(userId)
                || developerRequired && authorization.isDeveloperOrAbove(userId);
        if (!allowed) {
            GlobalExceptionHandler.writeError(response, HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN);
            return;
        }
        chain.doFilter(request, response);
    }
}
