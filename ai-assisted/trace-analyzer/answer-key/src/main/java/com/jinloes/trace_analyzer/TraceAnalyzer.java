package com.jinloes.trace_analyzer;

import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.SortedMap;
import java.util.TreeSet;

final class TraceAnalyzer {
    static final int OK = 0;
    static final int REGRESSED = 1;
    static final int BAD_USAGE = 2;

    private TraceAnalyzer() {
    }

    static int run(String[] args, PrintStream out, PrintStream err) throws IOException {
        boolean comparing = args.length == 5 && "--compare".equals(args[2]);
        if (args.length != 2 && !comparing) {
            err.println("Usage: <spans.jsonl> <prices.json> [--compare <baseline> <candidate>]");
            return BAD_USAGE;
        }
        SpanFile file = SpanFile.read(Path.of(args[0]));
        Map<String, Price> prices = Price.readAll(Path.of(args[1]));
        err.printf("Skipped %d malformed lines and %d duplicate spans%n",
                file.malformedLines(), file.duplicateSpans());

        if (comparing) {
            return compare(reportsFor(args[3], file, prices), reportsFor(args[4], file, prices), out);
        }
        printReport(AgentReport.byAgent(file.spans(), prices), out);
        return OK;
    }

    private static SortedMap<String, AgentReport> reportsFor(
            String version, SpanFile file, Map<String, Price> prices) {
        List<Span> spans = file.spans().stream().filter(span -> version.equals(span.version())).toList();
        return AgentReport.byAgent(spans, prices);
    }

    private static void printReport(SortedMap<String, AgentReport> reports, PrintStream out) {
        out.printf("%-10s %5s %7s %9s %11s %8s %8s %11s %9s%n",
                "agent", "runs", "failed", "failure%", "unfinished", "p50 ms", "p95 ms", "cost USD", "unpriced");
        for (AgentReport report : reports.values()) {
            out.printf(Locale.ROOT, "%-10s %5d %7d %9.1f %11d %8d %8d %11.6f %9d%n",
                    report.agent(), report.runs(), report.failed(), report.failurePercent(), report.unfinished(),
                    report.p50Ms(), report.p95Ms(), report.costUsd(), report.unpricedCalls());
        }
    }

    private static int compare(SortedMap<String, AgentReport> baseline,
                               SortedMap<String, AgentReport> candidate, PrintStream out) {
        TreeSet<String> agents = new TreeSet<>(baseline.keySet());
        agents.addAll(candidate.keySet());
        int result = OK;
        for (String agent : agents) {
            if (!baseline.containsKey(agent) || !candidate.containsKey(agent)) {
                out.printf("%s: only in one version, not compared%n", agent);
                continue;
            }
            List<String> reasons = VersionComparison.regressions(baseline.get(agent), candidate.get(agent));
            if (reasons.isEmpty()) {
                out.printf("%s: ok%n", agent);
            } else {
                out.printf("%s: REGRESSED (%s)%n", agent, String.join("; ", reasons));
                result = REGRESSED;
            }
        }
        return result;
    }
}
