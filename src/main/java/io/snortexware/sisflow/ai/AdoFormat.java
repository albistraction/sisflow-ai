package io.snortexware.sisflow.ai;

import org.commonmark.ext.gfm.tables.TablesExtension;
import org.commonmark.parser.Parser;
import org.commonmark.renderer.html.HtmlRenderer;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.Node;
import org.jsoup.nodes.TextNode;
import org.jsoup.safety.Safelist;

import java.util.List;

/** Converts Azure DevOps rich text (HTML) to the Markdown SisFlow edits, and Markdown back to HTML for ADO. */
public final class AdoFormat {
    private AdoFormat() {}

    private static final List<org.commonmark.Extension> EXT = List.of(TablesExtension.create());
    private static final Parser PARSER = Parser.builder().extensions(EXT).build();
    private static final HtmlRenderer RENDERER = HtmlRenderer.builder().extensions(EXT).escapeHtml(true).build();

    public static String markdownToHtml(String markdown) {
        if (markdown == null || markdown.isBlank()) return "";
        return RENDERER.render(PARSER.parse(markdown)).trim();
    }

    private static final java.util.Set<String> STYLE_PROPS = java.util.Set.of("font-weight", "font-style", "font-size", "font-family", "line-height",
            "text-decoration", "text-align", "vertical-align", "white-space", "letter-spacing", "color", "background", "background-color",
            "width", "max-width", "min-width", "height", "border", "border-top", "border-right", "border-bottom", "border-left", "border-color",
            "border-width", "border-style", "border-radius", "border-collapse", "border-spacing", "padding", "padding-top", "padding-right",
            "padding-bottom", "padding-left", "margin", "margin-top", "margin-right", "margin-bottom", "margin-left", "list-style-type");
    private static final Safelist DISPLAY = Safelist.relaxed().addTags("span", "s", "del", "strike", "font", "hr", "mark")
            .addAttributes(":all", "style").addAttributes("font", "color").addAttributes("td", "colspan", "rowspan").addAttributes("th", "colspan", "rowspan")
            .addProtocols("a", "href", "http", "https", "mailto").removeTags("img");

    /**
     * ADO rich text made safe to show as is: only formatting tags, links limited to http(s)/mailto, and inline styles
     * reduced to a few visual properties with plain values (no url(), no expressions, no positioning).
     */
    public static String sanitizeHtml(String html) {
        if (html == null || html.isBlank()) return "";
        Element raw = Jsoup.parseBodyFragment(html).body();
        // images live behind the ADO login; keep them as links
        for (Element img : raw.select("img")) {
            String src = img.attr("src");
            if (src.startsWith("http")) img.replaceWith(new Element("a").attr("href", src).text(img.attr("alt").isBlank() ? "imagem" : img.attr("alt")));
            else img.remove();
        }
        Element body = Jsoup.parseBodyFragment(Jsoup.clean(raw.html(), "", DISPLAY, new org.jsoup.nodes.Document.OutputSettings().prettyPrint(false))).body();
        for (Element e : body.select("[style]")) {
            StringBuilder kept = new StringBuilder();
            for (String decl : e.attr("style").split(";")) {
                int c = decl.indexOf(':');
                if (c < 0) continue;
                String prop = decl.substring(0, c).trim().toLowerCase(java.util.Locale.ROOT);
                String value = decl.substring(c + 1).trim();
                if (STYLE_PROPS.contains(prop) && value.matches("[#a-zA-Z0-9(),.%' -]{1,80}") && !value.toLowerCase(java.util.Locale.ROOT).matches(".*(url|expression|var)\\s*\\(.*"))
                    kept.append(prop).append(':').append(value).append(';');
            }
            if (kept.isEmpty()) e.removeAttr("style"); else e.attr("style", kept.toString());
        }
        for (Element a : body.select("a[href]")) a.attr("target", "_blank").attr("rel", "noreferrer noopener");
        return body.html();
    }

    /** HTML → GitHub-flavoured Markdown (headings, lists, emphasis, links, code, quotes, tables). */
    public static String htmlToMarkdown(String html) {
        if (html == null || html.isBlank()) return "";
        if (!html.contains("<")) return html.trim();
        Element raw = Jsoup.parseBodyFragment(html).body();
        // ADO often marks emphasis and headings with inline styles instead of tags.
        for (Element e : raw.select("[style]")) {
            String style = e.attr("style").toLowerCase(java.util.Locale.ROOT).replace(" ", "");
            if (style.matches(".*font-weight:(bold|bolder|[6-9]00).*") && !e.normalName().matches("b|strong|h[1-6]")) {
                Element strong = new Element("strong");
                for (Node c : new java.util.ArrayList<>(e.childNodes())) strong.appendChild(c);
                e.appendChild(strong);
            }
        }
        Element body = Jsoup.parseBodyFragment(Jsoup.clean(raw.html(), "", Safelist.relaxed().addTags("span", "s", "del", "strike", "font"),
                new org.jsoup.nodes.Document.OutputSettings().prettyPrint(false))).body();
        StringBuilder out = new StringBuilder();
        blocks(body, out, "");
        return out.toString().replaceAll("[ \\t]+\\n", "\n").replaceAll("\\n{3,}", "\n\n").trim();
    }

    private static void blocks(Element parent, StringBuilder out, String indent) {
        StringBuilder inline = new StringBuilder();
        for (Node n : parent.childNodes()) {
            if (n instanceof Element e && isBlock(e)) {
                flush(inline, out, indent);
                block(e, out, indent);
            } else {
                inline(n, inline);
            }
        }
        flush(inline, out, indent);
    }

    private static void flush(StringBuilder inline, StringBuilder out, String indent) {
        String text = inline.toString().replaceAll("[ \\t\\u00a0]+", " ").replaceAll(" *\\n *", "\n").trim();
        // a short line that is bold from end to end is a heading in all but tag
        if (text.length() <= 90 && text.matches("\\*\\*[^*\\n]+\\*\\*:?")) text = "### " + text.replaceAll("^\\*\\*|\\*\\*:?$", "");
        if (!text.isEmpty()) out.append(indent).append(text.replace("\n", "  \n" + indent)).append("\n\n");
        inline.setLength(0);
    }

    private static boolean isBlock(Element e) {
        return switch (e.normalName()) {
            case "p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "pre", "blockquote", "table", "hr" -> true;
            default -> false;
        };
    }

    private static void block(Element e, StringBuilder out, String indent) {
        switch (e.normalName()) {
            case "h1", "h2", "h3", "h4", "h5", "h6" -> {
                StringBuilder sb = new StringBuilder();
                for (Node c : e.childNodes()) inline(c, sb);
                out.append(indent).append("#".repeat(e.normalName().charAt(1) - '0')).append(' ').append(sb.toString().trim()).append("\n\n");
            }
            case "ul", "ol" -> { list(e, out, indent); out.append('\n'); }
            case "pre" -> out.append(indent).append("```\n").append(e.wholeText().stripTrailing()).append("\n```\n\n");
            case "blockquote" -> {
                StringBuilder inner = new StringBuilder();
                blocks(e, inner, "");
                for (String line : inner.toString().trim().split("\n")) out.append(indent).append("> ").append(line).append('\n');
                out.append('\n');
            }
            case "table" -> table(e, out, indent);
            case "hr" -> out.append(indent).append("---\n\n");
            default -> blocks(e, out, indent);
        }
    }

    private static void list(Element list, StringBuilder out, String indent) {
        boolean ordered = list.normalName().equals("ol");
        int n = 1;
        for (Element li : list.children()) {
            if (!li.normalName().equals("li")) continue;
            String marker = ordered ? (n++) + ". " : "- ";
            StringBuilder text = new StringBuilder();
            StringBuilder nested = new StringBuilder();
            for (Node c : li.childNodes()) {
                if (c instanceof Element ce && (ce.normalName().equals("ul") || ce.normalName().equals("ol"))) list(ce, nested, indent + "   ");
                else if (c instanceof Element ce && isBlock(ce)) { for (Node cc : ce.childNodes()) inline(cc, text); text.append(' '); }
                else inline(c, text);
            }
            out.append(indent).append(marker).append(text.toString().replaceAll("\\s+", " ").trim()).append('\n').append(nested);
        }
    }

    private static void table(Element table, StringBuilder out, String indent) {
        List<Element> rows = table.select("tr");
        if (rows.isEmpty()) return;
        int cols = rows.stream().mapToInt(r -> r.select("> td, > th").size()).max().orElse(0);
        if (cols == 0) return;
        boolean header = true;
        for (Element row : rows) {
            StringBuilder line = new StringBuilder(indent).append('|');
            List<Element> cells = row.select("> td, > th");
            for (int i = 0; i < cols; i++) {
                StringBuilder cell = new StringBuilder();
                if (i < cells.size()) for (Node c : cells.get(i).childNodes()) inline(c, cell);
                line.append(' ').append(cell.toString().replaceAll("\\s+", " ").replace("|", "\\|").trim()).append(" |");
            }
            out.append(line).append('\n');
            if (header) { out.append(indent).append('|').append(" --- |".repeat(cols)).append('\n'); header = false; }
        }
        out.append('\n');
    }

    private static void inline(Node n, StringBuilder sb) {
        if (n instanceof TextNode t) { sb.append(escape(t.getWholeText().replace('\n', ' '))); return; }
        if (!(n instanceof Element e)) return;
        String inner = innerInline(e);
        switch (e.normalName()) {
            case "br" -> sb.append('\n');
            case "b", "strong" -> wrap(sb, inner, "**");
            case "i", "em" -> wrap(sb, inner, "*");
            case "s", "del", "strike" -> wrap(sb, inner, "~~");
            case "code" -> sb.append('`').append(e.text()).append('`');
            case "a" -> {
                String href = e.attr("href");
                if (href.isBlank()) sb.append(inner);
                else sb.append('[').append(inner.isBlank() ? href : inner.trim()).append("](").append(href).append(')');
            }
            // ADO images need the user's ADO login, so they are kept as links.
            case "img" -> { String src = e.attr("src"); if (!src.isBlank()) sb.append("[imagem").append(e.attr("alt").isBlank() ? "" : ": " + e.attr("alt")).append("](").append(src).append(')'); }
            default -> {
                if (isBlock(e)) { sb.append('\n'); sb.append(inner); sb.append('\n'); }
                else sb.append(inner);
            }
        }
    }

    private static String innerInline(Element e) {
        StringBuilder sb = new StringBuilder();
        for (Node c : e.childNodes()) inline(c, sb);
        return sb.toString();
    }

    private static void wrap(StringBuilder sb, String inner, String mark) {
        String t = inner.trim();
        if (t.isEmpty()) { sb.append(inner); return; }
        if (inner.startsWith(" ")) sb.append(' ');
        sb.append(mark).append(t).append(mark);
        if (inner.endsWith(" ")) sb.append(' ');
    }

    private static String escape(String text) {
        return text.replaceAll("([\\\\`*_\\[\\]])", "\\\\$1");
    }
}
