package com.jinloes.trace_analyzer;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

class VersionComparisonTest {
    private static final AgentReport BASELINE = report(20, 1_000, "20");

    @Test
    void changesExactlyAtTheLimitsAreAllowed() {
        assertThat(VersionComparison.regressions(BASELINE, report(25, 1_200, "24"))).isEmpty();
    }

    @Test
    void changesJustOverTheLimitsAreRegressions() {
        assertThat(VersionComparison.regressions(BASELINE, report(26, 1_000, "20")))
                .containsExactly("failure rate 20.0% -> 26.0%");
        assertThat(VersionComparison.regressions(BASELINE, report(20, 1_201, "20")))
                .containsExactly("p95 1000 ms -> 1201 ms");
        assertThat(VersionComparison.regressions(BASELINE, report(20, 1_000, "24.01")))
                .containsExactly("cost per run $0.200000 -> $0.240100");
    }

    private static AgentReport report(int failed, long p95Ms, String costUsd) {
        return new AgentReport("agent", 100, failed, 0, 500, p95Ms, new BigDecimal(costUsd), 0);
    }
}
