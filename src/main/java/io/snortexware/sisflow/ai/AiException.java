package io.snortexware.sisflow.ai;

import org.springframework.http.HttpStatus;

import java.util.List;

/**
 * Domain error with a stable, client-safe code (never internal details). Details, when present, describe problems
 * in the caller's own payload (e.g. which field of an uploaded schema is invalid), never server internals.
 */
public class AiException extends RuntimeException {
    private final HttpStatus status;
    private final String code;
    private final List<String> details;

    public AiException(HttpStatus status, String code) {
        this(status, code, List.of());
    }

    public AiException(HttpStatus status, String code, List<String> details) {
        super(code);
        this.status = status;
        this.code = code;
        this.details = details == null ? List.of() : List.copyOf(details.subList(0, Math.min(details.size(), 50)));
    }

    public HttpStatus getStatus() { return status; }
    public String getCode() { return code; }
    public List<String> getDetails() { return details; }

    public static AiException notFound(String what) { return new AiException(HttpStatus.NOT_FOUND, what + "_NOT_FOUND"); }
    public static AiException badRequest(String code) { return new AiException(HttpStatus.BAD_REQUEST, code); }
    public static AiException conflict(String code) { return new AiException(HttpStatus.CONFLICT, code); }
    public static AiException forbidden() { return new AiException(HttpStatus.FORBIDDEN, "FORBIDDEN"); }
}
