package com.jinloes.practice;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class Solution {
    public record Decision(String traceId, boolean kept, int spanCount) {
    }

    private static final class BufferedTrace {
        private int spanCount;
        private boolean worthKeeping;
        private long lastSpanTime;
    }

    private final int maxSpans;
    private final long idleTimeoutMillis;
    private final long slowSpanMillis;
    private final LinkedHashMap<String, BufferedTrace> leastRecentlyActiveFirst = new LinkedHashMap<>();
    private int bufferedSpans;
    private long currentTime;

    public Solution(int maxSpans, long idleTimeoutMillis, long slowSpanMillis) {
        if (maxSpans < 1 || idleTimeoutMillis < 1 || slowSpanMillis < 0) {
            throw new IllegalArgumentException("Invalid sampler configuration");
        }
        this.maxSpans = maxSpans;
        this.idleTimeoutMillis = idleTimeoutMillis;
        this.slowSpanMillis = slowSpanMillis;
    }

    public List<Decision> addSpan(String traceId, long now, long durationMillis, boolean error) {
        if (traceId == null || traceId.isBlank() || durationMillis < 0) {
            throw new IllegalArgumentException("Invalid span");
        }
        List<Decision> decisions = tick(now);

        BufferedTrace trace = leastRecentlyActiveFirst.get(traceId);
        if (trace == null) {
            trace = new BufferedTrace();
        }
        trace.spanCount++;
        trace.worthKeeping |= error || durationMillis >= slowSpanMillis;
        trace.lastSpanTime = now;
        // Bug: updating an existing entry keeps its first-seen position, so recency is ignored.
        leastRecentlyActiveFirst.put(traceId, trace);
        bufferedSpans++;

        if (bufferedSpans > maxSpans) {
            decisions.add(decideOldest());
        }
        return decisions;
    }

    public List<Decision> tick(long now) {
        if (now < currentTime) {
            throw new IllegalArgumentException("Time moved backwards: " + now + " < " + currentTime);
        }
        currentTime = now;
        List<Decision> decisions = new ArrayList<>();
        while (!leastRecentlyActiveFirst.isEmpty() && now - oldest().getValue().lastSpanTime >= idleTimeoutMillis) {
            decisions.add(decideOldest());
        }
        return decisions;
    }

    private Map.Entry<String, BufferedTrace> oldest() {
        return leastRecentlyActiveFirst.entrySet().iterator().next();
    }

    private Decision decideOldest() {
        Map.Entry<String, BufferedTrace> oldest = oldest();
        String traceId = oldest.getKey();
        BufferedTrace trace = oldest.getValue();
        leastRecentlyActiveFirst.remove(traceId);
        bufferedSpans -= trace.spanCount;
        return new Decision(traceId, trace.worthKeeping, trace.spanCount);
    }
}
