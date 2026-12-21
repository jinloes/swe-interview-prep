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
