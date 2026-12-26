package com.jinloes.trace_analyzer;

import java.math.BigDecimal;
import java.math.MathContext;
import java.util.List;
import java.util.Map;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Totals for one agent. {@code runs} counts finished runs only. {@code costUsd} covers unfinished
 * runs too, and leaves out {@code unpricedCalls}.
 */
record AgentReport(String agent, int runs, int failed, int unfinished, long p50Ms, long p95Ms,
                   BigDecimal costUsd, int unpricedCalls) {

    static SortedMap<String, AgentReport> byAgent(List<Span> spans, Map<String, Price> prices) {
        SortedMap<String, AgentReport> reports = new TreeMap<>();
        spans.stream().collect(Collectors.groupingBy(Span::agent)).forEach((agent, agentSpans) ->
                reports.put(agent, summarize(agent, agentSpans, prices)));
        return reports;
    }

    private static AgentReport summarize(String agent, List<Span> spans, Map<String, Price> prices) {
        List<Span> finished = spans.stream().filter(Span::isRun).toList();
        List<Long> durations = finished.stream().map(Span::durationMs).sorted().toList();
        int failed = (int) finished.stream().filter(Span::failed).count();
        int allRuns = (int) spans.stream().map(Span::runId).distinct().count();

        Map<Boolean, List<Span>> callsByPriced = spans.stream().filter(Span::isModelCall)
                .collect(Collectors.partitioningBy(call -> prices.containsKey(call.model())));
        BigDecimal cost = callsByPriced.get(true).stream()
                .map(call -> prices.get(call.model()).costOf(call))
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        return new AgentReport(agent, finished.size(), failed, allRuns - finished.size(),
                nearestRank(durations, 50), nearestRank(durations, 95), cost, callsByPriced.get(false).size());
    }

    /** Returns 0 when there are no finished runs. */
    private static long nearestRank(List<Long> sorted, int percentile) {
        if (sorted.isEmpty()) {
            return 0;
        }
        return sorted.get((percentile * sorted.size() + 99) / 100 - 1);
    }

    double failurePercent() {
        return runs == 0 ? 0 : 100.0 * failed / runs;
    }

    double costPerRun() {
        return costUsd.divide(BigDecimal.valueOf(runs + unfinished), MathContext.DECIMAL64).doubleValue();
    }
}
