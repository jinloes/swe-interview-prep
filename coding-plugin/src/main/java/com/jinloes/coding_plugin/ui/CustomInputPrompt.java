package com.jinloes.coding_plugin.ui;

import com.intellij.openapi.project.Project;
import com.intellij.openapi.ui.Messages;
import com.jinloes.coding_plugin.catalog.ExerciseCatalog.Exercise;
import com.jinloes.coding_plugin.run.RunEvent;

import java.util.HashMap;
import java.util.Map;
import java.util.List;
import javax.swing.JComboBox;
import javax.swing.JComponent;
import javax.swing.JOptionPane;
import javax.swing.JTextField;

/** Asks for custom run input, prefilled with the last input used for that exercise or its sample. */
final class CustomInputPrompt {
    private final Map<String, String> lastInput = new HashMap<>();

    record NamedInput(String name, String value) {
        NamedInput {
            name = name.strip();
            value = value.trim();
            if (name.isBlank() || name.length() > 80 || name.chars().anyMatch(Character::isISOControl)) {
                throw new IllegalArgumentException("Use a case name of 1 to 80 printable characters.");
            }
            if (value.isBlank() || value.length() > 16384 || value.indexOf('\0') >= 0) {
                throw new IllegalArgumentException("Enter 1 to 16384 input characters without NUL.");
            }
        }
    }

    record Request(List<NamedInput> inputs, boolean debug) {
        Request {
            inputs = List.copyOf(inputs);
            if (inputs.isEmpty()) throw new IllegalArgumentException("Save a case first.");
        }

        static final class Batch {
            final String attempt;
            final Request request;
            private final StringBuilder report = new StringBuilder("Process results (not correctness):\n");
            private int index;
            private java.util.UUID token;

            Batch(String attempt, Request request) {
                this.attempt = attempt;
                this.request = request;
            }

            NamedInput current() { return request.inputs().get(index); }
            String report() { return report.toString(); }
            java.util.UUID token() { return token; }

            java.util.UUID begin() {
                if (token != null) throw new IllegalStateException("Case already running.");
                token = java.util.UUID.randomUUID();
                return token;
            }

            boolean matches(RunEvent event) {
                if (token == null || !token.equals(event.executionId())) return false;
                return switch (event) {
                    case RunEvent.Started e -> attempt.equals(e.attemptId());
                    case RunEvent.FailedToStart e -> attempt.equals(e.attemptId());
                    case RunEvent.ExampleFinished e -> attempt.equals(e.attemptId());
                    case RunEvent.CheckFinished ignored -> false;
                };
            }

            boolean complete(RunEvent event) {
                if (!matches(event) || event instanceof RunEvent.Started) return false;
                token = null;
                var outcome = event instanceof RunEvent.ExampleFinished e ? e.outcome() : RunEvent.Outcome.NOT_STARTED;
                report.append(current().name()).append(": ").append(outcome).append('\n');
                return outcome == RunEvent.Outcome.EXITED && ++index < request.inputs().size();
            }
        }

        static Request all(Map<String, String> cases) {
            return new Request(cases.entrySet().stream()
                    .map(e -> new NamedInput(e.getKey(), e.getValue())).toList(), false);
        }
    }

    Request manage(JComponent parent, Exercise exercise, Map<String, String> cases) {
        String selected = null;
        while (true) {
            var choices = new JComboBox<>(cases.keySet().toArray(String[]::new));
            if (selected != null) choices.setSelectedItem(selected);
            int action = JOptionPane.showOptionDialog(parent, new Object[]{exercise.inputSyntax(), choices},
                    exercise.title() + " - Saved inputs", JOptionPane.DEFAULT_OPTION, JOptionPane.PLAIN_MESSAGE,
                    null, new String[]{"Add", "Edit", "Delete", "Run", "Debug", "Run all", "Close"}, "Close");
            if (action < 0 || action == 6) return null;
            selected = (String) choices.getSelectedItem();
            if (action != 0 && !cases.containsKey(selected)) throw new IllegalArgumentException("Select a saved case.");
            if (action == 5) return Request.all(cases);
            if (action == 3 || action == 4) {
                var item = new NamedInput(selected, cases.get(selected));
                lastInput.put(exercise.id(), item.value());
                return new Request(List.of(item), action == 4);
            }
            if (action == 2) {
                if (JOptionPane.showConfirmDialog(parent, "Delete case " + selected + "?", "Saved inputs",
                        JOptionPane.YES_NO_OPTION) == JOptionPane.YES_OPTION) {
                    cases.remove(selected);
                    selected = null;
                }
                continue;
            }
            var name = new JTextField(action == 0 ? "" : selected, 30);
            name.setEditable(action == 0);
            var value = new JTextField(action == 0 ? lastInput.getOrDefault(exercise.id(), exercise.sampleInput())
                    : cases.get(selected), 45);
            if (JOptionPane.showConfirmDialog(parent, new Object[]{"Name", name, exercise.inputSyntax(), value},
                    "Save input", JOptionPane.OK_CANCEL_OPTION) == JOptionPane.OK_OPTION) {
                var item = new NamedInput(name.getText(), value.getText());
                if (action == 0 && cases.containsKey(item.name())) {
                    throw new IllegalArgumentException("Case already exists. Use Edit instead.");
                }
                cases.put(item.name(), item.value());
                selected = item.name();
            }
        }
    }

    /** The trimmed input, or null when the learner cancels or enters nothing. */
    String ask(Project project, Exercise exercise, boolean debug) {
        String previous = lastInput.getOrDefault(exercise.id(), exercise.sampleInput());
        String input = Messages.showInputDialog(
                project,
                exercise.inputSyntax(),
                (debug ? "Debug " : "Run ") + exercise.title() + " With Input",
                null,
                previous,
                null);
        if (input == null || input.isBlank()) {
            return null;
        }
        String trimmed = input.trim();
        lastInput.put(exercise.id(), trimmed);
        return trimmed;
    }
}
