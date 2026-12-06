package io.snortexware.sisflow.services;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.snortexware.sisflow.entities.JenkinsConnection;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;

/** Small, bounded Jenkins Remote API client with SSRF controls and no redirect following. */
@Service
public class JenkinsRemoteClient {
    private static final int MAX_JSON_BYTES = 2 * 1024 * 1024;
    private static final int MAX_LOG_BYTES = 512 * 1024;
    private final ObjectMapper json;
    private final HttpClient http;
    private final boolean allowHttp;
    private final boolean allowPrivateNetworks;
    private final Set<String> allowedHosts;

    public JenkinsRemoteClient(ObjectMapper json,
            @Value("${jenkins.allow-http:false}") boolean allowHttp,
            @Value("${jenkins.allow-private-networks:true}") boolean allowPrivateNetworks,
            @Value("${jenkins.allowed-hosts:}") String allowedHosts) {
        this.json = json;
        this.allowHttp = allowHttp;
        this.allowPrivateNetworks = allowPrivateNetworks;
        this.allowedHosts = Arrays.stream(allowedHosts.split(",")).map(String::trim)
                .filter(v -> !v.isBlank()).map(String::toLowerCase).collect(java.util.stream.Collectors.toUnmodifiableSet());
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8))
                .followRedirects(HttpClient.Redirect.NEVER).build();
    }

    public String normalizeAndValidateBaseUrl(String value) {
        try {
            URI uri = URI.create(value.trim());
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            if (!("https".equals(scheme) || allowHttp && "http".equals(scheme)) || uri.getHost() == null
                    || uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid Jenkins URL");
            }
            validateHost(uri.getHost());
            String normalized = uri.toString();
            return normalized.endsWith("/") ? normalized.substring(0, normalized.length() - 1) : normalized;
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid Jenkins URL");
        }
    }

    public TestResult test(JenkinsConnection connection, String apiToken) {
        HttpResponse<byte[]> response = send(connection, apiToken, "GET", "/api/json?tree=nodeName,mode,numExecutors,quietingDown", null, null);
        JsonNode body = parseJson(response);
        return new TestResult(response.headers().firstValue("X-Jenkins").orElse("unknown"),
                body.path("nodeName").asText("Jenkins"), body.path("numExecutors").asInt(0), body.path("quietingDown").asBoolean(false));
    }

    public List<Job> discoverJobs(JenkinsConnection connection, String apiToken) {
        HttpResponse<byte[]> response = send(connection, apiToken, "GET", "/api/json?depth=4", null, null);
        JsonNode root = parseJson(response);
        List<Job> jobs = new ArrayList<>();
        flattenJobs(root.path("jobs"), "", jobs);
        return jobs.stream().limit(500).toList();
    }

    public TriggerResult trigger(JenkinsConnection connection, String apiToken, String fullName, Map<String, String> parameters) {
        String endpoint = jobPath(fullName) + (parameters == null || parameters.isEmpty() ? "/build" : "/buildWithParameters");
        String form = parameters == null ? "" : parameters.entrySet().stream()
                .map(e -> form(e.getKey()) + "=" + form(e.getValue())).collect(java.util.stream.Collectors.joining("&"));
        HttpResponse<byte[]> response = send(connection, apiToken, "POST", endpoint,
                "application/x-www-form-urlencoded", form.getBytes(StandardCharsets.UTF_8));
        String location = response.headers().firstValue("Location").orElse(null);
        return new TriggerResult(location, queueId(location));
    }

    public Optional<QueueItem> queueItem(JenkinsConnection connection, String apiToken, long queueId) {
        try {
            JsonNode body = parseJson(send(connection, apiToken, "GET", "/queue/item/" + queueId + "/api/json", null, null));
            JsonNode executable = body.path("executable");
            return Optional.of(new QueueItem(body.path("cancelled").asBoolean(false),
                    executable.path("number").isNumber() ? executable.path("number").asLong() : null,
                    executable.path("url").asText(null), body.path("why").asText(null)));
        } catch (ResponseStatusException exception) {
            if (exception.getStatusCode().value() == 404) return Optional.empty();
            throw exception;
        }
    }

    public List<Build> builds(JenkinsConnection connection, String apiToken, String fullName) {
        String tree = "?tree=builds[number,url,result,building,timestamp,duration,actions[causes[userName,shortDescription]],changeSet[items[commitId,msg,author[fullName]]]]]{0,30}";
        JsonNode root = parseJson(send(connection, apiToken, "GET", jobPath(fullName) + "/api/json" + tree, null, null));
        List<Build> builds = new ArrayList<>();
        for (JsonNode node : root.path("builds")) {
            JsonNode cause = firstNested(node.path("actions"), "causes");
            JsonNode change = node.path("changeSet").path("items").path(0);
            builds.add(new Build(node.path("number").asLong(), node.path("url").asText(null),
                    node.path("result").asText(null), node.path("building").asBoolean(false),
                    node.path("timestamp").asLong(0), node.path("duration").asLong(0),
                    cause.path("userName").asText(cause.path("shortDescription").asText(null)),
                    change.path("commitId").asText(null), change.path("msg").asText(null)));
        }
        return builds;
    }

    public String consoleText(JenkinsConnection connection, String apiToken, String fullName, long buildNumber) {
        HttpResponse<byte[]> response = send(connection, apiToken, "GET", jobPath(fullName) + "/" + buildNumber + "/consoleText", null, null);
        byte[] body = response.body();
        int length = Math.min(body.length, MAX_LOG_BYTES);
        String value = new String(body, 0, length, StandardCharsets.UTF_8);
        return body.length > MAX_LOG_BYTES ? value + "\n\n[output truncated by SisFlow]" : value;
    }

    private HttpResponse<byte[]> send(JenkinsConnection connection, String apiToken, String method, String path,
                                      String contentType, byte[] body) {
        try {
            String base = normalizeAndValidateBaseUrl(connection.getBaseUrl());
            URI uri = URI.create(base + path);
            validateHost(uri.getHost());
            String basic = Base64.getEncoder().encodeToString((connection.getUsername() + ":" + apiToken).getBytes(StandardCharsets.UTF_8));
            HttpRequest.Builder request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(20))
                    .header("Authorization", "Basic " + basic).header("Accept", "application/json")
                    .header("User-Agent", "SisFlow-Jenkins/1.0");
            if (contentType != null) request.header("Content-Type", contentType);
            request.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofByteArray(body));
            HttpResponse<byte[]> response = http.send(request.build(), HttpResponse.BodyHandlers.ofByteArray());
            if (response.body().length > MAX_JSON_BYTES) throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Jenkins response is too large");
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                HttpStatus status = response.statusCode() == 404 ? HttpStatus.NOT_FOUND : HttpStatus.BAD_GATEWAY;
                throw new ResponseStatusException(status, "Jenkins returned HTTP " + response.statusCode());
            }
            return response;
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Could not reach Jenkins");
        }
    }

    private JsonNode parseJson(HttpResponse<byte[]> response) {
        try { return json.readTree(response.body()); }
        catch (Exception exception) { throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Invalid response from Jenkins"); }
    }

    private void flattenJobs(JsonNode nodes, String prefix, List<Job> target) {
        if (!nodes.isArray() || target.size() >= 500) return;
        for (JsonNode node : nodes) {
            String name = node.path("name").asText();
            if (name.isBlank()) continue;
            String fullName = prefix.isBlank() ? name : prefix + "/" + name;
            JsonNode children = node.path("jobs");
            if (children.isArray() && !children.isEmpty()) flattenJobs(children, fullName, target);
            else target.add(new Job(fullName, name, node.path("url").asText(null), node.path("color").asText("notbuilt")));
        }
    }

    private JsonNode firstNested(JsonNode array, String field) {
        if (array.isArray()) for (JsonNode item : array) if (item.path(field).isArray() && !item.path(field).isEmpty()) return item.path(field).path(0);
        return com.fasterxml.jackson.databind.node.MissingNode.getInstance();
    }

    private String jobPath(String fullName) {
        if (fullName == null || fullName.isBlank() || fullName.length() > 500) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid Jenkins job");
        return Arrays.stream(fullName.split("/", -1)).peek(segment -> {
            if (segment.isBlank() || segment.equals(".") || segment.equals("..")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid Jenkins job");
        }).map(this::path).collect(java.util.stream.Collectors.joining("/job/", "/job/", ""));
    }

    private void validateHost(String host) {
        try {
            String normalized = host.toLowerCase(Locale.ROOT);
            if (!allowedHosts.isEmpty() && !allowedHosts.contains(normalized)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Jenkins host is not allow-listed");
            for (InetAddress address : InetAddress.getAllByName(host)) {
                if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress() || address.isMulticastAddress())
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Jenkins host resolves to a blocked address");
                if (!allowPrivateNetworks && address.isSiteLocalAddress())
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Private Jenkins networks are disabled");
            }
        } catch (UnknownHostException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Jenkins host could not be resolved");
        }
    }

    private String path(String value) { return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20"); }
    private String form(String value) { return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8); }
    private Long queueId(String location) {
        if (location == null) return null;
        try { String path = URI.create(location).getPath(); String[] parts = path.split("/"); return Long.parseLong(parts[parts.length - 1]); }
        catch (Exception ignored) { return null; }
    }

    public record TestResult(String version, String nodeName, int executors, boolean quietingDown) {}
    public record Job(String fullName, String name, String url, String color) {}
    public record TriggerResult(String queueUrl, Long queueId) {}
    public record QueueItem(boolean cancelled, Long buildNumber, String buildUrl, String waitingReason) {}
    public record Build(long number, String url, String result, boolean building, long timestamp, long duration,
                        String actor, String commitSha, String commitMessage) {}
}
