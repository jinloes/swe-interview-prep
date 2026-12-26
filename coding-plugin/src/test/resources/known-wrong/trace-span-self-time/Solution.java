package com.jinloes.practice;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class Solution {
    public record Span(String id, String parentId, long start, long end) {
    }

    public static Map<String, Long> selfTimes(List<Span> spans) {
        Map<String, Span> byId = new HashMap<>();
        Map<String, Long> selfTimes = new HashMap<>();
        for (Span span : spans) {
            if (span.end() < span.start() || byId.put(span.id(), span) != null) {
                throw new IllegalArgumentException("Invalid span: " + span);
            }
            selfTimes.put(span.id(), span.end() - span.start());
        }
        for (Span child : spans) {
            Span parent = byId.get(child.parentId());
            if (parent != null) {
                long from = Math.max(child.start(), parent.start());
                long to = Math.min(child.end(), parent.end());
                // Bug: subtracts each child separately, so overlapping children count twice.
                selfTimes.merge(parent.id(), -Math.max(0, to - from), Long::sum);
            }
        }
        return selfTimes;
    }
}
