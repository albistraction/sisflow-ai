package io.snortexware.sisflow.security;

import io.snortexware.sisflow.repositories.UserProfileRepository;
import io.snortexware.sisflow.services.JwtService;
import io.snortexware.sisflow.services.TenantResolver;
import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.UUID;

@Slf4j
@Component
public class TenantIsolationFilter implements Filter {

    private static final String ACCESS_COOKIE = "sisflow_access";

    private final JwtService jwtService;
    private final TenantContext tenantContext;
    private final UserProfileRepository userProfileRepository;
    private final TenantResolver tenantResolver;
    private final boolean trustHostHeader;

    private static final String[] PUBLIC_PATHS = {
            "/auth/", "/health", "/swagger-ui/",
            "/v3/api-docs/", "/github/webhook", "/integrations/webhooks/", "/jenkins/webhooks/", "/error", "/tenants/branding",
            "/public/kb/"
    };

    public TenantIsolationFilter(JwtService jwtService, TenantContext tenantContext,
                                  UserProfileRepository userProfileRepository,
                                  TenantResolver tenantResolver,
                                  @Value("${app.trust-host-header:false}") boolean trustHostHeader) {
        this.jwtService = jwtService;
        this.tenantContext = tenantContext;
        this.userProfileRepository = userProfileRepository;
        this.tenantResolver = tenantResolver;
        this.trustHostHeader = trustHostHeader;
    }

    @Override
    public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
            throws IOException, ServletException {
        HttpServletRequest req = (HttpServletRequest) request;
        HttpServletResponse res = (HttpServletResponse) response;
        try {
            String path = req.getRequestURI();
            if (isPublicPath(path) || path.startsWith(AgentTokenAuthFilter.AGENT_PATH)) {
                chain.doFilter(request, response);
                return;
            }

            String token = resolveToken(req);
            if (token == null) {
                chain.doFilter(request, response);
                return;
            }
            UUID userId;
            try {
                userId = jwtService.getUserIdFromToken(token);
            } catch (Exception e) {
                log.debug("JWT validation failed: {}", e.getMessage());
                GlobalExceptionHandler.writeError(res, HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_TOKEN_INVALID);
                return;
            }

            tenantContext.setCurrentUser(userId);

            UUID tenantId = jwtService.getTenantIdFromToken(token);
            if (tenantId == null) {
                var user = userProfileRepository.findByIdWithTenant(userId).orElse(null);
                if (user != null && user.getTenant() != null)
                    tenantId = user.getTenant().getId();
            }

            if (tenantId == null) {
                log.warn("Authenticated user {} has no tenant", userId);
                GlobalExceptionHandler.writeError(res, HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED);
                return;
            }

            if (trustHostHeader) {
                UUID hostTenantId = resolveTenantFromHost(req);
                if (hostTenantId == null || !hostTenantId.equals(tenantId)) {
                    log.warn("Tenant check failed for user {}: hostTenantId={}, jwtTenantId={}", userId, hostTenantId, tenantId);
                    GlobalExceptionHandler.writeError(res, HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED);
                    return;
                }
            }

            tenantContext.setCurrentTenant(tenantId);
            chain.doFilter(request, response);
        } finally {
            tenantContext.clear();
        }
    }

    private UUID resolveTenantFromHost(HttpServletRequest req) {
        return tenantResolver.resolveFromRequest(req).map(t -> t.getId()).orElse(null);
    }

    private boolean isPublicPath(String path) {
        for (String p : PUBLIC_PATHS) if (path.startsWith(p)) return true;
        return false;
    }

    private String resolveToken(HttpServletRequest request) {
        String auth = request.getHeader("Authorization");
        if (auth != null && auth.startsWith("Bearer ")) {
            String bearer = auth.substring(7);
            // Agent tokens are handled exclusively by AgentTokenAuthFilter, which sets the tenant context itself.
            return io.snortexware.sisflow.ai.AgentTokenService.looksLikeAgentToken(bearer) ? null : bearer;
        }

        if (request.getCookies() == null) {
            return null;
        }

        for (Cookie cookie : request.getCookies()) {
            if (ACCESS_COOKIE.equals(cookie.getName()) && cookie.getValue() != null && !cookie.getValue().isBlank()) {
                return cookie.getValue();
            }
        }

        return null;
    }
}
