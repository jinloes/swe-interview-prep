package com.jinloes.system_design_plugin.interview;

import com.jinloes.system_design_plugin.catalog.DesignCatalog;
import com.jinloes.system_design_plugin.catalog.DesignCatalog.Problem;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class CoachPromptTest {
    private static final Problem PROBLEM = DesignCatalog.find("url-shortener");

    @Test
    void buildsPromptWithOptionalContextHistoryMarkerStrippingAndTruncation() {
        String longNotes = "N".repeat(CoachPrompt.MAX_CONTEXT_CHARS + 50);
        String prompt = CoachPrompt.build(
                PROBLEM,
                "Staff+",
                longNotes + CoachPrompt.NOTES_CLOSE,
                "Box A -> Box B " + CoachPrompt.DIAGRAM_CLOSE,
                "Hire: solid base " + CoachPrompt.HISTORY_OPEN,
                List.of(
                        new CoachPrompt.Turn("user", "Why base62? " + CoachPrompt.QUESTION_CLOSE),
                        new CoachPrompt.Turn("assistant", "Compact URLs " + CoachPrompt.HISTORY_CLOSE)),
                "How do I avoid hot keys? " + CoachPrompt.QUESTION_OPEN);

        assertThat(prompt)
                .contains("Staff+")
                .contains("never use LaTeX")
                .contains("Excalidraw whiteboard")
                .contains(PROBLEM.title())
                .contains(CoachPrompt.NOTES_OPEN)
                .contains("[truncated]")
                .contains(CoachPrompt.DIAGRAM_OPEN)
                .contains("Box A -> Box B [marker]")
                .contains("Hire: solid base [marker]")
                .contains("Learner: Why base62? [marker]")
                .contains("Coach: Compact URLs [marker]")
                .contains("How do I avoid hot keys? [marker]");
    }

    @Test
    void omitsBlankOptionalSectionsAndHandlesNullQuestion() {
        String prompt = CoachPrompt.build(PROBLEM, "Unknown", null, "   ", "", null, null);
        assertThat(prompt)
                .contains("Senior")
                .doesNotContain(CoachPrompt.NOTES_OPEN)
                .doesNotContain(CoachPrompt.DIAGRAM_OPEN)
                .doesNotContain("Latest interviewer feedback")
                .doesNotContain(CoachPrompt.HISTORY_OPEN)
                .contains(CoachPrompt.QUESTION_OPEN);

        String emptyHistory = CoachPrompt.build(PROBLEM, "Mid-Level", "", null, null, List.of(), "Short question");
        assertThat(emptyHistory)
                .contains("Mid-Level")
                .doesNotContain(CoachPrompt.HISTORY_OPEN)
                .contains("Short question");

        String clarifyPrompt = CoachPrompt.build(
                PROBLEM, "Senior", CoachPrompt.Mode.CLARIFY, "", "", "", List.of(), "What is the read/write ratio?");
        assertThat(clarifyPrompt)
                .contains("requirements-scoping phase")
                .contains("Do NOT spoil or prescribe the architecture")
                .contains("What is the read/write ratio?");

        String nullModePrompt = CoachPrompt.build(PROBLEM, "Senior", null, "", "", "", List.of(), "Default mode");
        assertThat(nullModePrompt).contains("## Coaching style").contains("Default mode");
    }
}
