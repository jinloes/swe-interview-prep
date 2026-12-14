package com.jinloes.system_design_plugin.web;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class MarkdownHtmlTest {

    @Test
    void rendersInlineCodeSpans() {
        assertThat(MarkdownHtml.toHtml("Call `isBalanced(input)` first."))
                .isEqualTo("<p>Call <code>isBalanced(input)</code> first.</p>");
    }

    @Test
    void rendersAdjacentCodeSpansSeparately() {
        assertThat(MarkdownHtml.toHtml("The characters `(`, `)`, and `[`."))
                .as("statements write delimiter lists as back-to-back code spans")
                .isEqualTo("<p>The characters <code>(</code>, <code>)</code>, and <code>[</code>.</p>");
    }

    @Test
    void joinsHardWrappedParagraphLinesWithSpaces() {
        assertThat(MarkdownHtml.toHtml("Decide whether a string\nis properly nested."))
                .as("authored line breaks must not survive into the rendered paragraph")
                .isEqualTo("<p>Decide whether a string is properly nested.</p>");
    }

    @Test
    void rendersBulletsAfterALeadingLabelLine() {
        String markdown = """
                Contract
                - `input` is non-null and contains
                  only the six delimiters.
                - Returns true when balanced.""";
        assertThat(MarkdownHtml.toHtml(markdown))
                .as("a section label shares its block with the bullets that follow it")
                .isEqualTo("<p>Contract</p><ul>"
                        + "<li><code>input</code> is non-null and contains only the six delimiters.</li>"
                        + "<li>Returns true when balanced.</li>"
                        + "</ul>");
    }

    @Test
    void separatesBlocksOnBlankLines() {
        assertThat(MarkdownHtml.toHtml("First paragraph.\n\nSecond paragraph."))
                .isEqualTo("<p>First paragraph.</p><p>Second paragraph.</p>");
    }

    @Test
    void escapesHtmlSoStatementsCannotInjectMarkup() {
        assertThat(MarkdownHtml.toHtml("Compare `a < b && c > d`."))
                .as("angle brackets and ampersands appear in generic and boolean examples")
                .isEqualTo("<p>Compare <code>a &lt; b &amp;&amp; c &gt; d</code>.</p>");
    }

    @Test
    void escapesMarkupOutsideCodeSpans() {
        assertThat(MarkdownHtml.toHtml("Use <b> literally."))
                .isEqualTo("<p>Use &lt;b&gt; literally.</p>");
    }

    @Test
    void rendersEmptyInputAsEmptyHtml() {
        assertThat(MarkdownHtml.toHtml("   \n\n  ")).as("blank statement").isEmpty();
    }

    @Test
    void inlineRendersWithoutBlockMarkup() {
        assertThat(MarkdownHtml.inline("pairSum([1, 2], 3)"))
                .as("revealed hints are rendered as inline fragments without block tags")
                .isEqualTo("pairSum([1, 2], 3)");
    }

    @Test
    void escapesSingleAndDoubleQuotesInsideAndOutsideCodeSpans() {
        assertThat(MarkdownHtml.toHtml("Say \"hello\" and `'world'`."))
                .isEqualTo("<p>Say &quot;hello&quot; and <code>&#39;world&#39;</code>.</p>");
        assertThat(MarkdownHtml.inline("Header \"Authorization\" != 'none'"))
                .isEqualTo("Header &quot;Authorization&quot; != &#39;none&#39;");
    }

    @Test
    void rendersSectionSubheadingsWithParagraphsAndBullets() {
        String markdown = """
                ## 1. Core `API` <v1>
                Keep endpoints stateless.
                - `POST /links`
                ##   """;
        assertThat(MarkdownHtml.toHtml(markdown))
                .isEqualTo("<h4>1. Core <code>API</code> &lt;v1&gt;</h4>"
                        + "<p>Keep endpoints stateless.</p>"
                        + "<ul><li><code>POST /links</code> ##</li></ul>");
        assertThat(MarkdownHtml.firstParagraphHtml("Opening prompt.\n\nDetails:\n- One"))
                .isEqualTo("<p>Opening prompt.</p>");
        assertThat(MarkdownHtml.firstParagraphHtml("Single paragraph only."))
                .isEqualTo("<p>Single paragraph only.</p>");
    }

    @Test
    void rendersBoldItalicHeadingsOrderedListsAsteriskBulletsAndFencedCode() {
        String markdown = """
                # Top Heading
                ### Sub Heading
                Use **`PostgreSQL`** and *not* `a * b` for **ACID**.
                * Star bullet
                1. First step
                   continued line
                2. Second step
                - Back to unordered

                ```sql
                SELECT * FROM flags WHERE id < 10;
                ```

                ```
                unclosed <fence>""";
        assertThat(MarkdownHtml.toHtml(markdown))
                .isEqualTo("<h4>Top Heading</h4>"
                        + "<h5>Sub Heading</h5>"
                        + "<p>Use <strong><code>PostgreSQL</code></strong> and <em>not</em> <code>a * b</code> for <strong>ACID</strong>.</p>"
                        + "<ul><li>Star bullet</li></ul>"
                        + "<ol><li>First step continued line</li><li>Second step</li></ol>"
                        + "<ul><li>Back to unordered</li></ul>"
                        + "<pre><code>SELECT * FROM flags WHERE id &lt; 10;</code></pre>"
                        + "<pre><code>unclosed &lt;fence&gt;</code></pre>");
    }

    @Test
    void rendersInlineLatexMathCleanlyWithoutBreakingCurrency() {
        assertThat(MarkdownHtml.toHtml(
                "Costs $5 to $10, with $62^6 \\approx 56.8\\text{B}$ and $\\sqrt{56.8\\text{B}} \\approx 240\\text{K}$ and $\\sim 2.3\\text{M} \\times 500\\text{B}$."))
                .isEqualTo("<p>Costs $5 to $10, with <code>62^6 ≈ 56.8B</code> and <code>√(56.8B) ≈ 240K</code> and <code>~ 2.3M × 500B</code>.</p>");
    }
}
