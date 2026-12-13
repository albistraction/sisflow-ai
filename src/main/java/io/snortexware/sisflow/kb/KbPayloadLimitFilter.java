package io.snortexware.sisflow.kb;

import io.snortexware.sisflow.security.ErrorCode;
import io.snortexware.sisflow.security.GlobalExceptionHandler;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Set;

/**
 * Caps request bodies of the knowledge-base endpoints before they are parsed: a whole repository sync or a large
 * canonical schema may be big, an editor save is not. Bodies without a declared length are refused.
 */
@Component
public class KbPayloadLimitFilter extends OncePerRequestFilter {
    static final long AGENT_MAX = 40L * 1024 * 1024;
    static final long APP_MAX = 2L * 1024 * 1024;
    private static final Set<String> WITH_BODY = Set.of("POST", "PUT", "PATCH");

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return !WITH_BODY.contains(request.getMethod()) || !(path.startsWith("/agent/v1/kb/") || path.startsWith("/kb/"));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        long max = request.getRequestURI().startsWith("/agent/v1/kb/") ? AGENT_MAX : APP_MAX;
        long length = request.getContentLengthLong();
        if (length < 0 && request.getHeader("Transfer-Encoding") != null || length > max) {
            GlobalExceptionHandler.writeError(response, HttpStatus.PAYLOAD_TOO_LARGE, ErrorCode.VALIDATION_ERROR);
            return;
        }
        chain.doFilter(request, response);
    }
}
