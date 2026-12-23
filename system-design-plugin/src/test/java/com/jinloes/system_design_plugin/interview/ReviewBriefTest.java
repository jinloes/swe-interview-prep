package com.jinloes.system_design_plugin.interview;

import com.jinloes.system_design_plugin.interview.InterviewFeedback.Dimension;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ReviewBriefTest {
    private static InterviewFeedback review(List<Dimension> dimensions, List<String> followUps,
                                            List<String> missed, List<String> nextSteps) {
        return new InterviewFeedback(true, "Lean hire", "Workable base.", dimensions, followUps, missed, "", nextSteps);
    }

    @Test
    void leadsWithLowScoresAndTopFixesThenNumbersEveryPointBySeverityAndLowestScore() {
        String brief = ReviewBrief.format(review(List.of(
                new Dimension("Scope", 3, List.of("Clear limits"), List.of("Optional: Add a quota", "Important: State the mix")),
                new Dimension("Scaling", 2, List.of(), List.of("important:  Size the hot shard", "Untagged weak point")),
                new Dimension("Clarity", 4, List.of("Readable"), List.of("Untagged polish", "Optional: ")),
                new Dimension("Reliability", 3, List.of(), List.of("Blocker: Two writable owners"))),
                List.of("Who may promote?"), List.of("Safe promotion"), List.of("Isolate a primary")), true);

        assertThat(brief).startsWith("Lean hire: Workable base.\nDesign changed since review: true\n")
                .contains("Scores: Scope 3/4, Scaling 2/4, Clarity 4/4, Reliability 3/4")
                .containsSubsequence(
                        "Scores below target (3/4): Scaling 2/4\n",
                        "Top fixes, in the interviewer's order:\n- Isolate a primary",
                        "Point 1 [Blocker] Reliability (3/4): Two writable owners",
                        "Point 2 [Important] Scaling (2/4): Size the hot shard",
                        "Point 3 [Important] Scope (3/4): State the mix",
                        "Point 4 [Below target] Scaling (2/4): Untagged weak point",
                        "Point 5 [Optional] Scope (3/4): Add a quota",
                        "Point 6 [Optional] Clarity (4/4): Untagged polish",
                        "Missed expectations:\n- Safe promotion",
                        "Follow-up questions:\n- Who may promote?",
                        "Strengths to keep:\n- Scope: Clear limits\n- Clarity: Readable")
                .doesNotContain("Point 7", "Dimension[");
    }

    @Test
    void omitsEmptySections() {
        String brief = ReviewBrief.format(review(List.of(new Dimension("Scope", 4, List.of(), List.of())),
                List.of(), List.of(), List.of()), false);
        assertThat(brief).isEqualTo(
                "Lean hire: Workable base.\nDesign changed since review: false\nScores: Scope 4/4\n");
    }
}
