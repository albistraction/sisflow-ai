package io.snortexware.sisflow.controllers;

import io.snortexware.sisflow.dto.*;
import io.snortexware.sisflow.services.*;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;

/** Jenkins controller: administration, build operations and the signed public callback. */
@RestController @RequestMapping("/jenkins") @RequiredArgsConstructor
public class JenkinsController {
    private static final int MAX_WEBHOOK_BYTES = 1_048_576;
    private static final int MAX_WEBHOOKS_PER_MINUTE = 300;
    private final JenkinsIntegrationService service;
    private final RateLimitService rateLimitService;

    @GetMapping("/connections") public List<JenkinsIntegrationService.ConnectionView> connections() { return service.list(); }
    @PostMapping("/connections") @ResponseStatus(HttpStatus.CREATED)
    public JenkinsIntegrationService.ConnectionView create(@Valid @RequestBody CreateJenkinsConnectionRequest request) { return service.create(request); }
    @PostMapping("/connections/{id}/test") public JenkinsIntegrationService.ConnectionView test(@PathVariable UUID id) { return service.test(id); }
    @GetMapping("/connections/{id}/jobs") public List<JenkinsRemoteClient.Job> jobs(@PathVariable UUID id) { return service.jobs(id); }
    @PostMapping("/connections/{id}/jobs") @ResponseStatus(HttpStatus.CREATED)
    public Map<String,Object> register(@PathVariable UUID id, @Valid @RequestBody RegisterJenkinsJobRequest request) { return service.registerJob(id, request); }
    @DeleteMapping("/connections/{id}") @ResponseStatus(HttpStatus.NO_CONTENT) public void delete(@PathVariable UUID id) { service.delete(id); }

    @PostMapping("/pipelines/{id}/trigger") @ResponseStatus(HttpStatus.ACCEPTED)
    public Map<String,Object> trigger(@PathVariable UUID id, @Valid @RequestBody TriggerJenkinsBuildRequest request) { return service.trigger(id, request); }
    @PostMapping("/pipelines/{id}/sync") public List<Map<String,Object>> sync(@PathVariable UUID id) { return service.sync(id); }
    @GetMapping("/pipelines/{id}/runs") public List<Map<String,Object>> runs(@PathVariable UUID id) { return service.runs(id); }
    @GetMapping("/runs/{id}/log")
    public ResponseEntity<String> log(@PathVariable UUID id) {
        return ResponseEntity.ok().contentType(MediaType.TEXT_PLAIN).body(service.log(id));
    }

    @PostMapping("/webhooks/{connectionId}")
    public ResponseEntity<Void> webhook(@PathVariable UUID connectionId,
            @RequestHeader("X-SisFlow-Timestamp") String timestamp,
            @RequestHeader("X-SisFlow-Signature") String signature,
            @RequestBody String payload) {
        if (payload.getBytes(StandardCharsets.UTF_8).length > MAX_WEBHOOK_BYTES) return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE).build();
        if (!rateLimitService.consume("jenkins:webhook:" + connectionId, MAX_WEBHOOKS_PER_MINUTE, Duration.ofMinutes(1)).allowed()) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).build();
        }
        service.webhook(connectionId, timestamp, signature, payload);
        return ResponseEntity.accepted().build();
    }
}
