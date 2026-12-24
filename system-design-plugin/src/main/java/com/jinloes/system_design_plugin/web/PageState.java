package com.jinloes.system_design_plugin.web;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.jinloes.system_design_plugin.catalog.DesignCatalog;
import com.jinloes.system_design_plugin.catalog.DesignCatalog.Problem;
import com.jinloes.system_design_plugin.catalog.GuideCatalog;
import com.jinloes.system_design_plugin.catalog.GuideCatalog.Guide;
import com.jinloes.system_design_plugin.catalog.TrackCatalog;
import com.jinloes.system_design_plugin.catalog.TrackCatalog.Track;
import com.jinloes.system_design_plugin.catalog.TrackRecency;
import com.jinloes.system_design_plugin.catalog.TrackRecency.Recency;
import com.jinloes.system_design_plugin.interview.InterviewFeedback;
import com.jinloes.system_design_plugin.state.DesignProgress;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Serializes the tool window's state for {@code window.designRender}. The contract is mirrored in
 * {@code web/src/types.ts}; change both together.
 *
 * <p>Statement, hint, and guide text is converted with {@link MarkdownHtml}, which escapes it, so the page may
 * insert those fields as HTML. Every other string is plain text. A problem's interviewer-only
 * {@link Problem#expectations() expectations} are never serialized; feedback may paraphrase them.
 */
public final class PageState {
    private static final Gson GSON = new GsonBuilder().serializeNulls().create();

    private PageState() {
    }

    /** The IDE colors and fonts the pages adopt, as CSS values. */
    public record Theme(boolean dark, String background, String foreground, String secondary, String border,
                        String accent, String fontFamily, int fontSize) {
    }

    public record AttemptInfo(String id, String label, String customLabel, LevelReadiness.Score latest) {
        public AttemptInfo(String id, String label, String customLabel) {
            this(id, label, customLabel, null);
        }
        public AttemptInfo(String id, String label) {
            this(id, label, "");
        }

        public AttemptInfo {
            id = Objects.requireNonNull(id, "id");
            label = Objects.requireNonNull(label, "label");
            customLabel = Objects.requireNonNullElse(customLabel, "");
        }
    }

    /** One saved review of an attempt and whether the attempt has changed since that review. */
    public record Review(InterviewFeedback.Stored stored, boolean stale) {
        public Review {
            Objects.requireNonNull(stored, "stored");
        }
    }

    /** Aggregate rubric score for one dimension across reviewed problems, paired with its primary study guide. */
    public record DimensionSummary(String name, double averageScore, int reviewedCount,
                                   String guideId, String guideTitle) {
        public DimensionSummary {
            name = Objects.requireNonNull(name, "name");
            guideId = Objects.requireNonNull(guideId, "guideId");
            guideTitle = Objects.requireNonNull(guideTitle, "guideTitle");
        }
    }

    /** One turn in the per-problem AI Coach / Clarify conversation. Assistant turns carry escaped HTML from {@link MarkdownHtml}. */
    public record CoachTurn(String role, String text, String html, String mode, boolean archived) {
        public CoachTurn(String role, String text, String html, String mode) {
            this(role, text, html, mode, false);
        }
        public CoachTurn(String role, String text, String html) {
            this(role, text, html, "coach");
        }

        public CoachTurn {
            role = "assistant".equals(role) ? "assistant" : "user";
            text = Objects.requireNonNullElse(text, "");
            html = Objects.requireNonNullElse(html, "");
            mode = "clarify".equals(mode) ? "clarify" : "coach";
        }

        static List<CoachTurn> from(List<DesignProgress.CoachTurn> turns) {
            return turns.stream()
                    .map(turn -> new CoachTurn(turn.role, turn.text,
                            "assistant".equals(turn.role) ? MarkdownHtml.toHtml(turn.text) : "",
                            turn.mode, turn.archived))
                    .toList();
        }
    }

    /** Side questions about Coach replies. {@code pending} is the question being answered or that failed. */
    public record Questions(boolean running, List<CoachTurn> messages, String pending, String error) {
        static final Questions EMPTY = new Questions(false, List.of(), "", "");

        public Questions {
            messages = List.copyOf(messages);
        }
    }

    /** Selected conversation, problem clarifications and side questions. */
    public record Coach(boolean running, List<CoachTurn> messages, String error, Questions questions) {
        public static final Coach EMPTY = new Coach(false, List.of(), "");

        public Coach(boolean running, List<CoachTurn> messages, String error) {
            this(running, messages, error, Questions.EMPTY);
        }

        public Coach {
            messages = List.copyOf(messages);
            error = Objects.requireNonNullElse(error, "");
        }
    }

    /** Everything the tool window shows. {@code selected} may be {@code null}; {@code reviews} is newest first. */
    public record View(Map<String, String> verdicts, List<DimensionSummary> dimensionSummary,
                       Problem selected, List<AttemptInfo> attempts,
                       String selectedAttempt, int hintsRevealed, String targetLevel, boolean running,
                       List<Review> reviews, String error, Coach coach) {
        public View(Map<String, String> verdicts, List<DimensionSummary> dimensionSummary,
                    Problem selected, List<AttemptInfo> attempts,
                    String selectedAttempt, int hintsRevealed, String targetLevel, boolean running,
                    List<Review> reviews, String error) {
            this(verdicts, dimensionSummary, selected, attempts, selectedAttempt, hintsRevealed,
                    targetLevel, running, reviews, error, Coach.EMPTY);
        }

        public View(Set<String> reviewed, Problem selected, List<AttemptInfo> attempts, String selectedAttempt,
                    int hintsRevealed, boolean running, List<Review> reviews, String error) {
            this(reviewed, selected, attempts, selectedAttempt, hintsRevealed,
                    DesignCatalog.DEFAULT_LEVEL, running, reviews, error);
        }

        public View(Set<String> reviewed, Problem selected, List<AttemptInfo> attempts, String selectedAttempt,
                    int hintsRevealed, String targetLevel, boolean running, List<Review> reviews, String error) {
            this(reviewed.stream().collect(Collectors.toUnmodifiableMap(id -> id, ignored -> "")),
                    selected, attempts, selectedAttempt, hintsRevealed, targetLevel, running, reviews, error);
        }

        public View(Map<String, String> verdicts, Problem selected, List<AttemptInfo> attempts,
                    String selectedAttempt, int hintsRevealed, String targetLevel, boolean running,
                    List<Review> reviews, String error) {
            this(verdicts, ToolWindowView.summarizeDimensions(Map.of()), selected, attempts,
                    selectedAttempt, hintsRevealed, targetLevel, running, reviews, error, Coach.EMPTY);
        }

        public View {
            verdicts = Map.copyOf(verdicts);
            dimensionSummary = List.copyOf(dimensionSummary);
            attempts = List.copyOf(attempts);
            selectedAttempt = Objects.requireNonNullElse(selectedAttempt, "");
            targetLevel = DesignCatalog.normalizeLevel(targetLevel);
            reviews = List.copyOf(reviews);
            error = Objects.requireNonNullElse(error, "");
            coach = Objects.requireNonNullElse(coach, Coach.EMPTY);
        }

        public View withCoach(Coach nextCoach) {
            return withCoach(nextCoach, Map.of());
        }

        View withCoach(Coach nextCoach, Map<String, LevelReadiness.Score> latest) {
            List<AttemptInfo> scored = attempts.stream().map(a -> new AttemptInfo(
                    a.id(), a.label(), a.customLabel(), latest.getOrDefault(a.id(), a.latest()))).toList();
            return new View(verdicts, dimensionSummary, selected, scored, selectedAttempt,
                    hintsRevealed, targetLevel, running, reviews, error, nextCoach);
        }

        public Set<String> reviewed() {
            return verdicts.keySet();
        }

        public InterviewFeedback.Stored feedback() {
            return reviews.isEmpty() ? null : reviews.get(0).stored();
        }

        public boolean stale() {
            return !reviews.isEmpty() && reviews.get(0).stale();
        }
    }

    public static String toJson(View view, Theme theme) {
        JsonObject state = new JsonObject();
        state.add("theme", GSON.toJsonTree(theme));
        state.add("levels", GSON.toJsonTree(DesignCatalog.LEVELS));
        state.addProperty("targetLevel", view.targetLevel());
        state.add("tracks", tracks());
        state.add("guides", guides());
        JsonArray problems = new JsonArray();
        for (Problem problem : DesignCatalog.all()) {
            JsonObject item = new JsonObject();
            item.addProperty("id", problem.id());
            item.addProperty("title", problem.title());
            item.addProperty("difficulty", problem.difficulty());
            item.addProperty("summary", problem.summary());
            item.add("tracks", GSON.toJsonTree(TrackCatalog.containing(problem.id())));
            item.addProperty("reviewed", view.verdicts().containsKey(problem.id()));
            item.addProperty("verdict", view.verdicts().getOrDefault(problem.id(), ""));
            item.addProperty("selected", view.selected() != null && view.selected().id().equals(problem.id()));
            problems.add(item);
        }
        state.add("problems", problems);
        JsonArray dimensionSummary = new JsonArray();
        for (DimensionSummary item : view.dimensionSummary()) {
            JsonObject summary = new JsonObject();
            summary.addProperty("name", item.name());
            summary.addProperty("averageScore", item.averageScore());
            summary.addProperty("reviewedCount", item.reviewedCount());
            summary.addProperty("guideId", item.guideId());
            summary.addProperty("guideTitle", item.guideTitle());
            dimensionSummary.add(summary);
        }
        state.add("dimensionSummary", dimensionSummary);
        state.add("selected", view.selected() == null ? null : selected(view));
        state.addProperty("running", view.running());
        JsonArray reviews = new JsonArray();
        for (Review item : view.reviews()) {
            reviews.add(review(item));
        }
        state.add("reviews", reviews);
        state.add("feedback", view.reviews().isEmpty() ? null : review(view.reviews().get(0)));
        state.addProperty("stale", view.stale());
        state.addProperty("error", view.error());
        state.add("coach", coachJson(view.coach()));
        return GSON.toJson(state);
    }

    private static JsonObject coachJson(Coach coach) {
        JsonObject questions = new JsonObject();
        questions.addProperty("running", coach.questions().running());
        questions.add("messages", turns(coach.questions().messages()));
        questions.addProperty("pending", coach.questions().pending());
        questions.addProperty("error", coach.questions().error());
        JsonObject object = new JsonObject();
        object.addProperty("running", coach.running());
        object.add("messages", turns(coach.messages()));
        object.addProperty("error", coach.error());
        object.add("questions", questions);
        return object;
    }

    private static JsonArray turns(List<CoachTurn> source) {
        JsonArray messages = new JsonArray();
        for (CoachTurn turn : source) {
            JsonObject item = new JsonObject();
            item.addProperty("role", turn.role());
            item.addProperty("text", turn.text());
            item.addProperty("html", turn.html());
            item.addProperty("mode", turn.mode());
            item.addProperty("archived", turn.archived());
            messages.add(item);
        }
        return messages;
    }

    private static JsonArray tracks() {
        JsonArray array = new JsonArray();
        for (Track track : TrackCatalog.all()) {
            JsonObject item = new JsonObject();
            item.addProperty("id", track.id());
            item.addProperty("title", track.title());
            item.addProperty("summary", track.summary());
            item.add("problemIds", GSON.toJsonTree(track.problemIds()));
            item.add("recency", TrackRecency.forTrack(track.id()).map(PageState::recency).orElse(null));
            array.add(item);
        }
        return array;
    }

    private static JsonObject recency(Recency recency) {
        JsonObject object = new JsonObject();
        object.addProperty("updatedAt", recency.updatedAt());
        object.addProperty("note", recency.note());
        JsonObject levels = new JsonObject();
        recency.levels().forEach((problemId, level) -> levels.addProperty(problemId, level.key()));
        object.add("levels", levels);
        return object;
    }

    private static JsonArray guides() {
        JsonArray array = new JsonArray();
        for (Guide guide : GuideCatalog.all()) {
            JsonObject item = new JsonObject();
            item.addProperty("id", guide.id());
            item.addProperty("title", guide.title());
            item.addProperty("summary", guide.summary());
            item.addProperty("bodyHtml", MarkdownHtml.toHtml(guide.body()));
            item.add("relatedProblemIds", GSON.toJsonTree(guide.relatedProblemIds()));
            array.add(item);
        }
        return array;
    }

    private static JsonObject selected(View view) {
        Problem problem = view.selected();
        JsonObject selected = new JsonObject();
        selected.addProperty("id", problem.id());
        selected.addProperty("title", problem.title());
        selected.addProperty("difficulty", problem.difficulty());
        selected.addProperty("promptHtml", MarkdownHtml.firstParagraphHtml(problem.statement()));
        selected.addProperty("statementHtml", MarkdownHtml.toHtml(problem.statement()));
        int revealed = Math.max(0, Math.min(view.hintsRevealed(), problem.hints().size()));
        JsonArray hints = new JsonArray();
        problem.hints().subList(0, revealed).forEach(hint -> hints.add(MarkdownHtml.inline(hint)));
        selected.add("hintsHtml", hints);
        selected.addProperty("hintCount", problem.hints().size());
        JsonArray attempts = new JsonArray();
        for (AttemptInfo attempt : view.attempts()) {
            JsonObject item = new JsonObject();
            item.addProperty("id", attempt.id());
            item.addProperty("label", attempt.label());
            item.addProperty("customLabel", attempt.customLabel());
            item.add("latest", GSON.toJsonTree(attempt.latest()));
            attempts.add(item);
        }
        selected.add("attempts", attempts);
        selected.addProperty("selectedAttempt", view.selectedAttempt());
        return selected;
    }

    private static JsonObject review(Review item) {
        InterviewFeedback.Stored stored = item.stored();
        InterviewFeedback feedback = stored.feedback();
        JsonObject json = new JsonObject();
        json.addProperty("parsed", feedback.parsed());
        json.addProperty("verdict", feedback.verdict());
        json.addProperty("summary", feedback.summary());
        JsonArray dimensions = new JsonArray();
        for (InterviewFeedback.Dimension dimension : feedback.dimensions()) {
            JsonObject dim = new JsonObject();
            dim.addProperty("name", dimension.name());
            dim.addProperty("score", dimension.score());
            dim.add("strengths", GSON.toJsonTree(dimension.strengths()));
            dim.add("gaps", GSON.toJsonTree(dimension.gaps()));
            dimensions.add(dim);
        }
        json.add("dimensions", dimensions);
        json.add("followUpQuestions", GSON.toJsonTree(feedback.followUpQuestions()));
        json.add("nextSteps", GSON.toJsonTree(feedback.nextSteps()));
        json.add("missedExpectations", GSON.toJsonTree(feedback.missedExpectations()));
        json.addProperty("raw", feedback.raw());
        json.addProperty("model", stored.model());
        json.addProperty("createdAt", stored.createdAt());
        json.addProperty("level", stored.level());
        json.addProperty("round", stored.round());
        json.addProperty("followUpAnswers", stored.followUpAnswers());
        json.addProperty("stale", item.stale());
        return json;
    }
}
