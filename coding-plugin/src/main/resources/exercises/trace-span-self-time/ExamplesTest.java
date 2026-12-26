package com.jinloes.practice;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class ExamplesTest {
    @Test
    void subtractsOverlappingDirectChildrenOnce() {
        assertThat(Solution.selfTimes(List.of(
                new Solution.Span("request", null, 0, 100),
                new Solution.Span("db", "request", 10, 40),
                new Solution.Span("query", "db", 15, 35),
                new Solution.Span("cache", "request", 30, 60),
                new Solution.Span("render", "request", 70, 90))))
                .isEqualTo(Map.of("request", 30L, "db", 10L, "query", 20L, "cache", 30L, "render", 20L));
    }

    @Test
    void clipsChildThatOutlivesItsParent() {
        assertThat(Solution.selfTimes(List.of(
                new Solution.Span("upload", "job", 40, 80),
                new Solution.Span("job", null, 0, 50))))
                .isEqualTo(Map.of("upload", 40L, "job", 40L));
    }

    @Test
    void treatsSpanWithMissingParentAsRoot() {
        assertThat(Solution.selfTimes(List.of(
                new Solution.Span("write", "lost", 5, 9),
                new Solution.Span("read", "write", 6, 7))))
                .isEqualTo(Map.of("write", 3L, "read", 1L));
    }
}
