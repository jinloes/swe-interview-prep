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
        if (isClosed(windowStart)) {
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
        while (!pendingWindows.isEmpty() && isClosed(pendingWindows.firstKey())) {
            Map.Entry<Long, TreeMap<String, List<Integer>>> window = pendingWindows.pollFirstEntry();
            window.getValue().forEach((service, latencies) ->
                    reports.add(summarize(window.getKey(), service, latencies)));
        }
        return reports;
    }

    private boolean isClosed(long windowStart) {
        return windowStart + windowMillis <= watermark;
    }

    private static WindowReport summarize(long windowStart, String service, List<Integer> latencies) {
        Collections.sort(latencies);
        return new WindowReport(windowStart, service, latencies.size(),
                nearestRank(latencies, 50), nearestRank(latencies, 95), nearestRank(latencies, 99));
    }

    private static int nearestRank(List<Integer> sorted, int percentile) {
        long rank = ((long) percentile * sorted.size() + 99) / 100;
        return sorted.get((int) rank - 1);
    }
}
