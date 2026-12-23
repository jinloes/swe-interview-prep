package com.jinloes.system_design_plugin.state;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;

class ProgressFileTest {
    private static final String ATTEMPT = "url-shortener-0123456789abcdef0123456789abcdef";

    @TempDir Path temporary;

    private Path file() {
        return temporary.resolve("practice").resolve("progress.json");
    }

    private DesignProgress started(DesignProgress.Data ideState) {
        DesignProgress progress = new DesignProgress(() -> 1_000L, file());
        if (ideState != null) {
            progress.loadState(ideState);
        }
        progress.initializeComponent();
        return progress;
    }

    private static DesignProgress.Data ideState(String label) {
        DesignProgress source = new DesignProgress(() -> 1_000L);
        source.renameAttempt(ATTEMPT, "url-shortener", label);
        source.appendCoachTurn("attempt:" + ATTEMPT, "assistant", "Shard by “key” <first>");
        return source.getState();
    }

    @Test
    void importsIdeStateOnceThenSurvivesLosingTheIdeConfig() {
        DesignProgress imported = started(ideState("First pass"));
        assertThat(file()).exists();
        imported.select("url-shortener", ATTEMPT);
        imported.appendCoachTurn("attempt:" + ATTEMPT, "user", "Why?");

        DesignProgress afterClean = started(null);
        assertThat(afterClean.attemptLabel(ATTEMPT)).isEqualTo("First pass");
        assertThat(afterClean.selectedAttempt("url-shortener")).isEqualTo(ATTEMPT);
        assertThat(afterClean.coachHistory("attempt:" + ATTEMPT)).extracting(turn -> turn.text)
                .containsExactly("Shard by “key” <first>", "Why?");
        assertThat(started(ideState("Stale copy")).attemptLabel(ATTEMPT)).isEqualTo("First pass");
    }

    @Test
    void setsAsideMalformedProgressAndFallsBackToTheIdeCopy() throws IOException {
        for (String malformed : new String[] {"{\"attempts\": 7}", ""}) {
            Files.createDirectories(file().getParent());
            Files.writeString(file(), malformed);
            assertThat(started(ideState("From IDE")).attemptLabel(ATTEMPT)).isEqualTo("From IDE");
            assertThat(file().resolveSibling(ProgressFile.UNREADABLE)).hasContent(malformed);
            assertThat(started(null).attemptLabel(ATTEMPT)).isEqualTo("From IDE");
        }
    }

    @Test
    void neverReplacesProgressItCouldNotRead() throws IOException {
        Files.createDirectories(file());
        DesignProgress progress = started(ideState("In memory"));
        progress.renameAttempt(ATTEMPT, "url-shortener", "Changed");
        assertThat(progress.attemptLabel(ATTEMPT)).isEqualTo("Changed");
        assertThat(file()).isEmptyDirectory();
    }

    @Test
    void keepsWorkingWhenProgressCannotBeWritten() throws IOException {
        Files.writeString(temporary.resolve("practice"), "blocks the folder");
        DesignProgress progress = started(null);
        progress.select("url-shortener", ATTEMPT);
        assertThat(progress.selectedAttempt("url-shortener")).isEqualTo(ATTEMPT);
    }

    @Test
    void sandboxProgressIsStoredUnderTheHomeDirectory() {
        String home = System.getProperty("user.home");
        System.setProperty("user.home", temporary.toString());
        System.setProperty("system.design.practice.sandbox", "true");
        try {
            new DesignProgress().initializeComponent();
        } finally {
            System.clearProperty("system.design.practice.sandbox");
            System.setProperty("user.home", home);
        }
        assertThat(temporary.resolve(".swe-interview-prep/sandbox/system-design-practice/progress.json")).exists();
    }

    @Test
    void regularIdesKeepUsingTheirOwnConfig() {
        DesignProgress progress = new DesignProgress();
        progress.initializeComponent();
        progress.select("url-shortener", ATTEMPT);
        assertThat(temporary).isEmptyDirectory();
    }
}
