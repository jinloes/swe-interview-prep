package com.jinloes.telemetry_exporter;

import java.io.IOException;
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

    private final SpanSender sender;
    private final ExporterConfig config;
    private final Queue<Span> queue = new ArrayDeque<>();
    private final Thread worker;
    private volatile boolean running = true;
    private long lastFlushNanos = System.nanoTime();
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
        synchronized (queue) {
            if (!running || queue.size() >= config.queueCapacity()) {
                dropped++;
                return false;
            }
            queue.add(span);
            if (queue.size() >= config.batchSize() || flushIsDue()) {
                queue.notifyAll();
            }
            return true;
        }
    }

    public ExporterStats stats() {
        return new ExporterStats(exported, dropped, failed);
    }

    /**
     * Stops accepting spans and waits for the background thread to finish. Returns early if the
     * calling thread is interrupted.
     */
    @Override
    public void close() {
        running = false;
        synchronized (queue) {
            queue.notifyAll();
        }
        try {
            worker.join();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private void runWorker() {
        List<Span> batch = new ArrayList<>(config.batchSize());
        try {
            do {
                synchronized (queue) {
                    while (running && queue.size() < config.batchSize() && !flushIsDue()) {
                        queue.wait();
                    }
                    while (!queue.isEmpty() && batch.size() < config.batchSize()) {
                        batch.add(queue.remove());
                    }
                    if (!batch.isEmpty()) {
                        sendWithRetry(batch);
                        lastFlushNanos = System.nanoTime();
                    }
                }
                batch.clear();
            } while (running);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private boolean flushIsDue() {
        return !queue.isEmpty()
                && System.nanoTime() - lastFlushNanos >= config.flushInterval().toNanos();
    }

    private void sendWithRetry(List<Span> batch) throws InterruptedException {
        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            if (attempt > 1) {
                TimeUnit.NANOSECONDS.sleep(config.retryDelay().toNanos());
            }
            try {
                if (sender.send(batch) == batch.size()) {
                    exported += batch.size();
                    return;
                }
            } catch (IOException e) {
                // The backend is unavailable, so try again.
            }
        }
        failed += batch.size();
    }
}
