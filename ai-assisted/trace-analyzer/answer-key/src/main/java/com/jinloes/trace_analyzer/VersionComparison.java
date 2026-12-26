package com.jinloes.trace_analyzer;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Checks a candidate version of an agent against its baseline. */
final class VersionComparison {
    private static final double MAX_FAILURE_POINTS = 5;
    private static final double MAX_GROWTH = 1.20;

    private VersionComparison() {
    }

    /** Returns one reason per limit that the candidate broke, or an empty list if it's fine. */
    static List<String> regressions(AgentReport baseline, AgentReport candidate) {
        List<String> reasons = new ArrayList<>();
        if (candidate.failurePercent() - baseline.failurePercent() > MAX_FAILURE_POINTS) {
            reasons.add(String.format(Locale.ROOT, "failure rate %.1f%% -> %.1f%%",
                    baseline.failurePercent(), candidate.failurePercent()));
        }
        if (candidate.p95Ms() > baseline.p95Ms() * MAX_GROWTH) {
            reasons.add(String.format(Locale.ROOT, "p95 %d ms -> %d ms", baseline.p95Ms(), candidate.p95Ms()));
        }
        if (candidate.costPerRun() > baseline.costPerRun() * MAX_GROWTH) {
            reasons.add(String.format(Locale.ROOT, "cost per run $%.6f -> $%.6f",
                    baseline.costPerRun(), candidate.costPerRun()));
        }
        return reasons;
    }
}
