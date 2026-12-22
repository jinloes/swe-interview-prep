package com.jinloes.coding_plugin.ui;

import com.intellij.execution.ExecutionException;
import com.intellij.icons.AllIcons;
import com.intellij.openapi.Disposable;
import com.intellij.openapi.actionSystem.ActionToolbar;
import com.intellij.openapi.actionSystem.ActionUpdateThread;
import com.intellij.openapi.actionSystem.AnAction;
import com.intellij.openapi.actionSystem.AnActionEvent;
import com.intellij.openapi.actionSystem.ToggleAction;
import com.intellij.openapi.editor.EditorFactory;
import com.intellij.openapi.editor.event.DocumentEvent;
import com.intellij.openapi.editor.event.DocumentListener;
import com.intellij.openapi.fileEditor.FileDocumentManager;
import com.intellij.openapi.fileEditor.FileEditorManager;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.Disposer;
import com.intellij.ui.OnePixelSplitter;
import com.intellij.ui.components.ActionLink;
import com.intellij.ui.components.JBLabel;
import com.intellij.ui.components.JBList;
import com.intellij.ui.components.JBTabbedPane;
import com.intellij.util.ui.JBUI;
import com.jinloes.coding_plugin.app.LegacyImportService;
import com.jinloes.coding_plugin.catalog.ExerciseCatalog;
import com.jinloes.coding_plugin.catalog.ExerciseCatalog.Exercise;
import com.jinloes.coding_plugin.catalog.TrackCatalog;
import com.jinloes.coding_plugin.coach.CoachPrompt;
import com.jinloes.coding_plugin.run.PracticeRunner;
import com.jinloes.coding_plugin.run.RunEvent;
import com.jinloes.coding_plugin.state.ManagedPracticeProgress;
import com.jinloes.coding_plugin.state.PracticeProgress;
import com.jinloes.coding_plugin.workspace.ManagedPracticeWorkspace;
import com.jinloes.coding_plugin.workspace.PracticeModuleWorkspace;
import com.jinloes.coding_plugin.workspace.PracticeWorkspace;
import org.jetbrains.annotations.NotNull;

import javax.swing.DefaultListModel;
import javax.swing.JComponent;
import javax.swing.JPanel;
import javax.swing.SwingUtilities;
import java.awt.BorderLayout;
import java.awt.Desktop;
import java.awt.desktop.SystemSleepEvent;
import java.awt.desktop.SystemSleepListener;
import java.awt.event.ActionListener;
import java.awt.event.ComponentAdapter;
import java.awt.event.ComponentEvent;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Consumer;
import java.util.stream.IntStream;

final class PracticePanel extends JPanel implements Disposable, PracticeActions.RunControls, SystemSleepListener {
    static final int WIDE_LAYOUT_THRESHOLD_PX = 720;
    private static final int PROBLEM_TAB = 0;
    private static final int GUIDE_TAB = 1;
    private static final int HINTS_TAB = 2;
    private static final int RESULTS_TAB = 3;
    private static final int COACH_TAB = 4;

    private final Project project;
    private final ManagedPracticeProgress progress = ManagedPracticeProgress.get();
    private final ManagedPracticeWorkspace workspace = ManagedPracticeWorkspace.get();
    private final LegacyImportService legacyImport = new LegacyImportService(workspace);
    private final PracticeRunner runner;
    private final BackgroundTasks tasks;
    private final DefaultListModel<Exercise> model = new DefaultListModel<>();
    private final JBList<Exercise> exercises;
    private final ExerciseFilters filters = new ExerciseFilters();
    private final JBLabel count = new JBLabel();
    private final ActionLink resetFilters = new ActionLink(
            "Reset filters", (ActionListener) _ -> filters.resetAll());
    private final JPanel catalogPane;
    private final OnePixelSplitter splitter;
    private final AttemptBar attemptBar;
    private final RunStatusPresenter runStatus;
    private final PageView problem;
    private final PageView guide;
    private final PageView hints;
    private final PageView coach;
    private final CoachController coachController;
    private final AiComplexityController aiComplexity;
    private final JBTabbedPane tabs = new JBTabbedPane();
    private final Readiness readiness = new Readiness(q -> startFresh(q, 0), this::startMock);
    private TimedMock mock;
    private boolean preparing;
    private final ResultsView results;
    private final JBLabel status = new JBLabel("Choose an exercise.");
    private final ActionToolbar toolbar;
    private JPanel footerPanel;
    private final List<AnAction> titleActions = new ArrayList<>();
    private final CustomInputPrompt input = new CustomInputPrompt();
    @FunctionalInterface
    interface InputLauncher {
        void launch(String attempt, String arguments, boolean debug, java.util.UUID execution) throws ExecutionException;
    }

    private final InputLauncher inputLauncher;
    private CustomInputPrompt.Request.Batch batch;
    private String failedInput = "";
    private Set<String> passed = Set.of();
    private Exercise selectedExercise;
    private boolean catalogVisible = true;
    private boolean wideLayout;
    private boolean disposed;
    private int selectionGeneration;
    private int studyGeneration;

    /** Removed on {@link #dispose()} from the project-scoped runner. */
    private final Consumer<RunEvent> runEvents = this::onRunEvent;

    PracticePanel(Project project) {
        this(project, project.getService(PracticeRunner.class)::launchExamples);
    }

    PracticePanel(Project project, InputLauncher inputLauncher) {
        super(new BorderLayout(0, 6));
        this.inputLauncher = inputLauncher;
        this.project = project;
        runner = project.getService(PracticeRunner.class);
        tasks = new BackgroundTasks(project, () -> !disposed, this::error, this::onTaskCancelled);
        problem = PageView.lazy(this, this::onPageEvent, true);
        guide = PageView.lazy(this, this::onPageEvent, false);
        hints = PageView.lazy(this, this::onPageEvent, false);
        results = new ResultsView(PageView.lazy(this, this::onPageEvent, false));
        coach = PageView.lazy(this, this::onPageEvent, false);
        setBorder(JBUI.Borders.empty(8));

        titleActions.add(new ToggleAction(
                "Show Catalog",
                "Show or hide the exercise catalog and filters to maximize reading space",
                AllIcons.Actions.SplitVertically) {
            @Override
            public @NotNull ActionUpdateThread getActionUpdateThread() {
                return ActionUpdateThread.EDT;
            }

            @Override
            public boolean isSelected(@NotNull AnActionEvent event) {
                return catalogVisible;
            }

            @Override
            public void setSelected(@NotNull AnActionEvent event, boolean state) {
                setCatalogVisible(state);
            }
        });
        titleActions.add(PracticeActions.action("Reset View",
                "Reset page zoom and reload the embedded browser tabs",
                AllIcons.Actions.Refresh, () -> true, () -> guarded(this::resetPageViews)));
        titleActions.add(PracticeActions.action("Limits", "Edit run and check limits",
                AllIcons.General.Settings, () -> true, () -> guarded(() -> LimitsDialog.edit(project, progress))));
        titleActions.add(PracticeActions.action("AI Coach Settings",
                "Configure Copilot CLI path, model, and timeout for the AI Coach",
                AllIcons.General.GearPlain, () -> true, () -> guarded(this::editCoachSettings)));
        titleActions.add(PracticeActions.action("Clean Generated Artifacts",
                "Remove inactive generated practice artifacts", AllIcons.Actions.GC,
                () -> !runner.isRunning(), this::cleanGeneratedArtifacts));
        if (isLegacyWorkspace()) {
            titleActions.add(PracticeActions.action("Import Legacy Attempts",
                    "Import attempts from this legacy practice project", AllIcons.ToolbarDecorator.Import,
                    () -> true, () -> guarded(this::importLegacyAttempts)));
        }

        exercises = PracticeViews.exerciseList(
                model, () -> passed, filters::selectedTrackRecency, () -> guarded(this::startOrResume), filters::resetAll);
        catalogPane = PracticeViews.catalogPane(filters, count, resetFilters, exercises);
        tabs.addTab("Problem", problem.component());
        tabs.addTab("Study Guide", guide.component());
        tabs.addTab("Hints", hints.component());
        tabs.addTab("Results", results.component());
        tabs.addTab("Coach", coach.component());
        tabs.addTab("Readiness", readiness);
        attemptBar = new AttemptBar(attempt -> AttemptBar.statusOf(progress, attempt),
                this::showAttempt, () -> guarded(this::startOrResume), () -> guarded(this::newAttempt));
        coachController = new CoachController(
                project, progress, coach, exercises::getSelectedValue, attemptBar::selected,
                () -> passed, runner::isRunning, () -> !disposed);
        var study = PracticeViews.column(new JBLabel("Study the selected exercise"),
                studyButton("Pattern drill", StudySession.Mode.DRILL),
                studyButton("Reveal editorial", StudySession.Mode.EDITORIAL),
                studyButton("Interview follow-ups", StudySession.Mode.QUESTIONS));
        var journal = new javax.swing.JButton("Mistake journal and debrief");
        journal.addActionListener(_ -> guarded(() -> {
            if (!canRun() || attemptBar.isBusy()) throw new IOException("Select an idle attempt first.");
            var a = attemptBar.selectedOrThrow();
            var q = ExerciseCatalog.find(a.exerciseId());
            int generation = ++studyGeneration;
            StudySession.reflect(this, q, progress.entry(a.id(), q.id()),
                    () -> activeStudyAttempt(generation, a), message -> {
                if (!activeStudyAttempt(generation, a)) return;
                openCoachTab();
                coachController.ask(CoachPrompt.Mode.FOLLOW_UP, message);
            });
        }));
        study.add(journal);
        var compare = new javax.swing.JButton("Compare saved attempts");
        compare.addActionListener(_ -> guarded(() -> {
            if (!canRun() || attemptBar.isBusy()) throw new IOException("Select an idle attempt first.");
            var a = attemptBar.selectedOrThrow();
            int generation = ++studyGeneration;
            StudySession.compare(this, project, workspace, a, tasks,
                    () -> activeStudyAttempt(generation, a));
        }));
        study.add(compare);
        var saved = new javax.swing.JButton("Saved inputs");
        saved.addActionListener(_ -> guarded(this::manageCases));
        study.add(saved);
        var replay = new javax.swing.JButton("Debug failed input or visible examples");
        replay.addActionListener(_ -> {
            if (!canRun() || attemptBar.isBusy()) {
                error("Select an idle attempt first.");
                return;
            }
            String value = failedInput;
            launch(() -> inputLauncher.launch(attemptBar.selectedOrThrow().id(), value, true, null));
        });
        study.add(replay);
        for (boolean importing : List.of(false, true)) {
            var button = new javax.swing.JButton(importing ? "Import progress" : "Export progress");
            button.addActionListener(_ -> transfer(importing));
            study.add(button);
        }
        tabs.addTab("Study", study);
        splitter = PracticeViews.splitter(catalogPane, tabs);
        add(splitter, BorderLayout.CENTER);

        aiComplexity = new AiComplexityController(
                project, progress, workspace, results, attemptBar::selected, () -> !disposed);
        runStatus = new RunStatusPresenter(project, progress, workspace, attemptBar, results, status, tasks);
        toolbar = PracticeActions.runToolbar(this, this);
        footerPanel = PracticeViews.footer(attemptBar.component(), toolbar.getComponent(), status, false);
        add(footerPanel, BorderLayout.SOUTH);

        addComponentListener(new ComponentAdapter() {
            @Override
            public void componentResized(ComponentEvent event) {
                applyResponsiveLayout(getWidth());
            }
        });

        PracticeIdeActions.register(project, this);
        runner.addEventListener(runEvents);
        exercises.addListSelectionListener(event -> {
            if (!event.getValueIsAdjusting()) {
                showExercise();
            }
        });
        filters.onChange(this::filter);
        filters.onGuideChange(() -> {
            filter();
            refreshGuide();
            if (filters.shownGuide() != null) {
                tabs.setSelectedIndex(GUIDE_TAB);
            }
        });
        tabs.addChangeListener(_ -> syncActivePageTab());
        EditorFactory.getInstance().getEventMulticaster().addDocumentListener(new DocumentListener() {
            @Override
            public void documentChanged(@NotNull DocumentEvent event) {
                if (AttemptFiles.isSolution(FileDocumentManager.getInstance().getFile(event.getDocument()),
                        attemptBar.selected())) {
                    onAttemptEdited();
                }
            }
        }, this);
        filter();
        if (Desktop.isDesktopSupported()) {
            Desktop desktop = Desktop.getDesktop();
            if (desktop.isSupported(Desktop.Action.APP_EVENT_SYSTEM_SLEEP)) {
                desktop.addAppEventListener(this);
                Disposer.register(this, () -> desktop.removeAppEventListener(this));
            }
        }
    }

    @Override
    public void systemAboutToSleep(SystemSleepEvent event) {
    }

    @Override
    public void systemAwoke(SystemSleepEvent event) {
        // JCEF can keep a stale surface even when the display scale hasn't changed.
        SwingUtilities.invokeLater(() -> {
            if (!disposed) {
                problem.resetView();
            }
        });
    }

    List<AnAction> titleActions() {
        return List.copyOf(titleActions);
    }

    private void resetPageViews() {
        problem.resetView();
        guide.resetView();
        hints.resetView();
        results.resetView();
        coach.resetView();
    }

    JComponent preferredFocusedComponent() {
        return exercises;
    }

    private void filter() {
        passed = progress.passedExerciseIds();
        Exercise previous = exercises.getSelectedValue();
        model.clear();
        filters.visible(passed).forEach(model::addElement);
        if (tabs.getSelectedComponent() == readiness) refreshPlan();
        updateCount();
        if (previous != null && model.contains(previous)) {
            exercises.setSelectedValue(previous, true);
        } else if (!model.isEmpty()) {
            exercises.setSelectedIndex(0);
        }
    }

    private void updateCount() {
        long shownPassed = IntStream.range(0, model.size())
                .filter(index -> passed.contains(model.get(index).id())).count();
        count.setText(model.size() + " exercises · " + shownPassed + " passed");
        boolean active = filters.hasActiveFilters();
        resetFilters.setEnabled(active);
        resetFilters.setVisible(active);
    }

    private void onPageEvent(PageEvent event) {
        if (mock != null || preparing) return;
        guarded(() -> {
            switch (event.type()) {
                case SELECT_EXERCISE -> selectExercise(ExerciseCatalog.find(event.id()));
                case SELECT_GUIDE -> filters.openGuide(event.id());
                case SELECT_TRACK -> filters.openTrack(event.id());
                case CLEAR_FILTERS -> filters.resetAll();
                case START_OR_OPEN -> startOrResume();
                case RUN_EXAMPLES -> runExamples();
                case RUN_SAMPLE -> runSample();
                case REVEAL_HINT -> revealHint();
                case OPEN_COACH -> openCoachTab();
                case COACH_GUIDE -> coachController.ask(CoachPrompt.Mode.GUIDE_ME, "");
                case COACH_DIAGNOSE -> coachController.ask(CoachPrompt.Mode.DIAGNOSE, "");
                case COACH_TRACE -> coachController.ask(CoachPrompt.Mode.TRACE_EXAMPLE, "");
                case COACH_TRANSLATE -> coachController.ask(CoachPrompt.Mode.TRANSLATE, "");
                case COACH_COMPARE -> coachController.ask(CoachPrompt.Mode.COMPARE_OPTIMAL, "");
                case COACH_FOLLOW_UP -> coachController.ask(CoachPrompt.Mode.FOLLOW_UP, event.id());
                case COACH_CANCEL -> coachController.cancel();
                case COACH_CLEAR -> coachController.clear();
                case COACH_SETTINGS -> editCoachSettings();
                case AI_RETRY -> aiComplexity.analyzeIfEligible(attemptBar.selected(), exercises.getSelectedValue());
            }
        });
    }

    private void openCoachTab() {
        tabs.setSelectedIndex(COACH_TAB);
        coachController.refresh();
    }

    private void editCoachSettings() {
        if (CoachSettingsDialog.edit(project, progress)) {
            coachController.refresh();
            aiComplexity.onSettingsUpdated(attemptBar.selected(), exercises.getSelectedValue());
        }
    }

    private void selectExercise(Exercise exercise) {
        if (!model.contains(exercise)) {
            filters.reveal(exercise);
        }
        exercises.setSelectedValue(exercise, true);
        tabs.setSelectedIndex(PROBLEM_TAB);
    }

    private javax.swing.JButton studyButton(String title, StudySession.Mode mode) {
        var button = new javax.swing.JButton(title);
        button.addActionListener(_ -> guarded(() -> {
            if (disposed || !hasSelectedExercise() || runner.isRunning() || attemptBar.isBusy()) {
                throw new IOException("Select an idle exercise first.");
            }
            var exercise = exercises.getSelectedValue();
            var attempt = attemptBar.selected();
            if (attempt != null && !exercise.id().equals(attempt.exerciseId())) {
                throw new IOException("Wait for attempt selection to finish.");
            }
            var entry = attempt == null ? null : progress.entry(attempt.id(), exercise.id());
            StudySession.reveal(this, exercise, entry, mode, tasks, beginStudy(attempt));
        }));
        return button;
    }

    java.util.function.BooleanSupplier beginStudy(ManagedPracticeWorkspace.Attempt attempt) {
        int generation = ++studyGeneration;
        return () -> !disposed && studyGeneration == generation && hasSelectedExercise()
                && !runner.isRunning() && !attemptBar.isBusy() && attemptBar.selected() == attempt;
    }

    private boolean activeStudyAttempt(int generation, ManagedPracticeWorkspace.Attempt attempt) {
        return generation == studyGeneration && canRun() && !attemptBar.isBusy()
                && attempt.equals(attemptBar.selected());
    }

    private void showExercise() {
        invalidateCases();
        studyGeneration++;
        int generation = ++selectionGeneration;
        Exercise exercise = exercises.getSelectedValue();
        boolean changed = exercise != null && !exercise.equals(selectedExercise);
        if (changed) {
            selectedExercise = exercise;
        }
        results.clear();
        attemptBar.loadFor(exercise, generation, () -> selectionGeneration,
                exercises::getSelectedValue, workspace, progress, tasks);
        refreshGuide();
        updateButtons();
        if (changed) {
            tabs.setSelectedIndex(PROBLEM_TAB);
        }
    }

    private void showAttempt() {
        invalidateCases();
        studyGeneration++;
        var attempt = attemptBar.selected();
        Exercise exercise = exercises.getSelectedValue();
        updateButtons();
        if (attempt == null || exercise == null) {
            runStatus.showNoAttempt();
            return;
        }
        progress.getState().selectedAttempts.put(exercise.id(), attempt.id());
        var entry = progress.entry(attempt.id(), exercise.id());
        runStatus.showAttempt(attempt, entry);
        aiComplexity.onAttemptShown(attempt);
        coachController.refreshFreshness(attempt, entry, workspace, tasks);
    }

    boolean hasSelectedExercise() {
        return mock == null && !preparing && exercises.getSelectedValue() != null;
    }

    private void startMock(String difficulty, int minutes) {
        var today = java.time.LocalDate.now();
        var plan = Readiness.plan(ExerciseCatalog.all(), progress.getState().attempts.values(), today);
        guarded(() -> startFresh(Readiness.blind(plan, difficulty, today), minutes));
    }

    private void startFresh(Exercise exercise, int minutes) {
        prepareAttempt(exercise, minutes, null);
    }

    record Prepared(ManagedPracticeWorkspace.Attempt attempt, List<ManagedPracticeWorkspace.Attempt> all,
                    com.intellij.openapi.vfs.VirtualFile file) {}

    private void prepareAttempt(Exercise exercise, int minutes, String existingId) {
        if (batch != null || runner.isRunning() || attemptBar.isBusy() || preparing || mock != null) {
            error("Wait for the current operation to finish.");
            return;
        }
        preparing = true;
        var setup = new BackgroundTasks(project, () -> !disposed, message -> {
            preparing = false;
            error(message);
        }, () -> preparing = false);
        setup.run("Preparing attempt", () -> {
            var attempt = existingId == null ? workspace.create(exercise) : workspace.read(existingId);
            if (!exercise.id().equals(attempt.exerciseId())) throw new IOException("Attempt does not match exercise.");
            return new Prepared(attempt, workspace.attempts(exercise.id()), AttemptFiles.prepare(project, attempt));
        }, preparedAttempt(exercise, minutes, existingId));
    }

    java.util.function.Consumer<Prepared> preparedAttempt(Exercise exercise, int minutes, String existingId) {
        int generation = studyGeneration;
        return ready -> {
            preparing = false;
            if (disposed || mock != null || (existingId != null && generation != studyGeneration)) return;
            String id = ready.attempt().id();
            if (minutes > 0) {
                studyGeneration++;
                mock = new TimedMock(exercise, minutes, this::runExamples, () -> runWithInput(false),
                        this::stop, elapsed -> endMock(id, minutes, elapsed),
                        () -> endMock(id, minutes, -1));
                remove(splitter);
                footerPanel.setVisible(false);
                add(mock, BorderLayout.CENTER);
                revalidate();
                repaint();
            }
            selectExercise(exercise);
            attemptBar.setAttempts(ready.all(), id);
            showAttempt();
            FileEditorManager.getInstance(project).openFile(ready.file(), true);
        };
    }

    private void endMock(String id, int minutes, int elapsed) {
        if (runner.isRunning()) {
            error("Stop the active run before ending the mock.");
            return;
        }
        if (elapsed >= 0) {
            try {
                runner.check(id, new PracticeRunner.MockTiming(minutes * 60, elapsed));
            } catch (ExecutionException ex) {
                error(ex.getMessage());
                return;
            }
        }
        mock.close();
        remove(mock);
        mock = null;
        add(splitter, BorderLayout.CENTER);
        footerPanel.setVisible(true);
        tabs.setSelectedIndex(elapsed < 0 ? PROBLEM_TAB : RESULTS_TAB);
        revalidate();
        repaint();
        updateButtons();
    }

    void startOrOpenAttempt() {
        guarded(this::startOrResume);
    }

    private void startOrResume() throws IOException {
        if (mock != null || preparing) return;
        tabs.setSelectedIndex(PROBLEM_TAB);
        attemptBar.startOrResume(project, workspace, progress, tasks, runner::isRunning, exercises::getSelectedValue);
    }

    private void newAttempt() throws IOException {
        if (mock != null || preparing) return;
        tabs.setSelectedIndex(PROBLEM_TAB);
        attemptBar.newAttempt(project, workspace, progress, tasks, runner::isRunning, exercises::getSelectedValue);
    }

    private void runSample() {
        launch(() -> {
            var attempt = attemptBar.selectedOrThrow();
            runner.runExamples(attempt.id(), ExerciseCatalog.find(attempt.exerciseId()).sampleInput());
        });
    }

    private void importLegacyAttempts() throws IOException {
        if (!isLegacyWorkspace()) {
            throw new IOException("The current project is not a marked legacy practice project.");
        }
        Path legacyRoot = Path.of(Objects.requireNonNull(project.getBasePath())).toRealPath();
        tasks.run("Importing legacy attempts", () -> legacyImport.importLegacy(
                legacyRoot, PracticeProgress.get(project), progress), imported -> {
            showExercise();
            results.showMessage("Legacy import finished", imported.summary());
            tabs.setSelectedComponent(results.component());
        });
    }

    @Override
    public boolean canRun() {
        return !disposed && batch == null && !preparing && mock == null && attemptBar.selected() != null && !runner.isRunning();
    }

    @Override
    public boolean isRunning() {
        return runner.isRunning();
    }

    @Override
    public void runExamples() {
        launch(() -> runner.runExamples(attemptBar.selectedOrThrow().id()));
    }

    @Override
    public void debugExamples() {
        launch(() -> runner.debugExamples(attemptBar.selectedOrThrow().id()));
    }

    @Override
    public void check() {
        if (mock != null || preparing) return;
        launch(() -> runner.check(attemptBar.selectedOrThrow().id()));
    }

    @Override
    public void stop() {
        if (batch != null && !runner.isRunning()) invalidateCases();
        runner.stop();
    }

    private void invalidateCases() {
        failedInput = "";
        if (batch != null && batch.token() != null) runner.cancelPending(batch.token());
        batch = null;
    }

    private void transfer(boolean importing) {
        if (disposed || mock != null || preparing || batch != null || runner.isRunning() || attemptBar.isBusy()) {
            error("Finish the current operation or mock before transferring progress.");
            return;
        }
        var chooser = new javax.swing.JFileChooser();
        int choice = importing ? chooser.showOpenDialog(this) : chooser.showSaveDialog(this);
        if (choice != javax.swing.JFileChooser.APPROVE_OPTION || disposed || mock != null) return;
        var file = chooser.getSelectedFile().toPath();
        var io = new BackgroundTasks(project, () -> !disposed, message -> {
            preparing = false;
            updateButtons();
            error(message);
        }, () -> {
            preparing = false;
            updateButtons();
        });
        if (!importing && javax.swing.JOptionPane.showConfirmDialog(this,
                "Save editor changes first. Export saved Java, progress, private notes and inputs as plaintext?\n"
                        + "Choose a new file. Coach chats and settings are excluded.", "Export progress",
                javax.swing.JOptionPane.OK_CANCEL_OPTION) != javax.swing.JOptionPane.OK_OPTION) return;
        preparing = true;
        updateButtons();
        if (!importing) {
            var snapshot = PracticeTransfer.snapshot(progress);
            io.run("Exporting practice progress", () -> {
                snapshot.write(workspace, file);
                return snapshot.history().size();
            }, count -> {
                preparing = false;
                updateButtons();
                status.setText("Exported " + count + " attempts to " + file);
            });
            return;
        }
        io.run("Reading practice backup", () -> PracticeTransfer.read(file), archive -> {
            long skipped = archive.conflicts(progress);
            if (javax.swing.JOptionPane.showConfirmDialog(this, "Only import trusted plaintext backups. "
                    + "Review Java before running it.\nAdd " + archive.attempts().size() + " fresh files and "
                    + (archive.inputs().size() - skipped) + " inputs? Skip " + skipped + " conflicting names.\n"
                    + "Repeat imports duplicate files, not assessment scores.", "Import progress",
                    javax.swing.JOptionPane.OK_CANCEL_OPTION) != javax.swing.JOptionPane.OK_OPTION || disposed) {
                preparing = false;
                updateButtons();
                return;
            }
            restoreConfirmed(archive);
        });
    }

    BackgroundTasks confirmedImportTasks() {
        // After confirmation, publication belongs to application progress, not the panel.
        return new BackgroundTasks(null, () -> true, message -> {
            if (disposed || project.isDisposed()) return;
            preparing = false;
            updateButtons();
            error(message);
        }, () -> {
            if (disposed || project.isDisposed()) return;
            preparing = false;
            updateButtons();
        });
    }

    private void restoreConfirmed(PracticeTransfer.Archive archive) {
        confirmedImportTasks().run("Restoring saved attempts", () -> archive.restore(workspace), restored -> {
            String summary = restored.publish(progress);
            if (disposed || project.isDisposed()) return;
            preparing = false;
            filter();
            updateButtons();
            results.showMessage(restored.error().isEmpty() ? "Progress imported" : "Incomplete import", summary);
            tabs.setSelectedComponent(results.component());
        });
    }

    private void manageCases() throws IOException {
        if (!canRun() || attemptBar.isBusy()) throw new IOException("Select an idle attempt first.");
        var attempt = attemptBar.selectedOrThrow();
        var exercise = ExerciseCatalog.find(attempt.exerciseId());
        int generation = studyGeneration;
        var request = input.manage(this, exercise, progress.savedInputs(exercise.id()));
        if (request == null || !canRun() || generation != studyGeneration || attempt != attemptBar.selected()) return;
        runCases(attempt, request);
    }

    void runCases(ManagedPracticeWorkspace.Attempt attempt, CustomInputPrompt.Request request) {
        tabs.setSelectedComponent(results.component());
        batch = new CustomInputPrompt.Request.Batch(attempt.id(), request);
        startCase();
    }

    private void startCase() {
        var active = batch;
        var id = active.begin();
        try {
            inputLauncher.launch(active.attempt, active.current().value(), active.request.debug(), id);
        } catch (ExecutionException failure) {
            onRunEvent(new RunEvent.FailedToStart(failure.getMessage(), active.attempt, id));
        }
        updateButtons();
    }

    @Override
    public void runWithInput(boolean debug) {
        ManagedPracticeWorkspace.Attempt attempt = attemptBar.selected();
        if (attempt == null) {
            error("Start or resume an attempt first.");
            return;
        }
        String trimmed = input.ask(project, ExerciseCatalog.find(attempt.exerciseId()), debug);
        if (trimmed == null) {
            return;
        }
        launch(() -> {
            if (debug) {
                runner.debugExamples(attempt.id(), trimmed);
            } else {
                runner.runExamples(attempt.id(), trimmed);
            }
        });
    }

    private void launch(Action action) {
        if (batch != null || preparing || disposed) return;
        tabs.setSelectedComponent(results.component());
        guarded(action);
        updateButtons();
    }

    private void revealHint() throws IOException {
        if (mock != null || preparing || disposed) return;
        var attempt = attemptBar.selectedOrThrow();
        Exercise exercise = Objects.requireNonNull(exercises.getSelectedValue());
        var entry = progress.entry(attempt.id(), exercise.id());
        entry.hintsRevealed = Math.min(entry.hintsRevealed + 1, exercise.hints().size());
        showAttempt();
    }

    private void cleanGeneratedArtifacts() {
        if (runner.isRunning()) {
            error("Stop the active practice run before cleaning generated artifacts.");
            return;
        }
        PracticeModuleWorkspace.get(project).cleanupGeneratedArtifacts();
        status.setText("Removed inactive generated practice artifacts.");
    }

    private void updateButtons() {
        var attempt = attemptBar.selected();
        Exercise exercise = exercises.getSelectedValue();
        int totalHints = exercise == null ? 3 : exercise.hints().size();
        int revealed = attempt == null || exercise == null
                ? 0 : progress.entry(attempt.id(), exercise.id()).hintsRevealed;
        boolean hasAttempt = attempt != null && exercise != null;
        tabs.setTitleAt(HINTS_TAB, HintButton.tabTitle(hasAttempt, revealed, totalHints));
        hints.show(new PracticePage.Hints(exercise, passed, hasAttempt, revealed));
        problem.show(new PracticePage.Problem(
                exercise, passed, attempt != null, canRun()));
        results.setAskCoachEnabled(coachController.isUnlocked());
        coachController.refresh();
        toolbar.updateActionsAsync();
    }

    boolean isCatalogVisible() {
        return catalogVisible;
    }

    void setCatalogVisible(boolean visible) {
        if (catalogVisible == visible) {
            return;
        }
        catalogVisible = visible;
        splitter.setFirstComponent(visible ? catalogPane : null);
        revalidate();
        repaint();
    }

    boolean isHorizontalSplit() {
        return !splitter.isVertical();
    }

    void applyResponsiveLayout(int width) {
        boolean wide = width >= WIDE_LAYOUT_THRESHOLD_PX;
        if (wide == wideLayout) {
            return;
        }
        wideLayout = wide;
        splitter.setOrientation(!wide);
        remove(footerPanel);
        footerPanel = PracticeViews.footer(attemptBar.component(), toolbar.getComponent(), status, wide);
        footerPanel.setVisible(mock == null);
        add(footerPanel, BorderLayout.SOUTH);
        revalidate();
        repaint();
    }

    String hintsTabTitle() {
        return tabs.getTitleAt(HINTS_TAB);
    }

    ResultsView resultsView() {
        return results;
    }

    CoachController coachController() {
        return coachController;
    }

    String statusText() {
        return status.getText();
    }

    void onAttemptEdited() {
        studyGeneration++;
        invalidateCases();
        var attempt = attemptBar.selected();
        Exercise exercise = exercises.getSelectedValue();
        runStatus.onAttemptEdited(attempt, exercise);
        aiComplexity.onAttemptEdited(attempt);
        coachController.onAttemptEdited(attempt, exercise);
    }

    private void syncActivePageTab() {
        if (tabs.getSelectedComponent() == readiness) {
            refreshPlan();
        }
        int selected = tabs.getSelectedIndex();
        problem.setActive(selected == PROBLEM_TAB);
        guide.setActive(selected == GUIDE_TAB);
        hints.setActive(selected == HINTS_TAB);
        results.setActive(selected == RESULTS_TAB);
        coach.setActive(selected == COACH_TAB);
    }

    private boolean isLegacyWorkspace() {
        String base = project.getBasePath();
        return base != null && PracticeWorkspace.isWorkspace(Path.of(base));
    }

    private void guarded(Action action) {
        try {
            action.run();
        } catch (IOException | ExecutionException | IllegalArgumentException exception) {
            error(exception.getMessage());
        }
    }

    private void onTaskCancelled() {
        if (attemptBar != null) {
            attemptBar.resetBusy();
        }
    }

    private void error(String text) {
        runStatus.error(text);
    }

    void onRunEvent(RunEvent event) {
        if (!disposed) {
            if (batch != null && event.executionId() == null) {
                if (event instanceof RunEvent.CheckFinished finished) {
                    refreshAfterCheck();
                    aiComplexity.onCheckFinished(finished.attemptId(), finished.exerciseId());
                }
                return;
            }
            if (event.executionId() != null) {
                if (batch == null || !batch.matches(event) || !attemptBar.matches(batch.attempt) || mock != null) {
                    updateButtons();
                    return;
                }
                if (!(event instanceof RunEvent.Started)) {
                    var active = batch;
                    if (active.complete(event)) {
                        startCase();
                        return;
                    }
                    batch = null;
                    failedInput = event instanceof RunEvent.ExampleFinished finished
                            && finished.outcome() == RunEvent.Outcome.FAILED ? finished.input() : "";
                    results.showMessage("Saved inputs", active.report() + "\n" + event.text());
                    status.setText("Saved inputs stopped or finished. See Results.");
                    updateButtons();
                    return;
                }
            }
            if (event instanceof RunEvent.Started || event instanceof RunEvent.CheckFinished) failedInput = "";
            if (event instanceof RunEvent.ExampleFinished finished && attemptBar.matches(finished.attemptId())) {
                failedInput = finished.outcome() == RunEvent.Outcome.FAILED ? finished.input() : "";
            }
            runStatus.onRunEvent(event, this::refreshAfterCheck, this::updateButtons);
            if (event instanceof RunEvent.CheckFinished finished) {
                aiComplexity.onCheckFinished(finished.attemptId(), finished.exerciseId());
            }
        }
    }

    private void refreshAfterCheck() {
        if (tabs.getSelectedComponent() == readiness) {
            refreshPlan();
        }
        passed = progress.passedExerciseIds();
        updateCount();
        exercises.repaint();
        refreshGuide();
        attemptBar.component().repaint();
        coachController.onCheckFinished(attemptBar.selected(), exercises.getSelectedValue(), workspace, tasks);
    }

    private void refreshPlan() {
        var history = progress.getState().attempts;
        readiness.refresh(history, exercises.getSelectedValue(), filters.visible(passed), id -> {
            var entry = history.get(id);
            if (entry == null) error("Attempt no longer available.");
            else prepareAttempt(ExerciseCatalog.find(entry.exerciseId), 0, id);
        });
    }

    private void refreshGuide() {
        var shown = filters.shownGuide();
        tabs.setTitleAt(GUIDE_TAB,
                shown != null && TrackCatalog.isTrack(shown.id()) ? "Practice Track" : "Study Guide");
        guide.show(new PracticePage.Study(shown, exercises.getSelectedValue(), passed));
    }

    @Override
    public void dispose() {
        disposed = true;
        invalidateCases();
        if (mock != null) mock.close();
        coachController.dispose();
        aiComplexity.dispose();
        PracticeIdeActions.unregister(project, this);
        runner.removeEventListener(runEvents);
    }

    @FunctionalInterface
    private interface Action {
        void run() throws IOException, ExecutionException;
    }
}
