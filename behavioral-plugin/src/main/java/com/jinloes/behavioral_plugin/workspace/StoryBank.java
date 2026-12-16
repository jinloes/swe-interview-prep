package com.jinloes.behavioral_plugin.workspace;

import com.jinloes.behavioral_plugin.catalog.QuestionCatalog;
import com.jinloes.behavioral_plugin.interview.InterviewFeedback;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public record StoryBank(List<Entry> entries, Map<String, String> best) {
    public record Entry(String question, String id, String family, String label, List<Result> results) {}
    public record Result(String date, String round, String verdict, Map<String, Integer> scores, boolean stale) {}

    public static List<InterviewFeedback.Stored> history(StoryWorkspace workspace, String question, String id,
                                                         String level, String profile) throws IOException {
        return workspace.feedbackHistory(question, id).stream()
                .filter(r -> level.equals(r.level()) && profile.equals(r.profile())).toList();
    }

    public static StoryBank load(StoryWorkspace workspace, String level, String profile,
                                 Map<String, String> labels, Map<String, String> families) throws IOException {
        var entries = new ArrayList<Entry>();
        var best = new HashMap<String, String>();
        var verdicts = QuestionCatalog.VERDICTS;
        for (var q : QuestionCatalog.all()) {
            for (var attempt : workspace.attempts(q.id())) {
                String id = attempt.id();
                String fp = workspace.fingerprint(q.id(), id);
                var results = new ArrayList<Result>();
                for (var r : history(workspace, q.id(), id, level, profile)) {
                    var feedback = r.feedback();
                    if (!feedback.parsed() || !verdicts.contains(feedback.verdict())) continue;
                    var scores = new HashMap<String, Integer>();
                    for (var d : feedback.dimensions()) scores.put(d.name(), d.score());
                    boolean stale = !r.fingerprint().equals(fp);
                    results.add(new Result(r.createdAt(), r.round(), feedback.verdict(), scores, stale));
                    if (!stale) best.merge(q.id(), feedback.verdict(),
                            (a, b) -> verdicts.indexOf(a) < verdicts.indexOf(b) ? a : b);
                }
                entries.add(new Entry(q.id(), id, families.getOrDefault(id, id),
                        labels.getOrDefault(id, q.title() + " · " + id), results));
            }
        }
        return new StoryBank(entries, best);
    }
}
