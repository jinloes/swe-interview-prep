package com.jinloes.practice;

import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Measures how one solution scales. Runs only after the correctness suite passes, inside the
 * isolated verification JVM, and never decides whether an attempt passed.
 */
public final class ComplexityProbe {
    private static final int WARMUP_MIN_REPETITIONS = 40;
    private static final int WARMUP_BATCH = 10;
    private static final long WARMUP_MIN_NANOS = 300_000_000L;
    private static final long WARMUP_MAX_NANOS = 2_000_000_000L;
    private static final int MEASURED_REPETITIONS = 7;
    private static final long TARGET_NANOS = 100_000;
    private static final int MAX_CALLS = 131_072;
    private static final int SLOW_REPETITIONS = 3;
    private static final long SLOW_CALL_NANOS = 250_000_000L;
    private static final long BUDGET_NANOS = 6_000_000_000L;

    public static void main(String[] args) {
        Path directory = Path.of(args.length > 0 ? args[0] : ".practice-results");
        StringBuilder measurements = new StringBuilder();
        String status = "ok";
        String message = "";
        try {
            long deadline = System.nanoTime() + BUDGET_NANOS;
            warmUp();
            // Interleave sizes so identical inputs do not train different branch histories
            // at each size. Keep publishing partial results for the timeout reader.
            List<List<Measurement>> runs = new ArrayList<>();
            for (int size : Workload.SIZES) runs.add(new ArrayList<>());
            long firstRoundStart = System.nanoTime();
            rounds:
            for (int round = 0; round < MEASURED_REPETITIONS; round++) {
                for (int i = 0; i < Workload.SIZES.length; i++) {
                    if (System.nanoTime() > deadline) {
                        message = "Stopped after " + round + " complete rounds to stay within its time budget.";
                        break rounds;
                    }
                    List<Measurement> samples = runs.get(i);
                    if (round >= SLOW_REPETITIONS && samples.stream().anyMatch(m -> m.rawNanos() >= SLOW_CALL_NANOS)) {
                        continue;
                    }
                    int size = Workload.SIZES[i];
                    samples.add(batch(size, Math.max(1, Workload.units(size)), deadline));
                    if (round == 0 || i == Workload.SIZES.length - 1) {
                        summarize(runs, measurements);
                        writeReport(directory, measurements, "failed", "Timed out during measurement.");
                    }
                }
                // Larger inputs may trigger compilation paths the smallest warm-up
                // never reached. Only fast sweeps can afford a full-size warm-up.
                if (round == 0 && System.nanoTime() - firstRoundStart < WARMUP_MIN_NANOS / 4) {
                    long until = Math.min(deadline, firstRoundStart + WARMUP_MIN_NANOS);
                    while (System.nanoTime() < until) {
                        for (int size : Workload.SIZES) {
                            if (System.nanoTime() >= until) break;
                            Workload.run(Workload.prepare(size));
                        }
                    }
                    runs.forEach(List::clear);
                    round = -1;
                }
            }
            summarize(runs, measurements);
        } catch (RuntimeException | StackOverflowError | OutOfMemoryError failure) {
            status = "failed";
            message = failure.getClass().getSimpleName()
                    + (failure.getMessage() == null ? "" : ": " + failure.getMessage());
        }
        String report = formatReport(measurements, status, message);
        writeReport(directory, measurements, status, message);
        System.out.println(report);
    }

    private static String formatReport(StringBuilder measurements, String status, String message) {
        return "schema=1\nunit=" + Workload.UNIT + "\n" + measurements
                + "message=" + message.replace('\n', ' ') + "\nstatus=" + status + "\n";
    }

    private static void writeReport(Path directory, StringBuilder measurements, String status, String message) {
        try {
            Files.createDirectories(directory);
            Files.writeString(directory.resolve("complexity.txt"),
                    formatReport(measurements, status, message), StandardCharsets.UTF_8);
        } catch (IOException exception) {
            System.out.println("Could not write the complexity report: " + exception.getMessage());
        }
    }

    /**
     * Runs the smallest workload until its timing settles, so the first measured size is not
     * inflated by code the JIT has not optimized yet or by a CPU still clocking up from idle. A
     * fixed repetition count finishes before background compilation completes on fast workloads.
     * Warm-up stops once a minimum time has passed and a batch is no more than 10% faster than the
     * previous one, and never runs longer than {@link #WARMUP_MAX_NANOS}.
     */
    private static void warmUp() {
        int size = Arrays.stream(Workload.SIZES).min().orElse(1);
        long started = System.nanoTime();
        long previousBest = Long.MAX_VALUE;
        int repetitions = 0;
        while (true) {
            long best = Long.MAX_VALUE;
            for (int i = 0; i < WARMUP_BATCH && System.nanoTime() - started < WARMUP_MAX_NANOS; i++) {
                Object state = Workload.prepare(size);
                long runStarted = System.nanoTime();
                Workload.run(state);
                best = Math.min(best, System.nanoTime() - runStarted);
                repetitions++;
            }
            long elapsed = System.nanoTime() - started;
            boolean settled = previousBest != Long.MAX_VALUE && best * 10 >= previousBest * 9;
            if (elapsed >= WARMUP_MAX_NANOS
                    || (repetitions >= WARMUP_MIN_REPETITIONS && elapsed >= WARMUP_MIN_NANOS && settled)) {
                return;
            }
            previousBest = best;
        }
    }

    private static void summarize(List<List<Measurement>> runs, StringBuilder measurements) {
        measurements.setLength(0);
        for (int i = 0; i < runs.size(); i++) {
            List<Measurement> samples = runs.get(i);
            if (samples.isEmpty()) break;
            // The lower quartile reduces stalls without relying on a single fastest
            // run. Keep the median for partial or slow sweeps with fewer samples.
            samples.sort(java.util.Comparator.comparingDouble(m -> (double) m.rawNanos() / m.units()));
            Measurement timing = samples.get(samples.size() == MEASURED_REPETITIONS
                    ? samples.size() / 4 : samples.size() / 2);
            measurements.append("size=").append(Workload.SIZES[i])
                    .append(" nanos=").append(timing.nanos())
                    .append(" bytes=").append(median(samples.stream().map(Measurement::bytes).toList()))
                    .append(" rawNanos=").append(timing.rawNanos())
                    .append(" units=").append(timing.units()).append('\n');
        }
    }

    private static Measurement batch(int size, long units, long deadline) {
        long elapsed = 0;
        long bytes = 0;
        int calls = 0;
        Object[] states = new Object[64];
        int chunk = 1;
        do {
            // Grow only for cheap inputs. Never time preparation or reuse mutated state.
            long before = allocatedBytes();
            for (int i = 0; i < chunk; i++) {
                states[i] = Workload.prepare(size);
            }
            long prepared = allocatedBytes();
            long started = System.nanoTime();
            for (int i = 0; i < chunk; i++) {
                Workload.run(states[i]);
            }
            elapsed += System.nanoTime() - started;
            long after = allocatedBytes();
            bytes = bytes < 0 || prepared < 0 || after < 0 ? -1 : bytes + Math.max(0, after - prepared);
            Arrays.fill(states, null);
            calls += chunk;
            if (before >= 0 && prepared - before < 1_048_576) {
                chunk = Math.min(states.length, chunk * 2);
            }
        } while (elapsed < TARGET_NANOS && calls + chunk <= MAX_CALLS && System.nanoTime() < deadline);
        long totalUnits = units * calls;
        return new Measurement(elapsed / totalUnits, bytes < 0 ? -1 : bytes / totalUnits, elapsed, totalUnits);
    }

    private static long median(List<Long> values) {
        List<Long> sorted = values.stream().sorted().toList();
        return sorted.get(sorted.size() / 2);
    }

    /**
     * Total bytes this thread has allocated, which measures auxiliary allocation rather than peak
     * live memory. Peak live size depends on when the collector happens to run, so it is not
     * reported.
     */
    private static long allocatedBytes() {
        var threads = ManagementFactory.getThreadMXBean();
        if (threads instanceof com.sun.management.ThreadMXBean measured
                && measured.isThreadAllocatedMemoryEnabled()) {
            return measured.getCurrentThreadAllocatedBytes();
        }
        return -1;
    }

    private record Measurement(long nanos, long bytes, long rawNanos, long units) {
    }
}
