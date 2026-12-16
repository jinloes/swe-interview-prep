package com.jinloes.behavioral_plugin.ui;

import com.intellij.openapi.Disposable;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.fileEditor.FileDocumentManager;
import com.intellij.openapi.fileEditor.FileEditorManager;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.Disposer;
import com.intellij.openapi.vfs.LocalFileSystem;
import com.intellij.openapi.vfs.VirtualFile;
import com.jinloes.behavioral_plugin.catalog.QuestionCatalog;
import com.jinloes.behavioral_plugin.catalog.QuestionCatalog.Question;
import com.jinloes.behavioral_plugin.interview.CopilotInterviewer;
import com.jinloes.behavioral_plugin.interview.InterviewFeedback;
import com.jinloes.behavioral_plugin.interview.InterviewPrompt;
import com.jinloes.behavioral_plugin.state.BehavioralProgress;
import com.jinloes.behavioral_plugin.web.PageEvent;
import com.jinloes.behavioral_plugin.web.PageState;
import com.jinloes.behavioral_plugin.workspace.StoryWorkspace;
import com.jinloes.behavioral_plugin.workspace.StoryBank;

import javax.swing.JComponent;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

final class BehavioralController implements Disposable {
    private static final DateTimeFormatter ATTEMPT_DATE =
            DateTimeFormatter.ofPattern("MMM d, HH:mm").withZone(ZoneId.systemDefault());

    private final Project project;
    private final BehavioralProgress progress;
    private final StoryWorkspace workspace;
    private final CopilotInterviewer interviewer;
    private final BrowserPage page;
    private final AtomicBoolean running = new AtomicBoolean(false);
    private final AtomicBoolean cancelRequested = new AtomicBoolean(false);
    private volatile boolean disposed;
    private volatile String activeReviewAttemptId;
    private String lastError = "";
    private int generation;
    private String probe = "";
    private String finishedMock = "";

    BehavioralController(Project project) {
        this.project = project;
        this.progress = BehavioralProgress.of(project);
        String basePath = project.getBasePath();
        this.workspace = new StoryWorkspace(Path.of(basePath == null ? System.getProperty("user.home") : basePath));
        this.interviewer = new CopilotInterviewer();
        this.page = new BrowserPage(this::handleRawEvent);
        Disposer.register(this, page);
        refresh();
    }

    JComponent component() {
        return page.component();
    }

    private void handleRawEvent(String rawJson) {
        PageEvent.parse(rawJson).ifPresent(this::handleEvent);
    }

    private void handleEvent(PageEvent event) {
        lastError = "";
        probe = "";
        finishedMock = "";
        switch (event) {
            case PageEvent.SelectProfile e -> {
                if (InterviewPrompt.PROFILES.contains(e.profile())) progress.getState().profile = e.profile();
                else lastError = "Unknown interviewer profile.";
                refresh();
            }
            case PageEvent.Reuse e -> {
                String target = progress.selectedQuestion();
                try {
                    FileDocumentManager.getInstance().saveAllDocuments();
                    if (!QuestionCatalog.exists(e.source()) || !QuestionCatalog.exists(target)
                            || workspace.attempts(e.source()).stream().noneMatch(a -> a.id().equals(e.id()))) {
                        throw new IOException("Select an existing story.");
                    }
                    var copy = workspace.createAttempt(target, workspace.readStory(e.source(), e.id()));
                    var families = progress.getState().storyFamilies;
                    families.put(copy.id(), families.getOrDefault(e.id(), e.id()));
                    progress.selectAttempt(target, copy.id());
                    openFile(copy.storyFile());
                } catch (IOException ex) {
                    lastError = "Could not reuse story: " + ex.getMessage();
                }
                refresh();
            }
            case PageEvent.Mock e -> runReview(e.id(), "", null, e);
            case PageEvent.SelectQuestion e -> {
                if (QuestionCatalog.exists(e.id())) {
                    progress.selectQuestion(e.id());
                }
                refresh();
            }
            case PageEvent.NewAttempt e -> createAndOpenAttempt(e.questionId());
            case PageEvent.SelectAttempt e -> {
                String qId = progress.selectedQuestion();
                if (!qId.isEmpty()) {
                    progress.selectAttempt(qId, e.attemptId());
                }
                refresh();
            }
            case PageEvent.OpenAttempt e -> openAttemptInEditor(progress.selectedQuestion(), e.attemptId());
            case PageEvent.DeleteAttempt e -> deleteAttempt(progress.selectedQuestion(), e.attemptId());
            case PageEvent.RenameAttempt e -> {
                progress.renameAttempt(e.attemptId(), e.label());
                refresh();
            }
            case PageEvent.RevealHint e -> {
                progress.revealNextHint(e.attemptId());
                refresh();
            }
            case PageEvent.SelectLevel e -> {
                progress.setTargetLevel(e.level());
                refresh();
            }
            case PageEvent.RequestFeedback e -> runReview(progress.selectedQuestion(), e.attemptId(), null, null);
            case PageEvent.SubmitFollowUp e -> runReview(progress.selectedQuestion(), e.attemptId(), e.answers(), null);
            case PageEvent.CancelFeedback ignored -> cancelRequested.set(true);
            case PageEvent.OpenSettings ignored -> {
                new InterviewerSettingsDialog(project, progress).show();
                refresh();
            }
        }
    }

    private void createAndOpenAttempt(String questionId) {
        if (!QuestionCatalog.exists(questionId)) {
            return;
        }
        try {
            StoryWorkspace.Attempt created = workspace.createAttempt(questionId);
            progress.selectQuestion(questionId);
            progress.selectAttempt(questionId, created.id());
            openFile(created.storyFile());
        } catch (IOException exception) {
            lastError = "Could not create story draft: " + exception.getMessage();
        }
        refresh();
    }

    private void openAttemptInEditor(String questionId, String attemptId) {
        if (questionId.isEmpty()) {
            return;
        }
        openFile(workspace.attemptDir(questionId, attemptId).resolve(StoryWorkspace.STORY_FILE));
    }

    private void deleteAttempt(String questionId, String attemptId) {
        if (questionId.isEmpty()) {
            return;
        }
        if (running.get() && attemptId.equals(activeReviewAttemptId)) {
            lastError = "Cancel or wait for the active review before deleting this story.";
            refresh();
            return;
        }
        try {
            workspace.deleteAttempt(questionId, attemptId);
            progress.clearAttempt(attemptId);
            progress.getState().storyFamilies.remove(attemptId);
            if (attemptId.equals(progress.selectedAttempt(questionId))) {
                progress.selectAttempt(questionId, "");
            }
        } catch (IOException exception) {
            lastError = "Could not delete story: " + exception.getMessage();
        }
        refresh();
    }

    private void runReview(String questionId, String attemptId, String followUpAnswers, PageEvent.Mock mock) {
        if (!QuestionCatalog.exists(questionId) || running.get() || disposed || project.isDisposed()) {
            return;
        }
        FileDocumentManager.getInstance().saveAllDocuments();
        Question question = QuestionCatalog.find(questionId);
        String targetLevel = progress.targetLevel();
        String profile = progress.getState().profile;
        CopilotInterviewer.Settings settings = new CopilotInterviewer.Settings(
                progress.cliPath(), progress.model(), progress.timeoutSeconds());
        running.set(true);
        activeReviewAttemptId = attemptId;
        cancelRequested.set(false);
        refresh();

        ApplicationManager.getApplication().executeOnPooledThread(() -> {
            try {
                String story = mock == null ? workspace.readStory(questionId, attemptId) : mock.transcript();
                String fingerprint = StoryWorkspace.digest(story.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                boolean probing = mock != null && !mock.finish();
                String round = mock != null ? "mock" : followUpAnswers == null ? "initial" : "follow-up";
                String conversation = followUpAnswers == null ? "" : InterviewPrompt.conversation(
                        StoryBank.history(workspace, questionId, attemptId, targetLevel, profile), fingerprint, followUpAnswers);
                String prompt = InterviewPrompt.prompt(question, targetLevel, profile, story, List.of(), conversation, probing);
                String raw = interviewer.review(prompt, settings, () -> cancelRequested.get() || disposed || project.isDisposed());
                if (probing) {
                    if (!raw.strip().matches("[^?\\r\\n{}]{1,500}\\?")) throw new IOException("Expected one question. Retry this turn.");
                    ApplicationManager.getApplication().invokeLater(() -> {
                        running.set(false);
                        activeReviewAttemptId = null;
                        if (!cancelRequested.get()) probe = raw.strip();
                        refresh();
                    }, project.getDisposed());
                    return;
                }
                InterviewFeedback parsed = InterviewFeedback.parse(raw);
                InterviewFeedback.Stored stored = new InterviewFeedback.Stored(
                        parsed, fingerprint, settings.model().isBlank() ? "default" : settings.model(),
                        Instant.now().toString(), targetLevel, round, followUpAnswers == null ? "" : followUpAnswers, profile);
                String savedId = "";
                if (!disposed && !project.isDisposed() && !cancelRequested.get()) {
                    savedId = mock == null ? attemptId : workspace.createAttempt(questionId, story).id();
                    if (!Files.isDirectory(workspace.attemptDir(questionId, savedId))) throw new IOException("Story no longer exists.");
                    workspace.saveFeedback(questionId, savedId, stored);
                }
                String resultId = savedId;
                ApplicationManager.getApplication().invokeLater(() -> {
                    activeReviewAttemptId = null;
                    running.set(false);
                    if (disposed || project.isDisposed()) {
                        return;
                    }
                    if (mock != null && !resultId.isEmpty()) {
                        progress.selectAttempt(questionId, resultId);
                        progress.renameAttempt(resultId, "Mock interview");
                        if (!mock.family().isBlank()) progress.getState().storyFamilies.put(resultId, mock.family());
                        finishedMock = resultId;
                    }
                    refresh();
                }, project.getDisposed());
            } catch (Exception exception) {
                ApplicationManager.getApplication().invokeLater(() -> {
                    activeReviewAttemptId = null;
                    running.set(false);
                    if (disposed || project.isDisposed()) {
                        return;
                    }
                    lastError = exception.getMessage() == null ? "Review failed." : exception.getMessage();
                    refresh();
                }, project.getDisposed());
            }
        });
    }

    private void openFile(Path path) {
        ApplicationManager.getApplication().executeOnPooledThread(() -> {
            VirtualFile vf = LocalFileSystem.getInstance().refreshAndFindFileByNioFile(path);
            ApplicationManager.getApplication().invokeLater(() -> {
                if (disposed || project.isDisposed()) {
                    return;
                }
                if (vf == null || !vf.isValid()) {
                    lastError = "Could not open " + path.getFileName() + ".";
                    refresh();
                    return;
                }
                FileEditorManager.getInstance(project).openFile(vf, true);
            }, project.getDisposed());
        });
    }

    private void refresh() {
        if (disposed || project.isDisposed()) {
            return;
        }
        String qId = progress.selectedQuestion();
        int request = ++generation;
        String level = progress.targetLevel();
        String profile = progress.getState().profile;
        var labels = Map.copyOf(progress.getState().attemptLabels);
        var families = Map.copyOf(progress.getState().storyFamilies);
        ApplicationManager.getApplication().executeOnPooledThread(() -> {
            try {
                var bank = StoryBank.load(workspace, level, profile, labels, families);
                ApplicationManager.getApplication().invokeLater(() -> {
                    if (!disposed && request == generation) render(qId, bank);
                }, project.getDisposed());
            } catch (IOException | IllegalStateException ex) {
                ApplicationManager.getApplication().invokeLater(() -> {
                    if (disposed || request != generation) return;
                    lastError = "Could not load story bank: " + ex.getMessage();
                    render(qId, new StoryBank(List.of(), Map.of()));
                }, project.getDisposed());
            }
        });
    }

    private void render(String qId, StoryBank bank) {
        Question selected = QuestionCatalog.exists(qId) ? QuestionCatalog.find(qId) : null;
        List<PageState.AttemptInfo> attemptInfos = new ArrayList<>();
        String selectedAttemptId = "";
        int hints = 0;
        List<PageState.Review> reviews = new ArrayList<>();
        if (selected != null) {
            try {
                List<StoryWorkspace.Attempt> attempts = workspace.attempts(selected.id());
                for (int i = 0; i < attempts.size(); i++) {
                    StoryWorkspace.Attempt a = attempts.get(i);
                    String custom = progress.attemptLabel(a.id());
                    String base = custom.isEmpty() ? "Story " + (i + 1) : custom;
                    attemptInfos.add(new PageState.AttemptInfo(a.id(), base + " (" + ATTEMPT_DATE.format(a.createdAt()) + ")", custom));
                }
                String saved = progress.selectedAttempt(selected.id());
                boolean found = attempts.stream().anyMatch(a -> a.id().equals(saved));
                if (found) {
                    selectedAttemptId = saved;
                } else if (!attempts.isEmpty()) {
                    selectedAttemptId = attempts.get(attempts.size() - 1).id();
                }
                if (!selectedAttemptId.isEmpty()) {
                    hints = progress.hintsRevealed(selectedAttemptId);
                    String currentFp = workspace.fingerprint(selected.id(), selectedAttemptId);
                    for (var stored : StoryBank.history(workspace, selected.id(), selectedAttemptId,
                            progress.targetLevel(), progress.getState().profile)) {
                        reviews.add(new PageState.Review(stored, !currentFp.equals(stored.fingerprint())));
                    }
                }
            } catch (IOException | IllegalStateException exception) {
                lastError = "Could not load stories: " + exception.getMessage();
            }
        }
        PageState.View view = new PageState.View(
                bank.best(), selected, attemptInfos, selectedAttemptId, hints,
                progress.targetLevel(), running.get(), reviews, lastError);
        page.render(PageState.toJson(view, IdeTheme.current(), bank.entries(), progress.getState().profile, probe, finishedMock));
    }

    @Override
    public void dispose() {
        disposed = true;
        cancelRequested.set(true);
    }
}
