package com.jinloes.coding_plugin.ui;

import com.jinloes.coding_plugin.catalog.ExerciseCatalog.Exercise;
import com.jinloes.coding_plugin.catalog.GuideCatalog;
import com.jinloes.coding_plugin.catalog.ExerciseApproaches;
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
import java.util.stream.Collectors;

final class StudySession {
    private static final String[] CATEGORIES = {"", "Pattern recognition", "Derivation", "Invariant",
            "Edge case", "Off by one", "Java implementation", "Complexity", "Time management"};

    static String editorial(Exercise q) throws IOException {
        String code;
        try (var stream = StudySession.class.getResourceAsStream("/editorials/" + q.id() + "/solution.txt")) {
            if (stream == null) throw new IOException("Missing editorial for " + q.id());
            code = new String(stream.readAllBytes(), StandardCharsets.UTF_8);
        }
        var examples = q.examples().stream().map(e -> e.input() + "\n→ " + e.output() + "\n" + e.explanation())
                .collect(Collectors.joining("\n\n"));
        var lessons = GuideCatalog.containing(q.id()).stream().map(g -> g.title() + "\n" + g.lesson())
                .collect(Collectors.joining("\n\n"));
        var approaches = ExerciseApproaches.forExercise(q).stream()
                .map(a -> a.name() + " · " + a.time() + " time, " + a.space() + " space\n" + a.summary())
                .collect(Collectors.joining("\n\n"));
        return "Pattern · " + q.topicSummary() + "\n\nReasoning\n" + String.join("\n\n", q.hints())
                + "\n\nWorked examples\n" + examples + "\n\nTarget time: " + q.intendedTime()
                + " · space: " + q.intendedSpace() + "\n\n" + approaches + "\n\nReference Java\n" + code
                + "\n\nRelated techniques and pitfalls\n" + lessons;
    }

    static JScrollPane text(String content, boolean editable) {
        var area = new JTextArea(content, editable ? 6 : 22, 56);
        area.setEditable(editable);
        area.setLineWrap(true);
        area.setWrapStyleWord(true);
        area.setCaretPosition(0);
        return new JScrollPane(area);
    }

    static void reveal(JComponent parent, Exercise q, Entry entry, boolean drill) throws IOException {
        String answer = "";
        if (drill) {
            var notes = text("", true);
            if (JOptionPane.showConfirmDialog(parent, new Object[]{text(q.statement(), false),
                    "Identify the technique, invariant, time/space and a rejected alternative.", notes},
                    "Pattern drill", JOptionPane.OK_CANCEL_OPTION) != JOptionPane.OK_OPTION) return;
            answer = "Your reasoning\n" + ((JTextArea) notes.getViewport().getView()).getText() + "\n\n";
        }
        if (entry.lastPassedAt.isEmpty() && !entry.viewedEditorial && JOptionPane.showConfirmDialog(parent,
                "Revealing the answer marks this attempt as assisted. Continue?", "Reveal answer",
                JOptionPane.OK_CANCEL_OPTION) != JOptionPane.OK_OPTION) return;
        var content = editorial(q);
        entry.viewedEditorial = true;
        JOptionPane.showMessageDialog(parent, text(answer + content, false), q.title(), JOptionPane.PLAIN_MESSAGE);
    }

    static void reflect(JComponent parent, Exercise q, Entry entry, Consumer<String> coach) {
        var category = new JComboBox<>(CATEGORIES);
        category.setSelectedItem(entry.mistake);
        boolean mock = !entry.mockResult.isEmpty();
        String result = mock ? "Mock: " + entry.mockResult + " · " + entry.mockElapsedSeconds
                + "/" + entry.mockLimitSeconds + " seconds" : "Last check: " + entry.status;
        var notes = text(entry.reflection, true);
        String prompts = "Clarification: which assumptions did you check?\nApproach: why is your invariant sufficient?"
                + "\nComplexity: explain time and space.\nCode quality: what could you simplify?"
                + "\nTesting: which boundary did you test?\nCommunication: include your explanation for feedback.";
        var rubric = new JTextArea(prompts);
        rubric.setEditable(false);
        int action = JOptionPane.showOptionDialog(parent, new Object[]{result, "Study outcome: " + entry.studyOutcome,
                "Mistake (optional)", category,
                rubric, notes}, q.title() + " · Debrief", JOptionPane.DEFAULT_OPTION,
                JOptionPane.PLAIN_MESSAGE, null, new String[]{"Save", "Save and ask Coach about code only", "Cancel"}, "Save");
        if (action != 0 && action != 1) return;
        entry.mistake = (String) category.getSelectedItem();
        entry.reflection = ((JTextArea) notes.getViewport().getView()).getText();
        if (action == 1) coach.accept("Give advisory feedback on the current code only. "
                + "Do not infer behavior not shown. Mark communication unassessed without an explanation. "
                + "Suggest one mistake category from " + List.of(CATEGORIES) + " if supported.\n"
                + prompts);
    }

    static void followUps(JComponent parent, Exercise q) {
        String questions = "Change the contract: " + q.examples().getFirst().input()
                + "\nWhat change to the input would break your current approach? Show the smallest example."
                + "\n\nCan you reduce the " + q.intendedSpace() + " space target by relaxing a constraint?"
                + " Explain what happens to the " + q.intendedTime() + " time target."
                + "\n\nHow would you verify the result for " + q.examples().getLast().input()
                + " without using your implementation?";
        JOptionPane.showMessageDialog(parent, new Object[]{text(questions, false), text("", true)},
                q.title() + " · Interview follow-ups", JOptionPane.PLAIN_MESSAGE);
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
                    tasks.run("Reading saved attempts", () -> List.of(Files.readString(workspace.read(other).solution()),
                            Files.readString(workspace.read(current.id()).solution())), sources -> {
                        if (!active.getAsBoolean()) return;
                        var factory = DiffContentFactory.getInstance();
                        DiffManager.getInstance().showDiff(project, new SimpleDiffRequest("Saved attempts",
                                factory.create(project, sources.getFirst()), factory.create(project, sources.getLast()),
                                other, current.id()));
                    });
                });
    }

    private StudySession() {}
}
