package io.snortexware.sisflow.kb;

import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure Markdown helpers of the knowledge base: frontmatter, title and summary, path rules and the public view.
 * Documents follow the template spec (agent/kb/spec/template.v1.json): YAML frontmatter, "# Title", sections.
 */
public final class KbMarkdown {
    private KbMarkdown() {}

    public static final int MAX_CONTENT = 400_000;
    private static final Pattern FRONTMATTER = Pattern.compile("\\A\\uFEFF?---\\r?\\n(.*?)\\r?\\n---[ \\t]*(\\r?\\n|\\z)", Pattern.DOTALL);
    private static final Pattern H1 = Pattern.compile("(?m)^#\\s+(.+?)\\s*#*\\s*$");
    private static final Pattern SEGMENT = Pattern.compile("[A-Za-z0-9_][A-Za-z0-9._-]{0,99}");
    /** Section headings of the built-in template whose audience is technical (used when a section has no marker). */
    private static final Set<String> TECHNICAL_HEADINGS = Set.of(
            "como é construído", "por onde começar", "dados", "integrações", "efeitos colaterais", "colunas",
            "objetos no banco", "índices", "detalhes técnicos", "código");
    private static final Pattern AUDIENCE_MARKER = Pattern.compile("<!--\\s*kb:audience\\s+(business|technical|both)\\s*-->");

    // ── frontmatter ─────────────────────────────────────────────────────────────────────────────
    public record Parsed(Map<String, Object> meta, String body) {}

    public static Parsed parse(String content) {
        String text = content == null ? "" : content;
        Matcher m = FRONTMATTER.matcher(text);
        if (!m.find()) return new Parsed(Map.of(), text);
        Map<String, Object> meta = Map.of();
        try {
            LoaderOptions options = new LoaderOptions();
            options.setMaxAliasesForCollections(10);
            options.setCodePointLimit(64 * 1024);
            Object loaded = new Yaml(new SafeConstructor(options)).load(m.group(1));
            if (loaded instanceof Map<?, ?> map) {
                Map<String, Object> out = new LinkedHashMap<>();
                map.forEach((k, v) -> out.put(String.valueOf(k), v));
                meta = out;
            }
        } catch (RuntimeException ignored) {
            // invalid frontmatter: treat the document as having none rather than refusing it
        }
        return new Parsed(meta, text.substring(m.end()));
    }

    public static String metaString(Map<String, Object> meta, String key) {
        Object v = meta.get(key);
        return v == null ? null : String.valueOf(v).trim();
    }

    public static String title(Parsed p, String path) {
        String t = metaString(p.meta(), "title");
        if (t != null && !t.isBlank()) return clip(t, 300);
        Matcher m = H1.matcher(p.body());
        if (m.find()) return clip(m.group(1).trim(), 300);
        String name = path.substring(path.lastIndexOf('/') + 1).replaceFirst("\\.md$", "");
        return name.equalsIgnoreCase("README") ? path.contains("/") ? path.substring(0, path.lastIndexOf('/')) : "Visão geral" : name;
    }

    /** First prose paragraph after the title, as plain text: what lists and search results show. */
    public static String summary(Parsed p) {
        for (String block : p.body().split("\\r?\\n\\s*\\r?\\n")) {
            String b = block.strip();
            if (b.isEmpty() || b.startsWith("#") || b.startsWith("<!--") || b.startsWith("|") || b.startsWith("```")
                    || b.startsWith("- ") || b.startsWith("* ") || b.startsWith(">") || b.startsWith("<")) continue;
            String plain = b.replaceAll("\\[([^]]*)]\\([^)]*\\)", "$1").replaceAll("[*_`]", "").replaceAll("\\s+", " ").trim();
            if (plain.length() >= 3) return clip(plain, 600);
        }
        return null;
    }

    public static String visibility(Parsed p) {
        return "public".equalsIgnoreCase(metaString(p.meta(), "visibility")) ? "public" : "private";
    }

    // ── paths ───────────────────────────────────────────────────────────────────────────────────
    /** Normalizes and validates a document path: relative, plain segments, ending in .md. Returns null when invalid. */
    public static String normalizePath(String raw) {
        if (raw == null) return null;
        String p = raw.trim().replace('\\', '/');
        while (p.startsWith("./")) p = p.substring(2);
        if (p.isEmpty() || p.length() > 300 || p.startsWith("/") || !p.toLowerCase(Locale.ROOT).endsWith(".md")) return null;
        for (String seg : p.split("/", -1)) if (!SEGMENT.matcher(seg).matches() || seg.equals("..") || seg.equals(".")) return null;
        return p;
    }

    public static String sha256(String content) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(content.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(d);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    // ── public view ─────────────────────────────────────────────────────────────────────────────
    /**
     * What an unauthenticated reader may see: the body without frontmatter and HTML comments, without rows marked
     * as sensitive (🔒) and, in business-only mode, without technical sections and code references (&lt;details&gt;).
     * A section is technical when it carries &lt;!-- kb:audience technical --&gt; or has a technical heading of the template.
     */
    public static String publicBody(String content, boolean businessOnly) {
        String body = parse(content).body();
        StringBuilder out = new StringBuilder();
        String[] lines = body.split("\\r?\\n", -1);
        int skipLevel = 0; // > 0 while inside a dropped section of that heading level
        boolean inFence = false;
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i];
            if (line.strip().startsWith("```")) inFence = !inFence;
            int level = inFence ? 0 : headingLevel(line);
            if (level > 0) {
                if (skipLevel > 0 && level > skipLevel) continue;
                skipLevel = 0;
                if (businessOnly && isTechnical(line, lines, i)) { skipLevel = level; continue; }
            } else if (skipLevel > 0) continue;
            if (!inFence && line.contains("🔒") && line.strip().startsWith("|")) continue;
            out.append(line).append('\n');
        }
        String text = out.toString().replaceAll("(?s)<!--.*?-->", "");
        if (businessOnly) text = text.replaceAll("(?s)<details>.*?</details>", "");
        return text.replaceAll("\\n{3,}", "\n\n").strip() + "\n";
    }

    private static int headingLevel(String line) {
        int n = 0;
        while (n < line.length() && n < 7 && line.charAt(n) == '#') n++;
        return n >= 1 && n <= 6 && line.length() > n && line.charAt(n) == ' ' ? n : 0;
    }

    private static boolean isTechnical(String heading, String[] lines, int index) {
        for (int j = index + 1; j < Math.min(lines.length, index + 3); j++) {
            Matcher m = AUDIENCE_MARKER.matcher(lines[j]);
            if (m.find()) return m.group(1).equals("technical");
            if (!lines[j].isBlank()) break;
        }
        Matcher inline = AUDIENCE_MARKER.matcher(heading);
        if (inline.find()) return inline.group(1).equals("technical");
        String text = heading.replaceFirst("^#+\\s*", "").replaceAll("<!--.*?-->", "").trim().toLowerCase(Locale.ROOT);
        return TECHNICAL_HEADINGS.contains(text);
    }

    static String clip(String s, int max) { return s.length() > max ? s.substring(0, max - 1) + "…" : s; }
}
