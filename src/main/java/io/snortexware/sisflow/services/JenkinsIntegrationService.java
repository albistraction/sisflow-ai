package io.snortexware.sisflow.services;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.snortexware.sisflow.dto.*;
import io.snortexware.sisflow.entities.*;
import io.snortexware.sisflow.repositories.*;
import io.snortexware.sisflow.security.TenantContext;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import java.util.regex.*;

/** Application layer for Jenkins connections and the shared SisFlow delivery timeline. */
@Service
public class JenkinsIntegrationService {
    private static final Pattern WORK_ITEM = Pattern.compile("(?i)\\bSF-(\\d+)\\b");
    private final JenkinsConnectionRepository connections;
    private final TenantRepository tenants;
    private final ProjectRepository projects;
    private final TicketRepository tickets;
    private final SecretCryptoService crypto;
    private final JenkinsRemoteClient remote;
    private final TenantContext tenant;
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final SecureRandom random = new SecureRandom();

    public JenkinsIntegrationService(JenkinsConnectionRepository connections, TenantRepository tenants,
            ProjectRepository projects, TicketRepository tickets, SecretCryptoService crypto,
            JenkinsRemoteClient remote, TenantContext tenant, JdbcTemplate jdbc, ObjectMapper json) {
        this.connections = connections; this.tenants = tenants; this.projects = projects; this.tickets = tickets;
        this.crypto = crypto; this.remote = remote; this.tenant = tenant; this.jdbc = jdbc; this.json = json;
    }

    public List<ConnectionView> list() {
        return connections.findByTenantIdOrderByName(tenant.getCurrentTenant()).stream().map(c -> view(c, null)).toList();
    }

    public ConnectionView create(CreateJenkinsConnectionRequest request) {
        UUID tenantId = tenant.getCurrentTenant();
        if (connections.existsByTenantIdAndNameIgnoreCase(tenantId, request.getName().trim()))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A Jenkins connection with this name already exists");
        Project project = projects.findByIdAndTenantId(request.getProjectId(), tenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
        String webhookSecret = request.getWebhookSecret() == null || request.getWebhookSecret().isBlank() ? token() : request.getWebhookSecret();
        JenkinsConnection connection = connections.save(JenkinsConnection.builder()
                .tenant(tenants.findById(tenantId).orElseThrow()).project(project).name(request.getName().trim())
                .baseUrl(remote.normalizeAndValidateBaseUrl(request.getBaseUrl())).username(request.getUsername().trim())
                .apiTokenEncrypted(crypto.encrypt(request.getApiToken())).webhookSecretEncrypted(crypto.encrypt(webhookSecret))
                .enabled(true).verified(false).build());
        testAndUpdate(connection);
        return view(connection, webhookSecret);
    }

    public ConnectionView test(UUID id) {
        JenkinsConnection connection = connection(id);
        testAndUpdate(connection);
        return view(connection, null);
    }

    public List<JenkinsRemoteClient.Job> jobs(UUID id) {
        JenkinsConnection connection = connection(id);
        return remote.discoverJobs(connection, crypto.decrypt(connection.getApiTokenEncrypted()));
    }

    @Transactional
    public Map<String, Object> registerJob(UUID connectionId, RegisterJenkinsJobRequest request) {
        JenkinsConnection connection = connection(connectionId);
        if (!connectionId.equals(request.getConnectionId())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Connection mismatch");
        return jdbc.queryForMap("""
                INSERT INTO pipelines(tenant_id,project_id,jenkins_connection_id,name,provider,external_id,default_branch,path,enabled,updated_at)
                VALUES (?,?,?,?, 'JENKINS', ?,?,?,true,now())
                ON CONFLICT(project_id,provider,external_id) DO UPDATE SET name=excluded.name,
                  jenkins_connection_id=excluded.jenkins_connection_id,default_branch=excluded.default_branch,path=excluded.path,enabled=true,updated_at=now()
                RETURNING *
                """, tenant.getCurrentTenant(), connection.getProject().getId(), connection.getId(), request.getDisplayName().trim(),
                request.getFullName().trim(), request.getDefaultBranch() == null ? "main" : request.getDefaultBranch(), request.getFullName().trim());
    }

    public Map<String, Object> trigger(UUID pipelineId, TriggerJenkinsBuildRequest request) {
        PipelineContext context = pipeline(pipelineId);
        Map<String, String> parameters = new LinkedHashMap<>(request.getParameters() == null ? Map.of() : request.getParameters());
        List<Ticket> linked = validateWorkItems(request.getWorkItemIds(), context.projectId());
        if (!linked.isEmpty()) parameters.putIfAbsent("SISFLOW_WORK_ITEMS", linked.stream().map(t -> "SF-" + t.getCode()).collect(java.util.stream.Collectors.joining(",")));
        JenkinsRemoteClient.TriggerResult triggered = remote.trigger(context.connection(), crypto.decrypt(context.connection().getApiTokenEncrypted()), context.jobFullName(), parameters);
        Map<String, Object> run = jdbc.queryForMap("""
                INSERT INTO pipeline_runs(tenant_id,pipeline_id,status,queue_id,url,queued_at,actor)
                VALUES (?,?, 'QUEUED', ?,?,now(),?) RETURNING *
                """, tenant.getCurrentTenant(), pipelineId, triggered.queueId(), triggered.queueUrl(), tenant.getCurrentUser().toString());
        UUID runId = (UUID) run.get("id");
        linked.forEach(ticket -> jdbc.update("INSERT INTO pipeline_run_work_items(pipeline_run_id,ticket_id) VALUES (?,?) ON CONFLICT DO NOTHING", runId, ticket.getId()));
        return run;
    }

    public List<Map<String, Object>> sync(UUID pipelineId) {
        PipelineContext context = pipeline(pipelineId);
        String token = crypto.decrypt(context.connection().getApiTokenEncrypted());
        for (Map<String, Object> pending : jdbc.queryForList("SELECT id,queue_id FROM pipeline_runs WHERE tenant_id=? AND pipeline_id=? AND queue_id IS NOT NULL AND external_id IS NULL AND status='QUEUED'", tenant.getCurrentTenant(), pipelineId)) {
            long queueId = ((Number) pending.get("queue_id")).longValue();
            remote.queueItem(context.connection(), token, queueId).ifPresent(item -> {
                if (item.cancelled()) jdbc.update("UPDATE pipeline_runs SET status='CANCELED',finished_at=now() WHERE id=? AND tenant_id=?", pending.get("id"), tenant.getCurrentTenant());
                else if (item.buildNumber() != null) jdbc.update("UPDATE pipeline_runs SET external_id=?,status='RUNNING',url=?,started_at=coalesce(started_at,now()) WHERE id=? AND tenant_id=?", String.valueOf(item.buildNumber()), item.buildUrl(), pending.get("id"), tenant.getCurrentTenant());
            });
        }
        for (JenkinsRemoteClient.Build build : remote.builds(context.connection(), token, context.jobFullName())) upsertBuild(context, build);
        return runs(pipelineId);
    }

    public List<Map<String, Object>> runs(UUID pipelineId) {
        pipeline(pipelineId);
        return jdbc.queryForList("""
                SELECT r.*, (SELECT count(*) FROM pipeline_run_work_items rw WHERE rw.pipeline_run_id=r.id) linked_work_items
                FROM pipeline_runs r WHERE r.tenant_id=? AND r.pipeline_id=? ORDER BY r.created_at DESC LIMIT 50
                """, tenant.getCurrentTenant(), pipelineId);
    }

    public String log(UUID runId) {
        Map<String, Object> row;
        try {
            row = jdbc.queryForMap("""
                    SELECT r.external_id,p.path,p.id pipeline_id,p.jenkins_connection_id
                    FROM pipeline_runs r JOIN pipelines p ON p.id=r.pipeline_id
                    WHERE r.id=? AND r.tenant_id=? AND p.provider='JENKINS'
                    """, runId, tenant.getCurrentTenant());
        } catch (org.springframework.dao.EmptyResultDataAccessException exception) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Build not found");
        }
        if (row.get("external_id") == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "Build is still in the Jenkins queue");
        JenkinsConnection connection = connection((UUID) row.get("jenkins_connection_id"));
        return remote.consoleText(connection, crypto.decrypt(connection.getApiTokenEncrypted()), (String) row.get("path"), Long.parseLong((String) row.get("external_id")));
    }

    @Transactional
    public void delete(UUID id) {
        JenkinsConnection connection = connection(id);
        jdbc.update("UPDATE pipelines SET enabled=false,jenkins_connection_id=null,updated_at=now() WHERE tenant_id=? AND jenkins_connection_id=?", tenant.getCurrentTenant(), id);
        connections.delete(connection);
    }

    @Transactional
    public void webhook(UUID connectionId, String timestamp, String signature, String payload) {
        JenkinsConnection connection = connections.findById(connectionId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        verifyWebhook(connection, timestamp, signature, payload);
        try {
            JsonNode body = json.readTree(payload);
            String job = required(body, "jobFullName", 500);
            long number = body.path("buildNumber").asLong(-1);
            if (number < 1) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid build number");
            UUID pipelineId = jdbc.queryForObject("""
                    INSERT INTO pipelines(tenant_id,project_id,jenkins_connection_id,name,provider,external_id,default_branch,path,enabled,updated_at)
                    VALUES (?,?,?,?, 'JENKINS', ?,?,?,true,now())
                    ON CONFLICT(project_id,provider,external_id) DO UPDATE SET jenkins_connection_id=excluded.jenkins_connection_id,updated_at=now()
                    RETURNING id
                    """, UUID.class, connection.getTenant().getId(), connection.getProject().getId(), connection.getId(),
                    body.path("jobDisplayName").asText(job), job, body.path("branch").asText("main"), job);
            String status = status(body.path("status").asText(null), body.path("building").asBoolean(false));
            UUID runId = jdbc.queryForObject("""
                    INSERT INTO pipeline_runs(tenant_id,pipeline_id,external_id,status,branch,commit_sha,commit_message,actor,url,
                      started_at,finished_at,duration_seconds,test_total,test_failed,coverage_percent)
                    VALUES (?,?,?,?,?,?,?,?,?,?::timestamptz,?::timestamptz,?,?,?,?)
                    ON CONFLICT(pipeline_id,external_id) DO UPDATE SET status=excluded.status,branch=excluded.branch,
                      commit_sha=excluded.commit_sha,commit_message=excluded.commit_message,actor=excluded.actor,url=excluded.url,
                      started_at=coalesce(pipeline_runs.started_at,excluded.started_at),finished_at=excluded.finished_at,
                      duration_seconds=excluded.duration_seconds,test_total=excluded.test_total,test_failed=excluded.test_failed,
                      coverage_percent=excluded.coverage_percent
                    RETURNING id
                    """, UUID.class, connection.getTenant().getId(), pipelineId, String.valueOf(number), status,
                    text(body,"branch",500), text(body,"commitSha",128), text(body,"commitMessage",10000), text(body,"actor",255),
                    text(body,"url",1000), text(body,"startedAt",80), text(body,"finishedAt",80), nullableLong(body,"durationSeconds"),
                    nullableInt(body,"testTotal"), nullableInt(body,"testFailed"), nullableDouble(body,"coveragePercent"));
            linkPayloadWorkItems(runId, connection, body, payload);
        } catch (ResponseStatusException exception) { throw exception; }
        catch (Exception exception) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid Jenkins webhook payload"); }
    }

    private void testAndUpdate(JenkinsConnection connection) {
        connection.setLastCheckedAt(OffsetDateTime.now());
        try {
            JenkinsRemoteClient.TestResult result = remote.test(connection, crypto.decrypt(connection.getApiTokenEncrypted()));
            connection.setVerified(true); connection.setJenkinsVersion(result.version()); connection.setLastError(null);
        } catch (ResponseStatusException exception) {
            connection.setVerified(false); connection.setLastError(limit(exception.getReason() == null ? "Connection failed" : exception.getReason(), 500));
        }
        connections.save(connection);
    }

    private void upsertBuild(PipelineContext context, JenkinsRemoteClient.Build build) {
        String status = status(build.result(), build.building());
        OffsetDateTime started = build.timestamp() > 0 ? OffsetDateTime.ofInstant(Instant.ofEpochMilli(build.timestamp()), ZoneOffset.UTC) : null;
        OffsetDateTime finished = !build.building() && started != null ? started.plusNanos(build.duration() * 1_000_000) : null;
        jdbc.update("""
                INSERT INTO pipeline_runs(tenant_id,pipeline_id,external_id,status,commit_sha,commit_message,actor,url,started_at,finished_at,duration_seconds)
                VALUES (?,?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(pipeline_id,external_id) DO UPDATE SET status=excluded.status,commit_sha=excluded.commit_sha,
                  commit_message=excluded.commit_message,actor=excluded.actor,url=excluded.url,
                  started_at=coalesce(pipeline_runs.started_at,excluded.started_at),finished_at=excluded.finished_at,duration_seconds=excluded.duration_seconds
                """, tenant.getCurrentTenant(), context.pipelineId(), String.valueOf(build.number()), status, build.commitSha(), build.commitMessage(),
                build.actor(), build.url(), started, finished, build.duration() / 1000);
    }

    private PipelineContext pipeline(UUID id) {
        try {
            Map<String,Object> row = jdbc.queryForMap("SELECT id,project_id,path,external_id,jenkins_connection_id FROM pipelines WHERE id=? AND tenant_id=? AND provider='JENKINS' AND enabled=true", id, tenant.getCurrentTenant());
            if (row.get("jenkins_connection_id") == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "Jenkins connection is missing");
            return new PipelineContext(id, (UUID) row.get("project_id"), (String) (row.get("path") == null ? row.get("external_id") : row.get("path")), connection((UUID) row.get("jenkins_connection_id")));
        } catch (org.springframework.dao.EmptyResultDataAccessException exception) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Jenkins pipeline not found");
        }
    }

    private JenkinsConnection connection(UUID id) {
        return connections.findByIdAndTenantId(id, tenant.getCurrentTenant()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Jenkins connection not found"));
    }

    private List<Ticket> validateWorkItems(List<UUID> ids, UUID projectId) {
        if (ids == null) return List.of();
        List<Ticket> result = new ArrayList<>();
        for (UUID id : new LinkedHashSet<>(ids)) {
            Ticket ticket = tickets.findByIdAndTenantId(id, tenant.getCurrentTenant()).orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Work item not found"));
            if (ticket.getProject() == null || !projectId.equals(ticket.getProject().getId())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Work item belongs to another project");
            result.add(ticket);
        }
        return result;
    }

    private void verifyWebhook(JenkinsConnection connection, String timestamp, String signature, String payload) {
        try {
            long sent = Long.parseLong(timestamp);
            if (Math.abs(Instant.now().getEpochSecond() - sent) > 300) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
            String secret = crypto.decrypt(connection.getWebhookSecretEncrypted());
            Mac mac = Mac.getInstance("HmacSHA256"); mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String expected = "sha256=" + HexFormat.of().formatHex(mac.doFinal((timestamp + "." + payload).getBytes(StandardCharsets.UTF_8)));
            if (signature == null || !MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), signature.getBytes(StandardCharsets.UTF_8)))
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        } catch (ResponseStatusException exception) { throw exception; }
        catch (Exception exception) { throw new ResponseStatusException(HttpStatus.UNAUTHORIZED); }
    }

    private void linkPayloadWorkItems(UUID runId, JenkinsConnection connection, JsonNode body, String payload) {
        Set<Long> codes = new LinkedHashSet<>();
        Matcher matcher = WORK_ITEM.matcher(payload); while (matcher.find() && codes.size() < 100) codes.add(Long.parseLong(matcher.group(1)));
        for (JsonNode code : body.path("workItemCodes")) if (code.canConvertToLong()) codes.add(code.asLong());
        for (Long code : codes) tickets.findByCodeAndCustomer_Tenant_Id(code, connection.getTenant().getId()).ifPresent(ticket -> {
            if (ticket.getProject() != null && ticket.getProject().getId().equals(connection.getProject().getId()))
                jdbc.update("INSERT INTO pipeline_run_work_items(pipeline_run_id,ticket_id) VALUES (?,?) ON CONFLICT DO NOTHING", runId, ticket.getId());
        });
    }

    private String status(String result, boolean building) {
        if (building) return "RUNNING";
        if (result == null || result.isBlank()) return "QUEUED";
        return switch (result.toUpperCase(Locale.ROOT)) { case "SUCCESS","SUCCEEDED" -> "SUCCEEDED"; case "FAILURE","FAILED","UNSTABLE" -> "FAILED"; case "ABORTED","CANCELED","CANCELLED","NOT_BUILT" -> "CANCELED"; case "SKIPPED" -> "SKIPPED"; default -> "QUEUED"; };
    }

    private ConnectionView view(JenkinsConnection c, String oneTimeSecret) {
        return new ConnectionView(c.getId(), c.getProject().getId(), c.getProject().getName(), c.getName(), c.getBaseUrl(), c.getUsername(),
                Boolean.TRUE.equals(c.getEnabled()), Boolean.TRUE.equals(c.getVerified()), c.getJenkinsVersion(), c.getLastError(), c.getLastCheckedAt(), oneTimeSecret);
    }
    private String token() { byte[] bytes = new byte[32]; random.nextBytes(bytes); return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes); }
    private String required(JsonNode body,String field,int max){String v=body.path(field).asText("").trim();if(v.isBlank()||v.length()>max)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid "+field);return v;}
    private String text(JsonNode body,String field,int max){String v=body.path(field).isNull()?null:body.path(field).asText(null);return v==null?null:limit(v,max);}
    private String limit(String v,int max){return v==null?null:v.substring(0,Math.min(v.length(),max));}
    private Long nullableLong(JsonNode b,String f){return b.path(f).isNumber()?b.path(f).asLong():null;}
    private Integer nullableInt(JsonNode b,String f){return b.path(f).isNumber()?b.path(f).asInt():null;}
    private Double nullableDouble(JsonNode b,String f){return b.path(f).isNumber()?b.path(f).asDouble():null;}

    private record PipelineContext(UUID pipelineId, UUID projectId, String jobFullName, JenkinsConnection connection) {}
    public record ConnectionView(UUID id, UUID projectId, String projectName, String name, String baseUrl, String username,
                                 boolean enabled, boolean verified, String version, String lastError, OffsetDateTime lastCheckedAt,
                                 String webhookSecret) {}
}
