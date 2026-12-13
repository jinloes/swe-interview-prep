package com.jinloes.practice_plugin.ui;

import com.jinloes.practice_plugin.catalog.ExerciseCatalog;
import com.jinloes.practice_plugin.catalog.ExerciseCatalog.Exercise;
import com.jinloes.practice_plugin.coach.CopilotCoach;
import com.jinloes.practice_plugin.run.CheckResult;
import com.jinloes.practice_plugin.state.ManagedPracticeProgress;
import com.jinloes.practice_plugin.workspace.ManagedPracticeWorkspace;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import javax.swing.JComponent;
import javax.swing.JPanel;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class AiComplexityControllerTest {
    @TempDir Path temporary;

    @Test
    void skipsWhenOptInDisabledOrAttemptDidNotPass() {
        ManagedPracticeProgress progress = new ManagedPracticeProgress();
        Exercise exercise = ExerciseCatalog.find("longest-unique-substring");
        ManagedPracticeWorkspace.Attempt attempt = new ManagedPracticeWorkspace.Attempt(
                "longest-unique-substring-1", exercise.id(), "1", temporary.resolve("Solution.java"));
        progress.record(attempt.id(), exercise.id(), "fp-1",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));

        RecordingView view = new RecordingView();
        ResultsView results = new ResultsView(view);
        AtomicInteger calls = new AtomicInteger();
        AiComplexityController controller = new AiComplexityController(
                null, progress, results, () -> attempt, () -> true,
                (prompt, settings, canceled) -> {
                    calls.incrementAndGet();
                    return "{}";
                },
                ignored -> "class Solution {}",
                Runnable::run,
                Runnable::run);

        controller.onCheckFinished(attempt.id(), exercise.id());
        assertThat(calls.get()).isZero();
        assertThat(results.aiComplexity()).isNull();

        progress.getState().coachAutoAnalyzeComplexity = true;
        progress.record(attempt.id(), exercise.id(), "fp-2",
                new CheckResult(CheckResult.Status.ASSERTION_FAILED, 5, 1, "failed"));
        controller.onCheckFinished(attempt.id(), exercise.id());
        assertThat(calls.get()).isZero();
    }

    @Test
    void runsOnPassPersistsResultAndServesFingerprintCache() {
        ManagedPracticeProgress progress = new ManagedPracticeProgress();
        progress.getState().coachAutoAnalyzeComplexity = true;
        progress.getState().coachModel = "gpt-5";
        Exercise exercise = ExerciseCatalog.find("longest-unique-substring");
        ManagedPracticeWorkspace.Attempt attempt = new ManagedPracticeWorkspace.Attempt(
                "longest-unique-substring-1", exercise.id(), "1", temporary.resolve("Solution.java"));
        progress.record(attempt.id(), exercise.id(), "fp-1",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));

        RecordingView view = new RecordingView();
        ResultsView results = new ResultsView(view);
        AtomicInteger calls = new AtomicInteger();
        AiComplexityController controller = new AiComplexityController(
                null, progress, results, () -> attempt, () -> true,
                (prompt, settings, canceled) -> {
                    calls.incrementAndGet();
                    return "{\"time\":\"O(n)\",\"space\":\"O(1)\",\"timeMatchesTarget\":true,"
                            + "\"spaceMatchesTarget\":true,\"summary\":\"Bounded HashSet.\"}";
                },
                ignored -> "class Solution {}",
                Runnable::run,
                Runnable::run);

        controller.onCheckFinished(attempt.id(), exercise.id());
        assertThat(calls.get()).isEqualTo(1);
        assertThat(results.aiComplexity()).isNotNull();
        assertThat(results.aiComplexity().status()).isEqualTo("ready");
        assertThat(results.aiComplexity().time()).isEqualTo("O(n)");
        assertThat(results.aiComplexity().space()).isEqualTo("O(1)");
        assertThat(results.aiComplexity().model()).isEqualTo("gpt-5");

        // Second check with same fingerprint hits cache with 0 executor calls.
        results.clear();
        controller.onCheckFinished(attempt.id(), exercise.id());
        assertThat(calls.get()).isEqualTo(1);
        assertThat(results.aiComplexity()).isNotNull();
        assertThat(results.aiComplexity().status()).isEqualTo("ready");
    }

    @Test
    void surfacesErrorsAndCancelsOnEditOrDispose() {
        ManagedPracticeProgress progress = new ManagedPracticeProgress();
        progress.getState().coachAutoAnalyzeComplexity = true;
        Exercise exercise = ExerciseCatalog.find("longest-unique-substring");
        ManagedPracticeWorkspace.Attempt attempt = new ManagedPracticeWorkspace.Attempt(
                "longest-unique-substring-1", exercise.id(), "1", temporary.resolve("Solution.java"));
        progress.record(attempt.id(), exercise.id(), "fp-1",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));

        RecordingView view = new RecordingView();
        ResultsView results = new ResultsView(view);
        List<Runnable> pending = new ArrayList<>();
        AtomicReference<ManagedPracticeWorkspace.Attempt> current = new AtomicReference<>(attempt);

        AiComplexityController controller = new AiComplexityController(
                null, progress, results, current::get, () -> true,
                (prompt, settings, canceled) -> {
                    throw new CopilotCoach.CoachException("CLI missing");
                },
                ignored -> "class Solution {}",
                pending::add,
                Runnable::run);

        controller.onSettingsUpdated(attempt, exercise);
        assertThat(results.aiComplexity().status()).isEqualTo("loading");
        controller.onAttemptShown(attempt);
        assertThat(results.aiComplexity().status()).isEqualTo("loading");

        // Editing cancels the in-flight request so its deferred callback does nothing.
        controller.onAttemptEdited(attempt);
        assertThat(results.aiComplexity()).isNull();
        pending.forEach(Runnable::run);
        assertThat(results.aiComplexity()).isNull();

        // Next run surfaces the error cleanly.
        pending.clear();
        controller.onCheckFinished(attempt.id(), exercise.id());
        pending.forEach(Runnable::run);
        assertThat(results.aiComplexity().status()).isEqualTo("error");
        assertThat(results.aiComplexity().error()).contains("CLI missing");

        // Source read failure surfaces error without invoking executor.
        AiComplexityController unreadable = new AiComplexityController(
                null, progress, results, current::get, () -> true,
                (p, s, c) -> "{}",
                ignored -> {
                    throw new IOException("disk error");
                },
                Runnable::run,
                Runnable::run);
        unreadable.onCheckFinished(attempt.id(), exercise.id());
        assertThat(results.aiComplexity().status()).isEqualTo("error");
        assertThat(results.aiComplexity().error()).contains("disk error");
        controller.dispose();
    }

    @Test
    void retriesAfterTransientErrorWhenFreshAndSuppressesStaleRetry() {
        ManagedPracticeProgress progress = new ManagedPracticeProgress();
        progress.getState().coachAutoAnalyzeComplexity = true;
        Exercise exercise = ExerciseCatalog.find("longest-unique-substring");
        ManagedPracticeWorkspace.Attempt attempt = new ManagedPracticeWorkspace.Attempt(
                "longest-unique-substring-1", exercise.id(), "1", temporary.resolve("Solution.java"));
        progress.record(attempt.id(), exercise.id(), "fp-passing",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));

        RecordingView view = new RecordingView();
        ResultsView results = new ResultsView(view);
        AtomicInteger calls = new AtomicInteger();
        AtomicReference<Boolean> unsaved = new AtomicReference<>(false);
        AtomicReference<Boolean> fresh = new AtomicReference<>(true);

        AiComplexityController controller = new AiComplexityController(
                null, progress, results, () -> attempt, () -> true,
                (prompt, settings, canceled) -> {
                    if (calls.incrementAndGet() == 1) {
                        throw new CopilotCoach.CoachException("transient timeout");
                    }
                    return "{\"time\":\"O(n)\",\"space\":\"O(1)\",\"timeMatchesTarget\":true,"
                            + "\"spaceMatchesTarget\":true,\"summary\":\"Single pass.\"}";
                },
                ignored -> "class Solution {}",
                ignored -> unsaved.get(),
                (ignoredAttempt, checkedFingerprint) -> fresh.get(),
                Runnable::run,
                Runnable::run);

        // Initial pass fails transiently and surfaces an error.
        controller.onCheckFinished(attempt.id(), exercise.id());
        assertThat(calls.get()).isEqualTo(1);
        assertThat(results.aiComplexity().status()).isEqualTo("error");

        // Editing after an error clears the error state even when no request is active.
        controller.onAttemptEdited(attempt);
        assertThat(results.aiComplexity()).isNull();

        // Retrying when unsaved changes exist suppresses execution and never caches under fp-passing.
        unsaved.set(true);
        controller.analyzeIfEligible(attempt, exercise);
        assertThat(calls.get()).isEqualTo(1);
        assertThat(results.aiComplexity()).isNull();
        assertThat(progress.entry(attempt.id(), exercise.id()).aiComplexityFingerprint).isEmpty();

        // Retrying when disk fingerprint diverged suppresses execution and never caches under fp-passing.
        unsaved.set(false);
        fresh.set(false);
        controller.analyzeIfEligible(attempt, exercise);
        assertThat(calls.get()).isEqualTo(1);
        assertThat(results.aiComplexity()).isNull();
        assertThat(progress.entry(attempt.id(), exercise.id()).aiComplexityFingerprint).isEmpty();

        // Retrying when fresh succeeds and persists under fp-passing.
        fresh.set(true);
        controller.analyzeIfEligible(attempt, exercise);
        assertThat(calls.get()).isEqualTo(2);
        assertThat(results.aiComplexity().status()).isEqualTo("ready");
        assertThat(progress.entry(attempt.id(), exercise.id()).aiComplexityFingerprint).isEqualTo("fp-passing");

        // Cached result is suppressed and cleared if disk fingerprint later diverges.
        fresh.set(false);
        controller.analyzeIfEligible(attempt, exercise);
        assertThat(calls.get()).isEqualTo(2);
        assertThat(results.aiComplexity()).isNull();
    }

    @Test
    void suppressesPersistenceWhenFingerprintChangesBeforeUiFinishCallback() {
        ManagedPracticeProgress progress = new ManagedPracticeProgress();
        progress.getState().coachAutoAnalyzeComplexity = true;
        Exercise exercise = ExerciseCatalog.find("longest-unique-substring");
        ManagedPracticeWorkspace.Attempt attempt = new ManagedPracticeWorkspace.Attempt(
                "longest-unique-substring-1", exercise.id(), "1", temporary.resolve("Solution.java"));
        progress.record(attempt.id(), exercise.id(), "fp-passing",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));

        RecordingView view = new RecordingView();
        ResultsView results = new ResultsView(view);
        List<Runnable> uiQueue = new ArrayList<>();
        AtomicReference<Boolean> fresh = new AtomicReference<>(true);

        AiComplexityController controller = new AiComplexityController(
                null, progress, results, () -> attempt, () -> true,
                (prompt, settings, canceled) -> "{\"time\":\"O(n)\",\"space\":\"O(1)\",\"timeMatchesTarget\":true,"
                        + "\"spaceMatchesTarget\":true,\"summary\":\"Single pass.\"}",
                ignored -> "class Solution {}",
                ignored -> false,
                (ignoredAttempt, checkedFingerprint) -> fresh.get(),
                Runnable::run,
                uiQueue::add);

        controller.analyzeIfEligible(attempt, exercise);
        assertThat(uiQueue).hasSize(1);
        assertThat(results.aiComplexity().status()).isEqualTo("loading");

        // File changes on disk after background analysis finished, before the UI finish callback runs.
        fresh.set(false);
        uiQueue.forEach(Runnable::run);

        assertThat(results.aiComplexity()).isNull();
        assertThat(progress.entry(attempt.id(), exercise.id()).aiComplexityFingerprint).isEmpty();
    }

    @Test
    void cachedLookupCancelsPriorActiveRequestAndEditInvalidatesQueuedCachedCallback() {
        ManagedPracticeProgress progress = new ManagedPracticeProgress();
        progress.getState().coachAutoAnalyzeComplexity = true;
        Exercise exercise = ExerciseCatalog.find("longest-unique-substring");
        ManagedPracticeWorkspace.Attempt attempt1 = new ManagedPracticeWorkspace.Attempt(
                "longest-unique-substring-1", exercise.id(), "1", temporary.resolve("Solution1.java"));
        ManagedPracticeWorkspace.Attempt attempt2 = new ManagedPracticeWorkspace.Attempt(
                "longest-unique-substring-2", exercise.id(), "2", temporary.resolve("Solution2.java"));
        progress.record(attempt1.id(), exercise.id(), "fp-1",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));
        progress.record(attempt2.id(), exercise.id(), "fp-2",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));
        progress.recordAiComplexity(attempt2.id(), exercise.id(), "fp-2",
                "O(n)", "O(1)", true, true, "Cached.", "gpt-5");

        RecordingView view = new RecordingView();
        ResultsView results = new ResultsView(view);
        List<Runnable> bgQueue = new ArrayList<>();
        List<Runnable> uiQueue = new ArrayList<>();
        AtomicReference<ManagedPracticeWorkspace.Attempt> current = new AtomicReference<>(attempt1);
        AtomicReference<Boolean> fresh = new AtomicReference<>(true);

        AiComplexityController controller = new AiComplexityController(
                null, progress, results, current::get, () -> true,
                (prompt, settings, canceled) -> "{\"time\":\"O(n)\",\"space\":\"O(n)\",\"timeMatchesTarget\":true,"
                        + "\"spaceMatchesTarget\":true,\"summary\":\"HashMap.\"}",
                ignored -> "class Solution {}",
                ignored -> false,
                (ignoredAttempt, checkedFingerprint) -> fresh.get(),
                bgQueue::add,
                uiQueue::add);

        // Start an uncached analysis on attempt1.
        controller.analyzeIfEligible(attempt1, exercise);
        assertThat(results.aiComplexity().status()).isEqualTo("loading");

        // Switch to attempt2 (cached) while attempt1 is still in flight; attempt1 must be cancelled cleanly.
        current.set(attempt2);
        results.clear();
        controller.analyzeIfEligible(attempt2, exercise);
        // Drain background and UI callbacks for both; attempt1 must not stay stuck as activeAttemptId.
        while (!bgQueue.isEmpty()) {
            bgQueue.remove(0).run();
        }
        while (!uiQueue.isEmpty()) {
            uiQueue.remove(0).run();
        }
        assertThat(results.aiComplexity().status()).isEqualTo("ready");

        // Revisiting attempt1 must NOT display a stuck loading indicator.
        current.set(attempt1);
        results.clear();
        controller.onAttemptShown(attempt1);
        assertThat(results.aiComplexity()).isNull();

        // Editing attempt2 after its cached background freshness check ran but before the UI callback runs
        // must invalidate the queued cached callback so stale cached data is never redisplayed.
        current.set(attempt2);
        results.clear();
        controller.analyzeIfEligible(attempt2, exercise);
        assertThat(bgQueue).hasSize(1);
        bgQueue.remove(0).run();
        assertThat(uiQueue).hasSize(1);
        controller.onAttemptEdited(attempt2);
        uiQueue.remove(0).run();
        assertThat(results.aiComplexity()).isNull();
    }

    @Test
    void editingAnotherAttemptDoesNotStrandActiveRequestAndFreshnessIoErrorSurfaces() {
        ManagedPracticeProgress progress = new ManagedPracticeProgress();
        progress.getState().coachAutoAnalyzeComplexity = true;
        Exercise exercise = ExerciseCatalog.find("longest-unique-substring");
        ManagedPracticeWorkspace.Attempt attemptA = new ManagedPracticeWorkspace.Attempt(
                "longest-unique-substring-a", exercise.id(), "a", temporary.resolve("SolutionA.java"));
        ManagedPracticeWorkspace.Attempt attemptB = new ManagedPracticeWorkspace.Attempt(
                "longest-unique-substring-b", exercise.id(), "b", temporary.resolve("SolutionB.java"));
        progress.record(attemptA.id(), exercise.id(), "fp-a",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));
        progress.record(attemptB.id(), exercise.id(), "fp-b",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));

        RecordingView view = new RecordingView();
        ResultsView results = new ResultsView(view);
        List<Runnable> bgQueue = new ArrayList<>();
        List<Runnable> uiQueue = new ArrayList<>();
        AtomicReference<ManagedPracticeWorkspace.Attempt> current = new AtomicReference<>(attemptA);

        AiComplexityController controller = new AiComplexityController(
                null, progress, results, current::get, () -> true,
                (prompt, settings, canceled) -> "{\"time\":\"O(n)\",\"space\":\"O(1)\",\"timeMatchesTarget\":true,"
                        + "\"spaceMatchesTarget\":true,\"summary\":\"Linear.\"}",
                ignored -> "class Solution {}",
                ignored -> false,
                (ignoredAttempt, checkedFingerprint) -> true,
                bgQueue::add,
                uiQueue::add);

        // Start uncached analysis on attemptA, then switch to attemptB and edit attemptB.
        controller.analyzeIfEligible(attemptA, exercise);
        assertThat(results.aiComplexity().status()).isEqualTo("loading");
        current.set(attemptB);
        results.clear();
        controller.onAttemptEdited(attemptB);

        // AttemptA finishes cleanly, persists its result, and clears active loading state.
        bgQueue.remove(0).run();
        uiQueue.remove(0).run();
        assertThat(progress.entry(attemptA.id(), exercise.id()).aiComplexityFingerprint).isEqualTo("fp-a");
        current.set(attemptA);
        results.clear();
        controller.onAttemptShown(attemptA);
        assertThat(results.aiComplexity()).isNull();

        // Freshness IOException on background check surfaces a recoverable error without caching.
        ManagedPracticeProgress ioProgress = new ManagedPracticeProgress();
        ioProgress.getState().coachAutoAnalyzeComplexity = true;
        ioProgress.record(attemptA.id(), exercise.id(), "fp-io",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));
        ResultsView ioResults = new ResultsView(new RecordingView());
        AiComplexityController ioController = new AiComplexityController(
                null, ioProgress, ioResults, () -> attemptA, () -> true,
                (p, s, c) -> "{}",
                ignored -> "class Solution {}",
                ignored -> false,
                (ignoredAttempt, checkedFingerprint) -> {
                    throw new IOException("filesystem unavailable");
                },
                Runnable::run,
                Runnable::run);
        ioController.analyzeIfEligible(attemptA, exercise);
        assertThat(ioResults.aiComplexity()).isNotNull();
        assertThat(ioResults.aiComplexity().status()).isEqualTo("error");
        assertThat(ioResults.aiComplexity().error()).contains("filesystem unavailable");
        assertThat(ioProgress.entry(attemptA.id(), exercise.id()).aiComplexityFingerprint).isEmpty();

        // Freshness IOException during UI finish recheck also surfaces an error without caching.
        AtomicInteger freshnessCalls = new AtomicInteger();
        ResultsView finishIoResults = new ResultsView(new RecordingView());
        AiComplexityController finishIoController = new AiComplexityController(
                null, ioProgress, finishIoResults, () -> attemptA, () -> true,
                (p, s, c) -> "{\"time\":\"O(n)\",\"space\":\"O(1)\",\"timeMatchesTarget\":true,"
                        + "\"spaceMatchesTarget\":true,\"summary\":\"Linear.\"}",
                ignored -> "class Solution {}",
                ignored -> false,
                (ignoredAttempt, checkedFingerprint) -> {
                    if (freshnessCalls.incrementAndGet() >= 3) {
                        throw new IOException("finish check failed");
                    }
                    return true;
                },
                Runnable::run,
                Runnable::run);
        finishIoController.analyzeIfEligible(attemptA, exercise);
        assertThat(finishIoResults.aiComplexity()).isNotNull();
        assertThat(finishIoResults.aiComplexity().status()).isEqualTo("error");
        assertThat(finishIoResults.aiComplexity().error()).contains("finish check failed");
        assertThat(ioProgress.entry(attemptA.id(), exercise.id()).aiComplexityFingerprint).isEmpty();
    }

    @Test
    void queuedCachedCallbackDropsStaleCardAfterNonPassingCheck() {
        ManagedPracticeProgress progress = new ManagedPracticeProgress();
        progress.getState().coachAutoAnalyzeComplexity = true;
        Exercise exercise = ExerciseCatalog.find("longest-unique-substring");
        ManagedPracticeWorkspace.Attempt attempt = new ManagedPracticeWorkspace.Attempt(
                "longest-unique-substring-1", exercise.id(), "1", temporary.resolve("Solution.java"));
        progress.record(attempt.id(), exercise.id(), "fp-same",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));
        progress.recordAiComplexity(attempt.id(), exercise.id(), "fp-same",
                "O(n)", "O(1)", true, true, "Cached passing analysis.", "gpt-5");

        RecordingView view = new RecordingView();
        ResultsView results = new ResultsView(view);
        List<Runnable> bgQueue = new ArrayList<>();
        List<Runnable> uiQueue = new ArrayList<>();

        AiComplexityController controller = new AiComplexityController(
                null, progress, results, () -> attempt, () -> true,
                (p, s, c) -> "{}",
                ignored -> "class Solution {}",
                ignored -> false,
                (ignoredAttempt, checkedFingerprint) -> true,
                bgQueue::add,
                uiQueue::add);

        // 1. Queued cached callback runs after a non-passing check records CANCELLED (even before onCheckFinished).
        controller.analyzeIfEligible(attempt, exercise);
        bgQueue.remove(0).run();
        assertThat(uiQueue).hasSize(1);
        progress.record(attempt.id(), exercise.id(), "fp-same",
                new CheckResult(CheckResult.Status.CANCELLED, 0, 0, "cancelled"));
        results.clear();
        uiQueue.remove(0).run();
        assertThat(results.aiComplexity()).isNull();

        // 2. Subsequent ineligible onCheckFinished also invalidates any queued cached callback.
        progress.record(attempt.id(), exercise.id(), "fp-same",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));
        controller.analyzeIfEligible(attempt, exercise);
        bgQueue.remove(0).run();
        assertThat(uiQueue).hasSize(1);
        progress.record(attempt.id(), exercise.id(), "fp-same",
                new CheckResult(CheckResult.Status.TIMED_OUT, 0, 1, "timed out"));
        results.clear();
        controller.onCheckFinished(attempt.id(), exercise.id());
        // Even if status later returned to PASSED before the old UI runnable executes, its generation is stale.
        progress.record(attempt.id(), exercise.id(), "fp-same",
                new CheckResult(CheckResult.Status.PASSED, 5, 0, "passed"));
        uiQueue.remove(0).run();
        assertThat(results.aiComplexity()).isNull();
    }

    private static final class RecordingView implements PageView {
        private final JPanel panel = new JPanel();
        PracticePage last;

        @Override
        public JComponent component() {
            return panel;
        }

        @Override
        public void show(PracticePage page) {
            last = page;
        }
    }
}
