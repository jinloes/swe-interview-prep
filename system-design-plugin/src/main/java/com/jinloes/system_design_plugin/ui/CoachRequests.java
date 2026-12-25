package com.jinloes.system_design_plugin.ui;

import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.diagnostic.Logger;
import com.intellij.openapi.fileEditor.FileDocumentManager;
import com.intellij.openapi.progress.ProgressIndicator;
import com.intellij.openapi.progress.ProgressManager;
import com.intellij.openapi.progress.Task;
import com.intellij.openapi.project.Project;
import com.jinloes.system_design_plugin.interview.CoachPrompt;
import com.jinloes.system_design_plugin.interview.CopilotInterviewer;
import com.jinloes.system_design_plugin.interview.CritiqueCheck;
import com.jinloes.system_design_plugin.state.DesignProgress;
import com.jinloes.system_design_plugin.web.DesignSession;
import com.jinloes.system_design_plugin.web.PageEvent;
import org.jetbrains.annotations.NotNull;

import java.io.IOException;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BooleanSupplier;

/** Runs Coach, clarification and side-question requests for one project, one at a time. */
final class CoachRequests {
    private static final Logger LOG = Logger.getInstance(CoachRequests.class);

    private final Project project;
    private final DesignSession session;
    private final Runnable onFinished;
    private volatile boolean running;
    private volatile AtomicBoolean canceled = new AtomicBoolean();
    private volatile ProgressIndicator indicator;

    CoachRequests(Project project, DesignSession session, Runnable onFinished) {
        this.project = project;
        this.session = session;
        this.onFinished = onFinished;
    }

    /** Whether a Coach or clarification request is running; side questions report their own state. */
    boolean coaching() {
        return running && !session.questions().running();
    }

    void ask(PageEvent event, CoachPrompt.Mode mode, DesignProgress progress, boolean reviewRunning) {
        String problemId = event.id();
        boolean busy = reviewRunning || running || CopilotInterviewer.isRunning();
        if (mode == CoachPrompt.Mode.QUESTION && !session.questions().running()) {
            session.questions().ask(problemId, progress.selectedAttempt(problemId), event.text());
        }
        if (busy) {
            String message = "Another AI request is already running. Wait for it or cancel it.";
            if (mode != CoachPrompt.Mode.QUESTION) {
                session.setCoachError(message);
            } else if (!session.questions().running()) {
                session.questions().finish(message);
            }
            return;
        }
        session.clearCoachError();
        FileDocumentManager.getInstance().saveAllDocuments();
        String attemptId = progress.selectedAttempt(problemId);
        if (event.type() == PageEvent.Type.ASK_FRESH_COACH) {
            session.newCoach(problemId);
        }
        List<DiagramEditor> editors = openEditors(attemptId);
        CompletableFuture<?>[] flushes = editors.stream().map(DiagramEditor::requestFlush)
                .toArray(CompletableFuture[]::new);
        AtomicBoolean cancel = new AtomicBoolean();
        canceled = cancel;
        running = true;
        if (mode == CoachPrompt.Mode.QUESTION) {
            session.questions().start();
        }
        String question = event.text();
        CopilotInterviewer.Settings run = progress.settings();
        String targetLevel = progress.targetLevel();
        String taskTitle = switch (mode) {
            case CLARIFY -> "Clarifying requirements with interviewer";
            case QUESTION -> "Answering your question";
            case COACH -> "Asking System Design Coach";
        };
        ProgressManager.getInstance().run(new Task.Backgroundable(project, taskTitle, true) {
            private String failure = "";

            @Override
            public void run(@NotNull ProgressIndicator progressIndicator) {
                indicator = Objects.requireNonNull(progressIndicator, "progressIndicator");
                if (flushes.length > 0) {
                    try {
                        CompletableFuture.allOf(flushes).get(DiagramEditor.FLUSH_MILLIS + 500, TimeUnit.MILLISECONDS);
                        ApplicationManager.getApplication().invokeAndWait(
                                () -> editors.forEach(DiagramEditor::writePending));
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                        return;
                    } catch (Exception ignored) {
                        // Coach can proceed with last saved diagram even if flush timed out.
                    }
                }
                try {
                    DesignSession.PreparedCoach prepared =
                            session.prepareCoach(problemId, targetLevel, mode, question, attemptId);
                    BooleanSupplier stopped = () -> cancel.get() || progressIndicator.isCanceled();
                    CritiqueCheck.Runner runner = prompt -> new CopilotInterviewer().runRaw(prompt, run, stopped);
                    String reply = mode == CoachPrompt.Mode.COACH
                            ? CritiqueCheck.answer(question, prepared.prompt(), runner,
                                    () -> progressIndicator.setText("Double-checking the critique"), stopped)
                            : runner.run(prepared.prompt()).strip();
                    if (mode == CoachPrompt.Mode.QUESTION) {
                        session.questions().answer(problemId, attemptId, question, reply);
                    } else {
                        session.recordCoachExchange(problemId, mode, question, reply, attemptId);
                    }
                } catch (CopilotInterviewer.InterviewException | IOException | RuntimeException exception) {
                    if (!(exception instanceof CopilotInterviewer.InterviewException)) {
                        LOG.warn("Coach request failed", exception);
                    }
                    failure = cancel.get() || progressIndicator.isCanceled()
                            ? "" : String.valueOf(exception.getMessage());
                }
            }

            @Override
            public void onFinished() {
                running = false;
                indicator = null;
                if (mode == CoachPrompt.Mode.QUESTION) {
                    session.questions().finish(failure);
                } else if (!failure.isEmpty()) {
                    session.setCoachError(failure);
                }
                onFinished.run();
            }
        });
    }

    void cancel() {
        canceled.set(true);
        ProgressIndicator current = indicator;
        if (current != null) {
            current.cancel();
        }
    }

    private List<DiagramEditor> openEditors(String attemptId) {
        if (attemptId == null || attemptId.isEmpty()) {
            return List.of();
        }
        try {
            return DiagramEditor.showing(session.readAttempt(attemptId).diagram().toAbsolutePath().normalize());
        } catch (IOException | IllegalArgumentException missing) {
            return List.of();
        }
    }
}
