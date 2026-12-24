package com.jinloes.system_design_plugin.web;

import com.jinloes.system_design_plugin.interview.CoachPrompt;
import com.jinloes.system_design_plugin.state.DesignProgress;
import com.jinloes.system_design_plugin.workspace.DesignWorkspace;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.lang.reflect.Constructor;
import java.nio.file.Path;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;

class SideQuestionsTest {
    private static final String PROBLEM = "url-shortener";

    @TempDir
    Path tempDir;

    private DesignProgress progress;
    private DesignSession session;
    private SideQuestions questions;

    @BeforeEach
    void setUp() throws ReflectiveOperationException {
        Constructor<DesignWorkspace> ctor = DesignWorkspace.class.getDeclaredConstructor(
                Path.class, Supplier.class, LongSupplier.class);
        ctor.setAccessible(true);
        progress = new DesignProgress();
        session = new DesignSession(ctor.newInstance(
                tempDir, (Supplier<UUID>) UUID::randomUUID, (LongSupplier) System::currentTimeMillis), progress);
        questions = session.questions();
    }

    @Test
    void answersStayApartFromTheCoachConversation() throws IOException {
        session.selectProblem(PROBLEM);
        session.recordCoachExchange(PROBLEM, "Critique", "Fix 1: take a slice, then jump.");
        session.recordCoachExchange(PROBLEM, CoachPrompt.Mode.CLARIFY, "Scale?", "10M jobs");
        String asked = "> take a slice\n\nWhy?";

        questions.ask(PROBLEM, null, asked);
        questions.start();
        assertThat(questions.running()).isTrue();
        PageState.Questions waiting = session.view(false, ZoneOffset.UTC).coach().questions();
        assertThat(waiting.running()).isTrue();
        assertThat(waiting.pending()).isEqualTo(asked);
        assertThat(session.prepareCoach(PROBLEM, "Senior", CoachPrompt.Mode.QUESTION, asked).prompt())
                .contains("Fix 1: take a slice", "10M jobs", asked);
        questions.answer(PROBLEM, null, asked, "Ben is **not** stuck behind A.");
        questions.finish("");

        PageState.Coach coach = session.view(false, ZoneOffset.UTC).coach();
        assertThat(coach.messages()).extracting(PageState.CoachTurn::text)
                .containsExactly("Critique", "Fix 1: take a slice, then jump.", "Scale?", "10M jobs");
        assertThat(coach.questions().running()).isFalse();
        assertThat(coach.questions().pending()).isEmpty();
        assertThat(coach.questions().messages()).extracting(PageState.CoachTurn::html)
                .satisfiesExactly(html -> assertThat(html).isEmpty(),
                        html -> assertThat(html).contains("<strong>not</strong>"));
        assertThat(session.prepareCoach(PROBLEM, "Senior", CoachPrompt.Mode.QUESTION, "And then?").prompt())
                .contains("Ben is **not** stuck");
        assertThat(session.prepareCoach(PROBLEM, "Senior", "Next?").prompt()).doesNotContain("Ben is");
        assertThat(session.prepareCoach(PROBLEM, "Senior", CoachPrompt.Mode.CLARIFY, "Next?").prompt())
                .doesNotContain("Ben is");
    }

    @Test
    void aFailedQuestionStaysWithItsAttemptUntilRetriedOrDismissed() {
        questions.ask(PROBLEM, "attempt-a", "Why?");
        questions.start();
        questions.finish("Timed out");

        assertThat(questions.view(PROBLEM, "attempt-a").pending()).isEqualTo("Why?");
        assertThat(questions.view(PROBLEM, "attempt-a").error()).isEqualTo("Timed out");
        assertThat(questions.view(PROBLEM, "attempt-b").pending()).isEmpty();
        assertThat(questions.view(PROBLEM, "attempt-b").error()).isEmpty();

        questions.ask(PROBLEM, "attempt-a", "Why?");
        assertThat(questions.view(PROBLEM, "attempt-a").error()).isEmpty();
        questions.dismiss();
        assertThat(questions.view(PROBLEM, "attempt-a").pending()).isEmpty();
    }

    @Test
    void newChatSetsQuestionsAsideAndClearChatDeletesThem() throws IOException {
        progress.select(PROBLEM, "attempt-a");
        questions.answer(PROBLEM, "attempt-a", "What is a slice?", "A small turn.");
        questions.ask(PROBLEM, "attempt-a", "Unanswered?");

        session.newCoach(PROBLEM);
        PageState.Questions aside = questions.view(PROBLEM, "attempt-a");
        assertThat(aside.pending()).isEmpty();
        assertThat(aside.messages()).hasSize(2).allMatch(PageState.CoachTurn::archived);
        assertThat(session.prepareCoach(PROBLEM, "Senior", CoachPrompt.Mode.QUESTION, "Next?").prompt())
                .doesNotContain("A small turn.");

        session.clearCoach(PROBLEM);
        assertThat(questions.view(PROBLEM, "attempt-a").messages()).isEmpty();
    }
}
