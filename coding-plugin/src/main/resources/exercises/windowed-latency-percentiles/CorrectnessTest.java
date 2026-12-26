package com.jinloes.practice;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CorrectnessTest {
    @Test
    void nothingIsReportedBeforeAnySampleOrWhileWindowsAreOpen() {
        Solution percentiles = new Solution(10, 0);
        assertThat(percentiles.drainClosed()).isEmpty();
        percentiles.addSample("api", 9, 5);
        assertThat(percentiles.drainClosed()).isEmpty();
    }

    @Test
    void usesNearestRankForOneHundredUnsortedSamples() {
        Solution percentiles = new Solution(1_000, 0);
        for (int i = 0; i < 100; i++) {
            percentiles.addSample("api", i, (i * 37) % 100 + 1);
        }
        percentiles.addSample("api", 1_000, 1);
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(0, "api", 100, 50, 95, 99));
    }

    @Test
    void roundsNearestRankUpForSmallCounts() {
        Solution percentiles = new Solution(10, 0);
        for (int latency : new int[] {50, 10, 40, 20, 30}) {
            percentiles.addSample("api", 1, latency);
        }
        percentiles.addSample("api", 10, 1);
        assertThat(percentiles.drainClosed())
                .as("ranks are ceil(2.5) = 3, ceil(4.75) = 5 and ceil(4.95) = 5")
                .containsExactly(new Solution.WindowReport(0, "api", 5, 30, 50, 50));
    }

    @Test
    void distinguishesP95FromP99() {
        Solution percentiles = new Solution(100, 0);
        for (int i = 1; i <= 40; i++) {
            percentiles.addSample("api", i, i);
        }
        percentiles.addSample("api", 100, 1);
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(0, "api", 40, 20, 38, 40));
    }

    @Test
    void repeatedLatenciesCountSeparately() {
        Solution percentiles = new Solution(10, 0);
        for (int latency : new int[] {7, 900, 7, 7}) {
            percentiles.addSample("api", 2, latency);
        }
        percentiles.addSample("api", 10, 1);
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(0, "api", 4, 7, 900, 900));
    }

    @Test
    void sampleAtWindowEndBelongsToNextWindow() {
        Solution percentiles = new Solution(10, 0);
        percentiles.addSample("api", 10, 5);
        percentiles.addSample("api", 19, 6);
        percentiles.addSample("api", 20, 7);
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(10, "api", 2, 5, 6, 6));
    }

    @Test
    void windowClosesExactlyWhenWatermarkReachesItsEnd() {
        Solution percentiles = new Solution(10, 5);
        percentiles.addSample("api", 2, 8);
        percentiles.addSample("api", 14, 1);
        assertThat(percentiles.drainClosed()).as("watermark is 9").isEmpty();
        percentiles.addSample("api", 15, 1);
        assertThat(percentiles.drainClosed()).as("watermark is 10")
                .containsExactly(new Solution.WindowReport(0, "api", 1, 8, 8, 8));
    }

    @Test
    void lateSampleDoesNotMoveWatermarkBack() {
        Solution percentiles = new Solution(10, 5);
        percentiles.addSample("api", 2, 8);
        percentiles.addSample("api", 15, 1);
        percentiles.addSample("api", 11, 2);
        assertThat(percentiles.addSample("api", 3, 9)).isFalse();
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(0, "api", 1, 8, 8, 8));
    }

    @Test
    void rejectsSampleForClosedWindowThatNeverHadSamples() {
        Solution percentiles = new Solution(10, 0);
        percentiles.addSample("api", 25, 1);
        assertThat(percentiles.addSample("api", 5, 9)).isFalse();
        assertThat(percentiles.drainClosed()).isEmpty();
    }

    @Test
    void oneServiceClosesWindowsForAllServices() {
        Solution percentiles = new Solution(10, 0);
        percentiles.addSample("quiet", 1, 11);
        percentiles.addSample("busy", 30, 1);
        assertThat(percentiles.addSample("quiet", 2, 12)).isFalse();
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(0, "quiet", 1, 11, 11, 11));
    }

    @Test
    void windowStartOutranksServiceName() {
        Solution percentiles = new Solution(10, 20);
        percentiles.addSample("alpha", 12, 1);
        percentiles.addSample("zeta", 3, 2);
        percentiles.addSample("mid", 4, 3);
        percentiles.addSample("zeta", 40, 4);
        assertThat(percentiles.drainClosed()).containsExactly(
                new Solution.WindowReport(0, "mid", 1, 3, 3, 3),
                new Solution.WindowReport(0, "zeta", 1, 2, 2, 2),
                new Solution.WindowReport(10, "alpha", 1, 1, 1, 1));
    }

    @Test
    void ordersServicesInStringOrderRatherThanIgnoringCase() {
        Solution percentiles = new Solution(10, 0);
        percentiles.addSample("alpha", 1, 1);
        percentiles.addSample("Zeta", 2, 2);
        percentiles.addSample("alpha", 10, 3);
        assertThat(percentiles.drainClosed()).containsExactly(
                new Solution.WindowReport(0, "Zeta", 1, 2, 2, 2),
                new Solution.WindowReport(0, "alpha", 1, 1, 1, 1));
    }

    @Test
    void ordersWindowStartsNumerically() {
        Solution percentiles = new Solution(10, 200);
        percentiles.addSample("api", 100, 1);
        percentiles.addSample("api", 90, 2);
        percentiles.addSample("api", 400, 3);
        assertThat(percentiles.drainClosed()).containsExactly(
                new Solution.WindowReport(90, "api", 1, 2, 2, 2),
                new Solution.WindowReport(100, "api", 1, 1, 1, 1));
    }

    @Test
    void laterDrainsReportOnlyNewlyClosedWindows() {
        Solution percentiles = new Solution(10, 0);
        percentiles.addSample("api", 0, 1);
        percentiles.addSample("api", 10, 2);
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(0, "api", 1, 1, 1, 1));
        percentiles.addSample("api", 50, 3);
        assertThat(percentiles.drainClosed())
                .as("empty windows between 20 and 50 are skipped")
                .containsExactly(new Solution.WindowReport(10, "api", 1, 2, 2, 2));
        assertThat(percentiles.drainClosed()).isEmpty();
    }

    @Test
    void handlesTimestampsBeyondIntRange() {
        long base = 999_999_999_999_990L;
        Solution percentiles = new Solution(10, 0);
        percentiles.addSample("api", base, 4);
        percentiles.addSample("api", base + 10, 5);
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(base, "api", 1, 4, 4, 4));
    }

    @Test
    void handlesWindowAndLatenessBeyondIntRange() {
        long window = 5_000_000_000L;
        long lateness = 6_000_000_000L;
        Solution percentiles = new Solution(window, lateness);
        percentiles.addSample("api", window - 1, 4);
        percentiles.addSample("api", window + lateness - 1, 5);
        assertThat(percentiles.drainClosed()).as("watermark is one short of the first window's end").isEmpty();
        percentiles.addSample("api", window + lateness, 6);
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(0, "api", 1, 4, 4, 4));
    }

    @Test
    void acceptsZeroLatencyAndTimestamp() {
        Solution percentiles = new Solution(1, 0);
        assertThat(percentiles.addSample("api", 0, 0)).isTrue();
        percentiles.addSample("api", 1, 3);
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(0, "api", 1, 0, 0, 0));
    }

    @Test
    void rejectsInvalidConfiguration() {
        assertThatThrownBy(() -> new Solution(0, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Solution(10, -1)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void invalidSamplesThrowAndChangeNothing() {
        Solution percentiles = new Solution(10, 0);
        percentiles.addSample("api", 1, 6);
        assertThatThrownBy(() -> percentiles.addSample(null, 500, 1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> percentiles.addSample(" ", 500, 1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> percentiles.addSample("api", 500, -1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> percentiles.addSample("api", -1, 1)).isInstanceOf(IllegalArgumentException.class);
        assertThat(percentiles.addSample("api", 2, 8)).as("the first window must still be open").isTrue();
        percentiles.addSample("api", 10, 1);
        assertThat(percentiles.drainClosed())
                .containsExactly(new Solution.WindowReport(0, "api", 2, 6, 8, 8));
    }
}
