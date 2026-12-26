package com.jinloes.trace_analyzer;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.Arrays;

@JsonIgnoreProperties(ignoreUnknown = true)
record Span(String runId, String spanId, String agent, String version, String kind, String status,
            long startMs, long endMs, String model, long inputTokens, long outputTokens) {
    Span {
        if (runId == null || spanId == null || agent == null || version == null
                || !isOneOf(kind, "run", "model", "tool") || !isOneOf(status, "ok", "error")
                || endMs < startMs || inputTokens < 0 || outputTokens < 0) {
            throw new IllegalArgumentException("Incomplete or inconsistent span");
        }
    }

    private static boolean isOneOf(String value, String... allowed) {
        return Arrays.asList(allowed).contains(value);
    }

    boolean isRun() {
        return "run".equals(kind);
    }

    boolean isModelCall() {
        return "model".equals(kind);
    }

    boolean failed() {
        return "error".equals(status);
    }

    long durationMs() {
        return endMs - startMs;
    }
}
