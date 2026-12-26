package com.jinloes.telemetry_exporter;

public record Span(String id, String name, long durationMillis) {
}
