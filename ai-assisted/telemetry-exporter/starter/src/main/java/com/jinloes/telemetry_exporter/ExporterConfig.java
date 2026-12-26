package com.jinloes.telemetry_exporter;

import java.time.Duration;

public record ExporterConfig(int queueCapacity, int batchSize, Duration flushInterval, Duration retryDelay) {
    public ExporterConfig {
        if (batchSize < 1 || queueCapacity < batchSize) {
            throw new IllegalArgumentException("Need 1 <= batchSize <= queueCapacity");
        }
        if (flushInterval.isNegative() || flushInterval.isZero() || retryDelay.isNegative()) {
            throw new IllegalArgumentException("Need a positive flushInterval and a non-negative retryDelay");
        }
    }
}
