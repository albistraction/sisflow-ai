package io.snortexware.sisflow.kb;

import io.snortexware.sisflow.ai.AiException;
import io.snortexware.sisflow.services.RateLimitService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;

/**
 * Public documentation pages, without login. Only spaces whose project turned public pages on, only documents
 * marked visibility: public, only the public view of their content (no frontmatter, comments, sensitive rows and,
 * in business-only mode, no technical sections). Anything else answers the same 404. Rate limited per client IP.
 */
@RestController
@RequestMapping("/public/kb")
public class KbPublicController {
    private static final long PER_MINUTE = 120;
    private final KbService kb;
    private final RateLimitService rateLimit;

    public KbPublicController(KbService kb, RateLimitService rateLimit) {
        this.kb = kb;
        this.rateLimit = rateLimit;
    }

    private void limit(HttpServletRequest request) {
        if (!rateLimit.consume("kb-public:" + request.getRemoteAddr(), PER_MINUTE, Duration.ofMinutes(1)).allowed())
            throw new AiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED");
    }

    @GetMapping("/{slug}")
    public ResponseEntity<KbDtos.PublicSpace> space(HttpServletRequest request, @PathVariable String slug) {
        limit(request);
        return ResponseEntity.ok().cacheControl(CacheControl.maxAge(Duration.ofMinutes(1)).cachePublic()).body(kb.publicSpaceView(slug));
    }

    @GetMapping("/{slug}/document")
    public ResponseEntity<KbDtos.PublicDocument> document(HttpServletRequest request, @PathVariable String slug, @RequestParam String path) {
        limit(request);
        if (path.length() > 300) throw AiException.notFound("KB_PUBLIC");
        return ResponseEntity.ok().cacheControl(CacheControl.maxAge(Duration.ofMinutes(1)).cachePublic()).body(kb.publicDocument(slug, path));
    }
}
