package io.snortexware.sisflow.kb;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.*;
import java.util.stream.Collectors;

/**
 * Turns one database of a canonical schema (sisflow.kb.schema/1) into knowledge-base documents: a page per table,
 * view and routine, a page per module with its ER diagram and an index of the database. Deterministic and without
 * AI: the structure comes from the schema. Generated parts sit between kb:gen markers; whatever a person or an agent
 * writes outside them (the meaning of the table, "who uses it") survives the next upload.
 */
public final class KbSchemaDocs {
    private KbSchemaDocs() {}

    public static final String GEN_BEGIN = "<!-- kb:gen:begin -->";
    public static final String GEN_END = "<!-- kb:gen:end -->";
    public static final String SPEC_VERSION = "sisflow.kb.schema/1";

    public record Doc(String path, String content) {}

    // ── validation ──────────────────────────────────────────────────────────────────────────────
    /** Structural checks the server relies on; the full spec is checked by the agent (sisflow-agent kb validate). */
    public static List<String> validate(JsonNode root) {
        List<String> errors = new ArrayList<>();
        if (root == null || !root.isObject()) return List.of("$: esperado um objeto");
        if (!SPEC_VERSION.equals(root.path("specVersion").asText())) errors.add("$.specVersion: deve ser " + SPEC_VERSION);
        if (!root.path("source").path("adapter").isTextual() || root.path("source").path("adapter").asText().isBlank()) errors.add("$.source.adapter: obrigatório");
        JsonNode dbs = root.path("databases");
        if (!dbs.isArray() || dbs.isEmpty()) { errors.add("$.databases: precisa de ao menos 1 banco"); return errors; }
        Set<String> dbNames = new HashSet<>();
        for (int d = 0; d < dbs.size(); d++) {
            JsonNode db = dbs.get(d);
            String at = "$.databases[" + d + "]";
            String name = db.path("name").asText("");
            if (!name.matches("[A-Za-z0-9_.-]{1,120}")) errors.add(at + ".name: obrigatório (letras, números, _ . -)");
            if (!dbNames.add(name)) errors.add(at + ".name: repetido");
            JsonNode tables = db.path("tables");
            if (!tables.isArray()) { errors.add(at + ".tables: obrigatório"); continue; }
            if (tables.size() > 20_000) errors.add(at + ".tables: mais de 20000 tabelas");
            Set<String> names = new HashSet<>();
            for (int t = 0; t < tables.size(); t++) {
                JsonNode table = tables.get(t);
                String tAt = at + ".tables[" + t + "]";
                String tName = table.path("name").asText("");
                if (!tName.matches("[A-Za-z0-9_$#.\\- ]{1,128}")) errors.add(tAt + ".name: inválido");
                if (!names.add(qualified(table))) errors.add(tAt + ".name: repetido (" + tName + ")");
                JsonNode cols = table.path("columns");
                if (!cols.isArray() || cols.isEmpty()) errors.add(tAt + ".columns: precisa de ao menos 1 coluna");
                else for (int c = 0; c < cols.size(); c++) {
                    JsonNode col = cols.get(c);
                    if (col.path("name").asText("").isBlank()) errors.add(tAt + ".columns[" + c + "].name: obrigatório");
                    if (col.path("type").asText("").isBlank()) errors.add(tAt + ".columns[" + c + "].type: obrigatório");
                    if (!col.path("nullable").isBoolean()) errors.add(tAt + ".columns[" + c + "].nullable: obrigatório (true/false)");
                }
                if (errors.size() > 50) return errors;
            }
        }
        return errors;
    }

    static String qualified(JsonNode table) {
        String schema = table.path("schema").asText("");
        return schema.isBlank() ? table.path("name").asText() : schema + "." + table.path("name").asText();
    }

    // ── diff ────────────────────────────────────────────────────────────────────────────────────
    public record Changes(List<String> added, List<String> removed, List<String> changed) {
        public boolean isEmpty() { return added.isEmpty() && removed.isEmpty() && changed.isEmpty(); }
        public String describe() {
            if (isEmpty()) return "sem mudanças de estrutura";
            List<String> parts = new ArrayList<>();
            if (!added.isEmpty()) parts.add(added.size() + " tabela(s) nova(s)");
            if (!removed.isEmpty()) parts.add(removed.size() + " removida(s)");
            if (!changed.isEmpty()) parts.add(changed.size() + " alterada(s)");
            return String.join(", ", parts);
        }
    }

    public static Changes diff(JsonNode previousDb, JsonNode currentDb) {
        Map<String, String> before = signatures(previousDb);
        Map<String, String> after = signatures(currentDb);
        List<String> added = after.keySet().stream().filter(k -> !before.containsKey(k)).sorted().toList();
        List<String> removed = before.keySet().stream().filter(k -> !after.containsKey(k)).sorted().toList();
        List<String> changed = after.keySet().stream().filter(k -> before.containsKey(k) && !before.get(k).equals(after.get(k))).sorted().toList();
        return new Changes(added, removed, changed);
    }

    private static Map<String, String> signatures(JsonNode db) {
        Map<String, String> out = new TreeMap<>();
        if (db == null) return out;
        for (JsonNode t : db.path("tables")) {
            StringBuilder sig = new StringBuilder();
            for (JsonNode c : t.path("columns")) sig.append(c.path("name").asText()).append(':').append(c.path("type").asText())
                    .append(':').append(c.path("nullable").asBoolean()).append(':').append(c.path("default").asText("")).append(';');
            sig.append("pk=").append(t.path("primaryKey")).append(";fk=").append(t.path("foreignKeys").size());
            out.put(qualified(t), sig.toString());
        }
        return out;
    }

    // ── documents ───────────────────────────────────────────────────────────────────────────────
    private record Table(JsonNode node, String name, String module, String dir) {}

    public static List<Doc> render(JsonNode db) {
        String dbName = db.path("name").asText();
        String base = "database/" + dir(dbName);
        Map<String, String> moduleNames = new LinkedHashMap<>();
        for (JsonNode m : db.path("modules")) moduleNames.put(m.path("id").asText(), m.path("name").asText(m.path("id").asText()));
        Map<String, Table> tables = new LinkedHashMap<>();
        for (JsonNode t : db.path("tables")) {
            String module = t.path("module").asText("");
            String dir = base + "/" + dir(module.isBlank() ? "geral" : module);
            tables.put(t.path("name").asText(), new Table(t, t.path("name").asText(), module, dir));
        }
        Map<String, JsonNode> domains = new HashMap<>();
        for (JsonNode d : db.path("domains")) domains.put(d.path("id").asText(), d);
        Map<String, List<String[]>> incoming = new HashMap<>(); // table -> [fromTable, columns, fkName]
        for (Table t : tables.values()) for (JsonNode fk : t.node().path("foreignKeys")) {
            incoming.computeIfAbsent(fk.path("references").path("table").asText(), k -> new ArrayList<>())
                    .add(new String[]{t.name(), join(fk.path("columns")), fk.path("name").asText("")});
        }

        List<Doc> docs = new ArrayList<>();
        for (Table t : tables.values()) docs.add(tableDoc(dbName, t, tables, domains, incoming, moduleNames, db));
        Map<String, List<Table>> byModule = tables.values().stream().collect(Collectors.groupingBy(Table::dir, TreeMap::new, Collectors.toList()));
        for (var e : byModule.entrySet()) docs.add(moduleDoc(dbName, e.getKey(), e.getValue(), tables, moduleNames));
        for (JsonNode v : db.path("views")) docs.add(objectDoc(dbName, base, v, "view", moduleNames));
        for (JsonNode r : db.path("routines")) docs.add(objectDoc(dbName, base, r, r.path("kind").asText("procedure"), moduleNames));
        docs.add(databaseDoc(dbName, base, db, byModule, moduleNames));
        return docs;
    }

    private static Doc tableDoc(String dbName, Table t, Map<String, Table> tables, Map<String, JsonNode> domains,
                                Map<String, List<String[]>> incoming, Map<String, String> moduleNames, JsonNode db) {
        JsonNode n = t.node();
        String label = n.path("label").asText("");
        StringBuilder head = new StringBuilder();
        head.append("---\ntype: table\nid: ").append(yaml(t.name())).append("\ndatabase: ").append(yaml(dbName));
        if (!t.module().isBlank()) head.append("\nmodule: ").append(yaml(t.module()));
        head.append("\n---\n# ").append(t.name()).append(label.isBlank() ? "" : " — " + label).append("\n\n## Em uma frase\n\n")
                .append(n.path("description").asText("").isBlank()
                        ? "_O que uma linha desta tabela representa, quando nasce e quando deixa de valer. (Escreva aqui: o texto fora do bloco gerado é preservado.)_"
                        : n.path("description").asText().strip())
                .append("\n\n");

        StringBuilder gen = new StringBuilder();
        List<String> pk = texts(n.path("primaryKey"));
        String moduleLink = t.module().isBlank() ? "" : " · **Módulo:** [" + moduleNames.getOrDefault(t.module(), t.module()) + "](README.md)";
        gen.append("**Chave:** ").append(pk.isEmpty() ? "_sem chave primária_" : pk.stream().map(c -> "`" + c + "`").collect(Collectors.joining(", ")))
                .append(moduleLink).append(" · **Banco:** [").append(dbName).append("](").append(rel(t.dir(), "database/" + dir(dbName))).append("README.md)\n\n");

        Map<String, String> fkOf = new HashMap<>();
        for (JsonNode fk : n.path("foreignKeys")) {
            List<String> cols = texts(fk.path("columns"));
            if (cols.size() == 1) fkOf.put(cols.get(0), fk.path("references").path("table").asText());
        }

        // Links first: they are what people open a table document to understand.
        List<Link> links = links(t, tables, incoming);
        gen.append("## Ligações\n\n");
        if (links.isEmpty()) gen.append("_Esta tabela não aponta para nenhuma outra e nenhuma aponta para ela._\n\n");
        else {
            gen.append("```mermaid\nflowchart LR\n");
            Set<String> nodes = new LinkedHashSet<>();
            nodes.add(t.name());
            for (Link l : links) nodes.add(l.other());
            for (String node : nodes) gen.append("  ").append(node(node, tables)).append('\n');
            for (Link l : links) {
                String from = l.outgoing() ? t.name() : l.other(), to = l.outgoing() ? l.other() : t.name();
                gen.append("  ").append(ent(from)).append(" -->|\"").append(mmd(l.columns())).append("\"| ").append(ent(to)).append('\n');
            }
            gen.append("  classDef focus stroke-width:3px\n  class ").append(ent(t.name())).append(" focus\n```\n\n");
            gen.append("| Ligação | Tabela | Pelo campo | Em palavras |\n|---|---|---|---|\n");
            for (Link l : links) gen.append("| ").append(l.kind()).append(" | ").append(link(t, tables, l.other())).append(" | `")
                    .append(cell(l.columns())).append("` | ").append(cell(l.sentence(name(t.name(), tables), name(l.other(), tables)))).append(" |\n");
            gen.append('\n');
        }

        JsonNode cols = n.path("columns");
        boolean anyMeaning = false;
        for (JsonNode c : cols) if (!meaning(c).isBlank()) { anyMeaning = true; break; }
        gen.append("## Colunas\n<!-- kb:audience technical -->\n\n| Coluna | Tipo | Obrigatória |").append(anyMeaning ? " Significado |" : "")
                .append(" Detalhes |\n|---|---|---|").append(anyMeaning ? "---|" : "").append("---|\n");
        for (JsonNode c : cols) {
            String name = c.path("name").asText();
            List<String> rules = new ArrayList<>();
            if (pk.contains(name)) rules.add("🔑 chave primária");
            if (fkOf.containsKey(name)) rules.add("liga com " + link(t, tables, fkOf.get(name)));
            if (c.hasNonNull("default")) rules.add("padrão `" + cell(c.path("default").asText()) + "`");
            JsonNode dom = domains.get(c.path("domain").asText(""));
            if (dom != null) rules.add(domainText(dom));
            String meaning = meaning(c);
            gen.append("| `").append(cell(name)).append("` | ").append(cell(c.path("type").asText())).append(" | ")
                    .append(c.path("nullable").asBoolean(true) ? "não" : "sim").append(" |");
            if (anyMeaning) gen.append(' ').append(c.path("sensitive").asBoolean(false) ? "🔒 " : "").append(cell(meaning)).append(" |");
            else if (c.path("sensitive").asBoolean(false)) rules.add(0, "🔒 sensível");
            gen.append(' ').append(cell(String.join(" · ", rules))).append(" |\n");
        }
        gen.append('\n');

        if (n.path("indexes").size() > 0) {
            gen.append("## Índices\n<!-- kb:audience technical -->\n\n");
            for (JsonNode ix : n.path("indexes"))
                gen.append("- `").append(ix.path("name").asText()).append("` (").append(join(ix.path("columns"))).append(")")
                        .append(ix.path("unique").asBoolean() ? " · único" : "").append('\n');
            gen.append('\n');
        }
        List<String> objects = new ArrayList<>();
        for (JsonNode r : db.path("routines"))
            if (t.name().equalsIgnoreCase(r.path("table").asText(""))) objects.add("- " + r.path("kind").asText() + " [" + r.path("name").asText() + "]("
                    + rel(t.dir(), objectDir(dbName, r)) + segment(r.path("name").asText()) + ".md)");
        if (!objects.isEmpty()) gen.append("## Objetos no banco\n<!-- kb:audience technical -->\n\n").append(String.join("\n", objects)).append("\n\n");
        if (n.has("origin")) gen.append("_Origem:_ `").append(origin(n.path("origin"))).append("`\n");

        String tail = "\n## Quem usa\n\n_Fluxos que leem ou gravam esta tabela, e em que passo. (Preenchido pelos documentos de fluxo.)_\n";
        return new Doc(t.dir() + "/" + segment(t.name()) + ".md", head + GEN_BEGIN + "\n" + gen + GEN_END + "\n" + tail);
    }

    private static Doc moduleDoc(String dbName, String dir, List<Table> list, Map<String, Table> all, Map<String, String> moduleNames) {
        String module = list.get(0).module();
        String title = module.isBlank() ? "Tabelas sem módulo" : moduleNames.getOrDefault(module, module);
        StringBuilder head = new StringBuilder("---\ntype: db-module\nid: ").append(yaml(dbName + "/" + (module.isBlank() ? "geral" : module)))
                .append("\ndatabase: ").append(yaml(dbName)).append("\n---\n# ").append(title).append(" — dados\n\n")
                .append("_Para que serve este grupo de tabelas, em uma ou duas frases._\n\n");
        Set<String> inModule = list.stream().map(Table::name).collect(Collectors.toCollection(LinkedHashSet::new));
        Set<String> drawn = new LinkedHashSet<>(inModule);
        List<String> edges = new ArrayList<>();
        List<String> words = new ArrayList<>();
        for (Table t : all.values()) for (JsonNode fk : t.node().path("foreignKeys")) {
            String target = fk.path("references").path("table").asText();
            if (!inModule.contains(t.name()) && !inModule.contains(target)) continue;
            drawn.add(t.name());
            drawn.add(target);
            String columns = join(fk.path("columns"));
            edges.add("  " + ent(t.name()) + " -->|\"" + mmd(columns) + "\"| " + ent(target));
            Table anchor = list.get(0);
            boolean optional = optional(t, fk);
            words.add("| " + link(anchor, all, t.name()) + " | " + (optional ? "pode\u00a0pertencer\u00a0a" : "pertence\u00a0a") + " | " + link(anchor, all, target)
                    + " | `" + cell(columns) + "` | " + cell(new Link(true, target, columns, optional).sentence(name(t.name(), all), name(target, all))) + " |");
        }
        StringBuilder gen = new StringBuilder("## Diagrama\n\nCada seta vai de quem aponta para quem é apontado (\"pertence a\"), com o campo que faz a ligação. Tabelas tracejadas são de outros módulos.\n\n```mermaid\nflowchart LR\n");
        for (String name : drawn) gen.append("  ").append(node(name, all)).append('\n');
        gen.append(String.join("\n", new LinkedHashSet<>(edges))).append(edges.isEmpty() ? "" : "\n");
        List<String> outside = drawn.stream().filter(x -> !inModule.contains(x)).map(KbSchemaDocs::ent).toList();
        if (!outside.isEmpty()) gen.append("  classDef other stroke-dasharray:4 3,opacity:0.75\n  class ").append(String.join(",", outside)).append(" other\n");
        gen.append("```\n\n## Tabelas\n\n| Tabela | O que é |\n|---|---|\n");
        for (Table t : list) gen.append("| [").append(t.name()).append("](").append(segment(t.name())).append(".md) | ")
                .append(cell(t.node().path("label").asText(t.node().path("description").asText("")))).append(" |\n");
        if (!words.isEmpty()) gen.append("\n## Ligações\n\n| Tabela | Ligação | Com | Pelo campo | Em palavras |\n|---|---|---|---|---|\n")
                .append(String.join("\n", new LinkedHashSet<>(words))).append('\n');
        return new Doc(dir + "/README.md", head + GEN_BEGIN + "\n" + gen + GEN_END + "\n");
    }

    private static Doc objectDoc(String dbName, String base, JsonNode o, String kind, Map<String, String> moduleNames) {
        String name = o.path("name").asText();
        String dir = objectDir(dbName, o);
        StringBuilder head = new StringBuilder("---\ntype: db-object\nid: ").append(yaml(name)).append("\ndatabase: ").append(yaml(dbName))
                .append("\nkind: ").append(kind).append("\n---\n# ").append(name)
                .append(o.path("label").asText("").isBlank() ? "" : " — " + o.path("label").asText()).append("\n\n## Em uma frase\n\n")
                .append(o.path("description").asText("").isBlank() ? "_O que este objeto faz para o negócio._" : o.path("description").asText().strip()).append("\n\n");
        StringBuilder gen = new StringBuilder("**Tipo:** ").append(kind);
        if (!o.path("table").asText("").isBlank()) gen.append(" · **Tabela:** `").append(o.path("table").asText()).append('`');
        if (o.path("events").size() > 0) gen.append(" · **Quando:** ").append(join(o.path("events")));
        gen.append("\n\n");
        if (!o.path("definition").asText("").isBlank())
            gen.append("## Definição\n<!-- kb:audience technical -->\n\n```sql\n")
                    .append(o.path("definition").asText().strip()).append("\n```\n");
        return new Doc(dir + segment(name) + ".md", head + GEN_BEGIN + "\n" + gen + GEN_END + "\n");
    }

    private static Doc databaseDoc(String dbName, String base, JsonNode db, Map<String, List<Table>> byModule, Map<String, String> moduleNames) {
        StringBuilder head = new StringBuilder("---\ntype: database\nid: ").append(yaml(dbName)).append("\n---\n# Banco ").append(dbName).append("\n\n")
                .append(db.path("description").asText("").isBlank() ? "_O que este banco guarda e quais sistemas usam._" : db.path("description").asText().strip())
                .append("\n\n");
        StringBuilder gen = new StringBuilder();
        if (!db.path("engine").asText("").isBlank()) gen.append("**SGBD:** ").append(db.path("engine").asText()).append(" · ");
        gen.append("**Tabelas:** ").append(db.path("tables").size()).append("\n\n## Módulos\n\n| Módulo | Tabelas |\n|---|---|\n");
        for (var e : byModule.entrySet()) {
            String module = e.getValue().get(0).module();
            gen.append("| [").append(module.isBlank() ? "Sem módulo" : moduleNames.getOrDefault(module, module)).append("](")
                    .append(e.getKey().substring(base.length() + 1)).append("/README.md) | ").append(e.getValue().size()).append(" |\n");
        }
        if (db.path("domains").size() > 0) {
            gen.append("\n## Domínios de valores\n\n| Domínio | Valores |\n|---|---|\n");
            for (JsonNode d : db.path("domains")) {
                String id = d.path("id").asText(), label = d.path("label").asText("");
                gen.append("| ").append(label.isBlank() || label.equals(id) ? "`" + cell(id) + "`" : cell(label) + " (`" + cell(id) + "`)")
                        .append(" | ").append(cell(domainText(d))).append(" |\n");
            }
        }
        List<String> objects = new ArrayList<>();
        for (JsonNode v : db.path("views")) objects.add("- view [" + v.path("name").asText() + "](" + objectDir(dbName, v).substring(base.length() + 1) + segment(v.path("name").asText()) + ".md)");
        for (JsonNode r : db.path("routines")) objects.add("- " + r.path("kind").asText() + " [" + r.path("name").asText() + "](" + objectDir(dbName, r).substring(base.length() + 1) + segment(r.path("name").asText()) + ".md)");
        if (!objects.isEmpty()) gen.append("\n## Views e rotinas\n<!-- kb:audience technical -->\n\n").append(String.join("\n", objects)).append('\n');
        return new Doc(base + "/README.md", head + GEN_BEGIN + "\n" + gen + GEN_END + "\n");
    }

    // ── merge with an existing document ────────────────────────────────────────────────────────
    /** Replaces only the generated block of an existing document; null when the document has no markers (left alone). */
    public static String merge(String existing, String generated) {
        int b = existing.indexOf(GEN_BEGIN), e = existing.indexOf(GEN_END);
        int gb = generated.indexOf(GEN_BEGIN), ge = generated.indexOf(GEN_END);
        if (b < 0 || e < b || gb < 0 || ge < gb) return null;
        return existing.substring(0, b) + generated.substring(gb, ge) + existing.substring(e);
    }

    // ── helpers ─────────────────────────────────────────────────────────────────────────────────
    private static String objectDir(String dbName, JsonNode o) {
        String module = o.path("module").asText("");
        return "database/" + dir(dbName) + "/" + dir(module.isBlank() ? "geral" : module) + "/";
    }

    private static String link(Table from, Map<String, Table> tables, String target) {
        Table t = tables.get(target);
        if (t == null) return "`" + target + "`";
        return "[" + target + "](" + rel(from.dir(), t.dir()) + segment(target) + ".md)";
    }

    /** Relative prefix from directory a to directory b (both relative to the KB root), ending with "/" or empty. */
    static String rel(String a, String b) {
        String[] from = a.split("/"), to = b.split("/");
        int i = 0;
        while (i < from.length && i < to.length && from[i].equals(to[i])) i++;
        StringBuilder sb = new StringBuilder();
        for (int k = i; k < from.length; k++) sb.append("../");
        for (int k = i; k < to.length; k++) sb.append(to[k]).append('/');
        return sb.toString();
    }

    /** File name segment: the object's own name, made path-safe. */
    static String segment(String raw) {
        String s = raw.replaceAll("[^A-Za-z0-9._-]", "_").replaceAll("^[._-]+", "");
        if (s.length() > 100) s = s.substring(0, 100);
        return s.isEmpty() ? "x" : s;
    }

    /** Folder segment (database, module): path-safe and lower case. */
    static String dir(String raw) { return segment(raw).toLowerCase(Locale.ROOT); }

    private static String domainText(JsonNode d) {
        List<String> parts = new ArrayList<>();
        for (JsonNode v : d.path("values")) parts.add("`" + v.path("code").asText() + "` " + v.path("label").asText(""));
        return String.join(" · ", parts).trim();
    }

    private static String origin(JsonNode o) {
        return o.path("file").asText() + (o.has("line") ? ":" + o.path("line").asInt() : "");
    }

    /** One link of a table: outgoing (this table points to other) or incoming (other points here). */
    private record Link(boolean outgoing, String other, String columns, boolean optional) {
        String kind() { return outgoing ? (optional ? "pode\u00a0pertencer\u00a0a" : "pertence\u00a0a") : "tem\u00a0vários"; }
        String sentence(String self, String otherName) {
            if (self.equals(otherName)) return outgoing ? "Pode apontar para outra linha desta mesma tabela." : "Outras linhas desta mesma tabela podem apontar para esta.";
            return outgoing
                    ? "Cada registro de " + self + (optional ? " pode apontar para um registro de " : " aponta para um registro de ") + otherName
                      + ". Um registro de " + otherName + " pode ter vários de " + self + "."
                    : "Um registro de " + self + " pode ter vários registros de " + otherName + " ligados a ele.";
        }
    }

    private static List<Link> links(Table t, Map<String, Table> tables, Map<String, List<String[]>> incoming) {
        List<Link> out = new ArrayList<>();
        for (JsonNode fk : t.node().path("foreignKeys"))
            out.add(new Link(true, fk.path("references").path("table").asText(), join(fk.path("columns")), optional(t, fk)));
        for (String[] in : incoming.getOrDefault(t.name(), List.of()))
            if (!in[0].equals(t.name())) out.add(new Link(false, in[0], in[1], false));
        return out;
    }

    /** A foreign key whose columns all accept null: the link is optional. */
    private static boolean optional(Table t, JsonNode fk) {
        Set<String> cols = new HashSet<>(texts(fk.path("columns")));
        for (JsonNode c : t.node().path("columns"))
            if (cols.contains(c.path("name").asText()) && !c.path("nullable").asBoolean(true)) return false;
        return !cols.isEmpty();
    }

    /** Business name of a table for sentences: its label, else its physical name. */
    private static String name(String table, Map<String, Table> tables) {
        Table t = tables.get(table);
        String label = t == null ? "" : t.node().path("label").asText("");
        return label.isBlank() ? table : label;
    }

    private static String meaning(JsonNode c) {
        String meaning = c.path("label").asText("");
        String desc = c.path("description").asText("");
        if (!desc.isBlank()) meaning = meaning.isBlank() ? desc : meaning + ". " + desc;
        return meaning;
    }

    /** A flowchart node: id, physical name and, when known, the business name under it. */
    private static String node(String table, Map<String, Table> tables) {
        String label = name(table, tables);
        return ent(table) + "[\"" + mmd(table) + (label.equals(table) ? "" : "<br/>" + mmd(label)) + "\"]";
    }

    private static String mmd(String s) { return s.replace("\"", "'").replace("[", "(").replace("]", ")").replace("|", "/").replace("<", "‹").replace(">", "›"); }

    private static String ent(String s) { String e = s.replaceAll("[^A-Za-z0-9_]", "_"); return e.isEmpty() ? "x" : e; }
    private static String cell(String s) { return s.replace("|", "\\|").replace("\r", " ").replace("\n", " "); }
    private static String yaml(String s) { return s.matches("[A-Za-z0-9_./ -]+") && !s.isBlank() ? s : "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\""; }
    private static List<String> texts(JsonNode arr) { List<String> out = new ArrayList<>(); for (JsonNode n : arr) out.add(n.asText()); return out; }
    private static String join(JsonNode arr) { return String.join(", ", texts(arr)); }
}
