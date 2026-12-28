package com.jinloes.system_design_plugin.interview;

import com.jinloes.system_design_plugin.catalog.DesignCatalog;
import com.jinloes.system_design_plugin.catalog.DesignCatalog.Problem;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class CoachPromptTest {
    private static final Problem PROBLEM = DesignCatalog.find("url-shortener");

    @Test
    void staffCoachingSharesTheTargetButNotTheGradingInstructionsOrScopingRole() {
        for (String id : List.of("Staff+", "Senior Staff")) {
            String label = DesignCatalog.levelLabel(id);
            String coach = CoachPrompt.build(PROBLEM, id, "", "", "", List.of(), "What should I prioritize?");
            assertThat(coach).contains(StaffCalibration.BY_LEVEL.get(id).scope(), "`" + label + "` interview")
                    .doesNotContain("Staff+", "## Staff verdict", "## Senior Staff verdict");
            String clarify = CoachPrompt.build(PROBLEM, id, CoachPrompt.Mode.CLARIFY, "", "", "",
                    List.of(), "How many requests?");
            assertThat(clarify).contains("Do NOT spoil", "`" + label + "` bar")
                    .doesNotContain("## Practice target", "Staff+");
        }
        assertThat(CoachPrompt.build(PROBLEM, "Senior", "", "", "", List.of(), "How do I scale?"))
                .doesNotContain("## Practice target");
    }

    @Test
    void groundsNumberedFollowUpsInThePriorReplyAndAsksForAWorkedDecision() {
        String question = "For concern #2, is the cache still worth it if every read checks the database?";
        String prompt = CoachPrompt.build(PROBLEM, "Senior", "", "Redirect API -> cache -> database", "",
                List.of(new CoachPrompt.Turn("assistant", "1. Hot links. 2. Deleted links still redirect.")),
                question);

        assertThat(prompt)
                .contains("Lead with your recommendation", "replay the same scenario",
                        "what happens on delay or failure", "strongest objection", "critical path",
                        "`Senior` interview")
                .containsSubsequence(CoachPrompt.DIAGRAM_OPEN, "Redirect API -> cache -> database",
                        CoachPrompt.DIAGRAM_CLOSE, CoachPrompt.HISTORY_OPEN,
                        "Coach: 1. Hot links. 2. Deleted links still redirect.", CoachPrompt.HISTORY_CLOSE)
                .endsWith(CoachPrompt.QUESTION_OPEN + "\n" + question + "\n" + CoachPrompt.QUESTION_CLOSE + "\n");
    }

    @Test
    void distinguishesInternalLogicFromSeparateServicesInCoachDiagrams() {
        String prompt = CoachPrompt.build(PROBLEM, "Senior", "", "Laptop -> User Reducer <- Phone", "",
                List.of(), "Does the user reducer run on the device?");

        assertThat(prompt.substring(0, prompt.indexOf("## Problem:")))
                .contains("group by where components run", "name the host in the label",
                        "not a separate service", "unknown or proposed", "who owns the state",
                        "answer simple questions briefly");
    }

    @Test
    void asksForTheRevisedPathOnRequestOrWhenPlacementOrFlowChanges() {
        String question = "Show the updated architecture";
        String prompt = CoachPrompt.build(PROBLEM, "Senior", "", "Browser -> Redirect API -> DB", "",
                List.of(), question);

        assertThat(prompt.substring(0, prompt.indexOf("## Problem:")))
                .contains("asks for an architecture diagram", "changes where code runs or how data flows",
                        "`flowchart TD`", "unchanged steps", "reply or fan-out", "mark what changed",
                        "same handoff", "no extra overview");
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.CLARIFY, "", "", "", List.of(), question))
                .contains(question)
                .doesNotContain("## Diagrams", "flowchart TD", "group by where components run");
    }

    @Test
    void critiquesTeachTheTopFixesInPlainWordsWithDiagramsThenCoverEveryOtherPoint() {
        String question = "Critique my design";
        assertThat(CoachPrompt.build(PROBLEM, "Senior", "", "", "Point 1 [Important] Scope (2/4): Limits", List.of(),
                question))
                .contains("Explain like the learner is five", "Never mention a point by its number alone",
                        "every Blocker, Important and Below target point that no earlier section covers",
                        "never invent scores or findings", "tagged `mermaid`", "use it as the fixed diagram",
                        "Point 1 [Important] Scope (2/4): Limits")
                .containsSubsequence("`## Why this is a <verdict>`", "`## Can this be simpler?`",
                        "one section per top fix",
                        "`**Today**`, then `**After the fix**`", "`## Everything else the interviewer flagged`",
                        "`## Answer the follow-up question`", "`## Your redraw checklist`");
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.CLARIFY, "", "", "", List.of(), question))
                .doesNotContain("## Critique and level up", "mermaid");
    }

    @Test
    void looksForASimplerDesignBeforeAddingPartsWithoutCuttingWhatARequirementNeeds() {
        String question = "Is this too complicated?";
        assertThat(CoachPrompt.build(PROBLEM, "Senior", "", "", "", List.of(), question))
                .contains("say so before suggesting anything to add", "never repair a part you just removed",
                        "removals first", "## Keep it simple", "which requirement or number it serves",
                        "Keep ordinary parts with a clear job", "not the promises themselves", "already simple, say so plainly",
                        "choose the simpler one", "Custom logic counts as a part", "stop at the first step that works",
                        "one example, not an order", "at most three bullets", "never seen this design");
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.QUESTION, "", "", "", List.of(), question))
                .contains("simplest one that meets the requirements")
                .doesNotContain("## Keep it simple");
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.CLARIFY, "", "", "", List.of(), question))
                .doesNotContain("## Keep it simple", "simplest");
    }

    @Test
    void fillsEveryGapItNamesAndExplainsEverySettingInEachScoredArea() {
        String question = "How do I improve reliability?";
        String coach = CoachPrompt.build(PROBLEM, "Senior", "", "", "", List.of(), question);
        assertThat(coach)
                .contains("Follow \"Finish the work\" below in every reply", "Never point out a gap without filling it",
                        "Mention only the settings that decide something", "teach it in the closest fix",
                        "Say where each edit goes", "by the learner's own label", "`Where` names the place to edit",
                        "every score below target has finished content");
        assertThat(coach.substring(coach.indexOf("## Finish the work"), coach.indexOf("## Critique and level up")))
                .contains("- Requirements:", "- API and data model:", "- Architecture:", "- Deep dives:",
                        "- Reliability:", "- Communication:", "cut any you cannot back up",
                        "Do not add a mechanism just to cover a rare case");
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.QUESTION, "", "", "", List.of(), question))
                .contains("uses a setting without a reason")
                .doesNotContain("## Finish the work");
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.CLARIFY, "", "", "", List.of(), question))
                .doesNotContain("## Finish the work", "a setting without a reason");
    }

    @Test
    void worksOutTheEstimatesInsteadOfLeavingThemAsHomework() {
        String question = "How much storage do I need?";
        assertThat(CoachPrompt.build(PROBLEM, "Senior", "", "", "", List.of(), question))
                .contains("When a reply gives or needs estimates", "## Working out the numbers",
                        "Check the learner's own estimates first", "`Question`, `Math` and `So what`",
                        "which inputs the problem states and which you assume", "Recheck every sum and unit",
                        "Put a unit on every number, inputs and in-between results", "Name the thing counted");
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.QUESTION, "", "", "", List.of(), question))
                .contains("show the sum one step at a time", "Put a unit on every number, inputs as well as the answer")
                .doesNotContain("## Working out the numbers");
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.CLARIFY, "", "", "", List.of(), question))
                .doesNotContain("## Working out the numbers", "show the sum");
    }

    @Test
    void comparesAlternativesTheLearnerMayNotKnowAndCommitsToOne() {
        String question = "Is there a better approach?";
        String coach = CoachPrompt.build(PROBLEM, "Senior", "", "", "", List.of(), question);

        assertThat(coach)
                .contains("Do not wait for them to name the options", "never heard of the other options",
                        "cover every one it names", "learner's current choice first", "to keep it")
                .containsSubsequence("one section per top fix", "`## Your numbers`", "`## The choice to defend: <decision>`",
                        "**Next they may ask about:**",
                        "`## Everything else the interviewer flagged`", "## Weighing alternatives",
                        "same request through a failure in each option", "`**Keep yours:**`", "`**Stronger option:**`",
                        "`**Better choice:**`");
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.QUESTION, "", "", "", List.of(), question))
                .contains("Never answer only")
                .doesNotContain("## Weighing alternatives");
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.CLARIFY, "", "", "", List.of(), question))
                .doesNotContain("## Weighing alternatives", "Never answer only");
    }

    @Test
    void strengthensAChoiceAnInterviewerWouldAcceptAndOffersABetterOneSeparately() {
        String question = "Would DynamoDB be accepted?";
        String coach = CoachPrompt.build(PROBLEM, "Senior", "", "", "", List.of(), question);
        assertThat(coach)
                .contains("Improve a choice an interviewer would accept instead of replacing it",
                        "the learner's own valid choices", "X is the learner's own choice whenever it is valid",
                        "Never list a **Stronger option** here", "it was not extra, so keep it")
                .containsSubsequence("## Keep it simple", "## Build on the learner's choice", "Cut duplicates first",
                        "Missing details are a gap to fill, not a reason to swap", "Keep a valid choice and make it strong",
                        "Say it is optional", "Replace a choice only if it breaks a stated promise",
                        "distributed system the learner would have to write", "## Weighing alternatives");
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.QUESTION, "", "", "", List.of(), question))
                .contains("whether their own choice would be accepted", "help them win with it",
                        "say they can keep it", "`**Stronger option:**`")
                .doesNotContain("## Build on the learner's choice");
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.CLARIFY, "", "", "", List.of(), question))
                .doesNotContain("## Build on the learner's choice", "Stronger option");
    }

    @Test
    void sideQuestionsExplainTheQuotedPassageWithoutRepeatingTheCritique() {
        String question = "> The scheduler takes a slice, then jumps to the next tenant.\n\nWhat does this mean?";
        String prompt = CoachPrompt.build(PROBLEM, "Staff+", CoachPrompt.Mode.QUESTION, "", "Scheduler -> Kafka", "",
                List.of(new CoachPrompt.Turn("assistant", "Fix 1: be fair before Kafka")), question);

        assertThat(prompt)
                .contains("`Staff` interview", "Lines starting with `>`", "paste a passage without `>`", "under 150 words",
                        "tagged `mermaid`", "Fix 1: be fair before Kafka")
                .doesNotContain("## Critique and level up", "## Coaching style", "requirements-scoping phase")
                .endsWith(CoachPrompt.QUESTION_OPEN + "\n" + question + "\n" + CoachPrompt.QUESTION_CLOSE + "\n");
    }

    @Test
    void sideQuestionsTellTheProblemAsOneStoryAndStopWithoutNewAdvice() {
        assertThat(CoachPrompt.build(PROBLEM, "Senior", CoachPrompt.Mode.QUESTION, "", "", "", List.of(),
                "I don't understand this"))
                .containsSubsequence("The problem in one or two everyday sentences", "That problem happening once",
                        "What the passage adds", "What goes wrong without it")
                .contains("a new, smaller example", "own names from start to finish", "Stop once the question is answered",
                        "add no new safeguard, whiteboard edit or line to say in the interview");
    }

    @Test
    void critiqueInstructionsForTheWhiteboardExplainWhyEachChangeIsNeeded() {
        assertThat(CoachPrompt.build(PROBLEM, "Senior", "", "", "", List.of(), "Critique my design"))
                .contains("one idea each", "what goes wrong without it", "tiny example using names and numbers",
                        "Never squeeze several ideas into one sentence");
    }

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
                .contains("`Staff` interview")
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
                .doesNotContain("## Coaching style", "Lead with your recommendation")
                .contains("What is the read/write ratio?");

        String nullModePrompt = CoachPrompt.build(PROBLEM, "Senior", null, "", "", "", List.of(), "Default mode");
        assertThat(nullModePrompt).contains("## Coaching style").contains("Default mode");
    }
}
