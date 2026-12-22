package com.jinloes.coding_plugin.state;

import com.jinloes.coding_plugin.run.CheckResult.Status;
import com.jinloes.coding_plugin.state.ManagedPracticeProgress.Entry;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class MasteryTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 15);

    @Test
    void missingSavedInputMapsAndOriginsAreNormalized() {
        var state = new ManagedPracticeProgress.Data();
        var progress = new ManagedPracticeProgress();
        state.inputsByExercise = null;
        var entry = new Entry();
        entry.origin = null;
        state.attempts.put("original", entry);
        progress.loadState(state);
        assertThat(entry.origin).isEqualTo("original");
        assertThat(progress.savedInputs("pair-sum")).isEmpty();
        state.inputsByExercise.get("pair-sum").cases = null;
        progress.loadState(state);
        assertThat(progress.savedInputs("pair-sum")).isEmpty();
    }

    @Test
    void legacyOriginAndJournalSurviveXmlWithoutCountingCopiesAsSpacedRecall() {
        var progress = new ManagedPracticeProgress();
        String id = "pair-sum-0123456789abcdef0123456789abcdef";
        var first = progress.entry(id, "pair-sum");
        first.origin = "";
        first.mockLimitSeconds = 1800;
        Mastery.record(first, Status.PASSED, TODAY);
        var legacy = com.intellij.util.xmlb.XmlSerializer.serialize(progress.getState());
        var restored = new ManagedPracticeProgress();
        restored.loadState(com.intellij.util.xmlb.XmlSerializer.deserialize(legacy, ManagedPracticeProgress.Data.class));
        var original = restored.entry(id, "pair-sum");
        assertThat(original.origin).isEqualTo(id);
        var copy = restored.entry("copy", "pair-sum");
        copy.origin = original.origin;
        copy.mistake = "Edge case";
        copy.reflection = "Check duplicates";
        copy.mockLimitSeconds = 1800;
        Mastery.record(copy, Status.PASSED, TODAY.plusDays(7));
        restored.savedInputs("pair-sum").put("z", "1");
        restored.savedInputs("pair-sum").put("a", "2");
        var xml = com.intellij.util.xmlb.XmlSerializer.serialize(restored.getState());
        restored.loadState(com.intellij.util.xmlb.XmlSerializer.deserialize(xml, ManagedPracticeProgress.Data.class));
        var persisted = restored.entry("copy", "pair-sum");
        assertThat(restored.getState().attempts.keySet()).containsExactly(id, "copy");
        assertThat(persisted.origin).isEqualTo(id);
        assertThat(persisted.reflection).isEqualTo("Check duplicates");
        assertThat(persisted.mistake).isEqualTo("Edge case");
        assertThat(restored.savedInputs("pair-sum").keySet()).containsExactly("z", "a");
        assertThat(Mastery.summarize(List.of(original, persisted)).review()).isEqualTo(TODAY.plusDays(7));
        persisted.origin = "distinct";
        assertThat(Mastery.summarize(List.of(original, persisted)).label()).isEqualTo("Mastered");
    }

    @Test
    void editorialAssistsOnlyBeforeFirstPass() {
        var entry = new Entry();
        entry.viewedEditorial = true;
        Mastery.record(entry, Status.PASSED, TODAY);
        assertThat(entry.studyOutcome).isEqualTo("Assisted");
        var solved = new Entry();
        Mastery.record(solved, Status.PASSED, TODAY);
        solved.viewedEditorial = true;
        Mastery.record(solved, Status.PASSED, TODAY.plusDays(1));
        assertThat(solved.studyOutcome).isEqualTo("Independent");
    }

    @Test
    void ignoresInfrastructureAndKeepsFirstSolve() {
        Entry entry = new Entry();
        for (var status : List.of(Status.CANCELLED, Status.NOT_RUN, Status.RUNNER_ERROR, Status.RUNNING)) {
            Mastery.record(entry, status, TODAY);
        }
        assertThat(Mastery.summarize(List.of(entry)).label()).isEqualTo("Unassessed");
        Mastery.record(entry, Status.TIMED_OUT, TODAY);
        assertThat(Mastery.summarize(List.of(entry))).isEqualTo(new Mastery("Learning", TODAY.plusDays(1), false));
        entry.hintsRevealed = 1;
        Mastery.record(entry, Status.PASSED, TODAY);
        Mastery.record(entry, Status.PASSED, TODAY.plusDays(5));
        assertThat(Mastery.summarize(List.of(entry))).isEqualTo(new Mastery("One hint", TODAY.plusDays(4), false));
    }

    @Test
    void clearingChatDoesNotEraseAssistance() {
        var progress = new ManagedPracticeProgress();
        progress.appendCoachTurn("a", "q", "assistant", "hint");
        progress.clearCoachHistory("a", "q");
        var coached = progress.entry("a", "q");
        var hints = new Entry();
        hints.hintsRevealed = 2;
        for (var entry : List.of(coached, hints)) {
            Mastery.record(entry, Status.PASSED, TODAY);
            assertThat(Mastery.summarize(List.of(entry))).isEqualTo(new Mastery("Assisted", TODAY.plusDays(2), false));
        }
    }

    @Test
    void sameDayAttemptOrderAndLaterRerunPreserveMockOutcome() {
        Entry first = timed(0, 40);
        Mastery.record(first, Status.TIMED_OUT, TODAY);
        assertThat(first.mockResult).isEqualTo("PASSED");
        var retry = new Entry();
        Mastery.record(retry, Status.TIMED_OUT, TODAY);
        retry.studyOrder = first.studyOrder + 1;
        assertThat(Mastery.summarize(List.of(retry, first)).label()).isEqualTo("Learning");
    }

    @Test
    void spacesNewAttemptsAndResetsOnFailure() {
        Entry first = timed(0, 60);
        Entry early = timed(1, 40);
        Entry second = timed(7, 55);
        var initial = Mastery.summarize(List.of(early, first));
        assertThat(initial.label()).isEqualTo("Proficient");
        assertThat(initial.due(TODAY.plusDays(6))).isFalse();
        assertThat(initial.due(TODAY.plusDays(7))).isTrue();
        assertThat(Mastery.summarize(List.of(first, second))).isEqualTo(new Mastery("Mastered", TODAY.plusDays(21), true));
        var late = timed(21, 61);
        assertThat(Mastery.summarize(List.of(late)).label()).isEqualTo("Independent");
        assertThat(Mastery.summarize(List.of(first, second, late)).review()).isEqualTo(TODAY.plusDays(51));
        var failure = new Entry();
        Mastery.record(failure, Status.ASSERTION_FAILED, TODAY.plusDays(10));
        assertThat(Mastery.summarize(List.of(first, second, failure, late)))
                .isEqualTo(new Mastery("Independent", TODAY.plusDays(28), true));
    }

    private static Entry timed(int days, int seconds) {
        var entry = new Entry();
        entry.mockLimitSeconds = 60;
        entry.mockElapsedSeconds = seconds;
        Mastery.record(entry, Status.PASSED, TODAY.plusDays(days));
        assertThat(entry.mockResult).isEqualTo("PASSED");
        return entry;
    }
}
