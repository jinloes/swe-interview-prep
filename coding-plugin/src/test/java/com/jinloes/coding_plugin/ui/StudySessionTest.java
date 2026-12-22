package com.jinloes.coding_plugin.ui;

import com.intellij.openapi.util.Disposer;
import com.intellij.testFramework.EdtTestUtil;
import com.intellij.testFramework.PlatformTestUtil;
import com.intellij.testFramework.fixtures.IdeaTestFixtureFactory;
import com.intellij.ui.components.JBList;
import com.intellij.util.ui.UIUtil;
import com.jinloes.coding_plugin.catalog.ExerciseCatalog;
import com.jinloes.coding_plugin.run.RunEvent;
import com.jinloes.coding_plugin.state.ManagedPracticeProgress;
import com.jinloes.coding_plugin.workspace.ManagedPracticeWorkspace;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.HashSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIOException;

class StudySessionTest {
    @Test
    void revealUsesAssessmentAtDeliveryAndJournalStaysPrivate() {
        var entry = new ManagedPracticeProgress.Entry();
        var shown = new java.util.ArrayList<String>();
        var pending = StudySession.revealDelivery(entry, StudySession.Mode.EDITORIAL, () -> true, shown::add);
        assertThat(entry.viewedEditorial).isFalse();
        entry.lastPassedAt = "2026-01-01T00:00:00Z";
        entry.studyOutcome = "INDEPENDENT";
        pending.accept("after passing");
        StudySession.revealDelivery(entry, StudySession.Mode.QUESTIONS, () -> true, shown::add).accept("questions");
        StudySession.revealDelivery(null, StudySession.Mode.DRILL, () -> true, shown::add).accept("standalone");
        assertThat(shown).containsExactly("after passing", "questions", "standalone");
        assertThat(entry.viewedEditorial).isFalse();
        assertThat(entry.studyOutcome).isEqualTo("INDEPENDENT");

        var prompts = new java.util.ArrayList<String>();
        StudySession.saveReflection(entry, "Invariant", "private note", false, prompts::add);
        assertThat(prompts).isEmpty();
        assertThat(entry.reflection).isEqualTo("private note");
        StudySession.saveReflection(entry, "Edge case", "private revision", true, prompts::add);
        assertThat(entry.mistake).isEqualTo("Edge case");
        assertThat(entry.reflection).isEqualTo("private revision");
        assertThat(prompts).singleElement().asString().contains("current code only", "communication unassessed")
                .doesNotContain("private note", "private revision");
    }

    @Test
    void mockInvalidatesDelayedStudyMaterial(@TempDir Path root) throws Exception {
        withSelectedAttempt(root, (panel, selected) -> {
            var shown = new java.util.ArrayList<String>();
            var early = new ManagedPracticeProgress.Entry();
            StudySession.revealDelivery(early, StudySession.Mode.DRILL, panel.beginStudy(selected), shown::add)
                    .accept("early");
            assertThat(early.viewedEditorial).isTrue();
            var entry = new ManagedPracticeProgress.Entry();
            var pending = StudySession.revealDelivery(entry, StudySession.Mode.EDITORIAL,
                    panel.beginStudy(selected), shown::add);
            var file = com.intellij.openapi.vfs.LocalFileSystem.getInstance()
                    .refreshAndFindFileByNioFile(selected.solution());
            panel.preparedAttempt(ExerciseCatalog.find(selected.exerciseId()), 15, null)
                    .accept(new PracticePanel.Prepared(selected, List.of(selected), file));
            assertThat(panel.canRun()).isFalse();
            assertThat(panel.hasSelectedExercise()).isFalse();
            pending.accept("during mock");
            assertThat(panel.beginStudy(selected).getAsBoolean()).isFalse();
            UIUtil.findComponentsOfType(panel, javax.swing.JButton.class).stream()
                    .filter(button -> "Leave without scoring".equals(button.getText())).findFirst().orElseThrow().doClick();
            assertThat(panel.hasSelectedExercise()).isTrue();
            pending.accept("after mock");
            assertThat(shown).containsExactly("early");
            assertThat(entry.viewedEditorial).isFalse();
        });
    }

    @Test
    void dailyPicksReserveNewPracticeAndExplainSpacing(@TempDir Path root) throws Exception {
        var fixture = IdeaTestFixtureFactory.getFixtureFactory()
                .createFixtureBuilder("practice-ranking", root, false).getFixture();
        EdtTestUtil.runInEdtAndWait(() -> {
            fixture.setUp();
            try {
                var first = ExerciseCatalog.all().getFirst();
                var same = ExerciseCatalog.all().stream().filter(q -> q.topic().equals(first.topic()))
                        .skip(1).findFirst().orElseThrow();
                var others = ExerciseCatalog.all().stream().filter(q -> !q.topic().equals(first.topic()))
                        .limit(3).toList();
                var scope = List.of(first, same, others.getFirst(), others.get(1));
                var history = new java.util.LinkedHashMap<String, ManagedPracticeProgress.Entry>();
                for (var q : List.of(first, same, others.getFirst(), others.getLast())) {
                    var entry = new ManagedPracticeProgress.Entry();
                    entry.exerciseId = entry.origin = q.id();
                    entry.studyOutcome = "Learning";
                    entry.studyDay = java.time.LocalDate.now().minusDays(q == others.getLast() ? 20 : 2).toEpochDay();
                    if (q.topic().equals(first.topic())) entry.mistake = "Edge case";
                    history.put(q.id(), entry);
                }
                history.put("copy", history.get(first.id()));
                var picks = new java.util.ArrayList<ExerciseCatalog.Exercise>();
                var view = new Readiness(picks::add, (difficulty, time) -> {});
                view.refresh(history, first, scope, id -> {});
                UIUtil.findComponentsOfType(view, javax.swing.JButton.class).stream()
                        .filter(b -> scope.stream().anyMatch(q -> b.getText() != null
                                && b.getText().endsWith(" · " + q.title()) && !b.getText().startsWith("Resume")))
                        .forEach(b -> b.doClick(0));
                assertThat(picks).hasSize(3);
                assertThat(picks.getFirst().topic()).isEqualTo(first.topic());
                assertThat(picks.subList(1, 3)).containsExactly(others.getFirst(), others.get(1));
                var labels = UIUtil.findComponentsOfType(view, javax.swing.JLabel.class).stream()
                        .map(javax.swing.JLabel::getText).toList();
                assertThat(labels).contains(first.topic() + " · Edge case: 2");
                assertThat(labels).anyMatch(text -> text != null && text.contains("7, 14 and 30 days"));
            } finally {
                fixture.tearDown();
            }
        });
    }

    @Test
    void wakeKeepsTheSelectedExerciseAndAttempt(@TempDir Path root) throws Exception {
        withSelectedAttempt(root, (panel, attempt) -> panel.systemAwoke(null));
    }

    @Test
    void panelReplaysSnapshotAndDebugsOnlyDisclosedFailures(@TempDir Path root) throws Exception {
        record Launch(String attempt, String value, boolean debug, java.util.UUID token) {}
        var launches = new java.util.ArrayList<Launch>();
        PracticePanel.InputLauncher launcher = (id, value, debug, token) ->
                launches.add(new Launch(id, value, debug, token));
        withSelectedAttempt(root, project -> new PracticePanel(project, launcher), (panel, attempt) -> {
            var replay = UIUtil.findComponentsOfType(panel, javax.swing.JButton.class).stream()
                    .filter(button -> "Debug failed input or visible examples".equals(button.getText()))
                    .findFirst().orElseThrow();
            var cases = new java.util.LinkedHashMap<String, String>();
            cases.put("z", "[4, 5], 9");
            cases.put("a", "[-1,  3], 2");
            cases.put("b", "[], 0");
            var request = CustomInputPrompt.Request.all(cases);
            String id = attempt.id();
            panel.runCases(attempt, request);
            cases.clear();
            var first = launches.getFirst().token();
            assertThat(first).isNotNull();
            assertThat(launches).containsExactly(new Launch(id, "[4, 5], 9", false, first));
            panel.onRunEvent(new RunEvent.ExampleFinished("other", "wrong", first, RunEvent.Outcome.EXITED, ""));
            assertThat(launches).hasSize(1);
            var done = new RunEvent.ExampleFinished(id, "first", first, RunEvent.Outcome.EXITED, "");
            panel.onRunEvent(done);
            var second = launches.getLast().token();
            assertThat(second).isNotNull().isNotEqualTo(first);
            panel.onRunEvent(new RunEvent.Started(id, "second", second));
            panel.onRunEvent(done);
            panel.onRunEvent(new RunEvent.CheckFinished(id, attempt.exerciseId(), "unrelated"));
            assertThat(panel.statusText()).isEqualTo("Running...");
            assertThat(launches).hasSize(2);
            assertThat(launches.getLast()).isEqualTo(new Launch(id, "[-1,  3], 2", false, second));
            var success = new RunEvent.ExampleFinished(id, "second", second, RunEvent.Outcome.EXITED, "");
            panel.onRunEvent(success);
            panel.onRunEvent(success);
            var third = launches.getLast().token();
            assertThat(third).isNotNull().isNotIn(first, second);
            assertThat(launches).hasSize(3);
            assertThat(launches.getLast()).isEqualTo(new Launch(id, "[], 0", false, third));
            panel.onRunEvent(new RunEvent.ExampleFinished(id, "last", third, RunEvent.Outcome.EXITED, ""));
            assertThat(panel.canRun()).isTrue();

            for (var outcome : java.util.List.of(RunEvent.Outcome.FAILED, RunEvent.Outcome.NOT_STARTED,
                    RunEvent.Outcome.CANCELLED, RunEvent.Outcome.STALE)) {
                launches.clear();
                panel.runCases(attempt, request);
                var token = launches.getFirst().token();
                if (outcome == RunEvent.Outcome.NOT_STARTED) {
                    panel.onRunEvent(new RunEvent.FailedToStart("not started", id, token));
                } else {
                    panel.onRunEvent(new RunEvent.ExampleFinished(id, "terminal", token, outcome, "[4, 5], 9"));
                }
                assertThat(launches).hasSize(1);
                assertThat(panel.canRun()).isTrue();
                replay.doClick(0);
                assertThat(launches.getLast()).isEqualTo(new Launch(id,
                        outcome == RunEvent.Outcome.FAILED ? "[4, 5], 9" : "", true, null));
            }
            launches.clear();
            panel.runCases(attempt, request);
            var obsolete = launches.getFirst().token();
            panel.onAttemptEdited();
            panel.onRunEvent(new RunEvent.ExampleFinished(id, "late", obsolete, RunEvent.Outcome.EXITED, ""));
            assertThat(launches).hasSize(1);
            assertThat(panel.canRun()).isTrue();
        });
    }

    @Test
    void savedCaseLaunchFailureAndSelectionChangeStopReplay(@TempDir Path root) throws Exception {
        var tokens = new java.util.ArrayList<java.util.UUID>();
        var first = new CustomInputPrompt.NamedInput("first", "[4,  5], 9");
        var second = new CustomInputPrompt.NamedInput("second", "[], 0");
        var batch = new CustomInputPrompt.Request(List.of(first, second), false);
        PracticePanel.InputLauncher launcher = (id, input, debug, token) -> {
            assertThat(input).isEqualTo(first.value());
            assertThat(token).isNotNull().isNotIn(tokens);
            tokens.add(token);
            assertThat(debug).isEqualTo(tokens.size() == 2);
            if (tokens.size() == 1) throw new com.intellij.execution.ExecutionException("launch refused");
        };
        withSelectedAttempt(root, project -> new PracticePanel(project, launcher), (panel, attempt) -> {
            panel.runCases(attempt, batch);
            assertThat(tokens).hasSize(1);
            assertThat(panel.canRun()).isTrue();
            panel.runCases(attempt, new CustomInputPrompt.Request(List.of(first), true));
            assertThat(tokens).hasSize(2);
            panel.onRunEvent(new RunEvent.ExampleFinished(attempt.id(), "debugged", tokens.getLast(),
                    RunEvent.Outcome.EXITED, first.value()));
            assertThat(panel.canRun()).isTrue();

            var other = ManagedPracticeWorkspace.get().create(ExerciseCatalog.find(attempt.exerciseId()));
            var selectorField = PracticePanel.class.getDeclaredField("attemptBar");
            selectorField.setAccessible(true);
            var bar = (AttemptBar) selectorField.get(panel);
            bar.setAttempts(List.of(attempt, other), attempt.id());
            panel.runCases(attempt, batch);
            assertThat(tokens).hasSize(3);
            var stale = new RunEvent.ExampleFinished(attempt.id(), "late", tokens.getLast(),
                    RunEvent.Outcome.EXITED, first.value());
            bar.comboBox().setSelectedItem(other);
            assertThat(bar.selected()).isEqualTo(other);
            bar.comboBox().setSelectedItem(attempt);
            panel.onRunEvent(stale);
            assertThat(tokens).hasSize(3);
            assertThat(panel.canRun()).isTrue();
        });
    }

    @Test
    void activeCaseKeepsItsDisplayUntilMatchingCompletion(@TempDir Path root) throws Exception {
        withSelectedAttempt(root, (panel, attempt) -> {
            var field = PracticePanel.class.getDeclaredField("batch");
            field.setAccessible(true);
            var statusField = PracticePanel.class.getDeclaredField("status");
            statusField.setAccessible(true);
            var status = (javax.swing.JLabel) statusField.get(panel);
            var receive = PracticePanel.class.getDeclaredMethod("onRunEvent", RunEvent.class);
            receive.setAccessible(true);
            var request = CustomInputPrompt.Request.all(java.util.Map.of("sample", "123"));
            var batch = new CustomInputPrompt.Request.Batch(attempt.id(), request);
            field.set(panel, batch);
            var token = batch.begin();
            receive.invoke(panel, new RunEvent.Started(attempt.id(), "sample", token));
            assertThat(status.getText()).isEqualTo("Running...");
            var old = new RunEvent.ExampleFinished(attempt.id(), "old", java.util.UUID.randomUUID(),
                    RunEvent.Outcome.EXITED, "456");
            receive.invoke(panel, old);
            receive.invoke(panel, new RunEvent.CheckFinished(attempt.id(), attempt.exerciseId(), "old check"));
            assertThat(status.getText()).isEqualTo("Running...");
            assertThat(batch.token()).isEqualTo(token);
            var done = new RunEvent.ExampleFinished(attempt.id(), "done", token, RunEvent.Outcome.EXITED, "123");
            receive.invoke(panel, done);
            receive.invoke(panel, done);
            assertThat(field.get(panel)).isNull();
            assertThat(batch.report()).containsOnlyOnce("sample: EXITED");
            assertThat(status.getText()).startsWith("Saved inputs");
        });
    }

    @Test
    void changingSavedAttemptInvalidatesPendingResume(@TempDir Path root) throws Exception {
        withSelectedAttempt(root, (panel, selected) -> {
            var exercise = ExerciseCatalog.find(selected.exerciseId());
            var target = ManagedPracticeWorkspace.get().create(exercise);
            var selectorField = PracticePanel.class.getDeclaredField("attemptBar");
            selectorField.setAccessible(true);
            var bar = (AttemptBar) selectorField.get(panel);
            bar.setAttempts(List.of(selected, target), target.id());
            var file = com.intellij.openapi.vfs.LocalFileSystem.getInstance()
                    .refreshAndFindFileByNioFile(target.solution());
            assertThat(file).isNotNull();
            var resume = panel.preparedAttempt(exercise, 0, target.id());
            bar.comboBox().setSelectedItem(selected);
            resume.accept(new PracticePanel.Prepared(target, List.of(selected, target), file));
            assertThat(bar.selected()).isEqualTo(selected);
            var projectField = PracticePanel.class.getDeclaredField("project");
            projectField.setAccessible(true);
            var project = (com.intellij.openapi.project.Project) projectField.get(panel);
            var editors = com.intellij.openapi.fileEditor.FileEditorManager.getInstance(project);
            assertThat(editors.getOpenFiles()).noneMatch(open -> AttemptFiles.isSolution(open, target));
            var saved = Files.readString(target.solution());
            panel.preparedAttempt(exercise, 0, target.id())
                    .accept(new PracticePanel.Prepared(target, List.of(selected, target), file));
            assertThat(editors.isFileOpen(file)).isTrue();
            assertThat(bar.selected()).isEqualTo(target);
            assertThat(Files.readString(target.solution())).isEqualTo(saved);
            editors.closeFile(file);
            bar.comboBox().setSelectedItem(selected);
        });
    }

    private interface PanelAction {
        void run(PracticePanel panel, ManagedPracticeWorkspace.Attempt attempt) throws Exception;
    }

    private void withSelectedAttempt(Path root, PanelAction action) throws Exception {
        withSelectedAttempt(root, PracticePanel::new, action);
    }

    private void withSelectedAttempt(Path root,
            java.util.function.Function<com.intellij.openapi.project.Project, PracticePanel> factory,
            PanelAction action) throws Exception {
        var fixture = IdeaTestFixtureFactory.getFixtureFactory()
                .createFixtureBuilder("practice-wake", root, false).getFixture();
        EdtTestUtil.runInEdtAndWait(() -> {
            fixture.setUp();
            try {
                var panel = factory.apply(fixture.getProject());
                try {
                    PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue();
                    var catalog = UIUtil.findComponentsOfType(panel, JBList.class).stream()
                            .filter(list -> list.getSelectedValue() instanceof ExerciseCatalog.Exercise)
                            .findFirst().orElseThrow();
                    var question = (ExerciseCatalog.Exercise) catalog.getSelectedValue();
                    var attempt = ManagedPracticeWorkspace.get().create(question);
                    @SuppressWarnings("unchecked")
                    javax.swing.JComboBox<ManagedPracticeWorkspace.Attempt> selector =
                            UIUtil.findComponentsOfType(panel, javax.swing.JComboBox.class).stream()
                                    .filter(box -> "Saved attempts".equals(box.getAccessibleContext().getAccessibleName()))
                                    .findFirst().orElseThrow();
                    selector.addItem(attempt);
                    selector.setSelectedItem(attempt);
                    assertThat(selector.getSelectedItem()).isEqualTo(attempt);
                    action.run(panel, attempt);
                    PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue();
                    assertThat(catalog.getSelectedValue()).isSameAs(question);
                    assertThat(selector.getSelectedItem()).isEqualTo(attempt);
                } finally {
                    Disposer.dispose(panel);
                }
            } finally {
                fixture.tearDown();
            }
        });
    }

    private static ManagedPracticeWorkspace workspace(Path root) throws Exception {
        var constructor = ManagedPracticeWorkspace.class.getDeclaredConstructor(Path.class);
        constructor.setAccessible(true);
        return constructor.newInstance(root);
    }

    @Test
    void nativeDiffKeepsUnsavedEditorSeparate(@TempDir Path root) throws Exception {
        var store = workspace(root.resolve("comparison"));
        var question = ExerciseCatalog.find("pair-sum");
        var first = store.create(question, "// earlier");
        var second = store.create(question, "// saved");
        var fixture = IdeaTestFixtureFactory.getFixtureFactory()
                .createFixtureBuilder("practice-diff", root.resolve("project"), false).getFixture();
        EdtTestUtil.runInEdtAndWait(() -> {
            fixture.setUp();
            try {
                var project = fixture.getProject();
                var file = com.intellij.openapi.vfs.LocalFileSystem.getInstance()
                        .refreshAndFindFileByNioFile(second.solution());
                var manager = com.intellij.openapi.fileEditor.FileDocumentManager.getInstance();
                var doc = manager.getDocument(file);
                com.intellij.openapi.command.WriteCommandAction.runWriteCommandAction(project,
                        () -> doc.setText("// unsaved"));
                try {
                    var request = StudySession.savedDiff(project, first.id(), second.id(),
                            StudySession.savedSources(store, second, first.id()));
                    assertThat(request.getContentTitles()).containsExactly(first.id(), second.id());
                    assertThat(request.getContents()).extracting(content -> {
                        var snapshot = ((com.intellij.diff.contents.DocumentContent) content).getDocument();
                        assertThat(snapshot).isNotSameAs(doc);
                        assertThat(snapshot.isWritable()).isFalse();
                        return snapshot.getText();
                    }).containsExactly("// earlier", "// saved");
                    assertThat(doc.getText()).isEqualTo("// unsaved");
                    assertThat(manager.isDocumentUnsaved(doc)).isTrue();
                    assertThat(Files.readString(second.solution())).isEqualTo("// saved");
                    assertThat(Files.readString(first.solution())).isEqualTo("// earlier");
                } finally {
                    com.intellij.openapi.application.WriteAction.run(() -> manager.reloadFromDisk(doc));
                }
            } finally {
                fixture.tearDown();
            }
        });
    }

    @Test
    void comparisonRequiresDistinctOwnedSourcesForOneExercise(@TempDir Path root) throws Exception {
        var store = workspace(root);
        var question = ExerciseCatalog.find("pair-sum");
        var first = store.create(question, "first");
        var second = store.create(question, "second");
        var foreign = store.create(ExerciseCatalog.find("binary-search"), "foreign");
        assertThat(StudySession.savedSources(store, second, first.id())).containsExactly("first", "second");
        assertThatIOException().isThrownBy(() -> StudySession.savedSources(store, first, first.id()));
        assertThatIOException().isThrownBy(() -> StudySession.savedSources(store, first, foreign.id()));
        assertThat(Files.readString(first.solution())).isEqualTo("first");
        assertThat(Files.readString(second.solution())).isEqualTo("second");
    }

    @Test
    void backupCreatesFreshFilesWithoutRecountingOriginalMocks(@TempDir Path root) throws Exception {
        var source = workspace(root.resolve("source"));
        var target = workspace(root.resolve("target"));
        var exercise = ExerciseCatalog.find("pair-sum");
        var original = source.create(exercise, "class Solution { /* saved */ }");
        var state = new ManagedPracticeProgress();
        var e = state.entry(original.id(), exercise.id());
        e.reflection = "Check overflow";
        e.mistake = "Edge case";
        e.mockResult = "PASSED";
        e.mockLimitSeconds = 1800;
        e.mockElapsedSeconds = 123;
        e.status = "PASSED";
        e.checkedAt = "2024-10-04T12:00:00Z";
        e.lastPassedAt = e.checkedAt;
        e.tests = 10;
        e.studyOutcome = "Proficient";
        e.studyDay = 20000;
        e.aiComplexitySummary = "do not export";
        state.savedInputs(exercise.id()).put("small", "1");
        Path backup = root.resolve("backup.json");
        var snapshot = PracticeTransfer.snapshot(state);
        snapshot.write(source, backup);
        assertThatIOException().isThrownBy(() -> snapshot.write(source, backup));
        String json = Files.readString(backup);
        assertThat(json).doesNotContain("do not export", "coachHistory", "aiComplexity", "coachTimeout");
        var archive = PracticeTransfer.read(backup);
        var local = new ManagedPracticeProgress();
        archive.restore(target).publish(local);
        local.savedInputs(exercise.id()).put("small", "local");
        assertThat(archive.conflicts(local)).isOne();
        assertThat(archive.restore(target).publish(local)).contains("Skipped 1");
        var second = root.resolve("again.json");
        PracticeTransfer.snapshot(local).write(target, second);
        PracticeTransfer.read(second).restore(target).publish(local);
        var history = local.getState().attempts;
        assertThat(history).hasSize(4).doesNotContainKey(original.id());
        for (var item : history.entrySet()) {
            assertThat(item.getValue().origin).isEqualTo(original.id());
            assertThat(item.getValue().reflection).isEqualTo(e.reflection);
            assertThat(target.read(item.getKey()).solution()).hasSameTextualContentAs(original.solution());
        }
        assertThat(local.savedInputs(exercise.id())).containsEntry("small", "local");
        assertThat(Readiness.mockScore(history.values())).isEqualTo(new Readiness.MockScore(1, 1));
        var other = target.create(exercise);
        local.entry(other.id(), exercise.id()).mockResult = "TIMED_OUT";
        assertThat(Readiness.mockScore(history.values())).isEqualTo(new Readiness.MockScore(1, 2));

        String rerun = json.replace("\"status\":\"PASSED\"", "\"status\":\"ASSERTION_FAILED\"")
                .replace("\"checkedAt\":\"2024-10-04", "\"checkedAt\":\"2024-10-05")
                .replace("\"failures\":0", "\"failures\":1");
        Files.writeString(backup, rerun);
        assertThat(PracticeTransfer.read(backup).attempts().getFirst().history().mock()).isEqualTo("PASSED");
        for (String broken : List.of(json.replace(e.checkedAt, "").replace("\"status\":\"PASSED\"", "\"status\":\"NOT_RUN\""),
                rerun.replace(e.lastPassedAt, ""),
                rerun.replace("2024-10-04", "2024-10-06"),
                json.replace("\"mock\":\"PASSED\"", "\"mock\":\"TIMED_OUT\""),
                json.replace("\"elapsed\":123", "\"elapsed\":1801"),
                json.replace("\"version\":1", "\"version\":2"),
                json.replace("\"version\":1", "\"version\":1,\"path\":\"x\""),
                json.replace("\"version\":1", "\"version\":1,\"version\":1"),
                json.replace("Proficient", "Bogus"), json.replace("pair-sum", "no-such-question"),
                json.replace("20000", "999999999999999999999"),
                json.replace("\"name\":\"small\"", "\"name\":false"))) {
            Files.writeString(backup, broken);
            assertThatIOException().isThrownBy(() -> PracticeTransfer.read(backup));
        }
        assertThat(target.attempts(exercise.id())).hasSize(5);
        assertThat(history).hasSize(5);
        assertThat(Readiness.mockScore(history.values())).isEqualTo(new Readiness.MockScore(1, 2));
    }

    @Test
    void confirmedImportPublishesEvenIfPanelClosesBeforeDelivery(@TempDir Path root) throws Exception {
        var source = workspace(root.resolve("source"));
        var target = workspace(root.resolve("target"));
        var original = source.create(ExerciseCatalog.find("pair-sum"));
        var state = new ManagedPracticeProgress();
        state.entry(original.id(), "pair-sum").reflection = "preserve this";
        var file = root.resolve("saved.json");
        PracticeTransfer.snapshot(state).write(source, file);
        var archive = PracticeTransfer.read(file);
        var local = new ManagedPracticeProgress();
        var fixture = IdeaTestFixtureFactory.getFixtureFactory()
                .createFixtureBuilder("practice-import", root.resolve("project"), false).getFixture();
        EdtTestUtil.runInEdtAndWait(() -> {
            fixture.setUp();
            try {
                var panel = new PracticePanel(fixture.getProject());
                try {
                    var tasks = panel.confirmedImportTasks();
                    java.util.concurrent.CompletableFuture.runAsync(() -> tasks.execute(
                            () -> archive.restore(target), result -> result.publish(local),
                            new java.util.concurrent.atomic.AtomicBoolean())).join();
                } finally {
                    Disposer.dispose(panel);
                }
                PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue();
                var created = target.attempts("pair-sum");
                assertThat(created).hasSize(1);
                assertThat(local.getState().attempts).containsOnlyKeys(created.getFirst().id());
                assertThat(local.getState().attempts.get(created.getFirst().id()).reflection).isEqualTo("preserve this");
            } finally {
                fixture.tearDown();
            }
        });
    }

    @Test
    void partialRestorePublishesOnlyCompletedFiles(@TempDir Path root) throws Exception {
        var source = workspace(root.resolve("source"));
        var target = workspace(root.resolve("target"));
        var state = new ManagedPracticeProgress();
        for (String id : List.of("pair-sum", "binary-search")) {
            var a = source.create(ExerciseCatalog.find(id));
            state.entry(a.id(), id);
        }
        Path file = root.resolve("backup.json");
        PracticeTransfer.snapshot(state).write(source, file);
        Files.createDirectories(target.attemptsDirectory());
        Files.createFile(target.attemptsDirectory().resolve("binary-search"));
        var restored = PracticeTransfer.read(file).restore(target);
        var local = new ManagedPracticeProgress();
        assertThat(restored.publish(local)).contains("Stopped");
        assertThat(local.getState().attempts).hasSize(1);
        assertThat(target.attempts("pair-sum")).hasSize(1);
    }

    @Test
    void batchAdvancesOnlyOnMatchingCleanExitAndPreservesSnapshot() {
        var cases = new java.util.LinkedHashMap<String, String>();
        cases.put("first", "1");
        cases.put("second", "2");
        cases.put("third", "3");
        var request = CustomInputPrompt.Request.all(cases);
        cases.clear();
        for (var outcome : RunEvent.Outcome.values()) {
            var batch = new CustomInputPrompt.Request.Batch("a", request);
            var token = batch.begin();
            assertThat(batch.complete(new RunEvent.CheckFinished("a", "pair-sum", ""))).isFalse();
            assertThat(batch.complete(new RunEvent.ExampleFinished("b", "", token, outcome, "1"))).isFalse();
            var first = new RunEvent.ExampleFinished("a", "arbitrary", token, RunEvent.Outcome.EXITED, "1");
            assertThat(batch.complete(first)).isTrue();
            var second = batch.begin();
            assertThat(batch.complete(first)).isFalse();
            assertThat(batch.current().value()).isEqualTo("2");
            assertThat(batch.complete(new RunEvent.ExampleFinished("a", "", second, outcome, "2")))
                    .isEqualTo(outcome == RunEvent.Outcome.EXITED);
            assertThat(batch.report()).contains("first: EXITED", "second: " + outcome).doesNotContain("third:");
        }
    }

    @Test
    void completeCatalogHasUniqueDerivationsAndTailoredQuestions() throws IOException {
        var ids = new HashSet<String>();
        var reasoning = new HashSet<String>();
        var questions = new HashSet<String>();
        for (int parity : List.of(0, 1)) {
            for (var item : StudySession.partition(parity, null).values()) {
                assertThat(ids.add(item.id())).as(item.id()).isTrue();
                assertThat(reasoning.add(item.derivation().strip())).as(item.id()).isTrue();
                for (var question : item.followUps()) {
                    assertThat(questions.add(question.strip())).as(item.id()).isTrue();
                }
            }
        }
        assertThat(ids).containsExactlyInAnyOrderElementsOf(
                ExerciseCatalog.all().stream().map(ExerciseCatalog.Exercise::id).toList());
    }

    @Test
    void solutionsAreSeparateFromQuestionsAndStarters() throws IOException {
        for (String id : List.of("pair-sum", "binary-search")) {
            var exercise = ExerciseCatalog.find(id);
            try (var stream = getClass().getResourceAsStream("/reference/" + id + "/Solution.java")) {
                assertThat(stream).isNotNull();
                String source = new String(stream.readAllBytes(), StandardCharsets.UTF_8);
                assertThat(StudySession.load(exercise, false)).endsWith(source);
                assertThat(StudySession.load(exercise, true)).doesNotContain(source, "Reference Java");
                assertThat(ExerciseCatalog.resource(exercise, "Solution.java")).isNotEqualTo(source);
            }
        }
    }

    @Test
    void rejectsMalformedMisplacedAndDuplicateRecords() throws IOException {
        try (var stream = getClass().getResourceAsStream("/editorials/a.jsonl")) {
            String first = new String(stream.readAllBytes(), StandardCharsets.UTF_8).lines().findFirst().orElseThrow();
            assertThat(StudySession.readRecords(new BufferedReader(new StringReader(first)),
                    List.of("pair-sum"), null)).containsOnlyKeys("pair-sum");
            assertThatIOException().isThrownBy(() -> StudySession.readRecords(
                    new BufferedReader(new StringReader(first)), List.of("pair-sum", "balanced-delimiters"), null));
            for (String invalid : List.of("{", "{}", "null", first.replace("pair-sum", "binary-search"),
                    first.replaceFirst("\"pattern\":\"[^\"]+\"", "\"pattern\":true"),
                    first.replaceFirst("\"pattern\":\"[^\"]+\"", "\"pattern\":\"TODO\""),
                    first.replaceFirst("\\{", "{\"id\":\"pair-sum\","),
                    first.replaceFirst("\\{", "{\"extra\":0,"),
                    first.replaceFirst("\"pattern\":\"[^\"]+\"", "\"pattern\":\"\""), first + "\n" + first)) {
                assertThatIOException().isThrownBy(() -> StudySession.readRecords(
                        new BufferedReader(new StringReader(invalid)), List.of("pair-sum"), null));
            }
            String duplicate = first + "\n" + first.replace("pair-sum", "balanced-delimiters");
            assertThatIOException().isThrownBy(() -> StudySession.readRecords(
                    new BufferedReader(new StringReader(duplicate)), List.of("pair-sum", "balanced-delimiters"), null));
        }
    }
}
