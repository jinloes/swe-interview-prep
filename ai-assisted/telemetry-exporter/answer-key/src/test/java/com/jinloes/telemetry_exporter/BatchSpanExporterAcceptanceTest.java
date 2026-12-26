package com.jinloes.telemetry_exporter;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import java.io.IOException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Timeout(value = 10, threadMode = Timeout.ThreadMode.SEPARATE_THREAD)
class BatchSpanExporterAcceptanceTest {
    private static final Duration NEVER = Duration.ofMinutes(10);
    private static final Duration NO_DELAY = Duration.ZERO;

    private final CountDownLatch releaseSender = new CountDownLatch(1);

    @AfterEach
    void unblockSender() {
        releaseSender.countDown();
    }

    @Test
    void sendsPartialBatchWhenNoMoreSpansArrive() throws Exception {
        BlockingQueue<Span> received = new LinkedBlockingQueue<>();
        BatchSpanExporter exporter = new BatchSpanExporter(batch -> {
            received.addAll(batch);
            return batch.size();
        }, new ExporterConfig(100, 10, Duration.ofMillis(200), NO_DELAY));
        exporter.export(span("lonely"));
        assertThat(received.poll(3, TimeUnit.SECONDS)).isEqualTo(span("lonely"));
        exporter.close();
    }

    @Test
    void closeSendsEveryQueuedBatch() throws Exception {
        List<Span> received = new CopyOnWriteArrayList<>();
        List<Span> spans = IntStream.range(0, 7).mapToObj(i -> span("s" + i)).toList();
        CountDownLatch queueFilled = new CountDownLatch(1);
        AtomicReference<BatchSpanExporter> exporter = new AtomicReference<>();
        Thread closer = new Thread(() -> exporter.get().close());
        exporter.set(new BatchSpanExporter(batch -> {
            if (received.isEmpty()) {
                // Queue more spans during the first send, then finish it only once close() is waiting.
                spans.subList(2, 7).forEach(exporter.get()::export);
                queueFilled.countDown();
                awaitWaiting(closer);
            }
            received.addAll(batch);
            return batch.size();
        }, new ExporterConfig(100, 2, NEVER, NO_DELAY)));
        exporter.get().export(spans.get(0));
        exporter.get().export(spans.get(1));
        queueFilled.await();
        closer.start();
        closer.join();
        assertThat(received).containsExactlyElementsOf(spans);
        assertThat(exporter.get().stats()).isEqualTo(new ExporterStats(7, 0, 0));
    }

    @Test
    void slowSenderDoesNotBlockExport() throws Exception {
        CountDownLatch sending = new CountDownLatch(1);
        BatchSpanExporter exporter = blockedExporter(sending, new ExporterConfig(100, 1, NEVER, NO_DELAY));
        exporter.export(span("first"));
        sending.await();
        assertThat(CompletableFuture.supplyAsync(() -> exporter.export(span("second"))))
                .succeedsWithin(Duration.ofSeconds(2))
                .isEqualTo(true);
        releaseSender.countDown();
        exporter.close();
    }

    @Test
    void retrySendsOnlySpansThatWereNotAccepted() {
        List<Span> accepted = new CopyOnWriteArrayList<>();
        AtomicInteger calls = new AtomicInteger();
        BatchSpanExporter exporter = new BatchSpanExporter(batch -> {
            int count = calls.incrementAndGet() == 1 ? 1 : batch.size();
            accepted.addAll(batch.subList(0, count));
            return count;
        }, new ExporterConfig(100, 3, NEVER, NO_DELAY));
        exporter.export(span("a"));
        exporter.export(span("b"));
        exporter.export(span("c"));
        exporter.close();
        assertThat(accepted).containsExactly(span("a"), span("b"), span("c"));
        assertThat(exporter.stats()).isEqualTo(new ExporterStats(3, 0, 0));
    }

    @Test
    void senderExceptionDoesNotStopLaterBatches() throws Exception {
        BlockingQueue<Span> received = new LinkedBlockingQueue<>();
        BatchSpanExporter exporter = new BatchSpanExporter(batch -> {
            if (batch.contains(span("bad"))) {
                throw new IllegalStateException("Cannot serialize span");
            }
            received.addAll(batch);
            return batch.size();
        }, new ExporterConfig(100, 1, NEVER, NO_DELAY));
        exporter.export(span("bad"));
        exporter.export(span("good"));
        assertThat(received.poll(3, TimeUnit.SECONDS)).isEqualTo(span("good"));
        exporter.close();
        assertThat(exporter.stats()).isEqualTo(new ExporterStats(1, 0, 1));
    }

    @Test
    void senderMayKeepTheBatch() {
        List<List<Span>> kept = new CopyOnWriteArrayList<>();
        BatchSpanExporter exporter = new BatchSpanExporter(batch -> {
            kept.add(batch);
            return batch.size();
        }, new ExporterConfig(100, 2, NEVER, NO_DELAY));
        exporter.export(span("a"));
        exporter.export(span("b"));
        exporter.close();
        assertThat(kept).containsExactly(List.of(span("a"), span("b")));
    }

    @Test
    void countsDroppedSpansWhenQueueIsFull() throws Exception {
        CountDownLatch sending = new CountDownLatch(1);
        BatchSpanExporter exporter = blockedExporter(sending, new ExporterConfig(2, 1, NEVER, NO_DELAY));
        exporter.export(span("sending"));
        sending.await();
        assertThat(exporter.export(span("queued-1"))).isTrue();
        assertThat(exporter.export(span("queued-2"))).isTrue();
        assertThat(exporter.export(span("dropped"))).isFalse();
        releaseSender.countDown();
        exporter.close();
        assertThat(exporter.stats()).isEqualTo(new ExporterStats(3, 1, 0));
    }

    @Test
    void countsSpansAsFailedAfterThreeAttempts() {
        AtomicInteger attempts = new AtomicInteger();
        BatchSpanExporter exporter = new BatchSpanExporter(batch -> {
            attempts.incrementAndGet();
            throw new IOException("Unavailable");
        }, new ExporterConfig(100, 2, NEVER, NO_DELAY));
        exporter.export(span("a"));
        exporter.export(span("b"));
        exporter.close();
        assertThat(attempts).hasValue(3);
        assertThat(exporter.stats()).isEqualTo(new ExporterStats(0, 0, 2));
    }

    @Test
    void concurrentProducersLoseNothing() throws Exception {
        List<Span> received = new CopyOnWriteArrayList<>();
        BatchSpanExporter exporter = new BatchSpanExporter(batch -> {
            received.addAll(batch);
            return batch.size();
        }, new ExporterConfig(10_000, 50, Duration.ofMillis(5), NO_DELAY));
        List<Thread> producers = new ArrayList<>();
        for (int p = 0; p < 4; p++) {
            String prefix = "p" + p + "-";
            producers.add(new Thread(() ->
                    IntStream.range(0, 500).forEach(i -> exporter.export(span(prefix + i)))));
        }
        producers.forEach(Thread::start);
        for (Thread producer : producers) {
            producer.join();
        }
        exporter.close();
        assertThat(received).hasSize(2_000).doesNotHaveDuplicates();
        assertThat(exporter.stats()).isEqualTo(new ExporterStats(2_000, 0, 0));
    }

    @Test
    void closeKeepsCallersInterruptAndCanBeCalledTwice() {
        BatchSpanExporter exporter = new BatchSpanExporter(
                List::size, new ExporterConfig(100, 1, NEVER, NO_DELAY));
        Thread.currentThread().interrupt();
        exporter.close();
        assertThat(Thread.interrupted()).isTrue();
        exporter.close();
        assertThat(exporter.export(span("late"))).isFalse();
    }

    @Test
    void rejectsInvalidConfig() {
        assertThatThrownBy(() -> new ExporterConfig(10, 0, NEVER, NO_DELAY))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ExporterConfig(1, 2, NEVER, NO_DELAY))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ExporterConfig(1, 1, Duration.ZERO, NO_DELAY))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ExporterConfig(1, 1, Duration.ofMillis(-1), NO_DELAY))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ExporterConfig(1, 1, NEVER, Duration.ofMillis(-1)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private BatchSpanExporter blockedExporter(CountDownLatch sending, ExporterConfig config) {
        return new BatchSpanExporter(batch -> {
            sending.countDown();
            try {
                releaseSender.await();
            } catch (InterruptedException e) {
                throw new IOException(e);
            }
            return batch.size();
        }, config);
    }

    private static void awaitWaiting(Thread thread) {
        Set<Thread.State> waiting =
                EnumSet.of(Thread.State.BLOCKED, Thread.State.WAITING, Thread.State.TIMED_WAITING);
        while (!waiting.contains(thread.getState())) {
            Thread.onSpinWait();
        }
    }

    private static Span span(String id) {
        return new Span(id, "request", 10);
    }
}
