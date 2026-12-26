package com.jinloes.practice;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class Solution {
    public record Span(String id, String parentId, long start, long end) {
    }

    public static Map<String, Long> selfTimes(List<Span> spans) {
        Set<String> ids = new HashSet<>();
        for (Span span : spans) {
            if (span.end() < span.start()) {
                throw new IllegalArgumentException("Span ends before it starts: " + span);
            }
            if (!ids.add(span.id())) {
                throw new IllegalArgumentException("Duplicate span ID: " + span.id());
            }
        }

        Map<String, List<Span>> childrenByParent = new HashMap<>();
        for (Span span : spans) {
            if (span.parentId() != null && ids.contains(span.parentId())) {
                childrenByParent.computeIfAbsent(span.parentId(), id -> new ArrayList<>()).add(span);
            }
        }

        Map<String, Long> selfTimes = new HashMap<>();
        for (Span span : spans) {
            List<Span> children = childrenByParent.getOrDefault(span.id(), new ArrayList<>());
            selfTimes.put(span.id(), span.end() - span.start() - coveredTime(span, children));
        }
        return selfTimes;
    }

    private static long coveredTime(Span parent, List<Span> children) {
        children.sort(Comparator.comparingLong(Span::start));
        long covered = 0;
        long coveredUntil = parent.start();
        for (Span child : children) {
            long from = Math.max(child.start(), coveredUntil);
            long to = Math.min(child.end(), parent.end());
            if (to > from) {
                covered += to - from;
                coveredUntil = to;
            }
        }
        return covered;
    }
}
