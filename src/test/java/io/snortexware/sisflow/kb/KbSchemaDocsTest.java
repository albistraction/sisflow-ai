package io.snortexware.sisflow.kb;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

/** Uses the fixture shared with the agent tests: the expected canonical schema of the fictional DicDados format. */
class KbSchemaDocsTest {
    private final ObjectMapper mapper = new ObjectMapper();

    private JsonNode fixture() throws Exception {
        return mapper.readTree(Files.readString(Path.of("agent/test/fixtures/kb/dicdados/esperado/schema.json")));
    }

    @Test void theFixtureIsValidAndBrokenSchemasAreNot() throws Exception {
        assertEquals(List.of(), KbSchemaDocs.validate(fixture()));
        ObjectNode bad = (ObjectNode) fixture();
        bad.put("specVersion", "x");
        ((ObjectNode) bad.path("databases").get(0).path("tables").get(0).path("columns").get(0)).remove("nullable");
        List<String> errors = KbSchemaDocs.validate(bad);
        assertTrue(errors.stream().anyMatch(e -> e.startsWith("$.specVersion")), errors.toString());
        assertTrue(errors.stream().anyMatch(e -> e.contains("columns[0].nullable")), errors.toString());
    }

    @Test void rendersTablesModulesObjectsAndTheDatabaseIndex() throws Exception {
        Map<String, String> docs = KbSchemaDocs.render(fixture().path("databases").get(0)).stream()
                .collect(Collectors.toMap(KbSchemaDocs.Doc::path, KbSchemaDocs.Doc::content));
        assertTrue(docs.keySet().containsAll(List.of("database/principal/README.md", "database/principal/fat/README.md",
                "database/principal/cad/TB_CLI.md", "database/principal/fat/TB_NOTA.md", "database/principal/fat/VW_PED_ABERTO.md")), docs.keySet().toString());
        String nota = docs.get("database/principal/fat/TB_NOTA.md");
        assertTrue(nota.contains("# TB_NOTA — Nota fiscal"));
        assertTrue(nota.contains("| `ST_NOTA` | varchar(1) | sim | Situação | padrão `'E'` · `E` Emitida · `A` Autorizada · `C` Cancelada · `X` Contingência |"), nota);
        assertTrue(nota.contains("🔒 CPF do destinatário"));
        assertTrue(nota.contains("| pertence\u00a0a | [TB_PED](TB_PED.md) | `CD_PED` | Cada registro de Nota fiscal aponta para um registro de Pedido de venda. Um registro de Pedido de venda pode ter vários de Nota fiscal. |"), nota);
        assertTrue(nota.contains("flowchart LR") && nota.contains("TB_NOTA -->|\"CD_PED\"| TB_PED"), nota);
        assertTrue(nota.indexOf("## Ligações") < nota.indexOf("## Colunas"));
        String ped = docs.get("database/principal/fat/TB_PED.md");
        assertTrue(ped.contains("[TB_CLI](../cad/TB_CLI.md)"), ped);
        assertTrue(ped.contains("| tem\u00a0vários | [TB_NOTA](TB_NOTA.md) | `CD_PED` |"), ped);
        String fat = docs.get("database/principal/fat/README.md");
        assertTrue(fat.contains("flowchart LR"));
        assertTrue(fat.contains("TB_NOTA -->|\"CD_PED\"| TB_PED"), fat);
        assertTrue(fat.contains("class TB_CLI,TB_PRODUTO other"), fat); // table of another module, drawn dashed
        assertTrue(fat.contains("## Ligações"), fat);
        for (String path : docs.keySet()) assertEquals(path, KbMarkdown.normalizePath(path));
    }

    @Test void regenerationKeepsWhatPeopleWroteOutsideTheGeneratedBlock() throws Exception {
        JsonNode db = fixture().path("databases").get(0);
        String original = KbSchemaDocs.render(db).stream().filter(d -> d.path().endsWith("TB_NOTA.md")).findFirst().orElseThrow().content();
        String edited = original.replace("## Quem usa\n\n_Fluxos que leem", "## Quem usa\n\n| Emissão | grava |\n\n_Fluxos que leem");
        ((ObjectNode) db.path("tables").get(4)).put("label", "Nota fiscal eletrônica");
        String regenerated = KbSchemaDocs.render(db).stream().filter(d -> d.path().endsWith("TB_NOTA.md")).findFirst().orElseThrow().content();
        String merged = KbSchemaDocs.merge(edited, regenerated);
        assertNotNull(merged);
        assertTrue(merged.contains("| Emissão | grava |"));
        assertNull(KbSchemaDocs.merge("# Sem marcadores", regenerated));
    }

    @Test void diffNamesAddedRemovedAndChangedTables() throws Exception {
        JsonNode before = fixture().path("databases").get(0);
        ObjectNode after = before.deepCopy();
        var tables = (com.fasterxml.jackson.databind.node.ArrayNode) after.path("tables");
        tables.remove(0); // TB_CLI
        ((ObjectNode) tables.get(0).path("columns").get(1)).put("type", "varchar(400)"); // TB_PRODUTO.DS_PRD
        ObjectNode added = tables.addObject().put("name", "TB_NOVA");
        added.putArray("columns").addObject().put("name", "ID").put("type", "int").put("nullable", false);
        KbSchemaDocs.Changes c = KbSchemaDocs.diff(before, after);
        assertEquals(List.of("TB_NOVA"), c.added());
        assertEquals(List.of("TB_CLI"), c.removed());
        assertEquals(List.of("TB_PRODUTO"), c.changed());
        assertTrue(KbSchemaDocs.diff(before, before).isEmpty());
    }
}
