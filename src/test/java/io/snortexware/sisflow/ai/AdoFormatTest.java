package io.snortexware.sisflow.ai;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class AdoFormatTest {
    @Test
    void convertsAdoHtmlToMarkdown() {
        String html = "<div><b>Contexto</b>: nota de <i>entrada</i></div><div><br></div>"
                + "<ul><li>passo 1</li><li>passo <a href=\"https://x.test/a\">2</a></li></ul>"
                + "<h2>Resultado</h2><table><tr><th>Campo</th><th>Valor</th></tr><tr><td>ICMS</td><td>0</td></tr></table>"
                + "<script>alert(1)</script>";
        String md = AdoFormat.htmlToMarkdown(html);
        assertThat(md).contains("**Contexto**: nota de *entrada*");
        assertThat(md).contains("- passo 1\n- passo [2](https://x.test/a)");
        assertThat(md).contains("## Resultado");
        assertThat(md).contains("| Campo | Valor |\n| --- | --- |\n| ICMS | 0 |");
        assertThat(md).doesNotContain("alert");
    }

    @Test
    void ordersListsAndKeepsPlainText() {
        assertThat(AdoFormat.htmlToMarkdown("<ol><li>a</li><li>b</li></ol>")).isEqualTo("1. a\n2. b");
        assertThat(AdoFormat.htmlToMarkdown("texto simples")).isEqualTo("texto simples");
    }

    @Test
    void markdownBackToHtmlEscapesRawHtml() {
        String html = AdoFormat.markdownToHtml("**oi** <script>x</script>\n\n- a\n- b");
        assertThat(html).contains("<strong>oi</strong>").contains("<li>a</li>").doesNotContain("<script>");
    }

    @Test
    void artifactLinksBecomeWebUrls() {
        AdoConnection c = new AdoConnection();
        c.setOrganizationUrl("https://dev.azure.com/org");
        c.setProjectName("ERP - X");
        assertThat(AdoBoardSyncService.artifactUrl(c, "vstfs:///Git/PullRequestId/p1%2Frepo1%2F42"))
                .isEqualTo("https://dev.azure.com/org/ERP%20-%20X/_git/repo1/pullrequest/42");
        assertThat(AdoBoardSyncService.artifactTitle("vstfs:///Git/Ref/p1%2Frepo1%2FGBfeature%2Fx")).isEqualTo("Branch feature/x");
    }

    @Test
    void styledBoldLinesBecomeHeadings() {
        String md = AdoFormat.htmlToMarkdown("<div><span style=\"font-weight:700;font-size:16px\">Contexto</span></div><div>Texto <span style=\"font-weight: bold\">forte</span> aqui</div>");
        assertThat(md).isEqualTo("### Contexto\n\nTexto **forte** aqui");
    }

    @Test
    void sanitizesHtmlForDisplay() {
        String html = AdoFormat.sanitizeHtml("<div style=\"color:#c00;position:fixed;background:url(http://x/y)\" onclick=\"x()\"><b>ok</b>"
                + "<script>alert(1)</script><a href=\"javascript:alert(1)\">a</a><a href=\"https://x.test\">b</a><img src=\"https://dev.azure.com/i.png\" alt=\"tela\"></div>");
        assertThat(html).contains("style=\"color:#c00;\"").contains("<b>ok</b>").contains("href=\"https://x.test\"").contains(">tela</a>");
        assertThat(html).doesNotContain("position").doesNotContain("url(").doesNotContain("onclick").doesNotContain("script").doesNotContain("javascript:").doesNotContain("<img");
    }
}
