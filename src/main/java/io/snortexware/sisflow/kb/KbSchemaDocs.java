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
        gen.append("## Colunas\n<!-- kb:audience technical -->\n\n| Coluna | Tipo | Significado | Regras |\n|---|---|---|---|\n");
        for (JsonNode c : n.path("columns")) {
            String name = c.path("name").asText();
            List<String> rules = new ArrayList<>();
            if (pk.contains(name)) rules.add("chave");
            if (fkOf.containsKey(name)) rules.add("→ " + link(t, tables, fkOf.get(name)));
            if (c.hasNonNull("default")) rules.add("padrão `" + cell(c.path("default").asText()) + "`");
            JsonNode dom = domains.get(c.path("domain").asText(""));
            if (dom != null) rules.add(domainText(dom));
            String meaning = c.path("label").asText("");
            String desc = c.path("description").asText("");
            if (!desc.isBlank()) meaning = meaning.isBlank() ? desc : meaning + ". " + desc;
            gen.append("| ").append(cell(name)).append(" | ").append(cell(c.path("type").asText()))
                    .append(c.path("nullable").asBoolean(true) ? "" : ", obrigatório").append(" | ")
                    .append(c.path("sensitive").asBoolean(false) ? "🔒 " : "").append(cell(meaning)).append(" | ")
                    .append(cell(String.join(" · ", rules))).append(" |\n");
        }
        gen.append('\n');

        List<String> rels = new ArrayList<>();
        for (JsonNode fk : n.path("foreignKeys")) {
            String target = fk.path("references").path("table").asText();
            rels.add("- → " + link(t, tables, target) + " por `" + join(fk.path("columns")) + "`"
                    + (fk.path("enforced").asBoolean(true) ? "" : " (só na aplicação, sem constraint no banco)"));
        }
        for (String[] in : incoming.getOrDefault(t.name(), List.of()))
            rels.add("- ← " + link(t, tables, in[0]) + " aponta para esta tabela por `" + in[1] + "`");
        gen.append("## Relacionamentos\n\n").append(rels.isEmpty() ? "_Nenhum relacionamento declarado._\n" : String.join("\n", rels) + "\n").append('\n');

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
        if (n.has("origin")) gen.append("<details><summary>Origem</summary>\n\n`").append(origin(n.path("origin"))).append("`\n</details>\n");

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
        StringBuilder er = new StringBuilder("```mermaid\nerDiagram\n");
        Set<String> drawn = new LinkedHashSet<>(inModule);
        List<String> relLines = new ArrayList<>();
        for (Table t : all.values()) for (JsonNode fk : t.node().path("foreignKeys")) {
            String target = fk.path("references").path("table").asText();
            if (!inModule.contains(t.name()) && !inModule.contains(target)) continue;
            drawn.add(t.name());
            drawn.add(target);
            relLines.add("  " + ent(target) + " ||--o{ " + ent(t.name()) + " : \"" + join(fk.path("columns")).replace("\"", "") + "\"");
        }
        er.append(String.join("\n", new LinkedHashSet<>(relLines))).append(relLines.isEmpty() ? "" : "\n");
        for (String name : drawn) {
            Table t = all.get(name);
            List<String> attrs = new ArrayList<>();
            if (t != null) {
                List<String> pk = texts(t.node().path("primaryKey"));
                Set<String> fkCols = new HashSet<>();
                for (JsonNode fk : t.node().path("foreignKeys")) fkCols.addAll(texts(fk.path("columns")));
                for (JsonNode c : t.node().path("columns")) {
                    String cn = c.path("name").asText();
                    if (!pk.contains(cn) && !fkCols.contains(cn)) continue;
                    attrs.add("    " + ent(c.path("type").asText("x")) + " " + ent(cn) + (pk.contains(cn) ? " PK" : fkCols.contains(cn) ? " FK" : ""));
                }
            }
            er.append("  ").append(ent(name)).append(attrs.isEmpty() ? "\n" : " {\n" + String.join("\n", attrs) + "\n  }\n");
        }
        er.append("```\n");
        StringBuilder gen = new StringBuilder("## Diagrama\n\n").append(er).append("\n## Tabelas\n\n| Tabela | O que é |\n|---|---|\n");
        for (Table t : list) gen.append("| [").append(t.name()).append("](").append(segment(t.name())).append(".md) | ")
                .append(cell(t.node().path("label").asText(""))).append(" |\n");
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
            gen.append("## Definição\n<!-- kb:audience technical -->\n\n<details><summary>SQL</summary>\n\n```sql\n")
                    .append(o.path("definition").asText().strip()).append("\n```\n</details>\n");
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
            for (JsonNode d : db.path("domains")) gen.append("| ").append(cell(d.path("label").asText(d.path("id").asText()))).append(" (`")
                    .append(d.path("id").asText()).append("`) | ").append(cell(domainText(d))).append(" |\n");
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

    private static String ent(String s) { String e = s.replaceAll("[^A-Za-z0-9_]", "_"); return e.isEmpty() ? "x" : e; }
    private static String cell(String s) { return s.replace("|", "\\|").replace("\r", " ").replace("\n", " "); }
    private static String yaml(String s) { return s.matches("[A-Za-z0-9_./ -]+") && !s.isBlank() ? s : "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\""; }
    private static List<String> texts(JsonNode arr) { List<String> out = new ArrayList<>(); for (JsonNode n : arr) out.add(n.asText()); return out; }
    private static String join(JsonNode arr) { return String.join(", ", texts(arr)); }
}
