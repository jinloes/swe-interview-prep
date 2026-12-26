package com.jinloes.trace_analyzer;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class TraceAnalyzerTest {
    private static final Path PROJECT = Path.of("trace-analyzer");
    private static final String PRICES = PROJECT.resolve("starter/data/prices.json").toString();
    private static final String PART_1 = PROJECT.resolve("starter/data/spans.jsonl").toString();
    private static final String LIVE = PROJECT.resolve("stages/2/data/spans-live.jsonl").toString();

    private final ByteArrayOutputStream out = new ByteArrayOutputStream();
    private final ByteArrayOutputStream err = new ByteArrayOutputStream();

    @TempDir
    private Path directory;

    @Test
    void reportsPartOneNumbersFromTheAnswerKey() throws IOException {
        assertThat(run(PART_1, PRICES)).isEqualTo(TraceAnalyzer.OK);
        assertThat(rows()).containsExactly(
                "billing 10 1 10.0 0 1330 9800 0.030613 0",
                "research 5 1 20.0 0 15900 22100 0.397200 0",
                "support 8 2 25.0 0 2250 7400 0.032538 1");
        assertThat(err.toString(StandardCharsets.UTF_8))
                .contains("Skipped 1 malformed lines and 0 duplicate spans");
    }

    @Test
    void reportsPartTwoNumbersFromTheAnswerKey() throws IOException {
        assertThat(run(LIVE, PRICES)).isEqualTo(TraceAnalyzer.OK);
        assertThat(rows()).containsExactly(
                "billing 24 4 16.7 1 1310 1480 0.063938 0",
                "research 12 2 16.7 1 15000 21000 1.298400 0",
                "support 16 2 12.5 2 2300 3900 0.057863 0",
                "triage 3 0 0.0 0 600 640 0.001125 0");
        assertThat(err.toString(StandardCharsets.UTF_8))
                .contains("Skipped 0 malformed lines and 26 duplicate spans");
    }

    @Test
    void comparesVersionsLikeTheAnswerKey() throws IOException {
        assertThat(run(LIVE, PRICES, "--compare", "v1", "v2")).isEqualTo(TraceAnalyzer.REGRESSED);
        assertThat(out.toString(StandardCharsets.UTF_8).lines()).containsExactly(
                "billing: REGRESSED (failure rate 8.3% -> 25.0%)",
                "research: ok",
                "support: REGRESSED (p95 2600 ms -> 3900 ms)",
                "triage: only in one version, not compared");
    }

    @Test
    void comparingAVersionWithItselfPasses() throws IOException {
        assertThat(run(LIVE, PRICES, "--compare", "v1", "v1")).isEqualTo(TraceAnalyzer.OK);
    }

    @Test
    void agentMissingFromCandidateIsNotCompared() throws IOException {
        assertThat(run(LIVE, PRICES, "--compare", "v2", "v1")).isEqualTo(TraceAnalyzer.REGRESSED);
        assertThat(out.toString(StandardCharsets.UTF_8))
                .contains("research: REGRESSED (p95 16900 ms -> 21000 ms; cost per run $0.086079 -> $0.115975)")
                .contains("triage: only in one version, not compared");
    }

    @Test
    void handlesAgentWithOnlyUnfinishedRuns() throws IOException {
        String spans = write("""
                {"runId":"r1","spanId":"s1","agent":"solo","version":"v1","kind":"model","model":"small",\
                "inputTokens":4000000,"outputTokens":2000000,"startMs":0,"endMs":5,"status":"ok","extra":true}
                """);
        assertThat(run(spans, PRICES)).isEqualTo(TraceAnalyzer.OK);
        assertThat(rows()).containsExactly("solo 0 0 0.0 1 0 0 3.500000 0");
    }

    @Test
    void skipsSpansThatCannotBeUsed() throws IOException {
        String good = """
                {"runId":"r","spanId":"s","agent":"a","version":"v1","kind":"run","startMs":2,"endMs":9,\
                "inputTokens":0,"outputTokens":0,"status":"ok"}
                """;
        String spans = write(good.replace("\"runId\":\"r\"", "\"runId\":null")
                + good.replace("\"s\"", "null")
                + good.replace("\"a\"", "null")
                + good.replace("\"v1\"", "null")
                + good.replace("\"run\"", "\"job\"")
                + good.replace("\"ok\"", "\"unknown\"")
                + good.replace("\"endMs\":9", "\"endMs\":1")
                + good.replace("\"inputTokens\":0", "\"inputTokens\":-1")
                + good.replace("\"outputTokens\":0", "\"outputTokens\":-1")
                + good);
        run(spans, PRICES);
        assertThat(rows()).containsExactly("a 1 0 0.0 0 7 7 0.000000 0");
        assertThat(err.toString(StandardCharsets.UTF_8)).contains("Skipped 9 malformed lines");
    }

    @Test
    void explainsUsage() throws IOException {
        assertThat(run()).isEqualTo(TraceAnalyzer.BAD_USAGE);
        assertThat(run(LIVE, PRICES, "--diff", "v1", "v2")).isEqualTo(TraceAnalyzer.BAD_USAGE);
        assertThat(err.toString(StandardCharsets.UTF_8)).contains("Usage:");
    }

    private int run(String... args) throws IOException {
        return TraceAnalyzer.run(args, new PrintStream(out, true, StandardCharsets.UTF_8),
                new PrintStream(err, true, StandardCharsets.UTF_8));
    }

    private List<String> rows() {
        return out.toString(StandardCharsets.UTF_8).lines().skip(1)
                .map(line -> line.trim().replaceAll("\\s+", " ")).toList();
    }

    private String write(String content) throws IOException {
        return Files.writeString(directory.resolve("spans.jsonl"), content).toString();
    }
}
