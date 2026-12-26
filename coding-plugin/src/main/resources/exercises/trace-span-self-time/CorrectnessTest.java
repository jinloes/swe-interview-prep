package com.jinloes.practice;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CorrectnessTest {
    @Test
    void emptyTraceHasNoSelfTimes() {
        assertThat(Solution.selfTimes(List.of())).isEmpty();
    }

    @Test
    void spanWithoutChildrenKeepsItsWholeDuration() {
        assertThat(Solution.selfTimes(List.of(span("only", null, 7, 19)))).isEqualTo(Map.of("only", 12L));
    }

    @Test
    void zeroLengthSpansHaveZeroSelfTimeAndSubtractNothing() {
        assertThat(Solution.selfTimes(List.of(
                span("root", null, 0, 10),
                span("instant", "root", 4, 4),
                span("empty", null, 3, 3))))
                .isEqualTo(Map.of("root", 10L, "instant", 0L, "empty", 0L));
    }

    @Test
    void acceptsDescendantsBeforeAncestors() {
        assertThat(Solution.selfTimes(List.of(
                span("leaf", "middle", 20, 30),
                span("middle", "root", 10, 40),
                span("root", null, 0, 50))))
                .isEqualTo(Map.of("leaf", 10L, "middle", 20L, "root", 20L));
    }

    @Test
    void mergesSiblingsThatArriveOutOfStartOrder() {
        assertThat(Solution.selfTimes(List.of(
                span("root", null, 0, 100),
                span("late", "root", 60, 80),
                span("early", "root", 10, 30),
                span("middle", "root", 20, 65))).get("root"))
                .as("children cover [10, 80)")
                .isEqualTo(30L);
    }

    @Test
    void longSiblingHidesShorterSiblingInsideIt() {
        assertThat(Solution.selfTimes(List.of(
                span("root", null, 0, 100),
                span("long", "root", 10, 90),
                span("short", "root", 20, 30),
                span("tail", "root", 40, 95))).get("root"))
                .as("a contained child must not move the covered end backwards")
                .isEqualTo(15L);
    }

    @Test
    void identicalAndTouchingSiblingsCountEachInstantOnce() {
        assertThat(Solution.selfTimes(List.of(
                span("root", null, 0, 40),
                span("a", "root", 10, 20),
                span("b", "root", 10, 20),
                span("c", "root", 20, 30))).get("root"))
                .isEqualTo(20L);
    }

    @Test
    void childStartingBeforeParentIsClipped() {
        assertThat(Solution.selfTimes(List.of(
                span("parent", null, 100, 200),
                span("early", "parent", 50, 130))))
                .isEqualTo(Map.of("parent", 70L, "early", 80L));
    }

    @Test
    void childOutsideParentSubtractsNothing() {
        assertThat(Solution.selfTimes(List.of(
                span("parent", null, 100, 200),
                span("before", "parent", 10, 90),
                span("after", "parent", 200, 260))).get("parent"))
                .isEqualTo(100L);
    }

    @Test
    void childCoveringWholeParentLeavesZero() {
        assertThat(Solution.selfTimes(List.of(
                span("parent", null, 10, 20),
                span("child", "parent", 0, 30))).get("parent"))
                .isZero();
    }

    @Test
    void grandchildOutsideItsParentDoesNotAffectGrandparent() {
        assertThat(Solution.selfTimes(List.of(
                span("root", null, 0, 100),
                span("child", "root", 10, 20),
                span("grandchild", "child", 15, 70))))
                .isEqualTo(Map.of("root", 90L, "child", 5L, "grandchild", 55L));
    }

    @Test
    void overlappingRootsAndOrphansDoNotAffectEachOther() {
        assertThat(Solution.selfTimes(List.of(
                span("first", null, 0, 50),
                span("second", null, 10, 60),
                span("orphan", "missing", 20, 30))))
                .isEqualTo(Map.of("first", 50L, "second", 50L, "orphan", 10L));
    }

    @Test
    void handlesNanosecondTimestampsBeyondIntRange() {
        long base = 1_790_000_000_000_000_000L;
        assertThat(Solution.selfTimes(List.of(
                span("root", null, base, base + 9_000_000_000L),
                span("a", "root", base + 1_000_000_000L, base + 5_000_000_000L),
                span("b", "root", base + 4_000_000_000L, base + 6_000_000_000L))))
                .isEqualTo(Map.of("root", 4_000_000_000L, "a", 4_000_000_000L, "b", 2_000_000_000L));
    }

    @Test
    void rejectsDuplicateIds() {
        assertThatThrownBy(() -> Solution.selfTimes(List.of(
                span("same", null, 0, 10),
                span("same", null, 20, 30))))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejectsSpanThatEndsBeforeItStarts() {
        assertThatThrownBy(() -> Solution.selfTimes(List.of(span("backwards", null, 10, 9))))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void leavesInputListUnchanged() {
        List<Solution.Span> spans = new ArrayList<>(List.of(
                span("late", "root", 60, 80),
                span("root", null, 0, 100),
                span("early", "root", 10, 30)));
        List<Solution.Span> before = List.copyOf(spans);
        Solution.selfTimes(spans);
        assertThat(spans).containsExactlyElementsOf(before);
    }

    private static Solution.Span span(String id, String parentId, long start, long end) {
        return new Solution.Span(id, parentId, start, end);
    }
}
