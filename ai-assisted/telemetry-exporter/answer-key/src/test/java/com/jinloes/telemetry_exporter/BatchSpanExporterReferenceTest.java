package com.jinloes.telemetry_exporter;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

/** Covers choices that the brief doesn't ask for, so practice.sh doesn't run these on attempts. */
@Timeout(value = 10, threadMode = Timeout.ThreadMode.SEPARATE_THREAD)
class BatchSpanExporterReferenceTest {
    private static final ExporterConfig ONE_AT_A_TIME =
            new ExporterConfig(100, 1, Duration.ofMinutes(10), Duration.ofNanos(1));

    @Test
    void impossibleAcceptedCountsAreFailuresAndDoNotStopTheWorker() {
        List<Span> received = new ArrayList<>();
        BatchSpanExporter exporter = new BatchSpanExporter(batch -> {
            String id = batch.get(0).id();
            if (id.equals("negative")) {
                return -1;
            }
            if (id.equals("too-many")) {
                return batch.size() + 1;
            }
            received.addAll(batch);
            return batch.size();
        }, ONE_AT_A_TIME);
        exporter.export(span("negative"));
        exporter.export(span("too-many"));
        exporter.export(span("good"));
        exporter.close();
        assertThat(received).containsExactly(span("good"));
        assertThat(exporter.stats()).isEqualTo(new ExporterStats(1, 0, 2));
    }

    @Test
    void interruptedWorkerStopsRetrying() {
        AtomicInteger attempts = new AtomicInteger();
        BatchSpanExporter exporter = new BatchSpanExporter(batch -> {
            attempts.incrementAndGet();
            Thread.currentThread().interrupt();
            return 0;
        }, ONE_AT_A_TIME);
        exporter.export(span("a"));
        exporter.close();
        assertThat(attempts).hasValue(1);
    }

    private static Span span(String id) {
        return new Span(id, "request", 10);
    }
}
