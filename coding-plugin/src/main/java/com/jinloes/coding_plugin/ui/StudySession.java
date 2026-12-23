package com.jinloes.coding_plugin.ui;

import com.jinloes.coding_plugin.catalog.ExerciseCatalog.Exercise;
import com.google.gson.stream.JsonReader;
import com.google.gson.stream.JsonToken;
import com.jinloes.coding_plugin.catalog.ExerciseCatalog;
import com.jinloes.coding_plugin.state.ManagedPracticeProgress.Entry;
import com.jinloes.coding_plugin.workspace.ManagedPracticeWorkspace;
import com.intellij.diff.DiffManager;
import com.intellij.diff.DiffContentFactory;
import com.intellij.diff.requests.SimpleDiffRequest;
import com.intellij.openapi.project.Project;
import java.nio.file.Files;

import javax.swing.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.function.Consumer;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.StringReader;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.BooleanSupplier;

final class StudySession {
    private static final String[] CATEGORIES = {"", "Pattern recognition", "Derivation", "Invariant",
            "Edge case", "Off by one", "Java implementation", "Complexity", "Time management"};

    static boolean validCategory(String value) {
        return List.of(CATEGORIES).contains(value);
    }

    record Editorial(String id, String pattern, String baseline, String derivation, String walkthrough,
                     String complexity, String pitfalls, String alternative, List<String> followUps) {
        String explanation() {
            return "Recognition\n" + pattern + "\n\nBaseline\n" + baseline + "\n\nReasoning\n" + derivation
                    + "\n\nWalkthrough\n" + walkthrough + "\n\nComplexity\n" + complexity
                    + "\n\nPitfalls\n" + pitfalls + "\n\nAlternative\n" + alternative;
        }
    }

    private static String readText(JsonReader json) throws IOException {
        if (json.peek() != JsonToken.STRING) throw new IOException("Expected editorial text");
        String text = json.nextString().strip();
        if (text.isEmpty() || text.equalsIgnoreCase("TODO") || text.equalsIgnoreCase("TBD")) {
            throw new IOException("Missing editorial text");
        }
        return text;
    }

    private static Editorial readEditorial(String line) throws IOException {
        var fields = new LinkedHashMap<String, String>();
        List<String> questions = null;
        try (var json = new JsonReader(new StringReader(line))) {
            json.beginObject();
            while (json.hasNext()) {
                String name = json.nextName();
                if (name.equals("followUps") && questions == null) {
                    json.beginArray();
                    questions = List.of(readText(json), readText(json));
                    json.endArray();
                } else if (fields.putIfAbsent(name, readText(json)) != null) {
                    throw new IOException("Duplicate editorial field: " + name);
                }
            }
            json.endObject();
            if (json.peek() != JsonToken.END_DOCUMENT || fields.size() != 8) {
                throw new IOException("Unexpected editorial fields");
            }
        }
        return new Editorial(fields.get("id"), fields.get("pattern"), fields.get("baseline"),
                fields.get("derivation"), fields.get("walkthrough"), fields.get("complexity"),
                fields.get("pitfalls"), fields.get("alternative"), questions);
    }

    static Map<String, Editorial> readRecords(BufferedReader reader, List<String> expected,
                                                      String requested) throws IOException {
        var result = new LinkedHashMap<String, Editorial>();
        var reasoning = new HashSet<String>();
        var questions = new HashSet<String>();
        for (String line; (line = reader.readLine()) != null;) {
            Editorial item;
            try {
                item = readEditorial(line);
            } catch (IllegalStateException | IOException error) {
                throw new IOException("Invalid editorial JSON at record " + (result.size() + 1), error);
            }
            if (result.size() >= expected.size() || !expected.get(result.size()).equals(item.id())
                    || item.followUps == null || !reasoning.add(item.derivation())
                    || item.followUps.stream().anyMatch(s -> !s.endsWith("?") || !questions.add(s))
                    || java.util.stream.Stream.of(item.pattern, item.baseline, item.derivation, item.walkthrough,
                            item.complexity, item.pitfalls, item.alternative).anyMatch(java.util.Objects::isNull)) {
                throw new IOException("Invalid or misplaced editorial at record " + (result.size() + 1));
            }
            result.put(item.id(), item);
            if (item.id().equals(requested)) return Map.of(requested, item);
        }
        if (result.size() != expected.size()) {
            throw new IOException("Missing editorial for " + expected.get(result.size()));
        }
        return Map.copyOf(result);
    }

    static Map<String, Editorial> partition(int parity, String requested) throws IOException {
        String path = parity == 0 ? "/editorials/a.jsonl" : "/editorials/b.jsonl";
        var catalog = ExerciseCatalog.all();
        var ids = java.util.stream.IntStream.range(0, catalog.size()).filter(i -> i % 2 == parity)
                .mapToObj(i -> catalog.get(i).id()).toList();
        try (var stream = StudySession.class.getResourceAsStream(path)) {
            if (stream == null) throw new IOException("Missing editorial resource " + path);
            return readRecords(new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8.newDecoder())),
                    ids, requested);
        }
    }

    static String load(Exercise q, boolean questions) throws IOException {
        var item = partition(ExerciseCatalog.all().indexOf(q) % 2, q.id()).get(q.id());
        if (item == null) throw new IOException("Missing editorial for " + q.id());
        if (questions) return String.join("\n\n", item.followUps());
        try (var stream = StudySession.class.getResourceAsStream("/editorials/" + q.id() + "/solution.txt")) {
            if (stream == null) throw new IOException("Missing solution for " + q.id());
            return item.explanation() + "\n\nReference Java\n" + new String(stream.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    static JScrollPane text(String content, boolean editable) {
        var area = new JTextArea(content, editable ? 6 : 22, 56);
        area.setEditable(editable);
        area.setLineWrap(true);
        area.setWrapStyleWord(true);
        area.setCaretPosition(0);
        return new JScrollPane(area);
    }

    enum Mode { EDITORIAL, DRILL, QUESTIONS }

    static void reveal(JComponent parent, Exercise q, Entry entry, Mode mode, BackgroundTasks tasks,
                       BooleanSupplier active) throws IOException {
        boolean questions = mode == Mode.QUESTIONS;
        if (questions && (entry == null || entry.lastPassedAt.isEmpty())) {
            throw new IOException("Pass this attempt before opening interview follow-ups.");
        }
        String answer = "";
        if (mode == Mode.DRILL) {
            var notes = text("", true);
            if (JOptionPane.showConfirmDialog(parent, new Object[]{text(q.statement(), false),
                    "Identify the technique, invariant, time/space and a rejected alternative.", notes},
                    "Pattern drill", JOptionPane.OK_CANCEL_OPTION) != JOptionPane.OK_OPTION) return;
            answer = "Your reasoning\n" + ((JTextArea) notes.getViewport().getView()).getText() + "\n\n";
        }
        if (!active.getAsBoolean()) return;
        if ((entry == null || entry.lastPassedAt.isEmpty() && !entry.viewedEditorial)
                && JOptionPane.showConfirmDialog(parent, entry == null ? "Reveal the answer without recording progress?"
                : "Revealing the answer marks this attempt as assisted. Continue?", "Reveal answer",
                JOptionPane.OK_CANCEL_OPTION) != JOptionPane.OK_OPTION) return;
        String prefix = answer;
        tasks.run("Loading study material", () -> load(q, questions),
                revealDelivery(entry, mode, active, content -> {
                    if (questions) followUps(parent, q, content);
                    else JOptionPane.showMessageDialog(parent, text(prefix + content, false),
                            q.title(), JOptionPane.PLAIN_MESSAGE);
                }));
    }

    static Consumer<String> revealDelivery(Entry entry, Mode mode, BooleanSupplier active, Consumer<String> show) {
        return content -> {
            if (!active.getAsBoolean()) return;
            if (mode != Mode.QUESTIONS && entry != null && entry.lastPassedAt.isEmpty()) {
                entry.viewedEditorial = true;
            }
            show.accept(content);
        };
    }

    private static final String RUBRIC = "Clarification: which assumptions did you check?\nApproach: why is your invariant sufficient?"
                + "\nComplexity: explain time and space.\nCode quality: what could you simplify?"
                + "\nTesting: which boundary did you test?\nCommunication: include your explanation for feedback.";

    static void reflect(JComponent parent, Exercise q, Entry entry, BooleanSupplier active, Consumer<String> coach) {
        var category = new JComboBox<>(CATEGORIES);
        category.setSelectedItem(entry.mistake);
        boolean mock = !entry.mockResult.isEmpty();
        String result = mock ? "Mock: " + entry.mockResult + " · " + entry.mockElapsedSeconds
                + "/" + entry.mockLimitSeconds + " seconds" : "Last check: " + entry.status;
        var notes = text(entry.reflection, true);
        var rubric = new JTextArea(RUBRIC);
        rubric.setEditable(false);
        String assistance = "Attempt history: " + entry.hintsRevealed + " hints, Coach: "
                + (entry.usedCoach || !entry.coachHistory.isEmpty() ? "yes" : "no")
                + ", early editorial: " + (entry.viewedEditorial ? "yes" : "no");
        int action = JOptionPane.showOptionDialog(parent, new Object[]{result, assistance,
                "Study outcome: " + (entry.studyOutcome.isEmpty() ? "Unassessed" : entry.studyOutcome),
                "Mistake (optional)", category,
                rubric, notes}, q.title() + " · Debrief", JOptionPane.DEFAULT_OPTION,
                JOptionPane.PLAIN_MESSAGE, null, new String[]{"Save", "Save and ask Coach about code only", "Cancel"}, "Save");
        if (!active.getAsBoolean() || action != 0 && action != 1) return;
        var reflection = ((JTextArea) notes.getViewport().getView()).getText();
        if (reflection.length() > 65536) {
            JOptionPane.showMessageDialog(parent, "Notes not saved. Limit reflections to 65,536 characters.");
            return;
        }
        saveReflection(entry, (String) category.getSelectedItem(), reflection, action == 1, coach);
    }

    static void saveReflection(Entry entry, String mistake, String reflection, boolean ask, Consumer<String> coach) {
        entry.mistake = mistake;
        entry.reflection = reflection;
        if (ask) coach.accept("Give advisory feedback on the current code only. "
                + "Do not infer behavior not shown. Mark communication unassessed without an explanation. "
                + "Suggest one mistake category from " + List.of(CATEGORIES) + " if supported.\n"
                + RUBRIC);
    }

    private static void followUps(JComponent parent, Exercise q, String questions) {
        JOptionPane.showMessageDialog(parent, new Object[]{text(questions, false), text("", true)},
                q.title() + " · Interview follow-ups", JOptionPane.PLAIN_MESSAGE);
    }

    static List<String> savedSources(ManagedPracticeWorkspace workspace,
                                     ManagedPracticeWorkspace.Attempt current, String other) throws IOException {
        var left = workspace.read(other);
        var right = workspace.read(current.id());
        if (left.id().equals(right.id()) || !left.exerciseId().equals(right.exerciseId())
                || !right.exerciseId().equals(current.exerciseId()) || Files.isSameFile(left.solution(), right.solution())) {
            throw new IOException("Select two different attempts for the same exercise.");
        }
        return List.of(Files.readString(left.solution()), Files.readString(right.solution()));
    }

    static void compare(JComponent parent, Project project, ManagedPracticeWorkspace workspace,
                        ManagedPracticeWorkspace.Attempt current, BackgroundTasks tasks,
                        java.util.function.BooleanSupplier active) {
        tasks.run("Finding attempts", () -> workspace.attempts(current.exerciseId()).stream()
                .map(ManagedPracticeWorkspace.Attempt::id).filter(id -> !id.equals(current.id())).toArray(String[]::new),
                ids -> {
                    if (!active.getAsBoolean()) return;
                    if (ids.length == 0) {
                        JOptionPane.showMessageDialog(parent, "Create a second attempt to compare saved solutions.");
                        return;
                    }
                    var other = (String) JOptionPane.showInputDialog(parent, "Compare against saved file",
                            "Compare attempts", JOptionPane.PLAIN_MESSAGE, null, ids, ids[0]);
                    if (other == null || !active.getAsBoolean()) return;
                    tasks.run("Reading saved attempts", () -> savedSources(workspace, current, other), sources -> {
                        if (!active.getAsBoolean()) return;
                        DiffManager.getInstance().showDiff(project, savedDiff(project, other, current.id(), sources));
                    });
                });
    }

    static SimpleDiffRequest savedDiff(Project project, String other, String current, List<String> sources) {
        var factory = DiffContentFactory.getInstance();
        return new SimpleDiffRequest("Saved attempts",
                factory.create(project, sources.getFirst()), factory.create(project, sources.getLast()),
                other, current);
    }

    private StudySession() {}
}
