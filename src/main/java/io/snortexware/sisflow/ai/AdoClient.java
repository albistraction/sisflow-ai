package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.snortexware.sisflow.services.SecretCryptoService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;

/**
 * Minimal Azure DevOps REST client (api-version 7.1). Outbound hosts are allow-listed to prevent SSRF:
 * dev.azure.com, *.visualstudio.com and anything listed in ADO_ALLOWED_HOSTS (Azure DevOps Server on-prem).
 */
@Component
public class AdoClient {
    private static final String API = "api-version=7.1";
    private static final int MAX_BODY = 12_000_000;

    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();
    private final ObjectMapper mapper;
    private final SecretCryptoService crypto;
    private final Set<String> extraHosts;

    public AdoClient(ObjectMapper mapper, SecretCryptoService crypto, @Value("${ado.allowed-hosts:}") String extraHosts) {
        this.mapper = mapper;
        this.crypto = crypto;
        this.extraHosts = new HashSet<>();
        for (String h : extraHosts.split(",")) if (!h.isBlank()) this.extraHosts.add(h.trim().toLowerCase(Locale.ROOT));
    }

    public static class AdoException extends RuntimeException {
        private final int status;
        public AdoException(int status, String message) { super(message); this.status = status; }
        public int getStatus() { return status; }
    }

    public record WorkItem(long id, String type, String title, String state, String assignedTo, String description,
                           String acceptanceCriteria, String reproSteps, String tags, String areaPath,
                           String iterationPath, String url, Integer priority) {}

    /** Normalizes and validates an organization URL. Returns e.g. https://dev.azure.com/acme */
    public String normalizeOrganizationUrl(String raw) {
        String value = raw == null ? "" : raw.trim();
        while (value.endsWith("/")) value = value.substring(0, value.length() - 1);
        URI uri;
        try { uri = URI.create(value); } catch (IllegalArgumentException e) { throw new AdoException(400, "ADO_URL_INVALID"); }
        if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null
                || uri.getQuery() != null || uri.getFragment() != null) throw new AdoException(400, "ADO_URL_INVALID");
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        boolean allowed = host.equals("dev.azure.com") || host.endsWith(".visualstudio.com") || extraHosts.contains(host);
        if (!allowed) throw new AdoException(400, "ADO_HOST_NOT_ALLOWED");
        if (host.equals("dev.azure.com") && (uri.getPath() == null || uri.getPath().split("/").length != 2))
            throw new AdoException(400, "ADO_URL_INVALID");
        return value;
    }

    // ── Operations ────────────────────────────────────────────────────────────

    public String testConnection(AdoConnection c) {
        JsonNode project = send(c, "GET", c.getOrganizationUrl() + "/_apis/projects/" + enc(c.getProjectName()) + "?" + API, null, null);
        return project.path("name").asText(c.getProjectName());
    }

    public WorkItem getWorkItem(AdoConnection c, long id) {
        JsonNode node = send(c, "GET", projectUrl(c) + "/_apis/wit/workitems/" + id + "?$expand=links&" + API, null, null);
        return toWorkItem(node);
    }

    public List<WorkItem> queryWorkItems(AdoConnection c, String wiql, int top) {
        ObjectNode body = mapper.createObjectNode().put("query", wiql);
        JsonNode result = send(c, "POST", projectUrl(c) + "/_apis/wit/wiql?$top=" + Math.min(Math.max(top, 1), 200) + "&" + API,
                body.toString(), "application/json");
        List<Long> ids = new ArrayList<>();
        for (JsonNode wi : result.path("workItems")) ids.add(wi.path("id").asLong());
        if (ids.isEmpty()) return List.of();
        List<WorkItem> items = new ArrayList<>();
        for (int i = 0; i < ids.size(); i += 200) {
            List<Long> batch = ids.subList(i, Math.min(ids.size(), i + 200));
            ObjectNode req = mapper.createObjectNode();
            ArrayNode idArray = req.putArray("ids");
            batch.forEach(idArray::add);
            ArrayNode fields = req.putArray("fields");
            List.of("System.Id", "System.WorkItemType", "System.Title", "System.State", "System.AssignedTo", "System.Tags",
                    "System.AreaPath", "System.IterationPath", "Microsoft.VSTS.Common.Priority").forEach(fields::add);
            JsonNode batchResult = send(c, "POST", c.getOrganizationUrl() + "/_apis/wit/workitemsbatch?" + API, req.toString(), "application/json");
            for (JsonNode wi : batchResult.path("value")) items.add(toWorkItem(wi));
        }
        return items;
    }

    /** Full item for the board sync. */
    public record SyncItem(long id, int rev, String type, String title, String state, String assignedToName, String assignedToEmail,
                           String description, String acceptanceCriteria, String reproSteps, Integer priority, Double storyPoints,
                           String changedDate, String url, JsonNode fields, JsonNode relations, JsonNode formats) {
        /** True when ADO keeps this rich-text field as Markdown (else it is HTML). */
        public boolean isMarkdown(String field) {
            return formats != null && "markdown".equalsIgnoreCase(formats.path(field).asText(""));
        }
    }
    /** Title/type/state of a linked work item, for the relations panel. */
    public record ItemSummary(long id, String type, String title, String state, String assignedTo) {}
    /** A field of a work item type: reference name, label, data type, and allowed values for pick lists. */
    public record FieldDef(String referenceName, String name, String type, boolean readOnly, boolean required,
                           List<String> allowedValues, String helpText, boolean identity) {}
    /** A state of a work item type and its category: Proposed, InProgress, Resolved, Completed or Removed. */
    public record StateInfo(String name, String category, String color) {}

    /** Ids matched by a WIQL query (at most {@code top}). */
    public List<Long> queryIds(AdoConnection c, String wiql, int top) {
        ObjectNode body = mapper.createObjectNode().put("query", wiql);
        JsonNode result = send(c, "POST", projectUrl(c) + "/_apis/wit/wiql?$top=" + Math.min(Math.max(top, 1), 2000) + "&" + API,
                body.toString(), "application/json");
        List<Long> ids = new ArrayList<>();
        for (JsonNode wi : result.path("workItems")) ids.add(wi.path("id").asLong());
        return ids;
    }

    /** Details of the given items, with every field and their links (missing or deleted ids are skipped). */
    public List<SyncItem> syncItems(AdoConnection c, Collection<Long> ids) {
        List<Long> all = new ArrayList<>(new LinkedHashSet<>(ids));
        List<SyncItem> items = new ArrayList<>();
        // full items carry every field and link: small batches keep each response well under the size limit
        for (int i = 0; i < all.size(); i += 25) {
            ObjectNode req = mapper.createObjectNode();
            ArrayNode idArray = req.putArray("ids");
            all.subList(i, Math.min(all.size(), i + 25)).forEach(idArray::add);
            req.put("errorPolicy", "omit");
            req.put("$expand", "relations");
            JsonNode res = send(c, "POST", c.getOrganizationUrl() + "/_apis/wit/workitemsbatch?" + API, req.toString(), "application/json");
            for (JsonNode wi : res.path("value")) {
                if (wi.isNull() || !wi.has("fields")) continue;
                JsonNode f = wi.path("fields");
                JsonNode a = f.path("System.AssignedTo");
                long id = wi.path("id").asLong();
                items.add(new SyncItem(id, wi.path("rev").asInt(f.path("System.Rev").asInt()), text(f, "System.WorkItemType"),
                        text(f, "System.Title"), text(f, "System.State"),
                        a.isObject() ? a.path("displayName").asText(null) : a.asText(null),
                        a.isObject() ? a.path("uniqueName").asText(null) : null,
                        text(f, "System.Description"), text(f, "Microsoft.VSTS.Common.AcceptanceCriteria"),
                        text(f, "Microsoft.VSTS.TCM.ReproSteps"),
                        f.has("Microsoft.VSTS.Common.Priority") ? f.path("Microsoft.VSTS.Common.Priority").asInt() : null,
                        f.has("Microsoft.VSTS.Scheduling.StoryPoints") ? f.path("Microsoft.VSTS.Scheduling.StoryPoints").asDouble() : null,
                        text(f, "System.ChangedDate"), c.getOrganizationUrl() + "/" + enc(f.path("System.TeamProject").asText(c.getProjectName())) + "/_workitems/edit/" + id,
                        f, wi.path("relations"), wi.path("multilineFieldsFormat")));
            }
        }
        return items;
    }

    /** When each item last changed in ADO (cheap: one field per item), to fetch in full only what changed. */
    public Map<Long, String> changedDates(AdoConnection c, Collection<Long> ids) {
        List<Long> all = new ArrayList<>(new LinkedHashSet<>(ids));
        Map<Long, String> out = new HashMap<>();
        for (int i = 0; i < all.size(); i += 200) {
            ObjectNode req = mapper.createObjectNode();
            ArrayNode idArray = req.putArray("ids");
            all.subList(i, Math.min(all.size(), i + 200)).forEach(idArray::add);
            req.put("errorPolicy", "omit");
            req.putArray("fields").add("System.Id").add("System.ChangedDate");
            JsonNode res = send(c, "POST", c.getOrganizationUrl() + "/_apis/wit/workitemsbatch?" + API, req.toString(), "application/json");
            for (JsonNode wi : res.path("value"))
                if (!wi.isNull() && wi.has("fields")) out.put(wi.path("id").asLong(), wi.path("fields").path("System.ChangedDate").asText(""));
        }
        return out;
    }

    /** Title, type and state of linked items. */
    public Map<Long, ItemSummary> summaries(AdoConnection c, Collection<Long> ids) {
        List<Long> all = new ArrayList<>(new LinkedHashSet<>(ids));
        Map<Long, ItemSummary> out = new HashMap<>();
        for (int i = 0; i < all.size(); i += 200) {
            ObjectNode req = mapper.createObjectNode();
            ArrayNode idArray = req.putArray("ids");
            all.subList(i, Math.min(all.size(), i + 200)).forEach(idArray::add);
            req.put("errorPolicy", "omit");
            ArrayNode fields = req.putArray("fields");
            List.of("System.Id", "System.WorkItemType", "System.Title", "System.State", "System.AssignedTo").forEach(fields::add);
            JsonNode res = send(c, "POST", c.getOrganizationUrl() + "/_apis/wit/workitemsbatch?" + API, req.toString(), "application/json");
            for (JsonNode wi : res.path("value")) {
                if (wi.isNull() || !wi.has("fields")) continue;
                JsonNode f = wi.path("fields");
                JsonNode a = f.path("System.AssignedTo");
                long id = wi.path("id").asLong();
                out.put(id, new ItemSummary(id, text(f, "System.WorkItemType"), text(f, "System.Title"), text(f, "System.State"),
                        a.isObject() ? a.path("displayName").asText(null) : a.asText(null)));
            }
        }
        return out;
    }

    /** Fields of a work item type, with data types (from the field catalog) and pick list values. */
    public List<FieldDef> fieldDefs(AdoConnection c, String workItemType) {
        Map<String, JsonNode> catalog = new HashMap<>();
        for (JsonNode f : send(c, "GET", projectUrl(c) + "/_apis/wit/fields?" + API, null, null).path("value"))
            catalog.put(f.path("referenceName").asText(), f);
        JsonNode res = send(c, "GET", projectUrl(c) + "/_apis/wit/workitemtypes/" + enc(workItemType) + "/fields?$expand=allowedValues&" + API, null, null);
        List<FieldDef> out = new ArrayList<>();
        for (JsonNode f : res.path("value")) {
            String ref = f.path("referenceName").asText();
            JsonNode meta = catalog.getOrDefault(ref, mapper.createObjectNode());
            List<String> allowed = new ArrayList<>();
            for (JsonNode v : f.path("allowedValues")) allowed.add(v.asText());
            out.add(new FieldDef(ref, f.path("name").asText(meta.path("name").asText(ref)), meta.path("type").asText("string"),
                    meta.path("readOnly").asBoolean(false), f.path("alwaysRequired").asBoolean(false), allowed,
                    f.path("helpText").asText(meta.path("description").asText(null)), meta.path("isIdentity").asBoolean(false)));
        }
        return out;
    }

    // ── Discovery: what the token can reach ──────────────────────────────────

    private List<String> names(JsonNode res) {
        List<String> out = new ArrayList<>();
        for (JsonNode n : res.path("value")) out.add(n.path("name").asText());
        out.sort(String.CASE_INSENSITIVE_ORDER);
        return out;
    }

    /** Projects of the organization that the token can see. */
    public List<String> projects(AdoConnection c) {
        return names(send(c, "GET", c.getOrganizationUrl() + "/_apis/projects?$top=1000&" + API, null, null));
    }

    public List<String> teams(AdoConnection c, String project) {
        return names(send(c, "GET", c.getOrganizationUrl() + "/_apis/projects/" + enc(project) + "/teams?$top=1000&" + API, null, null));
    }

    public List<String> boards(AdoConnection c, String project, String team) {
        return names(send(c, "GET", c.getOrganizationUrl() + "/" + enc(project) + "/" + enc(team) + "/_apis/work/boards?" + API, null, null));
    }

    /**
     * Everything that defines a team board, as ADO returns it: the board (columns, lanes, the fields that hold them),
     * card fields, card style rules, the team's areas and its backlog configuration.
     */
    public ObjectNode boardDefinition(AdoConnection c, String team, String board) {
        String teamUrl = projectUrl(c) + "/" + enc(team);
        ObjectNode out = mapper.createObjectNode();
        out.put("team", team).put("boardName", board);
        out.set("board", send(c, "GET", teamUrl + "/_apis/work/boards/" + enc(board) + "?" + API, null, null));
        out.set("cardSettings", optional(c, teamUrl + "/_apis/work/boards/" + enc(board) + "/cardsettings?" + API));
        out.set("cardRules", optional(c, teamUrl + "/_apis/work/boards/" + enc(board) + "/cardrulesettings?" + API));
        out.set("teamFieldValues", optional(c, teamUrl + "/_apis/work/teamsettings/teamfieldvalues?" + API));
        out.set("teamSettings", optional(c, teamUrl + "/_apis/work/teamsettings?" + API));
        out.set("backlog", optional(c, teamUrl + "/_apis/work/backlogconfiguration?" + API));
        // display names of fields (for card fields) and each type's colour, as the project defines them
        ObjectNode fieldNames = out.putObject("fieldNames");
        for (JsonNode f : optional(c, projectUrl(c) + "/_apis/wit/fields?" + API).path("value"))
            fieldNames.put(f.path("referenceName").asText(), f.path("name").asText());
        ObjectNode types = out.putObject("types");
        for (JsonNode t : optional(c, projectUrl(c) + "/_apis/wit/workitemtypes?" + API).path("value"))
            types.putObject(t.path("name").asText()).put("color", t.path("color").asText("")).put("icon", t.path("icon").path("id").asText(""));
        return out;
    }

    private JsonNode optional(AdoConnection c, String url) {
        try { return send(c, "GET", url, null, null); } catch (AdoException e) { return mapper.createObjectNode(); }
    }

    /** The work item form of a type as the process defines it: pages, groups and the controls (fields) in each. */
    public JsonNode formLayout(AdoConnection c, String workItemType) {
        JsonNode project = send(c, "GET", c.getOrganizationUrl() + "/_apis/projects/" + enc(c.getProjectName()) + "?includeCapabilities=true&" + API, null, null);
        String processId = project.path("capabilities").path("processTemplate").path("templateTypeId").asText("");
        String witRef = send(c, "GET", projectUrl(c) + "/_apis/wit/workitemtypes/" + enc(workItemType) + "?" + API, null, null).path("referenceName").asText("");
        if (processId.isBlank() || witRef.isBlank()) throw new AdoException(404, "ADO_NOT_FOUND");
        return send(c, "GET", c.getOrganizationUrl() + "/_apis/work/processes/" + processId + "/workItemTypes/" + enc(witRef) + "/layout?" + API, null, null);
    }

    /** One field change: rich text in Markdown is sent as Markdown when ADO keeps that field as Markdown, else as HTML. */
    public record FieldChange(String referenceName, Object value, boolean markdownField) {}

    public void updateFields(AdoConnection c, long workItemId, List<FieldChange> changes) {
        ArrayNode patch = mapper.createArrayNode();
        for (FieldChange ch : changes) {
            ObjectNode op = patch.addObject().put("op", "add").put("path", "/fields/" + ch.referenceName());
            op.set("value", ch.value() == null ? mapper.getNodeFactory().textNode("") : mapper.valueToTree(ch.value()));
        }
        for (FieldChange ch : changes) if (ch.markdownField())
            patch.addObject().put("op", "add").put("path", "/multilineFieldsFormat/" + ch.referenceName()).put("value", "Markdown");
        if (patch.isEmpty()) return;
        send(c, "PATCH", projectUrl(c) + "/_apis/wit/workitems/" + workItemId + "?" + API, patch.toString(), "application/json-patch+json");
    }

    /** States of a work item type, in workflow order. */
    public List<StateInfo> states(AdoConnection c, String workItemType) {
        JsonNode res = send(c, "GET", projectUrl(c) + "/_apis/wit/workitemtypes/" + enc(workItemType) + "/states?" + API, null, null);
        List<StateInfo> out = new ArrayList<>();
        for (JsonNode s : res.path("value")) out.add(new StateInfo(s.path("name").asText(), s.path("category").asText(""), s.path("color").asText("")));
        return out;
    }

    public record Comment(String author, String createdDate, String text) {}

    /** The latest comments of a work item's discussion, oldest first. */
    public List<Comment> comments(AdoConnection c, long workItemId, int top) {
        JsonNode res = send(c, "GET", projectUrl(c) + "/_apis/wit/workItems/" + workItemId + "/comments?$top=" + Math.min(Math.max(top, 1), 100)
                + "&order=desc&api-version=7.1-preview.4", null, null);
        List<Comment> out = new ArrayList<>();
        for (JsonNode n : res.path("comments"))
            out.add(new Comment(n.path("createdBy").path("displayName").asText(null), n.path("createdDate").asText(null), n.path("text").asText("")));
        Collections.reverse(out);
        return out;
    }

    public void addComment(AdoConnection c, long workItemId, String markdown) {
        ObjectNode body = mapper.createObjectNode().put("text", markdownToHtml(markdown));
        send(c, "POST", projectUrl(c) + "/_apis/wit/workItems/" + workItemId + "/comments?api-version=7.1-preview.4",
                body.toString(), "application/json");
    }

    public void setState(AdoConnection c, long workItemId, String state) {
        ArrayNode patch = mapper.createArrayNode();
        patch.addObject().put("op", "add").put("path", "/fields/System.State").put("value", state);
        send(c, "PATCH", projectUrl(c) + "/_apis/wit/workitems/" + workItemId + "?" + API, patch.toString(), "application/json-patch+json");
    }

    public void addTag(AdoConnection c, long workItemId, String existingTags, String tag) {
        Set<String> tags = new LinkedHashSet<>();
        if (existingTags != null) for (String t : existingTags.split(";")) if (!t.isBlank()) tags.add(t.trim());
        if (!tags.add(tag)) return;
        ArrayNode patch = mapper.createArrayNode();
        patch.addObject().put("op", "add").put("path", "/fields/System.Tags").put("value", String.join("; ", tags));
        send(c, "PATCH", projectUrl(c) + "/_apis/wit/workitems/" + workItemId + "?" + API, patch.toString(), "application/json-patch+json");
    }

    /** Creates a pull request and links it to the work item. Returns the web URL of the PR. */
    public String createPullRequest(AdoConnection c, String repository, String sourceBranch, String targetBranch,
                                    String title, String description, Long workItemId, boolean draft) {
        return createPullRequest(c, c.getProjectName(), repository, sourceBranch, targetBranch, title, description, workItemId, draft);
    }

    /** Same, for a repository of another project of the connection's organization (the PAT must have access to it). */
    public String createPullRequest(AdoConnection c, String project, String repository, String sourceBranch, String targetBranch,
                                    String title, String description, Long workItemId, boolean draft) {
        ObjectNode body = mapper.createObjectNode()
                .put("sourceRefName", ref(sourceBranch))
                .put("targetRefName", ref(targetBranch))
                .put("title", title)
                .put("description", description == null ? "" : description.substring(0, Math.min(description.length(), 3900)))
                .put("isDraft", draft);
        if (workItemId != null) body.putArray("workItemRefs").addObject().put("id", String.valueOf(workItemId));
        String projectUrl = c.getOrganizationUrl() + "/" + enc(project);
        JsonNode pr = send(c, "POST", projectUrl + "/_apis/git/repositories/" + enc(repository) + "/pullrequests?" + API,
                body.toString(), "application/json");
        long prId = pr.path("pullRequestId").asLong();
        String repoName = pr.path("repository").path("name").asText(repository);
        return projectUrl + "/_git/" + enc(repoName) + "/pullrequest/" + prId;
    }

    /** Git repositories of the connection's project. */
    public List<RemoteRepo> listRepositories(AdoConnection c) {
        JsonNode result = send(c, "GET", projectUrl(c) + "/_apis/git/repositories?" + API, null, null);
        List<RemoteRepo> out = new ArrayList<>();
        String org = c.getOrganizationUrl().replaceAll("/+$", "");
        org = org.substring(org.lastIndexOf('/') + 1);
        if (c.getOrganizationUrl().contains(".visualstudio.com")) org = URI.create(c.getOrganizationUrl()).getHost().split("\\.")[0];
        for (JsonNode r : result.path("value")) {
            if (r.path("isDisabled").asBoolean(false)) continue;
            String name = r.path("name").asText();
            String branch = r.path("defaultBranch").asText("refs/heads/main").replaceFirst("^refs/heads/", "");
            RepoRef ref = new RepoRef(io.snortexware.sisflow.entities.ScmIntegration.Provider.AZURE_REPOS, "dev.azure.com",
                    org + "/" + c.getProjectName(), name);
            out.add(new RemoteRepo(ref.fullName(), name, r.path("remoteUrl").asText(ref.cloneUrl()), r.path("webUrl").asText(ref.webUrl()),
                    branch, true, null, ref.slug(), null, null));
        }
        return out;
    }

    /** Creates an empty Git repository in the connection's project. */
    public RemoteRepo createRepository(AdoConnection c, String name) {
        JsonNode project = send(c, "GET", c.getOrganizationUrl() + "/_apis/projects/" + enc(c.getProjectName()) + "?" + API, null, null);
        ObjectNode body = mapper.createObjectNode().put("name", name);
        body.putObject("project").put("id", project.path("id").asText());
        JsonNode r = send(c, "POST", projectUrl(c) + "/_apis/git/repositories?" + API, body.toString(), "application/json");
        String org = c.getOrganizationUrl().replaceAll("/+$", "");
        org = org.substring(org.lastIndexOf('/') + 1);
        RepoRef ref = new RepoRef(io.snortexware.sisflow.entities.ScmIntegration.Provider.AZURE_REPOS, "dev.azure.com",
                org + "/" + c.getProjectName(), r.path("name").asText(name));
        return new RemoteRepo(ref.fullName(), ref.name(), r.path("remoteUrl").asText(ref.cloneUrl()), r.path("webUrl").asText(ref.webUrl()),
                "main", true, null, ref.slug(), null, null);
    }

    // ── Internals ─────────────────────────────────────────────────────────────

    private String projectUrl(AdoConnection c) {
        return c.getOrganizationUrl() + "/" + enc(c.getProjectName());
    }

    private JsonNode send(AdoConnection c, String method, String url, String body, String contentType) {
        normalizeOrganizationUrl(c.getOrganizationUrl());
        String pat = crypto.decrypt(c.getPatEncrypted());
        String auth = Base64.getEncoder().encodeToString((":" + pat).getBytes(StandardCharsets.UTF_8));
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(25))
                .header("Authorization", "Basic " + auth)
                .header("Accept", "application/json");
        if (body != null) builder.header("Content-Type", contentType).method(method, HttpRequest.BodyPublishers.ofString(body));
        else builder.method(method, HttpRequest.BodyPublishers.noBody());
        try {
            HttpResponse<String> response = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
            String text = response.body() == null ? "" : response.body();
            if (text.length() > MAX_BODY) throw new AdoException(502, "ADO_RESPONSE_TOO_LARGE");
            int status = response.statusCode();
            if (status == 203 || status == 302 || status == 401) throw new AdoException(401, "ADO_UNAUTHORIZED");
            if (status == 403) throw new AdoException(403, "ADO_FORBIDDEN");
            if (status == 404) throw new AdoException(404, "ADO_NOT_FOUND");
            if (status >= 400) throw new AdoException(status, "ADO_ERROR: " + extractMessage(text));
            return text.isBlank() ? mapper.createObjectNode() : mapper.readTree(text);
        } catch (AdoException e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new AdoException(504, "ADO_TIMEOUT");
        } catch (Exception e) {
            throw new AdoException(502, "ADO_UNREACHABLE");
        }
    }

    private String extractMessage(String text) {
        try {
            String msg = mapper.readTree(text).path("message").asText("");
            return msg.substring(0, Math.min(300, msg.length()));
        } catch (Exception e) {
            return "";
        }
    }

    private WorkItem toWorkItem(JsonNode node) {
        JsonNode f = node.path("fields");
        JsonNode assigned = f.path("System.AssignedTo");
        String assignedTo = assigned.isObject() ? assigned.path("displayName").asText(null) : assigned.asText(null);
        String web = node.path("_links").path("html").path("href").asText(null);
        return new WorkItem(node.path("id").asLong(), text(f, "System.WorkItemType"), text(f, "System.Title"),
                text(f, "System.State"), assignedTo, text(f, "System.Description"),
                text(f, "Microsoft.VSTS.Common.AcceptanceCriteria"), text(f, "Microsoft.VSTS.TCM.ReproSteps"),
                text(f, "System.Tags"), text(f, "System.AreaPath"), text(f, "System.IterationPath"), web,
                f.has("Microsoft.VSTS.Common.Priority") ? f.path("Microsoft.VSTS.Common.Priority").asInt() : null);
    }

    private static String text(JsonNode fields, String name) {
        JsonNode v = fields.get(name);
        return v == null || v.isNull() ? null : v.asText();
    }

    private static String ref(String branch) {
        return branch.startsWith("refs/") ? branch : "refs/heads/" + branch;
    }

    static String enc(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
    }

    /** ADO comments render HTML. Escape everything and keep line breaks / code fences readable. */
    static String markdownToHtml(String markdown) {
        if (markdown == null) return "";
        String escaped = markdown.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
        StringBuilder out = new StringBuilder();
        boolean code = false;
        for (String line : escaped.split("\n", -1)) {
            if (line.trim().startsWith("```")) { out.append(code ? "</pre>" : "<pre>"); code = !code; continue; }
            out.append(line).append(code ? "\n" : "<br/>");
        }
        if (code) out.append("</pre>");
        return out.toString();
    }

    /** Converts ADO HTML fields to plain text for the agent prompt. */
    public static String htmlToText(String html) {
        if (html == null) return "";
        return html.replaceAll("(?i)<br\\s*/?>", "\n").replaceAll("(?i)</(p|div|li|h[1-6])>", "\n")
                .replaceAll("(?i)<li>", "- ").replaceAll("<[^>]+>", "")
                .replace("&nbsp;", " ").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"")
                .replace("&#39;", "'").replace("&amp;", "&").replaceAll("\n{3,}", "\n\n").trim();
    }
}
