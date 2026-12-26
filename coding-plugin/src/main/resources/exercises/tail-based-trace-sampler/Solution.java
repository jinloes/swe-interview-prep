package com.jinloes.practice;

import java.util.List;

public class Solution {
    public record Decision(String traceId, boolean kept, int spanCount) {
    }

    public Solution(int maxSpans, long idleTimeoutMillis, long slowSpanMillis) {
        throw new UnsupportedOperationException("Implement Tail-Based Trace Sampler");
    }

    public List<Decision> addSpan(String traceId, long now, long durationMillis, boolean error) {
        throw new UnsupportedOperationException("Implement addSpan");
    }

    public List<Decision> tick(long now) {
        throw new UnsupportedOperationException("Implement tick");
    }
}
