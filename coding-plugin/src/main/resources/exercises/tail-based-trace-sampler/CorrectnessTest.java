package com.jinloes.practice;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CorrectnessTest {
    @Test
    void tickOnEmptySamplerDecidesNothing() {
        assertThat(new Solution(1, 1, 0).tick(1_000)).isEmpty();
    }

    @Test
    void traceBecomesIdleExactlyAtTimeout() {
        Solution sampler = new Solution(10, 100, 500);
        sampler.addSpan("a", 5, 1, false);
        assertThat(sampler.tick(104)).isEmpty();
        assertThat(sampler.tick(105)).containsExactly(new Solution.Decision("a", false, 1));
        assertThat(sampler.tick(500)).as("a decided trace leaves the buffer").isEmpty();
    }

    @Test
    void newSpanRestartsIdleTimeout() {
        Solution sampler = new Solution(10, 100, 500);
        sampler.addSpan("a", 0, 1, false);
        sampler.addSpan("a", 99, 1, false);
        assertThat(sampler.tick(198)).isEmpty();
        assertThat(sampler.tick(199)).containsExactly(new Solution.Decision("a", false, 2));
    }

    @Test
    void durationEqualToSlowThresholdKeepsTrace() {
        Solution sampler = new Solution(10, 10, 500);
        sampler.addSpan("slow", 0, 500, false);
        sampler.addSpan("fast", 1, 499, false);
        assertThat(sampler.tick(50)).containsExactly(
                new Solution.Decision("slow", true, 1),
                new Solution.Decision("fast", false, 1));
    }

    @Test
    void slowSpanDoesNotDependOnTotalDuration() {
        Solution sampler = new Solution(10, 10, 500);
        sampler.addSpan("a", 0, 300, false);
        sampler.addSpan("a", 1, 300, false);
        assertThat(sampler.tick(50)).containsExactly(new Solution.Decision("a", false, 2));
    }

    @Test
    void earlierErrorIsRememberedAfterHealthySpans() {
        Solution sampler = new Solution(10, 10, 500);
        sampler.addSpan("a", 0, 1, true);
        sampler.addSpan("a", 1, 1, false);
        sampler.addSpan("a", 2, 1, false);
        assertThat(sampler.tick(50)).containsExactly(new Solution.Decision("a", true, 3));
    }

    @Test
    void idleTracesAreDecidedByOldestLatestSpanFirst() {
        Solution sampler = new Solution(10, 100, 500);
        sampler.addSpan("a", 0, 1, false);
        sampler.addSpan("c", 1, 1, false);
        sampler.addSpan("b", 2, 1, false);
        sampler.addSpan("a", 3, 1, false);
        assertThat(sampler.tick(500)).extracting(Solution.Decision::traceId).containsExactly("c", "b", "a");
    }

    @Test
    void equalTimesUseCallOrder() {
        Solution sampler = new Solution(10, 100, 500);
        sampler.addSpan("z", 7, 1, false);
        sampler.addSpan("m", 7, 1, false);
        sampler.addSpan("a", 7, 1, false);
        sampler.addSpan("z", 7, 1, false);
        assertThat(sampler.tick(107)).extracting(Solution.Decision::traceId).containsExactly("m", "a", "z");
    }

    @Test
    void bufferMayHoldExactlyMaxSpans() {
        Solution sampler = new Solution(3, 1_000, 500);
        assertThat(sampler.addSpan("a", 0, 1, false)).isEmpty();
        assertThat(sampler.addSpan("b", 1, 1, false)).isEmpty();
        assertThat(sampler.addSpan("b", 2, 1, false)).isEmpty();
        assertThat(sampler.addSpan("b", 3, 1, false)).containsExactly(new Solution.Decision("a", false, 1));
    }

    @Test
    void oversizedSingleTraceIsDecidedWithItsNewSpan() {
        Solution sampler = new Solution(2, 1_000, 500);
        sampler.addSpan("big", 0, 1, false);
        sampler.addSpan("big", 1, 1, false);
        assertThat(sampler.addSpan("big", 2, 1, true)).containsExactly(new Solution.Decision("big", true, 3));
        assertThat(sampler.addSpan("next", 3, 1, false)).as("the buffer was emptied").isEmpty();
    }

    @Test
    void evictionReleasesEverySpanOfTheTrace() {
        Solution sampler = new Solution(3, 1_000, 500);
        sampler.addSpan("a", 0, 1, false);
        sampler.addSpan("a", 1, 1, false);
        sampler.addSpan("b", 2, 1, false);
        assertThat(sampler.addSpan("c", 3, 1, false)).containsExactly(new Solution.Decision("a", false, 2));
        assertThat(sampler.addSpan("d", 4, 1, false)).as("only b, c and d are buffered").isEmpty();
        assertThat(sampler.addSpan("e", 5, 1, false)).containsExactly(new Solution.Decision("b", false, 1));
    }

    @Test
    void idleTracesFreeSpaceBeforeCapacityIsChecked() {
        Solution sampler = new Solution(2, 100, 500);
        sampler.addSpan("old", 0, 1, false);
        sampler.addSpan("recent", 90, 1, false);
        assertThat(sampler.addSpan("new", 100, 1, false))
                .containsExactly(new Solution.Decision("old", false, 1));
        assertThat(sampler.tick(190)).containsExactly(new Solution.Decision("recent", false, 1));
    }

    @Test
    void addSpanDecidesEveryIdleTraceBeforeBufferingTheSpan() {
        Solution sampler = new Solution(10, 100, 500);
        sampler.addSpan("b", 0, 1, false);
        sampler.addSpan("a", 1, 1, true);
        sampler.addSpan("recent", 90, 1, false);
        assertThat(sampler.addSpan("a", 101, 1, false)).containsExactly(
                new Solution.Decision("b", false, 1),
                new Solution.Decision("a", true, 1));
        assertThat(sampler.tick(500)).containsExactly(
                new Solution.Decision("recent", false, 1),
                new Solution.Decision("a", false, 1));
    }

    @Test
    void decidedTraceDoesNotLeakItsErrorIntoReusedId() {
        Solution sampler = new Solution(1, 1_000, 500);
        sampler.addSpan("a", 0, 1, true);
        assertThat(sampler.addSpan("a", 1, 1, false)).containsExactly(new Solution.Decision("a", true, 2));
        assertThat(sampler.addSpan("a", 2, 1, false)).isEmpty();
        assertThat(sampler.tick(5_000)).containsExactly(new Solution.Decision("a", false, 1));
    }

    @Test
    void hugeTimeoutDoesNotOverflow() {
        Solution sampler = new Solution(10, Long.MAX_VALUE, 500);
        sampler.addSpan("a", 5, 1, false);
        assertThat(sampler.tick(Long.MAX_VALUE)).isEmpty();
    }

    @Test
    void rejectsInvalidConfiguration() {
        assertThatThrownBy(() -> new Solution(0, 1, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Solution(1, 0, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Solution(1, 1, -1)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejectedCallsChangeNothing() {
        Solution sampler = new Solution(10, 100, 500);
        sampler.addSpan("a", 50, 1, false);
        assertThatThrownBy(() -> sampler.addSpan("a", 49, 1, true)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> sampler.tick(49)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> sampler.addSpan(null, 900, 1, true)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> sampler.addSpan(" ", 900, 1, true)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> sampler.addSpan("a", 900, -1, true)).isInstanceOf(IllegalArgumentException.class);
        assertThat(sampler.addSpan("a", 60, 1, false)).as("time must still be 50").isEmpty();
        assertThat(sampler.tick(160)).containsExactly(new Solution.Decision("a", false, 2));
    }

    @Test
    void rejectsNegativeTime() {
        Solution sampler = new Solution(10, 100, 500);
        assertThatThrownBy(() -> sampler.addSpan("a", -1, 1, false)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> sampler.tick(-1)).isInstanceOf(IllegalArgumentException.class);
    }
}
