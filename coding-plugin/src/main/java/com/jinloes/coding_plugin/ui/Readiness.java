package com.jinloes.coding_plugin.ui;

import com.intellij.ui.components.JBLabel;
import com.intellij.ui.components.JBScrollPane;
import com.jinloes.coding_plugin.catalog.ExerciseCatalog;
import com.jinloes.coding_plugin.catalog.ExerciseCatalog.Exercise;
import com.jinloes.coding_plugin.state.ManagedPracticeProgress.Entry;
import com.jinloes.coding_plugin.state.Mastery;

import javax.swing.JButton;
import com.intellij.openapi.ui.ComboBox;
import javax.swing.JPanel;
import java.awt.BorderLayout;
import java.time.LocalDate;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.ArrayList;
import java.util.Map;
import java.util.HashSet;
import java.util.TreeMap;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.BiConsumer;
import java.util.function.Consumer;
import java.util.stream.Collectors;

final class Readiness extends JPanel {
    record Item(Exercise exercise, Mastery mastery, boolean seen) {
        String reason(LocalDate today) {
            if (!seen) return "New";
            if (mastery.review().equals(LocalDate.MIN)) return "Unassessed";
            if (mastery.due(today)) return mastery.label() + " · due " + mastery.review();
            return mastery.label() + " - due " + mastery.review();
        }
    }

    private final JPanel rows = PracticeViews.column();
    private final ComboBox<Integer> minutes = new ComboBox<>(new Integer[]{30, 45, 60});
    private final ComboBox<String> difficulty = new ComboBox<>(new String[]{"Easy", "Medium", "Hard"});
    private final Consumer<Exercise> practice;

    Readiness(Consumer<Exercise> practice, BiConsumer<String, Integer> mock) {
        super(new BorderLayout(0, 6));
        this.practice = practice;
        minutes.setSelectedItem(45);
        difficulty.setSelectedItem("Medium");
        minutes.getAccessibleContext().setAccessibleName("Mock minutes");
        difficulty.getAccessibleContext().setAccessibleName("Mock difficulty");
        var start = new JButton("Start blind mock");
        start.addActionListener(_ -> mock.accept((String) difficulty.getSelectedItem(), (Integer) minutes.getSelectedItem()));
        var settings = new JPanel(new java.awt.GridLayout(1, 2));
        settings.add(difficulty);
        settings.add(minutes);
        add(PracticeViews.column(new JBLabel("Mock interview: difficulty and minutes"), settings, start), BorderLayout.NORTH);
        add(new JBScrollPane(rows), BorderLayout.CENTER);
    }

    static List<Item> plan(List<Exercise> catalog, Collection<Entry> entries, LocalDate today) {
        var byId = entries.stream().collect(Collectors.groupingBy(e -> e.exerciseId));
        return catalog.stream().map(q -> {
            var history = byId.getOrDefault(q.id(), List.of());
            return new Item(q, Mastery.summarize(history), !history.isEmpty());
        }).sorted(Comparator.comparingInt((Item i) -> !i.seen ? 2
                        : i.mastery.review().equals(LocalDate.MIN) ? 1 : i.mastery.due(today) ? 0 : 3)
                .thenComparing(i -> i.mastery.review())
                .thenComparingInt(i -> (i.exercise.id().hashCode() + Long.hashCode(today.toEpochDay())) * 0x9e3779b9))
                .toList();
    }

    static Exercise blind(List<Item> items, String difficulty, LocalDate today) {
        var pool = items.stream().filter(i -> i.exercise.difficulty().equalsIgnoreCase(difficulty)).toList();
        var unseen = pool.stream().filter(i -> !i.seen).toList();
        var due = pool.stream().filter(i -> i.mastery.due(today)).toList();
        var choices = !unseen.isEmpty() ? unseen : !due.isEmpty() ? due : pool;
        if (choices.isEmpty()) throw new IllegalArgumentException("No exercises for " + difficulty);
        return choices.get(ThreadLocalRandom.current().nextInt(choices.size())).exercise;
    }

    static List<Item> daily(List<Item> items, LocalDate today, Map<String, int[]> topics,
                            Map<String, Long> recurring) {
        var eligible = items.stream().filter(i -> i.mastery.due(today)).toList();
        var chosen = new ArrayList<Item>();
        var used = new HashSet<String>();
        for (int slot = 0; slot < 3 && slot < eligible.size(); slot++) {
            boolean newSlot = slot == 2 && chosen.stream().allMatch(Item::seen);
            var next = eligible.stream().filter(i -> !chosen.contains(i))
                    .min(Comparator.comparingInt((Item i) -> !i.seen ? (newSlot ? -1 : 2)
                                    : i.mastery.review().equals(LocalDate.MIN) ? 1 : 0)
                            .thenComparing(i -> i.mastery.review())
                            .thenComparing(i -> used.contains(i.exercise.topic()))
                            .thenComparingLong(i -> -recurring.getOrDefault(i.exercise.topic(), 0L))
                            .thenComparingDouble(i -> strength(i, topics))).orElseThrow();
            chosen.add(next);
            used.add(next.exercise.topic());
        }
        return chosen;
    }

    private static double strength(Item item, Map<String, int[]> topics) {
        int[] counts = topics.get(item.exercise.topic());
        return counts[2] == 0 ? 0.5 : (double) counts[1] / counts[2];
    }

    void refresh(Map<String, Entry> history, Exercise selected, List<Exercise> scope,
                 Consumer<String> resume) {
        rows.removeAll();
        LocalDate today = LocalDate.now();
        var ids = scope.stream().map(Exercise::id).collect(Collectors.toSet());
        var entries = Mastery.assessments(history.values()).stream().filter(e -> ids.contains(e.exerciseId)).toList();
        var items = plan(scope, entries, today);
        var topics = new TreeMap<String, int[]>();
        for (var item : items) {
            var counts = topics.computeIfAbsent(item.exercise.topic(), _ -> new int[3]);
            counts[0]++;
            if (item.mastery.independent()) counts[1]++;
            if (!item.mastery.review().equals(LocalDate.MIN)) counts[2]++;
        }
        long independent = items.stream().filter(i -> i.mastery.independent()).count();
        long due = items.stream().filter(i -> i.seen && !i.mastery.review().equals(LocalDate.MIN)
                && i.mastery.due(today)).count();
        var score = mockScore(entries);
        rows.add(new JBLabel(independent + "/" + items.size() + " independent · " + due + " due"));
        rows.add(new JBLabel("Mocks passed on time: " + score.passed() + "/" + score.total()));
        items.stream().filter(i -> i.exercise.equals(selected)).findFirst()
                .ifPresent(i -> {
                    rows.add(new JBLabel("Selected: " + i.reason(today)));
                    String next = switch (i.mastery.label()) {
                        case "Mastered" -> "Maintain with spaced independent practice.";
                        case "Proficient" -> "Repeat an on-time mock when due.";
                        case "Independent" -> "Try an on-time mock without assistance.";
                        default -> "Pass a fresh attempt without hints, editorial or Coach.";
                    };
                    rows.add(new JBLabel("Next: " + next));
                });
        rows.add(new JBLabel("Independent: pass a fresh attempt without help."));
        rows.add(new JBLabel("Proficient: do that in an on-time mock."));
        rows.add(new JBLabel("Mastered: two spaced proficient solves without a setback."));
        rows.add(new JBLabel("Review after 1 day for Learning, 2 for Assisted, 4 for One hint."));
        rows.add(new JBLabel("Independent reviews: 7, 14 and 30 days, then every 30 days."));
        rows.add(new JBLabel("A fresh independent solve on or after the due date advances the interval."));
        history.entrySet().stream().filter(e -> ids.contains(e.getValue().exerciseId)
                && e.getValue().lastPassedAt.isEmpty()).sorted(Map.Entry.<String, Entry>comparingByValue(
                        Comparator.comparingLong(e -> e.studyOrder)).reversed()).limit(3).forEach(e -> {
            var button = new JButton("Resume · " + ExerciseCatalog.find(e.getValue().exerciseId).title());
            button.addActionListener(_ -> resume.accept(e.getKey()));
            rows.add(button);
        });
        rows.add(new JBLabel("Today · start a fresh attempt"));
        var mistakes = entries.stream().filter(e -> !e.mistake.isBlank()).collect(Collectors.groupingBy(
                e -> ExerciseCatalog.find(e.exerciseId).topic(), TreeMap::new,
                Collectors.groupingBy(e -> e.mistake, TreeMap::new, Collectors.counting())));
        var recurring = new TreeMap<String, Long>();
        mistakes.forEach((topic, categories) -> categories.values().stream().filter(n -> n > 1)
                .forEach(n -> recurring.merge(topic, n, Long::sum)));
        var picks = daily(items, today, topics, recurring);
        if (picks.isEmpty() && !items.isEmpty()) rows.add(new JBLabel("Caught up. Next review: " + items.getFirst().mastery.review()));
        for (var pick : picks) {
            var button = new JButton(pick.reason(today) + " · " + pick.exercise.title());
            button.addActionListener(_ -> practice.accept(pick.exercise));
            rows.add(button);
            var counts = topics.get(pick.exercise.topic());
            rows.add(new JBLabel(pick.exercise.topic() + " · " + counts[1] + "/" + counts[2]
                    + " assessed solved independently · " + pick.exercise.difficulty()));
            mistakes.getOrDefault(pick.exercise.topic(), new TreeMap<>()).forEach((category, count) -> {
                if (count > 1) rows.add(new JBLabel("Watch for: " + category + " (" + count + " attempts)"));
            });
        }
        rows.add(new JBLabel("Recurring mistakes by topic"));
        mistakes.forEach((topic, categories) -> categories.forEach((name, n) -> {
            if (n > 1) rows.add(new JBLabel(topic + " · " + name + ": " + n));
        }));
        rows.add(new JBLabel("Independent solves by topic"));
        topics.forEach((topic, counts) -> rows.add(new JBLabel(topic + ": " + counts[1] + "/" + counts[0])));
        rows.revalidate();
        rows.repaint();
    }

    record MockScore(long passed, int total) {}

    static MockScore mockScore(Collection<Entry> history) {
        var mocks = Mastery.assessments(history).stream().filter(e -> !e.mockResult.isEmpty()).toList();
        return new MockScore(mocks.stream().filter(e -> e.mockResult.equals("PASSED")
                && e.mockElapsedSeconds <= e.mockLimitSeconds).count(), mocks.size());
    }
}
