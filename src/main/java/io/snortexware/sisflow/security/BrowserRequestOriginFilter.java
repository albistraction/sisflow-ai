package io.snortexware.sisflow.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * CSRF defense for cookie-authenticated API calls.
 * Bearer-token clients and signed public webhooks are not subject to browser-origin checks.
 */
@Component
public class BrowserRequestOriginFilter extends OncePerRequestFilter {
    private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS", "TRACE");
    private final Set<String> allowedOrigins;

    public BrowserRequestOriginFilter(@Value("${cors.allowed.origins}") String allowedOrigins) {
        this.allowedOrigins = Arrays.stream(allowedOrigins.split(","))
                .map(String::trim).filter(value -> !value.isBlank())
                .map(BrowserRequestOriginFilter::normalizeOrigin).collect(Collectors.toUnmodifiableSet());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (SAFE_METHODS.contains(request.getMethod()) || !usesCookieAuthentication(request)
                || isSignedWebhook(request.getRequestURI())) {
            chain.doFilter(request, response);
            return;
        }

        String origin = request.getHeader("Origin");
        if (origin == null || !allowedOrigins.contains(normalizeOrigin(origin))) {
            GlobalExceptionHandler.writeError(response, HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN);
            return;
        }
        chain.doFilter(request, response);
    }

    private boolean usesCookieAuthentication(HttpServletRequest request) {
        if (request.getHeader("Authorization") != null) return false;
        if (request.getCookies() == null) return false;
        for (Cookie cookie : request.getCookies()) {
            if ("sisflow_access".equals(cookie.getName()) && cookie.getValue() != null && !cookie.getValue().isBlank()) return true;
        }
        return false;
    }

    private boolean isSignedWebhook(String path) {
        return path.startsWith("/github/webhook") || path.startsWith("/integrations/webhooks/") || path.startsWith("/jenkins/webhooks/");
    }

    private static String normalizeOrigin(String value) {
        try {
            URI uri = URI.create(value.trim());
            int port = uri.getPort();
            return uri.getScheme().toLowerCase() + "://" + uri.getHost().toLowerCase() + (port < 0 ? "" : ":" + port);
        } catch (RuntimeException exception) {
            return "invalid";
        }
    }
}
