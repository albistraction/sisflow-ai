package io.snortexware.sisflow.kb;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class KbMarkdownTest {
    private static final String DOC = """
            ---
            type: flow
            title: Emissão de nota fiscal
            visibility: public
            ---
            # Emissão de nota fiscal

            ## Em uma frase

            Quando um pedido **aprovado** é faturado, o sistema gera a [NF-e](x.md).

            ## Linha do tempo

            ### 1. Validação
            Só pedido aprovado.
            - <details><summary>Código</summary>`FaturamentoService.java:88`</details>

            ## Efeitos colaterais

            Grava TB_NOTA.

            ### Subseção técnica
            some detalhe

            ## Colunas resumidas
            <!-- kb:audience technical -->
            | Coluna | Significado |
            |---|---|
            | NR_DOC | 🔒 CPF |
            | ST | situação |

            ## Perguntas em aberto
            <!-- nota interna: perguntar ao fiscal -->
            - Frete?
            """;

    @Test void frontmatterTitleSummaryAndVisibility() {
        KbMarkdown.Parsed p = KbMarkdown.parse(DOC);
        assertEquals("flow", KbMarkdown.metaString(p.meta(), "type"));
        assertEquals("Emissão de nota fiscal", KbMarkdown.title(p, "flows/x.md"));
        assertEquals("Quando um pedido aprovado é faturado, o sistema gera a NF-e.", KbMarkdown.summary(p));
        assertEquals("public", KbMarkdown.visibility(p));
        assertEquals("private", KbMarkdown.visibility(KbMarkdown.parse("# Sem frontmatter")));
        assertEquals("Sem frontmatter", KbMarkdown.title(KbMarkdown.parse("# Sem frontmatter"), "a.md"));
        // invalid YAML is ignored, not fatal
        assertTrue(KbMarkdown.parse("---\n: [\n---\n# T").meta().isEmpty());
    }

    @Test void pathsStayInsideTheKb() {
        assertEquals("flows/emissao.md", KbMarkdown.normalizePath(" ./flows/emissao.md "));
        assertEquals("database/principal/fat/TB_NOTA.md", KbMarkdown.normalizePath("database\\principal\\fat\\TB_NOTA.md"));
        for (String bad : new String[]{"../x.md", "flows/../../x.md", "/etc/x.md", "C:/x.md", "flows/x.txt", "flows//x.md", "", "a/.hidden/x.md"})
            assertNull(KbMarkdown.normalizePath(bad), bad);
    }

    /** Regression: the public view never leaks frontmatter, HTML comments or rows marked sensitive. */
    @Test void publicBodyDropsFrontmatterCommentsAndSensitiveRows() {
        String full = KbMarkdown.publicBody(DOC, false);
        assertFalse(full.contains("visibility:"));
        assertFalse(full.contains("nota interna"));
        assertFalse(full.contains("NR_DOC"));
        assertTrue(full.contains("| ST | situação |"));
        assertTrue(full.contains("Efeitos colaterais"));
        assertTrue(full.contains("FaturamentoService"));
    }

    @Test void businessOnlyDropsTechnicalSectionsAndCode() {
        String biz = KbMarkdown.publicBody(DOC, true);
        assertTrue(biz.contains("## Em uma frase"));
        assertTrue(biz.contains("### 1. Validação"));
        assertTrue(biz.contains("## Perguntas em aberto"));
        assertFalse(biz.contains("Efeitos colaterais"));
        assertFalse(biz.contains("Subseção técnica"));
        assertFalse(biz.contains("Colunas resumidas"));
        assertFalse(biz.contains("FaturamentoService"));
    }
}
