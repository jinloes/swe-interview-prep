package com.jinloes.telemetry_exporter;

import java.io.IOException;
import java.util.List;

/**
 * Sends spans to the telemetry backend. The exporter always calls it from the same thread.
 */
@FunctionalInterface
public interface SpanSender {
    /**
     * Sends a batch of spans.
     *
     * <p>The sender may keep the list after this method returns, for example to log it on another
     * thread.
     *
     * @return how many spans the backend accepted, counted from the front of the batch
     * @throws IOException if the backend accepted none of them
     */
    int send(List<Span> batch) throws IOException;
}
