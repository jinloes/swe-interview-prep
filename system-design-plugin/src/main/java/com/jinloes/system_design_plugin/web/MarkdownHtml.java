package com.jinloes.system_design_plugin.web;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Converts Markdown used in problem statements, hints, concept guides, and AI Coach / Clarify replies
 * into escaped HTML fragments for the bundled JCEF tool-window page: headings ({@code #}/{@code ##}/{@code ###}),
 * paragraphs, blockquotes, pipe tables, bullet lists ({@code -}/{@code *}), numbered lists ({@code 1.}), fenced code blocks
 * ({@code ```}, with {@code mermaid} fences marked for the page to draw), inline code ({@code `...`}), bold ({@code **...**}), and italic ({@code *...*}).
 *
 * <p>Statements are hard-wrapped in their manifests. A single newline inside a paragraph or list item
 * is a soft break and is joined with a space, so the rendered text wraps to the panel width instead
 * of keeping the authored line breaks.
 */
public final class MarkdownHtml {

    private static final Pattern CODE = Pattern.compile("`([^`]+)`");
    private static final Pattern TABLE_TOKEN = Pattern.compile(CODE.pattern() + "|\\\\[|]|[|]");
    private static final Pattern DIVIDER_CELL = Pattern.compile(":?-+:?");
    private static final Pattern INLINE_MATH = Pattern.compile("\\$([^$\\n]*[\\\\^_][^$\\n]*)\\$");
    private static final Pattern LATEX_TEXT = Pattern.compile("\\\\(?:text|mathrm)\\{([^}]*)}");
    private static final Pattern LATEX_SQRT = Pattern.compile("\\\\sqrt\\{([^}]*)}");
    private static final Pattern BOLD = Pattern.compile("\\*\\*([^*\\n]+)\\*\\*");
    private static final Pattern ITALIC = Pattern.compile("\\*([^*\\n]+)\\*");
    private static final Pattern ORDERED_ITEM = Pattern.compile("^\\d+\\.\\s+(.*)$");
    private static final String PLACEHOLDER_PREFIX = "\uE000CODE";
    private static final String PLACEHOLDER_SUFFIX = "\uE001";

    private MarkdownHtml() {
    }

    /** Renders {@code markdown} as an HTML fragment. The result is never wrapped in {@code <html>}. */
    public static String toHtml(String markdown) {
        StringBuilder html = new StringBuilder();
        List<String> block = new ArrayList<>();
        List<String> fence = null;
        boolean mermaid = false;
        for (String line : markdown.strip().lines().toList()) {
            String trimmed = line.strip();
            if (trimmed.startsWith("```")) {
                if (fence == null) {
                    appendBlock(block, html);
                    block.clear();
                    fence = new ArrayList<>();
                    mermaid = trimmed.substring(3).strip().equalsIgnoreCase("mermaid");
                } else {
                    appendFence(fence, mermaid, html);
                    fence = null;
                }
            } else if (fence != null) {
                fence.add(line);
            } else if (line.isBlank()) {
                appendBlock(block, html);
                block.clear();
            } else {
                block.add(line);
            }
        }
        if (fence != null) {
            appendFence(fence, mermaid, html);
        }
        appendBlock(block, html);
        return html.toString();
    }

    /**
     * Renders only the opening block of {@code markdown} (before the first blank line), used for realistic
     * ambiguous-prompt practice where candidates gather scope before revealing detailed requirements.
     */
    public static String firstParagraphHtml(String markdown) {
        List<String> firstBlock = new ArrayList<>();
        for (String line : markdown.strip().lines().toList()) {
            if (line.isBlank()) {
                break;
            }
            firstBlock.add(line);
        }
        StringBuilder html = new StringBuilder();
        appendBlock(firstBlock, html);
        return html.toString();
    }

    /** Escapes {@code text} and renders inline code, bold, and italic spans without any block markup. */
    public static String inline(String text) {
        String escaped = escape(text);
        List<String> codeSpans = new ArrayList<>();
        Matcher codeMatcher = CODE.matcher(escaped);
        StringBuilder withoutCode = new StringBuilder();
        while (codeMatcher.find()) {
            String token = PLACEHOLDER_PREFIX + codeSpans.size() + PLACEHOLDER_SUFFIX;
            codeSpans.add("<code>" + codeMatcher.group(1) + "</code>");
            codeMatcher.appendReplacement(withoutCode, Matcher.quoteReplacement(token));
        }
        codeMatcher.appendTail(withoutCode);

        String formatted = formatInlineMath(withoutCode.toString(), codeSpans);
        formatted = replaceAll(BOLD, formatted, "<strong>", "</strong>");
        formatted = replaceAll(ITALIC, formatted, "<em>", "</em>");
        for (int i = 0; i < codeSpans.size(); i++) {
            formatted = formatted.replace(PLACEHOLDER_PREFIX + i + PLACEHOLDER_SUFFIX, codeSpans.get(i));
        }
        return formatted;
    }

    private static String formatInlineMath(String input, List<String> codeSpans) {
        Matcher matcher = INLINE_MATH.matcher(input);
        StringBuilder out = new StringBuilder();
        while (matcher.find()) {
            String rendered = cleanLatex(matcher.group(1));
            String token = PLACEHOLDER_PREFIX + codeSpans.size() + PLACEHOLDER_SUFFIX;
            codeSpans.add("<code>" + rendered + "</code>");
            matcher.appendReplacement(out, Matcher.quoteReplacement(token));
        }
        matcher.appendTail(out);
        return out.toString();
    }

    private static String cleanLatex(String latex) {
        String text = LATEX_TEXT.matcher(latex).replaceAll("$1");
        text = LATEX_SQRT.matcher(text).replaceAll("√($1)");
        return text
                .replace("\\approx", "≈")
                .replace("\\sim", "~")
                .replace("\\times", "×")
                .replace("\\cdot", "·")
                .replace("\\le", "≤")
                .replace("\\ge", "≥")
                .replace("\\ne", "≠")
                .replace("\\rightarrow", "→")
                .replace("\\to", "→")
                .strip();
    }

    private static String replaceAll(Pattern pattern, String input, String openTag, String closeTag) {
        Matcher matcher = pattern.matcher(input);
        StringBuilder out = new StringBuilder();
        while (matcher.find()) {
            matcher.appendReplacement(out, Matcher.quoteReplacement(openTag + matcher.group(1) + closeTag));
        }
        matcher.appendTail(out);
        return out.toString();
    }

    private static void appendFence(List<String> lines, boolean mermaid, StringBuilder html) {
        html.append(mermaid ? "<pre data-diagram=\"mermaid\"><code>" : "<pre><code>")
                .append(escape(String.join("\n", lines))).append("</code></pre>");
    }

    /** A blank-line-delimited block may contain multiple kinds of Markdown without intervening whitespace. */
    private static void appendBlock(List<String> lines, StringBuilder html) {
        if (lines.isEmpty()) {
            return;
        }
        List<String> paragraph = new ArrayList<>();
        List<StringBuilder> unordered = new ArrayList<>();
        List<StringBuilder> ordered = new ArrayList<>();
        for (int i = 0; i < lines.size(); i++) {
            String trimmed = lines.get(i).strip();
            Matcher orderedMatch = ORDERED_ITEM.matcher(trimmed);
            if (trimmed.startsWith("> ")) {
                flush(paragraph, unordered, ordered, html);
                List<String> quote = new ArrayList<>();
                quote.add(trimmed.substring(2).strip());
                while (i + 1 < lines.size() && lines.get(i + 1).strip().startsWith("> ")) {
                    quote.add(lines.get(++i).strip().substring(2).strip());
                }
                html.append("<blockquote>");
                flushParagraph(quote, html);
                html.append("</blockquote>");
            } else if (isTableStart(lines, i)) {
                flush(paragraph, unordered, ordered, html);
                i = appendTable(lines, i, html);
            } else if (trimmed.startsWith("### ")) {
                flush(paragraph, unordered, ordered, html);
                html.append("<h5>").append(inline(trimmed.substring(4).strip())).append("</h5>");
            } else if (trimmed.startsWith("## ")) {
                flush(paragraph, unordered, ordered, html);
                html.append("<h4>").append(inline(trimmed.substring(3).strip())).append("</h4>");
            } else if (trimmed.startsWith("# ")) {
                flush(paragraph, unordered, ordered, html);
                html.append("<h4>").append(inline(trimmed.substring(2).strip())).append("</h4>");
            } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
                flushParagraph(paragraph, html);
                flushOrdered(ordered, html);
                unordered.add(new StringBuilder(trimmed.substring(2).strip()));
            } else if (orderedMatch.matches()) {
                flushParagraph(paragraph, html);
                flushUnordered(unordered, html);
                ordered.add(new StringBuilder(orderedMatch.group(1).strip()));
            } else if (!unordered.isEmpty()) {
                unordered.get(unordered.size() - 1).append(' ').append(trimmed);
            } else if (!ordered.isEmpty()) {
                ordered.get(ordered.size() - 1).append(' ').append(trimmed);
            } else {
                paragraph.add(trimmed);
            }
        }
        flush(paragraph, unordered, ordered, html);
    }

    private static boolean isTableStart(List<String> lines, int index) {
        if (index + 1 >= lines.size() || !lines.get(index).contains("|")) {
            return false;
        }
        List<String> divider = cells(lines.get(index + 1));
        return !divider.isEmpty() && divider.stream().allMatch(DIVIDER_CELL.asMatchPredicate())
                && divider.size() == cells(lines.get(index)).size();
    }

    /** Split only at unescaped pipes outside inline code, ignoring optional outer pipes. */
    private static List<String> cells(String line) {
        String row = line.strip();
        List<String> cells = new ArrayList<>();
        Matcher tokens = TABLE_TOKEN.matcher(row);
        int start = 0;
        while (tokens.find()) {
            if (tokens.group().equals("|")) {
                if (tokens.start() != 0) {
                    cells.add(row.substring(start, tokens.start()).strip().replace("\\|", "|"));
                }
                start = tokens.end();
            }
        }
        if (start != 0 && start < row.length()) {
            cells.add(row.substring(start).strip().replace("\\|", "|"));
        }
        return cells;
    }

    /** Returns the last consumed line, leaving subsequent prose for the surrounding block. */
    private static int appendTable(List<String> lines, int index, StringBuilder html) {
        List<String> header = cells(lines.get(index));
        html.append("<table><thead><tr>");
        for (String cell : header) {
            html.append("<th>").append(inline(cell)).append("</th>");
        }
        html.append("</tr></thead><tbody>");
        int last = index + 1;
        while (last + 1 < lines.size()) {
            List<String> row = cells(lines.get(last + 1));
            if (row.size() != header.size()) {
                break;
            }
            html.append("<tr>");
            for (String cell : row) {
                html.append("<td>").append(inline(cell)).append("</td>");
            }
            html.append("</tr>");
            last++;
        }
        html.append("</tbody></table>");
        return last;
    }

    private static void flush(
            List<String> paragraph, List<StringBuilder> unordered, List<StringBuilder> ordered, StringBuilder html) {
        flushParagraph(paragraph, html);
        flushUnordered(unordered, html);
        flushOrdered(ordered, html);
    }

    private static void flushParagraph(List<String> paragraph, StringBuilder html) {
        if (!paragraph.isEmpty()) {
            html.append("<p>").append(inline(String.join(" ", paragraph))).append("</p>");
            paragraph.clear();
        }
    }

    private static void flushUnordered(List<StringBuilder> items, StringBuilder html) {
        if (!items.isEmpty()) {
            html.append("<ul>");
            for (StringBuilder item : items) {
                html.append("<li>").append(inline(item.toString())).append("</li>");
            }
            html.append("</ul>");
            items.clear();
        }
    }

    private static void flushOrdered(List<StringBuilder> items, StringBuilder html) {
        if (!items.isEmpty()) {
            html.append("<ol>");
            for (StringBuilder item : items) {
                html.append("<li>").append(inline(item.toString())).append("</li>");
            }
            html.append("</ol>");
            items.clear();
        }
    }

    private static String escape(String text) {
        return text.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&#39;");
    }
}
