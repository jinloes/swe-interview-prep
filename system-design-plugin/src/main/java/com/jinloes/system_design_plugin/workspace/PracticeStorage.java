package com.jinloes.system_design_plugin.workspace;

import com.jinloes.system_design_plugin.catalog.DesignCatalog;
import com.jinloes.system_design_plugin.catalog.DesignCatalog.Problem;
import com.jinloes.system_design_plugin.workspace.DesignWorkspace.Attempt;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;

/**
 * Reports practice disk use and trims recovery snapshots. Only snapshots are ever removed, and each attempt
 * keeps its newest one; diagrams, notes, and reviews go away only when the learner deletes an attempt.
 */
public final class PracticeStorage {
    public static final long MAX_AGE_MILLIS = TimeUnit.DAYS.toMillis(30);
    public static final long MAX_SNAPSHOT_BYTES = 200L * 1024 * 1024;
    static final long INTERVAL_MILLIS = TimeUnit.DAYS.toMillis(1);

    /** {@code reclaimableBytes} is what {@link #deleteOldSnapshots} would free. */
    public record Usage(int attempts, long totalBytes, int snapshots, long reclaimableBytes) {
    }

    private record Snapshot(Path file, long time, long bytes, boolean newest) {
    }

    private final DesignWorkspace workspace;
    private final LongSupplier clock;
    private long nextClean;

    PracticeStorage(DesignWorkspace workspace, LongSupplier clock) {
        this.workspace = workspace;
        this.clock = clock;
    }

    public Path directory() {
        return workspace.attemptsDirectory().getParent();
    }

    public Usage usage() throws IOException {
        List<Attempt> attempts = attempts();
        List<Snapshot> snapshots = snapshots(attempts);
        long total = 0;
        if (Files.isDirectory(directory(), LinkOption.NOFOLLOW_LINKS)) {
            try (var files = Files.walk(directory())) {
                for (Path file : files.filter(path -> Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)).toList()) {
                    total += Files.size(file);
                }
            }
        }
        long reclaimable = snapshots.stream().filter(snapshot -> !snapshot.newest()).mapToLong(Snapshot::bytes).sum();
        return new Usage(attempts.size(), total, snapshots.size(), reclaimable);
    }

    /** Applies the age and size limits at most once a day; returns the bytes freed. */
    public synchronized long cleanIfDue() throws IOException {
        long now = clock.getAsLong();
        if (now < nextClean) {
            return 0;
        }
        nextClean = now + INTERVAL_MILLIS;
        return trim(now - MAX_AGE_MILLIS, MAX_SNAPSHOT_BYTES);
    }

    /** Deletes every snapshot except each attempt's newest; returns the bytes freed. */
    public long deleteOldSnapshots() throws IOException {
        return trim(Long.MAX_VALUE, 0);
    }

    private long trim(long keepSince, long maxBytes) throws IOException {
        synchronized (workspace) {
            List<Snapshot> snapshots = snapshots(attempts());
            long remaining = snapshots.stream().mapToLong(Snapshot::bytes).sum();
            long freed = 0;
            for (Snapshot snapshot : snapshots) {
                if (!snapshot.newest() && (snapshot.time() < keepSince || remaining > maxBytes)) {
                    Files.delete(snapshot.file());
                    remaining -= snapshot.bytes();
                    freed += snapshot.bytes();
                }
            }
            return freed;
        }
    }

    private List<Attempt> attempts() throws IOException {
        List<Attempt> attempts = new ArrayList<>();
        for (Problem problem : DesignCatalog.all()) {
            attempts.addAll(workspace.attempts(problem.id()));
        }
        return attempts;
    }

    /** Snapshots of these attempts, oldest first. */
    private List<Snapshot> snapshots(List<Attempt> attempts) throws IOException {
        List<Snapshot> snapshots = new ArrayList<>();
        for (Attempt attempt : attempts) {
            List<Long> times = workspace.snapshots(attempt.id());
            for (long time : times) {
                Path file = attempt.directory().resolve("snapshots").resolve(time + ".excalidraw");
                snapshots.add(new Snapshot(file, time, Files.size(file), time == times.getFirst()));
            }
        }
        snapshots.sort(Comparator.comparingLong(Snapshot::time));
        return snapshots;
    }
}
