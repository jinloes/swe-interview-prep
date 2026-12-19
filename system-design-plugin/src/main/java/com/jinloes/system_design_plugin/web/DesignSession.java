package com.jinloes.system_design_plugin.web;

import com.jinloes.system_design_plugin.catalog.DesignCatalog;
import com.jinloes.system_design_plugin.catalog.DesignCatalog.Problem;
import com.jinloes.system_design_plugin.interview.CoachPrompt;
import com.jinloes.system_design_plugin.interview.DiagramSummary;
import com.jinloes.system_design_plugin.interview.InterviewFeedback;
import com.jinloes.system_design_plugin.interview.InterviewPrompt;
import com.jinloes.system_design_plugin.state.DesignProgress;
import com.jinloes.system_design_plugin.workspace.DesignWorkspace;
import com.jinloes.system_design_plugin.workspace.DesignWorkspace.Attempt;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.file.attribute.FileTime;
import java.time.Instant;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Consumer;

/**
 * Non-UI state coordinator for the practice tool window: binds workspace operations, progress mutations,
 * prompt preparation, review persistence, and view assembly outside the Swing/JCEF shell.
 */
public final class DesignSession {
    private final DesignWorkspace workspace;
    private final DesignProgress progress;
    private final LevelReadiness readiness = new LevelReadiness();
    private volatile String selectedProblem = "";
    private volatile String error = "";
    private volatile String coachError = "";

    public DesignSession(DesignWorkspace workspace, DesignProgress progress) {
        this.workspace = Objects.requireNonNull(workspace, "workspace");
        this.progress = Objects.requireNonNull(progress, "progress");
    }

    public record PreparedCoach(Problem problem, String targetLevel, String question, String prompt) {
        public PreparedCoach {
            Objects.requireNonNull(problem, "problem");
            targetLevel = DesignCatalog.normalizeLevel(targetLevel);
            Objects.requireNonNull(question, "question");
            Objects.requireNonNull(prompt, "prompt");
        }
    }

    public record PreparedReview(Attempt attempt, Problem problem, String targetLevel,
                                 String fingerprint, String followUpAnswers, String prompt) {
        public PreparedReview {
            Objects.requireNonNull(attempt, "attempt");
            Objects.requireNonNull(problem, "problem");
            targetLevel = DesignCatalog.normalizeLevel(targetLevel);
            Objects.requireNonNull(fingerprint, "fingerprint");
            followUpAnswers = Objects.requireNonNullElse(followUpAnswers, "");
            Objects.requireNonNull(prompt, "prompt");
        }
    }

    public String selectedProblem() {
        return selectedProblem;
    }

    public String error() {
        return error;
    }

    public void setError(String message) {
        error = message == null ? "" : message;
    }

    public void clearError() {
        error = "";
    }

    public String coachError() {
        return coachError;
    }

    public void setCoachError(String message) {
        coachError = message == null ? "" : message;
    }

    public void clearCoachError() {
        coachError = "";
    }

    public void selectProblem(String problemId) {
        error = "";
        coachError = "";
        if (problemId != null && DesignCatalog.exists(problemId)) {
            selectedProblem = problemId;
        }
    }

    public Attempt createAttempt(String problemId) throws IOException {
        error = "";
        Problem problem = DesignCatalog.find(problemId);
        Attempt attempt = workspace.create(problem);
        progress.entry(attempt.id(), problem.id());
        progress.select(problem.id(), attempt.id());
        selectedProblem = problem.id();
        return attempt;
    }

    public Attempt selectAttempt(String attemptId) throws IOException {
        error = "";
        Attempt attempt = workspace.read(attemptId);
        progress.select(attempt.problemId(), attempt.id());
        return attempt;
    }

    public Attempt readAttempt(String attemptId) throws IOException {
        return workspace.read(attemptId);
    }

    public Attempt renameAttempt(String attemptId, String label) throws IOException {
        error = "";
        Attempt attempt = workspace.read(attemptId);
        progress.renameAttempt(attempt.id(), attempt.problemId(), label);
        return attempt;
    }

    public Attempt revealHint(String attemptId) throws IOException {
        error = "";
        Attempt attempt = workspace.read(attemptId);
        progress.revealHint(attempt.id(), attempt.problemId());
        return attempt;
    }

    public void selectLevel(String level) {
        error = "";
        progress.setTargetLevel(level);
    }

    public boolean deleteAttempt(String attemptId, boolean reviewRunning, Consumer<Attempt> beforeDelete)
            throws IOException {
        Objects.requireNonNull(beforeDelete, "beforeDelete");
        if (reviewRunning) {
            error = "Finish or cancel the running review before deleting an attempt.";
            return false;
        }
        error = "";
        Attempt attempt = workspace.read(attemptId);
        beforeDelete.accept(attempt);
        workspace.delete(attempt.id());
        progress.removeAttempt(attempt.id());
        return true;
    }

    public PreparedReview preparePrompt(Attempt attempt, String targetLevel, String followUpAnswers)
            throws IOException {
        return preparePrompt(attempt, targetLevel, followUpAnswers, "");
    }

    public PreparedReview preparePrompt(Attempt attempt, String targetLevel, String followUpAnswers, String trackId)
            throws IOException {
        Attempt stored = workspace.read(attempt.id());
        Problem problem = DesignCatalog.find(stored.problemId());
        String normalizedLevel = DesignCatalog.normalizeLevel(targetLevel);
        DesignWorkspace.ReviewInput input = workspace.reviewInput(stored);
        String summary = DiagramSummary.summarize(input.diagram());
        String answers = followUpAnswers == null ? "" : followUpAnswers;
        List<String> priorFollowUps = answers.isBlank() ? List.of() : probeHistory(stored, normalizedLevel);
        String prompt = InterviewPrompt.build(problem, normalizedLevel, input.notes(), summary, priorFollowUps,
                answers, trackId);
        return new PreparedReview(stored, problem, normalizedLevel, input.fingerprint(), answers, prompt);
    }

    public InterviewFeedback.Stored recordCompletedReview(
            PreparedReview prepared, InterviewFeedback feedback, String model) throws IOException {
        String round = prepared.followUpAnswers().isBlank()
                ? InterviewFeedback.ROUND_INITIAL
                : InterviewFeedback.ROUND_FOLLOW_UP;
        InterviewFeedback.Stored stored = new InterviewFeedback.Stored(
                feedback, prepared.fingerprint(), model, Instant.now().toString(),
                prepared.targetLevel(), round, prepared.followUpAnswers());
        workspace.saveFeedback(prepared.attempt(), stored.toJson());
        String verdict = feedback.parsed() ? feedback.verdict() : "";
        progress.recordReview(
                prepared.attempt().id(), prepared.problem().id(), verdict, dimensionScoreMap(feedback));
        return stored;
    }

    public PreparedCoach prepareCoach(String problemId, String targetLevel, String question) throws IOException {
        return prepareCoach(problemId, targetLevel, CoachPrompt.Mode.COACH, question);
    }

    public PreparedCoach prepareCoach(
            String problemId, String targetLevel, CoachPrompt.Mode mode, String question) throws IOException {
        return prepareCoach(problemId, targetLevel, mode, question, progress.selectedAttempt(problemId));
    }

    public PreparedCoach prepareCoach(
            String problemId, String targetLevel, CoachPrompt.Mode mode, String question, String attemptId) throws IOException {
        Problem problem = DesignCatalog.find(problemId);
        String normalizedLevel = DesignCatalog.normalizeLevel(targetLevel);
        String notes = "";
        String diagramSummary = "";
        String feedbackSummary = "";
        if (attemptId != null && !attemptId.isEmpty()) {
            try {
                Attempt attempt = workspace.read(attemptId);
                DesignWorkspace.ReviewInput input = workspace.reviewInput(attempt);
                notes = input.notes();
                diagramSummary = DiagramSummary.summarize(input.diagram());
                if (mode == CoachPrompt.Mode.COACH) {
                    feedbackSummary = latestFeedbackSummary(attempt, normalizedLevel, input.fingerprint());
                }
            } catch (IOException | IllegalArgumentException ignored) {
                // Missing or deleted attempt falls back to problem-only coaching context.
            }
        }
        List<CoachPrompt.Turn> history = conversation(problem.id(), attemptId).stream()
                .filter(turn -> !turn.archived)
                .filter(turn -> mode == CoachPrompt.Mode.COACH || "clarify".equals(turn.mode))
                .map(turn -> new CoachPrompt.Turn(turn.role, turn.text))
                .toList();
        String prompt = CoachPrompt.build(
                problem, normalizedLevel, mode, notes, diagramSummary, feedbackSummary, history, question);
        return new PreparedCoach(problem, normalizedLevel, question, prompt);
    }

    public void recordCoachExchange(String problemId, String question, String reply) {
        recordCoachExchange(problemId, CoachPrompt.Mode.COACH, question, reply);
    }

    public void recordCoachExchange(String problemId, CoachPrompt.Mode mode, String question, String reply) {
        recordCoachExchange(problemId, mode, question, reply, progress.selectedAttempt(problemId));
    }

    public void recordCoachExchange(String problemId, CoachPrompt.Mode mode, String question, String reply, String attemptId) {
        String tag = mode == CoachPrompt.Mode.CLARIFY ? "clarify" : "coach";
        String key = mode == CoachPrompt.Mode.CLARIFY ? problemId : coachKey(problemId, attemptId);
        progress.appendCoachTurn(key, "user", question, tag);
        progress.appendCoachTurn(key, "assistant", reply, tag);
    }

    private static String coachKey(String problemId, String attemptId) {
        return Objects.requireNonNullElse(attemptId, "").isEmpty() ? problemId : "attempt:" + attemptId;
    }

    private List<DesignProgress.CoachTurn> conversation(String problemId, String attemptId) {
        String key = coachKey(problemId, attemptId);
        if (key.equals(problemId)) {
            return progress.coachHistory(problemId);
        }
        return java.util.stream.Stream.concat(progress.coachHistory(key).stream(),
                progress.coachHistory(problemId).stream().filter(turn -> "clarify".equals(turn.mode))).toList();
    }

    public void newCoach(String problemId) {
        coachError = "";
        progress.resetCoach(coachKey(problemId, progress.selectedAttempt(problemId)), false);
    }

    public void clearCoach(String problemId) {
        coachError = "";
        progress.resetCoach(coachKey(problemId, progress.selectedAttempt(problemId)), true);
    }

    public PageState.View view(boolean running, ZoneId zone) {
        return view(selectedProblem, running, error, false, coachError, zone, workspaceStore());
    }

    public PageState.View view(String problemId, boolean running, String currentError, ZoneId zone) {
        return view(problemId, running, currentError, false, coachError, zone, workspaceStore());
    }

    public PageState.View view(String problemId, boolean running, String currentError,
                               boolean coachRunning, String currentCoachError, ZoneId zone) {
        return view(problemId, running, currentError, coachRunning, currentCoachError, zone, workspaceStore());
    }

    PageState.View view(String problemId, boolean running, String currentError, ZoneId zone,
                        ToolWindowView.AttemptStore store) {
        return view(problemId, running, currentError, false, coachError, zone, store);
    }

    PageState.View view(String problemId, boolean running, String currentError,
                        boolean coachRunning, String currentCoachError, ZoneId zone,
                        ToolWindowView.AttemptStore store) {
        backfillProblemAttemptScores(problemId, store);
        var data = progress.getState();
        var snapshot = readiness.snapshot(data, workspace, currentError);
        PageState.View base = ToolWindowView.build(
                problemId,
                running,
                snapshot.error(),
                snapshot.verdicts(),
                snapshot.scores(),
                data.targetLevel,
                progress::selectedAttempt,
                progress::attemptLabel,
                progress::hintsRevealed,
                store,
                zone);
        if (base.selected() == null) {
            return base;
        }
        List<PageState.CoachTurn> messages = conversation(base.selected().id(), base.selectedAttempt()).stream()
                .map(turn -> new PageState.CoachTurn(
                        turn.role,
                        turn.text,
                        "assistant".equals(turn.role) ? MarkdownHtml.toHtml(turn.text) : "",
                        turn.mode, turn.archived))
                .toList();
        return base.withCoach(new PageState.Coach(coachRunning, messages, currentCoachError),
                snapshot.latestByAttempt());
    }

    private ToolWindowView.AttemptStore workspaceStore() {
        return new ToolWindowView.AttemptStore() {
            @Override
            public List<ToolWindowView.AttemptEntry> attempts(String problemId) throws IOException {
                return workspace.attempts(problemId).stream()
                        .map(attempt -> new ToolWindowView.AttemptEntry(attempt.id(), attemptCreatedTime(attempt)))
                        .toList();
            }

            @Override
            public List<InterviewFeedback.Stored> feedbackHistory(String attemptId) throws IOException {
                return workspace.feedbackHistory(attemptId, InterviewFeedback.Stored::fromJson);
            }

            @Override
            public String fingerprint(String attemptId) throws IOException {
                return workspace.fingerprint(attemptId);
            }
        };
    }

    private FileTime attemptCreatedTime(Attempt attempt) {
        long recorded = progress.createdAtMillis(attempt.id());
        return recorded > 0L ? FileTime.fromMillis(recorded) : filesystemCreationTime(attempt.directory());
    }

    static FileTime filesystemCreationTime(Path directory) {
        try {
            return Files.readAttributes(directory, BasicFileAttributes.class, LinkOption.NOFOLLOW_LINKS)
                    .creationTime();
        } catch (IOException exception) {
            return FileTime.fromMillis(0);
        }
    }

    private List<String> probeHistory(Attempt attempt, String level) throws IOException {
        List<String> turns = new java.util.ArrayList<>();
        for (InterviewFeedback.Stored stored : workspace.feedbackHistory(attempt, InterviewFeedback.Stored::fromJson)) {
            if (!DesignCatalog.normalizeLevel(stored.level()).equals(level)
                    || stored.feedback().followUpQuestions().isEmpty()) {
                continue;
            }
            turns.add(stored.feedback().followUpQuestions().getFirst());
            if (stored.round().equals(InterviewFeedback.ROUND_INITIAL)) {
                break;
            }
            turns.add("Earlier candidate answer: " + stored.followUpAnswers());
        }
        return turns;
    }

    private String latestFeedbackSummary(Attempt attempt, String level, String fingerprint) throws IOException {
        for (InterviewFeedback.Stored stored : workspace.feedbackHistory(attempt, InterviewFeedback.Stored::fromJson)) {
            if (stored.feedback().parsed() && DesignCatalog.normalizeLevel(stored.level()).equals(level)) {
                InterviewFeedback review = stored.feedback();
                return review.verdict() + ": " + review.summary()
                        + "\nDesign changed since review: " + !fingerprint.equals(stored.fingerprint())
                        + "\nDimensions: " + review.dimensions()
                        + "\nMissed expectations: " + review.missedExpectations()
                        + "\nNext steps: " + review.nextSteps()
                        + "\nFollow-up questions: " + review.followUpQuestions();
            }
        }
        return "";
    }

    private void backfillProblemAttemptScores(String problemId, ToolWindowView.AttemptStore store) {
        if (problemId == null || !DesignCatalog.exists(problemId)) {
            return;
        }
        try {
            for (ToolWindowView.AttemptEntry attempt : store.attempts(problemId)) {
                if (!progress.needsDimensionBackfill(attempt.id())) {
                    continue;
                }
                InterviewFeedback chosen = selectBackfillFeedback(store.feedbackHistory(attempt.id()));
                if (chosen == null
                        || !progress.backfillDimensionScores(
                                attempt.id(), problemId, chosen.verdict(), dimensionScoreMap(chosen))) {
                    progress.markDimensionBackfillChecked(attempt.id());
                }
            }
        } catch (IOException ignored) {
            // Listing or reading errors are surfaced by ToolWindowView.build below.
        }
    }

    static InterviewFeedback selectBackfillFeedback(List<InterviewFeedback.Stored> history) {
        InterviewFeedback strongest = null;
        for (InterviewFeedback.Stored stored : history) {
            InterviewFeedback candidate = stored.feedback();
            if (!candidate.parsed()
                    || !DesignCatalog.VERDICTS.contains(candidate.verdict())
                    || dimensionScoreMap(candidate).isEmpty()) {
                continue;
            }
            if (strongest == null || isStrongerFeedback(candidate, strongest)) {
                strongest = candidate;
            }
        }
        return strongest;
    }

    private static boolean isStrongerFeedback(InterviewFeedback candidate, InterviewFeedback incumbent) {
        int candidateRank = DesignCatalog.VERDICTS.indexOf(candidate.verdict());
        int incumbentRank = DesignCatalog.VERDICTS.indexOf(incumbent.verdict());
        if (candidateRank != incumbentRank) {
            return candidateRank < incumbentRank;
        }
        return averageFeedbackScore(candidate) > averageFeedbackScore(incumbent);
    }

    private static double averageFeedbackScore(InterviewFeedback feedback) {
        int sum = 0;
        for (InterviewFeedback.Dimension dimension : feedback.dimensions()) {
            sum += dimension.score();
        }
        return (double) sum / feedback.dimensions().size();
    }

    static Map<String, Integer> dimensionScoreMap(InterviewFeedback feedback) {
        if (!feedback.parsed()) {
            return Map.of();
        }
        Map<String, Integer> scores = new LinkedHashMap<>();
        for (InterviewFeedback.Dimension dimension : feedback.dimensions()) {
            scores.put(dimension.name(), dimension.score());
        }
        return scores;
    }
}
