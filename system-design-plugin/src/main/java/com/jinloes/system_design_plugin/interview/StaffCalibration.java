package com.jinloes.system_design_plugin.interview;

import com.jinloes.system_design_plugin.catalog.DesignCatalog;

import java.util.Map;

record StaffCalibration(String scope, String rubric) {
    private static final String STAFF_SCOPE = """
            Staff (L6) is an unofficial practice target, roughly Google L6, \
            Meta E6 or Microsoft Principal 65-66, not a company hiring rubric.
            Beyond a sound Senior design, show technical direction: resolve consequential ambiguity, choose \
            the simplest viable approach, and trace how a decision affects other components or teams. \
            Defend it against a realistic alternative using the stated scale, correctness and failure constraints. \
            Depth on the decisive risk matters more than the number of deep dives. Require migration, multi-region \
            design or tenant isolation only when relevant. Organization-wide strategy is not required.""";

    private static final String SCORING = """
            Use the dimension names before the colons. Cite evidence for each score or say what is missing. \
            1 = absent or fundamentally broken; 2 = plausible but a key mechanism or justification is missing. \
            A 4 builds on a 3 through sharper reasoning, never through more parts; the examples below \
            illustrate equivalent evidence, not required features.
            """;

    private static final String STAFF_RUBRIC = """
            - Requirements and scope: 3 prioritizes competing goals and states the critical guarantee; \
            4 shows how changing an assumption changes the design.
            - Capacity estimates: 3 uses workload or latency constraints to justify a choice; \
            4 tests that choice against skew, growth or lost capacity and identifies its limit.
            - API and data model: 3 traces a core operation through its contract, data owner and state changes; \
            4 preserves the guarantee across a tricky retry, concurrent update or contract change.
            - High-level architecture: 3 delivers a complete flow with clear responsibility across boundaries; \
            4 removes unnecessary coupling or shows how independent teams can evolve the design safely.
            - Deep dives and scalability: 3 works through the dominant bottleneck and defends a concrete mechanism; \
            4 explains, without building it yet, the next bottleneck and when to switch approaches.
            - Reliability and tradeoffs: 3 bounds the impact of a credible failure and explains recovery; \
            4 shows how to detect it and verify recovery without violating the core guarantee.
            - Communication: 3 makes the decision, assumptions and cost clear to another engineer; \
            4 resolves a competing stakeholder need or responds to a challenge with a justified revision or defense.

            ## Staff verdict
            - Lean no hire: a workable baseline leaves the central risk unaddressed. Lean hire: the main \
            mechanism works and the direction is defensible, but one material implication needs clarification. \
            Hire: connects framing, concrete mechanics and cross-component consequences into a defensible \
            end-to-end decision. Strong hire: repeatedly anticipates second-order effects and adapts the design.
            """;

    private static final String SENIOR_STAFF_SCOPE = """
            Senior Staff (L7/E7) is an unofficial practice target, not a company hiring rubric.
            Expect a working design and a cross-team technical strategy. Identify a consequential tension \
            between consumers or owners, decide which guarantee must be shared and what can stay local, \
            and show how that choice works on the critical path. Explain how independent owners can adopt \
            or evolve it, the cost of coordination and what evidence would change the direction.
            Keep the scope proportional to a 45-minute interview. On a small problem use an existing \
            client/service boundary and a plausible change. Do not invent teams, require a platform or \
            migration, or substitute organizational language for technical depth.""";

    private static final String SENIOR_STAFF_RUBRIC = """
            - Requirements and scope: 3 resolves competing needs with a shared guarantee and a clear non-goal; \
            4 shows when the compromise stops working and renegotiates the guarantee or scope.
            - Capacity estimates: 3 uses load, latency or cost to allocate a shared resource across consumers; \
            4 identifies when isolation or a different allocation becomes worth its cost.
            - API and data model: 3 traces a concrete operation across owners and defines who enforces the invariant; \
            4 shows how old and new clients can coexist without breaking it.
            - High-level architecture: 3 demonstrates the end-to-end flow and justifies what to share versus keep local; \
            4 compares the coordination costs of two paths and preserves a way to change direction.
            - Deep dives and scalability: 3 works through the limiting mechanism and its effect on another workload; \
            4 uses a measurable trigger to evolve that mechanism without a lockstep rollout.
            - Reliability and tradeoffs: 3 bounds how a dependency failure spreads and identifies who restores service; \
            4 verifies the guarantee during partial recovery or rollback across owners.
            - Communication: 3 explains the decision, who pays the cost and how others can adopt it; \
            4 answers a credible objection by revising or defending the decision with concrete evidence.

            ## Senior Staff verdict
            - Lean no hire: sound local mechanics but no defensible resolution of the central cross-team conflict. \
            Lean hire: a credible shared contract and implementation leave one material adoption risk open. \
            Hire: reconciles competing goals, proves the contract on a real operation and shows how owners \
            can evolve independently. Strong hire: anticipates second-order costs across owners and shows \
            when and how to reverse the decision without losing the guarantee.
            - If the prompt gives little opportunity to demonstrate strategy, probe a realistic change at an \
            existing boundary before treating that missing evidence as decisive. More services earn no credit.
            """;

    private static final String EVIDENCE = """
            - An unresolved demonstrated violation of a core requirement precludes a positive verdict. \
            Missing evidence is not proof of a violation; probe it rather than inventing a failure.
            - Credit a sound correction or justified disagreement. Distinguish reasoning supplied by the candidate \
            from a solution given in a probe. Do not infer prompting from a sparse diagram or penalize a follow-up \
            merely for being prompted. Explain the decisive evidence for the verdict in `summary`.
            """;

    static final Map<String, StaffCalibration> BY_LEVEL = Map.of(
            DesignCatalog.STAFF, new StaffCalibration(STAFF_SCOPE, SCORING + STAFF_RUBRIC + EVIDENCE),
            DesignCatalog.SENIOR_STAFF, new StaffCalibration(SENIOR_STAFF_SCOPE, SCORING + SENIOR_STAFF_RUBRIC + EVIDENCE));
}
