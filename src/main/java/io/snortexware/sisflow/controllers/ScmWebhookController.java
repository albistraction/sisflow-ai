package io.snortexware.sisflow.controllers;

import io.snortexware.sisflow.entities.*;
import io.snortexware.sisflow.repositories.*;
import io.snortexware.sisflow.services.SecretCryptoService;
import lombok.RequiredArgsConstructor;
import org.json.JSONObject;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import java.util.Base64;
import java.util.regex.*;
import java.util.*;

@RestController
@RequestMapping("/integrations/webhooks")
@RequiredArgsConstructor
public class ScmWebhookController {
    private static final int MAX_WEBHOOK_BYTES = 1_048_576;
    private static final Pattern WORK_ITEM = Pattern.compile("(?i)\\bSF-(\\d+)\\b");
    private final ScmIntegrationRepository integrations;
    private final TicketRepository tickets;
    private final SecretCryptoService crypto;
    private final JdbcTemplate jdbc;

    @PostMapping("/{provider}/{integrationId}")
    @Transactional
    public ResponseEntity<Void> receive(@PathVariable String provider, @PathVariable UUID integrationId,
            @RequestHeader HttpHeaders headers, @RequestBody String payload) {
        if (payload.getBytes(StandardCharsets.UTF_8).length > MAX_WEBHOOK_BYTES) return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE).build();
        ScmIntegration integration = integrations.findById(integrationId).orElse(null);
        if (integration == null || !Boolean.TRUE.equals(integration.getEnabled())
                || !integration.getProvider().name().equalsIgnoreCase(provider)) return ResponseEntity.notFound().build();
        if (!validSignature(integration, headers, payload)) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();

        JSONObject json = new JSONObject(payload);
        recordDelivery(integration,json,headers);
        String searchable = payload;
        Matcher matcher = WORK_ITEM.matcher(searchable);
        String changeUrl = extractChangeUrl(integration.getProvider(), json);
        while (matcher.find()) {
            long code = Long.parseLong(matcher.group(1));
            tickets.findByCodeAndCustomer_Tenant_Id(code, integration.getTenant().getId()).ifPresent(ticket -> {
                if (changeUrl != null) ticket.setGithubPullRequestUrl(changeUrl);
                if (integration.getProject() != null && integration.getProject().getPullRequestStatus() != null) {
                    ticket.setStatus(integration.getProject().getPullRequestStatus());
                }
                tickets.save(ticket);
            });
        }
        return ResponseEntity.accepted().build();
    }

    private boolean validSignature(ScmIntegration integration, HttpHeaders headers, String payload) {
        String secret = crypto.decrypt(integration.getWebhookSecret());
        if (secret == null || secret.isBlank()) return false;
        if (integration.getProvider() == ScmIntegration.Provider.GITLAB) {
            String signature = headers.getFirst("webhook-signature");
            String messageId = headers.getFirst("webhook-id");
            String timestamp = headers.getFirst("webhook-timestamp");
            if (signature != null && messageId != null && timestamp != null) {
                return validGitLabSigningToken(secret, messageId, timestamp, signature, payload);
            }
            return constantTime(secret, headers.getFirst("X-Gitlab-Token"));
        }
        String supplied = headers.getFirst("X-Hub-Signature-256");
        if (supplied == null) return false;
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return constantTime("sha256=" + HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8))), supplied);
        } catch (Exception e) { return false; }
    }

    private boolean validGitLabSigningToken(String token, String messageId, String timestamp,
                                             String suppliedSignatures, String payload) {
        try {
            long sentAt = Long.parseLong(timestamp);
            if (Math.abs(java.time.Instant.now().getEpochSecond() - sentAt) > 300) return false;
            String encodedKey = token.startsWith("whsec_") ? token.substring(6) : token;
            byte[] key = Base64.getDecoder().decode(encodedKey);
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            String message = messageId + "." + timestamp + "." + payload;
            String expected = "v1," + Base64.getEncoder().encodeToString(mac.doFinal(message.getBytes(StandardCharsets.UTF_8)));
            return java.util.Arrays.stream(suppliedSignatures.trim().split("\\s+"))
                    .anyMatch(candidate -> constantTime(expected, candidate));
        } catch (Exception ignored) { return false; }
    }

    private boolean constantTime(String expected, String supplied) {
        return supplied != null && java.security.MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), supplied.getBytes(StandardCharsets.UTF_8));
    }

    private String extractChangeUrl(ScmIntegration.Provider provider, JSONObject json) {
        if (provider == ScmIntegration.Provider.GITHUB) {
            JSONObject pr = json.optJSONObject("pull_request");
            return pr == null ? null : pr.optString("html_url", null);
        }
        JSONObject attrs = json.optJSONObject("object_attributes");
        return attrs == null ? null : attrs.optString("url", null);
    }

    private void recordDelivery(ScmIntegration integration,JSONObject json,HttpHeaders headers){
        if(integration.getProject()==null)return;
        String event=integration.getProvider()==ScmIntegration.Provider.GITHUB?headers.getFirst("X-GitHub-Event"):headers.getFirst("X-Gitlab-Event");
        JSONObject run=null;String external=null,status=null,branch=null,sha=null,url=null,message=null,actor=null,name=null;
        if("workflow_run".equals(event)){run=json.optJSONObject("workflow_run");if(run==null)return;external=String.valueOf(run.optLong("id"));status=mapStatus(run.optString("conclusion",run.optString("status")));branch=run.optString("head_branch",null);sha=run.optString("head_sha",null);url=run.optString("html_url",null);name=run.optString("name","GitHub Actions");JSONObject head=run.optJSONObject("head_commit");message=head==null?null:head.optString("message",null);JSONObject user=run.optJSONObject("actor");actor=user==null?null:user.optString("login",null);}
        else if(event!=null&&event.toLowerCase(Locale.ROOT).contains("pipeline")){JSONObject attrs=json.optJSONObject("object_attributes");if(attrs==null)return;external=String.valueOf(attrs.optLong("id"));status=mapStatus(attrs.optString("status"));branch=attrs.optString("ref",null);sha=attrs.optString("sha",null);url=attrs.optString("url",null);name="GitLab Pipeline";JSONObject user=json.optJSONObject("user");actor=user==null?null:user.optString("name",null);}
        else return;
        UUID pipelineId=jdbc.queryForObject("INSERT INTO pipelines(tenant_id,project_id,scm_integration_id,name,provider,external_id,default_branch) VALUES (?,?,?,?,?,?,?) ON CONFLICT(project_id,provider,external_id) DO UPDATE SET name=excluded.name,updated_at=now() RETURNING id",UUID.class,integration.getTenant().getId(),integration.getProject().getId(),integration.getId(),name,integration.getProvider().name(),"auto-"+integration.getId(),branch==null?"main":branch);
        jdbc.update("INSERT INTO pipeline_runs(tenant_id,pipeline_id,external_id,status,branch,commit_sha,commit_message,actor,url,queued_at,started_at,finished_at) VALUES (?,?,?,?,?,?,?,?,?,now(),CASE WHEN ? IN ('RUNNING','SUCCEEDED','FAILED') THEN now() END,CASE WHEN ? IN ('SUCCEEDED','FAILED','CANCELED','SKIPPED') THEN now() END) ON CONFLICT(pipeline_id,external_id) DO UPDATE SET status=excluded.status,branch=excluded.branch,commit_sha=excluded.commit_sha,commit_message=excluded.commit_message,actor=excluded.actor,url=excluded.url,finished_at=excluded.finished_at",integration.getTenant().getId(),pipelineId,external,status,branch,sha,message,actor,url,status,status);
    }
    private String mapStatus(String raw){if(raw==null)return"QUEUED";return switch(raw.toLowerCase(Locale.ROOT)){case"success","succeeded"->"SUCCEEDED";case"failure","failed"->"FAILED";case"cancelled","canceled"->"CANCELED";case"skipped"->"SKIPPED";case"in_progress","running"->"RUNNING";case"waiting","manual"->"WAITING_APPROVAL";default->"QUEUED";};}
}
