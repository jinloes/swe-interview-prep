package com.jinloes.system_design_plugin.workspace;

import com.jinloes.system_design_plugin.catalog.DesignCatalog;
import com.jinloes.system_design_plugin.workspace.DesignWorkspace.Attempt;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;

class PracticeStorageTest {
    private static final long NOW = TimeUnit.DAYS.toMillis(100);
    private static final long OLD = NOW - PracticeStorage.MAX_AGE_MILLIS - 1;

    @TempDir Path temporary;

    private final AtomicLong clock = new AtomicLong(NOW);

    private final DesignWorkspace[] cached = new DesignWorkspace[1];

    private DesignWorkspace workspace() {
        if (cached[0] == null) {
            cached[0] = new DesignWorkspace(temporary, UUID::randomUUID, clock::get);
        }
        return cached[0];
    }

    private void snapshot(Attempt attempt, long time, long bytes) throws IOException {
        Path folder = Files.createDirectories(attempt.directory().resolve("snapshots"));
        try (var file = new RandomAccessFile(folder.resolve(time + ".excalidraw").toFile(), "rw")) {
            file.setLength(bytes);
        }
    }

    @Test
    void agesOutOldSnapshotsButKeepsTheNewestAndAllLearnerWork() throws IOException {
        Attempt idle = workspace().create(DesignCatalog.all().get(0));
        Attempt active = workspace().create(DesignCatalog.all().get(1));
        Files.writeString(idle.notes(), "my notes");
        Files.createDirectory(idle.feedbackDirectory());
        Files.writeString(idle.feedbackDirectory().resolve("1.json"), "{}");
        snapshot(idle, OLD - 1, 10);
        snapshot(idle, OLD, 10);
        snapshot(active, OLD, 10);
        snapshot(active, NOW, 10);

        assertThat(workspace().storage().cleanIfDue()).isEqualTo(20);
        assertThat(workspace().snapshots(idle.id())).containsExactly(OLD);
        assertThat(workspace().snapshots(active.id())).containsExactly(NOW);
        assertThat(idle.notes()).hasContent("my notes");
        assertThat(idle.diagram()).exists();
        assertThat(idle.feedbackDirectory().resolve("1.json")).exists();

        snapshot(active, OLD, 10);
        assertThat(workspace().storage().cleanIfDue()).isZero();
        clock.addAndGet(PracticeStorage.INTERVAL_MILLIS);
        assertThat(workspace().storage().cleanIfDue()).isEqualTo(10);
    }

    @Test
    void removesOldestSnapshotsAcrossAttemptsWhenOverTheSizeLimit() throws IOException {
        Attempt first = workspace().create(DesignCatalog.all().get(0));
        Attempt second = workspace().create(DesignCatalog.all().get(1));
        long half = PracticeStorage.MAX_SNAPSHOT_BYTES / 2;
        snapshot(first, NOW - 4, half);
        snapshot(first, NOW - 1, 1);
        snapshot(second, NOW - 3, half);
        snapshot(second, NOW - 2, 1);

        assertThat(workspace().storage().cleanIfDue()).isEqualTo(half);
        assertThat(workspace().snapshots(first.id())).containsExactly(NOW - 1);
        assertThat(workspace().snapshots(second.id())).containsExactly(NOW - 2, NOW - 3);
    }

    @Test
    void reportsUsageAndDeletesAllButTheNewestSnapshotOnRequest() throws IOException {
        assertThat(workspace().storage().usage()).isEqualTo(new PracticeStorage.Usage(0, 0, 0, 0));
        Attempt attempt = workspace().create(DesignCatalog.all().getFirst());
        snapshot(attempt, NOW - 2, 100);
        snapshot(attempt, NOW - 1, 50);
        long work = Files.size(attempt.diagram()) + Files.size(attempt.notes());

        assertThat(workspace().storage().usage()).isEqualTo(new PracticeStorage.Usage(1, work + 150, 2, 100));
        assertThat(workspace().storage().deleteOldSnapshots()).isEqualTo(100);
        assertThat(workspace().snapshots(attempt.id())).containsExactly(NOW - 1);
        assertThat(workspace().storage().usage()).isEqualTo(new PracticeStorage.Usage(1, work + 50, 1, 0));
    }
}
