package com.jinloes.coding_plugin.ui;

import com.intellij.ui.components.JBLabel;
import com.intellij.ui.components.JBScrollPane;
import com.jinloes.coding_plugin.catalog.ExerciseCatalog.Exercise;

import javax.swing.JButton;
import javax.swing.JPanel;
import javax.swing.Timer;
import java.awt.BorderLayout;
import java.time.Duration;
import java.util.function.IntConsumer;

final class TimedMock extends JPanel {
    private final long start = System.nanoTime();
    private final Timer timer;

    static String statement(Exercise exercise) {
        var html = new StringBuilder(MarkdownHtml.toHtml(exercise.statement()));
        html.append("<h3>Examples</h3>");
        for (var example : exercise.examples()) {
            html.append("<p>Input: ").append(MarkdownHtml.inline(example.input()))
                    .append("<br>Output: ").append(MarkdownHtml.inline(example.output())).append("</p>");
        }
        return html.toString();
    }

    TimedMock(Exercise exercise, int minutes, Runnable examples, Runnable custom, Runnable stop,
              IntConsumer finish, Runnable leave) {
        super(new BorderLayout(0, 6));
        var clock = new JBLabel();
        Runnable update = () -> {
            int left = minutes * 60 - seconds();
            clock.setText(left > 0 ? "Blind mock · %02d:%02d remaining".formatted(left / 60, left % 60)
                    : "Time up · finish for an untimed result");
        };
        timer = new Timer(500, _ -> update.run());
        update.run();
        timer.start();
        add(clock, BorderLayout.NORTH);
        var problem = PracticeViews.htmlPane();
        PracticeViews.setHtmlBody(problem, statement(exercise));
        add(new JBScrollPane(problem), BorderLayout.CENTER);
        add(PracticeViews.column(button("Run examples", examples), button("Run with input", custom),
                button("Stop run", stop), button("Finish and check", () -> finish.accept(seconds())),
                button("Leave without scoring", leave)), BorderLayout.SOUTH);
    }

    private static JButton button(String title, Runnable action) {
        var button = new JButton(title);
        button.addActionListener(_ -> action.run());
        return button;
    }

    private int seconds() {
        return (int) Duration.ofNanos(System.nanoTime() - start).toSeconds();
    }

    void close() {
        timer.stop();
    }
}
