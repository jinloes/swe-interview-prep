package com.jinloes.practice;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ExamplesTest {
    @Test
    void decidesEachTraceOnceItGoesIdle() {
        Solution sampler = new Solution(10, 100, 500);
        assertThat(sampler.addSpan("a", 0, 20, false)).isEmpty();
        assertThat(sampler.addSpan("b", 10, 900, false)).isEmpty();
        assertThat(sampler.addSpan("a", 50, 30, false)).isEmpty();
        assertThat(sampler.tick(110)).containsExactly(new Solution.Decision("b", true, 1));
        assertThat(sampler.tick(150)).containsExactly(new Solution.Decision("a", false, 2));
    }

    @Test
    void decidesLeastRecentlyActiveTraceWhenBufferIsOverFull() {
        Solution sampler = new Solution(3, 1_000, 500);
        assertThat(sampler.addSpan("a", 0, 10, false)).isEmpty();
        assertThat(sampler.addSpan("b", 1, 10, true)).isEmpty();
        assertThat(sampler.addSpan("a", 2, 10, false)).isEmpty();
        assertThat(sampler.addSpan("c", 3, 10, false)).containsExactly(new Solution.Decision("b", true, 1));
    }

    @Test
    void lateSpanStartsNewTraceAfterDecision() {
        Solution sampler = new Solution(5, 10, 500);
        assertThat(sampler.addSpan("a", 0, 700, false)).isEmpty();
        assertThat(sampler.addSpan("a", 10, 5, false)).containsExactly(new Solution.Decision("a", true, 1));
        assertThat(sampler.tick(20)).containsExactly(new Solution.Decision("a", false, 1));
    }
}
