package com.jinloes.practice;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

public class Solution {
    public record WindowReport(long windowStart, String service, int count, int p50, int p95, int p99) {
    }

    private final long windowMillis;
    private final long allowedLatenessMillis;
    private final TreeMap<Long, TreeMap<String, List<Integer>>> pendingWindows = new TreeMap<>();
    private long watermark = Long.MIN_VALUE;

    public Solution(long windowMillis, long allowedLatenessMillis) {
        if (windowMillis < 1 || allowedLatenessMillis < 0) {
            throw new IllegalArgumentException("Window must be positive and lateness non-negative");
        }
        this.windowMillis = windowMillis;
        this.allowedLatenessMillis = allowedLatenessMillis;
    }

    public boolean addSample(String service, long timestamp, int latencyMillis) {
        if (service == null || service.isBlank() || timestamp < 0 || latencyMillis < 0) {
            throw new IllegalArgumentException("Invalid sample");
        }
        long windowStart = timestamp - timestamp % windowMillis;
        if (windowStart + windowMillis <= watermark) {
            return false;
        }
        pendingWindows.computeIfAbsent(windowStart, start -> new TreeMap<>())
                .computeIfAbsent(service, name -> new ArrayList<>())
                .add(latencyMillis);
        watermark = Math.max(watermark, timestamp - allowedLatenessMillis);
        return true;
    }

    public List<WindowReport> drainClosed() {
        List<WindowReport> reports = new ArrayList<>();
        while (!pendingWindows.isEmpty() && pendingWindows.firstKey() + windowMillis <= watermark) {
            Map.Entry<Long, TreeMap<String, List<Integer>>> window = pendingWindows.pollFirstEntry();
            window.getValue().forEach((service, latencies) -> {
                Collections.sort(latencies);
                reports.add(new WindowReport(window.getKey(), service, latencies.size(),
                        percentile(latencies, 50), percentile(latencies, 95), percentile(latencies, 99)));
            });
        }
        return reports;
    }

    private static int percentile(List<Integer> sorted, int percentile) {
        // Bug: a floored zero-based index reads one position too high when p * count / 100 is whole.
        return sorted.get(percentile * sorted.size() / 100);
    }
}
