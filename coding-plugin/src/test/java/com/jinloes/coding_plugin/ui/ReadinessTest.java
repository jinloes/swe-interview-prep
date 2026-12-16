package com.jinloes.coding_plugin.ui;

import com.jinloes.coding_plugin.catalog.ExerciseCatalog;
import com.jinloes.coding_plugin.state.ManagedPracticeProgress.Entry;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ReadinessTest {
    @Test
    void dailyPlanPrioritizesDueWhileBlindMocksPreferUnseen() {
        var first = ExerciseCatalog.all().getFirst();
        var catalog = ExerciseCatalog.all().stream().filter(q -> q.difficulty().equals(first.difficulty())).limit(3).toList();
        var today = LocalDate.now();
        var due = new Entry();
        due.exerciseId = first.id();
        due.studyDay = today.minusDays(2).toEpochDay();
        due.studyOutcome = "Learning";
        var solved = new Entry();
        solved.exerciseId = catalog.get(1).id();
        solved.studyDay = today.toEpochDay();
        solved.studyOutcome = "Independent";
        var items = Readiness.plan(catalog, List.of(due, solved), today);
        assertThat(items).extracting(i -> i.exercise().id()).containsExactly(first.id(), catalog.getLast().id(), solved.exerciseId);
        assertThat(Readiness.blind(items, first.difficulty(), today)).isEqualTo(catalog.getLast());
        assertThat(Readiness.blind(List.of(items.getLast(), items.getFirst()), first.difficulty(), today)).isEqualTo(first);
        assertThat(Readiness.blind(List.of(items.getLast()), first.difficulty(), today)).isEqualTo(catalog.get(1));
        assertThatThrownBy(() -> Readiness.blind(items, "unknown", today)).isInstanceOf(IllegalArgumentException.class);
        assertThat(TimedMock.statement(first)).contains("Examples").doesNotContain("Target:", "Easier warm-up problems:");
    }
}
