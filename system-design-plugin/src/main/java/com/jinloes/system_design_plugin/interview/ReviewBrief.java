package com.jinloes.system_design_plugin.interview;

import com.jinloes.system_design_plugin.interview.InterviewFeedback.Dimension;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Turns a parsed review into a coaching agenda. The interviewer's verdict, scores below target and top fixes come
 * first because they decide the outcome; then every gap is numbered by severity and lowest dimension score so
 * Coach and the learner can refer to the same point across a conversation.
 */
public final class ReviewBrief {
    private static final List<String> SEVERITIES = List.of("Blocker", "Important", "Below target", "Optional");
    private static final Pattern PREFIX =
            Pattern.compile("(Blocker|Important|Optional):\\s*(.*)", Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    private static final int TARGET_SCORE = 3;

    private record Point(int severity, Dimension dimension, String text) {
    }

    private ReviewBrief() {
    }

    public static String format(InterviewFeedback review, boolean designChanged) {
        StringBuilder brief = new StringBuilder(review.verdict()).append(": ").append(review.summary())
                .append("\nDesign changed since review: ").append(designChanged)
                .append("\nScores: ").append(review.dimensions().stream()
                        .map(dimension -> dimension.name() + " " + dimension.score() + "/4")
                        .collect(Collectors.joining(", ")))
                .append('\n');
        String belowTarget = review.dimensions().stream()
                .filter(dimension -> dimension.score() < TARGET_SCORE)
                .map(dimension -> dimension.name() + " " + dimension.score() + "/4")
                .collect(Collectors.joining(", "));
        if (!belowTarget.isEmpty()) {
            brief.append("Scores below target (").append(TARGET_SCORE).append("/4): ").append(belowTarget).append('\n');
        }
        section(brief, "Top fixes, in the interviewer's order", review.nextSteps());
        List<Point> points = points(review.dimensions());
        if (!points.isEmpty()) {
            brief.append("\nReview points, highest priority first:\n");
        }
        for (int index = 0; index < points.size(); index++) {
            Point point = points.get(index);
            brief.append("Point ").append(index + 1).append(" [").append(SEVERITIES.get(point.severity()))
                    .append("] ").append(point.dimension().name()).append(" (").append(point.dimension().score())
                    .append("/4): ").append(point.text()).append('\n');
        }
        section(brief, "Missed expectations", review.missedExpectations());
        section(brief, "Follow-up questions", review.followUpQuestions());
        section(brief, "Strengths to keep", review.dimensions().stream()
                .flatMap(dimension -> dimension.strengths().stream().map(text -> dimension.name() + ": " + text))
                .toList());
        return brief.toString();
    }

    private static List<Point> points(List<Dimension> dimensions) {
        List<Point> points = new ArrayList<>();
        for (Dimension dimension : dimensions) {
            for (String gap : dimension.gaps()) {
                Matcher tagged = PREFIX.matcher(gap.strip());
                if (!tagged.matches()) {
                    String severity = dimension.score() < TARGET_SCORE ? "Below target" : "Optional";
                    points.add(new Point(SEVERITIES.indexOf(severity), dimension, gap.strip()));
                } else if (!tagged.group(2).isBlank()) {
                    String tag = tagged.group(1).substring(0, 1).toUpperCase(Locale.ROOT)
                            + tagged.group(1).substring(1).toLowerCase(Locale.ROOT);
                    points.add(new Point(SEVERITIES.indexOf(tag), dimension, tagged.group(2).strip()));
                }
            }
        }
        // Both orders are stable, so equal points keep the rubric's dimension order.
        points.sort(Comparator.comparingInt(Point::severity).thenComparingInt(point -> point.dimension().score()));
        return points;
    }

    private static void section(StringBuilder brief, String title, List<String> items) {
        if (items.isEmpty()) {
            return;
        }
        brief.append('\n').append(title).append(":\n");
        items.forEach(item -> brief.append("- ").append(item).append('\n'));
    }
}
