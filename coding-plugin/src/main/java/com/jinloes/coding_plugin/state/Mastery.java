package com.jinloes.coding_plugin.state;

import com.jinloes.coding_plugin.run.CheckResult.Status;
import com.jinloes.coding_plugin.state.ManagedPracticeProgress.Entry;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;

public record Mastery(String label, LocalDate review, boolean independent) {
    static void record(Entry entry, Status status, LocalDate today) {
        if (status == Status.CANCELLED || status == Status.RUNNER_ERROR
                || status == Status.RUNNING || status == Status.NOT_RUN) return;
        entry.usedCoach |= !entry.coachHistory.isEmpty();
        boolean timed = entry.mockLimitSeconds > 0 && entry.mockResult.isEmpty();
        if (timed) entry.mockResult = status.name();
        // A rerun of a previously solved file isn't a new recall exercise.
        if (!entry.studyOutcome.isEmpty() && !entry.studyOutcome.equals("Learning")) return;
        entry.studyDay = today.toEpochDay();
        entry.studyOrder = System.currentTimeMillis();
        if (status != Status.PASSED) entry.studyOutcome = "Learning";
        else if (entry.usedCoach || entry.viewedEditorial || entry.hintsRevealed > 1) entry.studyOutcome = "Assisted";
        else if (entry.hintsRevealed == 1) entry.studyOutcome = "One hint";
        else if (timed && entry.mockElapsedSeconds <= entry.mockLimitSeconds) entry.studyOutcome = "Proficient";
        else entry.studyOutcome = "Independent";
    }

    public boolean due(LocalDate today) {
        return !review.isAfter(today);
    }

    public static List<Entry> assessments(Collection<Entry> attempts) {
        var seen = new java.util.HashSet<String>();
        return attempts.stream().filter(e -> e.origin.isEmpty() || seen.add(e.origin)).toList();
    }

    public static Mastery summarize(Collection<Entry> attempts) {
        List<Entry> ordered = assessments(attempts).stream().filter(e -> !e.studyOutcome.isEmpty())
                .sorted(Comparator.comparingLong((Entry e) -> e.studyDay).thenComparingLong(e -> e.studyOrder)).toList();
        if (ordered.isEmpty()) return new Mastery("Unassessed", LocalDate.MIN, false);
        int streak = 0;
        int proficient = 0;
        LocalDate due = LocalDate.MIN;
        Mastery latest = null;
        for (var e : ordered) {
            var day = LocalDate.ofEpochDay(e.studyDay);
            int interval = switch (e.studyOutcome) {
                case "Learning" -> 1;
                case "Assisted" -> 2;
                case "One hint" -> 4;
                default -> 0;
            };
            if (interval > 0) {
                streak = proficient = 0;
                due = day.plusDays(interval);
                latest = new Mastery(e.studyOutcome, due, false);
            } else {
                if (streak == 0 || !day.isBefore(due)) {
                    streak++;
                    if (e.studyOutcome.equals("Proficient")) proficient++;
                    due = day.plusDays(streak == 1 ? 7 : streak == 2 ? 14 : 30);
                }
                latest = new Mastery(proficient >= 2 ? "Mastered" : e.studyOutcome, due, true);
            }
        }
        return latest;
    }
}
