package com.jinloes.telemetry_exporter;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Queue;
import java.util.concurrent.TimeUnit;

/**
 * Buffers finished spans and sends them in batches from a background thread.
 */
public final class BatchSpanExporter implements AutoCloseable {
    private static final int MAX_ATTEMPTS = 3;

    private record QueuedSpan(Span span, long queuedAtNanos) {
    }

    private final SpanSender sender;
    private final ExporterConfig config;
    private final Thread worker;

    /** Guards every mutable field below. Never held while sending or sleeping. */
    private final Object lock = new Object();
    private final Queue<QueuedSpan> queue = new ArrayDeque<>();
    private boolean closed;
    private long exported;
    private long dropped;
    private long failed;

    public BatchSpanExporter(SpanSender sender, ExporterConfig config) {
        this.sender = sender;
        this.config = config;
        this.worker = new Thread(this::runWorker, "span-exporter");
        this.worker.setDaemon(true);
        this.worker.start();
    }

    /**
     * Queues a span for sending.
     *
     * @return {@code false} if the span was dropped
     */
    public boolean export(Span span) {
        synchronized (lock) {
            if (closed || queue.size() >= config.queueCapacity()) {
                dropped++;
                return false;
            }
            queue.add(new QueuedSpan(span, System.nanoTime()));
            lock.notifyAll();
            return true;
        }
    }

    public ExporterStats stats() {
        synchronized (lock) {
            return new ExporterStats(exported, dropped, failed);
        }
    }

    /**
     * Stops accepting spans, sends everything already queued, and waits for that to finish. Returns
     * early if the calling thread is interrupted.
     */
    @Override
    public void close() {
        synchronized (lock) {
            closed = true;
            lock.notifyAll();
        }
        try {
            worker.join();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private void runWorker() {
        try {
            List<Span> batch = nextBatch();
            while (!batch.isEmpty()) {
                sendWithRetry(batch);
                batch = nextBatch();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    /** Waits for a batch. Returns an empty one only when the exporter is closed and drained. */
    private List<Span> nextBatch() throws InterruptedException {
        synchronized (lock) {
            while (!closed && queue.size() < config.batchSize()) {
                if (queue.isEmpty()) {
                    lock.wait();
                    continue;
                }
                long waitedNanos = System.nanoTime() - queue.element().queuedAtNanos();
                long remainingNanos = config.flushInterval().toNanos() - waitedNanos;
                if (remainingNanos <= 0) {
                    break;
                }
                TimeUnit.NANOSECONDS.timedWait(lock, remainingNanos);
            }
            List<Span> batch = new ArrayList<>(config.batchSize());
            while (!queue.isEmpty() && batch.size() < config.batchSize()) {
                batch.add(queue.remove().span());
            }
            return batch;
        }
    }

    private void sendWithRetry(List<Span> batch) throws InterruptedException {
        List<Span> remaining = List.copyOf(batch);
        for (int attempt = 1; attempt <= MAX_ATTEMPTS && !remaining.isEmpty(); attempt++) {
            if (attempt > 1) {
                TimeUnit.NANOSECONDS.sleep(config.retryDelay().toNanos());
            }
            int accepted = trySend(remaining);
            remaining = List.copyOf(remaining.subList(accepted, remaining.size()));
            synchronized (lock) {
                exported += accepted;
            }
        }
        synchronized (lock) {
            failed += remaining.size();
        }
    }

    private int trySend(List<Span> batch) {
        try {
            int accepted = sender.send(batch);
            if (accepted < 0 || accepted > batch.size()) {
                throw new IllegalStateException("Sender accepted " + accepted + " of " + batch.size());
            }
            return accepted;
        } catch (Exception e) {
            // Customer code can throw anything. One bad batch must not stop the worker.
            return 0;
        }
    }
}
