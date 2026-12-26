package com.jinloes.practice;

import java.util.List;
import java.util.Map;

public class Solution {
    public record Span(String id, String parentId, long start, long end) {
    }

    public static Map<String, Long> selfTimes(List<Span> spans) {
        throw new UnsupportedOperationException("Implement selfTimes");
    }
}
