package com.jinloes.system_design_plugin.web;

import com.jinloes.system_design_plugin.interview.CoachPrompt;
import com.jinloes.system_design_plugin.state.DesignProgress;

import java.util.List;
import java.util.Objects;

/**
 * Questions about a Coach reply. They keep a separate history, so asking one never moves or evicts the reply being
 * read. The page quotes the passage it asks about at the start of the question.
 */
public final class SideQuestions {
    private record Pending(String key, String text) {
        static final Pending NONE = new Pending("", "");
    }

    private final DesignProgress progress;
    private volatile Pending pending = Pending.NONE;
    private volatile boolean running;
    private volatile String error = "";

    SideQuestions(DesignProgress progress) {
        this.progress = Objects.requireNonNull(progress, "progress");
    }

    /** Shows a question as asked. It stays, with any error, until it is answered, replaced or dismissed. */
    public void ask(String problemId, String attemptId, String question) {
        pending = new Pending(key(problemId, attemptId), question);
        error = "";
    }

    public void start() {
        running = true;
    }

    public void answer(String problemId, String attemptId, String question, String reply) {
        String key = key(problemId, attemptId);
        progress.appendCoachTurn(key, "user", question);
        progress.appendCoachTurn(key, "assistant", reply);
        dismiss();
    }

    public void finish(String failure) {
        running = false;
        error = failure;
    }

    public void dismiss() {
        pending = Pending.NONE;
        error = "";
    }

    public boolean running() {
        return running;
    }

    void reset(String problemId, boolean delete) {
        dismiss();
        progress.resetCoach(key(problemId, progress.selectedAttempt(problemId)), delete);
    }

    List<CoachPrompt.Turn> history(String problemId, String attemptId) {
        return progress.coachHistory(key(problemId, attemptId)).stream()
                .filter(turn -> !turn.archived)
                .map(turn -> new CoachPrompt.Turn(turn.role, turn.text))
                .toList();
    }

    PageState.Questions view(String problemId, String attemptId) {
        String key = key(problemId, attemptId);
        Pending shown = pending.key().equals(key) ? pending : Pending.NONE;
        return new PageState.Questions(running, PageState.CoachTurn.from(progress.coachHistory(key)),
                shown.text(), shown == Pending.NONE ? "" : error);
    }

    private static String key(String problemId, String attemptId) {
        return DesignProgress.QUESTIONS_PREFIX + DesignSession.coachKey(problemId, attemptId);
    }
}
