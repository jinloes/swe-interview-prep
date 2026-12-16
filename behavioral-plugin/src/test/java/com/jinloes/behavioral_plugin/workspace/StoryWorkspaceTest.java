package com.jinloes.behavioral_plugin.workspace;

import com.jinloes.behavioral_plugin.catalog.QuestionCatalog;
import com.jinloes.behavioral_plugin.interview.InterviewFeedback;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class StoryWorkspaceTest {
    @Test
    void scopesResultsAndKeepsIndependentFramings(@TempDir Path tempDir) throws IOException {
        var workspace = new StoryWorkspace(tempDir);
        String q = QuestionCatalog.all().getFirst().id();
        String other = QuestionCatalog.all().getLast().id();
        var first = workspace.createAttempt(q, "I led the migration.");
        var copy = workspace.createAttempt(other, workspace.readStory(q, first.id()));
        var families = Map.of(copy.id(), first.id());
        String fp = workspace.fingerprint(q, first.id());
        var feedback = InterviewFeedback.parse("""
                {"verdict":"Hire","dimensions":[{"name":"Ownership","score":3,
                 "evidence":"I led","nextStep":"Explain the choice"}]}
                """);
        workspace.saveFeedback(q, first.id(), new InterviewFeedback.Stored(feedback, fp, "test",
                "2026-12-12T00:00:00Z", "Senior", "mock", "", "Amazon"));
        assertThat(StoryBank.load(workspace, "Senior", "Microsoft", Map.of(), families).best()).isEmpty();
        assertThat(StoryBank.load(workspace, "Mid-Level", "Amazon", Map.of(), families).best()).isEmpty();
        var bank = StoryBank.load(workspace, "Senior", "Amazon", Map.of(), families);
        assertThat(bank.best()).containsOnlyKeys(q);
        assertThat(bank.entries()).hasSize(2).allMatch(e -> e.family().equals(first.id()));
        assertThat(bank.entries().getFirst().results().getFirst().scores()).containsEntry("Ownership", 3);
        var dimension = workspace.feedbackHistory(q, first.id()).getFirst().feedback().dimensions().getFirst();
        assertThat(dimension.evidence()).isEqualTo("I led");
        assertThat(dimension.nextStep()).isEqualTo("Explain the choice");
        Files.writeString(first.storyFile(), "Changed");
        assertThat(StoryBank.load(workspace, "Senior", "Amazon", Map.of(), families).best()).isEmpty();
        assertThat(workspace.readStory(other, copy.id())).isEqualTo("I led the migration.");
    }

    @Test
    void createsReadsFingerprintsStoresFeedbackAndDeletesAttempts(@TempDir Path tempDir) throws IOException {
        StoryWorkspace workspace = new StoryWorkspace(tempDir);
        String qId = QuestionCatalog.all().get(0).id();

        assertThat(workspace.attempts(qId)).isEmpty();
        StoryWorkspace.Attempt attempt = workspace.createAttempt(qId);
        assertThat(attempt.storyFile()).isRegularFile();
        assertThat(workspace.readStory(qId, attempt.id())).contains("## Situation");
        assertThat(workspace.attempts(qId)).hasSize(1);

        String fp1 = workspace.fingerprint(qId, attempt.id());
        Files.writeString(attempt.storyFile(), "Updated STAR story", StandardCharsets.UTF_8);
        String fp2 = workspace.fingerprint(qId, attempt.id());
        assertThat(fp2).isNotEqualTo(fp1);

        assertThat(workspace.feedbackHistory(qId, attempt.id())).isEmpty();
        InterviewFeedback fb = new InterviewFeedback(true, "Hire", "Strong scope.",
                List.of(new InterviewFeedback.Dimension("STAR structure & clarity", 4, List.of("Clear"), List.of())),
                List.of("What would you change?"), List.of(), "{}");
        workspace.saveFeedback(qId, attempt.id(),
                new InterviewFeedback.Stored(fb, fp2, "gpt-test", "2026-12-11T00:00:00Z", "Principal / Staff+", "initial", ""));
        assertThat(workspace.feedbackHistory(qId, attempt.id())).hasSize(1);

        // Corrupt feedback JSON should be skipped without breaking history loading.
        Files.writeString(attempt.directory().resolve(StoryWorkspace.FEEDBACK_DIR).resolve("99999999-corrupt.json"),
                "{not valid json", StandardCharsets.UTF_8);
        assertThat(workspace.feedbackHistory(qId, attempt.id())).hasSize(1);

        // Saving feedback must not alter attempt creation timestamp or ordering.
        java.time.Instant originalCreatedAt = workspace.attempts(qId).get(0).createdAt();
        Files.setLastModifiedTime(attempt.directory(),
                java.nio.file.attribute.FileTime.from(originalCreatedAt.plusSeconds(3600)));
        assertThat(workspace.attempts(qId).get(0).createdAt()).isEqualTo(originalCreatedAt);

        workspace.deleteAttempt(qId, attempt.id());
        assertThat(workspace.attempts(qId)).isEmpty();
    }

    @Test
    void rejectsPathTraversalIds(@TempDir Path tempDir) {
        StoryWorkspace workspace = new StoryWorkspace(tempDir);
        assertThatThrownBy(() -> workspace.attempts("../etc")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> workspace.attemptDir("a/b", "c")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> workspace.attemptDir("a", " ")).isInstanceOf(IllegalArgumentException.class);
    }
}
