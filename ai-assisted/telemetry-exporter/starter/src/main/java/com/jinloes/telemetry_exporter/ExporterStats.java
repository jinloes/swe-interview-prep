package com.jinloes.telemetry_exporter;

public record ExporterStats(long exported, long dropped, long failed) {
}
