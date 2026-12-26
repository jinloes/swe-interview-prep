package com.jinloes.practice;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ExamplesTest {
    @Test
    void acceptsLateSampleUntilItsWindowCloses() {
        Solution percentiles = new Solution(10, 5);
        assertThat(percentiles.addSample("api", 1, 100)).isTrue();
        assertThat(percentiles.addSample("api", 12, 50)).isTrue();
        assertThat(percentiles.addSample("api", 4, 300)).isTrue();
        assertThat(percentiles.addSample("api", 15, 20)).isTrue();
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(0, "api", 2, 100, 300, 300));
    }

    @Test
    void rejectsSampleForClosedWindowAndReportsOnce() {
        Solution percentiles = new Solution(10, 0);
        assertThat(percentiles.addSample("api", 3, 40)).isTrue();
        assertThat(percentiles.addSample("api", 10, 70)).isTrue();
        assertThat(percentiles.addSample("api", 9, 500)).isFalse();
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(0, "api", 1, 40, 40, 40));
        assertThat(percentiles.drainClosed()).isEmpty();
    }

    @Test
    void ordersReportsByWindowThenService() {
        Solution percentiles = new Solution(10, 10);
        assertThat(percentiles.addSample("web", 5, 30)).isTrue();
        assertThat(percentiles.addSample("api", 12, 90)).isTrue();
        assertThat(percentiles.addSample("api", 3, 10)).isTrue();
        assertThat(percentiles.addSample("web", 30, 60)).isTrue();
        assertThat(percentiles.drainClosed()).containsExactly(
                new Solution.WindowReport(0, "api", 1, 10, 10, 10),
                new Solution.WindowReport(0, "web", 1, 30, 30, 30),
                new Solution.WindowReport(10, "api", 1, 90, 90, 90));
    }
}
