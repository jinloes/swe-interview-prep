package com.jinloes.system_design_plugin.web;

import com.jinloes.system_design_plugin.catalog.DesignCatalog;
import com.jinloes.system_design_plugin.interview.InterviewFeedback;
import com.jinloes.system_design_plugin.state.DesignProgress;
import com.jinloes.system_design_plugin.workspace.DesignWorkspace;

import java.io.IOException;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Map;
import java.util.stream.Collectors;

/** Derived from saved reviews, never from the legacy mixed-level best score. */
final class LevelReadiness {
    record Score(String level, String verdict, Map<String, Integer> scores, String createdAt) {
        static Score read(String text) {
            var review = InterviewFeedback.Stored.fromJson(text);
            return new Score(DesignCatalog.normalizeLevel(review.level()), review.feedback().verdict(),
                    DesignSession.dimensionScoreMap(review.feedback()), review.createdAt());
        }

        int total() {
            return scores.values().stream().mapToInt(Integer::intValue).sum();
        }
    }

    private static final Comparator<Score> BEST = Comparator
            .comparingInt((Score score) -> DesignCatalog.VERDICTS.indexOf(score.verdict()))
            .thenComparing(Comparator.comparingInt(Score::total).reversed())
            .thenComparing(Score::createdAt, Comparator.reverseOrder());

    private record Cached(String problemId, String revision, Map<String, Score> best, Map<String, Score> latest) {}
    private final Map<String, Cached> cache = new HashMap<>();

    record Snapshot(Map<String, String> verdicts, Map<String, Map<String, Integer>> scores,
                    Map<String, Score> latestByAttempt, String error) {}

    synchronized Snapshot snapshot(DesignProgress.Data data, DesignWorkspace workspace, String error) {
        cache.keySet().retainAll(data.attempts.keySet());
        Map<String, Score> problems = new HashMap<>();
        Map<String, Score> latest = new HashMap<>();
        for (var attempt : data.attempts.entrySet()) {
            String id = attempt.getKey();
            var entry = attempt.getValue();
            if (entry.lastReviewedAt.isEmpty()) {
                continue;
            }
            try {
                Cached saved = cache.get(id);
                if (saved == null || !saved.revision().equals(entry.lastReviewedAt)) {
                    var owned = workspace.read(id);
                    saved = new Cached(owned.problemId(), entry.lastReviewedAt, new HashMap<>(), new HashMap<>());
                    for (Score score : workspace.feedbackScores(owned, Score::read)) {
                        if (!score.scores().isEmpty()) {
                            saved.latest().putIfAbsent(score.level(), score);
                            saved.best().merge(score.level(), score, java.util.function.BinaryOperator.minBy(BEST));
                        }
                    }
                    cache.put(id, saved);
                }
                if (!saved.problemId().equals(entry.problemId)) {
                    continue;
                }
                Score best = saved.best().get(data.targetLevel);
                if (best != null) {
                    problems.merge(entry.problemId, best, java.util.function.BinaryOperator.minBy(BEST));
                    latest.put(id, saved.latest().get(data.targetLevel));
                }
            } catch (IOException exception) {
                if (error.isEmpty()) {
                    error = "Readiness incomplete: could not read review history for " + entry.problemId;
                }
            }
        }
        return new Snapshot(
                problems.entrySet().stream().collect(Collectors.toMap(Map.Entry::getKey, e -> e.getValue().verdict())),
                problems.entrySet().stream().collect(Collectors.toMap(Map.Entry::getKey, e -> e.getValue().scores())),
                latest, error);
    }
}
