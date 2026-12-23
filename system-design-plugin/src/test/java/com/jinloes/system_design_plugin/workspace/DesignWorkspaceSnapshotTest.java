package com.jinloes.system_design_plugin.workspace;

import com.jinloes.system_design_plugin.catalog.DesignCatalog;
import com.jinloes.system_design_plugin.web.PageEvent;
import com.jinloes.system_design_plugin.workspace.DesignWorkspace.Attempt;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DesignWorkspaceSnapshotTest {
    private static final String SANDBOX = "system.design.practice.sandbox";

    @TempDir Path temporary;

    private final AtomicLong clock = new AtomicLong(100_000);

    private DesignWorkspace workspace() {
        return new DesignWorkspace(temporary, UUID::randomUUID, clock::get);
    }

    @Test
    void sandboxAttemptsLiveInTheHomeDirectoryRatherThanTheIdeConfig() {
        String previous = System.getProperty(SANDBOX);
        System.setProperty(SANDBOX, "true");
        try {
            assertThat(new DesignWorkspace().attemptsDirectory()).isEqualTo(
                    Path.of(System.getProperty("user.home"), ".swe-interview-prep", "sandbox",
                            "system-design-practice", "attempts"));
        } finally {
            if (previous == null) {
                System.clearProperty(SANDBOX);
            } else {
                System.setProperty(SANDBOX, previous);
            }
        }
    }

    @Test
    void refusesASnapshotFolderThatIsNotADirectory() throws IOException {
        DesignWorkspace workspace = workspace();
        Attempt attempt = workspace.create(DesignCatalog.all().getFirst());
        Files.writeString(attempt.directory().resolve("snapshots"), "not a folder");
        assertThatThrownBy(() -> workspace.snapshots(attempt.id()))
                .isInstanceOf(IOException.class).hasMessageContaining("snapshot directory");
    }

    @Test
    void neverLoadsAnOversizedSnapshotButKeepsTakingNewOnes() throws IOException {
        DesignWorkspace workspace = workspace();
        Attempt attempt = workspace.create(DesignCatalog.all().getFirst());
        Path folder = Files.createDirectory(attempt.directory().resolve("snapshots"));
        Files.write(folder.resolve("1.excalidraw"), new byte[PageEvent.MAX_SCENE_BYTES + 1]);

        assertThatThrownBy(() -> workspace.recover(attempt.id(), 1))
                .isInstanceOf(IOException.class).hasMessageContaining("10 MiB");
        workspace.snapshot(attempt.id(), DesignWorkspace.EMPTY_SCENE);
        assertThat(workspace.snapshots(attempt.id())).containsExactly(100_000L, 1L);
    }
}
