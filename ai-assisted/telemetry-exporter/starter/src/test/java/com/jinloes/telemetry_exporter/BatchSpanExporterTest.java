package com.jinloes.telemetry_exporter;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

class BatchSpanExporterTest {
    private static final ExporterConfig PAIRS =
            new ExporterConfig(100, 2, Duration.ofMinutes(1), Duration.ofMillis(1));

    @Test
    void sendsFullBatch() throws Exception {
        BlockingQueue<List<Span>> received = new LinkedBlockingQueue<>();
        try (BatchSpanExporter exporter = new BatchSpanExporter(batch -> {
            received.add(List.copyOf(batch));
            return batch.size();
        }, PAIRS)) {
            exporter.export(span("a"));
            exporter.export(span("b"));
            assertThat(received.poll(5, TimeUnit.SECONDS)).containsExactly(span("a"), span("b"));
        }
    }

    @Test
    void closeSendsPartialBatch() {
        List<Span> received = new ArrayList<>();
        BatchSpanExporter exporter = new BatchSpanExporter(batch -> {
            received.addAll(batch);
            return batch.size();
        }, PAIRS);
        exporter.export(span("only"));
        exporter.close();
        assertThat(received).containsExactly(span("only"));
        assertThat(exporter.stats()).isEqualTo(new ExporterStats(1, 0, 0));
    }

    @Test
    void retriesWhenBackendIsUnavailable() {
        AtomicInteger attempts = new AtomicInteger();
        List<Span> received = new ArrayList<>();
        BatchSpanExporter exporter = new BatchSpanExporter(batch -> {
            if (attempts.incrementAndGet() == 1) {
                throw new IOException("Unavailable");
            }
            received.addAll(batch);
            return batch.size();
        }, PAIRS);
        exporter.export(span("a"));
        exporter.close();
        assertThat(received).containsExactly(span("a"));
        assertThat(attempts).hasValue(2);
    }

    @Test
    void dropsSpansAfterClose() {
        BatchSpanExporter exporter = new BatchSpanExporter(List::size, PAIRS);
        exporter.close();
        assertThat(exporter.export(span("late"))).isFalse();
        assertThat(exporter.stats().dropped()).isEqualTo(1);
    }

    private static Span span(String id) {
        return new Span(id, "request", 10);
    }
}
