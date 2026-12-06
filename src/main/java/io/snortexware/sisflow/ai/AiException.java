package io.snortexware.sisflow.ai;

import org.springframework.http.HttpStatus;

/** Domain error with a stable, client-safe code (never internal details). */
public class AiException extends RuntimeException {
    private final HttpStatus status;
    private final String code;

    public AiException(HttpStatus status, String code) {
        super(code);
        this.status = status;
        this.code = code;
    }

    public HttpStatus getStatus() { return status; }
    public String getCode() { return code; }

    public static AiException notFound(String what) { return new AiException(HttpStatus.NOT_FOUND, what + "_NOT_FOUND"); }
    public static AiException badRequest(String code) { return new AiException(HttpStatus.BAD_REQUEST, code); }
    public static AiException conflict(String code) { return new AiException(HttpStatus.CONFLICT, code); }
    public static AiException forbidden() { return new AiException(HttpStatus.FORBIDDEN, "FORBIDDEN"); }
}
