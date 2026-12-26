package com.jinloes.practice;

import java.util.List;

public class Solution {
    public record WindowReport(long windowStart, String service, int count, int p50, int p95, int p99) {
    }

    public Solution(long windowMillis, long allowedLatenessMillis) {
        throw new UnsupportedOperationException("Implement Windowed Latency Percentiles");
    }

    public boolean addSample(String service, long timestamp, int latencyMillis) {
        throw new UnsupportedOperationException("Implement addSample");
    }

    public List<WindowReport> drainClosed() {
        throw new UnsupportedOperationException("Implement drainClosed");
    }
}
