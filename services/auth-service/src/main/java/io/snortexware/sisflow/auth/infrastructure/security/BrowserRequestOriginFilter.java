package io.snortexware.sisflow.auth.infrastructure.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

/** Rejects cross-origin state changes when authentication cookies are present. */
@Component
public class BrowserRequestOriginFilter extends OncePerRequestFilter {
    private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS", "TRACE");
    private final Set<String> allowedOrigins;

    public BrowserRequestOriginFilter(@Value("${cors.allowed.origins:http://localhost:3000,http://127.0.0.1:3000}") String origins) {
        this.allowedOrigins = Arrays.stream(origins.split(",")).map(String::trim).filter(v -> !v.isBlank())
                .map(BrowserRequestOriginFilter::normalize).collect(Collectors.toUnmodifiableSet());
    }

    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (SAFE_METHODS.contains(request.getMethod()) || !hasAuthCookie(request)) { chain.doFilter(request, response); return; }
        String origin = request.getHeader("Origin");
        if (origin == null || !allowedOrigins.contains(normalize(origin))) {
            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
            response.setContentType("application/json");
            response.getWriter().write("{\"status\":403,\"code\":\"FORBIDDEN\"}");
            return;
        }
        chain.doFilter(request, response);
    }

    private boolean hasAuthCookie(HttpServletRequest request) {
        if (request.getHeader("Authorization") != null || request.getCookies() == null) return false;
        for (Cookie cookie : request.getCookies()) if (("sisflow_access".equals(cookie.getName()) || "sisflow_refresh".equals(cookie.getName())) && cookie.getValue() != null && !cookie.getValue().isBlank()) return true;
        return false;
    }
    private static String normalize(String value) {
        try { URI uri = URI.create(value.trim()); return uri.getScheme().toLowerCase()+"://"+uri.getHost().toLowerCase()+(uri.getPort()<0?"":":"+uri.getPort()); }
        catch (RuntimeException exception) { return "invalid"; }
    }
}
