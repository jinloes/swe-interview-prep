package com.jinloes.coding_plugin.run;

import com.intellij.execution.ExecutionException;
import com.intellij.execution.ExecutionListener;
import com.intellij.execution.ExecutionManager;
import com.intellij.execution.RunManager;
import com.intellij.execution.RunnerAndConfigurationSettings;
import com.intellij.execution.executors.DefaultRunExecutor;
import com.intellij.execution.process.ProcessHandler;
import com.intellij.execution.runners.ExecutionEnvironment;
import com.intellij.execution.runners.ExecutionUtil;
import com.intellij.openapi.Disposable;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.application.WriteIntentReadAction;
import com.intellij.openapi.components.Service;
import com.intellij.openapi.fileEditor.FileDocumentManager;
import com.intellij.openapi.project.Project;
import com.jinloes.coding_plugin.state.ManagedPracticeProgress;
import com.jinloes.coding_plugin.workspace.ManagedPracticeWorkspace;
import com.jinloes.coding_plugin.workspace.PracticeModuleWorkspace;
import org.jetbrains.annotations.TestOnly;

import java.io.IOException;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

import static com.jinloes.coding_plugin.run.RunDecisions.fullCheckMessage;
import static com.jinloes.coding_plugin.run.RunDecisions.normalizedInput;

@Service(Service.Level.PROJECT)
public final class PracticeRunner implements Disposable {
    private final Project project;
    private final ManagedPracticeWorkspace attempts = ManagedPracticeWorkspace.get();
    private final AtomicReference<RunSession> session = new AtomicReference<>(RunSession.IDLE);
    private final AtomicReference<RunnerAndConfigurationSettings> pendingCheckSettings = new AtomicReference<>();
    private final ExampleExecution examples;
    private final AtomicReference<Launch> pending = new AtomicReference<>();
    private record Launch(String attemptId, java.util.UUID id) {}
    private final Consumer<Runnable> continuationDispatcher;
    private final RunEvent.Listeners listeners = new RunEvent.Listeners();

    public PracticeRunner(Project project) {
        this(project, null);
    }

    @TestOnly
    PracticeRunner(Project project, Consumer<Runnable> continuationDispatcher) {
        this.project = project;
        this.continuationDispatcher = continuationDispatcher;
        this.examples = new ExampleExecution(project, attempts, session, this::publish, this::untrackAndRemove);
        project.getMessageBus().connect(this).subscribe(ExecutionManager.EXECUTION_TOPIC, new ExecutionListener() {
            @Override
            public void processStarted(String executorId, ExecutionEnvironment environment,
                                       ProcessHandler handler) {
                RunSession.ExampleSession running = examples.matching(environment);
                if (running != null) {
                    examples.processStarted(running, handler);
                }
            }

            @Override
            public void processNotStarted(String executorId, ExecutionEnvironment environment) {
                examples.processNotStarted(examples.matching(environment));
                handleCheckProcessNotStarted(environment);
            }

            @Override
            public void processTerminated(String executorId, ExecutionEnvironment environment,
                                          ProcessHandler handler, int exitCode) {
                examples.processTerminated(examples.matching(environment), exitCode);
            }
        });
    }

    @TestOnly
    ExampleExecution examples() {
        return examples;
    }

    void handleCheckProcessNotStarted(ExecutionEnvironment environment) {
        RunnerAndConfigurationSettings pending = claimPendingCheck(environment.getRunnerAndConfigurationSettings());
        if (pending != null) {
            removeTemporaryConfiguration(pending);
            if (!isRunning()) {
                publish(new RunEvent.FailedToStart(
                        "Check launch did not complete. See the IDE notification and Run console."));
            }
        }
    }

    private RunnerAndConfigurationSettings claimPendingCheck(RunnerAndConfigurationSettings candidate) {
        return candidate != null && pendingCheckSettings.compareAndSet(candidate, null) ? candidate : null;
    }

    public void addEventListener(Consumer<RunEvent> listener) {
        listeners.addEvent(listener);
    }

    public void removeEventListener(Consumer<RunEvent> listener) {
        listeners.remove(listener);
    }

    @TestOnly
    public int listenerCount() {
        return listeners.size();
    }

    public boolean isRunning() {
        return pending.get() != null || !(session.get() instanceof RunSession.Idle);
    }

    public void runExamples(String attemptId) throws ExecutionException {
        launchExamples(attemptId, "", false);
    }

    public void runExamples(String attemptId, String input) throws ExecutionException {
        launchExamples(attemptId, input, false);
    }

    public void debugExamples(String attemptId) throws ExecutionException {
        launchExamples(attemptId, "", true);
    }

    public void debugExamples(String attemptId, String input) throws ExecutionException {
        launchExamples(attemptId, input, true);
    }

    public record MockTiming(int limitSeconds, int elapsedSeconds) {}

    public void check(String attemptId) throws ExecutionException {
        check(attemptId, null);
    }

    public void check(String attemptId, MockTiming timing) throws ExecutionException {
        ensureIdle();
        runAfterSavingDocuments(() -> {
            RunnerAndConfigurationSettings settings = CheckRunConfigurations.install(project, attemptId);
            ((PracticeRunConfiguration) settings.getConfiguration()).mockTiming = timing;
            removeTemporaryConfiguration(pendingCheckSettings.getAndSet(settings));
            ExecutionUtil.runConfiguration(settings, DefaultRunExecutor.getRunExecutorInstance());
        });
    }

    ProcessHandler startCheck(String attemptId, RunnerAndConfigurationSettings launchedSettings)
            throws ExecutionException {
        RunnerAndConfigurationSettings owned = claimPendingCheck(launchedSettings);
        RunnerAndConfigurationSettings temp = owned != null ? owned
                : launchedSettings != null && launchedSettings.isTemporary() ? launchedSettings : null;
        RunSession.RunControl control = new RunSession.RunControl();
        if (!session.compareAndSet(RunSession.IDLE, new RunSession.CheckSession(attemptId, temp, control))) {
            removeTemporaryConfiguration(temp);
            throw new ExecutionException("A practice run is already active. Stop it before starting another.");
        }
        try {
            return new FullCheck(project, attempts, text -> publish(new RunEvent.Started(attemptId, text)),
                    this::stop, this::finishCheck).start(attemptId, control);
        } catch (IOException | ExecutionException | IllegalArgumentException exception) {
            session.set(RunSession.IDLE);
            removeTemporaryConfiguration(temp);
            String message = "Cannot start managed check: " + exception.getMessage();
            publish(new RunEvent.FailedToStart(message));
            throw new ExecutionException(message, exception);
        }
    }

    private void launchExamples(String attemptId, String input, boolean debug) throws ExecutionException {
        launchExamples(attemptId, input, debug, null);
    }

    public void launchExamples(String attemptId, String input, boolean debug, java.util.UUID id)
            throws ExecutionException {
        String argument = normalizedInput(input);
        var launch = new Launch(attemptId, id);
        if (!(session.get() instanceof RunSession.Idle) || !pending.compareAndSet(null, launch)) {
            throw new ExecutionException("A practice run is already active. Stop it before starting another.");
        }
        try {
            runAfterSavingDocuments(() -> {
                if (!pending.compareAndSet(launch, null)) return;
                try {
                    examples.launchAfterSave(attemptId, argument, debug, id);
                } catch (ExecutionException failure) {
                    if (id == null) throw failure;
                    publish(new RunEvent.FailedToStart("Cannot start practice execution: " + failure.getMessage(),
                            attemptId, id));
                }
            });
        } catch (ExecutionException | RuntimeException failure) {
            pending.compareAndSet(launch, null);
            throw failure;
        }
    }

    public void cancelPending(java.util.UUID id) {
        Launch request = pending.get();
        if (request != null && id.equals(request.id())) pending.compareAndSet(request, null);
    }

    public void stop() {
        Launch request = pending.getAndSet(null);
        if (request != null) {
            publish(new RunEvent.ExampleFinished(request.attemptId(), "Example launch cancelled.", request.id(),
                    RunEvent.Outcome.CANCELLED, ""));
            return;
        }
        if (!(session.get() instanceof RunSession.Active running)) {
            return;
        }
        RunSession.RunControl control = running.control();
        control.requestCancel();
        ProcessHandler handler = control.active();
        if (handler != null && !handler.isProcessTerminated()) {
            ExampleExecution.stopOwnedProcess(control, handler);
        }
    }

    void finishCheck(ManagedPracticeWorkspace.Attempt attempt, String fingerprint, CheckResult result) {
        ApplicationManager.getApplication().invokeLaterOnWriteThread(() ->
                WriteIntentReadAction.run(() -> {
                    RunnerAndConfigurationSettings settings =
                            session.getAndSet(RunSession.IDLE) instanceof RunSession.CheckSession check
                                    ? check.settings() : null;
                    untrackAndRemove(settings);
                    if (!project.isDisposed()) {
                        var progress = ManagedPracticeProgress.get();
                        MockTiming timing = null;
                        if (settings != null) {
                            var config = (PracticeRunConfiguration) settings.getConfiguration();
                            timing = config.mockTiming;
                            config.mockTiming = null;
                        }
                        if (timing != null && result.status() != CheckResult.Status.CANCELLED
                                && result.status() != CheckResult.Status.RUNNER_ERROR) {
                            var entry = progress.entry(attempt.id(), attempt.exerciseId());
                            entry.mockLimitSeconds = timing.limitSeconds();
                            entry.mockElapsedSeconds = timing.elapsedSeconds();
                        }
                        progress.record(attempt.id(), attempt.exerciseId(), fingerprint, result);
                        publish(new RunEvent.CheckFinished(
                                attempt.id(), attempt.exerciseId(), fullCheckMessage(attempt, result)));
                    }
                }));
    }

    private void removeTemporaryConfiguration(RunnerAndConfigurationSettings settings) {
        if (settings == null) {
            return;
        }
        ApplicationManager.getApplication().invokeLaterOnWriteThread(() ->
                WriteIntentReadAction.run(() -> untrackAndRemove(settings)));
    }

    private void untrackAndRemove(RunnerAndConfigurationSettings settings) {
        if (settings != null && !project.isDisposed()) {
            requireModelAccess();
            RunManager.getInstance(project).removeConfiguration(settings);
            PracticeModuleWorkspace.get(project).untrack(settings);
        }
    }

    @TestOnly
    void setPendingCheckForTest(RunnerAndConfigurationSettings settings) {
        pendingCheckSettings.set(settings);
    }

    @TestOnly
    RunSession replaceSessionForTest(RunSession next) {
        return session.getAndSet(next);
    }

    private void ensureIdle() throws ExecutionException {
        if (isRunning()) {
            throw new ExecutionException("A practice run is already active. Stop it before starting another.");
        }
    }

    private void runAfterSavingDocuments(ExecutionAction action) throws ExecutionException {
        Consumer<Runnable> dispatcher = continuationDispatcher;
        if (dispatcher != null) {
            ApplicationManager.getApplication().invokeLaterOnWriteThread(() ->
                    WriteIntentReadAction.run(() -> {
                        FileDocumentManager.getInstance().saveAllDocuments();
                        dispatcher.accept(() -> continueWithWriteIntent(action));
                    }));
            return;
        }
        if (ApplicationManager.getApplication().isDispatchThread()
                && ApplicationManager.getApplication().isWriteIntentLockAcquired()) {
            saveAndContinueWithWriteIntent(action);
            return;
        }
        ApplicationManager.getApplication().invokeLaterOnWriteThread(() -> {
            try {
                saveAndContinueWithWriteIntent(action);
            } catch (ExecutionException exception) {
                publish(new RunEvent.FailedToStart("Cannot start practice execution: " + exception.getMessage()));
            }
        });
    }

    private static void saveAndContinueWithWriteIntent(ExecutionAction action) throws ExecutionException {
        WriteIntentReadAction.runThrowable(() -> {
            FileDocumentManager.getInstance().saveAllDocuments();
            action.run();
        });
    }

    private void continueWithWriteIntent(ExecutionAction action) {
        try {
            WriteIntentReadAction.runThrowable(action::run);
        } catch (ExecutionException exception) {
            publish(new RunEvent.FailedToStart("Cannot start practice execution: " + exception.getMessage()));
        }
    }

    static void requireModelAccess() {
        ApplicationManager.getApplication().assertReadAccessAllowed();
        ApplicationManager.getApplication().assertWriteIntentLockAcquired();
    }

    @FunctionalInterface
    private interface ExecutionAction {
        void run() throws ExecutionException;
    }

    private void publish(RunEvent event) {
        listeners.publish(project, event);
    }

    @Override
    public void dispose() {
        RunSession current = session.get();
        stop();
        if (current instanceof RunSession.Active running) {
            running.control().cancelWatchdog();
        }
    }
}
