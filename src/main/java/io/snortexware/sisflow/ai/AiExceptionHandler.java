package io.snortexware.sisflow.ai;

import lombok.extern.slf4j.Slf4j;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.Map;

@Slf4j
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
public class AiExceptionHandler {

    @ExceptionHandler(AiException.class)
    public ResponseEntity<Map<String, Object>> handle(AiException ex) {
        log.warn("AI pipeline error [{}]: {}", ex.getStatus().value(), ex.getCode());
        if (!ex.getDetails().isEmpty())
            return ResponseEntity.status(ex.getStatus()).body(Map.of("status", ex.getStatus().value(), "code", ex.getCode(), "details", ex.getDetails()));
        return ResponseEntity.status(ex.getStatus()).body(Map.of("status", ex.getStatus().value(), "code", ex.getCode()));
    }

    @ExceptionHandler(AdoClient.AdoException.class)
    public ResponseEntity<Map<String, Object>> handle(AdoClient.AdoException ex) {
        log.warn("Azure DevOps call failed [{}]: {}", ex.getStatus(), ex.getMessage());
        String code = ex.getMessage() == null ? "ADO_ERROR" : ex.getMessage().split(":")[0].trim();
        // Upstream auth problems are reported as 502 so the browser session is not treated as logged out.
        HttpStatus status = ex.getStatus() == 400 ? HttpStatus.BAD_REQUEST
                : ex.getStatus() == 404 ? HttpStatus.NOT_FOUND : HttpStatus.BAD_GATEWAY;
        return ResponseEntity.status(status).body(Map.of("status", status.value(), "code", code));
    }
}
